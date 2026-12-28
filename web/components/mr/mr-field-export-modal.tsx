"use client";

import React, { useState } from "react";
import { Download, FileSpreadsheet, ShieldCheck, X } from "lucide-react";
import { apiClient } from "@/lib/api-client";

export interface MrFieldExportModalProps {
  open: boolean;
  onClose: () => void;
  employeeId?: string | null;
  employeeIds?: string[];
  subjectLabel: string;
}

export function MrFieldExportModal({
  open,
  onClose,
  employeeId,
  employeeIds,
  subjectLabel,
}: MrFieldExportModalProps) {
  const [productScope, setProductScope] = useState<"ALL" | "COMPANY" | "PCD">("ALL");
  const [reportType, setReportType] = useState<"SALES" | "COMPLETE">("SALES");
  const [timeframe, setTimeframe] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleDownload = async () => {
    setError(null);
    setDownloading(true);
    try {
      const params: Record<string, string> = {
        productScope,
        reportType,
        timeframe,
        format: "xlsx",
      };
      if (employeeIds && employeeIds.length > 0) {
        params.employeeIds = employeeIds.join(",");
      } else if (employeeId) {
        params.employeeId = employeeId;
      }
      if (timeframe === "custom" && startDate) {
        params.startDate = startDate;
        if (endDate) params.endDate = endDate;
      }

      const res = await apiClient.get("/api/mr/reports/field-export", {
        params,
        responseType: "blob",
      });
      const disposition = String(res.headers?.["content-disposition"] || "");
      const m = disposition.match(/filename="?([^"]+)"?/i);
      const filename = m?.[1] || `MR_${reportType}_${productScope}_${timeframe}.xlsx`;

      const blob =
        res.data instanceof Blob
          ? res.data
          : new Blob([res.data], {
              type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      onClose();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Export failed. Please try again.");
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div
        className="w-full max-w-lg bg-white rounded-2xl border border-slate-200 shadow-2xl overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-emerald-100 text-emerald-700">
              <FileSpreadsheet className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">Download MR Report (.xlsx)</h3>
              <p className="text-[11px] text-slate-600">{subjectLabel}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 hover:text-slate-800"
            aria-label="Close export modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex items-center gap-2 rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-[11px] font-semibold text-emerald-800">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>MR-Safe Export: Zero profit, margin, cost, or purchase data included.</span>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Report Type</label>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { id: "SALES", title: "Sales & Collections", desc: "Orders, invoices, SKUs, collections & chemist dues" },
                  { id: "COMPLETE", title: "Complete Field Report", desc: "Sales + DCR calls, attendance, tour plan & samples" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setReportType(opt.id)}
                  className={`p-3 rounded-xl border text-left transition ${
                    reportType === opt.id
                      ? "bg-emerald-50 border-emerald-500 ring-1 ring-emerald-500/30"
                      : "bg-slate-50 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                  <div className="text-[10px] text-slate-600 mt-0.5">{opt.desc}</div>
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Medicine Scope</label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "COMPANY", label: "Our Medicines" },
                  { id: "PCD", label: "PCD Exclusive" },
                  { id: "ALL", label: "Both (Ours + PCD)" },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setProductScope(opt.id)}
                  className={`px-2.5 py-2 rounded-xl border text-xs font-bold transition ${
                    productScope === opt.id
                      ? "bg-primary-600 text-white border-primary-600 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-xs font-bold text-slate-700">Period</label>
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: "all", label: "All Time" },
                { id: "this_month", label: "This Month" },
                { id: "last_month", label: "Last Month" },
                { id: "7d", label: "Last 7 Days" },
                { id: "today", label: "Today" },
                { id: "qtd", label: "QTD" },
                { id: "ytd", label: "YTD" },
                { id: "custom", label: "Custom" },
              ].map((tf) => (
                <button
                  key={tf.id}
                  type="button"
                  onClick={() => setTimeframe(tf.id)}
                  className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold transition ${
                    timeframe === tf.id
                      ? "bg-slate-900 text-white border-slate-900"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>
            {timeframe === "custom" && (
              <div className="flex items-center gap-2 pt-2">
                <input
                  type="date"
                  value={startDate}
                  onChange={(e) => setStartDate(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                />
                <span className="text-xs text-slate-500">to</span>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="flex-1 bg-slate-50 border border-slate-300 rounded-lg px-2.5 py-1.5 text-xs font-mono text-slate-900"
                />
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}
        </div>

        <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={downloading}
            onClick={handleDownload}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm disabled:opacity-50"
          >
            <Download className="w-3.5 h-3.5" />
            {downloading ? "Preparing Excel…" : "Download Excel (.xlsx)"}
          </button>
        </div>
      </div>
    </div>
  );
}
