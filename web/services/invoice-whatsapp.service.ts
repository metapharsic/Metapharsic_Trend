import { db } from "@/lib/db";
import { sendWhatsAppTemplate } from "@/lib/whatsapp";
import {
  InvoiceMessageData,
  formatInvoiceMessage,
  normalizeIndianMobile,
  templateParams,
} from "@/lib/invoice-whatsapp";

/**
 * Sends invoice details to the billed party on WhatsApp.
 *
 * Automatic sending needs the Cloud API credentials AND an approved message
 * template (WHATSAPP_INVOICE_TEMPLATE): Meta does not deliver free-form text to
 * a customer who has not messaged the business in the last 24 hours. Without a
 * template, or if the API call fails, the caller gets a pre-filled wa.me link.
 */
export async function dispatchInvoiceWhatsApp(
  invoiceIdOrOrderId: string,
  opts: { senderId?: string; employeeScopeId?: string } = {}
) {
  const invoice = await db.invoice.findFirst({
    where: {
      OR: [{ id: invoiceIdOrOrderId }, { orderId: invoiceIdOrOrderId }],
      ...(opts.employeeScopeId ? { order: { employeeId: opts.employeeScopeId } } : {}),
    },
    include: { order: { include: { chemist: true, doctor: true, items: { include: { product: true } } } } },
  });
  if (!invoice) return null;

  const company = await db.companySettings.findUnique({ where: { id: "singleton" } });
  const { order } = invoice;
  const partyName = invoice.partyName || order.chemist?.name || order.doctor?.fullName || "Customer";

  const data: InvoiceMessageData = {
    companyName: company?.name || "Metapharsic Lifesciences",
    companyPhone: company?.phone,
    invoiceNo: invoice.invoiceNo,
    date: invoice.createdAt,
    dueDate: invoice.dueDate,
    partyName,
    items: order.items.map((i) => ({
      name: i.product.name,
      quantity: i.quantity,
      freeQty: i.freeQty ?? 0,
      price: Number(i.price),
    })),
    totalDiscount: Number(invoice.totalDiscount ?? 0),
    totalGst: Number(invoice.totalGst ?? 0),
    roundOff: Number(invoice.roundOff ?? 0),
    grandTotal: Number(invoice.grandTotal ?? invoice.amount),
    paid: invoice.paid,
    bankName: company?.bankName,
    accountNo: company?.accountNo,
    ifscCode: company?.ifscCode,
    upiId: company?.upiId,
  };

  const message = formatInvoiceMessage(data);
  const phone = normalizeIndianMobile(invoice.partyPhone || order.chemist?.mobile || order.doctor?.mobile);
  if (!phone) {
    return { sent: false, reason: "no_valid_phone" as const, phone: null, waUrl: null, message };
  }
  const waUrl = `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;

  const template = process.env.WHATSAPP_INVOICE_TEMPLATE;
  if (!template) {
    return { sent: false, reason: "not_configured" as const, phone, waUrl, message };
  }

  const result = await sendWhatsAppTemplate(
    phone,
    template,
    process.env.WHATSAPP_INVOICE_TEMPLATE_LANG || "en",
    templateParams(data)
  ).catch(() => ({ sent: false, reason: "api_error" as const }));

  const reason = "reason" in result ? result.reason : undefined;

  // The audit log must never turn a sent message into a reported failure.
  await db.whatsAppDispatchLog
    .create({
      data: {
        senderId: opts.senderId ?? null,
        employeeId: order.employeeId,
        recipientPhone: phone,
        recipientName: partyName,
        targetType: "INVOICE",
        period: "custom",
        messageText: message,
        sent: result.sent,
        status: result.sent ? "SENT" : "FAILED",
        reason: reason ?? null,
      },
    })
    .catch((e) => console.warn("[invoice-whatsapp] log failed:", e));

  return { sent: result.sent, reason, phone, waUrl, message };
}

/** Fire-and-forget send after invoice creation. Off unless WHATSAPP_INVOICE_AUTO_SEND=true. */
export function autoSendInvoiceWhatsApp(invoiceId: string, senderId?: string): void {
  if (process.env.WHATSAPP_INVOICE_AUTO_SEND !== "true" || !process.env.WHATSAPP_INVOICE_TEMPLATE) return;
  void dispatchInvoiceWhatsApp(invoiceId, { senderId }).catch((e) =>
    console.error("[invoice-whatsapp] auto send failed:", invoiceId, e)
  );
}
