"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams, useRouter } from "next/navigation";
import { Printer, ArrowLeft, Layers } from "lucide-react";
import QRCode from "qrcode";
import { apiClient } from "@/lib/api-client";
import {
  A4TaxInvoiceSheet,
  type InvoiceCompanySettings,
  type InvoiceOrderDetail,
} from "@/components/invoices/a4-tax-invoice-sheet";
import { determineTaxSplit, taxClassSummaryWithSplit, numberToWords } from "@/lib/gst";

function BatchPrintContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const idsParam = searchParams.get("ids") || "";
  const orderIds = idsParam
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const [orders, setOrders] = useState<InvoiceOrderDetail[]>([]);
  const [company, setCompany] = useState<InvoiceCompanySettings | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);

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
        const comp = (compRes?.data?.data?.settings ?? null) as InvoiceCompanySettings | null;
        setCompany(comp);
        const loaded = ordResults
          .map((r) => r?.data?.data?.order)
          .filter(Boolean) as InvoiceOrderDetail[];
        setOrders(loaded);

        const nextQr: Record<string, string> = {};
        for (const ord of loaded) {
          const amt = Number(ord.invoice?.grandTotal ?? ord.invoice?.amount ?? 0);
          const vpa = comp?.upiId || "SBIBHIM.INSTANT90889373636766474@sbipay";
          const uri = `upi://pay?pa=${encodeURIComponent(vpa)}&pn=${encodeURIComponent(
            comp?.name || "Metapharsic Lifesciences"
          )}&am=${amt.toFixed(2)}&cu=INR&tn=${encodeURIComponent(`Inv ${ord.invoice?.invoiceNo || ord.id}`)}`;
          try {
            nextQr[ord.id] = await QRCode.toDataURL(uri, {
              errorCorrectionLevel: "H",
              width: 512,
              margin: 1,
              color: { dark: "#000000", light: "#ffffff" },
            });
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
            Preparing {orderIds.length} A4 GST Tax Invoices…
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-200 py-6 px-3 print:bg-white print:p-0 print:m-0 print:w-full">
      <style jsx global>{`
        .invoice-card table tbody tr,
        .invoice-card table tbody td {
          background-color: transparent !important;
        }
        @media print {
          @page {
            size: A4 landscape;
            margin: 5mm 6mm;
          }
          html, body {
            width: 100% !important;
            max-width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
            background: #ffffff !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          .batch-page-group {
            page-break-after: always !important;
            break-after: page !important;
          }
          .batch-page-group:last-child {
            page-break-after: auto !important;
            break-after: auto !important;
          }
          .invoice-card {
            border: 1.5pt solid #0f172a !important;
            box-shadow: none !important;
            border-radius: 0 !important;
            width: 100% !important;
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
          .invoice-card .invoice-table th {
            font-size: 7pt !important;
            padding: 3pt 3pt !important;
            line-height: 1.2 !important;
          }
          .invoice-card .invoice-table td {
            font-size: 7.4pt !important;
            padding: 3pt 3pt !important;
            line-height: 1.25 !important;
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
        }
      `}</style>

      {/* Toolbar */}
      <div className="max-w-[1160px] mx-auto mb-6 bg-slate-950 text-white rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 shadow-lg print:hidden">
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
              1 full Tax Invoice per A4 Landscape sheet (297 × 210 mm)
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => window.print()}
          disabled={orders.length === 0}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-white text-xs font-bold disabled:opacity-50 cursor-pointer"
        >
          <Printer size={14} /> Print All A4 ({orders.length})
        </button>
      </div>

      {orders.length === 0 ? (
        <div className="max-w-xl mx-auto bg-white rounded-2xl p-8 text-center border border-slate-300">
          <p className="text-sm font-bold text-slate-700">No invoices selected for bulk printing.</p>
        </div>
      ) : (
        <div className="max-w-[1160px] mx-auto space-y-6 print:max-w-none print:space-y-0">
          {orders.map((order) => {
            const inv = order.invoice;
            const buyerGstin = inv?.partyGstNo ?? order.chemist?.gstNo ?? null;
            const buyerName = inv?.partyName ?? order.chemist?.name ?? order.doctor?.fullName ?? "Customer";
            const buyerAddress = inv?.partyAddress ?? order.chemist?.address ?? order.doctor?.clinicAddress ?? "—";
            const buyerTerritory = order.chemist?.territory?.name ?? order.doctor?.territory?.name ?? null;
            const buyerSubArea = order.chemist?.subArea ?? order.doctor?.subArea ?? null;
            const buyerBeat = order.chemist?.beatName ?? order.doctor?.beatName ?? null;
            const taxSplit = determineTaxSplit(company?.gstin ?? null, buyerGstin);
            const gstLines = (order.items || []).map((item) => ({
              quantity: item.quantity,
              price: Number(item.price),
              discountPct: 0,
              gstPct: Number(item.gstPct || 0),
            }));
            const classSummary = taxClassSummaryWithSplit(gstLines, taxSplit);
            const bookedBy = order.employee ? `${order.employee.firstName} ${order.employee.lastName}` : "—";
            const finalGrandTotal = Number(inv?.grandTotal ?? inv?.amount ?? 0);

            return (
              <div key={order.id} className="batch-page-group">
                <A4TaxInvoiceSheet
                  copyLabel="ORIGINAL FOR RECIPIENT"
                  order={order}
                  company={company}
                  qrDataUrl={qrMap[order.id] ?? null}
                  taxSplit={taxSplit}
                  classSummary={classSummary}
                  bookedBy={bookedBy}
                  finalGrandTotal={finalGrandTotal}
                  buyerGstin={buyerGstin}
                  buyerName={buyerName}
                  buyerAddress={buyerAddress}
                  buyerTerritory={buyerTerritory}
                  buyerSubArea={buyerSubArea}
                  buyerBeat={buyerBeat}
                  inWordsFn={numberToWords}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default function BatchPrintInvoicesPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-slate-100">
          <div className="w-8 h-8 border-4 border-slate-900 border-t-transparent rounded-full animate-spin" />
        </div>
      }
    >
      <BatchPrintContent />
    </Suspense>
  );
}
