"use client";

import React, { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft, Download, Layers, Pencil, Send } from "lucide-react";
import { sendInvoiceOnWhatsApp } from "@/lib/send-invoice-whatsapp";
import QRCode from "qrcode";
import { apiClient } from "@/lib/api-client";
import { EditInvoiceModal } from "@/components/edit-invoice-modal";
import {
  A4_LANDSCAPE_MAX_ROTATE_LINES,
  A4_LANDSCAPE_PRINT_CSS,
  A4TaxInvoiceSheet,
  resolveInvoiceBuyerDetails,
  shouldDefaultRotateLandscape,
  type InvoiceCompanySettings,
  type InvoiceOrderDetail,
} from "@/components/invoices/a4-tax-invoice-sheet";
import { determineTaxSplit, taxClassSummaryWithSplit, numberToWords } from "@/lib/gst";
import { getMrInvoiceEditWindow } from "@/lib/invoice-edit-window";

type ViewMode = "ORIGINAL" | "DUPLICATE" | "TRIPLICATE" | "ALL_THREE";

export default function InvoicePage() {
  const params = useParams();
  const router = useRouter();
  const orderId = params?.id as string;
  const [order, setOrder] = useState<InvoiceOrderDetail | null>(null);
  const [company, setCompany] = useState<InvoiceCompanySettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [qrDataUrl, setQrDataUrl] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<ViewMode>("ORIGINAL");
  const [role, setRole] = useState<string | null>(null);
  const [editingInvoice, setEditingInvoice] = useState(false);
  const [waStatus, setWaStatus] = useState<string | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [rotateForPortraitPrinter, setRotateForPortraitPrinter] = useState(false);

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
        const apiErr = err?.response?.data?.error;
        const message =
          typeof apiErr === "string"
            ? apiErr
            : apiErr?.message || err?.message || "Failed to load invoice";
        setError(message);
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
      // Always enforce A4 landscape (horizontal) printing — clear any legacy A5/A3 preference
      try {
        localStorage.removeItem("tmr_invoice_paper_size");
      } catch {}
      setRotateForPortraitPrinter(shouldDefaultRotateLandscape());
    }
    loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [orderId]);

  const isAdmin = role === "ADMIN" || role === "MD";
  const isMr = role === "MR";
  const mrEditWindow = isMr && order?.invoice ? getMrInvoiceEditWindow(order.invoice.createdAt) : null;
  const canEditThisInvoice = isAdmin || Boolean(mrEditWindow?.canEdit);

  useEffect(() => {
    if (!order) return;
    const inv = order.invoice;
    const finalAmount = Number(inv?.grandTotal ?? inv?.amount ?? 0);
    const payeeVpa = company?.upiId || "SBIBHIM.INSTANT90889373636766474@sbipay";
    const payeeName = company?.name || "Metapharsic Lifesciences";
    const invoiceRef = inv?.invoiceNo || order.id.slice(0, 8);

    const upiUri = `upi://pay?pa=${encodeURIComponent(
      payeeVpa
    )}&pn=${encodeURIComponent(payeeName)}&am=${finalAmount.toFixed(
      2
    )}&cu=INR&tn=${encodeURIComponent(`Inv ${invoiceRef}`)}`;

    QRCode.toDataURL(upiUri, {
      errorCorrectionLevel: "H",
      width: 512,
      margin: 1,
      color: { dark: "#000000", light: "#ffffff" },
    })
      .then(setQrDataUrl)
      .catch((err) => console.error("QR Code Error:", err));
  }, [order, company]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="bg-white border border-slate-300 p-8 text-center max-w-sm w-full space-y-3">
          <div className="w-10 h-10 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="font-mono text-xs uppercase font-bold text-slate-700">
            Loading Pharmaceutical Tax Invoice...
          </p>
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
  const {
    buyerGstin,
    buyerName,
    buyerAddress,
    buyerDlNo,
    buyerPhone,
    buyerTerritory,
    buyerSubArea,
    buyerBeat,
  } = resolveInvoiceBuyerDetails(order);
  const taxSplit = determineTaxSplit(company?.gstin, buyerGstin);
  const classSummary = taxClassSummaryWithSplit(gstLines, taxSplit);
  const bookedBy = order.employee ? `${order.employee.firstName} ${order.employee.lastName}` : "—";
  const finalGrandTotal = Number(inv?.grandTotal ?? inv?.amount ?? 0);

  const copyLabelMap: Record<"ORIGINAL" | "DUPLICATE" | "TRIPLICATE", string> = {
    ORIGINAL: "ORIGINAL FOR RECIPIENT",
    DUPLICATE: "DUPLICATE FOR TRANSPORTER",
    TRIPLICATE: "TRIPLICATE FOR SUPPLIER",
  };

  const handleDownload = (mode: ViewMode) => {
    setViewMode(mode);
    const invNo = order?.invoice?.invoiceNo || order?.id?.slice(0, 8) || "INV";
    const labelMap: Record<ViewMode, string> = {
      ORIGINAL: "ORIGINAL",
      DUPLICATE: "DUPLICATE",
      TRIPLICATE: "TRIPLICATE",
      ALL_THREE: "TRIPLICATE_SET",
    };
    const oldTitle = document.title;
    document.title = `Tax_Invoice_${invNo}_${labelMap[mode]}_A4`;
    setTimeout(() => {
      window.print();
      setTimeout(() => {
        document.title = oldTitle;
      }, 1500);
    }, 150);
  };

  const sharedSheetProps = {
    order,
    company,
    qrDataUrl,
    taxSplit,
    classSummary,
    bookedBy,
    finalGrandTotal,
    buyerGstin,
    buyerName,
    buyerAddress,
    buyerDlNo,
    buyerPhone,
    buyerTerritory,
    buyerSubArea,
    buyerBeat,
    inWordsFn: numberToWords,
  };

  const isSinglePage = order.items.length <= A4_LANDSCAPE_MAX_ROTATE_LINES;
  const sheetClassName = `a4-sheet${rotateForPortraitPrinter && isSinglePage ? " force-rotate-landscape" : ""}`;

  return (
    <div className="min-h-screen bg-slate-200 py-6 px-3 print:bg-white print:p-0 print:m-0 print:w-full">
      {/* Strict ISO A4 Landscape Print CSS — Full Non-Overlapping Rows + Portrait Auto-Rotate Fallback */}
      <style>{A4_LANDSCAPE_PRINT_CSS}</style>

      {/* Toolbar (Screen Only) */}
      <div className="max-w-[1160px] mx-auto mb-4 bg-slate-900 text-white border-2 border-slate-950 p-3 shadow-lg space-y-3 no-print">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <button
              onClick={() => router.back()}
              className="flex items-center gap-1.5 text-xs font-mono font-bold text-slate-200 bg-slate-800 border border-slate-700 px-3 py-1.5 hover:bg-slate-700 transition cursor-pointer"
            >
              <ArrowLeft size={14} /> Back
            </button>
            <span className="inline-flex items-center gap-1.5 bg-emerald-700/90 border border-emerald-500/60 px-2.5 py-1 text-[11px] font-mono font-bold uppercase tracking-wide">
              A4 Landscape Horizontal (297 × 210 mm)
            </span>
            {isSinglePage && (
              <button
                type="button"
                onClick={() => setRotateForPortraitPrinter((v) => !v)}
                className={`px-2.5 py-1 text-[11px] font-mono font-bold border transition cursor-pointer ${
                  rotateForPortraitPrinter
                    ? "bg-amber-500 text-slate-950 border-amber-300"
                    : "bg-slate-800 text-slate-200 border-slate-600 hover:bg-slate-700"
                }`}
                title="Turn ON if your printer or iPhone AirPrint forces Portrait paper so the invoice still prints horizontally on 1 page"
              >
                {rotateForPortraitPrinter ? "Rotate 90°: ON (Portrait Printer)" : "Rotate 90°: OFF (Landscape)"}
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono font-bold text-slate-400">Download Copy:</span>
            <button
              onClick={() => handleDownload("ORIGINAL")}
              className="flex items-center gap-1.5 bg-blue-700 hover:bg-blue-600 text-white px-2.5 py-1 text-xs font-mono font-bold transition cursor-pointer"
            >
              <Download size={13} /> Original
            </button>
            <button
              onClick={() => handleDownload("DUPLICATE")}
              className="flex items-center gap-1.5 bg-amber-700 hover:bg-amber-600 text-white px-2.5 py-1 text-xs font-mono font-bold transition cursor-pointer"
            >
              <Download size={13} /> Duplicate
            </button>
            <button
              onClick={() => handleDownload("TRIPLICATE")}
              className="flex items-center gap-1.5 bg-purple-700 hover:bg-purple-600 text-white px-2.5 py-1 text-xs font-mono font-bold transition cursor-pointer"
            >
              <Download size={13} /> Triplicate
            </button>
            <button
              onClick={() => handleDownload("ALL_THREE")}
              className="flex items-center gap-1.5 bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-1 text-xs font-mono font-bold transition cursor-pointer"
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
                className="flex items-center gap-1.5 bg-green-600 hover:bg-green-500 text-white px-3 py-1 text-xs font-mono font-bold transition disabled:opacity-50 cursor-pointer"
              >
                <Send size={13} /> Send WhatsApp
              </button>
            )}
            {waStatus && <span className="text-[11px] font-mono text-emerald-300">{waStatus}</span>}
            {canEditThisInvoice && order?.invoice && (
              <button
                onClick={() => setEditingInvoice(true)}
                className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-500 text-white px-3 py-1 text-xs font-mono font-bold transition rounded shadow-xs cursor-pointer"
              >
                <Pencil size={13} />{" "}
                {mrEditWindow ? `Edit Invoice (${mrEditWindow.hoursRemaining}h left)` : "Edit Invoice"}
              </button>
            )}
            {isMr && mrEditWindow && !mrEditWindow.canEdit && (
              <span className="inline-flex items-center px-2.5 py-1 text-[11px] font-mono font-bold bg-slate-800 border border-slate-600 text-slate-300 rounded">
                Edit Locked (&gt;2d)
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-800">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-mono font-bold text-slate-400">Copy:</span>
            {(["ORIGINAL", "DUPLICATE", "TRIPLICATE", "ALL_THREE"] as ViewMode[]).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setViewMode(mode)}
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
                  : "All 3 Copies (Bundle)"}
              </button>
            ))}
          </div>

          <button
            onClick={() => handleDownload(viewMode)}
            className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-1.5 text-xs font-mono font-black uppercase tracking-wider transition shadow-md cursor-pointer"
          >
            <Printer size={15} /> Print A4 / Save PDF
          </button>
        </div>
      </div>

      {/* A4 Landscape Sheet Rendering */}
      {viewMode === "ALL_THREE" ? (
        <div className="space-y-6 print:space-y-0 max-w-[1160px] mx-auto print:max-w-none print:w-full">
          <div className={sheetClassName} data-single-page={isSinglePage ? "true" : "false"}>
            <A4TaxInvoiceSheet copyLabel={copyLabelMap.ORIGINAL} {...sharedSheetProps} />
          </div>
          <div className={`${sheetClassName} page-break`} data-single-page={isSinglePage ? "true" : "false"}>
            <A4TaxInvoiceSheet copyLabel={copyLabelMap.DUPLICATE} {...sharedSheetProps} />
          </div>
          <div className={`${sheetClassName} page-break`} data-single-page={isSinglePage ? "true" : "false"}>
            <A4TaxInvoiceSheet copyLabel={copyLabelMap.TRIPLICATE} {...sharedSheetProps} />
          </div>
        </div>
      ) : (
        <div className={`${sheetClassName} max-w-[1160px] mx-auto print:max-w-none print:w-full`} data-single-page={isSinglePage ? "true" : "false"}>
          <A4TaxInvoiceSheet copyLabel={copyLabelMap[viewMode]} {...sharedSheetProps} />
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
