"use client";

import React from "react";
import { DocumentWatermark } from "@/components/ui/document-watermark";
import { computeFreeStripsValue, computeLineTotalsWithSplit, mrpDiscountPct, round2 } from "@/lib/gst";

export interface InvoiceOrderItem {
  id: string;
  quantity: number;
  price: string;
  hsnCode: string | null;
  batchNo: string | null;
  mfgDate: string | null;
  expDate: string | null;
  packSize: string | null;
  freeQty: number;
  mrp: string | null;
  discountPct: string;
  gstPct: string;
  product: { id: string; name: string; sku: string };
}

export interface InvoiceRecord {
  invoiceNo: string;
  amount: string;
  paid: boolean;
  createdAt: string;
  partyName: string | null;
  partyGstNo: string | null;
  partyAddress: string | null;
  partyDlNo: string | null;
  partyPhone: string | null;
  lrNo: string | null;
  lrDate: string | null;
  cases: number | null;
  dueDate: string | null;
  transport: string | null;
  vehicleNo: string | null;
  totalItems: number | null;
  totalQty: number | null;
  totalDiscount: string | null;
  totalGst: string | null;
  roundOff: string;
  grandTotal: string | null;
  pricingMode?: string | null;
}

export interface InvoiceCompanySettings {
  name: string;
  address: string;
  phone: string | null;
  panNo: string | null;
  dlNo1: string | null;
  dlNo2: string | null;
  gstin: string | null;
  bankName: string | null;
  bankBranch: string | null;
  accountNo: string | null;
  ifscCode: string | null;
  upiId: string | null;
  terms: string | null;
  logoUrl: string | null;
}

export interface InvoiceOrderDetail {
  id: string;
  status: string;
  createdAt: string;
  chemist: {
    name: string;
    billingName?: string | null;
    contactPerson?: string | null;
    address: string;
    mobile: string | null;
    email?: string | null;
    gstNo: string | null;
    licenseNo?: string | null;
    dlExpiryDate?: string | null;
    dlStatus?: string | null;
    subArea?: string | null;
    beatName?: string | null;
    territory?: { id: string; name: string } | null;
  } | null;
  doctor: {
    fullName: string;
    clinicAddress: string;
    mobile: string | null;
    subArea?: string | null;
    beatName?: string | null;
    territory?: { id: string; name: string } | null;
  } | null;
  distributor: { name: string; address: string; gstNo: string | null };
  employee: { firstName: string; lastName: string } | null;
  items: InvoiceOrderItem[];
  invoice: InvoiceRecord | null;
}

export function formatInvoiceMoney(value: number | string): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

export function formatInvoiceDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

export function getStateFromGstin(gstin: string | null): { code: string; name: string } {
  if (!gstin || gstin.trim().length < 2) return { code: "—", name: "—" };
  const prefix = gstin.trim().slice(0, 2);
  const STATE_CODES: Record<string, string> = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "27": "Maharashtra", "28": "Andhra Pradesh", "29": "Karnataka", "30": "Goa", "32": "Kerala",
    "33": "Tamil Nadu", "36": "Telangana", "37": "Andhra Pradesh",
  };
  return { code: prefix, name: STATE_CODES[prefix] || "State Code " + prefix };
}

export function amountToWords(num: number): string {
  const a = [
    "", "One ", "Two ", "Three ", "Four ", "Five ", "Six ", "Seven ", "Eight ", "Nine ",
    "Ten ", "Eleven ", "Twelve ", "Thirteen ", "Fourteen ", "Fifteen ", "Sixteen ", "Seventeen ", "Eighteen ", "Nineteen ",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const rounded = Math.round(Number(num) || 0);
  if (rounded === 0) return "INR ZERO ONLY";
  const inWords = (n: number): string => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + " " + a[n % 10];
    if (n < 1000) return a[Math.floor(n / 100)] + "Hundred " + inWords(n % 100);
    if (n < 100000) return inWords(Math.floor(n / 1000)) + "Thousand " + inWords(n % 1000);
    if (n < 10000000) return inWords(Math.floor(n / 100000)) + "Lakh " + inWords(n % 100000);
    return inWords(Math.floor(n / 10000000)) + "Crore " + inWords(n % 10000000);
  };
  return `INR ${inWords(rounded).replace(/\s+/g, " ").trim().toUpperCase()} ONLY`;
}

function pickNonEmpty(...values: Array<string | null | undefined>): string | null {
  for (const v of values) {
    if (typeof v === "string" && v.trim().length > 0) return v.trim();
  }
  return null;
}

export interface ResolvedBuyerDetails {
  buyerName: string;
  buyerAddress: string;
  buyerGstin: string | null;
  buyerDlNo: string | null;
  buyerDlExpiry: string | null;
  buyerPhone: string | null;
  buyerContactPerson: string | null;
  buyerEmail: string | null;
  buyerTerritory: string | null;
  buyerSubArea: string | null;
  buyerBeat: string | null;
}

function isPlaceholderEntityName(value: string | null | undefined): boolean {
  if (!value) return true;
  return /^(address|name|shop|store|n\/?a|unknown|customer|chemist|-+|\.+)$/i.test(value.trim());
}

export function resolveInvoiceBuyerDetails(order: {
  invoice?: Partial<InvoiceRecord> | null;
  chemist?: InvoiceOrderDetail["chemist"];
  doctor?: InvoiceOrderDetail["doctor"];
}): ResolvedBuyerDetails {
  const inv = order.invoice;
  const chemistName = pickNonEmpty(order.chemist?.name);
  const chemistHasValidName = chemistName !== null && !isPlaceholderEntityName(chemistName);

  // Prefer the live Master Profile legal entity name (`chemist.name`) over stale
  // invoice snapshots so updates made in Master Profiles reflect immediately on print.
  // Skip placeholder records (e.g. "Address") so real invoice snapshots stay protected.
  let buyerName =
    (chemistHasValidName ? chemistName : null) ||
    pickNonEmpty(inv?.partyName, order.chemist?.billingName, order.chemist?.name, order.doctor?.fullName) ||
    "—";
  const buyerAddress =
    (chemistHasValidName
      ? pickNonEmpty(order.chemist?.address, inv?.partyAddress, order.doctor?.clinicAddress)
      : pickNonEmpty(inv?.partyAddress, order.chemist?.address, order.doctor?.clinicAddress)) || "—";
  let buyerGstin = chemistHasValidName
    ? pickNonEmpty(order.chemist?.gstNo, inv?.partyGstNo)
    : pickNonEmpty(inv?.partyGstNo, order.chemist?.gstNo);
  let buyerDlNo = chemistHasValidName
    ? pickNonEmpty(order.chemist?.licenseNo, inv?.partyDlNo)
    : pickNonEmpty(inv?.partyDlNo, order.chemist?.licenseNo);
  const buyerPhone = pickNonEmpty(order.chemist?.mobile, inv?.partyPhone, order.doctor?.mobile);
  const rawBillingName = pickNonEmpty(order.chemist?.billingName);
  const buyerContactPerson = pickNonEmpty(
    order.chemist?.contactPerson,
    rawBillingName && rawBillingName.toLowerCase() !== buyerName.toLowerCase() ? rawBillingName : null
  );
  const buyerEmail = pickNonEmpty(order.chemist?.email);
  const buyerDlExpiry = order.chemist?.dlExpiryDate ?? null;

  // Guard against legacy rows where a Drug Licence was typed into GSTIN or Party Name
  if (buyerGstin && /\blicen[cs]e\b|\bd\.?\s*l\.?\s*no\b/i.test(buyerGstin)) {
    if (!buyerDlNo) {
      buyerDlNo = buyerGstin.replace(/^(?:drug\s*)?(?:licen[cs]e|d\.?\s*l\.?)\s*(?:no\.?|number)?\s*(?:is|:|-)?\s*/i, "").trim() || buyerGstin;
    }
    buyerGstin = null;
  }
  if (!buyerDlNo && buyerName !== "—") {
    const embedded = buyerName.match(/\bD\.?\s*L\.?\s*(?:No\.?)?\s*[:\-]?\s*([A-Za-z0-9\/\-]{4,})/i);
    if (embedded?.[1]) {
      buyerDlNo = embedded[1].trim();
    }
  }

  return {
    buyerName,
    buyerAddress,
    buyerGstin,
    buyerDlNo,
    buyerDlExpiry,
    buyerPhone,
    buyerContactPerson,
    buyerEmail,
    buyerTerritory: order.chemist?.territory?.name ?? order.doctor?.territory?.name ?? null,
    buyerSubArea: order.chemist?.subArea ?? order.doctor?.subArea ?? null,
    buyerBeat: order.chemist?.beatName ?? order.doctor?.beatName ?? null,
  };
}

export const A4_LANDSCAPE_MAX_ROTATE_LINES = 12;

/**
 * iOS/iPadOS browsers (and WebKit AirPrint) ignore CSS `@page { size: A4 landscape }`
 * and always serve Portrait paper, so they default to the 90deg horizontal rotation mode.
 * Desktop Chromium/Edge/Firefox honor `@page { size: A4 landscape }` natively.
 */
export function shouldDefaultRotateLandscape(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent || "";
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

export const A4_LANDSCAPE_PRINT_CSS = `
  @page {
    size: A4 landscape;
    margin: 6mm;
  }
  .invoice-card table tbody tr,
  .invoice-card table tbody td {
    background-color: transparent !important;
  }
  @media print {
    html, body {
      width: 100% !important;
      max-width: 100% !important;
      height: auto !important;
      margin: 0 !important;
      padding: 0 !important;
      overflow: visible !important;
      background: #ffffff !important;
      color: #000000 !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif !important;
    }
    .no-print {
      display: none !important;
    }
    .page-break {
      page-break-before: always !important;
      break-before: page !important;
    }
    .batch-page-group {
      page-break-after: always !important;
      break-after: page !important;
    }
    .batch-page-group:last-child {
      page-break-after: auto !important;
      break-after: auto !important;
    }
    .a4-sheet {
      width: 100% !important;
      max-width: 100% !important;
      margin: 0 !important;
      padding: 0 !important;
      box-sizing: border-box !important;
    }
    .invoice-card {
      border: 1.5pt solid #0f172a !important;
      box-shadow: none !important;
      width: 100% !important;
      max-width: 100% !important;
      border-radius: 0 !important;
      padding: 2mm 2.5mm !important;
      box-sizing: border-box !important;
    }
    /* Full-page 1-sheet layout for <=12 line items (fills entire A4 landscape sheet cleanly) */
    .a4-sheet[data-single-page="true"],
    .batch-page-group[data-single-page="true"] {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .a4-sheet[data-single-page="true"] > .invoice-card,
    .batch-page-group[data-single-page="true"] > .invoice-card {
      min-height: 192mm !important;
      display: flex !important;
      flex-direction: column !important;
      justify-content: space-between !important;
    }
    .a4-sheet[data-single-page="true"] .invoice-body,
    .batch-page-group[data-single-page="true"] .invoice-body {
      flex: 1 1 auto !important;
      display: flex !important;
      flex-direction: column !important;
      gap: 1.2mm !important;
    }
    .a4-sheet[data-single-page="true"] .invoice-body > *,
    .batch-page-group[data-single-page="true"] .invoice-body > * {
      margin-top: 0 !important;
    }
    .a4-sheet[data-single-page="true"] .invoice-table-wrap,
    .batch-page-group[data-single-page="true"] .invoice-table-wrap {
      flex: 1 1 auto !important;
    }
    .invoice-table-wrap {
      overflow: visible !important;
    }
    .invoice-card table {
      width: 100% !important;
      table-layout: fixed !important;
      border-collapse: collapse !important;
    }
    .invoice-card thead {
      display: table-header-group !important;
    }
    .invoice-card tfoot {
      display: table-row-group !important;
    }
    .invoice-card tbody tr,
    .invoice-footer-block {
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .invoice-card table thead th,
    .invoice-dark-bar {
      background-color: #0f172a !important;
      color: #ffffff !important;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }
    .invoice-card table tbody tr,
    .invoice-card table tbody td {
      background-color: transparent !important;
    }
    .invoice-card table,
    .invoice-card th,
    .invoice-card td,
    .invoice-card .border,
    .invoice-card .border-t,
    .invoice-card .border-b,
    .invoice-card .border-l,
    .invoice-card .border-r {
      border-color: #000000 !important;
    }
    .invoice-card .invoice-table th {
      font-size: 6.7pt !important;
      padding: 2pt 1.8pt !important;
      line-height: 1.15 !important;
      overflow-wrap: break-word !important;
    }
    .invoice-card .invoice-table td {
      font-size: 6.9pt !important;
      padding: 1.9pt 1.8pt !important;
      line-height: 1.15 !important;
      font-variant-numeric: tabular-nums !important;
    }
    .invoice-title {
      font-size: 14pt !important;
      font-weight: 900 !important;
    }
    .invoice-company-name {
      font-size: 13pt !important;
      font-weight: 900 !important;
    }
    .invoice-grand-total {
      font-size: 14pt !important;
      font-weight: 900 !important;
    }
    /* Explicit Portrait-Printer / iOS AirPrint horizontal rotation mode (never uses buggy
       @media (orientation: portrait), which Chromium falsely triggers on landscape pages).
       Sized to 262mm x 184mm so all 4 borders print unclipped on both A4 & US Letter. */
    .a4-sheet.force-rotate-landscape[data-single-page="true"],
    .batch-page-group.force-rotate-landscape[data-single-page="true"] {
      position: relative !important;
      width: 184mm !important;
      height: 262mm !important;
      margin: 0 auto !important;
      padding: 0 !important;
      overflow: visible !important;
      break-inside: avoid !important;
      page-break-inside: avoid !important;
    }
    .a4-sheet.force-rotate-landscape[data-single-page="true"] > .invoice-card,
    .batch-page-group.force-rotate-landscape[data-single-page="true"] > .invoice-card {
      position: absolute !important;
      top: 0 !important;
      left: 184mm !important;
      width: 262mm !important;
      min-height: 184mm !important;
      max-width: none !important;
      padding: 2mm 2.4mm !important;
      box-sizing: border-box !important;
      transform-origin: top left !important;
      transform: rotate(90deg) !important;
    }
    .a4-sheet.force-rotate-landscape[data-single-page="true"] .invoice-card .invoice-table th,
    .batch-page-group.force-rotate-landscape[data-single-page="true"] .invoice-card .invoice-table th {
      font-size: 6.1pt !important;
      padding: 1.7pt 1.4pt !important;
    }
    .a4-sheet.force-rotate-landscape[data-single-page="true"] .invoice-card .invoice-table td,
    .batch-page-group.force-rotate-landscape[data-single-page="true"] .invoice-card .invoice-table td {
      font-size: 6.3pt !important;
      padding: 1.5pt 1.4pt !important;
      line-height: 1.12 !important;
    }
  }
`;

export interface A4TaxInvoiceSheetProps {
  copyLabel: string;
  order: InvoiceOrderDetail;
  company: InvoiceCompanySettings | null;
  qrDataUrl: string | null;
  taxSplit: string;
  classSummary: Array<{
    gstPct: number;
    taxableValue: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
  }>;
  bookedBy: string;
  finalGrandTotal: number;
  buyerGstin?: string | null;
  buyerName?: string;
  buyerAddress?: string;
  buyerDlNo?: string | null;
  buyerPhone?: string | null;
  buyerTerritory?: string | null;
  buyerSubArea?: string | null;
  buyerBeat?: string | null;
  inWordsFn?: (val: number) => string;
}

export function A4TaxInvoiceSheet({
  copyLabel,
  order,
  company,
  qrDataUrl,
  taxSplit,
  classSummary,
  bookedBy,
  finalGrandTotal,
  buyerGstin: buyerGstinProp,
  buyerName: buyerNameProp,
  buyerAddress: buyerAddressProp,
  buyerDlNo: buyerDlNoProp,
  buyerPhone: buyerPhoneProp,
  buyerTerritory: buyerTerritoryProp,
  buyerSubArea: buyerSubAreaProp,
  buyerBeat: buyerBeatProp,
  inWordsFn = amountToWords,
}: A4TaxInvoiceSheetProps) {
  const inv = order.invoice;
  const resolved = resolveInvoiceBuyerDetails(order);
  const buyerGstin = pickNonEmpty(buyerGstinProp, resolved.buyerGstin);
  const buyerName = pickNonEmpty(buyerNameProp, resolved.buyerName) || "—";
  const buyerAddress = pickNonEmpty(buyerAddressProp, resolved.buyerAddress) || "—";
  const buyerDlNo = pickNonEmpty(buyerDlNoProp, resolved.buyerDlNo);
  const buyerPhone = pickNonEmpty(buyerPhoneProp, resolved.buyerPhone);
  const buyerTerritory = pickNonEmpty(buyerTerritoryProp, resolved.buyerTerritory);
  const buyerSubArea = pickNonEmpty(buyerSubAreaProp, resolved.buyerSubArea);
  const buyerBeat = pickNonEmpty(buyerBeatProp, resolved.buyerBeat);
  const displayBuyerName = /^m\/s\.?\s+/i.test(buyerName) ? buyerName : `M/S ${buyerName}`;
  const sellerDl = [company?.dlNo1, company?.dlNo2].filter((d) => d && d.trim()).join(", ") || "TG/MDL/2026-147387";
  const sellerState = getStateFromGstin(company?.gstin ?? null);
  const buyerState = getStateFromGstin(buyerGstin);

  const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const totalFreeQty = order.items.reduce((sum, item) => sum + (item.freeQty || 0), 0);
  const totalStripsDelivered = totalQuantity + totalFreeQty;
  const freeStripsValue = computeFreeStripsValue(
    order.items.map((item) => ({ freeQty: item.freeQty || 0, rate: Number(item.price) }))
  );
  const isMrpDiscountMode = inv?.pricingMode === "MRP_DISCOUNT";
  const totalTaxable = classSummary.reduce((sum, c) => sum + c.taxableValue, 0);
  const totalGrossMrp = round2(
    order.items.reduce((sum, item) => sum + Number(item.mrp ?? item.price) * item.quantity, 0)
  );
  const totalMrpDiscount = round2(Math.max(0, totalGrossMrp - totalTaxable));
  const totalCgst = classSummary.reduce((sum, c) => sum + c.cgstAmount, 0);
  const totalSgst = classSummary.reduce((sum, c) => sum + c.sgstAmount, 0);
  const totalIgst = classSummary.reduce((sum, c) => sum + c.igstAmount, 0);
  const totalTax = totalCgst + totalSgst + totalIgst;

  return (
    <div
      className="invoice-card single-mode relative bg-white border-2 border-slate-900 text-slate-900 leading-tight flex flex-col justify-between w-full p-3.5 sm:p-4 shadow-md print:shadow-none"
      style={{ boxSizing: "border-box" }}
    >
      {/* Anti-counterfeit Diagonal Watermark */}
      <DocumentWatermark
        companyName={company?.name}
        logoUrl={company?.logoUrl}
        subtitle="OFFICIAL GST TAX INVOICE • STATUTORY COMMERCIAL COPY"
        showCenterSeal
        variant="invoice"
      />

      <div className="invoice-body relative z-10 space-y-1.5">
        {/* SECTION 1: CORPORATE LETTERHEAD & COPY BADGE */}
        <div className="flex items-start justify-between gap-3 pb-2 border-b-2 border-slate-900">
          <div className="flex items-start gap-2.5 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={company?.logoUrl || "/logo.png"}
              alt="Company Logo"
              className="h-12 max-w-[135px] w-auto object-contain border border-slate-400 p-0.5 bg-white shrink-0 shadow-2xs"
              onError={(e) => {
                const target = e.currentTarget;
                if (typeof window !== "undefined" && target.src !== window.location.origin + "/logo.png") {
                  target.src = "/logo.png";
                }
              }}
            />
            <div className="min-w-0">
              <h1 className="invoice-company-name text-sm sm:text-base font-black tracking-tight text-slate-950 uppercase leading-none">
                {company?.name || "METAPHARSIC LIFESCIENCES"}
              </h1>
              <p className="text-[9px] sm:text-[9.5px] font-medium text-slate-800 leading-tight mt-0.5 max-w-lg">
                {company?.address || "H.No.4-9-147, Ground Floor, Street No-5, HMT Nagar, Nacharam Village, Uppal Mandal, Medchal Malkajgiri District, Telangana State, India - 500076"}
              </p>
              <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[9px] font-mono text-slate-900 mt-0.5">
                <span><b>GSTIN:</b> {company?.gstin || "36ACHFM8773D1ZC"}</span>
                <span>•</span>
                <span><b>PAN:</b> {company?.panNo || "ACHFM7420L"}</span>
                {company?.phone && (
                  <>
                    <span>•</span>
                    <span><b>PH:</b> {company.phone}</span>
                  </>
                )}
                <span>•</span>
                <span><b>State:</b> {sellerState.name} ({sellerState.code})</span>
              </div>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="invoice-dark-bar inline-block border border-slate-950 bg-slate-950 text-white px-3 py-0.5 text-[9.5px] sm:text-[10px] font-mono font-black uppercase tracking-wider shadow-2xs">
              {copyLabel}
            </div>
            <div className="mt-1">
              <h2 className="invoice-title text-base sm:text-lg font-serif font-black tracking-wide text-slate-950 uppercase leading-none">
                TAX INVOICE
              </h2>
              {isMrpDiscountMode && (
                <span className="inline-block mt-0.5 px-1.5 py-0.5 border border-emerald-700 bg-emerald-50 text-emerald-900 font-mono font-bold text-[7px] uppercase tracking-wider">
                  MRP − Discount Bill (No PTR)
                </span>
              )}
              <p className="text-[7.5px] font-mono font-bold text-slate-700 uppercase tracking-tight mt-0.5">
                (UNDER SEC 31 CGST ACT 2017 &amp; RULE 46 CGST RULES)
              </p>
            </div>
          </div>
        </div>

        {/* SECTION 2: CONSIGNOR & CONSIGNEE LEDGER BOX */}
        <div className="grid grid-cols-2 border-2 border-slate-900 bg-slate-50/30 text-[9px]">
          <div className="p-1.5 border-r border-slate-800 space-y-0.5 min-w-0">
            <div className="flex items-center justify-between border-b border-slate-300 pb-0.5 mb-0.5 gap-1">
              <span className="font-mono font-black text-slate-950 uppercase text-[8.5px]">
                CONSIGNOR / SUPPLIER (BILLED FROM)
              </span>
              <span className="font-mono text-[8px] text-slate-700 font-bold shrink-0">
                DL: 20B / 21B
              </span>
            </div>
            <p className="font-bold text-slate-950 text-[10px] leading-tight break-words">
              {company?.name || "Metapharsic Lifesciences"}
            </p>
            <p className="text-slate-800 leading-tight text-[9px] break-words">{company?.address}</p>
            <div className="grid grid-cols-2 gap-x-2 pt-0.5 text-[8.5px] font-mono border-t border-slate-200">
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">GSTIN:</span> <b>{company?.gstin || "—"}</b></div>
              <div className="break-words"><span className="text-slate-600 font-sans font-bold">State:</span> <b>{sellerState.name} ({sellerState.code})</b></div>
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">DL:</span> <b>{sellerDl}</b></div>
              <div className="break-words"><span className="text-slate-600 font-sans font-bold">PAN:</span> <b>{company?.panNo || "ACHFM7420L"}</b></div>
            </div>
          </div>

          <div className="p-1.5 space-y-0.5 min-w-0">
            <div className="flex items-center justify-between border-b border-slate-300 pb-0.5 mb-0.5 gap-1">
              <span className="font-mono font-black text-slate-950 uppercase text-[8.5px]">
                CONSIGNEE / RECIPIENT (BILLED TO)
              </span>
              <span className="font-mono text-[8px] font-bold text-slate-700 shrink-0">
                REV CHARGE: <b className="text-slate-950">NO</b>
              </span>
            </div>
            <p className="font-bold text-slate-950 text-[10.5px] leading-tight break-words">
              {displayBuyerName}
            </p>
            <p className="text-slate-800 leading-tight text-[9px] break-words">{buyerAddress}</p>
            {(resolved.buyerContactPerson || resolved.buyerEmail || buyerTerritory || buyerSubArea || buyerBeat) && (
              <div className="flex items-center gap-1 flex-wrap pt-0.5">
                {resolved.buyerContactPerson && (
                  <span className="font-mono text-[7.5px] font-semibold bg-slate-100 text-slate-900 border border-slate-300 px-1 rounded">
                    Attn: {resolved.buyerContactPerson}
                  </span>
                )}
                {resolved.buyerEmail && (
                  <span className="font-mono text-[7.5px] text-slate-700 break-all">
                    {resolved.buyerEmail}
                  </span>
                )}
                {buyerTerritory && (
                  <span className="font-mono text-[7.5px] font-bold bg-sky-50 text-sky-950 border border-sky-300 px-1 rounded">
                    Territory: {buyerTerritory}
                  </span>
                )}
                {buyerBeat && (
                  <span className="font-mono text-[7.5px] font-semibold bg-slate-100 text-slate-800 border border-slate-300 px-1 rounded">
                    Beat: {buyerBeat}
                  </span>
                )}
                {buyerSubArea && (
                  <span className="font-mono text-[7.5px] text-slate-600 font-medium">
                    ({buyerSubArea})
                  </span>
                )}
              </div>
            )}
            <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5 text-[8.5px] font-mono border-t border-slate-200">
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">GSTIN:</span> <b>{buyerGstin || "UNREGISTERED"}</b></div>
              <div className="break-words"><span className="text-slate-600 font-sans font-bold">State:</span> <b>{buyerState.code !== "—" ? `${buyerState.name} (${buyerState.code})` : "—"}</b></div>
              <div className="break-all">
                <span className="text-slate-600 font-sans font-bold">DL No:</span>{" "}
                <b>{buyerDlNo || "—"}</b>
                {buyerDlNo && resolved.buyerDlExpiry && (
                  <span className="text-[7.2px] text-slate-600 font-normal"> (Exp: {formatInvoiceDate(resolved.buyerDlExpiry)})</span>
                )}
              </div>
              <div className="break-words"><span className="text-slate-600 font-sans font-bold">Contact:</span> <b>{buyerPhone || "—"}</b></div>
            </div>
          </div>
        </div>

        {/* SECTION 3: 6-COLUMN INVOICE & DISPATCH AUDIT MATRIX */}
        <div className="border-2 border-slate-900 bg-transparent grid grid-cols-[1.5fr_0.9fr_0.9fr_1fr_1fr_0.85fr] text-[8.5px] font-mono">
          <div className="p-1 border-r border-slate-800 min-w-0">
            <span className="block text-[6.5px] font-sans font-bold text-slate-600 uppercase">Invoice No</span>
            <span className="font-bold text-slate-950 text-[8.5px] break-all leading-tight block">{inv?.invoiceNo ?? "INV-PENDING"}</span>
          </div>
          <div className="p-1 border-r border-slate-800 min-w-0">
            <span className="block text-[6.5px] font-sans font-bold text-slate-600 uppercase">Invoice Date</span>
            <span className="font-bold text-slate-950 text-[9px]">{formatInvoiceDate(inv?.createdAt ?? order.createdAt)}</span>
          </div>
          <div className="p-1 border-r border-slate-800 min-w-0">
            <span className="block text-[6.5px] font-sans font-bold text-slate-600 uppercase">Order / PO Ref</span>
            <span className="font-bold text-slate-950 text-[9px]">{order.id.slice(0, 8).toUpperCase()}</span>
          </div>
          <div className="p-1 border-r border-slate-800 min-w-0">
            <span className="block text-[6.5px] font-sans font-bold text-slate-600 uppercase">L.R. / GR No &amp; Date</span>
            <span className="font-bold text-slate-950 break-words block">{inv?.lrNo ? `${inv.lrNo} · ${formatInvoiceDate(inv.lrDate)}` : "—"}</span>
          </div>
          <div className="p-1 border-r border-slate-800 min-w-0">
            <span className="block text-[6.5px] font-sans font-bold text-slate-600 uppercase">Transport / Vehicle</span>
            <span className="font-bold text-slate-950 break-words block">{inv?.transport || inv?.vehicleNo ? `${inv?.transport ?? ""} ${inv?.vehicleNo ?? ""}`.trim() : "Direct Dispatch"}</span>
          </div>
          <div className="p-1 min-w-0">
            <span className="block text-[6.5px] font-sans font-bold text-slate-600 uppercase">Due Date / Terms</span>
            <span className="font-bold text-slate-950">{inv?.dueDate ? formatInvoiceDate(inv.dueDate) : "Net 21 Days"}</span>
          </div>
        </div>

        {/* SECTION 4: FULL LINE ITEMS TABLE (Generous A4 Landscape widths, zero overlap) */}
        <div className="invoice-table-wrap border-2 border-slate-900 bg-transparent overflow-x-auto print:overflow-visible">
          <table className="invoice-table w-full min-w-[780px] print:min-w-0 table-fixed border-collapse text-[8.5px] bg-transparent">
            <colgroup>
              {isMrpDiscountMode ? (
                taxSplit === "CGST_SGST" ? (
                  <>
                    <col style={{ width: "2.3%" }} />
                    <col style={{ width: "12.4%" }} />
                    <col style={{ width: "6.8%" }} />
                    <col style={{ width: "7.2%" }} />
                    <col style={{ width: "7.8%" }} />
                    <col style={{ width: "6.8%" }} />
                    <col style={{ width: "3.6%" }} />
                    <col style={{ width: "3.4%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "4.8%" }} />
                    <col style={{ width: "6.4%" }} />
                    <col style={{ width: "7.6%" }} />
                    <col style={{ width: "4.4%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "7.0%" }} />
                  </>
                ) : (
                  <>
                    <col style={{ width: "2.4%" }} />
                    <col style={{ width: "13.8%" }} />
                    <col style={{ width: "7.2%" }} />
                    <col style={{ width: "7.8%" }} />
                    <col style={{ width: "8.4%" }} />
                    <col style={{ width: "7.2%" }} />
                    <col style={{ width: "3.8%" }} />
                    <col style={{ width: "3.5%" }} />
                    <col style={{ width: "6.9%" }} />
                    <col style={{ width: "5.0%" }} />
                    <col style={{ width: "6.8%" }} />
                    <col style={{ width: "8.2%" }} />
                    <col style={{ width: "4.6%" }} />
                    <col style={{ width: "6.2%" }} />
                    <col style={{ width: "8.2%" }} />
                  </>
                )
              ) : taxSplit === "CGST_SGST" ? (
                <>
                  <col style={{ width: "2.3%" }} />
                  <col style={{ width: "11.4%" }} />
                  <col style={{ width: "6.6%" }} />
                  <col style={{ width: "6.8%" }} />
                  <col style={{ width: "7.4%" }} />
                  <col style={{ width: "6.6%" }} />
                  <col style={{ width: "3.5%" }} />
                  <col style={{ width: "3.3%" }} />
                  <col style={{ width: "5.9%" }} />
                  <col style={{ width: "4.0%" }} />
                  <col style={{ width: "5.9%" }} />
                  <col style={{ width: "3.8%" }} />
                  <col style={{ width: "7.5%" }} />
                  <col style={{ width: "4.2%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col style={{ width: "6.5%" }} />
                  <col style={{ width: "7.8%" }} />
                </>
              ) : (
                <>
                  <col style={{ width: "2.4%" }} />
                  <col style={{ width: "12.8%" }} />
                  <col style={{ width: "7%" }} />
                  <col style={{ width: "7.5%" }} />
                  <col style={{ width: "7.9%" }} />
                  <col style={{ width: "6.8%" }} />
                  <col style={{ width: "3.8%" }} />
                  <col style={{ width: "3.5%" }} />
                  <col style={{ width: "6.4%" }} />
                  <col style={{ width: "4.2%" }} />
                  <col style={{ width: "6.4%" }} />
                  <col style={{ width: "4.1%" }} />
                  <col style={{ width: "8%" }} />
                  <col style={{ width: "4.6%" }} />
                  <col style={{ width: "6.2%" }} />
                  <col style={{ width: "8.4%" }} />
                </>
              )}
            </colgroup>
            <thead>
              <tr className="bg-slate-950 text-white font-mono font-bold uppercase text-[7.2px] border-b-2 border-slate-900 tracking-tight">
                <th className="py-1.5 px-1 text-center border-r border-slate-700 whitespace-nowrap">#</th>
                <th className="py-1.5 px-1.5 text-left border-r border-slate-700">Product Description &amp; Pack</th>
                <th className="py-1.5 px-1 text-center border-r border-slate-700">HSN/SAC</th>
                <th className="py-1.5 px-1 text-left border-r border-slate-700">Pack</th>
                <th className="py-1.5 px-1 text-center border-r border-slate-700">Batch</th>
                <th className="py-1.5 px-1 text-center border-r border-slate-700">Exp</th>
                <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">Qty</th>
                <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">Free</th>
                <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">M.R.P.</th>
                {isMrpDiscountMode ? (
                  <>
                    <th className="py-1.5 px-1 text-right border-r border-slate-700">Dis% (MRP)</th>
                    <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">Net Rate</th>
                  </>
                ) : (
                  <>
                    <th className="py-1.5 px-1 text-right border-r border-slate-700">MRP Dis%</th>
                    <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">Rate</th>
                    <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">Dis%</th>
                  </>
                )}
                <th className="py-1.5 px-1 text-right border-r border-slate-700">Taxable Val</th>
                <th className="py-1.5 px-1 text-right border-r border-slate-700">
                  {taxSplit === "CGST_SGST" ? "GST%" : "IGST%"}
                </th>
                <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">
                  {taxSplit === "CGST_SGST" ? "CGST" : "IGST"}
                </th>
                {taxSplit === "CGST_SGST" && (
                  <th className="py-1.5 px-1 text-right border-r border-slate-700 whitespace-nowrap">SGST</th>
                )}
                <th className="py-1.5 px-1.5 text-right">Total (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 font-mono text-[8.5px]">
              {order.items.map((item, i) => {
                const mrpDisplay = Number(item.mrp ?? item.price);
                const t = computeLineTotalsWithSplit(
                  {
                    quantity: item.quantity,
                    price: Number(item.price),
                    discountPct: 0,
                    gstPct: Number(item.gstPct),
                  },
                  taxSplit as any
                );
                return (
                  <tr key={item.id} className="invoice-row hover:bg-slate-50/80">
                    <td className="py-1.5 px-1 text-center border-r border-slate-300 text-slate-600 font-bold whitespace-nowrap tabular-nums align-top">{i + 1}</td>
                    <td className="py-1.5 px-1.5 text-left border-r border-slate-300 font-sans font-black text-slate-950 text-[8.5px] leading-snug break-words align-top">
                      {item.product.name}
                    </td>
                    <td className="py-1.5 px-1 text-center border-r border-slate-300 text-slate-800 font-semibold whitespace-nowrap tabular-nums align-top">{item.hsnCode || "300490"}</td>
                    <td className="py-1.5 px-1 text-left border-r border-slate-300 font-sans text-slate-800 font-medium leading-snug break-words align-top">{item.packSize ?? "10x10"}</td>
                    <td className="py-1.5 px-1 text-center border-r border-slate-300 font-bold text-slate-950 whitespace-nowrap align-top">{item.batchNo ?? "BTH-921"}</td>
                    <td className="py-1.5 px-1 text-center border-r border-slate-300 text-slate-800 whitespace-nowrap tabular-nums align-top">{formatInvoiceDate(item.expDate)}</td>
                    <td className="py-1.5 px-1 text-right border-r border-slate-300 font-black text-slate-950 whitespace-nowrap tabular-nums align-top">{item.quantity}</td>
                    <td className="py-1.5 px-1 text-right border-r border-slate-300 text-slate-800 font-bold whitespace-nowrap tabular-nums align-top">{item.freeQty || "—"}</td>
                    <td className="py-1.5 px-1 text-right border-r border-slate-300 text-slate-800 whitespace-nowrap tabular-nums align-top">{formatInvoiceMoney(mrpDisplay)}</td>
                    {isMrpDiscountMode ? (
                      <>
                        <td className="py-1.5 px-1 text-right border-r border-slate-300 text-emerald-800 font-semibold whitespace-nowrap tabular-nums align-top">
                          {Number(item.discountPct).toFixed(1)}%
                        </td>
                        <td className="py-1.5 px-1 text-right border-r border-slate-300 font-bold text-slate-950 whitespace-nowrap tabular-nums align-top">
                          {formatInvoiceMoney(item.price)}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="py-1.5 px-1 text-right border-r border-slate-300 text-emerald-800 font-semibold whitespace-nowrap tabular-nums align-top">
                          {mrpDisplay > 0 ? `${mrpDiscountPct(mrpDisplay, Number(item.price)).toFixed(1)}%` : "—"}
                        </td>
                        <td className="py-1.5 px-1 text-right border-r border-slate-300 font-bold text-slate-950 whitespace-nowrap tabular-nums align-top">{formatInvoiceMoney(item.price)}</td>
                        <td className="py-1.5 px-1 text-right border-r border-slate-300 text-slate-700 whitespace-nowrap tabular-nums align-top">{Number(item.discountPct).toFixed(1)}%</td>
                      </>
                    )}
                    <td className="py-1.5 px-1 text-right border-r border-slate-300 font-bold text-slate-950 whitespace-nowrap tabular-nums align-top">{formatInvoiceMoney(t.taxableValue)}</td>
                    <td className="py-1.5 px-1 text-right border-r border-slate-300 text-slate-800 whitespace-nowrap tabular-nums align-top">{Number(item.gstPct).toFixed(1)}%</td>
                    <td className="py-1.5 px-1 text-right border-r border-slate-300 font-semibold text-slate-900 whitespace-nowrap tabular-nums align-top">
                      {taxSplit === "CGST_SGST" ? formatInvoiceMoney(t.cgstAmount) : formatInvoiceMoney(t.igstAmount)}
                    </td>
                    {taxSplit === "CGST_SGST" && (
                      <td className="py-1.5 px-1 text-right border-r border-slate-300 font-semibold text-slate-900 whitespace-nowrap tabular-nums align-top">
                        {formatInvoiceMoney(t.sgstAmount)}
                      </td>
                    )}
                    <td className="py-1.5 px-1.5 text-right font-black text-slate-950 whitespace-nowrap tabular-nums align-top">{formatInvoiceMoney(t.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
            <tfoot>
              <tr className="bg-slate-100 text-slate-950 font-mono font-black text-[8.5px] border-t-2 border-b-2 border-slate-900">
                <td colSpan={6} className="py-1.5 px-1.5 text-left border-r border-slate-400 font-sans uppercase">
                  <b>Total:</b> {order.items.length} Lines
                </td>
                <td className="py-1.5 px-1 text-right border-r border-slate-400 whitespace-nowrap tabular-nums">{totalQuantity}</td>
                <td className="py-1.5 px-1 text-right border-r border-slate-400 whitespace-nowrap tabular-nums">{totalFreeQty || "—"}</td>
                <td colSpan={isMrpDiscountMode ? 3 : 4} className="py-1.5 px-1 text-right border-r border-slate-400 font-sans uppercase text-[7.5px] whitespace-nowrap">
                  Sub-Totals:
                </td>
                <td className="py-1.5 px-1 text-right border-r border-slate-400 whitespace-nowrap tabular-nums">{formatInvoiceMoney(totalTaxable)}</td>
                <td className="py-1.5 px-1 text-center border-r border-slate-400">—</td>
                <td className="py-1.5 px-1 text-right border-r border-slate-400 whitespace-nowrap tabular-nums">
                  {taxSplit === "CGST_SGST" ? formatInvoiceMoney(totalCgst) : formatInvoiceMoney(totalIgst)}
                </td>
                {taxSplit === "CGST_SGST" && (
                  <td className="py-1.5 px-1 text-right border-r border-slate-400 whitespace-nowrap tabular-nums">{formatInvoiceMoney(totalSgst)}</td>
                )}
                <td className="py-1.5 px-1.5 text-right text-slate-950 text-[9px] whitespace-nowrap tabular-nums">{formatInvoiceMoney(finalGrandTotal)}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {/* SECTION 5: 3-COLUMN STATUTORY SUMMARY, WARRANTY/TERMS & SETTLEMENT */}
        <div className="invoice-footer-block grid grid-cols-3 gap-1.5 text-[8.5px] pt-0.5">
          {/* Column 1: Statutory GST Tax Summary & Bank Remittance + UPI QR */}
          <div className="space-y-1 min-w-0">
            <div className="border border-slate-900 bg-transparent">
              <div className="invoice-dark-bar bg-slate-900 text-white font-mono text-[7.5px] font-bold px-1.5 py-0.5 uppercase">
                Statutory GST Tax Summary
              </div>
              <table className="w-full text-[7.5px] font-mono bg-transparent">
                <thead>
                  <tr className="bg-slate-100 text-slate-900 font-bold border-b border-slate-300">
                    <th className="py-0.5 px-1 text-left">Rate</th>
                    <th className="py-0.5 px-1 text-right">Taxable</th>
                    {taxSplit === "CGST_SGST" ? (
                      <>
                        <th className="py-0.5 px-1 text-right">CGST</th>
                        <th className="py-0.5 px-1 text-right">SGST</th>
                      </>
                    ) : (
                      <th className="py-0.5 px-1 text-right">IGST</th>
                    )}
                    <th className="py-0.5 px-1 text-right">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {classSummary.map((c) => (
                    <tr key={c.gstPct}>
                      <td className="py-0.5 px-1 font-bold text-slate-950">{c.gstPct.toFixed(1)}%</td>
                      <td className="py-0.5 px-1 text-right text-slate-900">{formatInvoiceMoney(c.taxableValue)}</td>
                      {taxSplit === "CGST_SGST" ? (
                        <>
                          <td className="py-0.5 px-1 text-right text-slate-900">{formatInvoiceMoney(c.cgstAmount)}</td>
                          <td className="py-0.5 px-1 text-right text-slate-900">{formatInvoiceMoney(c.sgstAmount)}</td>
                        </>
                      ) : (
                        <td className="py-0.5 px-1 text-right text-slate-900">{formatInvoiceMoney(c.igstAmount)}</td>
                      )}
                      <td className="py-0.5 px-1 text-right font-black text-slate-950">
                        {formatInvoiceMoney(taxSplit === "CGST_SGST" ? c.cgstAmount + c.sgstAmount : c.igstAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="border border-slate-900 p-1.5 bg-transparent flex items-start justify-between gap-1.5 text-[7.5px] font-mono">
              <div className="space-y-0.5 leading-tight min-w-0 flex-1">
                <span className="font-sans font-bold text-slate-950 uppercase block text-[7px]">
                  Bank Remittance (NEFT / RTGS):
                </span>
                <p className="break-words"><span className="text-slate-600 font-sans font-bold">Bank:</span> <b>{company?.bankName ?? "SBI"}</b></p>
                <p className="break-all"><span className="text-slate-600 font-sans font-bold">A/C:</span> <b className="text-slate-950 font-bold">{company?.accountNo ?? "45259232976"}</b></p>
                <p className="break-all"><span className="text-slate-600 font-sans font-bold">IFSC:</span> <b className="text-slate-950 font-bold">{company?.ifscCode ?? "SBIN0007109"}</b></p>
                <p className="break-words"><span className="text-slate-600 font-sans font-bold">Branch:</span> <b>{company?.bankBranch ?? "Nacharam"}</b></p>
              </div>
              {qrDataUrl && (
                <div className="text-center shrink-0 border-l border-slate-300 pl-1.5 flex flex-col items-center justify-center max-w-[92px]">
                  <div className="bg-white p-0.5 border border-slate-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="Scan UPI QR"
                      className="w-[72px] h-[72px] mx-auto object-contain"
                      style={{ imageRendering: "pixelated" }}
                    />
                  </div>
                  <span className="text-[6.5px] font-sans font-black text-slate-950 uppercase tracking-tight mt-0.5">
                    Scan &amp; Pay (UPI)
                  </span>
                  <span className="text-[5px] font-mono text-slate-600 break-all leading-tight">
                    {company?.upiId || "SBIBHIM.INSTANT90889373636766474@sbipay"}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Column 2: Statutory Pharma Warranty & Conditions of Sale */}
          <div className="border border-slate-900 p-1.5 bg-transparent space-y-1 flex flex-col justify-between text-[7.5px] leading-tight min-w-0">
            <div>
              <p className="font-mono font-black text-slate-950 uppercase border-b border-slate-300 pb-0.5 mb-0.5 text-[7.5px]">
                Statutory Pharma Warranty (Sec 19)
              </p>
              <p className="italic text-slate-900 font-serif leading-snug">
                &ldquo;We hereby certify that food/drugs mentioned in this invoice are warranted to be of the nature, substance and quality which these purport to be under Section 19 of the Drugs &amp; Cosmetics Act, 1940.&rdquo;
              </p>
            </div>

            <div className="space-y-0.5 border-t border-slate-200 pt-0.5 text-slate-800 font-medium">
              <p className="font-bold text-slate-950 font-sans uppercase text-[7px]">Conditions of Sale:</p>
              <p>1. Overdue bills attract interest @ 18% p.a. from due date.</p>
              <p>2. Goods once sold will not be accepted back or exchanged.</p>
              <p>3. Breakage/shortage must be notified within 24 hours.</p>
              <p>4. All disputes subject to local jurisdiction only.</p>
            </div>

            <div className="border-t border-slate-200 pt-0.5 text-slate-700 font-mono text-[6.8px] flex flex-wrap justify-between gap-x-2">
              <span>Booked: <b className="text-slate-950">{bookedBy}</b></span>
              {order.doctor && (
                <span>Prescribed By: <b className="text-purple-950">Dr. {order.doctor.fullName}</b></span>
              )}
              <span>Status: <b className="uppercase text-slate-950">{order.status}</b></span>
            </div>
          </div>

          {/* Column 3: Financial Settlement Box & Double Signature Matrix */}
          <div className="space-y-1 flex flex-col justify-between min-w-0">
            <div className="border-2 border-slate-900 p-1.5 text-[8.5px] bg-slate-50/50 font-mono space-y-0.5">
              {isMrpDiscountMode && (
                <>
                  <div className="flex justify-between">
                    <span className="text-slate-700 font-sans text-[8px] font-bold">Gross @ MRP:</span>
                    <span className="font-bold text-slate-950">₹{formatInvoiceMoney(totalGrossMrp)}</span>
                  </div>
                  <div className="flex justify-between text-slate-800">
                    <span className="font-sans text-[8px] font-bold">Discount on MRP:</span>
                    <span className="font-bold text-rose-700">−₹{formatInvoiceMoney(totalMrpDiscount)}</span>
                  </div>
                </>
              )}
              <div className="flex justify-between">
                <span className="text-slate-700 font-sans text-[8px] font-bold">Gross Taxable:</span>
                <span className="font-bold text-slate-950">₹{formatInvoiceMoney(totalTaxable)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-700 font-sans text-[8px] font-bold">Total Tax (GST):</span>
                <span className="font-bold text-slate-950">₹{formatInvoiceMoney(totalTax)}</span>
              </div>
              {!isMrpDiscountMode && Number(inv?.totalDiscount ?? 0) > 0 && (
                <div className="flex justify-between text-slate-800">
                  <span className="font-sans text-[8px] font-bold">Trade Discount:</span>
                  <span className="font-bold text-rose-700">−₹{formatInvoiceMoney(inv?.totalDiscount ?? 0)}</span>
                </div>
              )}
              {!isMrpDiscountMode && totalFreeQty > 0 && (
                <div className="flex justify-between text-indigo-900 border-t border-dashed border-slate-300 pt-0.5">
                  <span className="font-sans text-[7.5px] font-bold">
                    Free Strips ({totalFreeQty} | Tot: {totalStripsDelivered}):
                  </span>
                  <span className="font-bold text-[7.5px]">₹{formatInvoiceMoney(freeStripsValue)} (info)</span>
                </div>
              )}
              {Number(inv?.roundOff ?? 0) !== 0 && (
                <div className="flex justify-between text-slate-700">
                  <span className="font-sans text-[8px] font-bold">Round Off:</span>
                  <span className="font-bold text-slate-950">₹{formatInvoiceMoney(inv?.roundOff ?? 0)}</span>
                </div>
              )}

              <div className="border-t-2 border-b-2 border-slate-950 py-1 my-0.5 flex items-baseline justify-between bg-white px-1.5">
                <span className="font-sans font-black text-slate-950 uppercase text-[8.5px]">
                  NET TOTAL:
                </span>
                <span className="invoice-grand-total text-base font-black text-slate-950 tabular-nums">
                  ₹{formatInvoiceMoney(finalGrandTotal)}
                </span>
              </div>

              <div className="text-[7px] leading-tight text-slate-900">
                <span className="font-sans font-bold text-slate-600 uppercase block">In Words:</span>
                <span className="font-bold italic uppercase block mt-0.5 break-words">
                  ** {inWordsFn(finalGrandTotal)} **
                </span>
              </div>
            </div>

            <div className="border border-slate-900 p-1.5 bg-white grid grid-cols-2 gap-1 text-[7.5px]">
              <div className="border-r border-slate-300 pr-1 text-center flex flex-col justify-between min-h-[42px]">
                <span className="text-slate-700 font-sans font-semibold">Receiver&apos;s Signature:</span>
                <span className="border-t border-dashed border-slate-400 block pt-0.5 font-bold text-slate-800">
                  Seal &amp; Stamp
                </span>
              </div>
              <div className="text-right flex flex-col justify-between min-h-[42px] min-w-0">
                <span className="font-bold text-slate-950 block leading-tight break-words">
                  For {company?.name || "Metapharsic Lifesciences"}
                </span>
                <span className="border-t border-dashed border-slate-400 inline-block pt-0.5 font-bold text-slate-950">
                  Authorised Signatory
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
