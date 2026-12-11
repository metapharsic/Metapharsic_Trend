"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
  ClipboardList,
  Clock,
  Download,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Flame,
  Lock,
  MapPin,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Store,
  TrendingUp,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import {
  sortChemistMovementItems,
  type AdminChemistMovementOverview,
  type ChemistProductMovementRow,
  type MovementSortKey,
  type MovementStatus,
} from "@/lib/admin-chemist-movement";

interface FilterOptions {
  territories: Array<{ id: string; name: string; region: string }>;
  chemists: Array<{ id: string; name: string; territoryName: string }>;
  products: Array<{ id: string; name: string; sku: string }>;
}

type SortKey = MovementSortKey;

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

  const [tab, setTab] = useState<"PAIRS" | "RECENT_UPDATES" | "ACTIONS" | "TERRITORIES" | "CHEMISTS" | "PRODUCTS">("PAIRS");
  const [search, setSearch] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [chemistId, setChemistId] = useState("");
  const [productId, setProductId] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("LATEST_UPDATE");

  const [selectedPair, setSelectedPair] = useState<ChemistProductMovementRow | null>(null);
  const [timelineSearch, setTimelineSearch] = useState("");

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const hasActiveFilters = Boolean(
    search.trim() ||
      territoryId ||
      chemistId ||
      productId ||
      (statusFilter && statusFilter !== "ALL") ||
      sortBy !== "LATEST_UPDATE"
  );

  const resetAllFilters = () => {
    setSearch("");
    setTerritoryId("");
    setChemistId("");
    setProductId("");
    setStatusFilter("ALL");
    setSortBy("LATEST_UPDATE");
  };

  const buildQueryString = useCallback(
    (format?: string) => {
      const qs = new URLSearchParams();
      if (territoryId) qs.set("territoryId", territoryId);
      if (chemistId) qs.set("chemistId", chemistId);
      if (productId) qs.set("productId", productId);
      if (statusFilter && statusFilter !== "ALL") qs.set("status", statusFilter);
      if (search.trim()) qs.set("search", search.trim());
      if (sortBy) qs.set("sortBy", sortBy);
      if (format) qs.set("format", format);
      return qs.toString();
    },
    [territoryId, chemistId, productId, statusFilter, search, sortBy]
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

  // Periodically refresh live MR call updates every 30s while Admin views the dashboard
  useEffect(() => {
    const timer = setInterval(() => {
      fetchData();
    }, 30000);
    return () => clearInterval(timer);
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

  const sortedItems = useMemo(
    () => sortChemistMovementItems(filteredItems, sortBy),
    [filteredItems, sortBy]
  );

  const filteredRecentAudits = useMemo(() => {
    const feed = overview?.recentAudits ?? [];
    const q = search.trim().toLowerCase();
    return feed.filter((aud) => {
      if (chemistId && aud.chemistId !== chemistId) return false;
      if (productId && aud.productId !== productId) return false;
      if (statusFilter && statusFilter !== "ALL" && aud.movementStatus !== statusFilter) return false;
      if (q) {
        return (
          aud.chemistName.toLowerCase().includes(q) ||
          aud.productName.toLowerCase().includes(q) ||
          aud.sku.toLowerCase().includes(q) ||
          aud.mrName.toLowerCase().includes(q) ||
          aud.territoryName.toLowerCase().includes(q) ||
          (aud.notes || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [overview, chemistId, productId, statusFilter, search]);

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

  const filteredTerritorySummary = useMemo(() => {
    const list = overview?.byTerritory ?? [];
    const q = search.trim().toLowerCase();
    return list.filter((t) => {
      if (territoryId && t.territoryId !== territoryId) return false;
      if (q) {
        return (
          t.territoryName.toLowerCase().includes(q) ||
          t.region.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [overview, territoryId, search]);

  const actionQueues = useMemo(() => {
    const items = overview?.items ?? [];
    return {
      reorders: items.filter(
        (i) => i.movementStatus === "STOCK_OUT_REORDER" || i.movementStatus === "LOW_STOCK"
      ),
      slowMoving: items
        .filter((i) => i.movementStatus === "SLOW_MOVING")
        .sort((a, b) => (b.estimatedLeftoverValue ?? 0) - (a.estimatedLeftoverValue ?? 0)),
      blindSpots: items
        .filter((i) => i.movementStatus === "UNAUDITED" || (i.daysSinceLastAudit ?? 0) >= 15)
        .sort((a, b) => (b.daysSinceLastInvoice ?? 0) - (a.daysSinceLastInvoice ?? 0)),
      discrepancies: items.filter((i) => i.movementStatus === "COUNT_DISCREPANCY"),
    };
  }, [overview]);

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
  const insights = overview?.insights;
  const movedValTotal = kpis?.estimatedMovedValueTotal ?? 0;
  const shelfValTotal = kpis?.estimatedLeftoverValueTotal ?? 0;
  const totalEvaluatedVal = movedValTotal + shelfValTotal;
  const movedValPct = totalEvaluatedVal > 0 ? Math.round((movedValTotal / totalEvaluatedVal) * 100) : 0;

  return (
    <div className="min-h-screen bg-slate-50/60 pb-20">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* Hero Header */}
        <div className="rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 p-6 sm:p-8 text-white shadow-xl">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div>
              <div className="inline-flex items-center gap-2 rounded-full bg-amber-400/15 border border-amber-400/30 px-3 py-1 text-[11px] font-bold text-amber-300 mb-3">
                <ShieldCheck size={12} /> ADMIN EXCLUSIVE · INVOICED CHEMIST STOCK INTELLIGENCE
              </div>
              <h1 className="text-xl sm:text-2xl font-display font-bold tracking-tight">
                Chemist Leftover &amp; Item Movement Progress
              </h1>
              <p className="text-slate-400 text-sm mt-1">
                Executive control room: compare physical MR counts vs invoiced stock, isolate slow capital on shelves, and spot immediate refills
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
                      <FileCode2 size={14} className="text-indigo-600" /> HTML Executive Report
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
                  Est. Shelf Capital: {currencyCompact(shelfValTotal)}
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
                  {kpis.lowStockCount} low stock · ~{kpis.suggestedTotalReorderUnits ?? 0} refill units
                </p>
              </button>
            </div>
          )}
        </div>

        {/* Admin Executive Decision Brief & Capital Split + Quick Triage */}
        {kpis && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
            {/* Decision Briefing Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-4 sm:p-5 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-slate-800">
                  <Sparkles size={14} className="text-amber-500" />
                  <span>Admin Executive Analysis Brief</span>
                </div>
                {insights?.topTerritoryName && (
                  <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200 px-2.5 py-0.5 rounded-full">
                    Top Velocity: {insights.topTerritoryName}
                  </span>
                )}
              </div>

              {/* Financial Movement Bar */}
              {totalEvaluatedVal > 0 && (
                <div className="bg-slate-50 rounded-xl p-3 border border-slate-200/70 space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-emerald-700">
                      Realized Sold-Through: {currencyCompact(movedValTotal)} ({movedValPct}%)
                    </span>
                    <span className="text-slate-600">
                      Shelf Stock Value: {currencyCompact(shelfValTotal)} ({100 - movedValPct}%)
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-amber-100 overflow-hidden flex">
                    <div
                      className="h-full bg-emerald-500 transition-all"
                      style={{ width: `${movedValPct}%` }}
                    />
                  </div>
                </div>
              )}

              {/* Plain-English Insights */}
              {insights?.headlineBullets && insights.headlineBullets.length > 0 && (
                <ul className="space-y-1.5 text-xs text-slate-600">
                  {insights.headlineBullets.map((line, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                      <span>{line}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* 4 One-Click Action Triage Cards */}
            <div className="lg:col-span-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setTab("PAIRS");
                  setStatusFilter((s) => (s === "STOCK_OUT_REORDER" ? "ALL" : "STOCK_OUT_REORDER"));
                }}
                className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  statusFilter === "STOCK_OUT_REORDER"
                    ? "bg-red-50 border-red-300 ring-1 ring-red-200"
                    : "bg-white border-slate-200 hover:border-red-200 hover:bg-red-50/40"
                }`}
              >
                <div className="flex items-center justify-between text-red-700 text-xs font-bold">
                  <span>1. Stock-Outs</span>
                  <Flame size={14} />
                </div>
                <div className="text-xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                  {kpis.stockOutReorderCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Immediate refill orders
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab("PAIRS");
                  setStatusFilter((s) => (s === "SLOW_MOVING" ? "ALL" : "SLOW_MOVING"));
                }}
                className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  statusFilter === "SLOW_MOVING"
                    ? "bg-amber-50 border-amber-300 ring-1 ring-amber-200"
                    : "bg-white border-slate-200 hover:border-amber-200 hover:bg-amber-50/40"
                }`}
              >
                <div className="flex items-center justify-between text-amber-800 text-xs font-bold">
                  <span>2. Slow Moving</span>
                  <AlertTriangle size={14} />
                </div>
                <div className="text-xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                  {kpis.slowMovingCount ?? actionQueues.slowMoving.length}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {currencyCompact(insights?.slowMovingCapitalValue ?? 0)} stuck on shelf
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab("PAIRS");
                  setStatusFilter((s) => (s === "UNAUDITED" ? "ALL" : "UNAUDITED"));
                }}
                className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  statusFilter === "UNAUDITED"
                    ? "bg-sky-50 border-sky-300 ring-1 ring-sky-200"
                    : "bg-white border-slate-200 hover:border-sky-200 hover:bg-sky-50/40"
                }`}
              >
                <div className="flex items-center justify-between text-sky-700 text-xs font-bold">
                  <span>3. Blind Spots</span>
                  <Eye size={14} />
                </div>
                <div className="text-xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                  {kpis.unauditedPairs}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {kpis.staleAuditCount ? `${kpis.staleAuditCount} stale (>15d)` : "Unvisited by MR"}
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setTab("PAIRS");
                  setStatusFilter((s) =>
                    s === "COUNT_DISCREPANCY" ? "ALL" : "COUNT_DISCREPANCY"
                  );
                }}
                className={`rounded-2xl border p-3.5 text-left transition cursor-pointer ${
                  statusFilter === "COUNT_DISCREPANCY"
                    ? "bg-purple-50 border-purple-300 ring-1 ring-purple-200"
                    : "bg-white border-slate-200 hover:border-purple-200 hover:bg-purple-50/40"
                }`}
              >
                <div className="flex items-center justify-between text-purple-700 text-xs font-bold">
                  <span>4. Discrepancies</span>
                  <ShieldCheck size={14} />
                </div>
                <div className="text-xl font-display font-bold text-slate-900 mt-1 tabular-nums">
                  {kpis.discrepancyCount}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  Count exceeds billed qty
                </div>
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {errorMsg}
          </div>
        )}

        {/* Controls + Tabs Card */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          <div className="p-4 sm:p-5 border-b border-slate-100 space-y-3">
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3">
              {/* View Tabs */}
              <div className="flex flex-wrap rounded-xl bg-slate-100 p-1 self-start gap-1">
                <button
                  type="button"
                  onClick={() => setTab("PAIRS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "PAIRS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <ClipboardList size={13} /> Item × Chemist Progress ({sortedItems.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("RECENT_UPDATES")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "RECENT_UPDATES" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <Clock size={13} className="text-emerald-600" /> Latest MR Updates ({filteredRecentAudits.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("ACTIONS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "ACTIONS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <Flame size={13} className="text-amber-600" /> Priority Actions (
                  {actionQueues.reorders.length +
                    actionQueues.slowMoving.length +
                    actionQueues.discrepancies.length}
                  )
                </button>
                <button
                  type="button"
                  onClick={() => setTab("TERRITORIES")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "TERRITORIES" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <MapPin size={13} /> By Territory ({filteredTerritorySummary.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("CHEMISTS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "CHEMISTS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <Store size={13} /> By Chemist ({filteredChemistsSummary.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTab("PRODUCTS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "PRODUCTS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <TrendingUp size={13} /> By Medicine ({filteredProductsSummary.length})
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2 xl:justify-end">
                <div className="w-full sm:w-56">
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
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 max-w-[160px]"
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
                      className="rounded-xl border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 max-w-[160px]"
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

                {tab === "PAIRS" && (
                  <div className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1 text-xs">
                    <ArrowUpDown size={12} className="text-slate-400" />
                    <select
                      aria-label="Sort movement rows"
                      value={sortBy}
                      onChange={(e) => setSortBy(e.target.value as SortKey)}
                      className="bg-transparent text-xs font-semibold text-slate-700 focus:outline-none"
                    >
                      <option value="LATEST_UPDATE">Sort: Latest MR Update First</option>
                      <option value="PRIORITY">Sort: Urgency &amp; Reorder Priority</option>
                      <option value="LAST_INVOICED">Sort: Latest Invoice Date</option>
                      <option value="SELL_THROUGH_DESC">Sort: Highest Sell-Through %</option>
                      <option value="MOVED_UNITS_DESC">Sort: Most Units Moved</option>
                      <option value="SHELF_VALUE_DESC">Sort: Highest Shelf Value ₹</option>
                      <option value="DAYS_LEFT_ASC">Sort: Lowest Days Cover</option>
                      <option value="REORDER_DESC">Sort: Largest Reorder Qty</option>
                      <option value="CHEMIST_ASC">Sort: Chemist Name (A–Z)</option>
                    </select>
                  </div>
                )}

                {hasActiveFilters && (
                  <button
                    type="button"
                    onClick={resetAllFilters}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 px-2.5 py-1.5 text-xs font-bold text-slate-700 cursor-pointer"
                  >
                    <RotateCcw size={12} /> Clear
                  </button>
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
                    <th className="py-3 px-3 text-right">Velocity / Reorder</th>
                    <th className="py-3 px-3 text-center">Status &amp; Decision</th>
                    <th className="py-3 pr-5 pl-3 text-right">Record</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {sortedItems.map((row) => {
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
                              <div className="text-[10px] text-slate-400">
                                {currencyCompact(row.estimatedLeftoverValue ?? 0)} on shelf
                              </div>
                            </>
                          ) : (
                            <span className="text-xs text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-right tabular-nums">
                          <div className="text-sm font-bold text-emerald-700">
                            {row.auditsCount > 0 ? row.cumulativeMovedUnits : "—"}
                          </div>
                          {row.auditsCount > 0 && (
                            <div className="text-[10px] text-emerald-700/80">
                              {currencyCompact(row.estimatedMovedValue ?? 0)} sold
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
                              {(row.suggestedReorderQty ?? 0) > 0 && (
                                <div className="mt-0.5 inline-block text-[10px] font-bold text-rose-700 bg-rose-50 px-1.5 py-0.2 rounded">
                                  Refill +{row.suggestedReorderQty}
                                </div>
                              )}
                            </>
                          ) : (
                            <span className="text-slate-400">—</span>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-center max-w-[200px]">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                          {row.priorityReason && (
                            <div className="text-[10px] text-slate-500 mt-1 line-clamp-2" title={row.priorityReason}>
                              {row.priorityReason}
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 pr-5 pl-3 text-right text-xs">
                          <div className="text-slate-700 font-semibold">
                            {row.latestAuditedByMr || "Unvisited"}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {row.latestAuditedAt ? fmtDateTime(row.latestAuditedAt) : "Awaiting call"}
                          </div>
                          {row.latestAuditedAt &&
                            Date.now() - new Date(row.latestAuditedAt).getTime() <= 86400000 && (
                              <span className="inline-block mt-0.5 text-[9px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800">
                                Recent Update
                              </span>
                            )}
                        </td>
                      </tr>
                    );
                  })}
                  {sortedItems.length === 0 && (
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

          {/* Tab 1B: Latest MR Updates Chronological Log */}
          {tab === "RECENT_UPDATES" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Updated At &amp; MR</th>
                    <th className="py-3 px-3 text-left">Chemist &amp; Territory</th>
                    <th className="py-3 px-3 text-left">Medicine (SKU)</th>
                    <th className="py-3 px-3 text-right">Prev → Leftover</th>
                    <th className="py-3 px-3 text-right">Sold / Supplied</th>
                    <th className="py-3 px-3 text-center">Status</th>
                    <th className="py-3 pr-5 pl-3 text-left">MR Remark</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecentAudits.map((aud) => {
                    const meta = STATUS_META[aud.movementStatus];
                    return (
                      <tr
                        key={aud.auditId}
                        onClick={() => {
                          const targetRow = overview?.items.find(
                            (r) => r.chemistId === aud.chemistId && r.productId === aud.productId
                          );
                          if (targetRow) setSelectedPair(targetRow);
                        }}
                        className="hover:bg-slate-50 cursor-pointer transition"
                      >
                        <td className="py-3.5 pl-5 pr-3 text-xs">
                          <div className="font-bold text-slate-900">{fmtDateTime(aud.recordedAt)}</div>
                          <div className="text-[11px] text-indigo-700 font-semibold">{aud.mrName}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="text-sm font-semibold text-slate-900">{aud.chemistName}</div>
                          <div className="text-xs text-slate-400">{aud.territoryName}</div>
                        </td>
                        <td className="py-3.5 px-3">
                          <div className="text-sm font-semibold text-slate-800">{aud.productName}</div>
                          <div className="text-[11px] text-slate-400 font-mono">{aud.sku}</div>
                        </td>
                        <td className="py-3.5 px-3 text-right text-xs tabular-nums">
                          {aud.previousLeftoverQty !== null ? (
                            <span className="text-slate-500">{aud.previousLeftoverQty} → </span>
                          ) : null}
                          <strong className="text-sm text-slate-900">{aud.leftoverQty}</strong>
                        </td>
                        <td className="py-3.5 px-3 text-right text-xs tabular-nums">
                          <strong className="text-emerald-700">{aud.movedUnits}</strong> / {aud.totalSuppliedUnits}
                          {aud.sellThroughPct !== null && (
                            <div className="text-[10px] text-slate-400">{aud.sellThroughPct}% moved</div>
                          )}
                        </td>
                        <td className="py-3.5 px-3 text-center">
                          <span
                            className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.badgeClass}`}
                          >
                            {meta.label}
                          </span>
                        </td>
                        <td className="py-3.5 pr-5 pl-3 text-xs text-slate-600 max-w-[220px] truncate">
                          {aud.notes || "—"}
                        </td>
                      </tr>
                    );
                  })}
                  {filteredRecentAudits.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-14 text-center text-sm text-slate-400">
                        No recent MR leftover updates recorded yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 2: Priority Action Queues */}
          {tab === "ACTIONS" && (
            <div className="p-5 grid grid-cols-1 lg:grid-cols-2 gap-4 bg-slate-50/50">
              {/* Queue 1: Reorder Now */}
              <div className="rounded-2xl border border-rose-200 bg-white overflow-hidden">
                <div className="px-4 py-3 bg-rose-50 border-b border-rose-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-rose-900 flex items-center gap-1.5">
                    <Flame size={14} className="text-rose-600" /> Immediate Refill / Reorder Queue ({actionQueues.reorders.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {actionQueues.reorders.slice(0, 12).map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => setSelectedPair(row)}
                      className="w-full px-4 py-2.5 text-left hover:bg-rose-50/40 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {row.chemistName} — {row.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {row.priorityReason}
                        </div>
                      </div>
                      <span className="shrink-0 text-xs font-bold bg-rose-100 text-rose-800 px-2 py-1 rounded-lg">
                        +{row.suggestedReorderQty ?? 0} units
                      </span>
                    </button>
                  ))}
                  {actionQueues.reorders.length === 0 && (
                    <p className="p-6 text-center text-xs text-slate-400">No urgent refill items right now.</p>
                  )}
                </div>
              </div>

              {/* Queue 2: Slow-Moving Capital Watch */}
              <div className="rounded-2xl border border-amber-200 bg-white overflow-hidden">
                <div className="px-4 py-3 bg-amber-50 border-b border-amber-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <AlertTriangle size={14} className="text-amber-600" /> Slow-Moving Capital Watch ({actionQueues.slowMoving.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {actionQueues.slowMoving.slice(0, 12).map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => setSelectedPair(row)}
                      className="w-full px-4 py-2.5 text-left hover:bg-amber-50/40 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {row.chemistName} — {row.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{row.priorityReason}</div>
                      </div>
                      <span className="shrink-0 text-xs font-bold bg-amber-100 text-amber-900 px-2 py-1 rounded-lg">
                        {currencyCompact(row.estimatedLeftoverValue ?? 0)}
                      </span>
                    </button>
                  ))}
                  {actionQueues.slowMoving.length === 0 && (
                    <p className="p-6 text-center text-xs text-slate-400">No slow-moving stock alerts.</p>
                  )}
                </div>
              </div>

              {/* Queue 3: MR Audit Blind Spots */}
              <div className="rounded-2xl border border-sky-200 bg-white overflow-hidden">
                <div className="px-4 py-3 bg-sky-50 border-b border-sky-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-sky-900 flex items-center gap-1.5">
                    <Eye size={14} className="text-sky-600" /> MR Leftover Audit Blind Spots ({actionQueues.blindSpots.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {actionQueues.blindSpots.slice(0, 12).map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => setSelectedPair(row)}
                      className="w-full px-4 py-2.5 text-left hover:bg-sky-50/40 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {row.chemistName} — {row.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">
                          {row.territoryName} · {row.totalSuppliedUnits} units supplied
                        </div>
                      </div>
                      <span className="shrink-0 text-[11px] font-bold bg-sky-100 text-sky-800 px-2 py-1 rounded-lg">
                        {row.auditsCount === 0
                          ? `Unaudited (${row.daysSinceLastInvoice ?? 0}d)`
                          : `Stale (${row.daysSinceLastAudit ?? 0}d)`}
                      </span>
                    </button>
                  ))}
                  {actionQueues.blindSpots.length === 0 && (
                    <p className="p-6 text-center text-xs text-slate-400">All invoiced chemist pairs are freshly audited.</p>
                  )}
                </div>
              </div>

              {/* Queue 4: Audit Discrepancies */}
              <div className="rounded-2xl border border-purple-200 bg-white overflow-hidden">
                <div className="px-4 py-3 bg-purple-50 border-b border-purple-100 flex items-center justify-between">
                  <span className="text-xs font-bold text-purple-900 flex items-center gap-1.5">
                    <ShieldCheck size={14} className="text-purple-600" /> Count Discrepancies ({actionQueues.discrepancies.length})
                  </span>
                </div>
                <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto">
                  {actionQueues.discrepancies.slice(0, 12).map((row) => (
                    <button
                      key={row.key}
                      type="button"
                      onClick={() => setSelectedPair(row)}
                      className="w-full px-4 py-2.5 text-left hover:bg-purple-50/40 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-slate-900 truncate">
                          {row.chemistName} — {row.productName}
                        </div>
                        <div className="text-[11px] text-slate-500 truncate">{row.priorityReason}</div>
                      </div>
                      <span className="shrink-0 text-xs font-bold bg-purple-100 text-purple-800 px-2 py-1 rounded-lg">
                        Left: {row.latestLeftoverQty}
                      </span>
                    </button>
                  ))}
                  {actionQueues.discrepancies.length === 0 && (
                    <p className="p-6 text-center text-xs text-slate-400">Zero count discrepancies detected.</p>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Tab 3: By Territory Scorecard */}
          {tab === "TERRITORIES" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Territory / Region</th>
                    <th className="py-3 px-3 text-right">Chemists</th>
                    <th className="py-3 px-3 text-left w-40">Audit Coverage</th>
                    <th className="py-3 px-3 text-right">Supplied / Moved</th>
                    <th className="py-3 px-3 text-right">Sold Value</th>
                    <th className="py-3 px-3 text-right">Shelf Capital</th>
                    <th className="py-3 px-3 text-left w-40">Sell-Through %</th>
                    <th className="py-3 pr-5 pl-3 text-right">Alerts (Out / Slow)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredTerritorySummary.map((t) => (
                    <tr
                      key={t.territoryName}
                      onClick={() => {
                        if (t.territoryId) setTerritoryId(t.territoryId);
                        setTab("PAIRS");
                      }}
                      className="hover:bg-slate-50 cursor-pointer"
                    >
                      <td className="py-3.5 pl-5 pr-3">
                        <div className="text-sm font-semibold text-slate-900">{t.territoryName}</div>
                        <div className="text-xs text-slate-400">{t.region}</div>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold tabular-nums">
                        {t.chemistsCount}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                          <span>{t.auditCoveragePct}%</span>
                          <span className="text-slate-400 font-normal">
                            {t.auditedPairsCount}/{t.invoicedPairsCount}
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-sky-500 rounded-full" style={{ width: `${Math.min(100, t.auditCoveragePct)}%` }} />
                        </div>
                      </td>
                      <td className="py-3.5 px-3 text-right text-xs tabular-nums">
                        <strong>{t.totalMovedUnits}</strong> / {t.totalSuppliedUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold text-emerald-700 tabular-nums">
                        {currencyCompact(t.estimatedMovedValue)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold text-slate-700 tabular-nums">
                        {currencyCompact(t.estimatedLeftoverValue)}
                      </td>
                      <td className="py-3.5 px-3">
                        <div className="text-xs font-bold text-slate-800 mb-1">{t.overallSellThroughPct}%</div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 overflow-hidden">
                          <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${Math.min(100, t.overallSellThroughPct)}%` }} />
                        </div>
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right text-xs font-bold">
                        <span className="text-red-600">{t.stockOutReorderCount} out</span>
                        {" · "}
                        <span className="text-amber-700">{t.slowMovingCount} slow</span>
                      </td>
                    </tr>
                  ))}
                  {filteredTerritorySummary.length === 0 && (
                    <tr>
                      <td colSpan={8} className="py-12 text-center text-sm text-slate-400">
                        No territory summary available.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 4: By Chemist Summary */}
          {tab === "CHEMISTS" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Chemist</th>
                    <th className="py-3 px-3 text-right">Audited SKUs</th>
                    <th className="py-3 px-3 text-right">Supplied / Moved</th>
                    <th className="py-3 px-3 text-right">Leftover</th>
                    <th className="py-3 px-3 text-right">Sold vs Shelf ₹</th>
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
                        {c.totalSuppliedUnits} / <strong className="text-emerald-700">{c.totalMovedUnits}</strong>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold tabular-nums">
                        {c.totalLatestLeftoverUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-xs tabular-nums">
                        <div className="font-bold text-emerald-700">{currencyCompact(c.estimatedMovedValue ?? 0)} sold</div>
                        <div className="text-slate-400">{currencyCompact(c.estimatedLeftoverValue ?? 0)} shelf</div>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold tabular-nums">
                        {c.overallSellThroughPct}%
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold text-red-600 tabular-nums">
                        {c.stockOutSkusCount}
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right text-xs text-slate-500">
                        <div className="font-semibold text-slate-700">{c.lastAuditedByMr || "Pending"}</div>
                        <div className="text-[10px] text-slate-400">
                          {c.lastAuditedAt ? fmtDateTime(c.lastAuditedAt) : "Not audited"}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* Tab 5: By Medicine Summary */}
          {tab === "PRODUCTS" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Medicine</th>
                    <th className="py-3 px-3 text-right">Audited Chemists</th>
                    <th className="py-3 px-3 text-right">Supplied / Moved</th>
                    <th className="py-3 px-3 text-right">Leftover</th>
                    <th className="py-3 px-3 text-right">Sold Value</th>
                    <th className="py-3 px-3 text-right">Sell-Through</th>
                    <th className="py-3 px-3 text-right">Reorder Chemists</th>
                    <th className="py-3 pr-5 pl-3 text-right">Latest Update</th>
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
                        {p.totalSuppliedUnits} / <strong className="text-emerald-700">{p.totalMovedUnits}</strong>
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-semibold tabular-nums">
                        {p.totalLatestLeftoverUnits}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold text-emerald-700 tabular-nums">
                        {currencyCompact(p.estimatedMovedValue ?? 0)}
                      </td>
                      <td className="py-3.5 px-3 text-right text-sm font-bold tabular-nums">
                        {p.overallSellThroughPct}%
                      </td>
                      <td className="py-3.5 px-3 text-right text-xs font-bold text-red-600 tabular-nums">
                        {p.stockOutChemistsCount} out
                        {(p.suggestedReorderUnits ?? 0) > 0 && (
                          <span className="block text-[10px] text-rose-700">
                            ~+{p.suggestedReorderUnits} refill
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 pr-5 pl-3 text-right text-xs text-slate-500">
                        <div className="font-semibold text-slate-700">{p.lastAuditedByMr || "Pending"}</div>
                        <div className="text-[10px] text-slate-400">
                          {p.lastAuditedAt ? fmtDateTime(p.lastAuditedAt) : "Not audited"}
                        </div>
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
              {selectedPair.priorityReason && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
                  Admin Insight: {selectedPair.priorityReason}
                </div>
              )}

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
                  <div className="text-[10px] text-emerald-700">
                    {currencyCompact(selectedPair.estimatedMovedValue ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Latest Left</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {selectedPair.latestLeftoverQty ?? "Pending"}
                  </div>
                  <div className="text-[10px] text-slate-500">
                    {currencyCompact(selectedPair.estimatedLeftoverValue ?? 0)}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Sell-Through</div>
                  <div className="text-base font-bold text-slate-900 mt-0.5">
                    {selectedPair.sellThroughPct !== null
                      ? `${selectedPair.sellThroughPct}%`
                      : "—"}
                  </div>
                  {(selectedPair.suggestedReorderQty ?? 0) > 0 && (
                    <div className="text-[10px] font-bold text-rose-700">
                      Refill +{selectedPair.suggestedReorderQty}
                    </div>
                  )}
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
