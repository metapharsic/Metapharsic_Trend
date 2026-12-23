"use client";

import React, { useState, useEffect } from "react";
import {
  GitBranch,
  GitCommit,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Calendar,
  Clock,
  ShieldCheck,
  FileCode,
  Sparkles,
  Bot,
  Terminal,
  ChevronDown,
  Zap,
  Check,
  History,
  Flame,
  AlertTriangle,
  UploadCloud,
  DownloadCloud,
  Server,
  Database,
  Download,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { SystemUpdateModal } from "@/components/system-update-modal";
import { SystemConfigData } from "@/services/system-config.service";
import {
  AdHocCommitFetchResult,
  ApplySpecificCommitResult,
  OneClickPushResult,
  OneClickSyncResult,
  SystemSyncOverview,
} from "@/services/software-update-agents.service";

export default function SystemConfigurationPage() {
  const [config, setConfig] = useState<SystemConfigData | null>(null);
  const [nextScheduled, setNextScheduled] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [fetchingCommits, setFetchingCommits] = useState(false);
  const [pullingUpdates, setPullingUpdates] = useState(false);
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [activeTab, setActiveTab] = useState<"FILES" | "COMMITS" | "HISTORY">("FILES");
  const [expandedFile, setExpandedFile] = useState<string | null>(null);
  const [updateModalOpen, setUpdateModalOpen] = useState(false);
  const [bannerNotice, setBannerNotice] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // ── OTA Sync Command Center State ──
  const [syncStatus, setSyncStatus] = useState<SystemSyncOverview | null>(null);
  const [loadingSyncStatus, setLoadingSyncStatus] = useState(false);
  const [pushingOneClick, setPushingOneClick] = useState(false);
  const [syncingOneClick, setSyncingOneClick] = useState(false);
  const [includeProductPush, setIncludeProductPush] = useState(false);
  const [oneClickPushResult, setOneClickPushResult] = useState<OneClickPushResult | null>(null);
  const [oneClickSyncResult, setOneClickSyncResult] = useState<OneClickSyncResult | null>(null);
  const [activeConsole, setActiveConsole] = useState<"PUSH" | "SYNC" | null>(null);
  const [showParityMatrix, setShowParityMatrix] = useState(false);
  const [showLiveLogs, setShowLiveLogs] = useState(false);

  // Ad-Hoc Commit Inspector State
  const [adHocRef, setAdHocRef] = useState("origin/main");
  const [forceFetching, setForceFetching] = useState(false);
  const [applyingCommit, setApplyingCommit] = useState(false);
  const [adHocResult, setAdHocResult] = useState<AdHocCommitFetchResult | null>(null);
  const [adHocError, setAdHocError] = useState<string | null>(null);
  const [appliedCommitResult, setAppliedCommitResult] = useState<ApplySpecificCommitResult | null>(null);

  const [fileFilter, setFileFilter] = useState("");

  const showNotification = (type: "success" | "error" | "info", text: string) => {
    setBannerNotice({ type, text });
  };

  const loadConfig = () => {
    setLoading(true);
    setLoadError(null);
    apiClient
      .get("/api/system/config")
      .then((res) => {
        setConfig(res.data.data.config);
        setNextScheduled(res.data.data.nextScheduledPull);
      })
      .catch((err) => {
        const msg = err?.response?.data?.error?.message || err?.message || "Failed to load system configuration.";
        setLoadError(msg);
      })
      .finally(() => setLoading(false));
  };

  const loadSyncStatus = () => {
    setLoadingSyncStatus(true);
    setSyncError(null);
    apiClient
      .get("/api/system/sync/status")
      .then((res) => {
        setSyncStatus(res.data.data.status);
      })
      .catch((err) => {
        const msg = err?.response?.data?.error?.message || err?.message || "Failed to load sync status.";
        setSyncError(msg);
      })
      .finally(() => setLoadingSyncStatus(false));
  };

  useEffect(() => {
    loadConfig();
    loadSyncStatus();
  }, []);

  const isHostedVps = syncStatus?.mode === "HOSTED_VPS";

  const handleOneClickPush = async () => {
    const confirmMsg = includeProductPush
      ? "Push committed HEAD to GitHub, rebuild VPS, AND overwrite VPS Product stock/prices from Local DB?"
      : "Push committed HEAD to GitHub, mirror changed files to VPS, rebuild Next.js, and reload PM2?";
    if (typeof window !== "undefined" && !window.confirm(confirmMsg)) return;

    setPushingOneClick(true);
    setActiveConsole("PUSH");
    try {
      const res = await apiClient.post("/api/system/sync/push", {
        syncProducts: includeProductPush,
      });
      const data: OneClickPushResult = res.data.data.result;
      setOneClickPushResult(data);
      if (!data.success) setShowLiveLogs(true);
      showNotification(data.success ? "success" : "error", data.message);
      loadConfig();
      loadSyncStatus();
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err?.message || "Push broadcast failed.";
      showNotification("error", msg);
      setShowLiveLogs(true);
    } finally {
      setPushingOneClick(false);
    }
  };

  const handleOneClickGetDataSync = async () => {
    setSyncingOneClick(true);
    setActiveConsole("SYNC");
    try {
      const res = await apiClient.post("/api/system/sync/pull", {
        pullDb: !isHostedVps,
      });
      const data: OneClickSyncResult = res.data.data.result;
      setOneClickSyncResult(data);
      if (!data.success) setShowLiveLogs(true);
      showNotification(data.success ? "success" : "error", data.message);
      loadConfig();
      loadSyncStatus();
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || err?.message || "Get Data Sync failed.";
      showNotification("error", msg);
      setShowLiveLogs(true);
    } finally {
      setSyncingOneClick(false);
    }
  };

  const handleFetchCommits = async () => {
    setFetchingCommits(true);
    try {
      const res = await apiClient.post("/api/system/update/fetch", {
        branch: config?.targetBranch || "main",
      });
      const data = res.data.data;
      if (data.fetchError) {
        showNotification("error", `Fetch warning: ${data.fetchError}`);
      } else {
        showNotification(
          "success",
          `Fetched ${data.commits?.length || 0} commit(s) from origin/${config?.targetBranch || "main"} (#${data.remoteHash}). Behind: ${data.behindCount}.`
        );
      }
      loadConfig();
      loadSyncStatus();
    } catch (err: any) {
      showNotification("error", err?.response?.data?.error?.message || "Failed to fetch commits from GitHub.");
    } finally {
      setFetchingCommits(false);
    }
  };

  const handlePullUpdates = async () => {
    setPullingUpdates(true);
    try {
      const res = await apiClient.post("/api/system/update/pull", {
        branch: config?.targetBranch || "main",
        autoSync: Boolean(config?.autoSyncOnPull),
      });
      const data = res.data.data?.result;
      if (data?.status === "SUCCESS") {
        showNotification("success", data.message);
      } else if (data?.status === "NO_CHANGES") {
        showNotification("info", data.message);
      } else {
        showNotification("error", data?.message || "Git pull failed.");
      }
      loadConfig();
      loadSyncStatus();
    } catch (err: any) {
      showNotification("error", err?.response?.data?.error?.message || "Failed to pull updates from GitHub.");
    } finally {
      setPullingUpdates(false);
    }
  };

  const handleForceFetchCommit = async (commitToFetch?: string) => {
    const targetRef = (commitToFetch || adHocRef || "origin/main").trim();
    setForceFetching(true);
    setAppliedCommitResult(null);
    setAdHocError(null);

    try {
      const res = await apiClient.post("/api/system/update/fetch-commit", {
        commitRef: targetRef,
      });
      const result: AdHocCommitFetchResult = res.data.data.result;
      setAdHocResult(result);

      if (result.updateAvailable) {
        showNotification("success", `Commit #${result.resolvedHash} is ready to merge.`);
      } else {
        showNotification("info", result.noUpdateReason || `Commit #${result.resolvedHash} is already in HEAD.`);
      }
      setActiveTab("FILES");
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || "Commit reference could not be resolved.";
      setAdHocResult(null);
      setAdHocError(msg);
      showNotification("error", msg);
    } finally {
      setForceFetching(false);
    }
  };

  const handleApplySpecificCommit = async () => {
    if (!adHocResult?.resolvedHash) return;
    if (
      typeof window !== "undefined" &&
      !window.confirm(`Merge commit #${adHocResult.resolvedHash} into your branch and rebuild/reload?`)
    ) {
      return;
    }
    setApplyingCommit(true);
    try {
      const res = await apiClient.post("/api/system/update/apply-commit", {
        commitRef: adHocResult.resolvedHash,
      });
      const result: ApplySpecificCommitResult = res.data.data.result;
      setAppliedCommitResult(result);
      showNotification(result.success ? "success" : "error", result.message);
      loadConfig();
      loadSyncStatus();
    } catch (err: any) {
      const msg = err?.response?.data?.error?.message || "Failed to merge and apply commit.";
      showNotification("error", msg);
    } finally {
      setApplyingCommit(false);
    }
  };

  const handleScheduleChange = async (schedule: "TWICE_WEEKLY" | "DAILY" | "OFF") => {
    setSavingSchedule(true);
    try {
      const res = await apiClient.put("/api/system/config", {
        autoPullSchedule: schedule,
        autoPullEnabled: schedule !== "OFF",
      });
      setConfig(res.data.data.config);
      setNextScheduled(res.data.data.nextScheduledPull);
      showNotification(
        "success",
        `Auto-pull schedule updated: ${
          schedule === "TWICE_WEEKLY"
            ? "Twice a Week (Mon & Thu 03:00 AM IST)"
            : schedule === "DAILY"
            ? "Every Day (03:00 AM IST)"
            : "Manual Only"
        }`
      );
    } catch (err: any) {
      showNotification("error", err?.response?.data?.error?.message || "Failed to update schedule settings.");
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleAutoSyncToggle = async (enabled: boolean) => {
    try {
      const res = await apiClient.put("/api/system/config", {
        autoSyncOnPull: enabled,
      });
      setConfig(res.data.data.config);
      showNotification("info", enabled ? "Auto-build & PM2 reload on pull enabled." : "Auto-sync disabled (Safe Mode).");
    } catch (err: any) {
      showNotification("error", err?.response?.data?.error?.message || "Failed to update auto-sync setting.");
    }
  };

  if (loading && !config) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[60vh]">
        <div className="w-10 h-10 border-4 border-indigo-600 border-t-transparent rounded-full animate-spin mb-4" />
        <p className="text-xs font-semibold text-slate-500">Loading System Configuration &amp; OTA Sync Engine...</p>
      </div>
    );
  }

  const filesList = adHocResult?.files || config?.lastPulledFiles || [];
  const filteredFiles = filesList.filter(
    (f) =>
      f.filename.toLowerCase().includes(fileFilter.toLowerCase()) ||
      f.impactedComponent.toLowerCase().includes(fileFilter.toLowerCase())
  );

  const totalAdditions = filesList.reduce((sum, f) => sum + (f.additions || 0), 0);
  const totalDeletions = filesList.reduce((sum, f) => sum + (f.deletions || 0), 0);
  const commitsBehind = syncStatus?.commitsBehind || 0;
  const activeResult = activeConsole === "PUSH" ? oneClickPushResult : oneClickSyncResult;

  return (
    <div className="space-y-6 pb-16 max-w-7xl mx-auto">
      {/* ── System Header & Hero Banner ── */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 border border-slate-800 p-6 sm:p-8 text-white shadow-2xl">
        <div className="absolute top-0 right-0 -mt-8 -mr-8 w-64 h-64 bg-indigo-500/10 rounded-full blur-3xl pointer-events-none" />
        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              {commitsBehind > 0 ? (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-500/20 text-amber-300 border border-amber-400/30 animate-pulse">
                  <Zap size={13} className="text-amber-400 fill-amber-400" />
                  {commitsBehind} Update(s) Available
                </span>
              ) : (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                  <CheckCircle2 size={13} />
                  Up to Date
                </span>
              )}
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-white/10 text-slate-300 border border-white/10">
                <GitBranch size={12} className="text-indigo-400" />
                {syncStatus?.branch || config?.targetBranch || "main"} (#{syncStatus?.currentHash || "..."})
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/15 text-emerald-400 border border-emerald-500/25">
                Version: {syncStatus?.appVersion || config?.appVersion || "v1.0.0"}
              </span>
              {syncStatus && (
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                  <Server size={12} />
                  {isHostedVps ? "Hosted VPS Mode" : "Local Windows Operator"}
                </span>
              )}
            </div>

            <h1 className="text-2xl sm:text-3xl font-black font-display tracking-tight text-white">
              System Configuration &amp; OTA Sync Center
            </h1>
            <p className="text-slate-400 text-xs sm:text-sm max-w-2xl leading-relaxed">
              Live Git status, safe fast-forward code pulls, commit diff inspection, scheduled auto-pull, and controlled VPS deployment &amp; database pull.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              onClick={handlePullUpdates}
              disabled={pullingUpdates}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white font-bold text-xs transition-all shadow-lg active:scale-95 disabled:opacity-50"
              title="Run fast-forward git pull from origin"
            >
              <Download size={14} className={pullingUpdates ? "animate-bounce" : ""} />
              <span>{pullingUpdates ? "Pulling..." : "Pull Code Updates"}</span>
            </button>

            <button
              onClick={() => {
                loadSyncStatus();
                loadConfig();
              }}
              disabled={loadingSyncStatus}
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 border border-slate-700/80 text-xs font-bold transition-all active:scale-95 disabled:opacity-50"
              title="Refresh parity and git status"
            >
              <RefreshCw size={13} className={loadingSyncStatus ? "animate-spin text-slate-400" : "text-slate-400"} />
              <span>Refresh</span>
            </button>

            <button
              onClick={() => setUpdateModalOpen(true)}
              className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-white font-extrabold text-xs transition-all shadow-lg active:scale-95 border border-amber-400/30"
              title="Review live diffs and run build/reload"
            >
              <Sparkles size={14} className="text-amber-200" />
              <span>{commitsBehind > 0 ? "Review & Upgrade" : "Release Diagnostics"}</span>
            </button>
          </div>
        </div>

        {loadError && (
          <div className="mt-4 px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 border bg-red-950/80 border-red-700/60 text-red-200">
            <AlertCircle size={16} className="text-red-400 shrink-0" />
            <span>{loadError}</span>
          </div>
        )}

        {syncError && (
          <div className="mt-3 px-4 py-3 rounded-xl text-xs font-semibold flex items-center gap-2.5 border bg-amber-950/80 border-amber-700/60 text-amber-200">
            <AlertTriangle size={16} className="text-amber-400 shrink-0" />
            <span>{syncError}</span>
          </div>
        )}

        {bannerNotice && (
          <div
            className={`mt-4 px-4 py-3 rounded-xl text-xs font-semibold flex items-center justify-between gap-2.5 border transition-all ${
              bannerNotice.type === "success"
                ? "bg-emerald-950/80 border-emerald-700/60 text-emerald-200"
                : bannerNotice.type === "error"
                ? "bg-red-950/80 border-red-700/60 text-red-200"
                : "bg-indigo-950/80 border-indigo-700/60 text-indigo-200"
            }`}
          >
            <div className="flex items-center gap-2.5">
              {bannerNotice.type === "success" ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-red-400 shrink-0" />
              )}
              <span>{bannerNotice.text}</span>
            </div>
            <button onClick={() => setBannerNotice(null)} className="text-xs opacity-70 hover:opacity-100">
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* ── OTA SYNCHRONIZATION COMMAND CENTER ── */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-3xl p-6 sm:p-8 border border-indigo-900/60 text-white shadow-2xl space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-indigo-500/20 text-indigo-300 border border-indigo-400/30">
              <Sparkles size={18} />
            </span>
            <div>
              <h2 className="text-lg font-black tracking-tight text-white">
                Sync &amp; Deployment Command Center
              </h2>
              <p className="text-xs text-slate-300">
                {isHostedVps
                  ? "Running directly on the live VPS server. Use Pull Code Updates or Release Diagnostics; Push runs from your Local Windows workstation."
                  : "Push committed HEAD to GitHub + VPS (code-only by default), or pull live VPS records safely into your Local DB."}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                syncStatus && syncStatus.commitsAhead > 0
                  ? "bg-amber-500/20 text-amber-300 border-amber-400/30"
                  : commitsBehind > 0
                  ? "bg-sky-500/20 text-sky-300 border-sky-400/30"
                  : "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
              }`}
            >
              <GitCommit size={13} />
              {syncStatus
                ? syncStatus.commitsAhead > 0
                  ? `${syncStatus.commitsAhead} Ahead of origin`
                  : commitsBehind > 0
                  ? `${commitsBehind} Behind origin`
                  : "GitHub: Synced"
                : "Checking Git..."}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                syncStatus && syncStatus.uncommittedCount > 0
                  ? "bg-rose-500/20 text-rose-300 border-rose-400/30"
                  : "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
              }`}
            >
              <FileCode size={13} />
              {syncStatus && syncStatus.uncommittedCount > 0
                ? `${syncStatus.uncommittedCount} Uncommitted`
                : "Workspace Clean"}
            </span>

            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                syncStatus?.vpsConnected
                  ? "bg-emerald-500/20 text-emerald-300 border-emerald-400/30"
                  : "bg-rose-500/20 text-rose-300 border-rose-400/30"
              }`}
            >
              <Server size={13} />
              {syncStatus
                ? syncStatus.vpsConnected
                  ? isHostedVps
                    ? `Live VPS (${syncStatus.vpsHostLabel})`
                    : `VPS Connected (${syncStatus.vpsHostLabel})`
                  : "VPS Unreachable"
                : "Checking VPS..."}
            </span>
          </div>
        </div>

        {/* Two Action Cards */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* CARD 1: PUSH COMMITTED CODE */}
          <div className="relative rounded-2xl bg-gradient-to-b from-slate-800/90 to-slate-900/90 border border-emerald-500/40 p-6 shadow-xl flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-400 shrink-0">
                  <UploadCloud size={24} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">Push Committed Release</h3>
                  <p className="text-xs text-slate-400">GitHub push + PSCP mirror + real VPS build + PM2 reload</p>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-300 bg-black/20 p-3.5 rounded-xl border border-white/5">
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <Check size={14} className="text-emerald-400 shrink-0" />
                  <span>Never auto-commits untracked or secret files</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <Check size={14} className="text-emerald-400 shrink-0" />
                  <span>Pushes committed HEAD to origin/{syncStatus?.branch || config?.targetBranch || "main"}</span>
                </div>
                <div className="flex items-center gap-2 text-emerald-300 font-semibold">
                  <Check size={14} className="text-emerald-400 shrink-0" />
                  <span>Runs `next build` on VPS before `pm2 reload` &amp; checks HTTP 200</span>
                </div>
              </div>

              <label className="flex items-start gap-2.5 text-xs text-amber-200 bg-amber-950/30 border border-amber-500/30 rounded-xl p-3 cursor-pointer">
                <input
                  type="checkbox"
                  checked={includeProductPush}
                  onChange={(e) => setIncludeProductPush(e.target.checked)}
                  disabled={isHostedVps}
                  className="mt-0.5 rounded border-amber-500"
                />
                <span>
                  <strong className="font-bold">Include Product Stock &amp; Price Push (opt-in)</strong>
                  <span className="block text-[11px] text-amber-200/80">
                    Off by default. Turn on only if you intentionally want local Product stockQty/MRP/PTR to overwrite VPS.
                  </span>
                </span>
              </label>
            </div>

            <button
              onClick={handleOneClickPush}
              disabled={pushingOneClick || isHostedVps}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-sm shadow-lg active:scale-[0.98] transition-all disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <UploadCloud size={18} className={pushingOneClick ? "animate-bounce" : ""} />
              <span>
                {isHostedVps
                  ? "Local Workstation Only"
                  : pushingOneClick
                  ? "Pushing & Rebuilding VPS..."
                  : "Push Committed Release to VPS"}
              </span>
            </button>
          </div>

          {/* CARD 2: GET DATA SYNC */}
          <div className="relative rounded-2xl bg-gradient-to-b from-slate-800/90 to-slate-900/90 border border-indigo-500/40 p-6 shadow-xl flex flex-col justify-between gap-5">
            <div className="space-y-4">
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-2xl bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-400 shrink-0">
                  <DownloadCloud size={24} />
                </div>
                <div>
                  <h3 className="text-base font-extrabold text-white">Get Data Sync (Read-Only on VPS)</h3>
                  <p className="text-xs text-slate-400">Fast-forward code pull + pull new live VPS rows into Local DB</p>
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-300 bg-black/20 p-3.5 rounded-xl border border-white/5">
                <div className="flex items-center gap-2 text-indigo-300 font-semibold">
                  <Check size={14} className="text-indigo-400 shrink-0" />
                  <span>Fast-forward pulls latest commits from GitHub</span>
                </div>
                <div className="flex items-center gap-2 text-indigo-300 font-semibold">
                  <Check size={14} className="text-indigo-400 shrink-0" />
                  <span>Pulls new visits, orders, invoices &amp; collections into Local DB</span>
                </div>
                <div className="flex items-center gap-2 text-indigo-300 font-semibold">
                  <Check size={14} className="text-indigo-400 shrink-0" />
                  <span>Strictly `ON CONFLICT DO NOTHING` (never pushes stale rows to VPS)</span>
                </div>
              </div>

              <div className="flex items-center justify-between text-xs px-3 py-2 bg-indigo-950/40 border border-indigo-800/40 rounded-xl">
                <span className="text-slate-400 font-medium">Database Parity:</span>
                <span className="font-bold text-indigo-300 font-mono">
                  {isHostedVps
                    ? "Running on Live VPS DB"
                    : syncStatus?.parityAvailable
                    ? `${syncStatus.parityMatrix.filter((p) => p.matched).length}/${syncStatus.parityMatrix.length} Tables Matched`
                    : syncStatus?.parityError
                    ? "VPS Unreachable"
                    : "Ready"}
                </span>
              </div>
            </div>

            <button
              onClick={handleOneClickGetDataSync}
              disabled={syncingOneClick}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-6 rounded-2xl bg-gradient-to-r from-indigo-600 to-cyan-600 hover:from-indigo-500 hover:to-cyan-500 text-white font-black text-sm shadow-lg active:scale-[0.98] transition-all disabled:opacity-50"
            >
              <RefreshCw size={18} className={syncingOneClick ? "animate-spin" : ""} />
              <span>
                {syncingOneClick
                  ? "Syncing..."
                  : isHostedVps
                  ? "Pull Latest Code Only"
                  : "Get Code & Live VPS Data"}
              </span>
            </button>
          </div>
        </div>

        {/* Execution Feedback Console */}
        {activeResult && (
          <div className="p-5 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <Terminal size={16} className="text-indigo-400" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-300">
                  {activeConsole === "PUSH" ? "Push Execution Result" : "Sync Execution Result"}
                </h4>
              </div>
              <div className="flex items-center gap-3">
                <button
                  onClick={() => setShowLiveLogs(!showLiveLogs)}
                  className="text-[11px] font-semibold text-slate-400 hover:text-slate-200 flex items-center gap-1"
                >
                  <span>{showLiveLogs ? "Hide Logs" : "Show Logs"}</span>
                  <ChevronDown size={14} className={`transition-transform ${showLiveLogs ? "rotate-180" : ""}`} />
                </button>
                <button
                  onClick={() => setActiveConsole(null)}
                  className="text-[11px] text-slate-500 hover:text-slate-300"
                >
                  Clear
                </button>
              </div>
            </div>

            <div
              className={`p-3 rounded-xl text-xs font-semibold flex items-center gap-2 border ${
                activeResult.success
                  ? "bg-emerald-950/60 border-emerald-700/60 text-emerald-200"
                  : "bg-rose-950/60 border-rose-700/60 text-rose-200"
              }`}
            >
              {activeResult.success ? (
                <CheckCircle2 size={16} className="text-emerald-400 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-rose-400 shrink-0" />
              )}
              <span>{activeResult.message}</span>
            </div>

            {activeResult.telemetry.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                {activeResult.telemetry.map((ag) => (
                  <div key={ag.id} className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1">
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-[11px] font-bold text-slate-200 truncate">{ag.name}</span>
                      <span
                        className={`text-[10px] font-mono font-semibold ${
                          ag.status === "FAILED"
                            ? "text-rose-400"
                            : ag.status === "SKIPPED"
                            ? "text-amber-400"
                            : "text-emerald-400"
                        }`}
                      >
                        {ag.status}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 truncate" title={ag.summary}>
                      {ag.summary}
                    </p>
                  </div>
                ))}
              </div>
            )}

            {showLiveLogs && (
              <div className="p-3.5 bg-black/80 rounded-xl border border-slate-800/80 font-mono text-[11px] text-slate-200 max-h-56 overflow-y-auto space-y-1 leading-relaxed">
                {activeResult.logs.map((logLine, idx) => (
                  <p
                    key={idx}
                    className={`whitespace-pre-wrap ${
                      logLine.includes("✖") ? "text-rose-300" : logLine.includes("✔") ? "text-emerald-300" : ""
                    }`}
                  >
                    {logLine}
                  </p>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Database Parity Matrix Accordion */}
        <div className="pt-2">
          <div
            onClick={() => setShowParityMatrix(!showParityMatrix)}
            className="flex items-center justify-between p-3.5 rounded-xl bg-slate-800/40 hover:bg-slate-800/70 border border-slate-700/50 cursor-pointer select-none transition-colors"
          >
            <div className="flex items-center gap-2.5 flex-wrap">
              <Database size={16} className="text-indigo-400" />
              <span className="text-xs font-bold text-slate-200">
                {isHostedVps ? "Live VPS Database Row Counts" : "Database Parity Matrix: Local vs VPS PostgreSQL"}
              </span>
              <span className="px-2 py-0.5 rounded text-[10px] font-extrabold bg-indigo-500/20 text-indigo-300">
                {isHostedVps
                  ? `${syncStatus?.parityMatrix?.length || 0} Core Tables`
                  : syncStatus?.parityAvailable
                  ? `${syncStatus.parityMatrix.filter((p) => p.matched).length}/${syncStatus.parityMatrix.length} Matched`
                  : "Unavailable"}
              </span>
            </div>
            <ChevronDown size={16} className={`text-slate-400 transition-transform ${showParityMatrix ? "rotate-180" : ""}`} />
          </div>

          {showParityMatrix && (
            <div className="mt-3 overflow-x-auto rounded-xl border border-slate-800 bg-slate-950">
              {syncStatus?.parityError && (
                <div className="p-3 text-xs text-amber-300 bg-amber-950/40 border-b border-slate-800">
                  VPS Error: {syncStatus.parityError}
                </div>
              )}
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-900 border-b border-slate-800 text-[11px] font-bold text-slate-400 uppercase tracking-wider">
                  <tr>
                    <th className="py-2.5 px-4">Database Table</th>
                    <th className="py-2.5 px-4">{isHostedVps ? "Live Count" : "Local Count"}</th>
                    {!isHostedVps && <th className="py-2.5 px-4">VPS Count</th>}
                    {!isHostedVps && <th className="py-2.5 px-4">Diff</th>}
                    {!isHostedVps && <th className="py-2.5 px-4">State</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/60 font-mono text-slate-300">
                  {(syncStatus?.parityMatrix || []).map((row) => (
                    <tr key={row.table} className="hover:bg-slate-900/50 transition-colors">
                      <td className="py-2.5 px-4 font-bold text-white font-sans">{row.table}</td>
                      <td className="py-2.5 px-4">{row.localCount >= 0 ? row.localCount : "ERR"}</td>
                      {!isHostedVps && (
                        <>
                          <td className="py-2.5 px-4">{row.vpsCount >= 0 ? row.vpsCount : "N/A"}</td>
                          <td className="py-2.5 px-4">
                            {row.vpsCount < 0 ? (
                              <span className="text-slate-500">-</span>
                            ) : row.diff === 0 ? (
                              <span className="text-slate-500">0</span>
                            ) : (
                              <span className={row.diff > 0 ? "text-emerald-400" : "text-amber-400"}>
                                {row.diff > 0 ? `+${row.diff}` : row.diff}
                              </span>
                            )}
                          </td>
                          <td className="py-2.5 px-4">
                            {row.vpsCount < 0 ? (
                              <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-slate-800 text-slate-400">
                                OFFLINE
                              </span>
                            ) : row.matched ? (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                <CheckCircle2 size={11} /> MATCH
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-extrabold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                                <AlertTriangle size={11} /> DRIFT ({Math.abs(row.diff)})
                              </span>
                            )}
                          </td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* ── AD-HOC COMMIT INSPECTOR ── */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-purple-50 border border-purple-100 flex items-center justify-center text-purple-600 shrink-0">
              <Bot size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Commit Inspector &amp; Safe Merge</h2>
              <p className="text-xs text-slate-500">
                Inspect any real commit hash, branch, or tag (`git show`). Never fabricates missing commits or rewrites `main`.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-xs text-slate-400 font-medium hidden sm:inline">Quick refs:</span>
            {["origin/main", "HEAD", "HEAD~1"].map((ref) => (
              <button
                key={ref}
                onClick={() => {
                  setAdHocRef(ref);
                  handleForceFetchCommit(ref);
                }}
                className="px-2.5 py-1 text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg transition-colors"
              >
                {ref}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch gap-3">
          <div className="relative flex-1">
            <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-slate-400">
              <GitCommit size={16} />
            </div>
            <input
              type="text"
              placeholder="Enter commit hash, branch, or tag (e.g. origin/main, HEAD, HEAD~1)..."
              value={adHocRef}
              onChange={(e) => setAdHocRef(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && handleForceFetchCommit()}
              className="w-full pl-10 pr-4 py-2.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-purple-500/20 focus:border-purple-500 transition-all placeholder:font-sans"
            />
          </div>

          <button
            onClick={() => handleForceFetchCommit()}
            disabled={forceFetching}
            className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-xs font-bold transition-all shadow-md active:scale-95 disabled:opacity-50 shrink-0"
          >
            <Flame size={15} className={forceFetching ? "animate-pulse text-amber-300" : "text-amber-300"} />
            <span>{forceFetching ? "Inspecting..." : "Inspect Commit"}</span>
          </button>
        </div>

        {adHocError && (
          <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs font-semibold flex items-center gap-2">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>{adHocError}</span>
          </div>
        )}

        {adHocResult?.agentTelemetry && adHocResult.agentTelemetry.length > 0 && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-1">
            {adHocResult.agentTelemetry.map((agent) => (
              <div key={agent.id} className="p-2.5 rounded-xl bg-slate-50 border border-slate-200/70 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="font-display font-bold text-[11px] text-slate-800 truncate">{agent.name}</span>
                  <span className="text-[10px] font-mono font-semibold text-purple-600">{agent.latencyMs}ms</span>
                </div>
                <p className="text-[10px] text-slate-500 truncate" title={agent.summary}>
                  {agent.summary}
                </p>
              </div>
            ))}
          </div>
        )}

        {adHocResult && (
          <div
            className={`p-5 rounded-2xl border ${
              adHocResult.updateAvailable
                ? "bg-emerald-50/70 border-emerald-300/80"
                : "bg-slate-50 border-slate-200"
            }`}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="space-y-2 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  {adHocResult.updateAvailable ? (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                      <CheckCircle2 size={13} className="text-emerald-600" />
                      Ready to Merge (#{adHocResult.resolvedHash})
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-extrabold bg-slate-200 text-slate-700">
                      <CheckCircle2 size={13} />
                      Already in HEAD
                    </span>
                  )}
                  <span className="font-mono text-xs text-slate-600 font-semibold">
                    HEAD: #{adHocResult.currentHash} &bull; Target: #{adHocResult.resolvedHash}
                  </span>
                </div>

                {adHocResult.successfulNote && (
                  <p className="text-xs font-bold text-emerald-900">{adHocResult.successfulNote}</p>
                )}
                {adHocResult.noUpdateReason && (
                  <p className="text-xs font-semibold text-slate-700">{adHocResult.noUpdateReason}</p>
                )}

                <div className="p-3.5 bg-white rounded-xl border border-slate-200 text-xs text-slate-700 space-y-1">
                  <p className="font-bold text-slate-900 flex items-center gap-1.5 border-b border-slate-100 pb-1">
                    <FileCode size={14} className="text-indigo-600" />
                    Commit Details
                  </p>
                  <p className="whitespace-pre-line text-[11px] leading-relaxed">{adHocResult.completeNote}</p>
                </div>
              </div>

              {adHocResult.updateAvailable && (
                <button
                  onClick={handleApplySpecificCommit}
                  disabled={applyingCommit}
                  className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs shadow-md active:scale-95 disabled:opacity-50 shrink-0"
                >
                  <Sparkles size={14} />
                  <span>{applyingCommit ? "Merging & Reloading..." : "Merge & Reload Commit"}</span>
                </button>
              )}
            </div>

            {appliedCommitResult && (
              <div
                className={`mt-4 p-4 rounded-xl border text-xs space-y-1 ${
                  appliedCommitResult.success
                    ? "bg-emerald-900 text-emerald-100 border-emerald-700"
                    : "bg-rose-900 text-rose-100 border-rose-700"
                }`}
              >
                <p className="font-bold text-white">{appliedCommitResult.message}</p>
                {appliedCommitResult.completeNote && (
                  <p className="text-[11px] whitespace-pre-line font-mono opacity-90">{appliedCommitResult.completeNote}</p>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── Auto-Pull Scheduler Card ── */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200/80">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-slate-100">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center text-indigo-600 shrink-0">
              <Calendar size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Automated GitHub Pull Scheduler</h2>
              <p className="text-xs text-slate-500">Runs fast-forward `git pull --ff-only` on schedule (IST).</p>
            </div>
          </div>

          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700">
            <Clock size={14} className="text-indigo-600" />
            <span>Next: {nextScheduled}</span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-5">
          {[
            {
              key: "TWICE_WEEKLY" as const,
              tag: "Recommended",
              title: "Twice a Week",
              desc: "Monday & Thursday at 03:00 AM IST.",
            },
            {
              key: "DAILY" as const,
              tag: "High Frequency",
              title: "Every Day",
              desc: "Every night at 03:00 AM IST.",
            },
            {
              key: "OFF" as const,
              tag: "Manual",
              title: "Manual Only",
              desc: "Disables background pulls. Click Pull Code Updates whenever needed.",
            },
          ].map((opt) => (
            <button
              key={opt.key}
              disabled={savingSchedule}
              onClick={() => handleScheduleChange(opt.key)}
              className={`text-left cursor-pointer rounded-2xl p-4 border transition-all disabled:opacity-60 ${
                config?.autoPullSchedule === opt.key
                  ? "border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/10"
                  : "border-slate-200 hover:border-slate-300 bg-white"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="space-y-1">
                  <span className="inline-block px-2 py-0.5 rounded text-[10px] font-extrabold uppercase tracking-wider bg-slate-100 text-slate-700">
                    {opt.tag}
                  </span>
                  <p className="font-bold text-sm text-slate-900">{opt.title}</p>
                  <p className="text-xs text-slate-500">{opt.desc}</p>
                </div>
                <div
                  className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                    config?.autoPullSchedule === opt.key
                      ? "border-indigo-600 bg-indigo-600 text-white"
                      : "border-slate-300"
                  }`}
                >
                  {config?.autoPullSchedule === opt.key && <Check size={12} strokeWidth={3} />}
                </div>
              </div>
            </button>
          ))}
        </div>

        <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2.5">
            <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
            <span className="text-slate-600">
              <strong className="text-slate-900 font-semibold">Auto-Build on Pull:</strong> Rebuilds &amp; reloads PM2 automatically when a scheduled pull brings new commits. Keep off (Safe Mode) to review first.
            </span>
          </div>
          <button
            onClick={() => handleAutoSyncToggle(!config?.autoSyncOnPull)}
            className={`px-3 py-1.5 rounded-xl font-bold transition-colors shrink-0 ${
              config?.autoSyncOnPull
                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {config?.autoSyncOnPull ? "Auto-Sync Active" : "Safe Mode (Manual Reload)"}
          </button>
        </div>
      </div>

      {/* ── Tabbed Content: Files, Commits & History ── */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
        <div className="p-2 bg-slate-50/70 border-b border-slate-200/80 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1 flex-wrap">
            <button
              onClick={() => setActiveTab("FILES")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "FILES"
                  ? "bg-white text-indigo-700 shadow-sm border border-slate-200/60"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
              }`}
            >
              <FileCode size={15} />
              <span>Files &amp; Diffs ({filesList.length})</span>
            </button>

            <button
              onClick={() => setActiveTab("COMMITS")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "COMMITS"
                  ? "bg-white text-indigo-700 shadow-sm border border-slate-200/60"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
              }`}
            >
              <GitCommit size={15} />
              <span>Fetched Commits ({config?.lastFetchedCommits?.length || 0})</span>
            </button>

            <button
              onClick={() => setActiveTab("HISTORY")}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all ${
                activeTab === "HISTORY"
                  ? "bg-white text-indigo-700 shadow-sm border border-slate-200/60"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100/80"
              }`}
            >
              <History size={15} />
              <span>Pull Audit History ({config?.pullHistory?.length || 0})</span>
            </button>
          </div>

          <div className="hidden sm:flex items-center gap-3 px-3 text-xs">
            <span className="font-semibold text-emerald-600">+{totalAdditions} lines</span>
            <span className="font-semibold text-rose-600">-{totalDeletions} lines</span>
            <span className="text-slate-400">|</span>
            <span className="text-slate-500 font-medium">
              Branch: <code className="text-slate-700 font-bold">origin/{config?.targetBranch || "main"}</code>
            </span>
          </div>
        </div>

        {/* TAB 1: FILES */}
        {activeTab === "FILES" && (
          <div className="p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {adHocResult
                    ? `Files Changed in #${adHocResult.resolvedHash}`
                    : `Last Recorded Pull Files (${syncStatus?.appVersion || config?.appVersion || "v1.0.0"})`}
                </h3>
                <p className="text-xs text-slate-500">Click any file to view its real Git diff snippet.</p>
              </div>

              <input
                type="text"
                placeholder="Filter files or modules..."
                value={fileFilter}
                onChange={(e) => setFileFilter(e.target.value)}
                className="px-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-indigo-500/20 max-w-xs w-full"
              />
            </div>

            {filteredFiles.length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                {filesList.length === 0
                  ? "No file changes recorded yet. Use Inspect Commit above or click Pull Code Updates."
                  : "No files match your filter."}
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200/70 rounded-2xl overflow-hidden">
                {filteredFiles.map((file) => {
                  const isExpanded = expandedFile === file.filename;
                  return (
                    <div key={file.filename} className="hover:bg-slate-50/70 transition-colors">
                      <div
                        onClick={() => setExpandedFile(isExpanded ? null : file.filename)}
                        className="p-4 flex items-center justify-between gap-3 cursor-pointer select-none"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-extrabold uppercase shrink-0 ${
                              file.status === "added"
                                ? "bg-emerald-100 text-emerald-800"
                                : file.status === "deleted"
                                ? "bg-rose-100 text-rose-800"
                                : "bg-amber-100 text-amber-800"
                            }`}
                          >
                            {file.status}
                          </span>

                          <div className="min-w-0">
                            <p className="font-mono text-xs font-bold text-slate-800 truncate">{file.filename}</p>
                            <p className="text-[11px] text-slate-500 mt-0.5">{file.impactedComponent}</p>
                          </div>
                        </div>

                        <div className="flex items-center gap-3 shrink-0">
                          <span className="text-xs font-mono font-semibold text-emerald-600">+{file.additions}</span>
                          <span className="text-xs font-mono font-semibold text-rose-500">-{file.deletions}</span>
                          <ChevronDown size={16} className={`text-slate-400 transition-transform ${isExpanded ? "rotate-180" : ""}`} />
                        </div>
                      </div>

                      {isExpanded && (
                        <div className="p-4 bg-slate-900 text-slate-200 border-t border-slate-800 font-mono text-xs overflow-x-auto">
                          <pre className="p-3 bg-black/40 rounded-xl leading-relaxed text-[11px] whitespace-pre-wrap">
                            {file.diffSnippet
                              ? file.diffSnippet
                              : "Use 'Inspect Commit' (e.g. HEAD or a commit hash) to load live unified diff lines for this file."}
                          </pre>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: FETCHED COMMITS */}
        {activeTab === "COMMITS" && (
          <div className="p-6 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Recent Commits on origin/{config?.targetBranch || "main"}</h3>
                <p className="text-xs text-slate-500">Click Inspect on any commit to view its exact file changes and diff.</p>
              </div>

              <button
                onClick={handleFetchCommits}
                disabled={fetchingCommits}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold transition-all disabled:opacity-50"
              >
                <RefreshCw size={12} className={fetchingCommits ? "animate-spin" : ""} />
                <span>Refresh Commits</span>
              </button>
            </div>

            {(config?.lastFetchedCommits || []).length === 0 ? (
              <div className="p-8 text-center text-slate-400 text-xs">
                No fetched commits yet. Click Refresh Commits.
              </div>
            ) : (
              <div className="space-y-3">
                {(config?.lastFetchedCommits || []).map((commit, idx) => (
                  <div
                    key={commit.hash + idx}
                    className="p-4 rounded-2xl border border-slate-200/80 bg-white hover:border-indigo-200 transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-100">
                          #{commit.hash}
                        </span>
                        <span className="text-xs text-slate-400 font-medium">{commit.date}</span>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-slate-100 text-slate-600 font-medium">
                          {commit.author}
                        </span>
                      </div>
                      <p className="text-xs font-semibold text-slate-800">{commit.message}</p>
                    </div>

                    <button
                      onClick={() => {
                        setAdHocRef(commit.hash);
                        handleForceFetchCommit(commit.hash);
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-100 hover:bg-purple-100 text-slate-700 hover:text-purple-700 transition-colors shrink-0"
                    >
                      Inspect Diff
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AUDIT HISTORY */}
        {activeTab === "HISTORY" && (
          <div className="p-6 space-y-4">
            <div>
              <h3 className="text-sm font-bold text-slate-900">Git Pull &amp; Merge Audit Logs</h3>
              <p className="text-xs text-slate-500">Last 50 scheduled and manual pull events recorded on this host.</p>
            </div>

            {(config?.pullHistory || []).length === 0 ? (
              <div className="p-10 text-center border border-dashed border-slate-200 rounded-2xl">
                <History size={28} className="mx-auto text-slate-300 mb-2" />
                <p className="text-xs font-semibold text-slate-500">No pulls recorded yet.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden">
                {(config?.pullHistory || []).map((record) => (
                  <div key={record.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-extrabold ${
                            record.type === "AUTO" ? "bg-purple-100 text-purple-800" : "bg-blue-100 text-blue-800"
                          }`}
                        >
                          {record.type}
                        </span>
                        <span className="font-mono text-slate-600">
                          {record.beforeHash} &rarr; {record.afterHash}
                        </span>
                        <span className="text-slate-400">{new Date(record.timestamp).toLocaleString("en-IN")}</span>
                      </div>
                      <p className="text-slate-700 font-medium truncate">
                        {record.filesCount} file(s) changed ({record.branch})
                      </p>
                    </div>

                    <span
                      className={`px-2.5 py-1 rounded-full text-[11px] font-bold shrink-0 ${
                        record.status === "SUCCESS"
                          ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                          : record.status === "NO_CHANGES"
                          ? "bg-slate-100 text-slate-600"
                          : "bg-red-50 text-red-700 border border-red-200"
                      }`}
                    >
                      {record.status}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      <SystemUpdateModal
        isOpen={updateModalOpen}
        onClose={() => setUpdateModalOpen(false)}
        onApplied={() => {
          showNotification("success", "Build & PM2 reload finished.");
          loadConfig();
          loadSyncStatus();
        }}
      />
    </div>
  );
}
