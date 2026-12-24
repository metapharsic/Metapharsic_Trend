"use client";

import React, { useEffect, useState, useCallback } from "react";
import {
  Stethoscope,
  Store,
  Trash2,
  Edit2,
  X,
  Check,
  Target,
  Sparkles,
  TrendingUp,
  Clock,
  CalendarCheck2,
  CheckCircle2,
  MapPin,
  Navigation,
  Award,
  Package,
  Search,
  Filter,
  RefreshCw,
  Building2,
  Users2,
  AlertCircle,
  Zap,
  Receipt,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";

type LeadStatus = "NEW" | "IN_PROGRESS" | "CONVERTED" | "LOST";

interface Lead {
  id: string;
  status: LeadStatus;
  details: string | null;
  followUpAction: string | null;
  followUpDate: string | null;
  createdAt: string;
  employeeName?: string;
  targetName?: string;
  targetType?: "DOCTOR" | "CHEMIST" | "HOSPITAL" | "PROSPECT";
  subArea?: string | null;
  beatName?: string | null;
  territoryName?: string | null;
  cqsScore?: number | null;
  boxesPlaced?: number | null;
  matchedOrdersCount?: number;
  matchedInvoicesCount?: number;
  totalInvoicedValue?: number;
  lastInvoiceNo?: string | null;
  hasUnpaidInvoice?: boolean;
  visit: {
    purpose: string;
    createdAt: string;
    cqsScore?: number | null;
    boxesPlaced?: number | null;
    feedback?: string | null;
    receptiveness?: string | null;
    doctor: {
      id: string;
      fullName: string;
      primarySpecialty?: string | null;
      subArea?: string | null;
      beatName?: string | null;
      territory?: { name: string } | null;
      clinicAddress?: string | null;
    } | null;
    chemist: {
      id: string;
      name: string;
      subArea?: string | null;
      beatName?: string | null;
      territory?: { name: string } | null;
      address?: string | null;
    } | null;
    hospital?: {
      id: string;
      name: string;
      type?: string | null;
      address?: string | null;
      territory?: { name: string } | null;
    } | null;
  };
}

interface LeadSummary {
  total: number;
  new: number;
  inProgress: number;
  converted: number;
  lost: number;
  conversionRate: number;
}

interface DealOpportunity {
  visitId: string;
  targetId: string;
  targetName: string;
  targetType: "DOCTOR" | "CHEMIST" | "HOSPITAL";
  specialtyOrType: string;
  territory: string;
  mrName: string;
  lastVisitDate: string;
  closureProbability: number;
  closureTier: "HIGH" | "MEDIUM" | "LOW";
  priorityRank: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  dealStage: string;
  actionableGuidance: string;
  recommendedFollowupWindow: string;
  estimatedDealValue: number;
  matchedOrdersCount: number;
  matchedInvoicesCount: number;
  totalInvoicedValue: number;
  lastInvoiceNo?: string | null;
  commercialCategory: string;
  canCloseThisWeek: boolean;
  closeThisWeekReason: string;
  productInterests: string[];
}

interface DealClosureSummary {
  totalAnalyzedVisits: number;
  totalOpportunities: number;
  highProbabilityDeals: number;
  mediumProbabilityDeals: number;
  lowProbabilityDeals: number;
  urgentFollowupsCount: number;
  estimatedPipelineValue: number;
  totalOrdersMatched: number;
  totalInvoicesMatched: number;
  totalInvoicedRevenue: number;
  closeThisWeekCount: number;
  topPriorityQueue: DealOpportunity[];
  closeThisWeekQueue: DealOpportunity[];
  mrRankings: Array<{
    mrId: string;
    mrName: string;
    totalDeals: number;
    highProbDeals: number;
    closeThisWeekDeals: number;
    pipelineValue: number;
    closingRatePct: number;
  }>;
}

const STATUS_CONFIG: Record<LeadStatus, { label: string; bg: string; text: string; border: string }> = {
  NEW: { label: "New Prospect", bg: "bg-blue-50", text: "text-blue-700", border: "border-blue-200" },
  IN_PROGRESS: { label: "In Follow-up", bg: "bg-amber-50", text: "text-amber-700", border: "border-amber-200" },
  CONVERTED: { label: "Converted", bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
  LOST: { label: "Closed / Lost", bg: "bg-slate-100", text: "text-slate-600", border: "border-slate-200" },
};

const MANAGER_ROLES = new Set(["ASM", "RM", "ZSM", "NSM", "MD", "ADMIN"]);

function decodeRole(): string | null {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("accessToken");
  if (!token) return null;
  try {
    return JSON.parse(atob(token.split(".")[1])).role ?? null;
  } catch {
    return null;
  }
}

function currency(n: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n || 0);
}

export default function MyLeadsPage() {
  const [role, setRole] = useState<string | null>(null);
  const [activeView, setActiveView] = useState<"LEADS" | "DEAL_AI" | "CLOSE_WEEK">("LEADS");

  const [leads, setLeads] = useState<Lead[]>([]);
  const [summary, setSummary] = useState<LeadSummary | null>(null);
  const [availableBeats, setAvailableBeats] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [statusFilter, setStatusFilter] = useState<LeadStatus | null>(null);
  const [selectedBeat, setSelectedBeat] = useState<string>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLeads, setTotalLeads] = useState(0);

  const [dealAi, setDealAi] = useState<DealClosureSummary | null>(null);
  const [dealLoading, setDealLoading] = useState(false);

  const [editing, setEditing] = useState<Lead | null>(null);
  const [editStatus, setEditStatus] = useState<LeadStatus>("NEW");
  const [editDetails, setEditDetails] = useState("");
  const [editFollowUpAction, setEditFollowUpAction] = useState("");
  const [editFollowUpDate, setEditFollowUpDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  const [reps, setReps] = useState<{ id: string; employeeId: string; firstName: string; lastName: string }[]>([]);
  const [selectedRep, setSelectedRep] = useState<string>("");

  const isManager = Boolean(role && MANAGER_ROLES.has(role.toUpperCase()));

  useEffect(() => {
    setRole(decodeRole());
  }, []);

  useEffect(() => {
    if (!isManager) {
      setReps([]);
      return;
    }
    apiClient
      .get("/api/manager/mrs")
      .then((res) => setReps(res.data.data?.mrs ?? []))
      .catch(() => setReps([]));
  }, [isManager]);

  const load = useCallback((pageOverride?: number) => {
    const targetPage = pageOverride ?? page;
    setLoading(true);
    setErrorMsg(null);
    apiClient
      .get("/api/mr/leads", {
        params: {
          page: targetPage,
          limit: 50,
          ...(statusFilter ? { status: statusFilter } : {}),
          ...(selectedRep ? { employeeId: selectedRep } : {}),
          ...(selectedBeat !== "ALL" ? { beatName: selectedBeat } : {}),
          ...(searchQuery.trim() ? { search: searchQuery.trim() } : {}),
        },
      })
      .then((res) => {
        const data = res.data.data;
        setLeads(data?.leads || []);
        setTotalLeads(data?.pagination?.total ?? (data?.leads || []).length);
        setTotalPages(Math.max(1, data?.pagination?.totalPages ?? 1));
        if (data?.summary) setSummary(data.summary);
        if (Array.isArray(data?.availableBeats)) setAvailableBeats(data.availableBeats);
      })
      .catch((err) => {
        const msg = err?.response?.data?.error?.message || "Failed to load leads pipeline.";
        setErrorMsg(msg);
      })
      .finally(() => setLoading(false));
  }, [page, statusFilter, selectedRep, selectedBeat, searchQuery]);

  const loadDealClosure = useCallback(() => {
    setDealLoading(true);
    apiClient
      .get("/api/mr/reports/deal-closure", {
        params: {
          limit: 100,
          ...(selectedRep ? { employeeId: selectedRep } : {}),
          ...(activeView === "CLOSE_WEEK" ? { canCloseThisWeekOnly: "true" } : {}),
        },
      })
      .then((res) => setDealAi(res.data?.data ?? null))
      .catch((err) => {
        setErrorMsg(err?.response?.data?.error?.message || "Failed to load Deal Closure AI sync.");
      })
      .finally(() => setDealLoading(false));
  }, [selectedRep, activeView]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, selectedRep, selectedBeat, searchQuery]);

  useEffect(() => {
    const timer = setTimeout(() => {
      load(page);
    }, 200);
    return () => clearTimeout(timer);
  }, [load, page]);

  useEffect(() => {
    if (activeView === "DEAL_AI" || activeView === "CLOSE_WEEK") {
      loadDealClosure();
    }
  }, [activeView, loadDealClosure]);

  const syncAll = () => {
    load(page);
    loadDealClosure();
  };

  const openEdit = (l: Lead) => {
    setEditing(l);
    setEditStatus(l.status);
    setEditDetails(l.details ?? "");
    setEditFollowUpAction(l.followUpAction ?? "");
    setEditFollowUpDate(l.followUpDate ? l.followUpDate.slice(0, 10) : "");
    setEditError(null);
  };

  const saveEdit = async () => {
    if (!editing) return;
    setSaving(true);
    setEditError(null);
    try {
      await apiClient.put(`/api/mr/leads/${editing.id}`, {
        status: editStatus,
        details: editDetails.trim() === "" ? null : editDetails.trim(),
        followUpAction: editFollowUpAction.trim() === "" ? null : editFollowUpAction.trim(),
        followUpDate: editFollowUpDate || null,
      });
      setEditing(null);
      load(page);
      if (dealAi) loadDealClosure();
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to update lead.";
      setEditError(message);
    } finally {
      setSaving(false);
    }
  };

  const deleteLead = async (id: string) => {
    if (!confirm("Delete this lead? This cannot be undone.")) return;
    setErrorMsg(null);
    try {
      await apiClient.delete(`/api/mr/leads/${id}`);
      load(page);
      if (dealAi) loadDealClosure();
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || "Failed to delete lead.");
    }
  };

  const resetFilters = () => {
    setSearchQuery("");
    setStatusFilter(null);
    setSelectedBeat("ALL");
    setSelectedRep("");
    setPage(1);
  };

  const statusCount = (s: LeadStatus) => {
    if (!summary) return 0;
    if (s === "NEW") return summary.new;
    if (s === "IN_PROGRESS") return summary.inProgress;
    if (s === "CONVERTED") return summary.converted;
    return summary.lost;
  };

  const activeDealRows = activeView === "CLOSE_WEEK" ? dealAi?.closeThisWeekQueue || [] : dealAi?.topPriorityQueue || [];

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="bg-gradient-to-r from-slate-900 via-teal-950 to-slate-900 rounded-3xl p-6 sm:p-8 text-white shadow-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 bg-teal-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6 relative z-10">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-teal-500/20 text-teal-300 text-xs font-semibold uppercase tracking-wider mb-3 border border-teal-400/20">
              <Sparkles size={12} className="text-teal-400" />
              Prescriber &amp; Pharmacy Opportunity Pipeline · Order/Invoice Synced
            </div>
            <h1 className="text-2xl sm:text-3xl font-display font-bold tracking-tight text-white flex items-center gap-3">
              <Target className="text-teal-400" size={30} />
              My Leads &amp; Deal Conversions
            </h1>
            <p className="text-sm text-slate-300 mt-1.5 max-w-2xl leading-relaxed">
              Live-synced across field DCR visits, CRM leads, booked secondary orders, raised GST invoices, and AI Deal Closure scoring.
            </p>
          </div>

          <button
            onClick={syncAll}
            disabled={loading || dealLoading}
            className="inline-flex items-center gap-2 bg-slate-800/80 hover:bg-slate-700 text-slate-200 border border-slate-700 px-3.5 py-2.5 rounded-xl text-xs font-semibold shadow-sm transition-all self-start md:self-auto"
          >
            <RefreshCw size={14} className={loading || dealLoading ? "animate-spin text-teal-400" : ""} />
            Sync Pipeline &amp; Deals
          </button>
        </div>

        {/* View Switcher */}
        <div className="flex flex-wrap gap-2 mt-5 relative z-10">
          <button
            onClick={() => setActiveView("LEADS")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border ${
              activeView === "LEADS"
                ? "bg-teal-500 text-slate-950 border-teal-400"
                : "bg-slate-800/60 text-slate-200 border-slate-700 hover:bg-slate-700"
            }`}
          >
            CRM Leads Pipeline ({summary?.total ?? totalLeads})
          </button>
          <button
            onClick={() => setActiveView("DEAL_AI")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border flex items-center gap-1.5 ${
              activeView === "DEAL_AI"
                ? "bg-indigo-500 text-white border-indigo-400"
                : "bg-slate-800/60 text-slate-200 border-slate-700 hover:bg-slate-700"
            }`}
          >
            <Sparkles size={13} /> Deal Closure AI Queue {dealAi ? `(${dealAi.totalOpportunities})` : ""}
          </button>
          <button
            onClick={() => setActiveView("CLOSE_WEEK")}
            className={`px-3.5 py-2 rounded-xl text-xs font-bold transition border flex items-center gap-1.5 ${
              activeView === "CLOSE_WEEK"
                ? "bg-amber-400 text-slate-950 border-amber-300"
                : "bg-slate-800/60 text-slate-200 border-slate-700 hover:bg-slate-700"
            }`}
          >
            <Zap size={13} /> Close This Week {dealAi ? `(${dealAi.closeThisWeekCount})` : ""}
          </button>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl px-4 py-3 text-xs font-semibold flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle size={15} />
            <span>{errorMsg}</span>
          </div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-600 hover:text-rose-900">
            <X size={14} />
          </button>
        </div>
      )}

      {/* Pipeline Analytics KPI Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-teal-50 text-teal-600 flex items-center justify-center shrink-0">
            <Target size={22} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Total Pipeline</p>
            <div className="flex items-baseline gap-2 mt-0.5">
              <span className="text-2xl font-bold text-slate-900">{summary?.total ?? totalLeads}</span>
              <span className="text-[11px] font-medium text-slate-500">accounts</span>
            </div>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
            <Sparkles size={22} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">New Prospects</p>
            <span className="text-2xl font-bold text-blue-700">{summary?.new ?? 0}</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
            <Clock size={22} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">In Follow-Up</p>
            <span className="text-2xl font-bold text-amber-700">{summary?.inProgress ?? 0}</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
            <CheckCircle2 size={22} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Converted Won</p>
            <span className="text-2xl font-bold text-emerald-700">{summary?.converted ?? 0}</span>
          </div>
        </div>

        <div className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm flex items-center gap-4">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center shrink-0">
            <TrendingUp size={22} />
          </div>
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">Conversion Rate</p>
            <span className="text-2xl font-bold text-indigo-700">{summary?.conversionRate ?? 0}%</span>
          </div>
        </div>
      </div>

      {/* Control Toolbar */}
      <div className="bg-white rounded-3xl p-6 shadow-sm border border-slate-100 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="relative w-full lg:w-96">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search doctor, chemist, hospital, locality, purpose..."
              className="w-full pl-9 pr-8 py-2 rounded-xl text-xs font-medium border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500 bg-slate-50/50"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5"
              >
                <X size={13} />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {activeView === "LEADS" && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                  <Navigation size={12} className="text-teal-600" /> Beat:
                </span>
                <select
                  value={selectedBeat}
                  onChange={(e) => setSelectedBeat(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
                >
                  <option value="ALL">All Beats ({availableBeats.length})</option>
                  {availableBeats.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {isManager && reps.length > 0 && (
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1">
                  <Users2 size={12} className="text-teal-600" /> MR:
                </span>
                <select
                  value={selectedRep}
                  onChange={(e) => setSelectedRep(e.target.value)}
                  className="text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500 shadow-sm"
                >
                  <option value="">All Field Representatives</option>
                  {reps.map((r) => (
                    <option key={r.id} value={r.employeeId}>
                      {r.firstName} {r.lastName}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        </div>

        {activeView === "LEADS" && (
          <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center gap-2">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1 flex items-center gap-1">
              <Filter size={11} /> Pipeline Stage:
            </span>
            <button
              onClick={() => setStatusFilter(null)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border ${
                !statusFilter
                  ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              All Accounts ({summary?.total ?? totalLeads})
            </button>
            {(["NEW", "IN_PROGRESS", "CONVERTED", "LOST"] as const).map((s) => {
              const cfg = STATUS_CONFIG[s];
              return (
                <button
                  key={s}
                  onClick={() => setStatusFilter(s)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all border flex items-center gap-1.5 ${
                    statusFilter === s
                      ? "bg-slate-900 text-white border-slate-900 shadow-sm"
                      : `${cfg.bg} ${cfg.text} ${cfg.border} hover:opacity-90`
                  }`}
                >
                  <span>{cfg.label}</span>
                  <span className="text-[10px] font-bold opacity-80">({statusCount(s)})</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* VIEW 1: CRM LEADS */}
      {activeView === "LEADS" && (
        <>
          {loading ? (
            <div className="bg-white rounded-3xl p-16 shadow-sm border border-slate-100 flex flex-col items-center justify-center text-center">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-teal-600 mb-3" />
              <p className="text-sm font-semibold text-slate-700">Loading opportunity pipeline...</p>
            </div>
          ) : leads.length === 0 ? (
            <div className="bg-white rounded-3xl p-16 text-center border border-slate-100 shadow-sm">
              <div className="w-16 h-16 rounded-full bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
                <Target size={28} />
              </div>
              <h4 className="text-base font-bold text-slate-700">No Leads Found</h4>
              <p className="text-xs text-slate-400 mt-1 max-w-sm mx-auto">
                {searchQuery || statusFilter || selectedBeat !== "ALL" || selectedRep
                  ? "No leads match your current filters."
                  : "No opportunity leads have been captured from field calls yet."}
              </p>
              {(searchQuery || statusFilter || selectedBeat !== "ALL" || selectedRep) && (
                <button
                  onClick={resetFilters}
                  className="mt-4 px-4 py-2 bg-teal-600 hover:bg-teal-700 text-white rounded-xl text-xs font-bold transition-all"
                >
                  Reset All Filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-3.5">
              {leads.map((l) => {
                const isDoctor = Boolean(l.visit.doctor);
                const isHospital = Boolean(l.visit.hospital);
                const target =
                  l.targetName ||
                  l.visit.doctor?.fullName ||
                  l.visit.chemist?.name ||
                  l.visit.hospital?.name ||
                  "Target Contact";
                const specialty = isDoctor
                  ? l.visit.doctor?.primarySpecialty || "Medical Practitioner"
                  : isHospital
                  ? l.visit.hospital?.type || "Hospital / Institution"
                  : "Pharmacy / Chemist Retailer";
                const beat = l.beatName ?? l.visit.doctor?.beatName ?? l.visit.chemist?.beatName ?? null;
                const locality = l.subArea ?? l.visit.doctor?.subArea ?? l.visit.chemist?.subArea ?? null;
                const territory =
                  l.territoryName ??
                  l.visit.doctor?.territory?.name ??
                  l.visit.chemist?.territory?.name ??
                  l.visit.hospital?.territory?.name ??
                  null;
                const address = isDoctor
                  ? l.visit.doctor?.clinicAddress
                  : isHospital
                  ? l.visit.hospital?.address
                  : l.visit.chemist?.address;
                const cqs = l.cqsScore ?? l.visit.cqsScore;
                const boxes = l.boxesPlaced ?? l.visit.boxesPlaced;
                const statusCfg = STATUS_CONFIG[l.status] || STATUS_CONFIG.NEW;

                return (
                  <div
                    key={l.id}
                    className="bg-white rounded-2xl p-5 border border-slate-100 shadow-sm hover:border-teal-200 hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-start gap-4"
                  >
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center shrink-0 ${
                        isDoctor
                          ? "bg-teal-50 text-teal-600 border border-teal-100"
                          : isHospital
                          ? "bg-purple-50 text-purple-600 border border-purple-100"
                          : "bg-blue-50 text-blue-600 border border-blue-100"
                      }`}
                    >
                      {isDoctor ? <Stethoscope size={22} /> : isHospital ? <Building2 size={22} /> : <Store size={22} />}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <h3 className="font-bold text-slate-900 text-sm">{target}</h3>
                          <span className="text-[11px] font-medium text-slate-500 bg-slate-50 px-2 py-0.5 rounded-md border border-slate-100">
                            {specialty}
                          </span>
                          {l.employeeName && (
                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 flex items-center gap-1">
                              <Users2 size={10} /> {l.employeeName}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          <span className={`text-xs font-bold px-2.5 py-1 rounded-xl border ${statusCfg.bg} ${statusCfg.text} ${statusCfg.border}`}>
                            {statusCfg.label}
                          </span>
                          <button
                            onClick={() => openEdit(l)}
                            className="p-1.5 text-slate-400 hover:text-teal-600 hover:bg-teal-50 rounded-lg transition-colors"
                            title="Edit Lead Status & Follow-up"
                          >
                            <Edit2 size={14} />
                          </button>
                          <button
                            onClick={() => deleteLead(l.id)}
                            className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
                            title="Delete Lead"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 mb-2">
                        {territory && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-teal-50 text-teal-800 border border-teal-200/70">
                            {territory}
                          </span>
                        )}
                        {beat && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200/60 flex items-center gap-1">
                            <Navigation size={9} /> {beat}
                          </span>
                        )}
                        {locality && (
                          <span className="text-[10px] font-medium px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 flex items-center gap-1">
                            <MapPin size={9} /> {locality}
                          </span>
                        )}
                        {cqs != null && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 border border-emerald-200/60 flex items-center gap-1">
                            <Award size={9} /> CQS: {cqs}/100
                          </span>
                        )}
                        {boxes != null && boxes > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-amber-50 text-amber-700 border border-amber-200/60 flex items-center gap-1">
                            <Package size={9} /> {boxes} Sample Boxes
                          </span>
                        )}
                        {(l.matchedOrdersCount ?? 0) > 0 && (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-900 border border-emerald-300 flex items-center gap-1">
                            <Receipt size={9} />
                            {l.matchedOrdersCount} Order{l.matchedOrdersCount === 1 ? "" : "s"} ·{" "}
                            {l.matchedInvoicesCount ?? 0} Inv ({currency(l.totalInvoicedValue ?? 0)})
                            {l.hasUnpaidInvoice ? " · Unpaid" : ""}
                          </span>
                        )}
                      </div>

                      {address && <p className="text-[11px] text-slate-400 mb-1.5 truncate">{address}</p>}

                      <p className="text-xs text-slate-600 leading-relaxed">
                        <span className="font-semibold text-slate-700">Originating Call: </span>
                        {l.visit.purpose}
                      </p>

                      {l.visit.feedback && (
                        <div className="bg-slate-50 rounded-xl p-2.5 mt-2 border border-slate-100 text-[11px] text-slate-600">
                          <span className="font-bold text-slate-700">Clinical Feedback: </span>
                          {l.visit.feedback}
                        </div>
                      )}

                      {l.details && (
                        <p className="text-xs text-teal-800 font-medium mt-2 bg-teal-50/70 p-2.5 rounded-xl border border-teal-100">
                          <span className="font-bold text-teal-900">Commercial Commitment: </span>
                          {l.details}
                        </p>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 mt-3 pt-2.5 border-t border-slate-100">
                        <div className="flex flex-wrap items-center gap-2">
                          {l.followUpAction && (
                            <span className="text-xs text-slate-700 font-semibold flex items-center gap-1">
                              <CheckCircle2 size={13} className="text-teal-600" /> Next Action: {l.followUpAction}
                            </span>
                          )}
                          {l.followUpDate && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-md bg-amber-50 text-amber-800 border border-amber-200/60 flex items-center gap-1">
                              <CalendarCheck2 size={11} />
                              Follow-up:{" "}
                              {new Date(l.followUpDate).toLocaleDateString("en-IN", {
                                day: "numeric",
                                month: "short",
                                year: "numeric",
                              })}
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium">
                          Captured:{" "}
                          {new Date(l.createdAt).toLocaleDateString("en-IN", {
                            day: "numeric",
                            month: "short",
                            year: "numeric",
                          })}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })}

              {totalPages > 1 && (
                <div className="flex items-center justify-between bg-white rounded-2xl px-4 py-3 border border-slate-100 text-xs">
                  <span className="text-slate-500">
                    Page <strong className="text-slate-800">{page}</strong> of{" "}
                    <strong className="text-slate-800">{totalPages}</strong> ({totalLeads} total)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 font-semibold"
                    >
                      <ChevronLeft size={13} /> Prev
                    </button>
                    <button
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 disabled:opacity-40 hover:bg-slate-50 font-semibold"
                    >
                      Next <ChevronRight size={13} />
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* VIEW 2 & 3: DEAL CLOSURE AI & CLOSE THIS WEEK */}
      {(activeView === "DEAL_AI" || activeView === "CLOSE_WEEK") && (
        <div className="space-y-4">
          {dealAi && (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white rounded-2xl p-4 border border-slate-200">
                <p className="text-[10px] font-bold uppercase text-slate-400">Unique Opportunities</p>
                <p className="text-xl font-bold text-slate-900 mt-0.5">{dealAi.totalOpportunities}</p>
                <p className="text-[11px] text-slate-500">From {dealAi.totalAnalyzedVisits} visits (deduplicated)</p>
              </div>
              <div className="bg-amber-50 rounded-2xl p-4 border border-amber-200">
                <p className="text-[10px] font-bold uppercase text-amber-700">Close This Week</p>
                <p className="text-xl font-bold text-amber-900 mt-0.5">{dealAi.closeThisWeekCount}</p>
                <p className="text-[11px] text-amber-700">Active high-intent deals</p>
              </div>
              <div className="bg-indigo-50 rounded-2xl p-4 border border-indigo-200">
                <p className="text-[10px] font-bold uppercase text-indigo-700">Pipeline Value</p>
                <p className="text-xl font-bold text-indigo-900 mt-0.5">{currency(dealAi.estimatedPipelineValue)}</p>
                <p className="text-[11px] text-indigo-700">{dealAi.highProbabilityDeals} high-prob deals</p>
              </div>
              <div className="bg-emerald-50 rounded-2xl p-4 border border-emerald-200">
                <p className="text-[10px] font-bold uppercase text-emerald-700">Matched Invoiced</p>
                <p className="text-xl font-bold text-emerald-900 mt-0.5">{currency(dealAi.totalInvoicedRevenue)}</p>
                <p className="text-[11px] text-emerald-700">{dealAi.totalOrdersMatched} orders · {dealAi.totalInvoicesMatched} inv</p>
              </div>
            </div>
          )}

          {dealLoading ? (
            <div className="bg-white rounded-3xl p-16 text-center border border-slate-100">
              <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-indigo-600 mx-auto mb-3" />
              <p className="text-sm font-semibold text-slate-700">Running Multi-Agent Deal Closure Council...</p>
            </div>
          ) : activeDealRows.length === 0 ? (
            <div className="bg-white rounded-3xl p-12 text-center border border-slate-100 text-sm text-slate-500">
              {activeView === "CLOSE_WEEK"
                ? "No active open deals flagged to close this week."
                : "No opportunities analyzed yet."}
            </div>
          ) : (
            <div className="space-y-3">
              {activeDealRows.map((opp) => (
                <div
                  key={`${opp.targetType}-${opp.targetId}`}
                  className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-slate-900 text-sm">{opp.targetName}</span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {opp.targetType} · {opp.specialtyOrType}
                      </span>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-teal-50 text-teal-800">
                        {opp.territory}
                      </span>
                      <span className="text-[10px] font-medium text-slate-500">MR: {opp.mrName}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs font-bold px-2.5 py-0.5 rounded-full ${
                          opp.closureTier === "HIGH"
                            ? "bg-emerald-100 text-emerald-800"
                            : opp.closureTier === "MEDIUM"
                            ? "bg-amber-100 text-amber-800"
                            : "bg-slate-100 text-slate-700"
                        }`}
                      >
                        {opp.closureProbability}% · {opp.dealStage}
                      </span>
                      <span className="text-xs font-mono font-bold text-slate-800">{currency(opp.estimatedDealValue)}</span>
                    </div>
                  </div>
                  <p className="text-xs text-slate-700">{opp.actionableGuidance}</p>
                  <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500">
                    <span className="font-semibold text-indigo-700">Window: {opp.recommendedFollowupWindow}</span>
                    {opp.matchedInvoicesCount > 0 && (
                      <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 font-semibold">
                        {opp.matchedInvoicesCount} Invoice{opp.matchedInvoicesCount === 1 ? "" : "s"} ({currency(opp.totalInvoicedValue)})
                      </span>
                    )}
                    {opp.canCloseThisWeek && (
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-900 font-bold">
                        Close This Week: {opp.closeThisWeekReason}
                      </span>
                    )}
                    {opp.productInterests.length > 0 && (
                      <span>SKUs: {opp.productInterests.join(", ")}</span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Edit Lead Modal */}
      {editing && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150">
          <div
            className="bg-white rounded-t-3xl sm:rounded-3xl p-5 sm:p-6 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:pb-6 w-full max-w-lg max-h-[92vh] overflow-y-auto shadow-2xl border border-slate-100 animate-in zoom-in-95 duration-150 space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div>
                <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <Target size={18} className="text-teal-600" />
                  Update Prescriber Opportunity
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {editing.targetName ||
                    editing.visit.doctor?.fullName ||
                    editing.visit.chemist?.name ||
                    editing.visit.hospital?.name ||
                    "Target Account"}
                </p>
              </div>
              <button
                onClick={() => setEditing(null)}
                className="text-slate-400 hover:text-slate-700 p-1.5 rounded-full hover:bg-slate-100 transition-colors"
              >
                <X size={18} />
              </button>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-2">
                Pipeline Stage / Conversion Status
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(["NEW", "IN_PROGRESS", "CONVERTED", "LOST"] as const).map((s) => {
                  const cfg = STATUS_CONFIG[s];
                  const isSelected = editStatus === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setEditStatus(s)}
                      className={`p-2.5 rounded-xl text-xs font-bold border transition-all text-center ${
                        isSelected
                          ? "bg-teal-600 text-white border-teal-600 shadow-sm"
                          : `${cfg.bg} ${cfg.text} ${cfg.border} hover:opacity-80`
                      }`}
                    >
                      {cfg.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                Commitment &amp; Potential Detailing Notes
              </label>
              <textarea
                value={editDetails}
                onChange={(e) => setEditDetails(e.target.value)}
                rows={3}
                placeholder="Prescription promise, SKU requirements, distributor margin terms..."
                className="w-full border border-slate-200 rounded-xl p-3 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                Next Follow-up Action
              </label>
              <input
                type="text"
                value={editFollowUpAction}
                onChange={(e) => setEditFollowUpAction(e.target.value)}
                placeholder="e.g. Deliver sample packs, verify chemist stock..."
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider mb-1.5">
                Follow-up Target Date
              </label>
              <input
                type="date"
                value={editFollowUpDate}
                onChange={(e) => setEditFollowUpDate(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-teal-500/20 focus:border-teal-500"
              />
            </div>

            {editError && (
              <p className="text-xs text-rose-600 bg-rose-50 p-2.5 rounded-xl border border-rose-100">
                {editError}
              </p>
            )}

            <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="flex-1 sm:flex-initial min-h-[44px] px-4 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 sm:bg-transparent hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={saveEdit}
                disabled={saving}
                className="flex-[2] sm:flex-initial min-h-[44px] justify-center bg-teal-600 hover:bg-teal-700 text-white px-5 py-2.5 rounded-xl text-xs font-bold disabled:opacity-50 flex items-center gap-1.5 shadow-sm transition-all"
              >
                <Check size={14} /> {saving ? "Saving..." : "Save Opportunity"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
