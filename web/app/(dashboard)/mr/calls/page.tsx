"use client";

import React, { useEffect, useState, useMemo, useRef } from "react";
import { useRouter } from "next/navigation";
import {
  Plus,
  Stethoscope,
  Store,
  Image as ImageIcon,
  Gauge,
  Edit2,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  Check,
  CalendarDays,
  Target,
  Boxes,
  MapPin,
  Clock,
  Package,
  Tag,
  Sparkles,
  Download,
  FileSpreadsheet,
  FileText,
  FileCode2,
  Printer,
  Eye,
  ClipboardCheck,
  AlertTriangle,
  Phone,
  Users,
  ArrowUpDown,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { MrClientDlUploadModal } from "@/components/mr/mr-client-dl-upload-modal";
import { VisitDetailModal } from "@/components/mr/visit-detail-modal";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import {
  buildMrCallsHtml,
  computeMrCallAnalytics,
  type MrCallAnalytics,
  type MrCallEntityFilter,
  type MrCallRecord,
  type MrCallSampleFilter,
  type MrCallSortKey,
} from "@/lib/mr-calls";

interface Territory {
  id: string;
  name: string;
}

interface Visit extends MrCallRecord {
  latitude: number;
  longitude: number;
  locationUnavailable: boolean;
  startedAt: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endedAt: string | null;
  doctor: {
    id: string;
    fullName: string;
    clinicAddress: string | null;
    mobile?: string | null;
    whatsApp?: string | null;
    subArea?: string | null;
    beatName?: string | null;
    territory?: Territory;
  } | null;
  chemist: {
    id: string;
    name: string;
    address: string | null;
    mobile?: string | null;
    licenseNo?: string | null;
    dlCopyUrl?: string | null;
    dlStatus?: string | null;
    subArea?: string | null;
    beatName?: string | null;
    territory?: Territory;
  } | null;
  lead: { id: string; status: "NEW" | "IN_PROGRESS" | "CONVERTED" | "LOST"; details: string | null } | null;
}

interface AreaCount {
  id: string;
  name: string;
  count: number;
  territoryName?: string;
}

interface RepOption {
  id: string;
  employeeId: string;
  firstName: string;
  lastName: string;
}

function monthKey(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function daysInMonth(d: Date) {
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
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
  const doc = iframe.contentWindow?.document;
  if (doc) {
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe.contentWindow?.focus();
      iframe.contentWindow?.print();
      setTimeout(() => iframe.remove(), 1500);
    }, 250);
  } else {
    iframe.remove();
  }
}

function receptivenessBadgeStyle(value?: string | null): string {
  const up = (value || "").toUpperCase();
  if (up === "POSITIVE" || up === "HIGH") {
    return "bg-emerald-50 text-emerald-700 border-emerald-200";
  }
  if (up === "NEGATIVE" || up === "LOW") {
    return "bg-rose-50 text-rose-700 border-rose-200";
  }
  return "bg-amber-50 text-amber-700 border-amber-200";
}

export default function CallHistoryPage() {
  const router = useRouter();
  const [visits, setVisits] = useState<Visit[]>([]);
  const [serverKpis, setServerKpis] = useState<MrCallAnalytics | null>(null);
  const [totalCallsCount, setTotalCallsCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const [cursor, setCursor] = useState(new Date());
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [calendarOpen, setCalendarOpen] = useState(false);

  const [areaCounts, setAreaCounts] = useState<AreaCount[]>([]);
  const [subAreaCounts, setSubAreaCounts] = useState<AreaCount[]>([]);
  const [territoryCounts, setTerritoryCounts] = useState<AreaCount[]>([]);
  const [areaFilter, setAreaFilter] = useState<string | null>(null);
  const [subAreaFilter, setSubAreaFilter] = useState<string | null>(null);
  const [areaPanelOpen, setAreaPanelOpen] = useState(false);
  const [areaTab, setAreaTab] = useState<"SUBAREA" | "TERRITORY">("SUBAREA");
  const [areaSearch, setAreaSearch] = useState("");

  const [searchQuery, setSearchQuery] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState<MrCallEntityFilter>("ALL");
  const [sampleFilter, setSampleFilter] = useState<MrCallSampleFilter>("ALL");
  const [sortBy, setSortBy] = useState<MrCallSortKey>("LATEST");

  const [selectedSampleVisit, setSelectedSampleVisit] = useState<Visit | null>(null);
  const [inspectedVisitId, setInspectedVisitId] = useState<string | null>(null);
  const [showClientDlModal, setShowClientDlModal] = useState(false);

  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const exportMenuRef = useRef<HTMLDivElement>(null);

  const [editing, setEditing] = useState<Visit | null>(null);
  const [editPurpose, setEditPurpose] = useState("");
  const [editPhone, setEditPhone] = useState("");
  const [backgroundGps, setBackgroundGps] = useState<{ lat: number; lon: number } | null>(null);
  const [editFeedback, setEditFeedback] = useState("");
  const [editDuration, setEditDuration] = useState("");
  const [editBoxesPlaced, setEditBoxesPlaced] = useState("");
  const [editReceptiveness, setEditReceptiveness] = useState("");
  const [editFollowUpDate, setEditFollowUpDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [reps, setReps] = useState<RepOption[]>([]);
  const [selectedRep, setSelectedRep] = useState<string>("");

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, []);

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("accessToken") : null;
    let role: string | null = null;
    if (token) {
      try {
        role = JSON.parse(atob(token.split(".")[1])).role ?? null;
      } catch {}
    }
    if (role && !["ADMIN", "MD", "NSM", "ZSM", "RM", "ASM"].includes(role)) {
      setReps([]);
      return;
    }
    apiClient
      .get("/api/manager/mrs")
      .then((res) => setReps(res.data.data?.mrs ?? []))
      .catch(() => setReps([]));
  }, []);

  useEffect(() => {
    setLoading(true);
    setLoadError(null);
    apiClient
      .get("/api/mr/visits", {
        params: {
          page,
          limit: 20,
          ...(areaFilter ? { territoryId: areaFilter } : {}),
          ...(subAreaFilter ? { subArea: subAreaFilter } : {}),
          ...(selectedRep ? { employeeId: selectedRep } : {}),
          ...(selectedDay ? { date: selectedDay } : {}),
          ...(entityFilter !== "ALL" ? { entityType: entityFilter } : {}),
          ...(sampleFilter !== "ALL" ? { sampleFilter } : {}),
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(sortBy !== "LATEST" ? { sortBy } : {}),
        },
      })
      .then((res) => {
        const data = res.data.data;
        setVisits(data.visits ?? []);
        setTotalCallsCount(Number(data.total ?? (data.visits?.length || 0)));
        setTotalPages(Math.max(1, Math.ceil((data.total || 0) / (data.limit || 20))));
        setServerKpis(data.kpis ?? null);
        setAreaCounts(data.areaCounts ?? []);
        setSubAreaCounts(data.subAreaCounts ?? []);
        setTerritoryCounts(data.territoryCounts ?? []);
      })
      .catch((err) => {
        console.error("Failed to load call history:", err);
        const message =
          (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
          "Could not load your call history. Check your connection and try again.";
        setLoadError(message);
        setVisits([]);
        setServerKpis(null);
      })
      .finally(() => setLoading(false));
  }, [
    page,
    areaFilter,
    subAreaFilter,
    selectedRep,
    selectedDay,
    entityFilter,
    sampleFilter,
    debouncedSearch,
    sortBy,
    refreshNonce,
  ]);

  useEffect(() => {
    apiClient
      .get("/api/mr/visits/summary", {
        params: { month: monthKey(cursor), ...(selectedRep ? { employeeId: selectedRep } : {}) },
      })
      .then((res) => setCounts(res.data.data.counts ?? {}))
      .catch((err) => console.error("Failed to load call summary:", err));
  }, [cursor, selectedRep, refreshNonce]);

  const openEdit = (v: Visit) => {
    setEditing(v);
    const existingPhone = v.doctor?.mobile || v.doctor?.whatsApp || v.chemist?.mobile || "";
    const cleanExisting = existingPhone.replace(/\D/g, "");
    setEditPhone(cleanExisting === "9848011223" ? "" : existingPhone);
    setEditPurpose(v.purpose);
    setEditFeedback(v.feedback ?? "");
    setEditDuration(v.durationMinutes !== null ? String(v.durationMinutes) : "");
    setEditBoxesPlaced(v.boxesPlaced !== null ? String(v.boxesPlaced) : "");
    setEditReceptiveness(v.receptiveness ?? "");
    setEditFollowUpDate(v.followUpDate ? String(v.followUpDate).slice(0, 10) : "");
    setEditError(null);
    setConfirmDelete(false);

    if (typeof navigator !== "undefined" && navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setBackgroundGps({ lat: pos.coords.latitude, lon: pos.coords.longitude });
        },
        () => {
          setBackgroundGps(null);
        },
        { enableHighAccuracy: true, timeout: 8000 }
      );
    }
  };

  const closeEdit = () => {
    setEditing(null);
    setConfirmDelete(false);
  };

  const deleteVisit = async () => {
    if (!editing) return;
    setDeleting(true);
    setEditError(null);
    try {
      await apiClient.delete(`/api/mr/visits/${editing.id}`);
      setEditing(null);
      setConfirmDelete(false);
      setRefreshNonce((n) => n + 1);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to delete call.";
      setEditError(message);
    } finally {
      setDeleting(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!editPurpose.trim()) return setEditError("Purpose is required.");

    const cleanDigits = editPhone.replace(/\D/g, "");
    if (editPhone.trim()) {
      if (cleanDigits.length < 10) {
        return setEditError("Entered phone number must have at least 10 digits.");
      }
      if (cleanDigits === "9848011223" || /^(\d)\1{9}$/.test(cleanDigits.slice(-10))) {
        return setEditError("Please enter a valid contact phone number (placeholder/dummy digits are not allowed).");
      }
    }

    if (editDuration !== "" && (Number(editDuration) < 0 || Number(editDuration) > 600 || !Number.isInteger(Number(editDuration)))) {
      return setEditError("Duration must be a whole number between 0 and 600 minutes.");
    }
    if (editBoxesPlaced !== "" && (Number(editBoxesPlaced) < 0 || !Number.isInteger(Number(editBoxesPlaced)))) {
      return setEditError("Boxes placed must be a non-negative whole number.");
    }

    setSaving(true);
    setEditError(null);
    try {
      const payload: Record<string, unknown> = {
        purpose: editPurpose.trim(),
        ...(cleanDigits ? { phone: cleanDigits } : {}),
        feedback: editFeedback.trim() || undefined,
        durationMinutes: editDuration !== "" ? Number(editDuration) : undefined,
        boxesPlaced: editBoxesPlaced !== "" ? Number(editBoxesPlaced) : undefined,
        ...(editReceptiveness ? { receptiveness: editReceptiveness } : {}),
        followUpDate: editFollowUpDate ? editFollowUpDate : null,
      };

      if (backgroundGps && (backgroundGps.lat !== 0 || backgroundGps.lon !== 0)) {
        payload.latitude = backgroundGps.lat;
        payload.longitude = backgroundGps.lon;
      }

      await apiClient.put(`/api/mr/visits/${editing.id}`, payload);
      setEditing(null);
      setRefreshNonce((n) => n + 1);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to update call.";
      setEditError(message);
    } finally {
      setSaving(false);
    }
  };

  const days = Array.from({ length: daysInMonth(cursor) }, (_, i) => i + 1);
  const monthLabel = cursor.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  const todayIso = new Date().toISOString().slice(0, 10);

  // Instant client fallback analytics when a mock API omits server `kpis`
  const analytics = useMemo(
    () => serverKpis ?? computeMrCallAnalytics(visits),
    [serverKpis, visits]
  );

  // Also refine visible rows client-side during debounced typing for immediate feedback
  const displayedVisits = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q || q === debouncedSearch.toLowerCase()) return visits;
    return visits.filter((v) => {
      const text = [
        v.doctor?.fullName,
        v.chemist?.name,
        v.employeeName,
        v.purpose,
        v.feedback,
        v.subArea,
        v.beatName,
        ...(v.samples || []).map((s) => s.product?.name),
        ...(v.stockAudits || []).map((a) => a.product?.name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return text.includes(q);
    });
  }, [visits, searchQuery, debouncedSearch]);

  const totalAreaCalls =
    subAreaCounts.reduce((s, a) => s + a.count, 0) ||
    areaCounts.reduce((s, a) => s + a.count, 0);
  const selectedAreaName = subAreaFilter
    ? subAreaFilter
    : areaFilter
    ? territoryCounts.find((a) => a.id === areaFilter)?.name ??
      areaCounts.find((a) => a.id === areaFilter)?.name
    : null;

  const currentAreaList = areaTab === "SUBAREA" ? subAreaCounts : territoryCounts;
  const filteredAreaList = currentAreaList.filter(
    (a) =>
      a.name.toLowerCase().includes(areaSearch.toLowerCase()) ||
      (a.territoryName && a.territoryName.toLowerCase().includes(areaSearch.toLowerCase()))
  );

  const selectedRepObj = reps.find((r) => r.employeeId === selectedRep) ?? null;

  const hasActiveFilters = Boolean(
    selectedDay ||
      areaFilter ||
      subAreaFilter ||
      selectedRep ||
      entityFilter !== "ALL" ||
      sampleFilter !== "ALL" ||
      searchQuery.trim() ||
      sortBy !== "LATEST"
  );

  const resetAllFilters = () => {
    setSelectedDay(null);
    setAreaFilter(null);
    setSubAreaFilter(null);
    setSelectedRep("");
    setEntityFilter("ALL");
    setSampleFilter("ALL");
    setSearchQuery("");
    setDebouncedSearch("");
    setSortBy("LATEST");
    setPage(1);
  };

  const handleExport = async (mode: "XLSX" | "CSV" | "HTML" | "PRINT") => {
    setExportMenuOpen(false);
    setExportError(null);
    if (mode === "PRINT") {
      const scopeParts = [
        selectedRepObj ? `${selectedRepObj.firstName} ${selectedRepObj.lastName}` : reps.length > 0 ? "All MRs" : "My Calls",
        selectedDay ? `Date ${selectedDay}` : "All Dates",
        selectedAreaName || "All Areas",
      ].join(" · ");
      printHtml(
        buildMrCallsHtml(
          displayedVisits,
          analytics,
          scopeParts,
          selectedRepObj ? `${selectedRepObj.firstName} ${selectedRepObj.lastName}` : "Trend MR User"
        )
      );
      return;
    }

    setExporting(true);
    try {
      const res = await apiClient.get("/api/mr/visits", {
        params: {
          format: mode,
          ...(areaFilter ? { territoryId: areaFilter } : {}),
          ...(subAreaFilter ? { subArea: subAreaFilter } : {}),
          ...(selectedRep ? { employeeId: selectedRep } : {}),
          ...(selectedDay ? { date: selectedDay } : {}),
          ...(entityFilter !== "ALL" ? { entityType: entityFilter } : {}),
          ...(sampleFilter !== "ALL" ? { sampleFilter } : {}),
          ...(debouncedSearch ? { search: debouncedSearch } : {}),
          ...(sortBy !== "LATEST" ? { sortBy } : {}),
        },
        responseType: "blob",
      });
      const dateTag = selectedDay || new Date().toISOString().slice(0, 10);
      const ext = mode === "XLSX" ? "xlsx" : mode === "CSV" ? "csv" : "html";
      triggerBlobDownload(res.data as Blob, `trend-mr-calls-${dateTag}.${ext}`);
    } catch {
      setExportError("Could not generate watermarked export. Check your connection and try again.");
    } finally {
      setExporting(false);
    }
  };

  const entityFilterChips: Array<{ id: MrCallEntityFilter; label: string; badge?: number }> = [
    { id: "ALL", label: "All Calls", badge: analytics.totalCalls },
    { id: "DOCTOR", label: "Doctors", badge: analytics.doctorCalls },
    { id: "CHEMIST", label: "Chemists", badge: analytics.chemistCalls },
    { id: "STOCK_AUDIT", label: "Stock Audited", badge: analytics.stockAuditedVisits },
    { id: "FOLLOW_UP", label: "Follow-Ups", badge: analytics.followUpsScheduled },
    { id: "WITH_LEAD", label: "Leads", badge: analytics.leadsGenerated },
  ];

  const pureDetailingCount = Math.max(
    0,
    analytics.totalCalls - analytics.sampledCalls - analytics.counterStockCalls
  );

  return (
    <div className="space-y-5 pb-12">
      {/* ── Executive Hero Header ── */}
      <div className="rounded-3xl p-5 sm:p-6 shadow-sm border border-emerald-100 bg-gradient-to-br from-emerald-50 via-white to-slate-50 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">My Calls</h1>
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200 uppercase">
              <ShieldCheck size={11} /> GPS &amp; Audit Tracked
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Daily call command center: doctor detailing, chemist shelf counts, sampling ROI, follow-ups &amp; exports
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Export Dropdown */}
          <div className="relative" ref={exportMenuRef}>
            <button
              type="button"
              disabled={exporting}
              onClick={() => setExportMenuOpen((v) => !v)}
              className="bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-2xs transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Download size={15} className="text-emerald-600" />
              <span>{exporting ? "Exporting..." : "Export"}</span>
              <ChevronDown size={14} className="text-slate-400" />
            </button>

            {exportMenuOpen && (
              <div className="absolute right-0 mt-1.5 w-56 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-30">
                <p className="px-3.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Watermarked Downloads
                </p>
                <button
                  type="button"
                  onClick={() => handleExport("XLSX")}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-emerald-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileSpreadsheet size={14} className="text-emerald-600" /> Excel Workbook (.xlsx)
                </button>
                <button
                  type="button"
                  onClick={() => handleExport("CSV")}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-sky-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileText size={14} className="text-sky-600" /> CSV Call Register
                </button>
                <button
                  type="button"
                  onClick={() => handleExport("HTML")}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-indigo-50 flex items-center gap-2.5 cursor-pointer"
                >
                  <FileCode2 size={14} className="text-indigo-600" /> HTML Executive Dossier
                </button>
                <button
                  type="button"
                  onClick={() => handleExport("PRINT")}
                  className="w-full px-3.5 py-2 text-left text-xs font-medium text-slate-700 hover:bg-slate-100 flex items-center gap-2.5 cursor-pointer"
                >
                  <Printer size={14} className="text-slate-700" /> Print / Save Current View
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowClientDlModal(true)}
            className="bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 text-white px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold shadow-sm transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <Sparkles size={15} /> Upload Client DL Copy
          </button>

          <button
            type="button"
            onClick={() => router.push("/mr/calls/new")}
            className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold hover:bg-emerald-700 shadow-sm transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <Plus size={16} /> Complete a Call
          </button>
        </div>
      </div>

      {exportError && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold px-4 py-2.5 rounded-xl flex items-center justify-between">
          <span>{exportError}</span>
          <button type="button" onClick={() => setExportError(null)} className="text-rose-500 hover:text-rose-700">
            <X size={14} />
          </button>
        </div>
      )}

      {/* ── Manager Scope Bar + Rep Filter ── */}
      {reps.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 bg-white border border-emerald-100 rounded-2xl px-4 py-2.5 shadow-2xs">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 uppercase tracking-wider bg-emerald-50 px-3 py-1 rounded-lg border border-emerald-200">
              <Users size={12} />
              {selectedRepObj
                ? `Filtered: ${selectedRepObj.firstName} ${selectedRepObj.lastName}`
                : `Viewing all ${reps.length} MRs`}
            </span>
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="mr-rep-filter" className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Rep Scope:
            </label>
            <select
              id="mr-rep-filter"
              aria-label="Filter by MR"
              value={selectedRep}
              onChange={(e) => {
                setSelectedRep(e.target.value);
                setPage(1);
              }}
              className="text-xs font-semibold text-slate-800 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            >
              <option value="">All MRs ({reps.length})</option>
              {reps.map((r) => (
                <option key={r.employeeId} value={r.employeeId}>
                  {r.firstName} {r.lastName}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {/* ── 6-Card Executive Performance & Compliance KPI Strip ── */}
      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
        <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Total Calls</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">{analytics.totalCalls}</span>
          </div>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {analytics.doctorCalls} Doc · {analytics.chemistCalls} Chem
          </span>
        </div>

        <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Avg CQS &amp; Time</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-bold text-emerald-700 tabular-nums">
              {analytics.avgCqs !== null ? analytics.avgCqs.toFixed(1) : "—"}
            </span>
            {analytics.avgCqs !== null && <span className="text-xs font-semibold text-emerald-600">/10</span>}
          </div>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {analytics.avgDurationMinutes !== null ? `${analytics.avgDurationMinutes} min avg` : "No duration"}
          </span>
        </div>

        <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Sample Valuation</span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-purple-900 tabular-nums">
              ₹{analytics.totalSampleMrp.toLocaleString("en-IN")}
            </span>
          </div>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {analytics.totalSampleUnits} units · ₹{analytics.totalSamplePtr.toLocaleString("en-IN")} PTR
          </span>
        </div>

        <div className="bg-white rounded-2xl p-3.5 border border-amber-200/70 shadow-2xs bg-gradient-to-br from-amber-50/40 to-white">
          <span className="text-[10px] font-bold text-amber-700 uppercase tracking-wider block">Leftover Audits</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-bold text-amber-900 tabular-nums">{analytics.stockAuditedVisits}</span>
            <span className="text-[11px] font-semibold text-amber-700">visits</span>
          </div>
          <span className={`text-[11px] block mt-0.5 font-semibold ${analytics.stockOutCount > 0 ? "text-rose-600" : "text-slate-500"}`}>
            {analytics.stockAuditLines} SKUs · {analytics.stockOutCount} stock-out
          </span>
        </div>

        <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Leads &amp; Follow-Ups</span>
          <div className="flex items-baseline gap-1.5 mt-1">
            <span className="text-2xl font-bold text-sky-800 tabular-nums">{analytics.leadsGenerated}</span>
            <span className="text-[11px] font-semibold text-sky-600">leads</span>
          </div>
          <span className={`text-[11px] block mt-0.5 ${analytics.followUpsDueTodayOrOverdue > 0 ? "text-amber-700 font-semibold" : "text-slate-500"}`}>
            {analytics.followUpsScheduled} follow-ups ({analytics.followUpsDueTodayOrOverdue} due)
          </span>
        </div>

        <div className="bg-white rounded-2xl p-3.5 border border-slate-200/80 shadow-2xs">
          <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider block">Compliance Rate</span>
          <div className="flex items-baseline gap-1 mt-1">
            <span className="text-2xl font-bold text-slate-900 tabular-nums">
              {analytics.totalCalls > 0 ? `${Math.round((analytics.gpsVerifiedCalls / analytics.totalCalls) * 100)}%` : "—"}
            </span>
            <span className="text-[11px] font-semibold text-slate-500">GPS</span>
          </div>
          <span className="text-[11px] text-slate-500 block mt-0.5">
            {analytics.samplingCoveragePct}% sampled · {analytics.photoVerifiedCalls} photo
          </span>
        </div>
      </div>

      {/* ── Command Filter & Search Toolbar ── */}
      <div className="bg-white rounded-2xl p-4 shadow-2xs border border-slate-200 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center gap-3">
          <div className="flex-1 min-w-0">
            <ScrollSearchBar
              value={searchQuery}
              onChange={(v) => {
                setSearchQuery(v);
                setPage(1);
              }}
              placeholder="Search doctor, chemist, area/beat, purpose, SKU, MR…"
              matchedCount={totalCallsCount}
              totalCount={totalCallsCount}
              accent="emerald"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {/* Calendar Trigger */}
            <button
              type="button"
              onClick={() => setCalendarOpen(true)}
              className={`flex items-center gap-2 border rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                selectedDay
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-slate-50 hover:bg-emerald-50 text-slate-700"
              }`}
            >
              <CalendarDays size={14} className="text-emerald-600" />
              <span>{selectedDay || monthLabel}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
                {Object.values(counts).reduce((s, n) => s + n, 0)}
              </span>
            </button>

            {/* Area Trigger */}
            <button
              type="button"
              onClick={() => setAreaPanelOpen(true)}
              className={`flex items-center gap-2 border rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                subAreaFilter || areaFilter
                  ? "border-emerald-500 bg-emerald-50 text-emerald-800"
                  : "border-slate-200 bg-slate-50 hover:bg-emerald-50 text-slate-700"
              }`}
            >
              <MapPin size={14} className="text-emerald-600" />
              <span className="max-w-[140px] truncate">{selectedAreaName ?? "All Areas"}</span>
              <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-emerald-600 text-white">
                {subAreaFilter
                  ? subAreaCounts.find((a) => a.name === subAreaFilter)?.count ?? 0
                  : areaFilter
                  ? territoryCounts.find((a) => a.id === areaFilter)?.count ?? 0
                  : totalAreaCalls}
              </span>
            </button>

            {/* Sort Select */}
            <div className="flex items-center gap-1.5 border border-slate-200 bg-slate-50 rounded-xl px-2.5 py-1.5">
              <ArrowUpDown size={13} className="text-slate-400" />
              <select
                aria-label="Sort calls"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value as MrCallSortKey);
                  setPage(1);
                }}
                className="text-xs font-bold text-slate-700 bg-transparent focus:outline-none cursor-pointer"
              >
                <option value="LATEST">Latest First</option>
                <option value="CQS_DESC">Highest CQS</option>
                <option value="DURATION_DESC">Longest Duration</option>
                <option value="SAMPLES_DESC">Most Samples</option>
              </select>
            </div>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={resetAllFilters}
                className="inline-flex items-center gap-1 text-xs font-semibold text-rose-600 bg-rose-50 hover:bg-rose-100 border border-rose-200 px-2.5 py-1.5 rounded-xl cursor-pointer"
              >
                <RotateCcw size={12} /> Reset
              </button>
            )}
          </div>
        </div>

        {/* Entity & Compliance Filter Tabs */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 pt-2 border-t border-slate-100">
          <div className="flex flex-wrap items-center gap-1.5">
            {entityFilterChips.map((chip) => {
              const active = entityFilter === chip.id;
              return (
                <button
                  key={chip.id}
                  type="button"
                  onClick={() => {
                    setEntityFilter(chip.id);
                    setPage(1);
                  }}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                    active
                      ? "bg-slate-900 text-white shadow-2xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  <span>{chip.label}</span>
                  {typeof chip.badge === "number" && (
                    <span
                      className={`text-[10px] px-1.5 py-0.2 rounded-full ${
                        active ? "bg-white/20 text-white" : "bg-white text-slate-700"
                      }`}
                    >
                      {chip.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Sampling Mode Tabs */}
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100/80 rounded-xl text-[11px] font-semibold">
            <button
              type="button"
              onClick={() => {
                setSampleFilter("ALL");
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                sampleFilter === "ALL" ? "bg-white text-slate-900 shadow-2xs font-bold" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              All ({analytics.totalCalls})
            </button>
            <button
              type="button"
              onClick={() => {
                setSampleFilter("WITH_SAMPLES");
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                sampleFilter === "WITH_SAMPLES" ? "bg-purple-600 text-white shadow-2xs font-bold" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <Boxes size={11} /> Samples ({analytics.sampledCalls})
            </button>
            <button
              type="button"
              onClick={() => {
                setSampleFilter("COUNTER_STOCK");
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg transition-all flex items-center gap-1 cursor-pointer ${
                sampleFilter === "COUNTER_STOCK" ? "bg-indigo-600 text-white shadow-2xs font-bold" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              <Package size={11} /> Counter ({analytics.counterStockCalls})
            </button>
            <button
              type="button"
              onClick={() => {
                setSampleFilter("NO_SAMPLES");
                setPage(1);
              }}
              className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                sampleFilter === "NO_SAMPLES" ? "bg-slate-700 text-white shadow-2xs font-bold" : "text-slate-500 hover:text-slate-900"
              }`}
            >
              Pure Detailing ({pureDetailingCount})
            </button>
          </div>
        </div>

        {/* Top Sampled Therapies Strip when available */}
        {analytics.topTherapies.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100 text-[11px]">
            <span className="font-bold text-slate-400 uppercase tracking-wider text-[10px] mr-1">
              Top Sampled Therapies:
            </span>
            {analytics.topTherapies.slice(0, 4).map((t) => (
              <span
                key={t.name}
                className="font-semibold bg-purple-50 text-purple-800 border border-purple-100 px-2 py-0.5 rounded-md"
              >
                {t.name}: {t.units} units (₹{t.valueMrp.toLocaleString("en-IN")})
              </span>
            ))}
          </div>
        )}
      </div>

      {/* ── Area Modal ── */}
      {areaPanelOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setAreaPanelOpen(false)}>
          <div
            className="bg-white rounded-3xl p-5 w-full max-w-sm shadow-2xl border border-emerald-100 animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[85vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-2">
              <p className="text-sm font-bold text-slate-800 flex items-center gap-1.5">
                <MapPin size={16} className="text-emerald-600" />
                <span>Calls by Visited Area</span>
              </p>
              <button onClick={() => setAreaPanelOpen(false)} className="text-slate-400 hover:text-slate-600 p-1">
                <X size={16} />
              </button>
            </div>

            <div className="grid grid-cols-2 p-1 bg-slate-100 rounded-xl mb-3 text-xs font-semibold">
              <button
                type="button"
                onClick={() => setAreaTab("SUBAREA")}
                className={`py-1.5 rounded-lg transition-all ${
                  areaTab === "SUBAREA" ? "bg-white text-emerald-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Localities ({subAreaCounts.length})
              </button>
              <button
                type="button"
                onClick={() => setAreaTab("TERRITORY")}
                className={`py-1.5 rounded-lg transition-all ${
                  areaTab === "TERRITORY" ? "bg-white text-emerald-700 shadow-xs font-bold" : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Territories ({territoryCounts.length})
              </button>
            </div>

            <div className="mb-2">
              <ScrollSearchBar
                value={areaSearch}
                onChange={setAreaSearch}
                placeholder="Search area or locality..."
                matchedCount={filteredAreaList.length}
                totalCount={currentAreaList.length}
                accent="emerald"
              />
            </div>

            <div className="space-y-1.5 overflow-y-auto flex-1 pr-1">
              <button
                onClick={() => {
                  setSubAreaFilter(null);
                  setAreaFilter(null);
                  setPage(1);
                  setAreaPanelOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-semibold transition-colors ${
                  !subAreaFilter && !areaFilter ? "bg-emerald-600 text-white" : "bg-slate-50 text-slate-700 hover:bg-emerald-50"
                }`}
              >
                <span>All Visited Areas</span>
                <span className="text-[11px] font-bold">{totalAreaCalls} calls</span>
              </button>

              {filteredAreaList.map((a) => {
                const isSelected = areaTab === "SUBAREA" ? subAreaFilter === a.name : areaFilter === a.id;
                return (
                  <button
                    key={a.id}
                    onClick={() => {
                      if (areaTab === "SUBAREA") {
                        setSubAreaFilter(a.name);
                        setAreaFilter(null);
                      } else {
                        setAreaFilter(a.id);
                        setSubAreaFilter(null);
                      }
                      setPage(1);
                      setAreaPanelOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2 rounded-xl text-xs font-medium transition-colors ${
                      isSelected ? "bg-emerald-600 text-white font-bold" : "bg-slate-50 text-slate-700 hover:bg-emerald-50"
                    }`}
                  >
                    <div className="text-left min-w-0 pr-2">
                      <p className="truncate text-xs">{a.name}</p>
                      {a.territoryName && areaTab === "SUBAREA" && (
                        <p className={`text-[10px] truncate ${isSelected ? "text-emerald-100" : "text-slate-400"}`}>
                          {a.territoryName}
                        </p>
                      )}
                    </div>
                    <span className="text-[11px] font-bold shrink-0">{a.count}</span>
                  </button>
                );
              })}

              {filteredAreaList.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-6">No matching areas found.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── Calendar Heatmap Modal ── */}
      {calendarOpen && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setCalendarOpen(false)}>
          <div
            className="bg-white rounded-3xl p-5 w-full max-w-xs shadow-2xl border border-emerald-100 animate-in fade-in zoom-in-95 duration-150"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between mb-4">
              <button
                onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
                className="text-slate-400 hover:text-emerald-600 p-1.5 -m-1.5 rounded-full hover:bg-emerald-50"
              >
                <ChevronLeft size={16} />
              </button>
              <p className="text-sm font-bold text-slate-800">{monthLabel}</p>
              <button
                onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
                className="text-slate-400 hover:text-emerald-600 p-1.5 -m-1.5 rounded-full hover:bg-emerald-50"
              >
                <ChevronRight size={16} />
              </button>
            </div>
            <div className="grid grid-cols-7 gap-1.5">
              {days.map((d) => {
                const iso = `${cursor.getFullYear()}-${String(cursor.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
                const count = counts[iso] ?? 0;
                const isToday = iso === todayIso;
                const isSelected = iso === selectedDay;
                return (
                  <button
                    key={d}
                    onClick={() => {
                      setSelectedDay(isSelected ? null : iso);
                      setPage(1);
                      setCalendarOpen(false);
                    }}
                    className={`aspect-square rounded-full flex flex-col items-center justify-center text-[11px] font-semibold border transition-all ${
                      isSelected
                        ? "bg-emerald-600 text-white border-emerald-600 scale-105"
                        : count > 0
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100 hover:scale-105"
                          : "bg-slate-50 text-slate-400 border-slate-100"
                    } ${isToday && !isSelected ? "ring-2 ring-emerald-300" : ""}`}
                  >
                    <span>{d}</span>
                    {count > 0 && <span className="text-[8px]">{"●".repeat(Math.min(count, 3))}</span>}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-slate-400 text-center mt-3">Tap a day to filter server calls for that date</p>
          </div>
        </div>
      )}

      {/* ── Call Records List ── */}
      {loading ? (
        <div className="flex justify-center items-center py-24">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-emerald-600" />
        </div>
      ) : loadError ? (
        <div className="bg-rose-50 rounded-2xl p-12 text-center border border-rose-200">
          <p className="text-rose-700 text-sm font-semibold">{loadError}</p>
        </div>
      ) : displayedVisits.length === 0 ? (
        <div className="bg-white rounded-2xl p-12 text-center border border-slate-200 space-y-2">
          <p className="text-slate-600 text-sm font-semibold">
            {hasActiveFilters ? "No calls match the selected filters." : "No calls logged yet."}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetAllFilters}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-xl border border-emerald-200 cursor-pointer"
            >
              <RotateCcw size={12} /> Clear Filters
            </button>
          )}
        </div>
      ) : (
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 divide-y divide-slate-100 overflow-hidden">
          {displayedVisits.map((v) => {
            const target = v.doctor ?? v.chemist;
            const isDoctor = !!v.doctor;
            const isChemist = !isDoctor && !!v.chemist;
            const title = v.doctor?.fullName || v.chemist?.name || v.purpose || "Field Visit";
            const contactPhone = v.doctor?.mobile || v.doctor?.whatsApp || v.chemist?.mobile;
            const audits = v.stockAudits ?? [];
            const stockOuts = audits.filter((a) => a.leftoverQty === 0).length;
            const followIso = v.followUpDate ? String(v.followUpDate).slice(0, 10) : null;
            const isFollowDue = Boolean(followIso && followIso <= todayIso);

            return (
              <div
                key={v.id}
                onClick={() => setInspectedVisitId(v.id)}
                className="px-4 sm:px-6 py-4 flex items-start gap-3.5 sm:gap-4 hover:bg-slate-50/80 transition-colors cursor-pointer"
              >
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    isDoctor
                      ? "bg-emerald-100 text-emerald-600"
                      : isChemist
                      ? "bg-blue-100 text-blue-600"
                      : "bg-purple-100 text-purple-600"
                  }`}
                >
                  {isDoctor ? <Stethoscope size={18} /> : isChemist ? <Store size={18} /> : <MapPin size={18} />}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5">
                    <div className="flex items-center gap-2 min-w-0 flex-wrap">
                      <p className="font-bold text-slate-900 text-sm truncate">{title}</p>
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 border border-emerald-200 flex items-center gap-1 shrink-0">
                        <MapPin size={9} />
                        <span>{v.subArea || target?.subArea || v.area || target?.territory?.name || "General Area"}</span>
                      </span>
                      {(v.beatName || target?.beatName) && (
                        <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-500 shrink-0">
                          {v.beatName || target?.beatName}
                        </span>
                      )}
                      {!selectedRep && reps.length > 0 && v.employeeName && (
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-700 flex-shrink-0">
                          {v.employeeName}
                        </span>
                      )}
                      {v.chemist?.licenseNo && (
                        <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 shrink-0">
                          DL {v.chemist.licenseNo}
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 flex-shrink-0">
                      <p className="text-[11px] text-slate-400 mr-1">
                        {new Date(v.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedVisitId(v.id);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
                        title="Inspect full audit dossier"
                      >
                        <Eye size={12} /> Inspect
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          openEdit(v);
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-1 rounded-lg border border-slate-200 hover:border-emerald-300 hover:bg-emerald-50 text-slate-600 hover:text-emerald-700 transition-colors cursor-pointer"
                        title="Edit call details"
                      >
                        <Edit2 size={12} /> Edit
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-slate-600 font-medium mt-1">{v.purpose}</p>
                  {v.feedback && <p className="text-xs text-slate-500 mt-0.5 italic">&ldquo;{v.feedback}&rdquo;</p>}

                  <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                    {v.durationMinutes !== null && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 flex items-center gap-1">
                        <Clock size={10} /> {v.durationMinutes} min
                      </span>
                    )}
                    {v.cqsScore !== null && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-700 flex items-center gap-1">
                        <Gauge size={10} /> CQS {v.cqsScore}
                      </span>
                    )}
                    {v.receptiveness && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md border ${receptivenessBadgeStyle(v.receptiveness)}`}>
                        {v.receptiveness}
                      </span>
                    )}
                    {followIso && (
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-md border flex items-center gap-1 ${
                          isFollowDue
                            ? "bg-amber-100 text-amber-800 border-amber-300"
                            : "bg-sky-50 text-sky-700 border-sky-200"
                        }`}
                      >
                        <CalendarDays size={10} />
                        {isFollowDue ? `Follow-up Due (${followIso})` : `Follow-up ${followIso}`}
                      </span>
                    )}
                    {contactPhone && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-slate-50 text-slate-600 border border-slate-200 flex items-center gap-1">
                        <Phone size={9} /> {contactPhone}
                      </span>
                    )}
                    {v.photoUrl && (
                      <a
                        href={v.photoUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={(e) => e.stopPropagation()}
                        className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 flex items-center gap-1 hover:bg-slate-200"
                      >
                        <ImageIcon size={10} /> Photo
                      </a>
                    )}

                    {/* Chemist Leftover Stock Audit Pill */}
                    {audits.length > 0 && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setInspectedVisitId(v.id);
                        }}
                        className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-md border cursor-pointer ${
                          stockOuts > 0
                            ? "bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100"
                            : "bg-amber-50 text-amber-800 border-amber-200 hover:bg-amber-100"
                        }`}
                      >
                        {stockOuts > 0 ? <AlertTriangle size={10} /> : <ClipboardCheck size={10} />}
                        <span>{audits.length} Shelf Audited</span>
                        {stockOuts > 0 && <span className="underline">· {stockOuts} Stock-Out</span>}
                      </button>
                    )}

                    {/* High-Analysis Samples / Detailing Badge */}
                    {v.samples && v.samples.length > 0 ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSampleVisit(v);
                          }}
                          className="inline-flex items-center gap-1.5 text-[10px] font-bold px-2.5 py-0.5 rounded-md bg-purple-100 text-purple-800 border border-purple-200 hover:bg-purple-200 hover:border-purple-300 transition-colors cursor-pointer shadow-2xs group"
                          title="Click to view detailed product sampling, valuation, and clinical detailing audit"
                        >
                          <Boxes size={11} className="text-purple-700" />
                          <span>
                            {v.samples.reduce((s, x) => s + x.quantity, 0)} Samples ({v.samples.length}{" "}
                            {v.samples.length === 1 ? "SKU" : "SKUs"})
                          </span>
                          <span className="bg-purple-200/80 text-purple-900 px-1 py-0.2 rounded text-[9px] group-hover:bg-purple-300">
                            ₹{Math.round(v.samples.reduce((sum, s) => sum + s.quantity * Number(s.product?.mrp || 0), 0))}
                          </span>
                        </button>

                        <div className="hidden sm:flex items-center gap-1">
                          {v.samples.slice(0, 3).map((s) => (
                            <span
                              key={s.id}
                              className="text-[9px] font-medium bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded border border-slate-200"
                            >
                              {s.product?.name || "Product"} ({s.quantity})
                            </span>
                          ))}
                          {v.samples.length > 3 && (
                            <span className="text-[9px] text-slate-400 font-bold">+{v.samples.length - 3}</span>
                          )}
                        </div>
                      </div>
                    ) : v.boxesPlaced !== null && v.boxesPlaced > 0 ? (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-100 text-indigo-800 border border-indigo-200 flex items-center gap-1">
                        <Package size={10} className="text-indigo-600" /> {v.boxesPlaced} Counter Boxes
                      </span>
                    ) : null}

                    {v.lead && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-blue-100 text-blue-700 flex items-center gap-1">
                        <Target size={10} /> Lead: {v.lead.status.replace("_", " ")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ── Pagination ── */}
      {totalPages > 1 && (
        <div className="flex justify-center items-center gap-2">
          <button
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
          >
            Previous
          </button>
          <span className="text-xs font-semibold text-slate-500 px-2 py-1.5">
            Page {page} of {totalPages} ({totalCallsCount} calls)
          </span>
          <button
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg text-xs font-semibold border border-slate-200 bg-white disabled:opacity-40 cursor-pointer"
          >
            Next
          </button>
        </div>
      )}

      {/* ── Forensic Inspect Modal (VisitDetailModal) ── */}
      {inspectedVisitId && (
        <VisitDetailModal
          visitId={inspectedVisitId}
          onClose={() => setInspectedVisitId(null)}
          onEdit={(visitId) => {
            const match = visits.find((x) => x.id === visitId);
            setInspectedVisitId(null);
            if (match) openEdit(match);
          }}
        />
      )}

      {/* ── Call Edit Modal ── */}
      {editing && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={closeEdit}>
          <div
            className="bg-white rounded-2xl w-full max-w-md max-h-[88vh] overflow-y-auto shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between px-5 pt-5">
              <p className="font-bold text-slate-900 text-sm">Edit Call Record</p>
              <button onClick={closeEdit} className="text-slate-400 hover:text-red-500 p-1 -m-1">
                <X size={18} />
              </button>
            </div>

            <div className="px-5 pt-3 space-y-3">
              <div className="flex items-center gap-3">
                <div
                  className={`w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0 ${
                    editing.doctor
                      ? "bg-emerald-100 text-emerald-600"
                      : editing.chemist
                      ? "bg-blue-100 text-blue-600"
                      : "bg-purple-100 text-purple-600"
                  }`}
                >
                  {editing.doctor ? <Stethoscope size={18} /> : editing.chemist ? <Store size={18} /> : <MapPin size={18} />}
                </div>
                <div>
                  <p className="font-bold text-slate-900 text-sm">
                    {editing.doctor?.fullName ?? editing.chemist?.name ?? editing.purpose ?? "Field Visit"}
                  </p>
                  <p className="text-xs text-slate-500">
                    {editing.doctor?.clinicAddress ?? editing.chemist?.address ?? editing.subArea ?? editing.area ?? "—"}
                  </p>
                </div>
              </div>

              {(editing.startedAt || editing.endedAt) && (
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-3">
                  <div>
                    <p className="font-bold text-slate-500 uppercase tracking-wider text-[10px] flex items-center gap-1">
                      <Clock size={10} /> Started
                    </p>
                    <p className="text-slate-700 mt-0.5">{editing.startedAt ? new Date(editing.startedAt).toLocaleString("en-IN") : "—"}</p>
                    {editing.startLatitude !== null && editing.startLongitude !== null && (
                      <p className="text-slate-400 mt-0.5">
                        {editing.startLatitude.toFixed(5)}, {editing.startLongitude.toFixed(5)}
                      </p>
                    )}
                  </div>
                  <div>
                    <p className="font-bold text-slate-500 uppercase tracking-wider text-[10px] flex items-center gap-1">
                      <Clock size={10} /> Ended
                    </p>
                    <p className="text-slate-700 mt-0.5">{editing.endedAt ? new Date(editing.endedAt).toLocaleString("en-IN") : "—"}</p>
                    {!editing.locationUnavailable && (
                      <p className="text-slate-400 mt-0.5">
                        {editing.latitude.toFixed(5)}, {editing.longitude.toFixed(5)}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-400 pt-1 border-t border-slate-100">
                GPS coordinates and proof photo are locked for audit — fields below are editable.
              </p>
            </div>

            <div className="px-5 pb-5 pt-2 space-y-3">
              <div>
                <label className="block text-xs font-bold text-slate-700 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Contact Phone Number (Optional)</span>
                  <span className="text-[10px] text-slate-500 font-semibold bg-slate-100 border border-slate-200 px-1.5 py-0.5 rounded">
                    OPTIONAL
                  </span>
                </label>
                <input
                  type="tel"
                  value={editPhone}
                  onChange={(e) => setEditPhone(e.target.value)}
                  placeholder="Optional 10-digit mobile number"
                  maxLength={15}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm font-semibold text-slate-900 focus:ring-2 focus:ring-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Purpose *</label>
                <input
                  value={editPurpose}
                  onChange={(e) => setEditPurpose(e.target.value)}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Duration (min)</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={600}
                    value={editDuration}
                    onChange={(e) => setEditDuration(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Boxes Placed</label>
                  <input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={10000}
                    value={editBoxesPlaced}
                    onChange={(e) => setEditBoxesPlaced(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Receptiveness</label>
                  <select
                    value={editReceptiveness}
                    onChange={(e) => setEditReceptiveness(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white"
                  >
                    <option value="">Not set</option>
                    <option value="POSITIVE">POSITIVE</option>
                    <option value="NEUTRAL">NEUTRAL</option>
                    <option value="NEGATIVE">NEGATIVE</option>
                    <option value="HIGH">HIGH</option>
                    <option value="MEDIUM">MEDIUM</option>
                    <option value="LOW">LOW</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Follow-Up Date</label>
                  <input
                    type="date"
                    value={editFollowUpDate}
                    onChange={(e) => setEditFollowUpDate(e.target.value)}
                    className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Notes / Feedback</label>
                <textarea
                  value={editFeedback}
                  onChange={(e) => setEditFeedback(e.target.value)}
                  rows={3}
                  className="w-full border border-slate-300 rounded-lg px-3 py-2.5 text-sm"
                />
              </div>

              {editError && <p className="text-sm text-red-600">{editError}</p>}

              {confirmDelete ? (
                <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-semibold text-rose-700">
                    Delete this call permanently? Any samples given will be returned to your stock.
                  </p>
                  <div className="flex justify-end gap-2">
                    <button onClick={() => setConfirmDelete(false)} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:bg-white">
                      Cancel
                    </button>
                    <button
                      onClick={deleteVisit}
                      disabled={deleting}
                      className="bg-rose-600 text-white px-3 py-1.5 rounded-lg text-xs font-semibold hover:bg-rose-700 disabled:opacity-50"
                    >
                      {deleting ? "Deleting..." : "Yes, delete"}
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    onClick={() => setConfirmDelete(true)}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    <Trash2 size={14} /> Delete
                  </button>
                  <div className="flex gap-2">
                    <button onClick={closeEdit} className="px-4 py-2 rounded-xl text-sm font-semibold text-slate-600 hover:bg-slate-50">
                      Cancel
                    </button>
                    <button
                      onClick={saveEdit}
                      disabled={saving}
                      className="bg-emerald-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 flex items-center gap-1.5"
                    >
                      <Check size={14} /> {saving ? "Saving..." : "Save"}
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── High-Analysis Sample & Detailing Inspector Modal ── */}
      {selectedSampleVisit && (
        <div
          className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4 backdrop-blur-xs"
          onClick={() => setSelectedSampleVisit(null)}
        >
          <div
            className="bg-white rounded-3xl p-6 w-full max-w-2xl shadow-2xl border border-purple-100 animate-in fade-in zoom-in-95 duration-150 flex flex-col max-h-[90vh] overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-purple-100 text-purple-700 flex items-center justify-center shrink-0">
                  <Boxes size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-bold text-slate-900 text-base">
                      {selectedSampleVisit.doctor?.fullName || selectedSampleVisit.chemist?.name || selectedSampleVisit.purpose || "Field Visit"}
                    </h3>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 uppercase">
                      {selectedSampleVisit.doctor ? "Doctor Detailing" : selectedSampleVisit.chemist ? "Chemist Placement" : "Field Activity"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5 flex items-center gap-2 flex-wrap">
                    <span>{new Date(selectedSampleVisit.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" })}</span>
                    <span>•</span>
                    <span className="text-purple-700 font-semibold">{selectedSampleVisit.purpose}</span>
                    {selectedSampleVisit.subArea && (
                      <>
                        <span>•</span>
                        <span className="text-slate-600 flex items-center gap-1">
                          <MapPin size={10} /> {selectedSampleVisit.subArea}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setSelectedSampleVisit(null)}
                className="text-slate-400 hover:text-slate-600 p-1.5 rounded-full hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="overflow-y-auto py-4 space-y-4">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="bg-purple-50/70 border border-purple-100 rounded-2xl p-3">
                  <span className="text-[10px] font-bold text-purple-600 uppercase tracking-wider block">Total Disbursed</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-xl font-bold text-purple-950">
                      {selectedSampleVisit.samples.reduce((s, x) => s + x.quantity, 0)}
                    </span>
                    <span className="text-xs text-purple-700 font-semibold">units</span>
                  </div>
                  <span className="text-[10px] text-purple-600 mt-0.5 block">{selectedSampleVisit.samples.length} SKUs sampled</span>
                </div>

                <div className="bg-emerald-50/70 border border-emerald-100 rounded-2xl p-3">
                  <span className="text-[10px] font-bold text-emerald-600 uppercase tracking-wider block">MRP Valuation</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-xl font-bold text-emerald-950">
                      ₹{Math.round(selectedSampleVisit.samples.reduce((sum, s) => sum + s.quantity * Number(s.product?.mrp || 0), 0))}
                    </span>
                  </div>
                  <span className="text-[10px] text-emerald-600 mt-0.5 block">Maximum Retail</span>
                </div>

                <div className="bg-sky-50/70 border border-sky-100 rounded-2xl p-3">
                  <span className="text-[10px] font-bold text-sky-600 uppercase tracking-wider block">PTR Valuation</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-xl font-bold text-sky-950">
                      ₹{Math.round(selectedSampleVisit.samples.reduce((sum, s) => sum + s.quantity * Number(s.product?.ptr || 0), 0))}
                    </span>
                  </div>
                  <span className="text-[10px] text-sky-600 mt-0.5 block">Price to Retailer</span>
                </div>

                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">Call Quality</span>
                  <div className="flex items-baseline gap-1 mt-0.5">
                    <span className="text-xl font-bold text-slate-900">
                      {selectedSampleVisit.cqsScore ? `${selectedSampleVisit.cqsScore}/10` : "—"}
                    </span>
                  </div>
                  <span className="text-[10px] text-slate-500 mt-0.5 block">{selectedSampleVisit.durationMinutes || "—"} min duration</span>
                </div>
              </div>

              <div>
                <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                  <Tag size={13} className="text-purple-600" />
                  <span>Product-Level Detailing &amp; Sample Audit</span>
                </h4>
                <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-2.5 px-3 font-bold">Brand &amp; SKU</th>
                        <th className="py-2.5 px-3 font-bold">Therapy Segment</th>
                        <th className="py-2.5 px-3 font-bold text-center">Batch / Exp</th>
                        <th className="py-2.5 px-3 font-bold text-center">Qty Disbursed</th>
                        <th className="py-2.5 px-3 font-bold text-right">Unit MRP</th>
                        <th className="py-2.5 px-3 font-bold text-right">Total (₹)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {selectedSampleVisit.samples.map((s) => {
                        const unitMrp = Number(s.product?.mrp || 0);
                        const lineTotal = s.quantity * unitMrp;
                        return (
                          <tr key={s.id} className="hover:bg-slate-50/70 transition-colors">
                            <td className="py-2.5 px-3">
                              <span className="font-bold text-slate-900 block">{s.product?.name}</span>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {s.product?.sku || s.product?.packSize || "Standard Pack"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-100">
                                {s.product?.therapySegment || "General Detailing"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="text-[10px] font-mono text-slate-600 block">
                                {s.product?.currentBatchNo || "—"}
                              </span>
                              <span className="text-[9px] text-slate-400">
                                Exp:{" "}
                                {s.product?.currentExpDate
                                  ? new Date(s.product.currentExpDate).toLocaleDateString("en-IN", {
                                      month: "short",
                                      year: "2-digit",
                                    })
                                  : "—"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-center">
                              <span className="font-bold text-purple-900 bg-purple-100 px-2.5 py-0.5 rounded-full text-xs">
                                {s.quantity} {s.quantity === 1 ? "box" : "boxes"}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-right font-medium text-slate-600">₹{unitMrp.toFixed(2)}</td>
                            <td className="py-2.5 px-3 text-right font-bold text-slate-900">₹{lineTotal.toFixed(2)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {selectedSampleVisit.feedback && (
                <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 space-y-1">
                  <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block">
                    MR Clinical Detailing Note &amp; Rx Feedback
                  </span>
                  <p className="text-xs text-slate-800 italic leading-relaxed">
                    &ldquo;{selectedSampleVisit.feedback}&rdquo;
                  </p>
                </div>
              )}
            </div>

            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <span className="text-[11px] text-slate-400 font-medium">
                Compliant with Pharmaceutical Sample Distribution &amp; Audit Standards
              </span>
              <button
                type="button"
                onClick={() => setSelectedSampleVisit(null)}
                className="px-4 py-2 bg-slate-900 text-white rounded-xl text-xs font-bold hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Close Inspector
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MR Client DL Upload & Multi-Agent Verification Modal */}
      <MrClientDlUploadModal isOpen={showClientDlModal} onClose={() => setShowClientDlModal(false)} />
    </div>
  );
}
