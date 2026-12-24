import { Role } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, notFound, apiError } from "@/lib/api-response";

const UpdateIntakeSchema = z.object({
  status: z.enum(["PENDING", "DISMISSED"]).optional(),
  eventType: z.enum(["BOXES_PLACED", "PRODUCT_PLACED", "SAMPLE_GIVEN", "CASH_COLLECTED", "UNKNOWN"]).optional(),
  employeeId: z.string().uuid().nullable().optional(),
  chemistId: z.string().uuid().nullable().optional(),
  doctorId: z.string().uuid().nullable().optional(),
  productId: z.string().uuid().nullable().optional(),
  quantity: z.coerce.number().int().positive().nullable().optional(),
  amount: z.coerce.number().positive().nullable().optional(),
  reviewNotes: z.string().max(500).nullable().optional(),
});

async function patchIntake(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const existing = await db.whatsAppGroupIntake.findUnique({ where: { id } });
    if (!existing) return notFound("Intake entry not found.");
    if (existing.status === "APPROVED") {
      return badRequest("Approved entries cannot be modified or dismissed.");
    }

    const body = await req.json();
    const parsed = UpdateIntakeSchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const updated = await db.whatsAppGroupIntake.update({
      where: { id },
      data: {
        ...parsed.data,
        ...(parsed.data.status === "DISMISSED"
          ? { reviewedById: req.user.sub, reviewedAt: new Date() }
          : {}),
      },
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, phone: true } },
      },
    });

    return ok({
      row: {
        ...updated,
        amount: updated.amount !== null ? Number(updated.amount) : null,
      },
    });
  } catch (err) {
    console.error("[PATCH /api/admin/whatsapp-intake/[id]]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to update intake entry.", 500);
  }
}

export const PATCH = withAuth(patchIntake, [Role.ADMIN, Role.MD]);
