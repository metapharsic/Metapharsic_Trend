import { Role } from "@prisma/client";
import { z } from "zod";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { PurchaseBusinessError, PurchaseInvoiceService } from "@/services/purchase-invoice.service";

const emptyToNull = (v: unknown) => (v === "" || v === null || v === undefined ? null : v);

const PaymentSchema = z.object({
  amount: z.coerce.number().positive("Payment amount must be greater than zero"),
  mode: z.preprocess(emptyToNull, z.string().max(40).nullable().optional()).transform((v) => v || "NEFT"),
  referenceNo: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  paidAt: z.preprocess(emptyToNull, z.string().nullable().optional()),
  notes: z.preprocess(emptyToNull, z.string().max(300).nullable().optional()),
});

async function recordSupplierPayment(
  req: AuthedRequest,
  context: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const purchaseInvoiceId = String(context.params.id ?? "").trim();
    if (!purchaseInvoiceId) {
      return badRequest("Purchase invoice id is required");
    }

    const body = await req.json();
    const parsed = PaymentSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return badRequest(issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid payment payload", parsed.error.flatten());
    }

    const result = await PurchaseInvoiceService.recordPayment(purchaseInvoiceId, parsed.data, req.user.sub);
    return ok(result);
  } catch (err: any) {
    if (err instanceof PurchaseBusinessError) {
      return apiError(err.code, err.message, err.statusCode, err.details);
    }
    console.error("[POST /api/purchase-invoices/[id]/payments]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to record supplier payment", 500);
  }
}

export const POST = withAuth(recordSupplierPayment, [Role.ADMIN, Role.FINANCE]);
