import {
  appendCsvWatermark,
  applyWorkbookWatermark,
  buildWatermarkMetadata,
  DEFAULT_WATERMARK_COMPANY,
  DEFAULT_WATERMARK_PLATFORM,
  injectHtmlWatermark,
} from "@/lib/watermark";

export interface ExportablePurchaseItem {
  lineNo: number;
  productNameSnapshot: string;
  hsnCode: string | null;
  packSize: string | null;
  qty: number;
  freeQty: number;
  batchNo: string;
  manufacturerName: string | null;
  expLabelRaw: string | null;
  expDate: string | null;
  oldMrp: number | null;
  mrp: number;
  rate: number;
  discountPct: number;
  gstPct: number;
  taxAmount: number;
  taxableAmount: number;
  lineTotal: number;
}

export interface ExportablePurchaseInvoice {
  id: string;
  invoiceNo: string;
  invoiceType: string;
  paymentTermsType: string;
  invoiceDate: string;
  dueDate: string | null;
  lrNo: string | null;
  lrDate: string | null;
  cases: number;
  transport: string | null;
  weight: string | null;
  eWayBillNo: string | null;
  deliveryAt: string | null;
  irnNo: string | null;
  ackNo: string | null;
  targetInventoryScope: "COMPANY" | "PCD";
  taxSplit: string;
  totalItems: number;
  totalQty: number;
  totalFreeQty: number;
  taxableTotal: number;
  totalGst: number;
  crDrNoteAmount: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  status: string;
  supplier: {
    name: string;
    gstin: string | null;
    dlNo20B: string | null;
    dlNo21B: string | null;
    bankName: string | null;
    accountNo: string | null;
    ifscCode: string | null;
    jurisdictionCity: string | null;
    lateInterestPct: number;
  };
  items: ExportablePurchaseItem[];
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function inrText(val: number): string {
  const abs = Math.abs(val);
  const s = `₹${abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return val < -0.004 ? `(${s})` : s;
}

export async function downloadPurchaseImportTemplateXlsx(): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Supplier Invoice Import");
  ws.addRow([
    "S.N",
    "HSN",
    "Product Name",
    "Pack",
    "Qty",
    "Free",
    "Batch",
    "Mfg",
    "Exp",
    "OLD MRP",
    "NEW MRP",
    "Rate",
    "Dis",
    "IGST",
    "Value",
  ]);
  ws.addRow([
    1,
    "21069099",
    "UBICO-Q10",
    "3*10",
    12,
    0,
    "ASS-26581",
    "LAKRA",
    "2/28",
    1350.0,
    1320.0,
    162.0,
    0,
    5.0,
    97.2,
  ]);
  ws.getRow(1).eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "0F172A" } };
  });
  [6, 12, 26, 10, 8, 8, 14, 12, 8, 11, 11, 11, 8, 8, 11].forEach((w, i) => (ws.getColumn(i + 1).width = w));
  const buf = await wb.xlsx.writeBuffer();
  triggerBlobDownload(
    new Blob([buf as ArrayBuffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    "Purchase_Invoice_GRN_Import_Template.xlsx"
  );
}

export async function buildPurchaseRegisterWorkbookXlsx(invoices: ExportablePurchaseInvoice[], generatedBy = "Admin") {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = `${generatedBy} · ${DEFAULT_WATERMARK_COMPANY}`;
  wb.created = new Date();

  const ws1 = wb.addWorksheet("Purchase Register", { views: [{ state: "frozen", ySplit: 3 }] });
  ws1.mergeCells("A1:N1");
  ws1.getCell("A1").value = "TREND MR — INWARD PURCHASE BILLS, INPUT GST & ACCOUNTS PAYABLE REGISTER";
  ws1.getCell("A1").font = { name: "Segoe UI", size: 13, bold: true, color: { argb: "FFFFFF" } };
  ws1.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "0F172A" } };
  const h1 = ws1.getRow(3);
  h1.values = [
    "Invoice No",
    "Date",
    "Supplier",
    "Supplier GSTIN",
    "Target Pool",
    "Tax Split",
    "Items",
    "Total Qty",
    "Taxable (INR)",
    "Input GST (INR)",
    "Round Off",
    "Grand Total (INR)",
    "Paid (INR)",
    "AP Status",
  ];
  h1.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFF" }, size: 9.5 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "1E293B" } };
  });

  invoices.forEach((inv, idx) => {
    const r = ws1.getRow(4 + idx);
    r.values = [
      inv.invoiceNo,
      inv.invoiceDate.slice(0, 10),
      inv.supplier.name,
      inv.supplier.gstin || "—",
      inv.targetInventoryScope,
      inv.taxSplit,
      inv.totalItems,
      inv.totalQty,
      inv.taxableTotal,
      inv.totalGst,
      inv.roundOff,
      inv.grandTotal,
      inv.paidAmount,
      inv.status,
    ];
    [9, 10, 11, 12, 13].forEach((c) => (r.getCell(c).numFmt = "₹#,##0.00"));
  });
  [18, 13, 24, 18, 12, 11, 8, 10, 14, 14, 11, 15, 14, 12].forEach((w, i) => (ws1.getColumn(i + 1).width = w));

  const ws2 = wb.addWorksheet("Line Items & Batch MRP Audit", { views: [{ state: "frozen", ySplit: 3 }] });
  ws2.mergeCells("A1:P1");
  ws2.getCell("A1").value = "PURCHASE INVOICE LINE ITEMS, CONTRACT MANUFACTURER & OLD-TO-NEW MRP REVISIONS";
  ws2.getCell("A1").font = { name: "Segoe UI", size: 12, bold: true, color: { argb: "FFFFFF" } };
  ws2.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "0F172A" } };
  const h2 = ws2.getRow(3);
  h2.values = [
    "Invoice No",
    "Pool",
    "S.N",
    "HSN",
    "Product Name",
    "Pack",
    "Qty",
    "Free",
    "Batch No",
    "Mfg (Maker)",
    "Exp",
    "OLD MRP",
    "NEW MRP",
    "Purchase Rate",
    "GST %",
    "Taxable Value",
  ];
  h2.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFF" }, size: 9.5 };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "065F46" } };
  });

  let rowIdx = 4;
  for (const inv of invoices) {
    for (const it of inv.items) {
      const r = ws2.getRow(rowIdx++);
      r.values = [
        inv.invoiceNo,
        inv.targetInventoryScope,
        it.lineNo,
        it.hsnCode || "—",
        it.productNameSnapshot,
        it.packSize || "—",
        it.qty,
        it.freeQty,
        it.batchNo,
        it.manufacturerName || "—",
        it.expLabelRaw || it.expDate?.slice(0, 10) || "—",
        it.oldMrp ?? 0,
        it.mrp,
        it.rate,
        it.gstPct / 100,
        it.taxableAmount,
      ];
      [12, 13, 14, 16].forEach((c) => (r.getCell(c).numFmt = "₹#,##0.00"));
      r.getCell(15).numFmt = "0.0%";
    }
  }
  [16, 10, 6, 12, 26, 10, 8, 8, 14, 13, 9, 12, 12, 12, 9, 14].forEach((w, i) => (ws2.getColumn(i + 1).width = w));

  applyWorkbookWatermark(wb, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: "Inward Purchase Invoices & Multi-Batch GRN Register",
  });

  const buf = await wb.xlsx.writeBuffer();
  return new Uint8Array(buf as ArrayBuffer);
}

export async function downloadPurchaseExcel(invoices: ExportablePurchaseInvoice[], generatedBy = "Admin") {
  const bytes = await buildPurchaseRegisterWorkbookXlsx(invoices, generatedBy);
  triggerBlobDownload(
    new Blob([bytes as unknown as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `Purchase_GRN_Register_${new Date().toISOString().slice(0, 10)}.xlsx`
  );
}

export function buildPurchaseCsv(invoices: ExportablePurchaseInvoice[]): string {
  const lines = [
    ["Invoice No", "Date", "Supplier", "GSTIN", "Pool", "S.N", "HSN", "Product", "Pack", "Qty", "Free", "Batch", "Mfg", "Exp", "OLD MRP", "NEW MRP", "Rate", "GST%", "Tax Value", "Line Taxable", "Bill Grand Total", "Status"]
      .map(csvCell)
      .join(","),
    ...invoices.flatMap((inv) =>
      inv.items.map((it) =>
        [
          inv.invoiceNo,
          inv.invoiceDate.slice(0, 10),
          inv.supplier.name,
          inv.supplier.gstin || "",
          inv.targetInventoryScope,
          it.lineNo,
          it.hsnCode || "",
          it.productNameSnapshot,
          it.packSize || "",
          it.qty,
          it.freeQty,
          it.batchNo,
          it.manufacturerName || "",
          it.expLabelRaw || "",
          it.oldMrp ?? 0,
          it.mrp,
          it.rate,
          it.gstPct,
          it.taxAmount,
          it.taxableAmount,
          inv.grandTotal,
          inv.status,
        ]
          .map(csvCell)
          .join(",")
      )
    ),
  ];
  return appendCsvWatermark("\uFEFF" + lines.join("\r\n"), {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: "Purchase GRN & Input GST Register",
  });
}

export function downloadPurchaseCsv(invoices: ExportablePurchaseInvoice[]) {
  triggerBlobDownload(
    new Blob([buildPurchaseCsv(invoices)], { type: "text/csv;charset=utf-8;" }),
    `Purchase_GRN_Register_${new Date().toISOString().slice(0, 10)}.csv`
  );
}

export function buildPurchaseHtml(invoices: ExportablePurchaseInvoice[], generatedBy = "Admin"): string {
  const totalPayable = invoices.reduce((s, x) => s + Math.max(0, x.grandTotal - x.paidAmount), 0);
  const totalItc = invoices.reduce((s, x) => s + x.totalGst, 0);
  const rows = invoices
    .map(
      (inv) => `<tr>
        <td><strong>${escHtml(inv.invoiceNo)}</strong><div class="sub">${escHtml(inv.invoiceDate.slice(0, 10))} · ${escHtml(inv.paymentTermsType)}</div></td>
        <td><strong>${escHtml(inv.supplier.name)}</strong><div class="sub">GSTIN: ${escHtml(inv.supplier.gstin || "—")} · ${escHtml(inv.supplier.jurisdictionCity || "")}</div></td>
        <td>${escHtml(inv.targetInventoryScope)} · ${escHtml(inv.taxSplit)}</td>
        <td class="r">${inv.totalItems} / ${inv.totalQty}</td>
        <td class="r">${inrText(inv.taxableTotal)}</td>
        <td class="r">${inrText(inv.totalGst)}</td>
        <td class="r"><strong>${inrText(inv.grandTotal)}</strong></td>
        <td class="r">${inrText(Math.max(0, inv.grandTotal - inv.paidAmount))}</td>
        <td>${escHtml(inv.status)}</td>
      </tr>`
    )
    .join("");

  return injectHtmlWatermark(
    `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8" /><title>Purchase & GRN Register</title>
<style>
  @page { size: landscape; margin: 10mm; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 18px; font-size: 11px; }
  .hero { background: #0f172a; color: #fff; padding: 14px 18px; border-radius: 10px; margin-bottom: 14px; }
  .hero h1 { margin: 0; font-size: 18px; }
  .hero p { margin: 4px 0 0; color: #cbd5e1; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; background: #fff; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
  th { background: #1e293b; color: #fff; text-align: left; font-size: 10px; text-transform: uppercase; }
  .sub { font-size: 9.5px; color: #64748b; }
  .r { text-align: right; font-variant-numeric: tabular-nums; }
</style></head><body>
  <div class="hero">
    <h1>Inward Purchase Invoices, Input GST Credit &amp; Payable Register</h1>
    <p>Generated by ${escHtml(generatedBy)} · ${invoices.length} Invoices · Input GST ITC: ${inrText(totalItc)} · Open Payables: ${inrText(totalPayable)}</p>
  </div>
  <table>
    <thead><tr><th>Invoice</th><th>Supplier</th><th>Pool / Tax</th><th>Items / Qty</th><th>Taxable</th><th>Input GST</th><th>Grand Total</th><th>Balance Due</th><th>Status</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body></html>`,
    { companyName: DEFAULT_WATERMARK_COMPANY, platform: DEFAULT_WATERMARK_PLATFORM, documentTitle: "Purchase GRN Register" }
  );
}

export function downloadPurchaseHtml(invoices: ExportablePurchaseInvoice[], generatedBy = "Admin") {
  triggerBlobDownload(
    new Blob([buildPurchaseHtml(invoices, generatedBy)], { type: "text/html;charset=utf-8;" }),
    `Purchase_GRN_Register_${new Date().toISOString().slice(0, 10)}.html`
  );
}

export function printPurchasePdf(invoices: ExportablePurchaseInvoice[], generatedBy = "Admin") {
  const html = buildPurchaseHtml(invoices, generatedBy);
  const win = window.open("", "_blank", "width=1100,height=780");
  if (!win) return downloadPurchaseHtml(invoices, generatedBy);
  win.document.open();
  win.document.write(html);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}

export function downloadPurchaseJson(invoices: ExportablePurchaseInvoice[], generatedBy = "Admin") {
  const json = JSON.stringify(
    {
      _watermark: buildWatermarkMetadata({ documentTitle: "Inward Purchase Invoices & Batch GRN Audit" }),
      generatedAt: new Date().toISOString(),
      generatedBy,
      totalInvoices: invoices.length,
      invoices,
    },
    null,
    2
  );
  triggerBlobDownload(
    new Blob([json], { type: "application/json;charset=utf-8;" }),
    `Purchase_GRN_Audit_${new Date().toISOString().slice(0, 10)}.json`
  );
}
