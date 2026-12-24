import { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, notFound, apiError } from "@/lib/api-response";
import { postAutoLedger, SYSTEM_ACCOUNT_CODES } from "@/lib/ledger";
import { CreditAgentsService } from "@/services/credit-agents.service";
import { CacheService } from "@/services/cache.service";

function istDayBounds(dt: Date): { start: Date; end: Date } {
  const istOffset = 5.5 * 60 * 60 * 1000;
  const ist = new Date(dt.getTime() + istOffset);
  const startUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - istOffset;
  return { start: new Date(startUtc), end: new Date(startUtc + 24 * 60 * 60 * 1000 - 1) };
}

async function approveIntake(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const existing = await db.whatsAppGroupIntake.findUnique({ where: { id } });
    if (!existing) return notFound("Intake entry not found.");
    if (existing.status === "APPROVED") {
      return badRequest("This entry was already approved.");
    }
    if (existing.status === "DISMISSED") {
      return badRequest("Restore this dismissed entry to Pending before approving.");
    }
    if (!existing.employeeId) {
      return badRequest("Assign the MR before approving.");
    }

    if (existing.eventType === "CASH_COLLECTED") {
      if (!existing.chemistId) {
        return badRequest("Select the Chemist before approving a Cash Collected entry.");
      }
      const amt = Number(existing.amount || 0);
      if (!(amt > 0)) {
        return badRequest("Enter a valid positive cash amount before approving.");
      }
    } else if (existing.eventType === "SAMPLE_GIVEN") {
      if (!existing.productId) {
        return badRequest("Select the Product before approving a Sample Given entry.");
      }
      if (!existing.quantity || existing.quantity <= 0) {
        return badRequest("Enter a valid sample quantity before approving.");
      }
    } else if (existing.eventType === "BOXES_PLACED" || existing.eventType === "PRODUCT_PLACED") {
      if (!existing.quantity || existing.quantity <= 0) {
        return badRequest("Enter a valid box/product quantity before approving.");
      }
    } else {
      return badRequest("Select a valid event type before approving.");
    }

    const approved = await db.$transaction(async (tx) => {
      let linkedVisitId: string | null = null;
      let linkedCollectionId: string | null = null;
      let linkedSampleId: string | null = null;

      if (existing.eventType === "CASH_COLLECTED") {
        const chemist = await tx.chemist.findUnique({ where: { id: existing.chemistId! } });
        if (!chemist) throw new Error("Selected chemist not found.");
        const amt = Number(existing.amount);
        const refNumber = `WA-GRP-${existing.id.slice(0, 8).toUpperCase()}`;

        const collection = await tx.collection.create({
          data: {
            employeeId: existing.employeeId!,
            chemistId: chemist.id,
            amount: amt,
            refNumber,
            createdAt: existing.messageTimestamp,
          },
        });
        linkedCollectionId = collection.id;

        await postAutoLedger(tx, {
          sourceType: "COLLECTION",
          sourceId: collection.id,
          date: collection.createdAt,
          narration: `WhatsApp Group Collection from ${chemist.name} (${refNumber})`,
          lines: [
            { accountCode: SYSTEM_ACCOUNT_CODES.cash, debit: amt },
            { accountCode: SYSTEM_ACCOUNT_CODES.accountsReceivable, credit: amt },
          ],
        });

        await CreditAgentsService.reconcileChemistInvoicePaidStatus(tx, chemist.id);
      } else {
        // Find matching same-day IST visit for MR (+ optional chemist/doctor), or create one cleanly with locationUnavailable=true
        const { start, end } = istDayBounds(existing.messageTimestamp);
        let visit = await tx.visit.findFirst({
          where: {
            employeeId: existing.employeeId!,
            createdAt: { gte: start, lte: end },
            ...(existing.chemistId ? { chemistId: existing.chemistId } : {}),
            ...(!existing.chemistId && existing.doctorId ? { doctorId: existing.doctorId } : {}),
          },
          orderBy: { createdAt: "desc" },
        });

        const noteTag = `[WA Group ${existing.eventType}] ${existing.rawMessage.slice(0, 240)}`;
        if (!visit) {
          visit = await tx.visit.create({
            data: {
              employeeId: existing.employeeId!,
              chemistId: existing.chemistId ?? null,
              doctorId: existing.doctorId ?? null,
              purpose:
                existing.eventType === "SAMPLE_GIVEN"
                  ? "WhatsApp Group Sample Distribution"
                  : "WhatsApp Group Box Placement",
              feedback: noteTag,
              latitude: 0,
              longitude: 0,
              locationUnavailable: true,
              boxesPlaced:
                existing.eventType === "BOXES_PLACED" || existing.eventType === "PRODUCT_PLACED"
                  ? existing.quantity!
                  : null,
              createdAt: existing.messageTimestamp,
            },
          });
        } else if (existing.eventType === "BOXES_PLACED" || existing.eventType === "PRODUCT_PLACED") {
          visit = await tx.visit.update({
            where: { id: visit.id },
            data: {
              boxesPlaced: (visit.boxesPlaced ?? 0) + existing.quantity!,
              feedback: visit.feedback ? `${visit.feedback}\n${noteTag}` : noteTag,
            },
          });
        }
        linkedVisitId = visit.id;

        if (existing.eventType === "SAMPLE_GIVEN") {
          const sample = await tx.sample.create({
            data: {
              visitId: visit.id,
              productId: existing.productId!,
              quantity: existing.quantity!,
              createdAt: existing.messageTimestamp,
            },
          });
          linkedSampleId = sample.id;

          // Safely deduct carried sample stock only if sufficient quantity exists
          await tx.sampleInventory.updateMany({
            where: {
              employeeId: existing.employeeId!,
              productId: existing.productId!,
              quantity: { gte: existing.quantity! },
            },
            data: { quantity: { decrement: existing.quantity! } },
          });
        }
      }

      return tx.whatsAppGroupIntake.update({
        where: { id: existing.id },
        data: {
          status: "APPROVED",
          linkedVisitId,
          linkedCollectionId,
          linkedSampleId,
          reviewedById: req.user.sub,
          reviewedAt: new Date(),
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
      });
    });

    if (approved.eventType === "CASH_COLLECTED") {
      CacheService.invalidate("invoices_totals_");
    }

    return ok({
      row: {
        ...approved,
        amount: approved.amount !== null ? Number(approved.amount) : null,
      },
    });
  } catch (err: unknown) {
    console.error("[POST /api/admin/whatsapp-intake/[id]/approve]", err);
    const msg = err instanceof Error ? err.message : "Failed to approve intake entry.";
    return apiError("INTERNAL_SERVER_ERROR", msg, 500);
  }
}

export const POST = withAuth(approveIntake, [Role.ADMIN, Role.MD]);
