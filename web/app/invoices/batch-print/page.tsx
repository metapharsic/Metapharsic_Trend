"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft, Layers, Scissors } from "lucide-react";
import QRCode from "qrcode";
import { apiClient } from "@/lib/api-client";
import { DocumentWatermark } from "@/components/ui/document-watermark";
import { computeLineTotalsWithSplit, determineTaxSplit, taxClassSummaryWithSplit } from "@/lib/gst";

function formatMoney(v: number | string): string {
  return new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(
    Number(v) || 0
  );
}

type BatchPaperSize = "A5_DUAL" | "A5_PORTRAIT" | "A4";

function BatchPrintContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const idsParam = searchParams.get("ids") || "";
  const orderIds = idsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const [orders, setOrders] = useState<any[]>([]);
  const [company, setCompany] = useState<any | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [paperSize, setPaperSize] = useState<BatchPaperSize>("A5_DUAL");

  useEffect(() => {
    if (orderIds.length === 0) {
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    Promise.all([
      apiClient.get("/api/company-settings").catch(() => null),
      ...orderIds.map((id) => apiClient.get(`/api/orders/${id}`).catch(() => null)),
    ])
      .then(async ([compRes, ...ordResults]) => {
        if (cancelled) return;
        const comp = compRes?.data?.data?.settings ?? null;
        setCompany(comp);
        const loaded = ordResults
          .map((r) => r?.data?.data?.order)
          .filter(Boolean);
        setOrders(loaded);

        const nextQr: Record<string, string> = {};
        for (const ord of loaded) {
          const amt = Number(ord.invoice?.grandTotal ?? ord.invoice?.amount ?? 0);
          const vpa = comp?.upiId || "SBIBHIM.INSTANT90889373636766474@sbipay";
          const uri = `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(
            comp?.name || "Metapharsic Lifesciences"
          )}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Inv ${ord.invoice?.invoiceNo || ord.id}`)}`;
          try {
            nextQr[ord.id] = await QRCode.toDataURL(uri, { width: 256, margin: 1 });
          } catch {}
        }
        if (!cancelled) setQrMap(nextQr);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idsParam]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-100">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="font-mono text-xs font-bold uppercase text-slate-600">
            Preparing {orderIds.length} GST Tax Invoices…
          </p>
        </div>
      </div>
    );
  }

  const pageSizeCss =
    paperSize === "A5_DUAL" ? "A4 landscape" : paperSize === "A5_PORTRAIT" ? "A5 portrait" : "A4 portrait";
  const pageMarginCss = paperSize === "A4" ? "8mm" : "4mm";
  const isCompact = paperSize === "A5_DUAL" || paperSize === "A5_PORTRAIT";

  const orderPairs: Array<any[]> = [];
  for (let i = 0; i < orders.length; i += 2) {
    orderPairs.push(orders.slice(i, i + 2));
  }

  const renderSheet = (order: any) => {
    const inv = order.invoice;
    const buyerGstin = inv?.partyGstNo ?? order.chemist?.gstNo ?? null;
    const buyerName = inv?.partyName ?? order.chemist?.name ?? order.doctor?.fullName ?? "Customer";
    const buyerAddress = inv?.partyAddress ?? order.chemist?.address ?? order.doctor?.clinicAddress ?? "—";
    const taxSplit = determineTaxSplit(company?.gstin ?? null, buyerGstin);
    const gstLines = (order.items || []).map((item: any) => ({
      quantity: item.quantity,
      price: Number(item.price),
      discountPct: 0,
      gstPct: Number(item.gstPct || 0),
    }));
    const classSummary = taxClassSummaryWithSplit(gstLines, taxSplit);
    const finalGrandTotal = Number(inv?.grandTotal ?? inv?.amount ?? 0);

    return (
      <div
        key={order.id}
        className={`relative overflow-hidden bg-white border-2 border-slate-900 ${
          isCompact ? "p-2.5 text-[9px]" : "p-5 text-xs"
        } text-slate-900 shadow-md print:shadow-none min-w-0`}
        style={{ boxSizing: "border-box" }}
      >
        <DocumentWatermark
          companyName={company?.name}
          logoUrl={company?.logoUrl}
          subtitle="OFFICIAL GST TAX INVOICE • BULK PRINT COPY"
          showCenterSeal
          variant="invoice"
        />
        <div className="relative z-10">
          <div className={`border-b-2 border-slate-900 ${isCompact ? "pb-1.5" : "pb-3"} flex justify-between items-start gap-2`}>
            <div className="min-w-0">
              <h1 className={`${isCompact ? "text-xs" : "text-base"} font-black uppercase leading-tight`}>
                {company?.name || "METAPHARSIC LIFESCIENCES"}
              </h1>
              <p className={`${isCompact ? "text-[7px]" : "text-[10px]"} text-slate-700 mt-0.5 line-clamp-2`}>
                {company?.address || "Registered Pharma Office"}
              </p>
              <p className={`${isCompact ? "text-[7px]" : "text-[10px]"} font-mono mt-0.5`}>
                <b>GSTIN:</b> {company?.gstin || "—"} | <b>PAN:</b> {company?.panNo || "—"}
              </p>
            </div>
            <div className="text-right shrink-0">
              <span className={`inline-block bg-slate-950 text-white ${isCompact ? "px-1.5 py-0.5 text-[7px]" : "px-2.5 py-0.5 text-[10px]"} font-mono font-bold uppercase`}>
                ORIGINAL FOR RECIPIENT
              </span>
              <p className={`${isCompact ? "text-xs" : "text-base"} font-serif font-black mt-0.5`}>TAX INVOICE</p>
              <p className={`font-mono font-bold ${isCompact ? "text-[9px]" : "text-sm"}`}>
                {inv?.invoiceNo || order.id.slice(0, 8).toUpperCase()}
              </p>
            </div>
          </div>

          <div className={`grid grid-cols-2 gap-2 ${isCompact ? "py-1.5 text-[7.5px]" : "py-3 text-[11px]"} border-b border-slate-300`}>
            <div className="min-w-0">
              <p className="text-[7px] font-bold uppercase text-slate-500">Billed To (Consignee)</p>
              <p className="font-bold text-slate-950 break-words">M/S {buyerName}</p>
              <p className="text-slate-700 line-clamp-2">{buyerAddress}</p>
              <p className={`font-mono ${isCompact ? "text-[6.8px]" : "text-[10px]"} mt-0.5 break-all`}>
                GSTIN: {buyerGstin || "UNREGISTERED"} | DL: {inv?.partyDlNo || "—"}
              </p>
            </div>
            <div className={`text-right space-y-0.5 font-mono ${isCompact ? "text-[7px]" : "text-[10px]"}`}>
              <p>Date: <b>{new Date(inv?.createdAt ?? order.createdAt).toLocaleDateString("en-IN")}</b></p>
              <p>Order Ref: <b>{order.id.slice(0, 8).toUpperCase()}</b></p>
              <p className="truncate">Dist: <b>{order.distributor?.name || "—"}</b></p>
              <p>Due: <b>{inv?.dueDate ? new Date(inv.dueDate).toLocaleDateString("en-IN") : "Net 21 Days"}</b></p>
            </div>
          </div>

          <table className={`w-full table-fixed border-collapse ${isCompact ? "my-1.5 text-[7px]" : "my-3 text-[10px]"}`}>
            <colgroup>
              <col style={{ width: "5%" }} />
              <col style={{ width: "31%" }} />
              <col style={{ width: "13%" }} />
              <col style={{ width: "8%" }} />
              <col style={{ width: "7%" }} />
              <col style={{ width: "12%" }} />
              <col style={{ width: "9%" }} />
              <col style={{ width: "15%" }} />
            </colgroup>
            <thead>
              <tr className="bg-slate-900 text-white font-mono">
                <th className="py-1 px-1 text-center">#</th>
                <th className="py-1 px-1 text-left">Product</th>
                <th className="py-1 px-1 text-center">Batch</th>
                <th className="py-1 px-1 text-right">Qty</th>
                <th className="py-1 px-1 text-right">Free</th>
                <th className="py-1 px-1 text-right">Rate</th>
                <th className="py-1 px-1 text-right">GST%</th>
                <th className="py-1 px-1 text-right">Amount (₹)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-300 font-mono">
              {(order.items || []).map((item: any, idx: number) => {
                const lt = computeLineTotalsWithSplit(
                  {
                    quantity: item.quantity,
                    price: Number(item.price),
                    discountPct: 0,
                    gstPct: Number(item.gstPct || 0),
                  },
                  taxSplit
                );
                return (
                  <tr key={item.id}>
                    <td className="py-0.5 px-1 text-center">{idx + 1}</td>
                    <td className="py-0.5 px-1 font-sans font-bold break-words">{item.product?.name}</td>
                    <td className="py-0.5 px-1 text-center break-all">{item.batchNo || "—"}</td>
                    <td className="py-0.5 px-1 text-right font-bold">{item.quantity}</td>
                    <td className="py-0.5 px-1 text-right">{item.freeQty || "—"}</td>
                    <td className="py-0.5 px-1 text-right">{formatMoney(item.price)}</td>
                    <td className="py-0.5 px-1 text-right">{Number(item.gstPct || 0).toFixed(0)}%</td>
                    <td className="py-0.5 px-1 text-right font-bold">{formatMoney(lt.amount)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className={`border-t-2 border-slate-900 ${isCompact ? "pt-1.5" : "pt-3"} flex items-center justify-between gap-2`}>
            <div className={`${isCompact ? "text-[6.8px]" : "text-[10px]"} space-y-0.5 min-w-0`}>
              <p className="font-mono font-bold break-words">
                Tax:{" "}
                {classSummary
                  .map((c) => `${c.gstPct}% ₹${formatMoney(c.taxableValue)}`)
                  .join(" | ")}
              </p>
              <p className="italic text-slate-700">
                Certified under Sec 19 Drugs &amp; Cosmetics Act, 1940.
              </p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {qrMap[order.id] && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={qrMap[order.id]} alt="UPI QR" className={`${isCompact ? "w-11 h-11" : "w-16 h-16"} border border-slate-400`} />
              )}
              <div className="text-right">
                <p className={`${isCompact ? "text-[6.5px]" : "text-[10px]"} uppercase font-bold text-slate-500`}>Net Grand Total</p>
                <p className={`${isCompact ? "text-xs" : "text-lg"} font-mono font-black`}>₹{formatMoney(finalGrandTotal)}</p>
                <p className={`${isCompact ? "text-[6.5px]" : "text-[9px]"} font-bold uppercase mt-0.5`}>
                  {inv?.paid ? "STATUS: PAID" : "STATUS: UNPAID"}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-200 py-6 px-4 print:bg-white print:p-0">
      <style jsx global>{`
        @media print {
          @page {
            size: ${pageSizeCss};
            margin: ${pageMarginCss};
          }
          body {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .batch-page-group {
            page-break-after: always;
            break-after: page;
            break-inside: avoid;
          }
          .batch-page-group:last-child {
            page-break-after: auto;
            break-after: auto;
          }
          .batch-dual-grid {
            display: grid !important;
            grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) !important;
            column-gap: 6mm !important;
            width: 100% !important;
            align-items: start !important;
          }
        }
      `}</style>

      {/* Toolbar */}
      <div className="max-w-6xl mx-auto mb-6 bg-slate-950 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg print:hidden">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => router.back()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold cursor-pointer"
          >
            <ArrowLeft size={14} /> Back
          </button>
          <div>
            <p className="text-sm font-bold flex items-center gap-1.5">
              <Layers size={15} className="text-emerald-400" />
              Bulk GST Invoice Print Queue ({orders.length})
            </p>
            <p className="text-[11px] text-slate-400">
              {paperSize === "A5_DUAL"
                ? `2 invoices per A4 Landscape sheet (${orderPairs.length} sheet${orderPairs.length === 1 ? "" : "s"})`
                : paperSize === "A5_PORTRAIT"
                ? "1 invoice per A5 Portrait page (148 × 210 mm)"
                : "1 invoice per A4 Portrait page (210 × 297 mm)"}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl bg-white/10 border border-white/15 p-1 gap-1 text-xs font-bold">
            {(
              [
                { id: "A5_DUAL", label: "A5 / A5 (2-Up)" },
                { id: "A5_PORTRAIT", label: "A5 Single" },
                { id: "A4", label: "A4 Full Page" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaperSize(opt.id)}
                className={`px-2.5 py-1 rounded-lg transition cursor-pointer ${
                  paperSize === opt.id ? "bg-emerald-500 text-white" : "text-slate-300 hover:text-white"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={() => window.print()}
            disabled={orders.length === 0}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
          >
            <Printer size={14} /> Print All ({orders.length})
          </button>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="max-w-xl mx-auto bg-white rounded-2xl p-8 text-center border border-slate-300">
          <p className="text-sm font-bold text-slate-700">No invoices selected for bulk printing.</p>
        </div>
      ) : paperSize === "A5_DUAL" ? (
        <div className="max-w-[1400px] mx-auto space-y-6 print:max-w-none print:space-y-0">
          {orderPairs.map((pair, pairIdx) => (
            <div
              key={pairIdx}
              className="batch-page-group batch-dual-grid grid grid-cols-1 lg:grid-cols-2 print:grid-cols-2 gap-4 print:gap-0 items-start relative"
            >
              {renderSheet(pair[0])}
              <div className="hidden lg:flex print:flex absolute left-1/2 top-0 bottom-0 -translate-x-1/2 flex-col items-center justify-between pointer-events-none z-20 select-none">
                <span className="text-[7px] bg-slate-200 print:bg-white px-0.5 font-mono flex items-center gap-0.5 font-bold text-slate-600">
                  <Scissors size={9} className="rotate-90" /> CUT
                </span>
                <div className="w-[1px] h-full border-r border-dashed border-slate-600 my-1" />
                <Scissors size={9} className="rotate-90 text-slate-500" />
              </div>
              {pair[1] ? (
                renderSheet(pair[1])
              ) : (
                <div className="hidden lg:flex print:flex items-center justify-center border border-dashed border-slate-300 min-h-[120mm] text-[10px] font-mono text-slate-400">
                  BLANK HALF — A5 / A5 SHEET ({pairIdx + 1})
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <div className={`${paperSize === "A5_PORTRAIT" ? "max-w-[580px]" : "max-w-4xl"} mx-auto space-y-6 print:max-w-none print:space-y-0`}>
          {orders.map((order) => (
            <div key={order.id} className="batch-page-group">
              {renderSheet(order)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function BatchPrintInvoicesPage() {
  return (
    <Suspense fallback={<div className="p-10 text-center text-sm">Loading print queue…</div>}>
      <BatchPrintContent />
    </Suspense>
  );
}
