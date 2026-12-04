import { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, notFound, unauthorized, apiError } from "@/lib/api-response";
import { dispatchInvoiceWhatsApp } from "@/services/invoice-whatsapp.service";

/**
 * POST /api/invoices/[id]/whatsapp
 * Sends the invoice to the billed party, or returns a pre-filled wa.me link.
 */
async function sendInvoice(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    // Same scope as GET /api/invoices: an MR only reaches invoices for orders they booked.
    let employeeScopeId: string | undefined;
    if (req.user.role === Role.MR) {
      const employee = await db.employee.findUnique({ where: { userId: req.user.sub } });
      if (!employee) return unauthorized("Employee record not found");
      employeeScopeId = employee.id;
    }

    const result = await dispatchInvoiceWhatsApp(String(params.id ?? ""), {
      senderId: req.user.sub,
      employeeScopeId,
    });
    if (!result) return notFound("Invoice not found");

    return ok(result);
  } catch (err) {
    console.error("[POST /api/invoices/[id]/whatsapp]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to send invoice on WhatsApp", 500);
  }
}

export const POST = withAuth(sendInvoice, [Role.ADMIN, Role.MD, Role.ASM, Role.MR, Role.FINANCE]);
