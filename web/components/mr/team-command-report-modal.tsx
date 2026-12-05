"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CheckSquare,
  Download,
  FileCode2,
  FileJson,
  FileSpreadsheet,
  FileText,
  Printer,
  ShieldCheck,
  Square,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import {
  TEAM_COMMAND_PRESETS,
  TEAM_COMMAND_SECTIONS,
  type TeamCommandPreset,
  type TeamCommandRow,
  type TeamCommandSectionId,
} from "@/lib/team-command-logic";
import type { TeamCommandExportFormat } from "@/lib/team-command-report";

const STORAGE_KEY = "tmr_team_command_report_sections_v1";

export interface TeamReportRequestState {
  preset: TeamCommandPreset;
  startDate?: string;
  endDate?: string;
  managerId?: string;
  territoryIds?: string[];
  employeeIds?: string[];
  statusFilter?: "ALL" | "ACTIVE" | "OUT" | "NOT_IN" | "GPS_ALERT";
  search?: string;
  sections: TeamCommandSectionId[];
  format: TeamCommandExportFormat;
  sortBy?: "NAME" | "SALES" | "CALLS" | "COLLECTION" | "TARGET_PCT" | "DISTANCE" | "GPS";
  sortDir?: "asc" | "desc";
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

function parseDownloadFilename(headerVal: unknown, fallback: string): string {
  if (typeof headerVal === "string") {
    const match = headerVal.match(/filename="?([^"]+)"?/i);
    if (match?.[1]) return match[1];
  }
  return fallback;
}

function openPrintWindow(html: string) {
  // Hidden iframe approach prints reliably without triggering popup blockers
  const iframe = document.createElement("iframe");
  iframe.style.position = "fixed";
  iframe.style.right = "0";
  iframe.style.bottom = "0";
  iframe.style.width = "0";
  iframe.style.height = "0";
  iframe.style.border = "0";
  iframe.setAttribute("aria-hidden", "true");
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
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    window.open(url, "_blank", "noopener,noreferrer");
  }
}

export async function downloadTeamCommandReport(req: TeamReportRequestState): Promise<void> {
  const fallbackName = `Team_Field_Command_${new Date().toISOString().slice(0, 10)}`;

  if (req.format === "PRINT") {
    const res = await apiClient.post("/api/manager/dashboard/team-report", req);
    const html = res.data?.data?.html;
    if (!html) throw new Error("Print HTML payload missing from server response");
    openPrintWindow(html);
    return;
  }

  const res = await apiClient.post("/api/manager/dashboard/team-report", req, {
    responseType: "blob",
  });
  const ext = req.format.toLowerCase();
  const filename = parseDownloadFilename(
    res.headers?.["content-disposition"],
    `${fallbackName}.${ext}`
  );
  const blob =
    res.data instanceof Blob
      ? res.data
      : new Blob([res.data], {
          type:
            req.format === "XLSX"
              ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              : req.format === "CSV"
              ? "text/csv;charset=utf-8"
              : req.format === "HTML"
              ? "text/html;charset=utf-8"
              : "application/json;charset=utf-8",
        });
  triggerBlobDownload(blob, filename);
}

interface TeamCommandReportModalProps {
  open: boolean;
  onClose: () => void;
  allRows: TeamCommandRow[];
  filteredRows: TeamCommandRow[];
  preselectedIds: string[];
  initialSingleEmployeeId?: string | null;
  preset: TeamCommandPreset;
  startDate: string;
  endDate: string;
  managerId: string;
  territoryId: string;
  statusFilter: "ALL" | "ACTIVE" | "OUT" | "NOT_IN" | "GPS_ALERT";
  search: string;
  sortBy: "NAME" | "SALES" | "CALLS" | "COLLECTION" | "TARGET_PCT" | "DISTANCE" | "GPS";
  sortDir: "asc" | "desc";
}

export function TeamCommandReportModal({
  open,
  onClose,
  allRows,
  filteredRows,
  preselectedIds,
  initialSingleEmployeeId,
  preset: initialPreset,
  startDate: initialStartDate,
  endDate: initialEndDate,
  managerId,
  territoryId,
  statusFilter,
  search,
  sortBy,
  sortDir,
}: TeamCommandReportModalProps) {
  const [scopeMode, setScopeMode] = useState<"ALL" | "FILTERED" | "CUSTOM">("ALL");
  const [pickedIds, setPickedIds] = useState<string[]>([]);
  const [repSearch, setRepSearch] = useState("");
  const [reportPreset, setReportPreset] = useState<TeamCommandPreset>(initialPreset);
  const [reportStartDate, setReportStartDate] = useState(initialStartDate);
  const [reportEndDate, setReportEndDate] = useState(initialEndDate);
  const [sections, setSections] = useState<TeamCommandSectionId[]>(() => {
    if (typeof window !== "undefined") {
      try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
          const parsed = JSON.parse(saved) as TeamCommandSectionId[];
          if (Array.isArray(parsed) && parsed.length > 0) return parsed;
        }
      } catch {
        // Ignore invalid localStorage
      }
    }
    return TEAM_COMMAND_PRESETS.EXEC_BRIEF.sections;
  });
  const [downloadingFormat, setDownloadingFormat] = useState<TeamCommandExportFormat | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setErrorMsg(null);
    setReportPreset(initialPreset);
    setReportStartDate(initialStartDate);
    setReportEndDate(initialEndDate);
    if (initialSingleEmployeeId) {
      setScopeMode("CUSTOM");
      setPickedIds([initialSingleEmployeeId]);
    } else if (preselectedIds.length > 0) {
      setScopeMode("CUSTOM");
      setPickedIds(preselectedIds);
    } else if (filteredRows.length < allRows.length && filteredRows.length > 0) {
      setScopeMode("FILTERED");
      setPickedIds([]);
    } else {
      setScopeMode("ALL");
      setPickedIds([]);
    }
  }, [
    open,
    initialSingleEmployeeId,
    preselectedIds,
    filteredRows.length,
    allRows.length,
    initialPreset,
    initialStartDate,
    initialEndDate,
  ]);

  const updateSections = (next: TeamCommandSectionId[]) => {
    setSections(next);
    if (typeof window !== "undefined") {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Non-blocking storage preference
      }
    }
  };

  const toggleSection = (id: TeamCommandSectionId) => {
    if (sections.includes(id)) {
      if (sections.length === 1) return; // Keep at least 1 section active
      updateSections(sections.filter((s) => s !== id));
    } else {
      updateSections([...sections, id]);
    }
  };

  const matchingReps = useMemo(() => {
    const q = repSearch.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter(
      (r) =>
        r.name.toLowerCase().includes(q) ||
        r.territory.toLowerCase().includes(q) ||
        r.managerName.toLowerCase().includes(q)
    );
  }, [allRows, repSearch]);

  const effectiveCount =
    scopeMode === "ALL"
      ? allRows.length
      : scopeMode === "FILTERED"
      ? filteredRows.length
      : pickedIds.length;

  const handleGenerate = async (format: TeamCommandExportFormat) => {
    if (scopeMode === "CUSTOM" && pickedIds.length === 0) {
      setErrorMsg("Select at least one MR in the roster list above before exporting.");
      return;
    }
    if (sections.length === 0) {
      setErrorMsg("Select at least one report section to include.");
      return;
    }

    setErrorMsg(null);
    setDownloadingFormat(format);
    try {
      await downloadTeamCommandReport({
        preset: reportPreset,
        startDate: reportPreset === "CUSTOM" ? reportStartDate : undefined,
        endDate: reportPreset === "CUSTOM" ? reportEndDate : undefined,
        managerId: managerId || undefined,
        territoryIds: territoryId ? [territoryId] : undefined,
        employeeIds: scopeMode === "CUSTOM" ? pickedIds : undefined,
        statusFilter: scopeMode === "FILTERED" ? statusFilter : "ALL",
        search: scopeMode === "FILTERED" ? search : "",
        sections,
        format,
        sortBy,
        sortDir,
      });
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error?.message ||
          err?.message ||
          "Failed to generate watermarked report. Please retry."
      );
    } finally {
      setDownloadingFormat(null);
    }
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-labelledby="team-report-builder-title"
    >
      <div className="bg-white rounded-3xl shadow-2xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="bg-gradient-to-r from-slate-900 to-slate-800 px-6 py-4 text-white flex items-center justify-between shrink-0">
          <div>
            <div className="flex items-center gap-2">
              <h2 id="team-report-builder-title" className="text-lg font-display font-bold">
                Selective Team Field Command Report Builder
              </h2>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 px-2.5 py-0.5 text-[10px] font-semibold text-emerald-300">
                <ShieldCheck size={12} /> Watermarked Export
              </span>
            </div>
            <p className="text-xs text-slate-300 mt-0.5">
              Choose exact MRs, date window, and report modules — only selected sections are provisioned &amp; exported.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close report builder"
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 sm:p-6 overflow-y-auto space-y-6">
          {errorMsg && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-700">
              {errorMsg}
            </div>
          )}

          {/* Step 1: Date Window & Scope */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                1. Reporting Period
              </p>
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    { key: "TODAY", label: "Today" },
                    { key: "YESTERDAY", label: "Yesterday" },
                    { key: "7D", label: "Last 7 Days" },
                    { key: "MTD", label: "Month to Date" },
                    { key: "CUSTOM", label: "Custom Dates" },
                  ] as const
                ).map((p) => (
                  <button
                    key={p.key}
                    type="button"
                    onClick={() => setReportPreset(p.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer ${
                      reportPreset === p.key
                        ? "bg-slate-900 text-white shadow-xs"
                        : "bg-white border border-slate-200 text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
              {reportPreset === "CUSTOM" && (
                <div className="grid grid-cols-2 gap-2.5 mt-3">
                  <label className="block">
                    <span className="text-[10px] font-semibold text-slate-500">Start Date</span>
                    <input
                      type="date"
                      value={reportStartDate}
                      onChange={(e) => setReportStartDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                  <label className="block">
                    <span className="text-[10px] font-semibold text-slate-500">End Date</span>
                    <input
                      type="date"
                      value={reportEndDate}
                      onChange={(e) => setReportEndDate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs"
                    />
                  </label>
                </div>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200 p-4 bg-slate-50/70">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-2.5">
                2. MR Roster Scope
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => setScopeMode("ALL")}
                  className={`rounded-xl px-3 py-2 text-left border transition cursor-pointer ${
                    scopeMode === "ALL"
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-bold">All Team</div>
                  <div className={`text-[10px] ${scopeMode === "ALL" ? "text-indigo-100" : "text-slate-400"}`}>
                    {allRows.length} in scope
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setScopeMode("FILTERED")}
                  className={`rounded-xl px-3 py-2 text-left border transition cursor-pointer ${
                    scopeMode === "FILTERED"
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-bold">Filtered View</div>
                  <div className={`text-[10px] ${scopeMode === "FILTERED" ? "text-indigo-100" : "text-slate-400"}`}>
                    {filteredRows.length} visible rows
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setScopeMode("CUSTOM")}
                  className={`rounded-xl px-3 py-2 text-left border transition cursor-pointer ${
                    scopeMode === "CUSTOM"
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                  }`}
                >
                  <div className="text-xs font-bold">Hand-Picked</div>
                  <div className={`text-[10px] ${scopeMode === "CUSTOM" ? "text-indigo-100" : "text-slate-400"}`}>
                    {pickedIds.length} picked MRs
                  </div>
                </button>
              </div>
            </div>
          </div>

          {/* Conditional Multi-Select MR Checklist with ScrollSearchBar */}
          {scopeMode === "CUSTOM" && (
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold text-slate-800">
                  Select MRs to Include ({pickedIds.length} selected)
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const union = new Set([...pickedIds, ...matchingReps.map((r) => r.employeeId)]);
                      setPickedIds([...union]);
                    }}
                    className="text-[11px] font-semibold text-indigo-700 hover:underline cursor-pointer"
                  >
                    Select Visible ({matchingReps.length})
                  </button>
                  <span className="text-slate-300">|</span>
                  <button
                    type="button"
                    onClick={() => setPickedIds([])}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <ScrollSearchBar
                value={repSearch}
                onChange={setRepSearch}
                placeholder="Filter MRs, territories, or manager…"
                matchedCount={matchingReps.length}
                totalCount={allRows.length}
                accent="indigo"
              />

              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1.5 pr-1">
                {matchingReps.map((r) => {
                  const checked = pickedIds.includes(r.employeeId);
                  return (
                    <button
                      key={r.employeeId}
                      type="button"
                      onClick={() =>
                        setPickedIds((prev) =>
                          checked
                            ? prev.filter((id) => id !== r.employeeId)
                            : [...prev, r.employeeId]
                        )
                      }
                      className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition cursor-pointer ${
                        checked
                          ? "bg-white border-indigo-500 ring-1 ring-indigo-500/30"
                          : "bg-white/80 border-slate-200 hover:bg-white"
                      }`}
                    >
                      {checked ? (
                        <CheckSquare size={15} className="text-indigo-600 shrink-0" />
                      ) : (
                        <Square size={15} className="text-slate-400 shrink-0" />
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-slate-900 truncate">{r.name}</div>
                        <div className="text-[10px] text-slate-500 truncate">{r.territory}</div>
                      </div>
                    </button>
                  );
                })}
                {matchingReps.length === 0 && (
                  <p className="col-span-full text-xs text-slate-500 py-4 text-center">
                    No MRs match &ldquo;{repSearch}&rdquo;.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Step 3: Selective Report Parts */}
          <div>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  3. Selective Report Parts ({sections.length} of {TEAM_COMMAND_SECTIONS.length} Active)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {(Object.keys(TEAM_COMMAND_PRESETS) as Array<keyof typeof TEAM_COMMAND_PRESETS>).map(
                  (presetKey) => {
                    const p = TEAM_COMMAND_PRESETS[presetKey];
                    const isExact =
                      sections.length === p.sections.length &&
                      p.sections.every((s) => sections.includes(s));
                    return (
                      <button
                        key={presetKey}
                        type="button"
                        onClick={() => updateSections([...p.sections])}
                        className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                          isExact
                            ? "bg-emerald-600 text-white"
                            : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {p.label}
                      </button>
                    );
                  }
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {TEAM_COMMAND_SECTIONS.map((sec) => {
                const checked = sections.includes(sec.id);
                return (
                  <button
                    key={sec.id}
                    type="button"
                    role="checkbox"
                    aria-checked={checked}
                    onClick={() => toggleSection(sec.id)}
                    className={`rounded-2xl border p-3 text-left transition flex items-start gap-2.5 cursor-pointer ${
                      checked
                        ? "border-emerald-500 bg-emerald-50/50 ring-1 ring-emerald-500/20"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="mt-0.5 shrink-0">
                      {checked ? (
                        <CheckSquare size={16} className="text-emerald-600" />
                      ) : (
                        <Square size={16} className="text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900">{sec.label}</div>
                      <p className="text-[10.5px] text-slate-500 mt-0.5 leading-snug">
                        {sec.description}
                      </p>
                      <span className="inline-block mt-1.5 text-[9.5px] font-semibold text-slate-400">
                        Sheet: {sec.sheetName}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="border-t border-slate-200 bg-slate-50 px-6 py-4 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="text-xs text-slate-600">
            <span className="font-bold text-slate-900">{effectiveCount}</span> MRs ·{" "}
            <span className="font-bold text-slate-900">{sections.length}</span> sections ·{" "}
            <span className="text-emerald-700 font-semibold">Auto-Watermarked</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={downloadingFormat !== null}
              onClick={() => handleGenerate("CSV")}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-sky-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FileText size={14} className="text-sky-600" />
              {downloadingFormat === "CSV" ? "Exporting…" : "CSV"}
            </button>
            <button
              type="button"
              disabled={downloadingFormat !== null}
              onClick={() => handleGenerate("HTML")}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-indigo-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FileCode2 size={14} className="text-indigo-600" />
              {downloadingFormat === "HTML" ? "Exporting…" : "HTML"}
            </button>
            <button
              type="button"
              disabled={downloadingFormat !== null}
              onClick={() => handleGenerate("JSON")}
              className="px-3 py-2 rounded-xl border border-slate-200 bg-white hover:bg-amber-50 text-xs font-semibold text-slate-700 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <FileJson size={14} className="text-amber-600" />
              {downloadingFormat === "JSON" ? "Exporting…" : "JSON"}
            </button>
            <button
              type="button"
              disabled={downloadingFormat !== null}
              onClick={() => handleGenerate("PRINT")}
              className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              <Printer size={14} className="text-slate-700" />
              {downloadingFormat === "PRINT" ? "Preparing…" : "Print / PDF"}
            </button>
            <button
              type="button"
              disabled={downloadingFormat !== null}
              onClick={() => handleGenerate("XLSX")}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-sm flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              {downloadingFormat === "XLSX" ? (
                <Download size={14} className="animate-bounce" />
              ) : (
                <FileSpreadsheet size={14} />
              )}
              {downloadingFormat === "XLSX" ? "Generating .xlsx…" : "Download Excel (.xlsx)"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
