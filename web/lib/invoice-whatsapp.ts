// Pure formatting helpers for the invoice WhatsApp message (no DB access).

export interface InvoiceMessageData {
  companyName: string;
  companyPhone?: string | null;
  invoiceNo: string;
  date: Date;
  dueDate?: Date | null;
  partyName: string;
  items: Array<{ name: string; quantity: number; freeQty: number; price: number }>;
  totalDiscount: number;
  totalGst: number;
  roundOff: number;
  grandTotal: number;
  paid: boolean;
  bankName?: string | null;
  accountNo?: string | null;
  ifscCode?: string | null;
  upiId?: string | null;
}

const MAX_ITEMS = 20;

export const inr = (n: number) =>
  "₹" + n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const indianDate = (d: Date) =>
  d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Returns digits with country code (e.g. 919876543210), or null if unusable. */
export function normalizeIndianMobile(raw: string | null | undefined): string | null {
  if (!raw) return null;
  // A field may hold several numbers ("98480 12345 / 040-2715..."); use the first.
  let d = raw.split(/[,/;|]/)[0].replace(/\D/g, "");
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d)) return "91" + d;
  if (d.length === 12 && /^91[6-9]/.test(d)) return d;
  return null;
}

export function itemLines(data: InvoiceMessageData): string[] {
  const lines = data.items.slice(0, MAX_ITEMS).map(
    (i, n) => `${n + 1}. ${i.name} - ${i.quantity}${i.freeQty ? ` + ${i.freeQty} free` : ""} x ${inr(i.price)}`
  );
  if (data.items.length > MAX_ITEMS) lines.push(`...and ${data.items.length - MAX_ITEMS} more items`);
  return lines;
}

export function paymentLine(d: InvoiceMessageData): string {
  const parts: string[] = [];
  if (d.upiId) parts.push(`UPI: ${d.upiId}`);
  if (d.accountNo) parts.push(`${d.bankName ?? "Bank"} A/C ${d.accountNo}${d.ifscCode ? `, IFSC ${d.ifscCode}` : ""}`);
  return parts.join(" | ");
}

export function formatInvoiceMessage(d: InvoiceMessageData): string {
  const payment = paymentLine(d);
  return [
    `*${d.companyName}*`,
    `*Tax Invoice ${d.invoiceNo}*`,
    `Date: ${indianDate(d.date)}`,
    `Billed to: ${d.partyName}`,
    "",
    "*Items*",
    ...itemLines(d),
    "",
    d.totalDiscount ? `Discount: ${inr(d.totalDiscount)}` : null,
    `GST: ${inr(d.totalGst)}`,
    d.roundOff ? `Round off: ${inr(d.roundOff)}` : null,
    `*Invoice amount: ${inr(d.grandTotal)}*`,
    `Status: ${d.paid ? "PAID" : "PAYMENT DUE"}`,
    !d.paid && d.dueDate ? `Due date: ${indianDate(d.dueDate)}` : null,
    !d.paid && payment ? `Pay via ${payment}` : null,
    "",
    d.companyPhone ? `Queries: ${d.companyPhone}` : null,
    "Thank you for your business.",
  ]
    .filter((l) => l !== null)
    .join("\n");
}

/** Values for the approved template's {{1}}..{{7}}. Meta rejects newlines in parameters. */
export function templateParams(d: InvoiceMessageData): string[] {
  const items = itemLines(d).join("; ");
  return [
    d.partyName,
    d.invoiceNo,
    indianDate(d.date),
    inr(d.grandTotal),
    d.paid ? "Paid" : d.dueDate ? `Due on ${indianDate(d.dueDate)}` : "Payment due",
    items.length > 600 ? items.slice(0, 597) + "..." : items || "-",
    d.paid ? "No payment required" : paymentLine(d) || "-",
  ].map((v) => v.replace(/\s+/g, " ").trim());
}
