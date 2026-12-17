"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ChevronDown,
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
  groupItemsIntoChemistSummaries,
  sortChemistMovementItems,
  sortChemistSummaryRows,
  type AdminChemistMovementOverview,
  type ChemistMovementSummaryRow,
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

  const [tab, setTab] = useState<
    "CHEMISTS" | "RECENT_UPDATES" | "ACTIONS" | "TERRITORIES" | "PRODUCTS"
  >("CHEMISTS");
  const [search, setSearch] = useState("");
  const [territoryId, setTerritoryId] = useState("");
  const [chemistId, setChemistId] = useState("");
  const [productId, setProductId] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("LATEST_UPDATE");

  const [inspectedChemistId, setInspectedChemistId] = useState<string | null>(null);
  const [selectedPairKey, setSelectedPairKey] = useState<string | null>(null);
  const [inspectorSkuSearch, setInspectorSkuSearch] = useState("");
  const [inspectorStatusFilter, setInspectorStatusFilter] = useState<string>("ALL");
  const [timelineSearch, setTimelineSearch] = useState("");

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const openEntityInspector = useCallback((targetChemistId: string, pairKey?: string) => {
    setInspectedChemistId(targetChemistId);
    setSelectedPairKey(pairKey ?? null);
    setInspectorSkuSearch("");
    setInspectorStatusFilter("ALL");
    setTimelineSearch("");
  }, []);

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
    (format?: string, overrideChemistId?: string) => {
      const qs = new URLSearchParams();
      const targetChemistId = overrideChemistId ?? chemistId;
      if (!overrideChemistId && territoryId) qs.set("territoryId", territoryId);
      if (targetChemistId) qs.set("chemistId", targetChemistId);
      if (!overrideChemistId && productId) qs.set("productId", productId);
      if (!overrideChemistId && statusFilter && statusFilter !== "ALL") qs.set("status", statusFilter);
      if (!overrideChemistId && search.trim()) qs.set("search", search.trim());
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

  const handleExport = async (
    format: "XLSX" | "CSV" | "HTML" | "PRINT",
    overrideChemistId?: string
  ) => {
    setExportMenuOpen(false);
    setExporting(true);
    setErrorMsg(null);
    try {
      const qs = buildQueryString(format, overrideChemistId);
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
      const prefix = overrideChemistId ? "Chemist_Inspect" : "Admin_Chemist_Movement";
      triggerBlobDownload(blob, `${prefix}_${dateSlug}.${ext}`);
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

  const effectiveItems = useMemo(() => {
    if (filteredItems.length > 0 || hasActiveFilters) return sortedItems;
    return sortChemistMovementItems(overview?.items ?? [], sortBy);
  }, [filteredItems, hasActiveFilters, sortedItems, overview, sortBy]);

  const mergedChemists = useMemo<ChemistMovementSummaryRow[]>(() => {
    if (effectiveItems.length > 0) {
      return groupItemsIntoChemistSummaries(effectiveItems, sortBy);
    }
    const base = overview?.byChemist ?? [];
    const q = search.trim().toLowerCase();
    const filteredBase = base.filter((c) => {
      if (chemistId && c.chemistId !== chemistId) return false;
      if (q) {
        return (
          c.chemistName.toLowerCase().includes(q) ||
          (c.chemistPhone || "").toLowerCase().includes(q) ||
          c.territoryName.toLowerCase().includes(q) ||
          (c.lastAuditedByMr || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
    return sortChemistSummaryRows(filteredBase, sortBy);
  }, [effectiveItems, sortBy, overview, chemistId, search]);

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

  const inspectedEntity = useMemo<ChemistMovementSummaryRow | null>(() => {
    if (!inspectedChemistId) return null;
    const allItemsForChemist = sortChemistMovementItems(
      (overview?.items ?? []).filter((r) => r.chemistId === inspectedChemistId),
      sortBy
    );
    if (allItemsForChemist.length > 0) {
      return groupItemsIntoChemistSummaries(allItemsForChemist, sortBy)[0] ?? null;
    }
    return overview?.byChemist.find((c) => c.chemistId === inspectedChemistId) ?? null;
  }, [inspectedChemistId, overview, sortBy]);

  const inspectedEntityAllItems = useMemo(() => {
    if (!inspectedChemistId) return [];
    const source =
      (overview?.items ?? []).filter((r) => r.chemistId === inspectedChemistId);
    const fallback =
      source.length > 0
        ? source
        : effectiveItems.filter((r) => r.chemistId === inspectedChemistId);
    return sortChemistMovementItems(fallback, sortBy);
  }, [inspectedChemistId, overview, effectiveItems, sortBy]);

  const inspectedEntityFilteredItems = useMemo(() => {
    const q = inspectorSkuSearch.trim().toLowerCase();
    return inspectedEntityAllItems.filter((r) => {
      if (inspectorStatusFilter !== "ALL" && r.movementStatus !== inspectorStatusFilter) {
        return false;
      }
      if (q) {
        return (
          r.productName.toLowerCase().includes(q) ||
          r.sku.toLowerCase().includes(q) ||
          r.lastInvoiceNo.toLowerCase().includes(q) ||
          (r.latestNotes || "").toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [inspectedEntityAllItems, inspectorSkuSearch, inspectorStatusFilter]);

  const activeInspectedPair = useMemo(() => {
    if (!inspectedChemistId) return null;
    if (selectedPairKey) {
      const explicit = inspectedEntityAllItems.find((r) => r.key === selectedPairKey);
      if (explicit) return explicit;
    }
    return inspectedEntityFilteredItems[0] ?? inspectedEntityAllItems[0] ?? null;
  }, [inspectedChemistId, selectedPairKey, inspectedEntityAllItems, inspectedEntityFilteredItems]);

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
    if (!activeInspectedPair) return [];
    const q = timelineSearch.trim().toLowerCase();
    if (!q) return activeInspectedPair.timeline;
    return activeInspectedPair.timeline.filter(
      (ev) =>
        ev.refLabel.toLowerCase().includes(q) ||
        ev.actorName.toLowerCase().includes(q) ||
        (ev.notes || "").toLowerCase().includes(q)
    );
  }, [activeInspectedPair, timelineSearch]);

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
                  setTab("CHEMISTS");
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
                  setTab("CHEMISTS");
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
                  setTab("CHEMISTS");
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
                  setTab("CHEMISTS");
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
                  onClick={() => setTab("CHEMISTS")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold flex items-center gap-1.5 cursor-pointer ${
                    tab === "CHEMISTS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                  }`}
                >
                  <Store size={13} /> Chemist Stock &amp; Movement ({mergedChemists.length})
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

                {tab === "CHEMISTS" && (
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

            {tab === "CHEMISTS" && (
              <div className="flex flex-wrap gap-1.5 pt-1">
                {[
                  { key: "ALL", label: "All Chemists" },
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

          {/* Tab 1: Merged Chemist Stock & Movement Progress (1 Row per Chemist Entity + Inspect) */}
          {tab === "CHEMISTS" && (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    <th className="py-3 pl-5 pr-3 text-left">Chemist Entity &amp; Key SKUs</th>
                    <th className="py-3 px-3 text-center">Audited SKUs</th>
                    <th className="py-3 px-3 text-right">Supplied / Moved / Left</th>
                    <th className="py-3 px-3 text-left w-48">Movement Progress &amp; Value</th>
                    <th className="py-3 px-3 text-center">Entity Alerts</th>
                    <th className="py-3 px-3 text-right">Latest MR Update</th>
                    <th className="py-3 pr-5 pl-3 text-right">Inspect</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {mergedChemists.map((c) => {
                    const isRecent = Boolean(
                      c.lastAuditedAt &&
                        Date.now() - new Date(c.lastAuditedAt).getTime() <= 86400000
                    );
                    const totalAlerts =
                      c.stockOutSkusCount +
                      c.lowStockSkusCount +
                      c.discrepancySkusCount +
                      (c.slowMovingSkusCount ?? 0);

                    return (
                      <tr
                        key={c.chemistId}
                        onClick={() => openEntityInspector(c.chemistId)}
                        className="hover:bg-slate-50/90 cursor-pointer transition group"
                      >
                        <td className="py-3.5 pl-5 pr-3">
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-bold text-slate-900 group-hover:text-indigo-700 transition-colors">
                              {c.chemistName}
                            </span>
                            {isRecent && (
                              <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Recent
                              </span>
                            )}
                          </div>
                          <div className="text-xs text-slate-400 mt-0.5">
                            {c.territoryName}
                            {c.chemistArea && c.chemistArea !== "—" ? ` · ${c.chemistArea}` : ""}
                            {c.chemistPhone ? ` · Ph: ${c.chemistPhone}` : ""}
                          </div>
                          {c.skusPreview && c.skusPreview.length > 0 && (
                            <div className="mt-1 flex flex-wrap gap-1">
                              {c.skusPreview.map((skuName) => (
                                <span
                                  key={skuName}
                                  className="text-[10px] font-medium bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded"
                                >
                                  {skuName}
                                </span>
                              ))}
                              {c.totalInvoicedSkus > c.skusPreview.length && (
                                <span className="text-[10px] font-semibold text-indigo-600 px-1 py-0.5">
                                  +{c.totalInvoicedSkus - c.skusPreview.length} more
                                </span>
                              )}
                            </div>
                          )}
                        </td>

                        <td className="py-3.5 px-3 text-center tabular-nums">
                          <div className="text-sm font-bold text-slate-900">
                            {c.auditedSkusCount}/{c.totalInvoicedSkus}
                          </div>
                          <div className="text-[10px] text-slate-400">
                            {c.unauditedSkusCount > 0 ? `${c.unauditedSkusCount} pending` : "All counted"}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right tabular-nums text-xs">
                          <div className="text-slate-700 font-semibold">
                            {c.totalSuppliedUnits} sup ·{" "}
                            <span className="text-emerald-700 font-bold">{c.totalMovedUnits} sold</span>
                          </div>
                          <div className="text-sm font-bold text-slate-900 mt-0.5">
                            {c.totalLatestLeftoverUnits} <span className="text-[11px] font-normal text-slate-500">left on shelf</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-3">
                          <div className="flex items-center justify-between text-[11px] font-bold mb-1">
                            <span className="text-slate-800">{c.overallSellThroughPct}% moved</span>
                            <span className="text-emerald-700 font-semibold">
                              {currencyCompact(c.estimatedMovedValue ?? 0)} sold
                            </span>
                          </div>
                          <div className="w-full h-2 rounded-full bg-slate-100 overflow-hidden">
                            <div
                              className={`h-full rounded-full ${
                                c.stockOutSkusCount > 0
                                  ? "bg-red-500"
                                  : c.lowStockSkusCount > 0
                                  ? "bg-amber-500"
                                  : "bg-emerald-500"
                              }`}
                              style={{ width: `${Math.min(100, c.overallSellThroughPct)}%` }}
                            />
                          </div>
                          <div className="text-[10px] text-slate-400 mt-1">
                            Shelf capital: {currencyCompact(c.estimatedLeftoverValue ?? 0)}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-center">
                          <div className="flex flex-wrap justify-center gap-1 max-w-[190px] mx-auto">
                            {c.discrepancySkusCount > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800">
                                {c.discrepancySkusCount} discrepancy
                              </span>
                            )}
                            {c.stockOutSkusCount > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700">
                                {c.stockOutSkusCount} out
                              </span>
                            )}
                            {c.lowStockSkusCount > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                                {c.lowStockSkusCount} low
                              </span>
                            )}
                            {(c.slowMovingSkusCount ?? 0) > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700">
                                {c.slowMovingSkusCount} slow
                              </span>
                            )}
                            {c.unauditedSkusCount > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-sky-100 text-sky-800">
                                {c.unauditedSkusCount} unvisited
                              </span>
                            )}
                            {totalAlerts === 0 && c.unauditedSkusCount === 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                                Healthy
                              </span>
                            )}
                            {(c.suggestedReorderUnits ?? 0) > 0 && (
                              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                                Refill +{c.suggestedReorderUnits}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="py-3.5 px-3 text-right text-xs">
                          <div className="font-semibold text-slate-800">
                            {c.lastAuditedByMr || "Unvisited"}
                          </div>
                          <div className="text-[10.5px] text-slate-400">
                            {c.lastAuditedAt ? fmtDateTime(c.lastAuditedAt) : "Awaiting call"}
                          </div>
                        </td>

                        <td className="py-3.5 pr-5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              openEntityInspector(c.chemistId);
                            }}
                            aria-label={`Inspect ${c.chemistName}`}
                            className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 hover:bg-indigo-700 text-white px-3 py-1.5 text-xs font-bold transition-colors shadow-2xs cursor-pointer"
                          >
                            <Eye size={12} />
                            <span>Inspect</span>
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {mergedChemists.length === 0 && (
                    <tr>
                      <td colSpan={7} className="py-14 text-center text-sm text-slate-400">
                        {loading
                          ? "Loading chemist entities…"
                          : "No invoiced chemist entities match your filter."}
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
                        onClick={() =>
                          openEntityInspector(aud.chemistId, `${aud.chemistId}::${aud.productId}`)
                        }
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
                      onClick={() => openEntityInspector(row.chemistId, row.key)}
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
                      onClick={() => openEntityInspector(row.chemistId, row.key)}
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
                      onClick={() => openEntityInspector(row.chemistId, row.key)}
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
                      onClick={() => openEntityInspector(row.chemistId, row.key)}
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
                        setTab("CHEMISTS");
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
                        setTab("CHEMISTS");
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

      {/* Entity Inspection Drawer: Merged Chemist SKUs + Synchronized Timeline Ledger */}
      {inspectedEntity && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label={`Inspect entity ${inspectedEntity.chemistName}`}
        >
          <div className="w-full max-w-3xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950 text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
              <div className="min-w-0">
                <div className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  Admin Entity Inspector · Chemist Stock &amp; Movement
                </div>
                <h3 className="text-lg font-display font-bold mt-0.5 truncate">
                  {inspectedEntity.chemistName}
                </h3>
                <p className="text-xs text-slate-300 mt-0.5 truncate">
                  {inspectedEntity.territoryName}
                  {inspectedEntity.chemistArea && inspectedEntity.chemistArea !== "—"
                    ? ` · ${inspectedEntity.chemistArea}`
                    : ""}
                  {inspectedEntity.chemistPhone ? ` · Ph: ${inspectedEntity.chemistPhone}` : ""}{" "}
                  · Last MR: {inspectedEntity.lastAuditedByMr || "Unvisited"} (
                  {inspectedEntity.lastAuditedAt
                    ? fmtDateTime(inspectedEntity.lastAuditedAt)
                    : "Pending"}
                  )
                </p>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExport("XLSX", inspectedEntity.chemistId)}
                  className="hidden sm:inline-flex items-center gap-1 bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-2.5 py-1.5 rounded-xl text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  title="Download Excel report for this Chemist"
                >
                  <FileSpreadsheet size={12} /> Excel
                </button>
                <button
                  type="button"
                  disabled={exporting}
                  onClick={() => handleExport("HTML", inspectedEntity.chemistId)}
                  className="hidden sm:inline-flex items-center gap-1 bg-white/10 hover:bg-white/20 text-white px-2.5 py-1.5 rounded-xl text-[11px] font-semibold cursor-pointer disabled:opacity-50"
                  title="Download HTML executive brief for this Chemist"
                >
                  <FileCode2 size={12} /> HTML
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setInspectedChemistId(null);
                    setSelectedPairKey(null);
                  }}
                  aria-label="Close entity inspector"
                  className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto flex-1 space-y-5">
              {/* Entity Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">SKUs Audited</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                    {inspectedEntity.auditedSkusCount}/{inspectedEntity.totalInvoicedSkus}
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Supplied</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                    {inspectedEntity.totalSuppliedUnits} units
                  </div>
                </div>
                <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-2.5">
                  <div className="text-[10px] text-emerald-700 font-bold uppercase">Moved</div>
                  <div className="text-sm font-bold text-emerald-900 mt-0.5 tabular-nums">
                    {inspectedEntity.totalMovedUnits} ({currencyCompact(inspectedEntity.estimatedMovedValue ?? 0)})
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Leftover</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                    {inspectedEntity.totalLatestLeftoverUnits} ({currencyCompact(inspectedEntity.estimatedLeftoverValue ?? 0)})
                  </div>
                </div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-2.5">
                  <div className="text-[10px] text-slate-500 font-bold uppercase">Sell-Through</div>
                  <div className="text-sm font-bold text-slate-900 mt-0.5 tabular-nums">
                    {inspectedEntity.overallSellThroughPct}%
                  </div>
                </div>
                <div className="rounded-xl border border-rose-200 bg-rose-50/50 p-2.5">
                  <div className="text-[10px] text-rose-700 font-bold uppercase">Refill Need</div>
                  <div className="text-sm font-bold text-rose-800 mt-0.5 tabular-nums">
                    +{(inspectedEntity.suggestedReorderUnits ?? 0)} units
                  </div>
                </div>
              </div>

              {/* Invoiced Medicines inside this Chemist */}
              <div className="rounded-2xl border border-slate-200 bg-white overflow-hidden">
                <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="text-xs font-bold text-slate-800">
                    Invoiced Medicines at {inspectedEntity.chemistName} ({inspectedEntityFilteredItems.length}/
                    {inspectedEntityAllItems.length})
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="w-48">
                      <ScrollSearchBar
                        value={inspectorSkuSearch}
                        onChange={setInspectorSkuSearch}
                        placeholder="Filter medicine or SKU…"
                        accent="slate"
                      />
                    </div>
                    <select
                      aria-label="Filter entity medicines by status"
                      value={inspectorStatusFilter}
                      onChange={(e) => setInspectorStatusFilter(e.target.value)}
                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-[11px] font-semibold text-slate-700"
                    >
                      <option value="ALL">All Status</option>
                      <option value="STOCK_OUT_REORDER">Stock-Out</option>
                      <option value="LOW_STOCK">Low Stock</option>
                      <option value="COUNT_DISCREPANCY">Discrepancy</option>
                      <option value="SLOW_MOVING">Slow Moving</option>
                      <option value="UNAUDITED">Unaudited</option>
                      <option value="FAST_MOVING">Fast Moving</option>
                      <option value="STEADY">Steady</option>
                    </select>
                  </div>
                </div>

                <div className="max-h-60 overflow-y-auto divide-y divide-slate-100">
                  {inspectedEntityFilteredItems.map((item) => {
                    const meta = STATUS_META[item.movementStatus];
                    const isSelected = activeInspectedPair?.key === item.key;
                    return (
                      <button
                        key={item.key}
                        type="button"
                        onClick={() => {
                          setSelectedPairKey(item.key);
                          setTimelineSearch("");
                        }}
                        className={`w-full px-4 py-2.5 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-2 transition cursor-pointer ${
                          isSelected
                            ? "bg-indigo-50/90 border-l-4 border-l-indigo-600"
                            : "hover:bg-slate-50"
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-bold text-slate-900">{item.productName}</span>
                            <span className="text-[10px] font-mono text-slate-500">{item.sku}</span>
                            <span
                              className={`text-[10px] font-semibold px-2 py-0.5 rounded-full ${meta.badgeClass}`}
                            >
                              {meta.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-slate-500 mt-0.5">
                            Supplied <strong>{item.totalSuppliedUnits}</strong> · Moved{" "}
                            <strong className="text-emerald-700">
                              {item.auditsCount > 0 ? item.cumulativeMovedUnits : "—"}
                            </strong>{" "}
                            · Left <strong>{item.latestLeftoverQty ?? "Pending"}</strong>
                            {item.sellThroughPct !== null ? ` (${item.sellThroughPct}%)` : ""}
                            {item.latestAuditedAt ? ` · Updated ${fmtDateTime(item.latestAuditedAt)}` : ""}
                          </div>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {(item.suggestedReorderQty ?? 0) > 0 && (
                            <span className="text-[10px] font-bold bg-rose-100 text-rose-800 px-2 py-0.5 rounded-lg">
                              Refill +{item.suggestedReorderQty}
                            </span>
                          )}
                          <span
                            className={`text-[10px] font-bold px-2 py-1 rounded-lg border ${
                              isSelected
                                ? "bg-indigo-600 text-white border-indigo-600"
                                : "bg-white text-slate-700 border-slate-200"
                            }`}
                          >
                            {isSelected ? "Inspecting" : `Timeline (${item.timeline.length})`}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {inspectedEntityFilteredItems.length === 0 && (
                    <p className="p-6 text-center text-xs text-slate-400">
                      No medicines match your search in this chemist.
                    </p>
                  )}
                </div>
              </div>

              {/* Synchronized Chronological Ledger for Active SKU */}
              {activeInspectedPair && (
                <div className="space-y-3 pt-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                      Audit &amp; Invoice Ledger — {activeInspectedPair.productName} ({activeInspectedPair.sku})
                    </h4>
                    <span className="text-[11px] font-semibold text-slate-500">
                      {activeInspectedPair.dailyMoveRate !== null
                        ? `${activeInspectedPair.dailyMoveRate}/day · ~${activeInspectedPair.estimatedDaysLeft ?? 0}d left`
                        : "Awaiting first audit"}
                    </span>
                  </div>

                  {activeInspectedPair.priorityReason && (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-semibold text-amber-950">
                      Admin Insight: {activeInspectedPair.priorityReason}
                    </div>
                  )}

                  <ScrollSearchBar
                    value={timelineSearch}
                    onChange={setTimelineSearch}
                    placeholder="Filter invoices or MR audits…"
                    matchedCount={drawerTimeline.length}
                    totalCount={activeInspectedPair.timeline.length}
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
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
