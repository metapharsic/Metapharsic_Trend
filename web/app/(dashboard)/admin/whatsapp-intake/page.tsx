"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  MessageSquare,
  Upload,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Box,
  Pill,
  Gift,
  IndianRupee,
  Clock,
  Terminal,
  ChevronDown,
  Save,
  AlertCircle,
  Search,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";

type EventType = "BOXES_PLACED" | "PRODUCT_PLACED" | "SAMPLE_GIVEN" | "CASH_COLLECTED" | "UNKNOWN";

interface IntakeRow {
  id: string;
  groupName: string;
  source: string;
  messageTimestamp: string;
  senderPhone: string | null;
  senderName: string | null;
  rawMessage: string;
  eventType: EventType;
  status: "PENDING" | "APPROVED" | "DISMISSED";
  employeeId: string | null;
  chemistId: string | null;
  chemistNameRaw: string | null;
  doctorId: string | null;
  doctorNameRaw: string | null;
  productId: string | null;
  productNameRaw: string | null;
  quantity: number | null;
  amount: number | null;
  confidence: number;
  linkedVisitId: string | null;
  linkedCollectionId: string | null;
  linkedSampleId: string | null;
  employee: { id: string; firstName: string; lastName: string; phone: string } | null;
}

interface DashboardData {
  groupName: string;
  rows: IntakeRow[];
  summary: {
    pendingCount: number;
    pendingBoxes: number;
    approvedBoxes: number;
    approvedProductPlaced: number;
    approvedSamples: number;
    approvedCash: number;
  };
  perMrSummary: Array<{
    employeeId: string;
    employeeName: string;
    pendingCount: number;
    boxesPlaced: number;
    productPlaced: number;
    samplesGiven: number;
    cashCollected: number;
  }>;
  options: {
    employees: Array<{ id: string; name: string; role: string; phone: string }>;
    chemists: Array<{ id: string; name: string }>;
    doctors: Array<{ id: string; name: string }>;
    products: Array<{ id: string; name: string; sku: string }>;
  };
}

const EVENT_LABELS: Record<EventType, { label: string; badge: string }> = {
  BOXES_PLACED: { label: "Boxes Placed", badge: "bg-indigo-100 text-indigo-800 border-indigo-200" },
  PRODUCT_PLACED: { label: "Meta* Placed", badge: "bg-purple-100 text-purple-800 border-purple-200" },
  SAMPLE_GIVEN: { label: "Sample Given", badge: "bg-amber-100 text-amber-800 border-amber-200" },
  CASH_COLLECTED: { label: "Cash Collected", badge: "bg-emerald-100 text-emerald-800 border-emerald-200" },
  UNKNOWN: { label: "Needs Review", badge: "bg-slate-100 text-slate-700 border-slate-200" },
};

export default function WhatsAppGroupIntakePage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [eventFilter, setEventFilter] = useState("ALL");
  const [mrFilter, setMrFilter] = useState("ALL");
  const [searchQ, setSearchQ] = useState("");

  const [pasteText, setPasteText] = useState("");
  const [importing, setImporting] = useState(false);
  const [showSetup, setShowSetup] = useState(false);

  const [drafts, setDrafts] = useState<Record<string, Partial<IntakeRow>>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadData = useCallback(() => {
    setLoading(true);
    apiClient
      .get("/api/admin/whatsapp-intake", {
        params: {
          status: statusFilter,
          eventType: eventFilter,
          employeeId: mrFilter,
          ...(searchQ.trim() ? { q: searchQ.trim() } : {}),
        },
      })
      .then((res) => setData(res.data.data))
      .catch((err) => {
        setNotice({
          type: "error",
          text: err?.response?.data?.error?.message || "Failed to load WhatsApp group intake queue.",
        });
      })
      .finally(() => setLoading(false));
  }, [statusFilter, eventFilter, mrFilter, searchQ]);

  useEffect(() => {
    const t = setTimeout(loadData, 200);
    return () => clearTimeout(t);
  }, [loadData]);

  const handleImport = async (rawText: string, source: "MANUAL_PASTE" | "CHAT_EXPORT") => {
    if (!rawText.trim()) return;
    setImporting(true);
    setNotice(null);
    try {
      const res = await apiClient.post("/api/admin/whatsapp-intake/import", {
        rawText,
        source,
      });
      const r = res.data.data;
      setNotice({
        type: "success",
        text: `Read ${r.messagesRead} message(s): parsed ${r.parsedCount} event(s), added ${r.insertedCount} new (${r.duplicateCount} duplicates skipped).`,
      });
      setPasteText("");
      setStatusFilter("PENDING");
      loadData();
    } catch (err: any) {
      setNotice({
        type: "error",
        text: err?.response?.data?.error?.message || "Import failed.",
      });
    } finally {
      setImporting(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    e.target.value = "";
    await handleImport(text, "CHAT_EXPORT");
  };

  const getDraftValue = <K extends keyof IntakeRow>(row: IntakeRow, key: K): IntakeRow[K] => {
    const d = drafts[row.id];
    if (d && key in d) return d[key] as IntakeRow[K];
    return row[key];
  };

  const updateDraft = (id: string, patch: Partial<IntakeRow>) => {
    setDrafts((prev) => ({ ...prev, [id]: { ...(prev[id] || {}), ...patch } }));
  };

  const saveDraft = async (row: IntakeRow, quiet = false) => {
    const d = drafts[row.id];
    if (!d) return true;
    setBusyId(row.id);
    try {
      await apiClient.patch(`/api/admin/whatsapp-intake/${row.id}`, {
        eventType: d.eventType ?? row.eventType,
        employeeId: d.employeeId !== undefined ? d.employeeId : row.employeeId,
        chemistId: d.chemistId !== undefined ? d.chemistId : row.chemistId,
        productId: d.productId !== undefined ? d.productId : row.productId,
        quantity: d.quantity !== undefined ? d.quantity : row.quantity,
        amount: d.amount !== undefined ? d.amount : row.amount,
      });
      setDrafts((prev) => {
        const next = { ...prev };
        delete next[row.id];
        return next;
      });
      if (!quiet) {
        setNotice({ type: "success", text: "Entry updated." });
        loadData();
      }
      return true;
    } catch (err: any) {
      setNotice({ type: "error", text: err?.response?.data?.error?.message || "Failed to save changes." });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleApprove = async (row: IntakeRow) => {
    const saved = await saveDraft(row, true);
    if (!saved) return;
    setBusyId(row.id);
    setNotice(null);
    try {
      await apiClient.post(`/api/admin/whatsapp-intake/${row.id}/approve`);
      setNotice({
        type: "success",
        text: `Approved ${EVENT_LABELS[row.eventType].label} and posted to live records.`,
      });
      loadData();
    } catch (err: any) {
      setNotice({
        type: "error",
        text: err?.response?.data?.error?.message || "Could not approve entry.",
      });
    } finally {
      setBusyId(null);
    }
  };

  const handleDismiss = async (row: IntakeRow) => {
    setBusyId(row.id);
    try {
      await apiClient.patch(`/api/admin/whatsapp-intake/${row.id}`, { status: "DISMISSED" });
      setNotice({ type: "success", text: "Entry dismissed." });
      loadData();
    } catch (err: any) {
      setNotice({ type: "error", text: err?.response?.data?.error?.message || "Could not dismiss entry." });
    } finally {
      setBusyId(null);
    }
  };

  const s = data?.summary;
  const opts = data?.options;

  return (
    <div className="space-y-6 pb-16 max-w-7xl mx-auto">
      {/* Hero Header */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-emerald-950 to-slate-900 border border-emerald-900/50 p-6 sm:p-8 text-white shadow-2xl">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-[11px] font-bold text-emerald-300">
              <MessageSquare size={13} />
              {data?.groupName || "Metapharsic-MR Group"} • Read-Only Intake
            </div>
            <h1 className="text-2xl sm:text-3xl font-black font-display tracking-tight">
              WhatsApp Group Field Activity Intake
            </h1>
            <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
              Extracts <b>boxes placed</b>, <b>meta* placements</b>, <b>samples given</b>, and <b>cash collected</b> against each MR.
              Every entry lands in <b>Pending Review</b> so nothing overwrites live data until you approve.
            </p>
          </div>
          <button
            onClick={loadData}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold shrink-0"
          >
            <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
          </button>
        </div>

        {/* Summary Cards */}
        <div className="mt-6 grid grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="bg-white/[0.06] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[10px] font-bold text-amber-300 uppercase flex items-center gap-1">
              <Clock size={12} /> Pending Review
            </p>
            <p className="text-xl font-black mt-1 tabular-nums">{s?.pendingCount ?? 0}</p>
            <p className="text-[11px] text-slate-400">{s?.pendingBoxes ?? 0} boxes waiting</p>
          </div>
          <div className="bg-white/[0.06] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[10px] font-bold text-indigo-300 uppercase flex items-center gap-1">
              <Box size={12} /> Boxes Placed
            </p>
            <p className="text-xl font-black mt-1 tabular-nums">{s?.approvedBoxes ?? 0}</p>
            <p className="text-[11px] text-slate-400">Approved total</p>
          </div>
          <div className="bg-white/[0.06] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[10px] font-bold text-purple-300 uppercase flex items-center gap-1">
              <Pill size={12} /> Meta* Placed
            </p>
            <p className="text-xl font-black mt-1 tabular-nums">{s?.approvedProductPlaced ?? 0}</p>
            <p className="text-[11px] text-slate-400">Approved units</p>
          </div>
          <div className="bg-white/[0.06] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[10px] font-bold text-amber-200 uppercase flex items-center gap-1">
              <Gift size={12} /> Samples Given
            </p>
            <p className="text-xl font-black mt-1 tabular-nums">{s?.approvedSamples ?? 0}</p>
            <p className="text-[11px] text-slate-400">Approved qty</p>
          </div>
          <div className="bg-white/[0.06] border border-white/10 rounded-2xl p-3.5">
            <p className="text-[10px] font-bold text-emerald-300 uppercase flex items-center gap-1">
              <IndianRupee size={12} /> Cash Collected
            </p>
            <p className="text-xl font-black mt-1 tabular-nums">
              ₹{(s?.approvedCash ?? 0).toLocaleString("en-IN")}
            </p>
            <p className="text-[11px] text-slate-400">Posted to ledger</p>
          </div>
        </div>
      </div>

      {notice && (
        <div
          className={`px-4 py-3 rounded-2xl text-xs font-semibold flex items-center justify-between gap-2 border ${
            notice.type === "success"
              ? "bg-emerald-50 border-emerald-200 text-emerald-900"
              : "bg-rose-50 border-rose-200 text-rose-900"
          }`}
        >
          <span className="flex items-center gap-2">
            {notice.type === "success" ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
            {notice.text}
          </span>
          <button onClick={() => setNotice(null)} className="opacity-70 hover:opacity-100">Dismiss</button>
        </div>
      )}

      {/* Paste / Export Import Card */}
      <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Import from Metapharsic-MR Group (₹0, Zero Ban Risk)</h2>
            <p className="text-xs text-slate-500">
              Upload WhatsApp <b>Export Chat → Without Media (.txt)</b> or paste messages directly. Duplicates are skipped automatically.
            </p>
          </div>
          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shrink-0">
            <Upload size={14} /> Upload .txt Export
            <input type="file" accept=".txt,text/plain" onChange={handleFileUpload} className="hidden" />
          </label>
        </div>

        <textarea
          rows={4}
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          placeholder={`Example:\n24/12/26, 6:15 pm - Abdul Mannan: Given sample 2 meta sp at Health Point; placed 5 boxes Metace-P; cash collected ₹2,500`}
          className="w-full p-3 rounded-xl border border-slate-200 bg-slate-50 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
        />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setShowSetup(!showSetup)}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-800 inline-flex items-center gap-1"
          >
            <Terminal size={13} />
            Live Spare-SIM Listener Setup (Baileys Sidecar)
            <ChevronDown size={13} className={`transition-transform ${showSetup ? "rotate-180" : ""}`} />
          </button>

          <button
            type="button"
            disabled={importing || !pasteText.trim()}
            onClick={() => handleImport(pasteText, "MANUAL_PASTE")}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold disabled:opacity-50"
          >
            <MessageSquare size={14} />
            {importing ? "Parsing…" : "Parse into Review Queue"}
          </button>
        </div>

        {showSetup && (
          <div className="p-4 rounded-xl bg-slate-950 text-slate-200 font-mono text-[11px] space-y-2 leading-relaxed">
            <p className="text-emerald-400 font-bold">Optional Live Read-Only Listener (run on VPS with a dedicated spare SIM):</p>
            <pre className="whitespace-pre-wrap text-slate-300">{`# 1. Add these env vars to VPS /u01/apps/Metapharsic_MrTracker/web/.env
WHATSAPP_GROUP_NAME="Metapharsic-MR Group"
WHATSAPP_GROUP_INGEST_SECRET="<generate-random-32-char-secret>"

# 2. Install Baileys in an isolated folder (keeps Next.js build slim)
mkdir -p /u01/apps/wa-listener && cd /u01/apps/wa-listener
npm init -y && npm install @whiskeysockets/baileys qrcode-terminal pino

# 3. Copy & run listener (scan QR with spare WhatsApp number, then add it to Metapharsic-MR Group)
cp /u01/apps/Metapharsic_MrTracker/web/scripts/whatsapp-group-listener.ts .
WA_INGEST_URL="http://127.0.0.1:3000/api/whatsapp/group-ingest" \\
WHATSAPP_GROUP_NAME="Metapharsic-MR Group" \\
WHATSAPP_GROUP_INGEST_SECRET="<same-secret>" \\
npx tsx whatsapp-group-listener.ts`}</pre>
            <p className="text-amber-300 text-[10px]">
              Strictly read-only — never sends messages. Ignores all chats except Metapharsic-MR Group.
            </p>
          </div>
        )}
      </div>

      {/* Per-MR Boxes & Activity Summary */}
      {(data?.perMrSummary?.length ?? 0) > 0 && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-900">Boxes &amp; Field Activity by MR (Pending + Approved)</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <th className="px-4 py-2.5 font-bold">MR</th>
                  <th className="px-4 py-2.5 font-bold text-right">Boxes Placed</th>
                  <th className="px-4 py-2.5 font-bold text-right">Meta* Placed</th>
                  <th className="px-4 py-2.5 font-bold text-right">Samples Given</th>
                  <th className="px-4 py-2.5 font-bold text-right">Cash Collected</th>
                  <th className="px-4 py-2.5 font-bold text-right">Pending</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data!.perMrSummary.map((mr) => (
                  <tr key={mr.employeeId} className="hover:bg-slate-50/70">
                    <td className="px-4 py-2.5 font-bold text-slate-900">{mr.employeeName}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-indigo-700">{mr.boxesPlaced}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-bold text-purple-700">{mr.productPlaced}</td>
                    <td className="px-4 py-2.5 text-right font-mono text-amber-700">{mr.samplesGiven}</td>
                    <td className="px-4 py-2.5 text-right font-mono font-semibold text-emerald-700">
                      ₹{mr.cashCollected.toLocaleString("en-IN")}
                    </td>
                    <td className="px-4 py-2.5 text-right font-mono">{mr.pendingCount}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Review Queue */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(["PENDING", "APPROVED", "DISMISSED", "ALL"] as const).map((st) => (
              <button
                key={st}
                onClick={() => setStatusFilter(st)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold ${
                  statusFilter === st ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {st}
              </button>
            ))}

            <select
              value={eventFilter}
              onChange={(e) => setEventFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl text-xs border border-slate-200 bg-slate-50 font-semibold"
            >
              <option value="ALL">All Types</option>
              <option value="BOXES_PLACED">Boxes Placed</option>
              <option value="PRODUCT_PLACED">Meta* Placed</option>
              <option value="SAMPLE_GIVEN">Sample Given</option>
              <option value="CASH_COLLECTED">Cash Collected</option>
            </select>

            <select
              value={mrFilter}
              onChange={(e) => setMrFilter(e.target.value)}
              className="px-3 py-1.5 rounded-xl text-xs border border-slate-200 bg-slate-50 font-semibold"
            >
              <option value="ALL">All MRs</option>
              {(opts?.employees || []).map((e) => (
                <option key={e.id} value={e.id}>{e.name}</option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Search size={13} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search message, shop, product…"
              className="pl-8 pr-3 py-1.5 rounded-xl border border-slate-200 text-xs bg-slate-50"
            />
          </div>
        </div>

        {loading ? (
          <div className="py-12 text-center text-xs text-slate-400">Loading intake queue…</div>
        ) : (data?.rows?.length ?? 0) === 0 ? (
          <div className="py-14 text-center text-xs text-slate-400">
            No messages in this filter. Paste or upload a WhatsApp export above to start.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs min-w-[980px]">
              <thead>
                <tr className="bg-slate-50 text-left text-[11px] uppercase text-slate-500 border-b border-slate-200">
                  <th className="px-3 py-3 font-bold">Time &amp; Raw Message</th>
                  <th className="px-3 py-3 font-bold">Type</th>
                  <th className="px-3 py-3 font-bold">MR</th>
                  <th className="px-3 py-3 font-bold">Chemist</th>
                  <th className="px-3 py-3 font-bold">Product</th>
                  <th className="px-3 py-3 font-bold">Qty / ₹</th>
                  <th className="px-3 py-3 font-bold text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data!.rows.map((row) => {
                  const locked = row.status === "APPROVED";
                  const curType = getDraftValue(row, "eventType");
                  const isCash = curType === "CASH_COLLECTED";
                  const hasDraft = Boolean(drafts[row.id]);
                  return (
                    <tr key={row.id} className="hover:bg-slate-50/70 align-top">
                      <td className="px-3 py-3 max-w-[260px]">
                        <div className="flex items-center gap-1.5 text-[10px] text-slate-500 font-mono">
                          <span>{new Date(row.messageTimestamp).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                          <span>•</span>
                          <span>{row.senderName || row.senderPhone || "Unknown"}</span>
                          <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">{Math.round(row.confidence * 100)}%</span>
                        </div>
                        <p className="mt-1 text-slate-800 whitespace-pre-wrap break-words">{row.rawMessage}</p>
                      </td>

                      <td className="px-3 py-3">
                        {locked ? (
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[10px] font-bold border ${EVENT_LABELS[row.eventType].badge}`}>
                            {EVENT_LABELS[row.eventType].label}
                          </span>
                        ) : (
                          <select
                            value={curType}
                            onChange={(e) => updateDraft(row.id, { eventType: e.target.value as EventType })}
                            className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] font-bold bg-white"
                          >
                            <option value="BOXES_PLACED">Boxes Placed</option>
                            <option value="PRODUCT_PLACED">Meta* Placed</option>
                            <option value="SAMPLE_GIVEN">Sample Given</option>
                            <option value="CASH_COLLECTED">Cash Collected</option>
                            <option value="UNKNOWN">Needs Review</option>
                          </select>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        <select
                          disabled={locked}
                          value={getDraftValue(row, "employeeId") || ""}
                          onChange={(e) => updateDraft(row.id, { employeeId: e.target.value || null })}
                          className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white max-w-[150px] disabled:bg-slate-100"
                        >
                          <option value="">Select MR…</option>
                          {(opts?.employees || []).map((e) => (
                            <option key={e.id} value={e.id}>{e.name}</option>
                          ))}
                        </select>
                      </td>

                      <td className="px-3 py-3">
                        <select
                          disabled={locked}
                          value={getDraftValue(row, "chemistId") || ""}
                          onChange={(e) => updateDraft(row.id, { chemistId: e.target.value || null })}
                          className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white max-w-[170px] disabled:bg-slate-100"
                        >
                          <option value="">{row.chemistNameRaw ? `Unmatched: ${row.chemistNameRaw}` : "Optional / Select…"}</option>
                          {(opts?.chemists || []).map((c) => (
                            <option key={c.id} value={c.id}>{c.name}</option>
                          ))}
                        </select>
                      </td>

                      <td className="px-3 py-3">
                        {isCash ? (
                          <span className="text-slate-400">—</span>
                        ) : (
                          <select
                            disabled={locked}
                            value={getDraftValue(row, "productId") || ""}
                            onChange={(e) => updateDraft(row.id, { productId: e.target.value || null })}
                            className="px-2 py-1 border border-slate-200 rounded-lg text-[11px] bg-white max-w-[140px] disabled:bg-slate-100"
                          >
                            <option value="">{row.productNameRaw ? `Raw: ${row.productNameRaw}` : "Select product…"}</option>
                            {(opts?.products || []).map((p) => (
                              <option key={p.id} value={p.id}>{p.name}</option>
                            ))}
                          </select>
                        )}
                      </td>

                      <td className="px-3 py-3">
                        {isCash ? (
                          <input
                            type="number"
                            disabled={locked}
                            step="0.01"
                            value={getDraftValue(row, "amount") ?? ""}
                            onChange={(e) => updateDraft(row.id, { amount: e.target.value ? Number(e.target.value) : null })}
                            className="w-24 px-2 py-1 border border-slate-200 rounded-lg text-[11px] font-mono bg-white disabled:bg-slate-100"
                            placeholder="₹ amt"
                          />
                        ) : (
                          <input
                            type="number"
                            disabled={locked}
                            min={1}
                            value={getDraftValue(row, "quantity") ?? ""}
                            onChange={(e) => updateDraft(row.id, { quantity: e.target.value ? Number(e.target.value) : null })}
                            className="w-20 px-2 py-1 border border-slate-200 rounded-lg text-[11px] font-mono bg-white disabled:bg-slate-100"
                            placeholder="qty"
                          />
                        )}
                      </td>

                      <td className="px-3 py-3 text-right whitespace-nowrap space-x-1.5">
                        {row.status === "APPROVED" ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                            <CheckCircle2 size={12} /> Posted
                          </span>
                        ) : row.status === "DISMISSED" ? (
                          <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-500 font-bold text-[10px]">
                            Dismissed
                          </span>
                        ) : (
                          <>
                            {hasDraft && (
                              <button
                                disabled={busyId === row.id}
                                onClick={() => saveDraft(row)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold"
                                title="Save edits"
                              >
                                <Save size={12} />
                              </button>
                            )}
                            <button
                              disabled={busyId === row.id}
                              onClick={() => handleApprove(row)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold disabled:opacity-50"
                            >
                              <CheckCircle2 size={12} /> Approve
                            </button>
                            <button
                              disabled={busyId === row.id}
                              onClick={() => handleDismiss(row)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold disabled:opacity-50"
                              title="Dismiss"
                            >
                              <XCircle size={12} />
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
