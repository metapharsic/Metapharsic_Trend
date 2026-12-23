"use client";

import React, { useState, useEffect } from "react";
import {
  Sparkles,
  ShieldCheck,
  GitCommit,
  FileCode,
  Layers,
  ArrowRight,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  Download,
  Bot,
  Terminal,
  Lock,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { SoftwareUpdateDiffReview, AgentTelemetryStatus } from "@/services/software-update-agents.service";

interface SystemUpdateModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplied?: () => void;
}

export function SystemUpdateModal({ isOpen, onClose, onApplied }: SystemUpdateModalProps) {
  const [activeTab, setActiveTab] = useState<"COMMITS" | "DIFFS" | "IMPACT">("COMMITS");
  const [reviewData, setReviewData] = useState<SoftwareUpdateDiffReview | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [applySuccess, setApplySuccess] = useState<string | null>(null);
  const [logs, setLogs] = useState<string[]>([]);
  const [selectedFileIndex, setSelectedFileIndex] = useState(0);
  const [expandedAgentId, setExpandedAgentId] = useState<string | null>(null);

  const loadDiffReview = () => {
    setLoading(true);
    setLoadError(null);
    setSelectedFileIndex(0);
    apiClient
      .get("/api/system/update/diff")
      .then((res) => setReviewData(res.data.data.diffReview))
      .catch((err) => {
        const msg = err?.response?.data?.error?.message || err?.message || "Failed to fetch update diff review.";
        setLoadError(msg);
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!isOpen) return;
    setApplyError(null);
    setApplySuccess(null);
    setLogs([]);
    loadDiffReview();
  }, [isOpen]);

  if (!isOpen) return null;

  const handleApplyUpgrade = async () => {
    const isUpToDate = !reviewData?.status?.updateAvailable;
    const prompt = isUpToDate
      ? "Run a production rebuild & PM2 reload of the current installed version?"
      : `Build & reload update ${reviewData?.status?.targetVersion} (#${reviewData?.status?.targetCommitHash})?`;
    if (typeof window !== "undefined" && !window.confirm(prompt)) return;

    setApplying(true);
    setApplyError(null);
    setApplySuccess(null);
    setLogs(["[START] Executing real build & PM2 reload pipeline..."]);

    try {
      const res = await apiClient.post("/api/system/update/apply");
      const data = res.data.data?.result;
      setLogs((prev) => [...prev, ...((data?.fileLogs as string[]) || [])]);

      if (data?.success) {
        setApplySuccess(data.message || "Build and PM2 reload succeeded.");
        if (onApplied) onApplied();
      } else {
        setApplyError(data?.message || "Build or reload reported failures. Check console logs below.");
      }
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err?.message || "Failed to apply update.";
      setApplyError(msg);
      setLogs((prev) => [...prev, `[ERROR] ${msg}`]);
    } finally {
      setApplying(false);
    }
  };

  const status = reviewData?.status;
  const telemetry: AgentTelemetryStatus[] = status?.agentTelemetry || [];
  const selectedFile = reviewData?.fileDiffs[selectedFileIndex];
  const expandedAgent = telemetry.find((a) => a.id === expandedAgentId) || null;
  const hasNewCommits = Boolean(status?.updateAvailable && (status?.commitsCount || 0) > 0);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-8 shadow-2xl space-y-6 border border-slate-200 animate-in fade-in zoom-in duration-200 my-8">
        {/* Header Banner */}
        <div className="bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 text-white shadow-xl relative overflow-hidden border border-slate-800">
          <div className="absolute right-0 top-0 translate-x-12 -translate-y-12 w-80 h-80 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
          <div className="relative z-10 flex justify-between items-start gap-4">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                {hasNewCommits ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    <Download size={12} /> {status?.commitsCount} New Commit(s) Available
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold tracking-wide uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle2 size={12} /> Up to Date
                  </span>
                )}
                {status?.mode && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-medium bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                    <ShieldCheck size={12} /> {status.mode === "LOCAL_OPERATOR" ? "Local Windows Operator" : "Hosted VPS"}
                  </span>
                )}
              </div>
              <h2 className="text-xl sm:text-2xl font-bold tracking-tight">
                {hasNewCommits ? "Software Upgrade Review" : "Release Diagnostics & Rebuild"}
              </h2>
              {status && (
                <div className="flex items-center gap-2 text-xs text-slate-300 mt-1 font-mono flex-wrap">
                  <span>
                    {status.currentVersion} (#{status.currentCommitHash})
                  </span>
                  <ArrowRight size={14} className="text-indigo-400" />
                  <span className={hasNewCommits ? "text-amber-300 font-bold" : "text-emerald-400 font-bold"}>
                    {status.targetVersion} (#{status.targetCommitHash})
                  </span>
                  <span className="bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-sans text-[10px]">
                    origin/{status.branch}
                  </span>
                </div>
              )}
            </div>

            <button
              onClick={onClose}
              disabled={applying}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors disabled:opacity-40"
              aria-label="Close modal"
            >
              <X size={20} />
            </button>
          </div>
        </div>

        {/* Loading / Error State */}
        {loading && (
          <div className="py-12 flex flex-col items-center justify-center text-slate-500 text-xs gap-2">
            <RefreshCw size={20} className="animate-spin text-indigo-600" />
            <span>Inspecting live Git status and diffs...</span>
          </div>
        )}

        {!loading && loadError && (
          <div className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-rose-600 shrink-0" />
              <span>{loadError}</span>
            </div>
            <button
              onClick={loadDiffReview}
              className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-bold hover:bg-rose-700"
            >
              Retry
            </button>
          </div>
        )}

        {!loading && reviewData && (
          <>
            {/* Status Banners for Apply Action */}
            {applySuccess && (
              <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
                <span>{applySuccess}</span>
              </div>
            )}
            {applyError && (
              <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-900 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={16} className="text-rose-600 shrink-0" />
                <span>{applyError}</span>
              </div>
            )}

            {/* Real Telemetry Cards */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Bot className="text-indigo-600" size={18} />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Release &amp; Environment Checks
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-slate-400">Click any card for details</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {telemetry.map((agent) => {
                  const badgeColor =
                    agent.status === "FAILED"
                      ? "bg-rose-100 text-rose-700 border-rose-200"
                      : agent.status === "SKIPPED"
                      ? "bg-amber-100 text-amber-700 border-amber-200"
                      : "bg-emerald-100 text-emerald-700 border-emerald-200";
                  return (
                    <div
                      key={agent.id}
                      onClick={() => setExpandedAgentId(expandedAgentId === agent.id ? null : agent.id)}
                      className={`bg-slate-50 rounded-xl p-3 border transition-colors cursor-pointer flex flex-col justify-between ${
                        expandedAgentId === agent.id ? "border-indigo-400 ring-1 ring-indigo-200" : "border-slate-200 hover:border-indigo-300"
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between mb-1 gap-1">
                          <span className="text-xs font-bold text-slate-800 truncate">{agent.name}</span>
                          <span className={`text-[9px] font-bold px-2 py-0.5 rounded-full border shrink-0 ${badgeColor}`}>
                            {agent.status}
                          </span>
                        </div>
                        <p className="text-[10px] text-slate-500 line-clamp-2">{agent.summary}</p>
                      </div>
                      <div className="mt-2 pt-2 border-t border-slate-200/60 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                        <span>{agent.latencyMs}ms</span>
                        <span>{Math.round(agent.confidence * 100)}%</span>
                      </div>
                    </div>
                  );
                })}
              </div>

              {expandedAgent && (
                <div className="p-3 rounded-xl bg-slate-900 text-slate-200 font-mono text-[11px] space-y-1">
                  <div className="text-indigo-300 font-bold">{expandedAgent.name} — {expandedAgent.role}</div>
                  {expandedAgent.details.map((d, i) => (
                    <div key={i} className="text-slate-300">• {d}</div>
                  ))}
                </div>
              )}
            </div>

            {/* Navigation Tabs */}
            <div className="border-b border-slate-200 flex items-center gap-6 text-sm font-semibold overflow-x-auto">
              <button
                onClick={() => setActiveTab("COMMITS")}
                className={`pb-3 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === "COMMITS"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <GitCommit size={16} />
                <span>{reviewData.isInstalledPreview ? "Recent Installed Commits" : "Incoming Commits"} ({reviewData.commitLogs.length})</span>
              </button>
              <button
                onClick={() => setActiveTab("DIFFS")}
                className={`pb-3 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === "DIFFS"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <FileCode size={16} />
                <span>Code Diff ({reviewData.fileDiffs.length})</span>
              </button>
              <button
                onClick={() => setActiveTab("IMPACT")}
                className={`pb-3 transition-colors border-b-2 flex items-center gap-1.5 whitespace-nowrap ${
                  activeTab === "IMPACT"
                    ? "border-indigo-600 text-indigo-600"
                    : "border-transparent text-slate-500 hover:text-slate-700"
                }`}
              >
                <Layers size={16} />
                <span>Safety &amp; Impact</span>
              </button>
            </div>

            {/* TAB 1: COMMITS */}
            {activeTab === "COMMITS" && (
              <div className="space-y-4 max-h-72 overflow-y-auto pr-1">
                <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-4 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-indigo-900 flex items-center gap-1.5">
                    <Sparkles size={14} className="text-indigo-600" />
                    {reviewData.isInstalledPreview ? "Currently Installed Release" : "What Will Be Updated"}
                  </h4>
                  <ul className="text-xs text-indigo-950 space-y-1 pl-4 list-disc">
                    {reviewData.releaseNotes.map((note, idx) => (
                      <li key={idx}>{note}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  {reviewData.commitLogs.map((commit, idx) => (
                    <div
                      key={commit.hash + idx}
                      className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                    >
                      <div className="flex items-start gap-3">
                        <div className="px-2 py-1 rounded-lg bg-slate-200 text-slate-700 font-mono text-xs font-bold shrink-0">
                          {commit.hash}
                        </div>
                        <div>
                          <p className="text-xs font-bold text-slate-900">{commit.message}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">{commit.author}</p>
                        </div>
                      </div>
                      <span className="text-[11px] text-slate-400 font-mono shrink-0">{commit.date}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* TAB 2: CODE DIFF */}
            {activeTab === "DIFFS" && (
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 max-h-80 overflow-hidden">
                <div className="md:col-span-1 border border-slate-200 rounded-xl overflow-y-auto max-h-80 divide-y divide-slate-100 bg-slate-50">
                  <div className="p-3 bg-slate-100 text-xs font-bold text-slate-700 uppercase tracking-wider">
                    {reviewData.isInstalledPreview ? "HEAD Commit Files" : "Changed Files"}
                  </div>
                  {reviewData.fileDiffs.length === 0 ? (
                    <div className="p-4 text-xs text-slate-400">No file diffs available.</div>
                  ) : (
                    reviewData.fileDiffs.map((file, idx) => (
                      <button
                        key={file.filename + idx}
                        onClick={() => setSelectedFileIndex(idx)}
                        className={`w-full p-3 text-left transition-colors flex flex-col gap-1 ${
                          selectedFileIndex === idx
                            ? "bg-indigo-600 text-white font-semibold"
                            : "hover:bg-slate-100 text-slate-700"
                        }`}
                      >
                        <span className="text-xs font-bold truncate block">{file.filename.split("/").pop()}</span>
                        <span className={`text-[10px] truncate ${selectedFileIndex === idx ? "text-indigo-100" : "text-slate-400"}`}>
                          {file.impactedComponent}
                        </span>
                        <div className="flex items-center gap-2 text-[10px] font-mono mt-0.5">
                          <span className={selectedFileIndex === idx ? "text-emerald-200" : "text-emerald-600"}>
                            +{file.additions}
                          </span>
                          <span className={selectedFileIndex === idx ? "text-rose-200" : "text-rose-600"}>
                            -{file.deletions}
                          </span>
                        </div>
                      </button>
                    ))
                  )}
                </div>

                <div className="md:col-span-2 border border-slate-800 rounded-xl bg-slate-950 p-4 font-mono text-xs overflow-y-auto max-h-80 text-slate-200 space-y-3">
                  {selectedFile ? (
                    <>
                      <div className="flex justify-between items-center pb-2 border-b border-slate-800 text-[11px] text-slate-400 gap-2">
                        <span className="truncate">{selectedFile.filename}</span>
                        <span className="text-emerald-400 shrink-0">+{selectedFile.additions} / -{selectedFile.deletions}</span>
                      </div>
                      <pre className="whitespace-pre-wrap leading-relaxed text-[11px] text-slate-300">
                        {selectedFile.diffSnippet.split("\n").map((line, lIdx) => {
                          const isAdd = line.startsWith("+") && !line.startsWith("+++");
                          const isDel = line.startsWith("-") && !line.startsWith("---");
                          return (
                            <div
                              key={lIdx}
                              className={
                                isAdd
                                  ? "bg-emerald-950/60 text-emerald-300 px-2 py-0.5 rounded"
                                  : isDel
                                  ? "bg-rose-950/60 text-rose-300 px-2 py-0.5 rounded"
                                  : "px-2 py-0.5 opacity-80"
                              }
                            >
                              {line || " "}
                            </div>
                          );
                        })}
                      </pre>
                    </>
                  ) : (
                    <div className="text-center text-slate-500 py-12">Select a file to inspect its git diff.</div>
                  )}
                </div>
              </div>
            )}

            {/* TAB 3: SAFETY & IMPACT */}
            {activeTab === "IMPACT" && (
              <div className="space-y-4 max-h-72 overflow-y-auto">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div
                    className={`rounded-2xl p-4 flex items-start gap-3 border ${
                      reviewData.impactSummary.isDatabaseSafe
                        ? "bg-emerald-50 border-emerald-200"
                        : "bg-amber-50 border-amber-200"
                    }`}
                  >
                    <ShieldCheck
                      className={reviewData.impactSummary.isDatabaseSafe ? "text-emerald-600 shrink-0 mt-0.5" : "text-amber-600 shrink-0 mt-0.5"}
                      size={22}
                    />
                    <div>
                      <h4 className="text-xs font-bold uppercase text-slate-900">
                        {reviewData.impactSummary.isDatabaseSafe ? "No Schema Migration Detected" : "Prisma Schema Touched"}
                      </h4>
                      <p className="text-xs text-slate-700 mt-1">
                        {reviewData.impactSummary.isDatabaseSafe
                          ? "Code-only changes detected. This rebuild never runs destructive database writes."
                          : "schema.prisma changed in this diff. Review migrations carefully before deploying."}
                      </p>
                    </div>
                  </div>

                  <div
                    className={`rounded-2xl p-4 flex items-start gap-3 border ${
                      reviewData.impactSummary.isEnvSafe
                        ? "bg-sky-50 border-sky-200"
                        : "bg-amber-50 border-amber-200"
                    }`}
                  >
                    <Lock className={reviewData.impactSummary.isEnvSafe ? "text-sky-600 shrink-0 mt-0.5" : "text-amber-600 shrink-0 mt-0.5"} size={22} />
                    <div>
                      <h4 className="text-xs font-bold uppercase text-slate-900">
                        {reviewData.impactSummary.isEnvSafe ? "Environment Files Untouched" : "Env File Modified"}
                      </h4>
                      <p className="text-xs text-slate-700 mt-1">
                        {reviewData.impactSummary.isEnvSafe
                          ? "Your .env database URLs, secrets, and tokens are preserved."
                          : "Review .env changes before reloading."}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200 space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                    Affected Modules ({reviewData.impactSummary.totalFilesChanged} file(s) · +{reviewData.impactSummary.totalAdditions} / -{reviewData.impactSummary.totalDeletions})
                  </h4>
                  <div className="flex flex-wrap gap-2">
                    {reviewData.impactSummary.affectedModules.map((mod, idx) => (
                      <span
                        key={idx}
                        className="bg-white text-slate-800 text-xs font-semibold px-3 py-1.5 rounded-xl border border-slate-200 flex items-center gap-1.5"
                      >
                        <CheckCircle2 size={14} className="text-emerald-500" />
                        {mod}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Execution Console Logs */}
            {logs.length > 0 && (
              <div className="bg-slate-950 border border-slate-800 font-mono text-[11px] rounded-2xl p-4 text-left max-h-44 overflow-y-auto space-y-1 text-slate-300">
                <div className="flex items-center gap-2 pb-1.5 mb-1.5 border-b border-slate-800 text-[10px] text-slate-500 uppercase tracking-wider">
                  <Terminal size={12} className="text-emerald-400" />
                  Execution Logs
                </div>
                {logs.map((log, idx) => (
                  <div
                    key={idx}
                    className={
                      log.includes("✔")
                        ? "text-emerald-400"
                        : log.includes("✖") || log.includes("[ERROR]")
                        ? "text-rose-400 font-semibold"
                        : "text-slate-300"
                    }
                  >
                    {log}
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Footer Actions */}
        <div className="pt-4 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-4">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-600 shrink-0" />
            <span>Runs `prisma generate`, `next build`, and `pm2 reload` with real exit checks.</span>
          </div>

          <div className="flex items-center gap-3 w-full sm:w-auto">
            <button
              onClick={onClose}
              disabled={applying}
              className="flex-1 sm:flex-initial px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-xl transition-colors disabled:opacity-40"
            >
              Close
            </button>
            <button
              onClick={handleApplyUpgrade}
              disabled={applying || loading || !reviewData}
              className="flex-1 sm:flex-initial flex items-center justify-center gap-2 bg-gradient-to-r from-emerald-600 to-teal-600 text-white px-6 py-2.5 text-xs font-bold rounded-xl hover:from-emerald-700 hover:to-teal-700 shadow-md transition-all disabled:opacity-50"
            >
              <RefreshCw size={14} className={applying ? "animate-spin" : ""} />
              {applying
                ? "Building & Reloading..."
                : hasNewCommits
                ? "Build & Reload VPS"
                : "Rebuild & Reload Current"}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
