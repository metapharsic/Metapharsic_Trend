"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  Clock,
  Download,
  MapPin,
  Navigation,
  Phone,
  Stethoscope,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import type {
  TeamCallLogRow,
  TeamCommandPreset,
  TeamCommandRow,
} from "@/lib/team-command-logic";

interface TeamRepInspectDrawerProps {
  rep: TeamCommandRow | null;
  onClose: () => void;
  preset: TeamCommandPreset;
  startDate: string;
  endDate: string;
  onOpenFullDashboard: (employeeId: string) => void;
  onOpenRepExport: (employeeId: string) => void;
}

function currencyInr(v: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(Number(v) || 0));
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

export function TeamRepInspectDrawer({
  rep,
  onClose,
  preset,
  startDate,
  endDate,
  onOpenFullDashboard,
  onOpenRepExport,
}: TeamRepInspectDrawerProps) {
  const [callLogs, setCallLogs] = useState<TeamCallLogRow[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [logSearch, setLogSearch] = useState("");

  useEffect(() => {
    if (!rep) return;
    setLogSearch("");
    setLoadingLogs(true);
    const qs = new URLSearchParams({
      preset,
      employeeId: rep.employeeId,
      includeCallLogs: "1",
    });
    if (preset === "CUSTOM" && startDate && endDate) {
      qs.set("startDate", startDate);
      qs.set("endDate", endDate);
    }
    apiClient
      .get(`/api/manager/dashboard/team-today?${qs.toString()}`)
      .then((res) => {
        setCallLogs(res.data?.data?.callLogs ?? []);
      })
      .catch(() => setCallLogs([]))
      .finally(() => setLoadingLogs(false));
  }, [rep?.employeeId, preset, startDate, endDate]);

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    if (!q) return callLogs;
    return callLogs.filter(
      (c) =>
        c.entityName.toLowerCase().includes(q) ||
        c.purpose.toLowerCase().includes(q) ||
        c.territoryName.toLowerCase().includes(q) ||
        c.beatName.toLowerCase().includes(q)
    );
  }, [callLogs, logSearch]);

  if (!rep) return null;

  const mapsUrl =
    rep.lastLatitude !== null && rep.lastLongitude !== null
      ? `https://www.google.com/maps?q=${rep.lastLatitude},${rep.lastLongitude}`
      : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end"
      role="dialog"
      aria-modal="true"
      aria-label={`Quick inspect ${rep.name}`}
    >
      <div className="w-full max-w-xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col">
        {/* Drawer Header */}
        <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-display font-bold">{rep.name}</h3>
              {rep.isLocked && (
                <span className="rounded-full bg-red-500/20 border border-red-400/40 px-2 py-0.5 text-[10px] font-bold text-red-200">
                  Account Locked
                </span>
              )}
            </div>
            <p className="text-xs text-slate-300 mt-0.5 flex items-center gap-1.5 flex-wrap">
              <MapPin size={12} className="text-emerald-400" />
              <span>{rep.territory}</span>
              <span>·</span>
              <span>Mgr: {rep.managerName}</span>
              {rep.phone && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Phone size={11} /> {rep.phone}
                  </span>
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>

        {/* Drawer Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Metrics Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Attendance</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">{rep.attendanceStatus}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {rep.presentDays} present · {(rep.shiftMinutes / 60).toFixed(1)} hrs
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">GPS &amp; Route</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">{rep.gpsStatus}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {rep.distanceKm.toFixed(1)} km · {rep.pingCount} pings
                {rep.mockedPingCount > 0 ? ` (${rep.mockedPingCount} mocked!)` : ""}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Calls (Doc / Chem)</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {rep.callsToday} ({rep.doctorCalls} / {rep.chemistCalls})
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                CQS: {rep.avgCqsScore ?? "—"} · Boxes: {rep.totalBoxesPlaced}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-emerald-50/50 p-3">
              <div className="text-[10px] font-bold uppercase text-emerald-700">Net Sales (Ex-GST)</div>
              <div className="text-sm font-bold text-emerald-900 mt-0.5">{currencyInr(rep.netSales)}</div>
              <div className="text-[11px] text-emerald-700 mt-0.5">
                {rep.ordersCount} orders · {rep.targetAchievementPct.toFixed(1)}% of {currencyInr(rep.periodTarget)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Collections</div>
              <div className="text-sm font-bold text-teal-800 mt-0.5">{currencyInr(rep.collectionToday)}</div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {rep.collectionsCount} receipts · Exp: {currencyInr(rep.expenseClaimed)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-500">Tour &amp; Anomalies</div>
              <div className="text-sm font-bold text-slate-900 mt-0.5">
                {rep.tourCompliancePct !== null ? `${rep.tourCompliancePct}%` : "No Plan"}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {rep.completedPlannedStops}/{rep.plannedStops} stops · {rep.anomalyCount} anomalies
              </div>
            </div>
          </div>

          {/* Last GPS Coordinate Box */}
          <div className="rounded-2xl border border-slate-200 p-3.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5 text-xs">
              <Navigation size={15} className="text-indigo-600 shrink-0" />
              <div>
                <div className="font-semibold text-slate-900">
                  Last Fix: {fmtDateTime(rep.lastFixAt)}
                  {rep.minutesSinceLastFix !== null ? ` (${rep.minutesSinceLastFix}m ago)` : ""}
                </div>
                <div className="text-[11px] text-slate-500">
                  {rep.lastLatitude !== null
                    ? `Lat ${rep.lastLatitude}, Lng ${rep.lastLongitude}`
                    : "No GPS fix recorded in selected window"}
                </div>
              </div>
            </div>
            {mapsUrl && (
              <a
                href={mapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs font-semibold text-indigo-600 hover:underline inline-flex items-center gap-1"
              >
                View Map <ArrowUpRight size={13} />
              </a>
            )}
          </div>

          {/* Period Visit Timeline */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                <Stethoscope size={14} className="text-indigo-600" />
                Period Visit &amp; Detailing Log ({callLogs.length})
              </h4>
            </div>

            <ScrollSearchBar
              value={logSearch}
              onChange={setLogSearch}
              placeholder="Filter rep call log…"
              matchedCount={filteredLogs.length}
              totalCount={callLogs.length}
              accent="slate"
            />

            <div className="rounded-2xl border border-slate-200 divide-y divide-slate-100 max-h-80 overflow-y-auto">
              {loadingLogs ? (
                <div className="p-6 text-center text-xs text-slate-400">Loading period calls…</div>
              ) : filteredLogs.length === 0 ? (
                <div className="p-6 text-center text-xs text-slate-400">
                  No field visits match in this reporting window.
                </div>
              ) : (
                filteredLogs.map((c) => (
                  <div key={c.visitId} className="p-3 hover:bg-slate-50/70">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-slate-900">{c.entityName}</span>
                        <span className="ml-1.5 text-[10px] font-semibold uppercase text-indigo-600 bg-indigo-50 px-1.5 py-0.5 rounded">
                          {c.entityType}
                        </span>
                        {c.anomalyFlag && (
                          <span className="ml-1.5 inline-flex items-center gap-0.5 text-[10px] font-bold text-red-700 bg-red-50 px-1.5 py-0.5 rounded">
                            <AlertTriangle size={10} /> Anomaly
                          </span>
                        )}
                      </div>
                      <span className="text-[10.5px] text-slate-400 whitespace-nowrap flex items-center gap-1">
                        <Clock size={10} /> {fmtDateTime(c.dateTime)}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600 mt-1">{c.purpose}</div>
                    {c.feedback && (
                      <div className="text-[10.5px] text-slate-500 mt-0.5 italic">
                        &ldquo;{c.feedback}&rdquo;
                      </div>
                    )}
                    <div className="text-[10px] text-slate-400 mt-1 flex flex-wrap gap-2">
                      <span>{c.territoryName}</span>
                      {c.beatName && <span>Beat: {c.beatName}</span>}
                      {c.receptiveness && <span>Receptiveness: {c.receptiveness}</span>}
                      {c.cqsScore !== null && <span>CQS: {c.cqsScore}</span>}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="border-t border-slate-200 bg-slate-50 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={() => onOpenRepExport(rep.employeeId)}
            className="px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-800 flex items-center gap-1.5 transition cursor-pointer"
          >
            <Download size={14} className="text-emerald-600" />
            Export Selective Dossier
          </button>
          <button
            type="button"
            onClick={() => onOpenFullDashboard(rep.employeeId)}
            className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
          >
            Open Full MR Dashboard
            <ArrowUpRight size={14} />
          </button>
        </div>
      </div>
    </div>
  );
}
