"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Lock,
  Package,
  Printer,
  RefreshCw,
  ShieldCheck,
  Store,
  TrendingUp,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import type {
  AdminChemistMovementOverview,
  ChemistProductMovementRow,
  MovementStatus,
} from "@/lib/admin-chemist-movement";

interface FilterOptions {
  territories: Array<{ id: string; name: string; region: string }>;
  chemists: Array<{ id: string; name: string; territoryName: string }>;
  products: Array<{ id: string; name: string; sku: string }>;
}

const STATUS_META: Record<MovementStatus, { label: string; badgeClass: string }> = {
  STOCK_OUT_REORDER: {
    label: "Stock-Out (Reorder)",
    badgeClass: "bg-red-50 text-red-700 ring-1 ring-red-200",
  },
  LOW_STOCK: {
    label: "Low Stock",
    badgeClass: "bg-amber-50 text-amber-800 ring-1 ring-amber-200",
  },
  FAST_MOVING: {
    label: "Fast Moving",
    badgeClass: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200",
  },
  STEADY: {
    label: "Steady",
    badgeClass: "bg-sky-50 text-sky-700 ring-1 ring-sky-200",
  },
  SLOW_MOVING: {
    label: "Slow Moving",
    badgeClass: "bg-slate-100 text-slate-700 ring-1 ring-slate-300",
  },
  UNAUDITED: {
    label: "Unaudited (Pending MR Visit)",
    badgeClass: "bg-slate-100 text-slate-500",
  },
  COUNT_DISCREPANCY: {
    label: "Count Discrepancy",
    badgeClass: "bg-purple-50 text-purple-700 ring-1 ring-purple-200",
  },
};

function fmtDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function currencyCompact(v: number): string {
  const n = Number(v) || 0;
  if (n >= 10000000) return `₹${(n / 10000000).toFixed(2).replace(/\.00$/, "")}Cr`;
  if (n >= 100000) return `₹${(n / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (n >= 1000) return `₹${(n / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(n);
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

function printHtml(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  document.body.appendChild(iframe);
  const cleanup = () => {
    setTimeout(() => {
      if (iframe.parentNode) iframe.parentNode.removeChild(iframe);
    }, 1500);
  };
  const doc = iframe.contentWindow?.document;
  if (doc && iframe.contentWindow) {
    doc.open();
    doc.write(html);
    doc.close();
    iframe.contentWindow.focus();
    setTimeout(() => {
      try {
        iframe.contentWindow?.print();
      } finally {
        cleanup();
      }
    }, 250);
  } else {
    cleanup();
  }
}

export function ChemistMovementTracker() {
  const [overview, setOverview] = useState<AdminChemistMovementOverview | null>(null);
  const [filteredItems, setFilteredItems] = useState<ChemistProductMovementRow[]>([]);
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [tab, setTab] = useState<"PAIRS" | "CHEMISTS" | "PRODUCTS">("PAIRS");
  const [search, setSearch] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [chemistId, setChemistId] = useState("");
  const [productId, setProductId] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  const [selectedPair, setSelectedPair] = useState<ChemistProductMovementRow | null>(null);
  const [timelineSearch, setTimelineSearch] = useState("");

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const buildQueryString = useCallback(
    (format?: string) => {
      const qs = new URLSearchParams();
      if (territoryId) qs.set("territoryId", territoryId);
      if (chemistId) qs.set("chemistId", chemistId);
      if (productId) qs.set("productId", productId);
      if (statusFilter && statusFilter !== "ALL") qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());
      if (format) qs.set("format", format);
      return qs.toString();
    },
    [territoryId, chemistId, productId, statusFilter, search]
  );

  const fetchData = useCallback(() => {
    setLoading(true);
    setErrorMsg(null);
    const qs = buildQueryString();
    apiClient
      .get(`/api/admin/chemist-movement${qs ? `?${qs}` : ""}`)
      .then((res) => {
        const d = res.data?.data;
        setOverview(d?.overview ?? null);
        setFilteredItems(d?.filteredItems ?? []);
        setFilterOptions(d?.filterOptions ?? null);
        setForbidden(false);
      })
      .catch((err) => {
        if (err?.response?.status === 403) {
          setForbidden(true);
        } else {
          setErrorMsg(
            err?.response?.data?.error?.message || "Failed to load chemist movement analytics."
          );
        }
      })
      .finally(() => setLoading(false));
  }, [buildQueryString]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  const handleExport = async (format: "XLSX" | "CSV" | "HTML" | "PRINT") => {
    setExportMenuOpen(false);
    setExporting(true);
    setErrorMsg(null);
    try {
      const qs = buildQueryString(format);
      if (format === "PRINT") {
        const res = await apiClient.get(`/api/admin/chemist-movement?${qs}`);
        const html = res.data?.data?.html;
        if (html) printHtml(html);
        return;
      }
      const res = await apiClient.get(`/api/admin/chemist-movement?${qs}`, {
        responseType: "blob",
      });
      const ext = format.toLowerCase();
      const dateSlug = new Date().toISOString().slice(0, 10);
      const blob = res.data instanceof Blob ? res.data : new Blob([res.data]);
      triggerBlobDownload(blob, `Admin_Chemist_Movement_${dateSlug}.${ext}`);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || "Failed to export report.");
    } finally {
      setExporting(false);
    }
  };

  const filteredChemistsSummary = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    return overview.byChemist.filter((c) => {
      if (chemistId && c.chemistId !== chemistId) return false;
      if (q) {
        return (
          c.chemistName.toLowerCase().includes(q) ||
          c.territoryName.toLowerCase().includes(q) ||
          (c.lastAuditedByMr || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [overview, chemistId, search]);

  const filteredProductsSummary = useMemo(() => {
    if (!overview) return [];
    const q = search.trim().toLowerCase();
    return overview.byProduct.filter((p) => {
      if (productId && p.productId !== productId) return false;
      if (q) {
        return p.productName.toLowerCase().includes(q) || p.sku.toLowerCase().includes(q);
      }
      return true;
    });
  }, [overview, productId, search]);

  const drawerTimeline = useMemo(() => {
    if (!selectedPair) return [];
    const q = timelineSearch.trim().toLowerCase();
    if (!q) return selectedPair.timeline;
    return selectedPair.timeline.filter(
      (ev) =>
        ev.refLabel.toLowerCase().includes(q) ||
        ev.actorName.toLowerCase().includes(q) ||
        (ev.notes || "").toLowerCase().includes(q)
    );
  }, [selectedPair, timelineSearch]);

  if (forbidden) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-3xl border border-red-200 bg-white p-8 text-center shadow-lg">
          <div className="w-12 h-12 rounded-2xl bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
            <Lock size={22} />
          </div>
          <h1 className="text-lg font-display font-bold text-slate-900">Admin-Only Access Restricted</h1>
          <p className="text-xs text-slate-500 mt-2">
            Chemist leftover shelf counts and medicine movement velocity analytics are restricted strictly to System Administrators (`ADMIN`).
          </p>
        </div>
      </div>
    );
  }

  const kpis = overview?.kpis;

  return (
    <div className="min-h-screen bg-slate-50/60 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Hero Header */}
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 p-6 sm:p-8 text-white shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-400/30 px-3 py-1 text-[11px] font-bold text-amber-300 mb-3">
                <ShieldCheck size={12} /> ADMIN EXCLUSIVE · INVOICED CHEMIST STOCK LEDGER
              </div>
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
                Chemist Leftover &amp; Item Movement Progress
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                Track physical MR shelf counts against invoiced supplies, measure sell-through velocity, and spot immediate reorder opportunities
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={fetchData}
                disabled={loading}
                className="bg-white/10 hover:bg-white/20 text-white border border-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                Refresh
              </button>

              <div className="relative" ref={exportMenuRef}>
                <div className="inline-flex rounded-xl overflow-hidden shadow-lg shadow-emerald-500/20">
                  <button
                    type="button"
                    disabled={exporting}
                    onClick={() => handleExport("XLSX")}
                    className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3.5 py-2 text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Download size={13} />
                    {exporting ? "Exporting…" : "Download Excel (.xlsx)"}
                  </button>
                  <button
                    type="button"
                    aria-label="More export options"
                    onClick={() => setExportMenuOpen((o) => !o)}
                    className="bg-emerald-600 hover:bg-emerald-400 text-slate-950 px-2 py-2 border-l border-emerald-400/50 cursor-pointer flex items-center"
                  >
                    <ChevronDown size={13} />
                  </button>
                </div>

                {exportMenuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-56 rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 py-1.5 z-50"
                  >
                    <button
                      type="button"
                      onClick={() => handleExport("XLSX")}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileSpreadsheet size={14} className="text-emerald-600" /> Excel Workbook (.xlsx)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport("CSV")}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-sky-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileText size={14} className="text-sky-600" /> CSV Spreadsheet (.csv)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport("HTML")}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-indigo-50 flex items-center gap-2.5 cursor-pointer"
                    >
                      <FileCode2 size={14} className="text-indigo-600" /> HTML Audit Report
                    </button>
                    <button
                      type="button"
                      onClick={() => handleExport("PRINT")}
                      className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                    >
                      <Printer size={14} className="text-slate-700" /> Print / Save PDF
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* 5 Interactive KPI Cards */}
          {kpis && (
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 mt-6 pt-5 border-t border-white/10">
              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-400">Invoiced Pairs Audited</p>
                <p className="text-lg font-display font-bold text-sky-400 mt-0.5 tabular-nums">
                  {kpis.auditedPairs}/{kpis.totalInvoicedPairs}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {kpis.auditCoveragePct}% coverage · {kpis.totalChemistsInvoiced} chemists
                </p>
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-400">Supplied Units (Invoiced)</p>
                <p className="text-lg font-display font-bold text-white mt-0.5 tabular-nums">
                  {kpis.totalSuppliedUnits.toLocaleString("en-IN")}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Net PTR Value: {currencyCompact(kpis.totalInvoicedValue)}
                </p>
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-400">Moved / Sold Progress</p>
                <p className="text-lg font-display font-bold text-emerald-400 mt-0.5 tabular-nums">
                  {kpis.totalMovedUnits.toLocaleString("en-IN")} ({kpis.overallSellThroughPct}%)
                </p>
                <div className="w-full h-1.5 rounded-full bg-white/10 mt-1.5 overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 rounded-full"
                    style={{ width: `${Math.min(100, kpis.overallSellThroughPct)}%` }}
                  />
                </div>
              </div>

              <div className="rounded-2xl bg-white/5 border border-white/10 p-3.5">
                <p className="text-[11px] text-slate-400">Latest Leftover On Shelf</p>
                <p className="text-lg font-display font-bold text-teal-300 mt-0.5 tabular-nums">
                  {kpis.totalLatestLeftoverUnits.toLocaleString("en-IN")}
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  Across {kpis.auditedPairs} audited chemist SKUs
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setStatusFilter((s) =>
                    s === "STOCK_OUT_REORDER" ? "ALL" : "STOCK_OUT_REORDER"
                  )
                }
                className={`rounded-2xl p-3.5 text-left transition cursor-pointer border ${
                  statusFilter === "STOCK_OUT_REORDER"
                    ? "bg-red-500/20 border-red-400/50"
                    : "bg-white/5 border-white/10 hover:bg-white/10"
                }`}
              >
                <p className="text-[11px] text-slate-400">Stock-Out Reorder Ready</p>
                <p className="text-lg font-display font-bold text-amber-400 mt-0.5 tabular-nums">
                  {kpis.stockOutReorderCount} SKUs
                </p>
                <p className="text-[10px] text-slate-400 mt-0.5">
                  {kpis.lowStockCount} low stock · {kpis.discrepancyCount} review
                </p>
              </button>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Controls + Tabs Card */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
              {/* View Tabs */}
              <div className="inline-flex rounded-xl bg-slate-100 p-1 self-start">
                <button
                  type="button"
                  onClick={() => setTab("PAIRS")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "PAIRS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <ClipboardList size={13} /> Item × Chemist Progress ({filteredItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("CHEMISTS")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "CHEMISTS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <Store size={13} /> By Chemist ({filteredChemistsSummary.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("PRODUCTS")}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "PRODUCTS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <TrendingUp size={13} /> By Medicine ({filteredProductsSummary.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 flex-1 lg:max-w-2xl lg:justify-end">
                <div className="w-full sm:w-64">
                  <ScrollSearchBar
                    value={search}
                    onChange={setSearch}
                    placeholder="Search chemist, medicine, SKU or MR…"
                    accent="slate"
                  />
                </div>

                {filterOptions && (
                  <>
                    <select
                      aria-label="Filter by territory"
                      value={territoryId}
                      onChange={(e) => setTerritoryId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700"
                    >
                      <option value="">All Territories</option>
                      {filterOptions.territories.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter by chemist"
                      value={chemistId}
                      onChange={(e) => setChemistId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 max-w-[170px]"
                    >
                      <option value="">All Chemists</option>
                      {filterOptions.chemists.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Filter by medicine"
                      value={productId}
                      onChange={(e) => setProductId(e.target.value)}
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 max-w-[170px]"
                    >
                      <option value="">All Medicines</option>
                      {filterOptions.products.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name}
                        </option>
                      ))}
                    </select>
                  </>
                )}
              </div>
            </div>

            {tab === "PAIRS" && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  { key: "ALL", label: "All Records" },
                  { key: "STOCK_OUT_REORDER", label: "Stock-Out (Reorder)" },
                  { key: "LOW_STOCK", label: "Low Stock" },
                  { key: "FAST_MOVING", label: "Fast Moving" },
                  { key: "STEADY", label: "Steady" },
                  { key: "SLOW_MOVING", label: "Slow Moving" },
                  { key: "UNAUDITED", label: "Unaudited" },
                  { key: "COUNT_DISCREPANCY", label: "Discrepancy" },
                ].map((st) => (
                  <button
                    key={st.key}
                    type="button"
                    onClick={() => setStatusFilter(st.key)}
                    className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                      statusFilter === st.key
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Tab 1: Item x Chemist Progress */}
          {tab === "PAIRS" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Chemist / Territory</th>
                    <th className="py-3 px-3 text-left">Invoiced Medicine</th>
                    <th className="py-3 px-3 text-right">Supplied</th>
                    <th className="py-3 px-3 text-right">Leftover</th>
                    <th className="py-3 px-3 text-right">Moved</th>
                    <th className="py-3 px-3 text-left w-44">Movement Progress</th>
                    <th className="py-3 px-3 text-right">Velocity</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 pr-5 pl-3 text-right">Record</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredItems.map((row) => {
                    const meta = STATUS_META[row.movementStatus];
                    return (
                      <tr
                        key={row.key}
                        onClick={() => {
                          setTimelineSearch("");
                          setSelectedPair(row);
                        }}
                        className="hover:bg-slate-50 cursor-pointer transition"
                      >
                        <td className="py-3.5 pl-5 pr-3">
                          <div className="text-sm font-semibold text-slate-900">{row.chemistName}</div>
                          <div className="text-xs text-slate-400">{row.territoryName}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="text-sm font-semibold text-slate-800">{row.productName}</div>
                          <div className="text-[11px] text-slate-400 font-mono">
                            {row.sku} · {row.invoiceCount} inv ({row.lastInvoiceNo})
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums">
                          <div className="text-sm font-semibold text-slate-900">{row.totalSuppliedUnits}</div>
                          <div className="text-[10.5px] text-slate-400">
                            {row.totalInvoicedBilled}+{row.totalInvoicedFree} free
                          </div>
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums">
                          {row.latestLeftoverQty !== null ? (
                            <>
                              <div className="text-sm font-bold text-slate-900">
                                {row.latestLeftoverQty}
                              </div>
                              {row.invoicedAfterLatestAuditUnits > 0 && (
                                <div className="text-[10px] text-sky-600 font-semibold">
                                  +{row.invoicedAfterLatestAuditUnits} post-audit inv
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums">
                          <div className="text-sm font-bold text-emerald-700">
                            {row.auditsCount > 0 ? row.cumulativeMovedUnits : "—"}
                          </div>
                          {row.auditsCount > 1 && row.recentMovedUnits !== null && (
                            <div className="text-[10px] text-slate-400">
                              Last visit: {row.recentMovedUnits} moved
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-3">
                          {row.sellThroughPct !== null ? (
                            <div>
                              <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                                <span className="text-slate-700">{row.sellThroughPct}% moved</span>
                                <span className="text-slate-400 font-normal">
                                  {row.auditsCount} audit{row.auditsCount === 1 ? "" : "s"}
                                </span>
                              </div>
                              <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                                <div
                                  className={`h-full rounded-full ${
                                    row.movementStatus === "STOCK_OUT_REORDER"
                                      ? "bg-red-500"
                                      : row.movementStatus === "LOW_STOCK"
                                      ? "bg-amber-500"
                                      : "bg-emerald-500"
                                  }`}
                                  style={{ width: `${Math.min(100, row.sellThroughPct)}%` }}
                                />
                              </div>
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">Pending MR count</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums text-xs">
                          {row.dailyMoveRate !== null ? (
                            <>
                              <div className="font-semibold text-slate-800">
                                {row.dailyMoveRate}/day
                              </div>
                              <div className="text-[10.5px] text-slate-400">
                                {row.estimatedDaysLeft !== null
                                  ? `~${row.estimatedDaysLeft}d left`
                                  : "0/day"}
                              </div>
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3.5 pr-5 pl-3 text-right text-xs">
                          <div className="text-slate-600 font-medium">
                            {row.latestAuditedByMr || "Unvisited"}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {fmtDate(row.latestAuditedAt)}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                  {filteredItems.length === 0 && (
                    <tr>
                      <td colSpan={9} className="py-14 text-center text-sm text-slate-400">
                        {loading ? "Loading chemist movement records…" : "No invoiced chemist records match your filter."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 2: By Chemist Summary */}
          {tab === "CHEMISTS" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Chemist</th>
                    <th className="py-3 px-3 text-right">Audited SKUs</th>
                    <th className="py-3 px-3 text-right">Supplied</th>
                    <th className="py-3 px-3 text-right">Moved</th>
                    <th className="py-3 px-3 text-right">Leftover</th>
                    <th className="py-3 px-3 text-right">Sell-Through</th>
                    <th className="py-3 px-3 text-right">Stock-Outs</th>
                    <th className="py-3 pr-5 pl-3 text-right">Last Audited</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredChemistsSummary.map((c) => (
                    <tr
                      key={c.chemistId}
                      onClick={() => {
                        setChemistId(c.chemistId);
                        setTab("PAIRS");
                      }}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="text-sm font-semibold text-slate-900">{c.chemistName}</div>
                        <div className="text-xs text-slate-400">
                          {c.territoryName} · {c.chemistArea}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm tabular-nums font-semibold">
                        {c.auditedSkusCount}/{c.totalInvoicedSkus}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm tabular-nums">
                        {c.totalSuppliedUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold text-emerald-700 tabular-nums">
                        {c.totalMovedUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold tabular-nums">
                        {c.totalLatestLeftoverUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold tabular-nums">
                        {c.overallSellThroughPct}%
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold text-red-600 tabular-nums">
                        {c.stockOutSkusCount}
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right text-xs text-slate-500">
                        <div>{c.lastAuditedByMr || "—"}</div>
                        <div>{fmtDate(c.lastAuditedAt)}</div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 3: By Medicine Velocity */}
          {tab === "PRODUCTS" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Medicine</th>
                    <th className="py-3 px-3 text-right">Chemists (Aud/Inv)</th>
                    <th className="py-3 px-3 text-right">Total Supplied</th>
                    <th className="py-3 px-3 text-right">Total Moved</th>
                    <th className="py-3 px-3 text-right">Leftover Sitting</th>
                    <th className="py-3 px-3 text-right">Sell-Through %</th>
                    <th className="py-3 pr-5 pl-3 text-right">Stock-Out Chemists</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredProductsSummary.map((p) => (
                    <tr
                      key={p.productId}
                      onClick={() => {
                        setProductId(p.productId);
                        setTab("PAIRS");
                      }}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="text-sm font-semibold text-slate-900">{p.productName}</div>
                        <div className="text-xs text-slate-400 font-mono">
                          {p.sku} {p.packSize ? `· ${p.packSize}` : ""}
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm tabular-nums font-semibold">
                        {p.auditedChemistsCount}/{p.invoicedChemistsCount}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm tabular-nums">
                        {p.totalSuppliedUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold text-emerald-700 tabular-nums">
                        {p.totalMovedUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold tabular-nums">
                        {p.totalLatestLeftoverUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold tabular-nums">
                        {p.overallSellThroughPct}%
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right text-sm font-bold text-red-600 tabular-nums">
                        {p.stockOutChemistsCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Chronological Ledger Drill-Down Drawer */}
      {selectedPair && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Chemist product stock movement timeline"
        >
          <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Admin Item Movement Record
                </div>
                <h3 className="text-lg font-display font-bold mt-0.5">
                  {selectedPair.productName}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5">
                  {selectedPair.chemistName} ({selectedPair.territoryName}) · SKU {selectedPair.sku}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedPair(null)}
                aria-label="Close timeline"
                className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Supplied</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {selectedPair.totalSuppliedUnits}
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
                  <div className="text-[10px] text-emerald-700 font-bold uppercase">Moved</div>
                  <div className="text-base font-bold text-emerald-900 mt-0.5">
                    {selectedPair.auditsCount > 0 ? selectedPair.cumulativeMovedUnits : "—"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Latest Left</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {selectedPair.latestLeftoverQty ?? "Pending"}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Sell-Through</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {selectedPair.sellThroughPct !== null
                      ? `${selectedPair.sellThroughPct}%`
                      : "—"}
                  </div>
                </div>
              </div>

              <ScrollSearchBar
                value={timelineSearch}
                onChange={setTimelineSearch}
                placeholder="Filter invoices or MR audits…"
                matchedCount={drawerTimeline.length}
                totalCount={selectedPair.timeline.length}
                accent="slate"
              />

              <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100">
                {drawerTimeline.map((ev, idx) => (
                  <div key={`${ev.type}-${ev.timestamp}-${idx}`} className="p-3.5 flex items-start gap-3">
                    <div
                      className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                        ev.type === "INVOICE"
                          ? "bg-sky-50 text-sky-600"
                          : "bg-emerald-50 text-emerald-600"
                      }`}
                    >
                      {ev.type === "INVOICE" ? (
                        <ArrowUpRight size={15} />
                      ) : (
                        <CheckCircle2 size={15} />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-900">{ev.refLabel}</span>
                        <span className="text-[10.5px] text-slate-400 flex items-center gap-1">
                          <Clock size={10} /> {fmtDateTime(ev.timestamp)}
                        </span>
                      </div>
                      <div className="text-xs text-slate-600 mt-0.5">
                        {ev.type === "INVOICE" ? (
                          <span>
                            Invoiced <strong>+{ev.invoicedUnits}</strong> units ({ev.freeUnits ?? 0} free) ·{" "}
                            {currencyCompact(ev.netValue ?? 0)}
                          </span>
                        ) : (
                          <span>
                            MR <strong>{ev.actorName}</strong> recorded <strong>{ev.leftoverQty}</strong> left
                            {ev.movedSincePrev !== null && ev.movedSincePrev !== undefined && (
                              <span className="text-emerald-700 font-semibold">
                                {" "}
                                · <ArrowDownRight size={11} className="inline" />{" "}
                                {ev.movedSincePrev} moved in window
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                      {ev.notes && (
                        <div className="text-[11px] text-slate-500 mt-1 italic">
                          &ldquo;{ev.notes}&rdquo;
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {drawerTimeline.length === 0 && (
                  <p className="p-6 text-center text-xs text-slate-400">
                    No matching timeline events.
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
