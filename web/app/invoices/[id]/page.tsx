"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft, Download, Layers, FileText, CheckCircle2, Scissors, Pencil, Send } from "lucide-react";
import { sendInvoiceOnWhatsApp } from "@/lib/send-invoice-whatsapp";
import QRCode from "qrcode";
import { apiClient } from "@/lib/api-client";
import { SearchableSelect } from "@/components/searchable-select";
import { EditInvoiceModal } from "@/components/edit-invoice-modal";
import { DocumentWatermark } from "@/components/ui/document-watermark";
import { computeLineTotals, computeLineTotalsWithSplit, determineTaxSplit, taxClassSummaryWithSplit, computeFreeStripsValue, numberToWords } from "@/lib/gst";

// ============================================================================
// SENIOR ACCOUNTANT GRADE PHARMACEUTICAL TAX INVOICE SYSTEM
// Compliant with Section 31 CGST Act 2017 & Section 19 Drugs & Cosmetics Act 1940
// True ISO 216 Paper Modes: A5/A5 (2-Up on A4 Landscape), A5 Portrait,
// A5 Landscape, A4 Portrait (Full Page), & A3 Landscape
// ============================================================================

type PaperSize = "A5_DUAL" | "A5_PORTRAIT" | "A5_LANDSCAPE" | "A4" | "A3";
type ViewMode = "ORIGINAL" | "DUPLICATE" | "TRIPLICATE" | "ALL_THREE" | "DUAL_2UP";

const PAPER_SIZE_META: Record<
  PaperSize,
  { label: string; shortLabel: string; pageSize: string; margin: string; fileTag: string; title: string }
> = {
  A5_DUAL: {
    label: "A5 / A5 (2-Up)",
    shortLabel: "A5/A5",
    pageSize: "A4 landscape",
    margin: "4mm 4mm",
    fileTag: "A5_A5_2Up_A4_Landscape",
    title: "2× A5 slips side-by-side on one A4 Landscape sheet (297 × 210 mm) with center cut line",
  },
  A5_PORTRAIT: {
    label: "A5 Single",
    shortLabel: "A5",
    pageSize: "A5 portrait",
    margin: "4mm 4mm",
    fileTag: "A5_Portrait",
    title: "Single ISO A5 Portrait slip (148 × 210 mm)",
  },
  A5_LANDSCAPE: {
    label: "A5 Landscape",
    shortLabel: "A5-L",
    pageSize: "A5 landscape",
    margin: "4mm 5mm",
    fileTag: "A5_Landscape",
    title: "Single ISO A5 Landscape slip (210 × 148 mm)",
  },
  A4: {
    label: "A4 Full Page",
    shortLabel: "A4",
    pageSize: "A4 portrait",
    margin: "5mm 6mm",
    fileTag: "A4_Portrait",
    title: "Full A4 Portrait page (210 × 297 mm)",
  },
  A3: {
    label: "A3 Landscape",
    shortLabel: "A3",
    pageSize: "A3 landscape",
    margin: "6mm 8mm",
    fileTag: "A3_Landscape",
    title: "A3 Landscape sheet (420 × 297 mm)",
  },
};

interface OrderItem {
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

interface Invoice {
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
}

interface CompanySettings {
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

interface OrderDetail {
  id: string;
  status: string;
  createdAt: string;
  chemist: {
    name: string;
    address: string;
    mobile: string | null;
    gstNo: string | null;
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
  items: OrderItem[];
  invoice: Invoice | null;
}

function currency(value: number | string): string {
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(value) || 0);
}

function shortDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  });
}

function getStateFromGstin(gstin: string | null): { code: string; name: string } {
  if (!gstin || gstin.trim().length < 2) return { code: "—", name: "—" };
  const prefix = gstin.trim().slice(0, 2);
  const STATE_CODES: Record<string, string> = {
    "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh",
    "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
    "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur",
    "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
    "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat",
    "27": "Maharashtra", "28": "Andhra Pradesh", "29": "Karnataka", "30": "Goa", "32": "Kerala",
    "33": "Tamil Nadu", "36": "Telangana", "37": "Andhra Pradesh"
  };
  return { code: prefix, name: STATE_CODES[prefix] || "State Code " + prefix };
}

interface SingleInvoiceProps {
  copyLabel: string;
  order: OrderDetail;
  company: CompanySettings | null;
  qrDataUrl: string | null;
  taxSplit: string;
  classSummary: Array<{
    gstPct: number;
    taxableValue: number;
    cgstAmount: number;
    sgstAmount: number;
    igstAmount: number;
  }>;
  freeStripsValue: number;
  bookedBy: string;
  finalGrandTotal: number;
  buyerGstin: string | null;
  buyerName: string;
  buyerAddress: string;
  buyerTerritory?: string | null;
  buyerSubArea?: string | null;
  buyerBeat?: string | null;
  variant?: "single" | "dual";
  compact?: boolean;
}

// Senior Accountant Grade Invoice Sheet (Auto-calibrates for A5, A5/A5 2-Up, A4 & A3)
function SingleInvoiceCard({
  copyLabel,
  order,
  company,
  qrDataUrl,
  taxSplit,
  classSummary,
  freeStripsValue,
  bookedBy,
  finalGrandTotal,
  buyerGstin,
  buyerName,
  buyerAddress,
  buyerTerritory,
  buyerSubArea,
  buyerBeat,
  variant = "single",
  compact = false,
}: SingleInvoiceProps) {
  const inv = order.invoice;
  const isCompact = variant === "dual" || compact;
  const isSingle = !isCompact;

  // Account State Data
  const sellerState = getStateFromGstin(company?.gstin ?? null);
  const buyerState = getStateFromGstin(buyerGstin);

  // Totals Summation for Table Footer
  const totalQuantity = order.items.reduce((sum, item) => sum + item.quantity, 0);
  const totalFreeQty = order.items.reduce((sum, item) => sum + (item.freeQty || 0), 0);
  const totalTaxable = classSummary.reduce((sum, c) => sum + c.taxableValue, 0);
  const totalCgst = classSummary.reduce((sum, c) => sum + c.cgstAmount, 0);
  const totalSgst = classSummary.reduce((sum, c) => sum + c.sgstAmount, 0);
  const totalIgst = classSummary.reduce((sum, c) => sum + c.igstAmount, 0);
  const totalTax = totalCgst + totalSgst + totalIgst;

  return (
    <div
      className={`invoice-card ${
        isCompact ? "dual-mode" : "single-mode"
      } relative bg-white border-2 border-slate-900 text-slate-900 leading-tight flex flex-col justify-between w-full`}
      style={{ boxSizing: "border-box" }}
    >
      {/* 1. Senior Accountant Diagonal Watermark (Anti-Counterfeit Background + Tiled Layer) */}
      <DocumentWatermark
        companyName={company?.name}
        logoUrl={company?.logoUrl}
        subtitle="OFFICIAL GST TAX INVOICE • STATUTORY COMMERCIAL COPY"
        showCenterSeal
        variant="invoice"
      />

      {/* Main Document Content Container */}
      <div className={`relative z-10 flex flex-col justify-between h-full ${isCompact ? "space-y-1 p-1.5" : "space-y-1.5 p-2.5"}`}>
        
        {/* ==================================================================== */}
        {/* SECTION 1: STATUTORY HEADER & OFFICIAL COPY BADGE                     */}
        {/* ==================================================================== */}
        <div className="border-b-2 border-slate-900 pb-1 flex items-start justify-between gap-2">
          {/* Company Identity */}
          <div className="flex items-start gap-2 min-w-0">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={company?.logoUrl || "/logo.png"}
              alt="Company Logo"
              className={`${isSingle ? "h-11 max-w-[135px]" : "h-8 max-w-[84px]"} w-auto object-contain border border-slate-400 p-0.5 bg-white shrink-0 shadow-2xs`}
              onError={(e) => {
                const target = e.currentTarget;
                if (target.src !== window.location.origin + "/logo.png") {
                  target.src = "/logo.png";
                }
              }}
            />
            <div className="min-w-0">
              <h1 className={`invoice-company-name ${isCompact ? "text-[11px]" : "text-sm sm:text-base"} font-black tracking-tight text-slate-950 uppercase leading-none`}>
                {company?.name || "METAPHARSIC LIFESCIENCES"}
              </h1>
              <p className={`${isCompact ? "text-[6.8px]" : "text-[9px] sm:text-[9.5px]"} font-medium text-slate-800 leading-tight mt-0.5 max-w-lg`}>
                {company?.address || "H.NO.4-8-147, GROUND FLOOR, HMT NAGAR, NACHARAM, UPPAL, TELANGANA"}
              </p>
              <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 ${isCompact ? "text-[6.8px]" : "text-[9px]"} font-mono text-slate-900 mt-0.5`}>
                <span><b>GSTIN:</b> {company?.gstin || "36ACHFM8773D1ZC"}</span>
                <span>•</span>
                <span><b>PAN:</b> {company?.panNo || "ACHFM7420L"}</span>
                {company?.phone && (
                  <>
                    <span>•</span>
                    <span><b>Ph:</b> {company.phone}</span>
                  </>
                )}
                <span>•</span>
                <span><b>State:</b> {sellerState.name} ({sellerState.code})</span>
              </div>
            </div>
          </div>

          {/* Document Title & Copy Box */}
          <div className="text-right shrink-0">
            <div className={`invoice-dark-bar inline-block border border-slate-950 bg-slate-950 text-white ${isCompact ? "px-1.5 py-0.5 text-[6.8px]" : "px-3 py-0.5 text-[9.5px] sm:text-[10px]"} font-mono font-black uppercase tracking-wider shadow-2xs`}>
              {copyLabel}
            </div>
            <div className="mt-0.5">
              <h2 className={`invoice-title ${isCompact ? "text-xs" : "text-base sm:text-lg"} font-serif font-black tracking-wide text-slate-950 uppercase leading-none`}>
                TAX INVOICE
              </h2>
              <p className={`${isCompact ? "text-[6px]" : "text-[8px]"} font-mono font-bold text-slate-700 uppercase tracking-tight mt-0.5`}>
                (Under Sec 31 CGST Act 2017 &amp; Rule 46)
              </p>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SECTION 2: CONSIGNOR & CONSIGNEE ACCOUNTS LEDGER BOX                  */}
        {/* ==================================================================== */}
        <div className={`grid grid-cols-2 border-2 border-slate-900 bg-slate-50/30 ${isCompact ? "text-[7px]" : "text-[9px]"}`}>
          {/* Left: Consignor (Details of Supplier) */}
          <div className={`${isCompact ? "p-1" : "p-1.5"} border-r border-slate-800 space-y-0.5 min-w-0`}>
            <div className="flex items-center justify-between border-b border-slate-300 pb-0.5 mb-0.5 gap-1">
              <span className={`font-mono font-black text-slate-950 uppercase ${isCompact ? "text-[6.5px]" : "text-[8.5px]"}`}>
                {isCompact ? "SUPPLIER (FROM)" : "CONSIGNOR / SUPPLIER (BILLED FROM)"}
              </span>
              <span className={`font-mono ${isCompact ? "text-[6.2px]" : "text-[8px]"} text-slate-700 font-bold shrink-0`}>
                DL: 20B/21B
              </span>
            </div>
            <p className={`font-bold text-slate-950 ${isCompact ? "text-[8px]" : "text-[10px]"} leading-tight break-words`}>
              {company?.name || "METAPHARSIC LIFESCIENCES"}
            </p>
            <p className={`text-slate-800 leading-tight ${isCompact ? "text-[6.5px]" : "text-[9px]"} line-clamp-2`}>{company?.address}</p>
            <div className={`grid grid-cols-2 gap-x-1 pt-0.5 ${isCompact ? "text-[6.2px]" : "text-[8.5px]"} font-mono border-t border-slate-200`}>
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">GST:</span> <b>{company?.gstin || "—"}</b></div>
              <div className="truncate"><span className="text-slate-600 font-sans font-bold">St:</span> <b>{sellerState.name} ({sellerState.code})</b></div>
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">DL:</span> <b>{company?.dlNo1 || "TG/MDL/2020-147387"}</b></div>
              <div className="truncate"><span className="text-slate-600 font-sans font-bold">PAN:</span> <b>{company?.panNo || "ACHFM7420L"}</b></div>
            </div>
          </div>

          {/* Right: Consignee (Details of Recipient / Buyer) */}
          <div className={`${isCompact ? "p-1" : "p-1.5"} space-y-0.5 min-w-0`}>
            <div className="flex items-center justify-between border-b border-slate-300 pb-0.5 mb-0.5 gap-1">
              <span className={`font-mono font-black text-slate-950 uppercase ${isCompact ? "text-[6.5px]" : "text-[8.5px]"}`}>
                {isCompact ? "BUYER (TO)" : "CONSIGNEE / RECIPIENT (BILLED TO)"}
              </span>
              <span className={`font-mono ${isCompact ? "text-[6.2px]" : "text-[8px]"} font-bold text-slate-700 shrink-0`}>
                RCM: <b className="text-slate-950">NO</b>
              </span>
            </div>
            <p className={`font-bold text-slate-950 ${isCompact ? "text-[8.5px]" : "text-[10.5px]"} leading-tight break-words`}>
              M/S {buyerName}
            </p>
            <p className={`text-slate-800 leading-tight ${isCompact ? "text-[6.5px]" : "text-[9px]"} line-clamp-2`}>{buyerAddress}</p>
            {(buyerTerritory || buyerSubArea || buyerBeat) && (
              <div className="flex items-center gap-1 flex-wrap pt-0.5">
                {buyerTerritory && (
                  <span className={`font-mono ${isCompact ? "text-[6px]" : "text-[7.5px]"} font-bold bg-sky-100 text-sky-950 border border-sky-300 px-1 rounded`}>
                    {buyerTerritory}
                  </span>
                )}
                {buyerBeat && (
                  <span className={`font-mono ${isCompact ? "text-[6px]" : "text-[7.5px]"} font-semibold bg-slate-100 text-slate-800 border border-slate-300 px-1 rounded`}>
                    Beat: {buyerBeat}
                  </span>
                )}
                {buyerSubArea && (
                  <span className={`font-mono ${isCompact ? "text-[6px]" : "text-[7.5px]"} text-slate-600 font-medium`}>
                    ({buyerSubArea})
                  </span>
                )}
              </div>
            )}
            <div className={`grid grid-cols-2 gap-x-1 pt-0.5 ${isCompact ? "text-[6.2px]" : "text-[8.5px]"} font-mono border-t border-slate-200`}>
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">GST:</span> <b>{buyerGstin || "UNREG."}</b></div>
              <div className="truncate"><span className="text-slate-600 font-sans font-bold">St:</span> <b>{buyerState.name} ({buyerState.code})</b></div>
              <div className="break-all"><span className="text-slate-600 font-sans font-bold">DL:</span> <b>{inv?.partyDlNo || "—"}</b></div>
              <div className="truncate"><span className="text-slate-600 font-sans font-bold">Ph:</span> <b>{inv?.partyPhone || order.chemist?.mobile || "—"}</b></div>
            </div>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SECTION 3: INVOICE & DISPATCH AUDIT MATRIX                             */}
        {/* ==================================================================== */}
        <div
          className={`border-2 border-slate-900 bg-transparent grid ${
            isCompact ? "grid-cols-3 text-[6.8px]" : "grid-cols-6 text-[8.5px]"
          } font-mono`}
        >
          <div className={`p-0.5 px-1 border-r border-slate-800 ${isCompact ? "border-b border-slate-400" : ""}`}>
            <span className="block text-[6px] font-sans font-bold text-slate-600 uppercase">Invoice No</span>
            <span className={`font-bold text-slate-950 ${isCompact ? "text-[7.5px]" : "text-[9.5px]"} break-all`}>{inv?.invoiceNo ?? "INV-PENDING"}</span>
          </div>
          <div className={`p-0.5 px-1 border-r border-slate-800 ${isCompact ? "border-b border-slate-400" : ""}`}>
            <span className="block text-[6px] font-sans font-bold text-slate-600 uppercase">Invoice Date</span>
            <span className={`font-bold text-slate-950 ${isCompact ? "text-[7.5px]" : "text-[9.5px]"}`}>{shortDate(inv?.createdAt ?? order.createdAt)}</span>
          </div>
          <div className={`p-0.5 px-1 ${isCompact ? "border-b border-slate-400" : "border-r border-slate-800"}`}>
            <span className="block text-[6px] font-sans font-bold text-slate-600 uppercase">Order / PO Ref</span>
            <span className={`font-bold text-slate-950 ${isCompact ? "text-[7.5px]" : "text-[9.5px]"}`}>{order.id.slice(0, 8).toUpperCase()}</span>
          </div>
          <div className="p-0.5 px-1 border-r border-slate-800">
            <span className="block text-[6px] font-sans font-bold text-slate-600 uppercase">L.R. / GR No</span>
            <span className="font-bold text-slate-950 truncate block">{inv?.lrNo ? `${inv.lrNo} · ${shortDate(inv.lrDate)}` : "—"}</span>
          </div>
          <div className="p-0.5 px-1 border-r border-slate-800">
            <span className="block text-[6px] font-sans font-bold text-slate-600 uppercase">Transport / Veh</span>
            <span className="font-bold text-slate-950 truncate block">{inv?.transport || inv?.vehicleNo ? `${inv?.transport ?? ""} ${inv?.vehicleNo ?? ""}` : "Direct Dispatch"}</span>
          </div>
          <div className="p-0.5 px-1">
            <span className="block text-[6px] font-sans font-bold text-slate-600 uppercase">Due / Terms</span>
            <span className="font-bold text-slate-950">{inv?.dueDate ? shortDate(inv.dueDate) : "Net 21 Days"}</span>
          </div>
        </div>

        {/* ==================================================================== */}
        {/* SECTION 4: STRICT ACCOUNTING LINE ITEMS TABLE                         */}
        {/* Percentage widths with table-fixed so ZERO columns clip on A5/A5/A4  */}
        {/* ==================================================================== */}
        <div className="border-2 border-slate-900 bg-transparent">
          {isCompact ? (
            <table className="invoice-table w-full table-fixed border-collapse text-[6.8px] bg-transparent">
              <colgroup>
                <col style={{ width: "4%" }} />
                <col style={{ width: "27%" }} />
                <col style={{ width: "13%" }} />
                <col style={{ width: "8%" }} />
                <col style={{ width: "8.5%" }} />
                <col style={{ width: "8.5%" }} />
                <col style={{ width: "5.5%" }} />
                <col style={{ width: "9.5%" }} />
                <col style={{ width: "6%" }} />
                <col style={{ width: "10%" }} />
              </colgroup>
              <thead>
                <tr className="bg-slate-950 text-white font-mono font-bold uppercase text-[6.5px] border-b border-slate-900">
                  <th className="py-1 px-0.5 text-center border-r border-slate-700">#</th>
                  <th className="py-1 px-1 text-left border-r border-slate-700">Product / Pack / HSN</th>
                  <th className="py-1 px-0.5 text-center border-r border-slate-700">Batch / Exp</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Qty</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">MRP</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Rate</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Dis%</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Taxable</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">GST%</th>
                  <th className="py-1 px-1 text-right">Total ₹</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 font-mono text-[6.8px]">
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
                    <tr key={item.id}>
                      <td className="py-0.5 px-0.5 text-center border-r border-slate-300 text-slate-600 font-bold align-top">{i + 1}</td>
                      <td className="py-0.5 px-1 text-left border-r border-slate-300 font-sans align-top break-words">
                        <div className="font-black text-slate-950 text-[7.2px] leading-tight">{item.product.name}</div>
                        <div className="text-[6px] font-mono text-slate-600 leading-tight">
                          {item.packSize ?? "10x10"} · HSN {item.hsnCode || "300490"}
                        </div>
                      </td>
                      <td className="py-0.5 px-0.5 text-center border-r border-slate-300 align-top break-all">
                        <div className="font-bold text-slate-950 leading-tight">{item.batchNo ?? "BTH-921"}</div>
                        <div className="text-[5.8px] text-slate-600 leading-tight">{shortDate(item.expDate)}</div>
                      </td>
                      <td className="py-0.5 px-0.5 text-right border-r border-slate-300 font-black text-slate-950 align-top">
                        <div>{item.quantity}</div>
                        {item.freeQty > 0 && <div className="text-[5.6px] font-bold text-slate-700">+{item.freeQty}F</div>}
                      </td>
                      <td className="py-0.5 px-0.5 text-right border-r border-slate-300 text-slate-800 align-top">{currency(mrpDisplay)}</td>
                      <td className="py-0.5 px-0.5 text-right border-r border-slate-300 font-bold text-slate-950 align-top">{currency(item.price)}</td>
                      <td className="py-0.5 px-0.5 text-right border-r border-slate-300 text-slate-700 align-top">{Number(item.discountPct).toFixed(0)}</td>
                      <td className="py-0.5 px-0.5 text-right border-r border-slate-300 font-bold text-slate-950 align-top">{currency(t.taxableValue)}</td>
                      <td className="py-0.5 px-0.5 text-right border-r border-slate-300 text-slate-800 align-top">{Number(item.gstPct).toFixed(0)}%</td>
                      <td className="py-0.5 px-1 text-right font-black text-slate-950 align-top">{currency(t.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 text-slate-950 font-mono font-black text-[6.8px] border-t-2 border-slate-900">
                  <td colSpan={3} className="py-1 px-1 text-left border-r border-slate-400 font-sans uppercase">
                    Total: {order.items.length} Lines
                  </td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">
                    {totalQuantity}{totalFreeQty > 0 ? `+${totalFreeQty}F` : ""}
                  </td>
                  <td colSpan={3} className="py-1 px-0.5 text-right border-r border-slate-400 font-sans uppercase text-[6.2px]">
                    Sub-Totals:
                  </td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">{currency(totalTaxable)}</td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">{currency(totalTax)}</td>
                  <td className="py-1 px-1 text-right text-slate-950 text-[7.2px]">{currency(finalGrandTotal)}</td>
                </tr>
              </tfoot>
            </table>
          ) : (
            <table className="invoice-table w-full table-fixed border-collapse text-[8px] bg-transparent">
              <colgroup>
                {taxSplit === "CGST_SGST" ? (
                  <>
                    <col style={{ width: "3%" }} />
                    <col style={{ width: "17.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "5.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "4%" }} />
                    <col style={{ width: "3.5%" }} />
                    <col style={{ width: "6%" }} />
                    <col style={{ width: "6%" }} />
                    <col style={{ width: "4%" }} />
                    <col style={{ width: "7.5%" }} />
                    <col style={{ width: "4.5%" }} />
                    <col style={{ width: "5.5%" }} />
                    <col style={{ width: "5.5%" }} />
                    <col style={{ width: "8%" }} />
                  </>
                ) : (
                  <>
                    <col style={{ width: "3%" }} />
                    <col style={{ width: "19.5%" }} />
                    <col style={{ width: "7%" }} />
                    <col style={{ width: "6%" }} />
                    <col style={{ width: "7%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "4%" }} />
                    <col style={{ width: "3.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "6.5%" }} />
                    <col style={{ width: "4.5%" }} />
                    <col style={{ width: "8%" }} />
                    <col style={{ width: "4.5%" }} />
                    <col style={{ width: "5.5%" }} />
                    <col style={{ width: "8%" }} />
                  </>
                )}
              </colgroup>
              <thead>
                <tr className="bg-slate-950 text-white font-mono font-bold uppercase text-[7.5px] border-b-2 border-slate-900 tracking-tight">
                  <th className="py-1 px-0.5 text-center border-r border-slate-700">#</th>
                  <th className="py-1 px-1 text-left border-r border-slate-700">Product Description</th>
                  <th className="py-1 px-0.5 text-center border-r border-slate-700">HSN</th>
                  <th className="py-1 px-0.5 text-left border-r border-slate-700">Pack</th>
                  <th className="py-1 px-0.5 text-center border-r border-slate-700">Batch</th>
                  <th className="py-1 px-0.5 text-center border-r border-slate-700">Exp</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Qty</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Free</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">MRP</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Rate</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Dis%</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">Taxable</th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">
                    {taxSplit === "CGST_SGST" ? "GST%" : "IGST%"}
                  </th>
                  <th className="py-1 px-0.5 text-right border-r border-slate-700">
                    {taxSplit === "CGST_SGST" ? "CGST" : "IGST"}
                  </th>
                  {taxSplit === "CGST_SGST" && (
                    <th className="py-1 px-0.5 text-right border-r border-slate-700">SGST</th>
                  )}
                  <th className="py-1 px-1 text-right">Total (₹)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-300 font-mono text-[8px]">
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
                    <tr key={item.id} className="hover:bg-slate-50/80">
                      <td className="py-1 px-0.5 text-center border-r border-slate-300 text-slate-600 font-bold">{i + 1}</td>
                      <td className="py-1 px-1 text-left border-r border-slate-300 font-sans font-black text-slate-950 text-[8.5px] break-words">
                        {item.product.name}
                      </td>
                      <td className="py-1 px-0.5 text-center border-r border-slate-300 text-slate-800 font-semibold break-all">{item.hsnCode || "300490"}</td>
                      <td className="py-1 px-0.5 text-left border-r border-slate-300 font-sans text-slate-800 font-medium break-words">{item.packSize ?? "10x10"}</td>
                      <td className="py-1 px-0.5 text-center border-r border-slate-300 font-bold text-slate-950 break-all">{item.batchNo ?? "BTH-921"}</td>
                      <td className="py-1 px-0.5 text-center border-r border-slate-300 text-slate-800">{shortDate(item.expDate)}</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 font-black text-slate-950">{item.quantity}</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 text-slate-800 font-bold">{item.freeQty || "—"}</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 text-slate-800">{currency(mrpDisplay)}</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 font-bold text-slate-950">{currency(item.price)}</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 text-slate-700">{Number(item.discountPct).toFixed(1)}%</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 font-bold text-slate-950">{currency(t.taxableValue)}</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 text-slate-800">{Number(item.gstPct).toFixed(1)}%</td>
                      <td className="py-1 px-0.5 text-right border-r border-slate-300 font-semibold text-slate-900">
                        {taxSplit === "CGST_SGST" ? currency(t.cgstAmount) : currency(t.igstAmount)}
                      </td>
                      {taxSplit === "CGST_SGST" && (
                        <td className="py-1 px-0.5 text-right border-r border-slate-300 font-semibold text-slate-900">
                          {currency(t.sgstAmount)}
                        </td>
                      )}
                      <td className="py-1 px-1 text-right font-black text-slate-950">{currency(t.amount)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="bg-slate-100 text-slate-950 font-mono font-black text-[8px] border-t-2 border-slate-900">
                  <td colSpan={6} className="py-1 px-1 text-left border-r border-slate-400 font-sans uppercase">
                    <b>Total:</b> {order.items.length} Lines
                  </td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">{totalQuantity}</td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">{totalFreeQty || "—"}</td>
                  <td colSpan={3} className="py-1 px-0.5 text-right border-r border-slate-400 font-sans uppercase text-[7.5px]">
                    Sub-Totals:
                  </td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">{currency(totalTaxable)}</td>
                  <td className="py-1 px-0.5 text-center border-r border-slate-400">—</td>
                  <td className="py-1 px-0.5 text-right border-r border-slate-400">
                    {taxSplit === "CGST_SGST" ? currency(totalCgst) : currency(totalIgst)}
                  </td>
                  {taxSplit === "CGST_SGST" && (
                    <td className="py-1 px-0.5 text-right border-r border-slate-400">{currency(totalSgst)}</td>
                  )}
                  <td className="py-1 px-1 text-right text-slate-950 text-[8.5px]">{currency(finalGrandTotal)}</td>
                </tr>
              </tfoot>
            </table>
          )}
        </div>

        {/* ==================================================================== */}
        {/* SECTION 5: ACCOUNTING AUDIT SCHEDULE & SETTLEMENT                      */}
        {/* 2-column in compact A5 / A5-2Up mode, 3-column in wide A4 / A3 mode  */}
        {/* ==================================================================== */}
        <div className={`grid ${isCompact ? "grid-cols-2 gap-1 text-[6.8px]" : "grid-cols-3 gap-1.5 text-[8.5px]"} pt-0.5`}>
          
          {/* Column 1: Statutory GST Tax Schedule & Bank Remittance */}
          <div className="space-y-1 min-w-0">
            <div className="border border-slate-900 bg-transparent">
              <div className={`invoice-dark-bar bg-slate-900 text-white font-mono ${isCompact ? "text-[6.3px]" : "text-[8px]"} font-bold px-1.5 py-0.5 uppercase`}>
                Statutory GST Tax Summary
              </div>
              <table className={`w-full ${isCompact ? "text-[6.2px]" : "text-[8px]"} font-mono bg-transparent`}>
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
                      <td className="py-0.5 px-1 text-right text-slate-900">{currency(c.taxableValue)}</td>
                      {taxSplit === "CGST_SGST" ? (
                        <>
                          <td className="py-0.5 px-1 text-right text-slate-900">{currency(c.cgstAmount)}</td>
                          <td className="py-0.5 px-1 text-right text-slate-900">{currency(c.sgstAmount)}</td>
                        </>
                      ) : (
                        <td className="py-0.5 px-1 text-right text-slate-900">{currency(c.igstAmount)}</td>
                      )}
                      <td className="py-0.5 px-1 text-right font-black text-slate-950">
                        {currency(taxSplit === "CGST_SGST" ? c.cgstAmount + c.sgstAmount : c.igstAmount)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Electronic Bank Remittance & High-Accuracy UPI QR Code */}
            <div className={`border border-slate-900 p-1 bg-transparent flex items-start justify-between gap-1 ${isCompact ? "text-[6.2px]" : "text-[8px]"} font-mono`}>
              <div className="space-y-0.5 leading-tight min-w-0">
                <span className={`font-sans font-bold text-slate-950 uppercase block ${isCompact ? "text-[6px]" : "text-[7.5px]"}`}>
                  Bank (NEFT/RTGS):
                </span>
                <p className="truncate"><span className="text-slate-600 font-sans font-bold">Bank:</span> <b>{company?.bankName ?? "State Bank of India"}</b></p>
                <p className="break-all"><span className="text-slate-600 font-sans font-bold">A/C:</span> <b className="text-slate-950 font-bold">{company?.accountNo ?? "45259232976"}</b></p>
                <p><span className="text-slate-600 font-sans font-bold">IFSC:</span> <b className="text-slate-950 font-bold">{company?.ifscCode ?? "SBIN0007109"}</b></p>
                <p className="truncate"><span className="text-slate-600 font-sans font-bold">Branch:</span> <b>{company?.bankBranch ?? "Nacharam"}</b></p>
              </div>
              {qrDataUrl && (
                <div className="text-center shrink-0 border-l border-slate-300 pl-1.5 flex flex-col items-center justify-center">
                  <div className="bg-white p-0.5 border border-slate-400">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={qrDataUrl}
                      alt="Scan UPI QR"
                      className={`${isCompact ? "w-11 h-11" : "w-16 h-16"} mx-auto object-contain`}
                      style={{ imageRendering: "pixelated" }}
                    />
                  </div>
                  <span className={`${isCompact ? "text-[5.5px]" : "text-[7px]"} font-sans font-black text-slate-950 uppercase tracking-tight mt-0.5`}>
                    Scan &amp; Pay
                  </span>
                </div>
              )}
            </div>

            {isCompact && (
              <div className="border border-slate-900 p-1 bg-transparent text-[5.8px] leading-tight text-slate-800 space-y-0.5">
                <p className="font-mono font-bold text-slate-950 uppercase">Sec 19 Warranty &amp; Terms:</p>
                <p className="italic font-serif">Drugs warranted under Sec 19, Drugs &amp; Cosmetics Act 1940. 18% p.a. on overdue bills; goods not returnable; local jurisdiction.</p>
                <div className="flex flex-wrap justify-between gap-x-2 border-t border-slate-200 pt-0.5 font-mono text-[6px]">
                  <span>Booked: <b>{bookedBy}</b></span>
                  {order.doctor && <span>Dr. <b>{order.doctor.fullName}</b></span>}
                </div>
              </div>
            )}
          </div>

          {/* Column 2 (Wide A4/A3 Only): Legal Declarations & Terms of Sale */}
          {!isCompact && (
            <div className="border border-slate-900 p-1.5 bg-transparent space-y-1 flex flex-col justify-between text-[7.5px] leading-tight min-w-0">
              <div>
                <p className="font-mono font-black text-slate-950 uppercase border-b border-slate-300 pb-0.5 mb-0.5 text-[8px]">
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

              <div className="border-t border-slate-200 pt-0.5 text-slate-700 font-mono text-[7px] flex flex-wrap justify-between gap-x-2">
                <span>Booked: <b className="text-slate-950">{bookedBy}</b></span>
                {order.doctor && (
                  <span>Prescribed By: <b className="text-purple-950">Dr. {order.doctor.fullName}</b></span>
                )}
                <span>Status: <b className="uppercase text-slate-950">{order.status}</b></span>
              </div>
            </div>
          )}

          {/* Column 3 (or Col 2 in compact): Ledger Settlement & Authorised Signatures */}
          <div className="space-y-1 flex flex-col justify-between min-w-0">
            {/* Financial Settlement Box */}
            <div className={`border-2 border-slate-900 ${isCompact ? "p-1 text-[7px]" : "p-1.5 text-[9px]"} bg-slate-50/50 font-mono space-y-0.5`}>
              <div className="flex justify-between">
                <span className={`text-slate-700 font-sans ${isCompact ? "text-[6.5px]" : "text-[8px]"} font-bold`}>Gross Taxable:</span>
                <span className="font-bold text-slate-950">₹{currency(totalTaxable)}</span>
              </div>
              <div className="flex justify-between">
                <span className={`text-slate-700 font-sans ${isCompact ? "text-[6.5px]" : "text-[8px]"} font-bold`}>Total Tax (GST):</span>
                <span className="font-bold text-slate-950">₹{currency(totalTax)}</span>
              </div>
              {Number(inv?.totalDiscount ?? 0) > 0 && (
                <div className="flex justify-between text-slate-800">
                  <span className={`font-sans ${isCompact ? "text-[6.5px]" : "text-[8px]"} font-bold`}>Trade Discount:</span>
                  <span className="font-bold text-rose-700">−₹{currency(inv?.totalDiscount ?? 0)}</span>
                </div>
              )}
              {Number(inv?.roundOff ?? 0) !== 0 && (
                <div className="flex justify-between text-slate-700">
                  <span className={`font-sans ${isCompact ? "text-[6.5px]" : "text-[8px]"} font-bold`}>Round Off:</span>
                  <span className="font-bold text-slate-950">₹{currency(inv?.roundOff ?? 0)}</span>
                </div>
              )}

              {/* Grand Total Callout Box */}
              <div className="border-t-2 border-b-2 border-slate-950 py-0.5 my-0.5 flex items-baseline justify-between bg-white px-1">
                <span className={`font-sans font-black text-slate-950 uppercase ${isCompact ? "text-[7px]" : "text-[9px]"}`}>
                  NET TOTAL:
                </span>
                <span className={`invoice-grand-total ${isCompact ? "text-xs" : "text-base sm:text-lg"} font-black text-slate-950`}>
                  ₹{currency(finalGrandTotal)}
                </span>
              </div>

              {/* Amount in Words */}
              <div className={`${isCompact ? "text-[5.8px]" : "text-[7.5px]"} leading-tight text-slate-900`}>
                <span className="font-sans font-bold text-slate-600 uppercase block">In Words:</span>
                <span className="font-bold italic uppercase block mt-0.5 break-words">
                  ** {numberToWords(finalGrandTotal)} **
                </span>
              </div>
            </div>

            {/* Formal Double Signature Matrix */}
            <div className={`border border-slate-900 p-1 bg-white grid grid-cols-2 gap-1 ${isCompact ? "text-[6px]" : "text-[7.5px]"}`}>
              <div className={`border-r border-slate-300 pr-1 text-center flex flex-col justify-between ${isCompact ? "min-h-[28px]" : "min-h-[36px]"}`}>
                <span className="text-slate-600 font-sans font-semibold">Receiver&apos;s Sign:</span>
                <span className="border-t border-dashed border-slate-400 block pt-0.5 font-bold text-slate-800">
                  Seal &amp; Stamp
                </span>
              </div>
              <div className={`text-right flex flex-col justify-between ${isCompact ? "min-h-[28px]" : "min-h-[36px]"}`}>
                <span className="font-bold text-slate-950 block truncate">
                  For {company?.name || "METAPHARSIC"}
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

export default function InvoicePage() {
  const params = useParams();
  const router = useRouter();
  const orderId = params?.id as string;
  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [company, setCompany] = useState<CompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  
  // Paper Size & Layout States — default to A5 / A5 (2-Up on A4 Landscape)
  const [paperSize, setPaperSize] = useState<PaperSize>("A5_DUAL");
  const [viewMode, setViewMode] = useState<ViewMode>("DUAL_2UP");
  const [leftCopy, setLeftCopy] = useState<"ORIGINAL" | "DUPLICATE" | "TRIPLICATE">("ORIGINAL");
  const [rightCopy, setRightCopy] = useState<"ORIGINAL" | "DUPLICATE" | "TRIPLICATE">("DUPLICATE");
  const [role, setRole] = useState<string | null>(null);
  const [editingInvoice, setEditingInvoice] = useState(false);
  const [waStatus, setWaStatus] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);

  const selectPaperSize = (next: PaperSize) => {
    setPaperSize(next);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem("tmr_invoice_paper_size", next);
      } catch {}
    }
    if (next === "A5_DUAL") {
      if (viewMode !== "ALL_THREE") setViewMode("DUAL_2UP");
    } else if (next !== "A3" && viewMode === "DUAL_2UP") {
      setViewMode("ORIGINAL");
    }
  };

  const selectViewMode = (next: ViewMode) => {
    setViewMode(next);
    if (next === "DUAL_2UP" && paperSize !== "A5_DUAL" && paperSize !== "A3") {
      setPaperSize("A5_DUAL");
    }
  };

  const loadData = () => {
    if (!orderId) return;
    Promise.all([
      apiClient.get(`/api/orders/${orderId}`),
      apiClient.get("/api/company-settings"),
    ])
      .then(([orderRes, companyRes]) => {
        setOrder(orderRes.data.data.order);
        setCompany(companyRes.data.data.settings);
      })
      .catch((err) => {
        setError(err.response?.data?.error || err.message || "Failed to load invoice");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (typeof window !== "undefined") {
      const token = localStorage.getItem("accessToken");
      if (token) {
        try {
          setRole(JSON.parse(atob(token.split(".")[1])).role ?? null);
        } catch {}
      }
      try {
        const saved = localStorage.getItem("tmr_invoice_paper_size") as PaperSize | null;
        if (saved && saved in PAPER_SIZE_META) {
          setPaperSize(saved);
          setViewMode(saved === "A5_DUAL" ? "DUAL_2UP" : "ORIGINAL");
        }
      } catch {}
    }
    loadData();
  }, [orderId]);

  const isAdmin = role === "ADMIN" || role === "MD";

  useEffect(() => {
    if (!order) return;
    const inv = order.invoice;
    const finalAmount = Number(inv?.grandTotal ?? inv?.amount ?? 0);
    const payeeVpa = company?.upiId || "SBIBHIM.INSTANT90889373636766474@sbipay";
    const payeeName = company?.name || "Metapharsic Lifesciences";
    const invoiceRef = inv?.invoiceNo || order.id.slice(0, 8);

    // NPCI UPI Specification Compliant Deep-Link URI
    const upiUri = `upi://pay?pa=${encodeURIComponent(
      payeeVpa
    )}&pn=${encodeURIComponent(payeeName)}&am=${finalAmount.toFixed(
      2
    )}&cu=INR&tn=${encodeURIComponent(
      `Inv ${invoiceRef}`
    )}`;

    // High-Accuracy, High-Density Crisp QR Code Generation
    QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: "H", // High accuracy: 30% error correction recovery
      width: 512,                // Crisp 512x512 bitmap for laser printing & screen clarity
      margin: 1,                 // Exact quiet zone
      color: {
        dark: "#000000",
        light: "#ffffff",
      },
    })
      .then(setQrDataUrl)
      .catch((err) => console.error("QR Code Error:", err));
  }, [order, company]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-300 p-8 text-center max-w-sm w-full space-y-3">
          <div className="w-10 h-10 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto"></div>
          <p className="font-mono text-xs uppercase font-bold text-slate-700">Loading Pharmaceutical Tax Invoice...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="min-h-screen bg-slate-100 flex flex-col items-center justify-center p-4 text-center">
        <p className="text-rose-600 font-mono font-bold text-sm mb-4">{error || "Invoice not found"}</p>
        <button
          onClick={() => router.back()}
          className="bg-slate-900 text-white font-mono px-4 py-2 text-xs font-bold uppercase tracking-wide hover:bg-slate-800"
        >
          Return to Console
        </button>
      </div>
    );
  }

  const gstLines = order.items.map((item) => ({
    quantity: item.quantity,
    price: Number(item.price),
    discountPct: 0,
    gstPct: Number(item.gstPct),
  }));
  const inv = order.invoice;
  const buyerGstin = inv?.partyGstNo ?? order.chemist?.gstNo ?? null;
  const buyerName = inv?.partyName ?? order.chemist?.name ?? order.doctor?.fullName ?? "—";
  const buyerAddress = inv?.partyAddress ?? order.chemist?.address ?? order.doctor?.clinicAddress ?? "—";
  const buyerTerritory = order.chemist?.territory?.name ?? order.doctor?.territory?.name ?? null;
  const buyerSubArea = order.chemist?.subArea ?? order.doctor?.subArea ?? null;
  const buyerBeat = order.chemist?.beatName ?? order.doctor?.beatName ?? null;
  const taxSplit = determineTaxSplit(company?.gstin, buyerGstin);
  const classSummary = taxClassSummaryWithSplit(gstLines, taxSplit);
  const freeStripsValue = computeFreeStripsValue(
    order.items.map((item) => ({ freeQty: item.freeQty, rate: Number(item.price) }))
  );
  const bookedBy = order.employee ? `${order.employee.firstName} ${order.employee.lastName}` : "—";
  const finalGrandTotal = Number(inv?.grandTotal ?? inv?.amount ?? 0);

  const copyLabelMap: Record<"ORIGINAL" | "DUPLICATE" | "TRIPLICATE", string> = {
    ORIGINAL: "ORIGINAL FOR RECIPIENT",
    DUPLICATE: "DUPLICATE FOR TRANSPORTER",
    TRIPLICATE: "TRIPLICATE FOR SUPPLIER",
  };

  const handleDownload = (mode: ViewMode) => {
    selectViewMode(mode);
    const invNo = order?.invoice?.invoiceNo || order?.id?.slice(0, 8) || "INV";
    const labelMap: Record<ViewMode, string> = {
      ORIGINAL: "ORIGINAL",
      DUPLICATE: "DUPLICATE",
      TRIPLICATE: "TRIPLICATE",
      ALL_THREE: "TRIPLICATE_SET",
      DUAL_2UP: "A5_A5_DUAL",
    };
    const oldTitle = document.title;
    document.title = `Tax_Invoice_${invNo}_${labelMap[mode]}_${PAPER_SIZE_META[paperSize].fileTag}`;
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = oldTitle;
      }, 1500);
    }, 150);
  };

  const activeMeta = PAPER_SIZE_META[paperSize];
  const isCompactPaper = paperSize === "A5_DUAL" || paperSize === "A5_PORTRAIT";
  const singleScreenMaxW =
    paperSize === "A5_PORTRAIT"
      ? "max-w-[580px]"
      : paperSize === "A5_LANDSCAPE"
      ? "max-w-[820px]"
      : paperSize === "A3"
      ? "max-w-[1280px]"
      : "max-w-[860px]";
  const sharedCardProps = {
    order,
    company,
    qrDataUrl,
    taxSplit,
    classSummary,
    freeStripsValue,
    bookedBy,
    finalGrandTotal,
    buyerGstin,
    buyerName,
    buyerAddress,
    buyerTerritory,
    buyerSubArea,
    buyerBeat,
  };

  return (
    <div className="min-h-screen bg-slate-200 py-6 px-3 print:bg-white print:p-0 print:m-0 print:w-full">
      {/* Clean ISO 216 Print CSS — True A5/A5 (2-Up on A4 Landscape), A5 Single, A5 Landscape, A4, A3 */}
      <style>{`
        .invoice-card table tbody tr,
        .invoice-card table tbody td {
          background-color: transparent !important;
        }
        @media print {
          @page {
            size: ${activeMeta.pageSize};
            margin: ${activeMeta.margin};
          }
          html, body {
            width: 100% !important;
            max-width: 100% !important;
            height: auto !important;
            margin: 0 !important;
            padding: 0 !important;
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
          .a3-single-sheet {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-sizing: border-box !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .dual-a4-sheet, .a3-dual-sheet {
            display: grid !important;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
            column-gap: 6mm !important;
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            box-sizing: border-box !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            align-items: start !important;
          }
          .invoice-half {
            width: 100% !important;
            min-width: 0 !important;
            overflow: hidden !important;
          }
          .invoice-card {
            border: 1.5pt solid #0f172a !important;
            box-shadow: none !important;
            width: 100% !important;
            max-width: 100% !important;
            border-radius: 0 !important;
            box-sizing: border-box !important;
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
          .invoice-card table {
            width: 100% !important;
            table-layout: fixed !important;
            border-collapse: collapse !important;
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
            font-size: ${isCompactPaper ? "6.2pt" : "7.2pt"} !important;
            padding: ${isCompactPaper ? "1.6pt 1.4pt" : "2.2pt 2pt"} !important;
            line-height: 1.15 !important;
          }
          .invoice-card .invoice-table td {
            font-size: ${isCompactPaper ? "6.2pt" : "7.2pt"} !important;
            padding: ${isCompactPaper ? "1.6pt 1.4pt" : "2.2pt 2pt"} !important;
            line-height: 1.15 !important;
          }
          .invoice-title {
            font-size: ${isCompactPaper ? "10.5pt" : "14pt"} !important;
            font-weight: 900 !important;
          }
          .invoice-company-name {
            font-size: ${isCompactPaper ? "9.5pt" : "13pt"} !important;
            font-weight: 900 !important;
          }
          .invoice-grand-total {
            font-size: ${isCompactPaper ? "10pt" : "14pt"} !important;
            font-weight: 900 !important;
          }
        }
      `}</style>

      {/* Senior Executive Accounting Console (Screen Only) */}
      <div className="max-w-[1200px] mx-auto mb-4 bg-slate-900 text-white border-2 border-slate-950 p-3 shadow-lg space-y-3 no-print">
        {/* Row 1: Back, Paper Specification & Direct Download Buttons */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.back()}
              className="flex items-center gap-1.5 text-xs font-mono font-bold text-slate-200 bg-slate-800 border border-slate-700 px-3 py-1.5 hover:bg-slate-700 transition"
            >
              <ArrowLeft size={14} /> Back
            </button>

            {/* Paper Size / Slip Format Selector */}
            <div className="flex flex-wrap items-center gap-1 bg-slate-800 border border-slate-700 px-2 py-1 text-xs font-mono">
              <span className="text-slate-400 font-bold text-[10px] uppercase">Paper:</span>
              {(["A5_DUAL", "A5_PORTRAIT", "A5_LANDSCAPE", "A4", "A3"] as PaperSize[]).map((sizeKey) => {
                const meta = PAPER_SIZE_META[sizeKey];
                const active = paperSize === sizeKey;
                return (
                  <button
                    key={sizeKey}
                    type="button"
                    onClick={() => selectPaperSize(sizeKey)}
                    className={`px-2 py-0.5 text-xs font-bold transition cursor-pointer ${
                      active
                        ? sizeKey === "A5_DUAL"
                          ? "bg-emerald-600 text-white shadow-xs"
                          : "bg-blue-600 text-white shadow-xs"
                        : "text-slate-300 hover:text-white"
                    }`}
                    title={meta.title}
                  >
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Statutory Download Options */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono font-bold text-slate-400">Download Copy:</span>
            <button
              onClick={() => handleDownload("ORIGINAL")}
              className="flex items-center gap-1.5 bg-blue-700 hover:bg-blue-600 text-white px-2.5 py-1 text-xs font-mono font-bold transition"
              title="Download / Print Original for Recipient"
            >
              <Download size={13} /> Original
            </button>
            <button
              onClick={() => handleDownload("DUPLICATE")}
              className="flex items-center gap-1.5 bg-amber-700 hover:bg-amber-600 text-white px-2.5 py-1 text-xs font-mono font-bold transition"
              title="Download / Print Duplicate for Transporter"
            >
              <Download size={13} /> Duplicate
            </button>
            <button
              onClick={() => handleDownload("TRIPLICATE")}
              className="flex items-center gap-1.5 bg-purple-700 hover:bg-purple-600 text-white px-2.5 py-1 text-xs font-mono font-bold transition"
              title="Download / Print Triplicate for Supplier"
            >
              <Download size={13} /> Triplicate
            </button>
            <button
              onClick={() => handleDownload("ALL_THREE")}
              className="flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-1 text-xs font-mono font-bold transition"
              title="Download Complete 3-Page Triplicate Set Bundle"
            >
              <Layers size={13} /> All 3 Copies (Bundle)
            </button>
            {order.invoice && (
              <button
                disabled={waBusy}
                onClick={async () => {
                  setWaBusy(true);
                  setWaStatus(await sendInvoiceOnWhatsApp(order.id, order.invoice!.invoiceNo));
                  setWaBusy(false);
                }}
                className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white px-3 py-1 text-xs font-mono font-bold transition disabled:opacity-50"
                title="Send invoice amount and details to the party on WhatsApp"
              >
                <Send size={13} /> Send WhatsApp
              </button>
            )}
            {waStatus && <span className="text-[11px] font-mono text-emerald-300">{waStatus}</span>}
            {isAdmin && order?.invoice && (
              <button
                onClick={() => setEditingInvoice(true)}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1 text-xs font-mono font-bold transition rounded shadow-xs"
                title="Admin Only: Edit Invoice Details & Line Items"
              >
                <Pencil size={13} /> Edit Invoice
              </button>
            )}
          </div>
        </div>

        {/* Row 2: View Mode Switcher & Master Print Button */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono font-bold text-slate-400">Format:</span>
            {(["ORIGINAL", "DUPLICATE", "TRIPLICATE", "ALL_THREE", "DUAL_2UP"] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => selectViewMode(mode)}
                className={`px-2.5 py-1 text-xs font-mono font-bold transition cursor-pointer ${
                  viewMode === mode
                    ? "bg-white text-slate-950 font-black shadow-xs"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700 hover:text-white"
                }`}
              >
                {mode === "ORIGINAL"
                  ? "Original Copy"
                  : mode === "DUPLICATE"
                  ? "Duplicate Copy"
                  : mode === "TRIPLICATE"
                  ? "Triplicate Copy"
                  : mode === "ALL_THREE"
                  ? "All 3 Copies (Bundle)"
                  : "A5 / A5 Dual (2-Up)"}
              </button>
            ))}

            {viewMode === "DUAL_2UP" && (
              <div className="flex items-center gap-2 ml-2 pl-2 border-l border-slate-700 font-mono text-[11px]">
                <span className="text-slate-400">Left:</span>
                <SearchableSelect
                  value={leftCopy}
                  onChange={(e) => setLeftCopy(e.target.value as any)}
                  className="w-28"
                  buttonClassName="bg-slate-800 border-slate-600 text-white px-2 py-0.5 font-bold text-[11px]"
                >
                  <option value="ORIGINAL">Original</option>
                  <option value="DUPLICATE">Duplicate</option>
                  <option value="TRIPLICATE">Triplicate</option>
                </SearchableSelect>
                <span className="text-slate-400">Right:</span>
                <SearchableSelect
                  value={rightCopy}
                  onChange={(e) => setRightCopy(e.target.value as any)}
                  className="w-28"
                  buttonClassName="bg-slate-800 border-slate-600 text-white px-2 py-0.5 font-bold text-[11px]"
                >
                  <option value="DUPLICATE">Duplicate</option>
                  <option value="TRIPLICATE">Triplicate</option>
                  <option value="ORIGINAL">Original</option>
                </SearchableSelect>
              </div>
            )}
          </div>

          <button
            onClick={() => handleDownload(viewMode)}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 text-xs font-mono font-black uppercase tracking-wider transition shadow-md"
          >
            <Printer size={15} /> Print / Save PDF
          </button>
        </div>
      </div>

      {/* Main Invoices Layout according to Selected View Mode & Paper Size */}
      {viewMode === "ALL_THREE" ? (
        paperSize === "A5_DUAL" ? (
          /* All 3 Copies packed as A5/A5 on 2 A4 Landscape Sheets (Orig+Dup, then Triplicate) */
          <div className="space-y-6 print:space-y-0 max-w-[1400px] mx-auto print:max-w-none print:w-full">
            <div className="dual-a4-sheet grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-4 print:gap-0 items-start relative">
              <div className="invoice-half w-full">
                <SingleInvoiceCard copyLabel={copyLabelMap.ORIGINAL} {...sharedCardProps} variant="dual" compact />
              </div>
              <div className="hidden lg:flex print:flex absolute left-1/2 top-0 bottom-0 -translate-x-1/2 flex-col items-center justify-between pointer-events-none z-20 select-none">
                <span className="text-[7px] bg-slate-200 print:bg-white px-0.5 font-mono flex items-center gap-0.5 font-bold text-slate-600">
                  <Scissors size={9} className="rotate-90" /> CUT
                </span>
                <div className="w-[1px] h-full border-r border-dashed border-slate-600 my-1" />
                <Scissors size={9} className="rotate-90 text-slate-500" />
              </div>
              <div className="invoice-half w-full">
                <SingleInvoiceCard copyLabel={copyLabelMap.DUPLICATE} {...sharedCardProps} variant="dual" compact />
              </div>
            </div>

            <div className="dual-a4-sheet page-break grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-4 print:gap-0 items-start relative">
              <div className="invoice-half w-full">
                <SingleInvoiceCard copyLabel={copyLabelMap.TRIPLICATE} {...sharedCardProps} variant="dual" compact />
              </div>
              <div className="hidden lg:flex print:flex absolute left-1/2 top-0 bottom-0 -translate-x-1/2 flex-col items-center justify-between pointer-events-none z-20 select-none">
                <span className="text-[7px] bg-slate-200 print:bg-white px-0.5 font-mono flex items-center gap-0.5 font-bold text-slate-600">
                  <Scissors size={9} className="rotate-90" /> CUT
                </span>
                <div className="w-[1px] h-full border-r border-dashed border-slate-600 my-1" />
                <Scissors size={9} className="rotate-90 text-slate-500" />
              </div>
              <div className="invoice-half w-full hidden lg:flex print:flex items-center justify-center border border-dashed border-slate-300 min-h-[120mm] text-[10px] font-mono text-slate-400">
                BLANK HALF — A5 / A5 SHEET (2 OF 2)
              </div>
            </div>
          </div>
        ) : (
          /* All 3 Copies (1 Copy Per Page) */
          <div className={`space-y-6 print:space-y-0 ${singleScreenMaxW} mx-auto print:max-w-none print:w-full`}>
            <div className="a3-single-sheet">
              <SingleInvoiceCard copyLabel={copyLabelMap.ORIGINAL} {...sharedCardProps} variant="single" compact={paperSize === "A5_PORTRAIT"} />
            </div>
            <div className="a3-single-sheet page-break">
              <SingleInvoiceCard copyLabel={copyLabelMap.DUPLICATE} {...sharedCardProps} variant="single" compact={paperSize === "A5_PORTRAIT"} />
            </div>
            <div className="a3-single-sheet page-break">
              <SingleInvoiceCard copyLabel={copyLabelMap.TRIPLICATE} {...sharedCardProps} variant="single" compact={paperSize === "A5_PORTRAIT"} />
            </div>
          </div>
        )
      ) : viewMode === "DUAL_2UP" ? (
        /* True A5 / A5 Side-by-Side Slips on A4 Landscape (or 2-Up on A3 Landscape) */
        <div className="dual-a4-sheet a3-dual-sheet max-w-[1400px] mx-auto print:max-w-none print:w-full grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-4 print:gap-0 items-start relative">
          {/* Left A5 Slip */}
          <div className="invoice-half w-full">
            <SingleInvoiceCard
              copyLabel={copyLabelMap[leftCopy]}
              {...sharedCardProps}
              variant="dual"
              compact
            />
          </div>

          {/* Central Perforation / Cutting Rule */}
          <div className="hidden lg:flex print:flex absolute left-1/2 top-0 bottom-0 -translate-x-1/2 flex-col items-center justify-between pointer-events-none z-20 text-slate-400 select-none">
            <span className="text-[7px] bg-slate-200 print:bg-white px-1 font-mono flex items-center gap-0.5 font-bold text-slate-600">
              <Scissors size={9} className="rotate-90" /> CUT
            </span>
            <div className="w-[1px] h-full border-r border-dashed border-slate-600 my-1"></div>
            <Scissors size={9} className="rotate-90 text-slate-500" />
          </div>

          {/* Right A5 Slip */}
          <div className="invoice-half w-full">
            <SingleInvoiceCard
              copyLabel={copyLabelMap[rightCopy]}
              {...sharedCardProps}
              variant="dual"
              compact
            />
          </div>
        </div>
      ) : (
        /* Single Invoice (A5 Portrait, A5 Landscape, A4 Full Page, or A3 Landscape) */
        <div className={`a3-single-sheet ${singleScreenMaxW} mx-auto print:max-w-none print:w-full`}>
          <SingleInvoiceCard
            copyLabel={copyLabelMap[viewMode]}
            {...sharedCardProps}
            variant="single"
            compact={paperSize === "A5_PORTRAIT"}
          />
        </div>
      )}

      {editingInvoice && order?.invoice && (
        <EditInvoiceModal
          invoiceId={order.id}
          onClose={() => setEditingInvoice(false)}
          onSaved={() => {
            setEditingInvoice(false);
            loadData();
          }}
        />
      )}
    </div>
  );
}
