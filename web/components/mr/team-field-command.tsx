"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowDownUp,
  Award,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  Clock,
  Download,
  Eye,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Filter,
  LayoutGrid,
  MapPin,
  Navigation,
  Printer,
  Radio,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Square,
  Table2,
  Users,
} from "lucide-react";
import type {
  PeriodBounds,
  TeamCommandPreset,
  TeamCommandRow,
  TeamCommandSummary,
} from "@/lib/team-command-logic";
import type { TeamCommandFilterOptions } from "@/services/team-command.service";
import {
  downloadTeamCommandReport,
  TeamCommandReportModal,
} from "@/components/mr/team-command-report-modal";
import { MrFieldExportModal } from "@/components/mr/mr-field-export-modal";
import { TeamRepInspectDrawer } from "@/components/mr/team-rep-inspect-drawer";

export interface TeamFallbackRep {
  id: string;
  employeeId?: string;
  firstName: string;
  lastName: string;
  territories?: string[];
  isActive?: boolean;
}

export interface TeamFieldCommandProps {
  team: TeamCommandRow[];
  summary: TeamCommandSummary | null;
  period: PeriodBounds | null;
  filterOptions: TeamCommandFilterOptions | null;
  fallbackReps: TeamFallbackRep[];
  summaryOnly: boolean;
  loading: boolean;
  lastRefresh: Date | null;
  preset: TeamCommandPreset;
  startDate: string;
  endDate: string;
  managerId: string;
  territoryId: string;
  onChangePreset: (preset: TeamCommandPreset) => void;
  onChangeDateRange: (startDate: string, endDate: string) => void;
  onChangeManagerId: (managerId: string) => void;
  onChangeTerritoryId: (territoryId: string) => void;
  onRefresh: () => void;
  onSelectRep: (employeeId: string) => void;
}

function currencyCompact(v: number): string {
  const num = Number(v) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2).replace(/\.00$/, "")}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(num);
}

function timeStr(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
}

function GpsStatusPill({ status }: { status: TeamCommandRow["gpsStatus"] }) {
  const badge: Record<TeamCommandRow["gpsStatus"], { bg: string; label: string }> = {
    ACTIVE: { bg: "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200", label: "Active" },
    STALE: { bg: "bg-amber-50 text-amber-700 ring-1 ring-amber-200", label: "Stale" },
    MOCKED: { bg: "bg-red-50 text-red-700 ring-1 ring-red-200", label: "Mocked!" },
    NO_SIGNAL: { bg: "bg-slate-100 text-slate-500", label: "No Signal" },
  };
  const cfg = badge[status] ?? badge.NO_SIGNAL;
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${cfg.bg}`}>
      {status === "MOCKED" && <AlertTriangle size={11} />}
      {cfg.label}
    </span>
  );
}

export function TeamFieldCommand({
  team,
  summary,
  period,
  filterOptions,
  fallbackReps,
  summaryOnly,
  loading,
  lastRefresh,
  preset,
  startDate,
  endDate,
  managerId,
  territoryId,
  onChangePreset,
  onChangeDateRange,
  onChangeManagerId,
  onChangeTerritoryId,
  onRefresh,
  onSelectRep,
}: TeamFieldCommandProps) {
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "ALL" | "ACTIVE" | "OUT" | "NOT_IN" | "GPS_ALERT"
  >("ALL");
  const [viewMode, setViewMode] = useState<"TABLE" | "CARDS" | "DISCIPLINE">("TABLE");
  const [sortBy, setSortBy] = useState<
    "NAME" | "SALES" | "CALLS" | "COLLECTION" | "TARGET_PCT" | "DISTANCE" | "GPS"
  >("SALES");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [autoRefresh, setAutoRefresh] = useState(false);

  const [quickDownloadOpen, setQuickDownloadOpen] = useState(false);
  const [quickDownloading, setQuickDownloading] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [salesExportOpen, setSalesExportOpen] = useState(false);
  const [singleRepExportId, setSingleRepExportId] = useState<string | null>(null);
  const [inspectRep, setInspectRep] = useState<TeamCommandRow | null>(null);
  const downloadMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!autoRefresh || summaryOnly) return;
    const timer = setInterval(() => {
      onRefresh();
    }, 60_000);
    return () => clearInterval(timer);
  }, [autoRefresh, summaryOnly, onRefresh]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (
        downloadMenuRef.current &&
        !downloadMenuRef.current.contains(e.target as Node)
      ) {
        setQuickDownloadOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  const effectiveRows: TeamCommandRow[] = useMemo(() => {
    if (!summaryOnly && team.length > 0) return team;
    if (team.length > 0) return team;
    return fallbackReps
      .filter((r) => Boolean(r.employeeId))
      .map((r) => ({
        employeeId: r.employeeId!,
        name: `${r.firstName} ${r.lastName}`.trim(),
        territory: r.territories?.join(", ") || "Assigned Territory",
        checkedIn: false,
        checkInTime: null,
        checkedOut: false,
        callsToday: 0,
        salesToday: 0,
        collectionToday: 0,
        gpsStatus: "NO_SIGNAL" as const,
        phone: "",
        isActive: r.isActive ?? true,
        isLocked: false,
        managerId: null,
        managerName: "—",
        territoryIds: [],
        territories: r.territories ?? [],
        attendanceStatus: "NOT_IN" as const,
        checkOutTime: null,
        presentDays: 0,
        leaveDays: 0,
        attendanceRatePct: 0,
        shiftMinutes: 0,
        gpsCritical: true,
        lastFixAt: null,
        minutesSinceLastFix: null,
        lastLatitude: null,
        lastLongitude: null,
        distanceKm: 0,
        pingCount: 0,
        mockedPingCount: 0,
        doctorCalls: 0,
        chemistCalls: 0,
        hospitalCalls: 0,
        uniqueDoctors: 0,
        uniqueChemists: 0,
        totalBoxesPlaced: 0,
        avgCqsScore: null,
        avgCallDurationMinutes: null,
        anomalyCount: 0,
        pendingAnomalyReviews: 0,
        ordersCount: 0,
        billedUnits: 0,
        freeUnits: 0,
        grossSales: 0,
        netSales: 0,
        invoicedSales: 0,
        collectionsCount: 0,
        periodTarget: 0,
        fullTarget: 0,
        targetAchievementPct: 0,
        expenseClaimed: 0,
        expenseApproved: 0,
        expensePendingAmount: 0,
        expensePendingCount: 0,
        expenseRejectedCount: 0,
        tourPlanStatus: null,
        plannedStops: 0,
        completedPlannedStops: 0,
        tourCompliancePct: null,
      }));
  }, [team, fallbackReps, summaryOnly]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matched = effectiveRows.filter((m) => {
      if (statusFilter === "ACTIVE" && !m.checkedIn) return false;
      if (statusFilter === "OUT" && !m.checkedOut) return false;
      if (
        statusFilter === "NOT_IN" &&
        m.attendanceStatus !== "NOT_IN" &&
        m.attendanceStatus !== "ABSENT"
      ) {
        return false;
      }
      if (statusFilter === "GPS_ALERT" && m.gpsStatus === "ACTIVE") return false;
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.territory.toLowerCase().includes(q) ||
        m.managerName.toLowerCase().includes(q)
      );
    });

    const dir = sortDir === "asc" ? 1 : -1;
    return [...matched].sort((a, b) => {
      switch (sortBy) {
        case "NAME":
          return a.name.localeCompare(b.name) * dir;
        case "CALLS":
          return (a.callsToday - b.callsToday) * dir || a.name.localeCompare(b.name);
        case "COLLECTION":
          return (
            (a.collectionToday - b.collectionToday) * dir ||
            a.name.localeCompare(b.name)
          );
        case "TARGET_PCT":
          return (
            (a.targetAchievementPct - b.targetAchievementPct) * dir ||
            a.name.localeCompare(b.name)
          );
        case "DISTANCE":
          return (a.distanceKm - b.distanceKm) * dir || a.name.localeCompare(b.name);
        case "GPS":
          return a.gpsStatus.localeCompare(b.gpsStatus) * dir || a.name.localeCompare(b.name);
        case "SALES":
        default:
          return (a.netSales - b.netSales) * dir || a.name.localeCompare(b.name);
      }
    });
  }, [effectiveRows, search, statusFilter, sortBy, sortDir]);

  const checkedInCount =
    summary?.checkedInCount ?? effectiveRows.filter((t) => t.checkedIn).length;
  const totalCalls =
    summary?.totalCalls ?? effectiveRows.reduce((s, t) => s + t.callsToday, 0);
  const totalSales =
    summary?.netSales ?? effectiveRows.reduce((s, t) => s + t.salesToday, 0);
  const totalCollection =
    summary?.totalCollections ?? effectiveRows.reduce((s, t) => s + t.collectionToday, 0);
  const gpsAlerts =
    summary?.gpsAlertCount ?? effectiveRows.filter((t) => t.gpsStatus !== "ACTIVE").length;

  const topPerformer = useMemo(() => {
    if (effectiveRows.length === 0) return null;
    return [...effectiveRows].sort(
      (a, b) => b.netSales - a.netSales || b.callsToday - a.callsToday
    )[0];
  }, [effectiveRows]);

  const handleSort = (
    col: "NAME" | "SALES" | "CALLS" | "COLLECTION" | "TARGET_PCT" | "DISTANCE" | "GPS"
  ) => {
    if (sortBy === col) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(col);
      setSortDir(col === "NAME" ? "asc" : "desc");
    }
  };

  const toggleSelectRow = (employeeId: string) => {
    setSelectedIds((prev) =>
      prev.includes(employeeId)
        ? prev.filter((id) => id !== employeeId)
        : [...prev, employeeId]
    );
  };

  const toggleSelectVisible = () => {
    const visibleIds = filtered.map((r) => r.employeeId);
    const allVisibleSelected =
      visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allVisibleSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => [...new Set([...prev, ...visibleIds])]);
    }
  };

  const handleQuickDownload = async (
    format: "XLSX" | "CSV" | "HTML" | "PRINT" | "JSON"
  ) => {
    setQuickDownloadOpen(false);
    setQuickError(null);
    setQuickDownloading(true);
    try {
      await downloadTeamCommandReport({
        preset,
        startDate: preset === "CUSTOM" ? startDate : undefined,
        endDate: preset === "CUSTOM" ? endDate : undefined,
        managerId: managerId || undefined,
        territoryIds: territoryId ? [territoryId] : undefined,
        employeeIds: selectedIds.length > 0 ? selectedIds : undefined,
        statusFilter: selectedIds.length === 0 ? statusFilter : "ALL",
        search: selectedIds.length === 0 ? search : "",
        sections: [
          "EXEC_SUMMARY",
          "ATTENDANCE",
          "GPS_TELEMETRY",
          "CALLS_COVERAGE",
          "SALES_TARGETS",
          "COLLECTIONS_EXPENSES",
          "TOUR_ANOMALIES",
          "TERRITORY_ROLLUP",
        ],
        format,
        sortBy,
        sortDir,
      });
    } catch (err: any) {
      setQuickError(
        err?.response?.data?.error?.message ||
          err?.message ||
          "Export failed. Please try again."
      );
    } finally {
      setQuickDownloading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50/60 pb-24 lg:pb-12">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-6">
        {/* Command Hero Header */}
        <div className="relative rounded-3xl bg-gradient-to-br from-slate-900 via-slate-900 to-slate-800 p-6 sm:p-8 shadow-xl">
          <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-3xl">
            <div className="absolute -right-16 -top-16 h-64 w-64 rounded-full bg-emerald-500/10 blur-3xl" />
            <div className="absolute right-24 -bottom-16 h-56 w-56 rounded-full bg-indigo-500/10 blur-3xl" />
          </div>

          <div className="relative space-y-5">
            <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
              <div>
                <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 border border-emerald-500/25 px-3 py-1 text-[11px] font-semibold text-emerald-300 mb-3">
                  <Radio size={12} className={autoRefresh ? "animate-pulse" : ""} />
                  Live Field Activity · {effectiveRows.length} Active Reps
                  {period ? ` · ${period.label}` : ""}
                </div>
                <h1 className="text-white text-xl sm:text-2xl font-display font-bold tracking-tight">
                  Team Field Command
                </h1>
                <p className="text-slate-400 text-sm mt-1">
                  {summaryOnly
                    ? "Select any Medical Representative below to inspect live calls, orders, GPS tracking & collections"
                    : "Hierarchy-scoped command center for attendance, GPS discipline, calls, net PTR sales & selective reports"}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {lastRefresh && (
                  <span className="text-xs text-slate-400 hidden sm:inline">
                    Synced{" "}
                    {lastRefresh.toLocaleTimeString("en-IN", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}

                {!summaryOnly && (
                  <button
                    type="button"
                    onClick={() => setAutoRefresh((v) => !v)}
                    className={`rounded-xl px-3 py-2 text-xs font-semibold border transition flex items-center gap-1.5 cursor-pointer ${
                      autoRefresh
                        ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                        : "bg-white/10 border-white/10 text-slate-300 hover:bg-white/15"
                    }`}
                  >
                    <Activity size={13} />
                    {autoRefresh ? "Live 60s ON" : "Auto-Sync OFF"}
                  </button>
                )}

                <button
                  type="button"
                  onClick={onRefresh}
                  disabled={loading}
                  className="bg-white/10 hover:bg-white/20 text-white border border-white/10 rounded-xl px-3.5 py-2 text-xs font-semibold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw size={13} className={loading ? "animate-spin" : ""} />
                  {loading ? "Refreshing…" : "Refresh"}
                </button>

                {!summaryOnly && (
                  <>
                    <button
                      type="button"
                      onClick={() => setSalesExportOpen(true)}
                      className="bg-teal-500 hover:bg-teal-400 text-slate-950 rounded-xl px-3.5 py-2 text-xs font-bold shadow-lg shadow-teal-500/20 transition flex items-center gap-1.5 cursor-pointer"
                      title="Download Our Medicines / PCD / Both / Complete Report (No Profit or Purchase)"
                    >
                      <FileSpreadsheet size={13} />
                      {selectedIds.length > 0
                        ? `Sales / PCD Export (${selectedIds.length})`
                        : "Sales / PCD Export"}
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setSingleRepExportId(null);
                        setReportModalOpen(true);
                      }}
                      className="bg-indigo-500 hover:bg-indigo-400 text-white rounded-xl px-3.5 py-2 text-xs font-bold shadow-lg shadow-indigo-500/25 transition flex items-center gap-1.5 cursor-pointer"
                    >
                      <SlidersHorizontal size={13} />
                      Selective Report Builder
                    </button>

                    <div className="relative" ref={downloadMenuRef}>
                      <div className="inline-flex rounded-xl overflow-hidden shadow-lg shadow-emerald-500/20">
                        <button
                          type="button"
                          disabled={quickDownloading}
                          onClick={() => handleQuickDownload("XLSX")}
                          className="bg-emerald-500 hover:bg-emerald-400 text-slate-950 px-3.5 py-2 text-xs font-bold transition flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <Download size={13} />
                          {quickDownloading
                            ? "Exporting…"
                            : selectedIds.length > 0
                            ? `Excel (${selectedIds.length})`
                            : "Download Excel"}
                        </button>
                        <button
                          type="button"
                          aria-label="More download formats"
                          aria-expanded={quickDownloadOpen}
                          onClick={() => setQuickDownloadOpen((o) => !o)}
                          className="bg-emerald-600 hover:bg-emerald-400 text-slate-950 px-2 py-2 border-l border-emerald-400/50 transition cursor-pointer flex items-center"
                        >
                          <ChevronDown size={13} />
                        </button>
                      </div>

                      {quickDownloadOpen && (
                        <div
                          role="menu"
                          className="absolute right-0 mt-2 w-60 rounded-2xl bg-white text-slate-900 shadow-2xl border border-slate-200 py-1.5 z-50"
                        >
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleQuickDownload("XLSX")}
                            className="w-full px-3.5 py-2 text-left text-xs hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileSpreadsheet size={15} className="text-emerald-600 shrink-0" />
                            <div>
                              <div className="font-bold">Excel Pack (.xlsx)</div>
                              <div className="text-[10px] text-slate-500">Multi-sheet + formulas + watermark</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleQuickDownload("CSV")}
                            className="w-full px-3.5 py-2 text-left text-xs hover:bg-sky-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileText size={15} className="text-sky-600 shrink-0" />
                            <div>
                              <div className="font-bold">CSV Spreadsheet (.csv)</div>
                              <div className="text-[10px] text-slate-500">Section-structured + watermark</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleQuickDownload("HTML")}
                            className="w-full px-3.5 py-2 text-left text-xs hover:bg-indigo-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileCode2 size={15} className="text-indigo-600 shrink-0" />
                            <div>
                              <div className="font-bold">HTML Report (.html)</div>
                              <div className="text-[10px] text-slate-500">Executive standalone dossier</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleQuickDownload("JSON")}
                            className="w-full px-3.5 py-2 text-left text-xs hover:bg-amber-50 flex items-center gap-2.5 cursor-pointer"
                          >
                            <FileJson size={15} className="text-amber-600 shrink-0" />
                            <div>
                              <div className="font-bold">JSON Snapshot (.json)</div>
                              <div className="text-[10px] text-slate-500">Structured audit export</div>
                            </div>
                          </button>
                          <div className="my-1 border-t border-slate-100" />
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => handleQuickDownload("PRINT")}
                            className="w-full px-3.5 py-2 text-left text-xs hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                          >
                            <Printer size={15} className="text-slate-700 shrink-0" />
                            <div>
                              <div className="font-bold">Print / Save PDF</div>
                              <div className="text-[10px] text-slate-500">Landscape watermarked layout</div>
                            </div>
                          </button>
                        </div>
                      )}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Period + Hierarchy Filter Strip */}
            {!summaryOnly && (
              <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-white/10">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { key: "TODAY", label: "Today" },
                      { key: "YESTERDAY", label: "Yesterday" },
                      { key: "7D", label: "Last 7D" },
                      { key: "MTD", label: "MTD" },
                      { key: "CUSTOM", label: "Custom" },
                    ] as const
                  ).map((p) => (
                    <button
                      key={p.key}
                      type="button"
                      onClick={() => onChangePreset(p.key)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        preset === p.key
                          ? "bg-white text-slate-900 shadow-xs"
                          : "bg-white/10 text-slate-300 hover:bg-white/15"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}

                  {preset === "CUSTOM" && (
                    <div className="flex items-center gap-1.5 ml-1">
                      <input
                        type="date"
                        aria-label="Custom start date"
                        value={startDate}
                        onChange={(e) => onChangeDateRange(e.target.value, endDate)}
                        className="rounded-lg bg-slate-800 border border-white/15 text-white text-xs px-2.5 py-1.5"
                      />
                      <span className="text-slate-400 text-xs">–</span>
                      <input
                        type="date"
                        aria-label="Custom end date"
                        value={endDate}
                        onChange={(e) => onChangeDateRange(startDate, e.target.value)}
                        className="rounded-lg bg-slate-800 border border-white/15 text-white text-xs px-2.5 py-1.5"
                      />
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {filterOptions && filterOptions.managers.length > 0 && (
                    <select
                      aria-label="Filter by reporting manager"
                      value={managerId}
                      onChange={(e) => onChangeManagerId(e.target.value)}
                      className="rounded-xl bg-slate-800/90 border border-white/15 text-slate-100 text-xs px-3 py-1.5 focus:outline-none"
                    >
                      <option value="">All Managers</option>
                      {filterOptions.managers.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name} ({m.role})
                        </option>
                      ))}
                    </select>
                  )}

                  {filterOptions && filterOptions.territories.length > 0 && (
                    <select
                      aria-label="Filter by territory"
                      value={territoryId}
                      onChange={(e) => onChangeTerritoryId(e.target.value)}
                      className="rounded-xl bg-slate-800/90 border border-white/15 text-slate-100 text-xs px-3 py-1.5 focus:outline-none"
                    >
                      <option value="">All Territories</option>
                      {filterOptions.territories.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.region})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              </div>
            )}

            {/* 6 Interactive Command KPI Cards */}
            {!summaryOnly && (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-4 border-t border-white/10">
                <button
                  type="button"
                  onClick={() =>
                    setStatusFilter((s) => (s === "ACTIVE" ? "ALL" : "ACTIVE"))
                  }
                  className={`rounded-2xl p-3 text-left transition cursor-pointer border ${
                    statusFilter === "ACTIVE"
                      ? "bg-white/15 border-emerald-400/50"
                      : "bg-white/5 border-white/10 hover:bg-white/10"
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-400">Active In Field</p>
                  <p className="text-lg font-display font-bold text-emerald-400 mt-0.5 tabular-nums">
                    {checkedInCount}/{effectiveRows.length}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {summary?.checkedOutCount ?? 0} out · {summary?.onLeaveCount ?? 0} leave
                  </p>
                </button>

                <div className="rounded-2xl p-3 bg-white/5 border border-white/10">
                  <p className="text-[11px] font-medium text-slate-400">Calls (Doc / Chem)</p>
                  <p className="text-lg font-display font-bold text-sky-400 mt-0.5 tabular-nums">
                    {totalCalls}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {summary?.doctorCalls ?? 0}D / {summary?.chemistCalls ?? 0}C · CQS {summary?.avgCqsScore ?? "—"}
                  </p>
                </div>

                <div className="rounded-2xl p-3 bg-white/5 border border-white/10">
                  <p className="text-[11px] font-medium text-slate-400">Net Sales (Ex-GST)</p>
                  <p className="text-lg font-display font-bold text-emerald-400 mt-0.5 tabular-nums">
                    {currencyCompact(totalSales)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {summary ? `${summary.teamTargetAchievementPct}% of ${currencyCompact(summary.totalPeriodTarget)}` : `${effectiveRows.reduce((s, r) => s + r.ordersCount, 0)} orders`}
                  </p>
                </div>

                <div className="rounded-2xl p-3 bg-white/5 border border-white/10">
                  <p className="text-[11px] font-medium text-slate-400">Collections</p>
                  <p className="text-lg font-display font-bold text-teal-400 mt-0.5 tabular-nums">
                    {currencyCompact(totalCollection)}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    Exp: {currencyCompact(summary?.expenseClaimed ?? 0)} ({summary?.expensePendingCount ?? 0} pend)
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() =>
                    setStatusFilter((s) => (s === "GPS_ALERT" ? "ALL" : "GPS_ALERT"))
                  }
                  className={`rounded-2xl p-3 text-left transition cursor-pointer border ${
                    statusFilter === "GPS_ALERT"
                      ? "bg-white/15 border-amber-400/50"
                      : "bg-white/5 border-white/10 hover:bg-white/10"
                  }`}
                >
                  <p className="text-[11px] font-medium text-slate-400">Route &amp; GPS Alerts</p>
                  <p
                    className={`text-lg font-display font-bold mt-0.5 tabular-nums ${
                      gpsAlerts > 0 ? "text-amber-400" : "text-slate-300"
                    }`}
                  >
                    {gpsAlerts} Alerts
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {(summary?.totalDistanceKm ?? 0).toFixed(1)} km · {summary?.mockedGpsCount ?? 0} mocked
                  </p>
                </button>

                <div className="rounded-2xl p-3 bg-white/5 border border-white/10">
                  <p className="text-[11px] font-medium text-slate-400">Tour &amp; Anomalies</p>
                  <p className="text-lg font-display font-bold text-indigo-300 mt-0.5 tabular-nums">
                    {summary?.tourCompliancePct !== null && summary?.tourCompliancePct !== undefined
                      ? `${summary.tourCompliancePct}%`
                      : "—"}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                    {summary?.totalAnomalies ?? 0} anomalies ({summary?.pendingAnomalyReviews ?? 0} pending)
                  </p>
                </div>
              </div>
            )}

            {/* Top Performer & Critical Alert Banner */}
            {!summaryOnly && (topPerformer?.netSales || (summary?.mockedGpsCount ?? 0) > 0) ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-300 pt-1">
                {topPerformer && topPerformer.netSales > 0 && (
                  <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/10 border border-amber-400/20 px-3 py-1 text-amber-200">
                    <Award size={13} className="text-amber-400" />
                    <span>
                      Period Leader: <strong>{topPerformer.name}</strong> ({currencyCompact(topPerformer.netSales)} · {topPerformer.callsToday} calls)
                    </span>
                  </div>
                )}
                {(summary?.mockedGpsCount ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setStatusFilter("GPS_ALERT")}
                    className="inline-flex items-center gap-1.5 rounded-full bg-red-500/20 border border-red-400/30 px-3 py-1 text-red-200 hover:bg-red-500/30 transition cursor-pointer"
                  >
                    <AlertTriangle size={13} />
                    <strong>{summary?.mockedGpsCount} Mocked GPS Alert</strong> — Click to isolate
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </div>

        {quickError && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-700">
            {quickError}
          </div>
        )}

        {/* Roster Card Container */}
        <div className="bg-white rounded-3xl border border-slate-200/80 shadow-sm overflow-hidden">
          {/* Toolbar */}
          <div className="p-4 sm:p-5 border-b border-slate-100 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search MR or territory…"
                className="w-full bg-slate-50 border border-slate-200 rounded-xl pl-10 pr-4 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!summaryOnly && (
                <div className="inline-flex rounded-xl bg-slate-100 p-0.5 flex-wrap">
                  {[
                    { key: "ALL", label: "All" },
                    { key: "ACTIVE", label: "Active" },
                    { key: "OUT", label: "Out" },
                    { key: "NOT_IN", label: "Not In" },
                    { key: "GPS_ALERT", label: "GPS Alert" },
                  ].map((f) => (
                    <button
                      key={f.key}
                      type="button"
                      onClick={() => setStatusFilter(f.key as typeof statusFilter)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                        statusFilter === f.key
                          ? "bg-white text-slate-900 shadow-xs"
                          : "text-slate-500 hover:text-slate-700"
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}

              {!summaryOnly && (
                <div className="inline-flex rounded-xl bg-slate-100 p-0.5">
                  <button
                    type="button"
                    onClick={() => setViewMode("TABLE")}
                    title="Command Table"
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                      viewMode === "TABLE" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                    }`}
                  >
                    <Table2 size={13} /> Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("CARDS")}
                    title="Performance Cards"
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                      viewMode === "CARDS" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                    }`}
                  >
                    <LayoutGrid size={13} /> Cards
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode("DISCIPLINE")}
                    title="GPS & Field Discipline Focus"
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                      viewMode === "DISCIPLINE" ? "bg-white text-slate-900 shadow-xs" : "text-slate-500"
                    }`}
                  >
                    <Navigation size={13} /> GPS &amp; Tour
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Multi-Select Batch Action Strip */}
          {!summaryOnly && selectedIds.length > 0 && (
            <div className="bg-indigo-50 border-b border-indigo-100 px-5 py-2.5 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-semibold text-indigo-900">
                {selectedIds.length} MR{selectedIds.length === 1 ? "" : "s"} selected for custom report
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs font-semibold text-indigo-700 hover:underline cursor-pointer"
                >
                  Clear Selection
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setSingleRepExportId(null);
                    setReportModalOpen(true);
                  }}
                  className="px-3 py-1 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
                >
                  <SlidersHorizontal size={12} />
                  Build Selective Report ({selectedIds.length})
                </button>
              </div>
            </div>
          )}

          {/* Content Modes */}
          {filtered.length === 0 ? (
            <div className="text-center py-14 px-4">
              <Users size={36} className="mx-auto text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-500">
                {loading
                  ? "Loading live team activity…"
                  : effectiveRows.length === 0
                  ? "No Medical Representatives assigned inside your reporting scope."
                  : "No Medical Representatives match your current filter."}
              </p>
              {(search || statusFilter !== "ALL" || managerId || territoryId) && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    setStatusFilter("ALL");
                    onChangeManagerId("");
                    onChangeTerritoryId("");
                  }}
                  className="mt-3 text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Filter size={12} /> Reset all filters
                </button>
              )}
            </div>
          ) : viewMode === "CARDS" && !summaryOnly ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 p-5">
              {filtered.map((m) => {
                const isSelected = selectedIds.includes(m.employeeId);
                return (
                  <div
                    key={m.employeeId}
                    className={`rounded-2xl border p-4 transition flex flex-col justify-between gap-3 ${
                      isSelected
                        ? "border-indigo-400 bg-indigo-50/30 ring-1 ring-indigo-400/30"
                        : "border-slate-200 bg-white hover:shadow-md"
                    }`}
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2.5 min-w-0">
                          <button
                            type="button"
                            onClick={() => toggleSelectRow(m.employeeId)}
                            aria-label={`Select ${m.name}`}
                            className="text-slate-400 hover:text-indigo-600 cursor-pointer shrink-0"
                          >
                            {isSelected ? (
                              <CheckSquare size={16} className="text-indigo-600" />
                            ) : (
                              <Square size={16} />
                            )}
                          </button>
                          <div className="min-w-0">
                            <button
                              type="button"
                              onClick={() => onSelectRep(m.employeeId)}
                              className="text-sm font-bold text-slate-900 hover:text-indigo-600 truncate block text-left cursor-pointer"
                            >
                              {m.name}
                            </button>
                            <p className="text-[11px] text-slate-500 truncate">{m.territory}</p>
                          </div>
                        </div>
                        <GpsStatusPill status={m.gpsStatus} />
                      </div>

                      <div className="grid grid-cols-3 gap-2 mt-3.5 text-center">
                        <div className="rounded-xl bg-slate-50 p-2">
                          <div className="text-[10px] text-slate-400">Calls (D/C)</div>
                          <div className="text-xs font-bold text-slate-900">
                            {m.callsToday} ({m.doctorCalls}/{m.chemistCalls})
                          </div>
                        </div>
                        <div className="rounded-xl bg-emerald-50/70 p-2">
                          <div className="text-[10px] text-emerald-700">Net Sales</div>
                          <div className="text-xs font-bold text-emerald-900">
                            {currencyCompact(m.netSales)}
                          </div>
                        </div>
                        <div className="rounded-xl bg-slate-50 p-2">
                          <div className="text-[10px] text-slate-400">Target %</div>
                          <div className="text-xs font-bold text-slate-900">
                            {m.targetAchievementPct.toFixed(0)}%
                          </div>
                        </div>
                      </div>

                      <div className="mt-2.5 flex items-center justify-between text-[11px] text-slate-500">
                        <span>Coll: {currencyCompact(m.collectionToday)}</span>
                        <span>Dist: {m.distanceKm.toFixed(1)} km</span>
                        <span>
                          Tour: {m.tourCompliancePct !== null ? `${m.tourCompliancePct}%` : "—"}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => setInspectRep(m)}
                        className="text-xs font-semibold text-slate-600 hover:text-slate-900 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Eye size={13} /> Inspect
                      </button>
                      <button
                        type="button"
                        onClick={() => onSelectRep(m.employeeId)}
                        className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                      >
                        Open Dashboard →
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <>
              {/* Desktop Table (Command View or GPS & Discipline Focus) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full">
                  <thead>
                    <tr className="border-b border-slate-100 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                      {!summaryOnly && (
                        <th className="py-3 pl-4 pr-2 w-9 text-left">
                          <button
                            type="button"
                            onClick={toggleSelectVisible}
                            aria-label="Select all visible MRs"
                            className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                          >
                            {filtered.length > 0 &&
                            filtered.every((r) => selectedIds.includes(r.employeeId)) ? (
                              <CheckSquare size={15} className="text-indigo-600" />
                            ) : (
                              <Square size={15} />
                            )}
                          </button>
                        </th>
                      )}
                      <th className="py-3 pl-3 pr-3 text-left">
                        <button
                          type="button"
                          onClick={() => handleSort("NAME")}
                          className="inline-flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                        >
                          Medical Representative <ArrowDownUp size={11} />
                        </button>
                      </th>
                      {!summaryOnly && (
                        <>
                          <th className="py-3 px-3 text-left">Shift &amp; Check-In</th>
                          {viewMode === "DISCIPLINE" ? (
                            <>
                              <th className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleSort("DISTANCE")}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                                >
                                  Distance <ArrowDownUp size={11} />
                                </button>
                              </th>
                              <th className="py-3 px-3 text-center">Last Ping / Coords</th>
                              <th className="py-3 px-3 text-center">Tour Plan</th>
                              <th className="py-3 px-3 text-center">Anomalies</th>
                            </>
                          ) : (
                            <>
                              <th className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleSort("CALLS")}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                                >
                                  Calls (D/C) <ArrowDownUp size={11} />
                                </button>
                              </th>
                              <th className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleSort("SALES")}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                                >
                                  Net Sales / Target <ArrowDownUp size={11} />
                                </button>
                              </th>
                              <th className="py-3 px-3 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleSort("COLLECTION")}
                                  className="inline-flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                                >
                                  Collections <ArrowDownUp size={11} />
                                </button>
                              </th>
                            </>
                          )}
                          <th className="py-3 px-3 text-center">
                            <button
                              type="button"
                              onClick={() => handleSort("GPS")}
                              className="inline-flex items-center gap-1 hover:text-slate-700 cursor-pointer"
                            >
                              GPS <ArrowDownUp size={11} />
                            </button>
                          </th>
                        </>
                      )}
                      <th className="py-3 pr-5 pl-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filtered.map((m) => {
                      const isSelected = selectedIds.includes(m.employeeId);
                      return (
                        <tr
                          key={m.employeeId}
                          onClick={() => onSelectRep(m.employeeId)}
                          className={`transition cursor-pointer group ${
                            isSelected ? "bg-indigo-50/40 hover:bg-indigo-50/70" : "hover:bg-slate-50/80"
                          }`}
                        >
                          {!summaryOnly && (
                            <td
                              className="py-3.5 pl-4 pr-2"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectRow(m.employeeId);
                              }}
                            >
                              <button
                                type="button"
                                aria-label={`Select ${m.name}`}
                                className="text-slate-400 hover:text-indigo-600 cursor-pointer"
                              >
                                {isSelected ? (
                                  <CheckSquare size={15} className="text-indigo-600" />
                                ) : (
                                  <Square size={15} />
                                )}
                              </button>
                            </td>
                          )}

                          <td className="py-3.5 pl-3 pr-3">
                            <div className="flex items-center gap-3">
                              <div className="h-9 w-9 rounded-xl bg-slate-900 text-white text-xs font-bold flex items-center justify-center shrink-0">
                                {m.name
                                  .split(" ")
                                  .map((p) => p[0])
                                  .slice(0, 2)
                                  .join("")}
                              </div>
                              <div>
                                <p className="text-sm font-semibold text-slate-900 group-hover:text-emerald-700 transition">
                                  {m.name}
                                </p>
                                <p className="text-xs text-slate-400 flex items-center gap-1">
                                  <MapPin size={10} /> {m.territory}
                                  {m.managerName && m.managerName !== "Top Level" && (
                                    <span className="text-slate-300"> · {m.managerName}</span>
                                  )}
                                </p>
                              </div>
                            </div>
                          </td>

                          {!summaryOnly && (
                            <>
                              <td className="py-3.5 px-3">
                                {m.checkedIn ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-0.5 text-xs font-semibold">
                                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse" />
                                    Active · {timeStr(m.checkInTime)}
                                  </span>
                                ) : m.checkedOut || m.attendanceStatus === "CHECKED_OUT" ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 text-slate-600 px-2.5 py-0.5 text-xs font-semibold">
                                    <CheckCircle2 size={11} /> Out ({m.presentDays}d)
                                  </span>
                                ) : m.attendanceStatus === "ON_LEAVE" ? (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-indigo-50 text-indigo-700 px-2.5 py-0.5 text-xs font-semibold">
                                    On Leave
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 text-amber-700 px-2.5 py-0.5 text-xs font-semibold">
                                    <Clock size={11} /> Not Checked In
                                  </span>
                                )}
                              </td>

                              {viewMode === "DISCIPLINE" ? (
                                <>
                                  <td className="py-3.5 px-3 text-right">
                                    <div className="text-sm font-semibold text-slate-900 tabular-nums">
                                      {m.distanceKm.toFixed(1)} km
                                    </div>
                                    <div className="text-[10.5px] text-slate-400">
                                      {m.pingCount} pings
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3 text-center text-xs text-slate-600">
                                    <div>
                                      {m.minutesSinceLastFix !== null
                                        ? `${m.minutesSinceLastFix}m ago`
                                        : "No Fix"}
                                    </div>
                                    {m.mockedPingCount > 0 && (
                                      <div className="text-[10px] font-bold text-red-600">
                                        {m.mockedPingCount} spoofed
                                      </div>
                                    )}
                                  </td>
                                  <td className="py-3.5 px-3 text-center">
                                    <div className="text-xs font-bold text-slate-900">
                                      {m.tourCompliancePct !== null
                                        ? `${m.tourCompliancePct}%`
                                        : "No Plan"}
                                    </div>
                                    <div className="text-[10.5px] text-slate-400">
                                      {m.completedPlannedStops}/{m.plannedStops} stops
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3 text-center">
                                    {m.anomalyCount > 0 ? (
                                      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 text-red-700 px-2 py-0.5 text-xs font-bold">
                                        <AlertTriangle size={11} /> {m.anomalyCount} (
                                        {m.pendingAnomalyReviews} pend)
                                      </span>
                                    ) : (
                                      <span className="text-xs text-slate-400">0</span>
                                    )}
                                  </td>
                                </>
                              ) : (
                                <>
                                  <td className="py-3.5 px-3 text-right">
                                    <div className="text-sm font-semibold text-slate-900 tabular-nums">
                                      {m.callsToday}
                                    </div>
                                    <div className="text-[10.5px] text-slate-400 tabular-nums">
                                      {m.doctorCalls} Doc · {m.chemistCalls} Chem
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3 text-right">
                                    <div className="text-sm font-semibold text-emerald-700 tabular-nums">
                                      {currencyCompact(m.netSales)}
                                    </div>
                                    <div className="text-[10.5px] text-slate-400 tabular-nums">
                                      {m.periodTarget > 0
                                        ? `${m.targetAchievementPct.toFixed(0)}% of ${currencyCompact(m.periodTarget)}`
                                        : `${m.ordersCount} orders${m.freeUnits > 0 ? ` · +${m.freeUnits} free` : ""}`}
                                    </div>
                                  </td>
                                  <td className="py-3.5 px-3 text-right">
                                    <div className="text-sm font-medium text-slate-700 tabular-nums">
                                      {currencyCompact(m.collectionToday)}
                                    </div>
                                    {m.expensePendingCount > 0 && (
                                      <div className="text-[10px] text-amber-600 font-semibold">
                                        {m.expensePendingCount} claim pend
                                      </div>
                                    )}
                                  </td>
                                </>
                              )}

                              <td className="py-3.5 px-3 text-center">
                                <GpsStatusPill status={m.gpsStatus} />
                              </td>
                            </>
                          )}

                          <td
                            className="py-3.5 pr-5 pl-3 text-right"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <div className="inline-flex items-center gap-2">
                              {!summaryOnly && (
                                <button
                                  type="button"
                                  onClick={() => setInspectRep(m)}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-100 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                                >
                                  <Eye size={12} /> Inspect
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => onSelectRep(m.employeeId)}
                                className="text-xs font-semibold text-emerald-700 hover:underline cursor-pointer"
                              >
                                Dashboard →
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile Cards View */}
              <div className="md:hidden divide-y divide-slate-100">
                {filtered.map((m) => (
                  <div
                    key={m.employeeId}
                    onClick={() => onSelectRep(m.employeeId)}
                    className="w-full p-4 text-left hover:bg-slate-50 transition cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{m.name}</p>
                        <p className="text-xs text-slate-400">{m.territory}</p>
                      </div>
                      {!summaryOnly ? (
                        <GpsStatusPill status={m.gpsStatus} />
                      ) : (
                        <span className="text-xs font-semibold text-emerald-600">Inspect →</span>
                      )}
                    </div>
                    {!summaryOnly && (
                      <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                        <div>
                          <span className="text-slate-400 block">Calls (D/C)</span>
                          <span className="font-bold text-slate-900">
                            {m.callsToday} ({m.doctorCalls}/{m.chemistCalls})
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Net Sales</span>
                          <span className="font-bold text-emerald-700">
                            {currencyCompact(m.netSales)}
                          </span>
                        </div>
                        <div>
                          <span className="text-slate-400 block">Collected</span>
                          <span className="font-bold text-slate-700">
                            {currencyCompact(m.collectionToday)}
                          </span>
                        </div>
                      </div>
                    )}
                    {!summaryOnly && (
                      <div
                        className="mt-3 flex items-center justify-between text-[11px] text-slate-500"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => setInspectRep(m)}
                          className="text-indigo-600 font-semibold inline-flex items-center gap-1"
                        >
                          <Eye size={12} /> Quick Inspect
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSingleRepExportId(m.employeeId);
                            setReportModalOpen(true);
                          }}
                          className="text-emerald-700 font-semibold inline-flex items-center gap-1"
                        >
                          <Download size={12} /> Rep Report
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Slide-Over Quick Inspect Drawer */}
      <TeamRepInspectDrawer
        rep={inspectRep}
        onClose={() => setInspectRep(null)}
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        onOpenFullDashboard={(empId) => {
          setInspectRep(null);
          onSelectRep(empId);
        }}
        onOpenRepExport={(empId) => {
          setInspectRep(null);
          setSingleRepExportId(empId);
          setReportModalOpen(true);
        }}
      />

      {/* Selective-Parts Report Builder Modal */}
      <TeamCommandReportModal
        open={reportModalOpen}
        onClose={() => {
          setReportModalOpen(false);
          setSingleRepExportId(null);
        }}
        allRows={effectiveRows}
        filteredRows={filtered}
        preselectedIds={selectedIds}
        initialSingleEmployeeId={singleRepExportId}
        preset={preset}
        startDate={startDate}
        endDate={endDate}
        managerId={managerId}
        territoryId={territoryId}
        statusFilter={statusFilter}
        search={search}
        sortBy={sortBy}
        sortDir={sortDir}
      />

      <MrFieldExportModal
        open={salesExportOpen}
        onClose={() => setSalesExportOpen(false)}
        employeeIds={selectedIds.length > 0 ? selectedIds : undefined}
        subjectLabel={
          selectedIds.length > 0
            ? `${selectedIds.length} Selected MR(s) — Our / PCD / Complete (No Profit/Purchase)`
            : `All Active MRs (${effectiveRows.length}) — Our / PCD / Complete (No Profit/Purchase)`
        }
      />
    </div>
  );
}
