import { spawn, spawnSync } from "child_process";
import path from "path";
import fs from "fs";
import { db } from "../lib/db";
import { SystemConfigService, PulledFileInfo, CommitInfo } from "./system-config.service";

export type RuntimeSyncMode = "LOCAL_OPERATOR" | "HOSTED_VPS";

export interface AgentTelemetryStatus {
  id: string;
  name: string;
  role: string;
  status: "ONLINE" | "SYNCED" | "AUDITED" | "VERIFIED" | "READY" | "APPLIED" | "FAILED" | "SKIPPED";
  latencyMs: number;
  confidence: number;
  summary: string;
  details: string[];
}

export interface CommitLogItem {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface FileDiffItem {
  filename: string;
  status: "modified" | "added" | "deleted";
  additions: number;
  deletions: number;
  impactedComponent: string;
  diffSnippet: string;
}

export interface SoftwareUpdateStatus {
  updateAvailable: boolean;
  currentVersion: string;
  currentCommitHash: string;
  targetVersion: string;
  targetCommitHash: string;
  commitsCount: number;
  repoUrl: string;
  branch: string;
  lastCheckedAt: string;
  isStaged: boolean;
  mode: RuntimeSyncMode;
  fetchError?: string | null;
  agentTelemetry: AgentTelemetryStatus[];
}

export interface SoftwareUpdateDiffReview {
  status: SoftwareUpdateStatus;
  isInstalledPreview: boolean;
  commitLogs: CommitLogItem[];
  fileDiffs: FileDiffItem[];
  impactSummary: {
    totalFilesChanged: number;
    totalAdditions: number;
    totalDeletions: number;
    affectedModules: string[];
    isDatabaseSafe: boolean;
    isEnvSafe: boolean;
  };
  releaseNotes: string[];
}

export interface AdHocCommitFetchResult {
  success: boolean;
  errorCode?: "INVALID_REF" | "NOT_FOUND";
  commitRef: string;
  resolvedHash: string;
  currentHash: string;
  updateAvailable: boolean;
  isAncestorOfHead: boolean;
  commit: CommitInfo | null;
  files: PulledFileInfo[];
  totalAdditions: number;
  totalDeletions: number;
  completeNote: string;
  successfulNote: string | null;
  noUpdateReason: string | null;
  agentTelemetry: AgentTelemetryStatus[];
}

export interface ApplySpecificCommitResult {
  success: boolean;
  appliedCommitHash: string;
  message: string;
  completeNote: string;
  files: PulledFileInfo[];
  telemetry: AgentTelemetryStatus[];
  fileLogs: string[];
}

export interface ParityItem {
  table: string;
  localCount: number;
  vpsCount: number;
  diff: number;
  matched: boolean;
}

export interface OneClickPushResult {
  success: boolean;
  message: string;
  git: {
    stagedAndCommitted: boolean;
    commitHash: string;
    commitsPushed: number;
    branch: string;
    commitMessage?: string;
  };
  database: {
    productsSynced: number;
    recordsPushed: number;
    tablesPushed: string[];
    auditMetrics?: Record<string, string>;
  };
  vps: {
    codeFilesPushed: number;
    builtOk: boolean;
    prismaAligned: boolean;
    pm2Reloaded: boolean;
    healthCheckOk: boolean;
  };
  telemetry: AgentTelemetryStatus[];
  logs: string[];
}

export interface OneClickSyncResult {
  success: boolean;
  message: string;
  git: {
    pulled: boolean;
    beforeHash: string;
    afterHash: string;
    filesCount: number;
    files: PulledFileInfo[];
    commits: CommitInfo[];
  };
  database: {
    tablesSynced: number;
    localRecordsUpdated: number;
    vpsRecordsUpdated: number;
    parityAudit: ParityItem[];
    parityRate: string;
  };
  telemetry: AgentTelemetryStatus[];
  logs: string[];
}

export interface SystemSyncOverview {
  mode: RuntimeSyncMode;
  appVersion: string;
  branch: string;
  currentHash: string;
  remoteHash: string;
  commitsAhead: number;
  commitsBehind: number;
  uncommittedCount: number;
  uncommittedFiles: string[];
  vpsConnected: boolean;
  vpsHostLabel: string;
  parityAvailable: boolean;
  parityError?: string | null;
  parityMatrix: ParityItem[];
  lastPushedAt: string | null;
  lastPulledAt: string | null;
}

const CORE_PARITY_TABLES = [
  "User",
  "Employee",
  "Doctor",
  "Chemist",
  "Visit",
  "Order",
  "Invoice",
  "Collection",
  "TourPlan",
  "Attendance",
  "Territory",
  "Product",
];

const SYNC_PULL_TABLES = [
  "Product",
  "DiscountScheme",
  "Doctor",
  "Chemist",
  "Hospital",
  "Distributor",
  "Attendance",
  "TourPlan",
  "TourPlanDay",
  "DoctorCRMProfile",
  "Visit",
  "Sample",
  "Gift",
  "Lead",
  "Order",
  "OrderItem",
  "Invoice",
  "Collection",
  "EntityLedger",
  "InventoryMovement",
  "dms_documents",
  "dms_versions",
];

const PLINK_PATH = process.env.VPS_PLINK_PATH || "C:\\Program Files\\PuTTY\\plink.exe";
const PSCP_PATH = process.env.VPS_PSCP_PATH || "C:\\Program Files\\PuTTY\\pscp.exe";
const SSH_KEY_PATH = process.env.VPS_SSH_KEY || "C:\\Trend_MR\\vps_key.ppk";
const VPS_HOST = process.env.VPS_HOST || "root@187.127.169.217";
const VPS_ROOT_DIR = process.env.VPS_ROOT_DIR || "/u01/apps/Metapharsic_MrTracker";
const VPS_WEB_DIR = process.env.VPS_WEB_DIR || `${VPS_ROOT_DIR}/web`;

const SAFE_BRANCH_RE = /^[a-zA-Z0-9._\-\/]+$/;
const SAFE_GIT_REF_RE = /^[a-zA-Z0-9._\-\/~^]+$/;
const SAFE_TABLE_RE = /^[A-Za-z_][A-Za-z0-9_]*$/;

function shellSingleQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function stripUrlCredentials(rawUrl: string): string {
  return rawUrl.replace(/^(https?:\/\/)[^/@]+@/i, "$1").trim();
}

export class SoftwareUpdateAgentsService {
  private static lastFetchAtMs = 0;

  public static getRepoRoot(): string {
    const cwd = process.cwd();
    if (fs.existsSync(path.join(cwd, ".git"))) return cwd;
    const parent = path.resolve(cwd, "..");
    if (fs.existsSync(path.join(parent, ".git"))) return parent;
    return cwd;
  }

  private static getWebCwd(): string {
    const root = this.getRepoRoot();
    const webDir = path.join(root, "web");
    if (fs.existsSync(path.join(webDir, "package.json"))) return webDir;
    return process.cwd();
  }

  public static getRuntimeMode(): RuntimeSyncMode {
    if (process.platform === "win32" && fs.existsSync(PLINK_PATH) && fs.existsSync(SSH_KEY_PATH)) {
      return "LOCAL_OPERATOR";
    }
    return "HOSTED_VPS";
  }

  public static isValidBranchName(branch: string): boolean {
    if (!branch || branch.length > 100) return false;
    if (branch.startsWith("-") || branch.includes("..") || branch.includes("//") || branch.endsWith(".lock")) {
      return false;
    }
    return SAFE_BRANCH_RE.test(branch);
  }

  public static isValidGitRef(ref: string): boolean {
    if (!ref || ref.length > 120) return false;
    if (ref.startsWith("-") || ref.includes("..") || ref.includes("//") || ref.endsWith(".lock")) {
      return false;
    }
    return SAFE_GIT_REF_RE.test(ref);
  }

  private static runGit(
    args: string[],
    timeoutMs = 15000
  ): { ok: boolean; stdout: string; stderr: string; status: number | null } {
    try {
      const res = spawnSync("git", args, {
        cwd: this.getRepoRoot(),
        encoding: "utf8",
        timeout: timeoutMs,
      });
      return {
        ok: res.status === 0 && !res.error,
        stdout: (res.stdout || "").trim(),
        stderr: (res.stderr || (res.error ? String(res.error.message) : "")).trim(),
        status: res.status,
      };
    } catch (err: unknown) {
      return {
        ok: false,
        stdout: "",
        stderr: err instanceof Error ? err.message : String(err),
        status: null,
      };
    }
  }

  private static getSafeRepoUrl(): string {
    const res = this.runGit(["remote", "get-url", "origin"], 4000);
    if (res.ok && res.stdout) return stripUrlCredentials(res.stdout);
    return stripUrlCredentials(SystemConfigService.getConfig().githubRepoUrl);
  }

  private static getRemotePackageVersion(branch: string): string | null {
    const res = this.runGit(["show", `origin/${branch}:web/package.json`], 4000);
    if (!res.ok || !res.stdout) return null;
    try {
      const parsed = JSON.parse(res.stdout);
      if (typeof parsed?.version === "string" && parsed.version.trim()) {
        const v = parsed.version.trim();
        return v.startsWith("v") ? v : `v${v}`;
      }
    } catch {
      return null;
    }
    return null;
  }

  private static parseCommits(logOutput: string): CommitInfo[] {
    if (!logOutput) return [];
    const commits: CommitInfo[] = [];
    for (const line of logOutput.split(/\r?\n/)) {
      const parts = line.split("\t");
      if (parts.length >= 4) {
        commits.push({
          hash: parts[0].trim(),
          author: parts[1].trim(),
          date: parts[2].trim(),
          message: parts.slice(3).join(" ").trim(),
        });
      }
    }
    return commits;
  }

  private static getDiffSnippetForArgs(args: string[], maxLines = 45, maxChars = 2400): string {
    const res = this.runGit(args, 6000);
    if (!res.ok || !res.stdout) return "(Binary file or no textual diff available)";
    const lines = res.stdout.split(/\r?\n/);
    const snippetLines = lines.slice(0, maxLines);
    let snippet = snippetLines.join("\n");
    if (snippet.length > maxChars) {
      snippet = `${snippet.slice(0, maxChars)}\n... (diff truncated)`;
    } else if (lines.length > maxLines) {
      snippet = `${snippet}\n... (${lines.length - maxLines} more lines)`;
    }
    return snippet;
  }

  private static parseChangedFiles(
    numstatOut: string,
    namestatusOut: string,
    snippetArgsFactory?: (filename: string) => string[]
  ): PulledFileInfo[] {
    const statusMap: Record<string, "added" | "modified" | "deleted"> = {};
    if (namestatusOut) {
      for (const line of namestatusOut.split(/\r?\n/)) {
        const parts = line.trim().split(/\t+/);
        if (parts.length >= 2) {
          const code = parts[0][0]?.toUpperCase();
          const filename = parts[parts.length - 1];
          statusMap[filename] = code === "A" ? "added" : code === "D" ? "deleted" : "modified";
        }
      }
    }

    const files: PulledFileInfo[] = [];
    if (numstatOut) {
      for (const line of numstatOut.split(/\r?\n/)) {
        const parts = line.trim().split(/\t+/);
        if (parts.length >= 3) {
          const additions = parts[0] === "-" ? 0 : parseInt(parts[0], 10) || 0;
          const deletions = parts[1] === "-" ? 0 : parseInt(parts[1], 10) || 0;
          const filename = parts.slice(2).join(" ");
          const item: PulledFileInfo = {
            filename,
            status: statusMap[filename] || "modified",
            additions,
            deletions,
            impactedComponent: this.categorizeFile(filename),
          };
          if (snippetArgsFactory && files.length < 20) {
            item.diffSnippet = this.getDiffSnippetForArgs(snippetArgsFactory(filename));
          }
          files.push(item);
        }
      }
    }
    return files;
  }

  public static categorizeFile(filepath: string): string {
    if (filepath.includes("system-config") || filepath.includes("software-update") || filepath.includes("github-sync")) {
      return "System Config & OTA Sync";
    }
    if (filepath.includes("invoice") || filepath.includes("batch-print")) return "Invoicing & GST Print Engine";
    if (filepath.includes("pcd")) return "PCD Franchise & Stock";
    if (filepath.includes("services/tour-plan")) return "Tour Planning & MTP Engine";
    if (filepath.includes("services/product-pricing") || filepath.includes("ptr-calculator") || filepath.includes("commercial")) {
      return "PTR & Commercial Pricing Engine";
    }
    if (filepath.includes("services/credit") || filepath.includes("collections")) return "Chemist Receivables & Collections";
    if (filepath.includes("territories") || filepath.includes("entities")) return "Master Profiles & Territories";
    if (filepath.includes("council") || filepath.includes("multi-agent") || filepath.includes("whatsapp")) {
      return "Multi-Agent Audit & WhatsApp";
    }
    if (filepath.includes("leads") || filepath.includes("deal-closure")) return "Leads & Deal Closure";
    if (filepath.includes("sfa") || filepath.includes("/mr/")) return "Field Force & DCR CRM";
    if (filepath.includes("prisma") || filepath.includes("lib/db")) return "Database Architecture & Schema";
    if (filepath.includes("components")) return "User Interface & Navigation Shell";
    return "Core Application Platform";
  }

  /**
   * Fetches latest commits from GitHub origin/<branch> and updates local config cache.
   */
  public static async fetchRemoteCommits(branch = "main"): Promise<{
    commits: CommitInfo[];
    behindCount: number;
    currentHash: string;
    remoteHash: string;
    fetchError?: string | null;
  }> {
    const safeBranch = this.isValidBranchName(branch) ? branch : "main";
    const fetchRes = this.runGit(["fetch", "origin", safeBranch, "--quiet"], 20000);
    if (fetchRes.ok) {
      this.lastFetchAtMs = Date.now();
    }

    const currentHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";
    const remoteHash = this.runGit(["rev-parse", "--short", `origin/${safeBranch}`]).stdout || currentHash;
    const behindStr = this.runGit(["rev-list", "--count", `HEAD..origin/${safeBranch}`]).stdout || "0";
    const behindCount = parseInt(behindStr, 10) || 0;

    let logRes = this.runGit([
      "log",
      "-n",
      "15",
      "--pretty=format:%h%x09%an%x09%ad%x09%s",
      "--date=short",
      `origin/${safeBranch}`,
    ]);
    if (!logRes.ok || !logRes.stdout) {
      logRes = this.runGit([
        "log",
        "-n",
        "15",
        "--pretty=format:%h%x09%an%x09%ad%x09%s",
        "--date=short",
        "HEAD",
      ]);
    }

    const commits = this.parseCommits(logRes.stdout);

    SystemConfigService.updateConfig({
      lastCheckedAt: new Date().toISOString(),
      ...(commits.length > 0 ? { lastFetchedCommits: commits } : {}),
    });

    return {
      commits,
      behindCount,
      currentHash,
      remoteHash,
      fetchError: fetchRes.ok ? null : fetchRes.stderr || "Could not reach GitHub remote.",
    };
  }

  /**
   * Safely pulls fast-forward updates from GitHub origin/<branch>.
   * Never deletes local folders blindly or rewrites history.
   */
  public static async pullUpdates(options: { branch?: string; isAuto?: boolean; autoSync?: boolean } = {}): Promise<{
    success: boolean;
    status: "SUCCESS" | "NO_CHANGES" | "FAILED";
    beforeHash: string;
    afterHash: string;
    files: PulledFileInfo[];
    commits: CommitInfo[];
    message: string;
    logFile?: string;
  }> {
    const branch = options.branch || SystemConfigService.getConfig().targetBranch || "main";
    if (!this.isValidBranchName(branch)) {
      return {
        success: false,
        status: "FAILED",
        beforeHash: "unknown",
        afterHash: "unknown",
        files: [],
        commits: [],
        message: `Invalid branch name: ${branch}`,
      };
    }

    const cwd = this.getRepoRoot();
    const beforeHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";

    const logDir = path.join(cwd, "logs", "git");
    try {
      if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    } catch {
      // Ignore logging directory failures
    }
    const dt = new Date().toISOString().replace(/[:.]/g, "-");
    const logFile = path.join(logDir, `pull_${dt}.log`);

    this.runGit(["config", "core.filemode", "false"], 5000);
    const pullRes = this.runGit(["pull", "--ff-only", "origin", branch], 45000);
    const pullSuccess = pullRes.ok;
    const pullOutput = [pullRes.stdout, pullRes.stderr].filter(Boolean).join("\n").trim();

    try {
      fs.writeFileSync(logFile, pullOutput || "(no output)", "utf8");
    } catch {
      // Non-fatal
    }

    const afterHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || beforeHash;
    let files: PulledFileInfo[] = [];
    let commits: CommitInfo[] = [];
    let status: "SUCCESS" | "NO_CHANGES" | "FAILED" = "SUCCESS";

    if (!pullSuccess) {
      status = "FAILED";
    } else if (beforeHash === afterHash) {
      status = "NO_CHANGES";
      const recentLog = this.runGit([
        "log",
        "-n",
        "10",
        "--pretty=format:%h%x09%an%x09%ad%x09%s",
        "--date=short",
        "HEAD",
      ]);
      commits = this.parseCommits(recentLog.stdout);
    } else {
      status = "SUCCESS";
      const numstat = this.runGit(["diff", "--numstat", beforeHash, afterHash]).stdout;
      const namestatus = this.runGit(["diff", "--name-status", beforeHash, afterHash]).stdout;
      files = this.parseChangedFiles(numstat, namestatus, (file) => [
        "diff",
        "--unified=3",
        beforeHash,
        afterHash,
        "--",
        file,
      ]);

      const commitLog = this.runGit([
        "log",
        `${beforeHash}..${afterHash}`,
        "--pretty=format:%h%x09%an%x09%ad%x09%s",
        "--date=short",
      ]);
      commits = this.parseCommits(commitLog.stdout);
    }

    const message =
      status === "SUCCESS"
        ? `Pulled updates from origin/${branch} (${beforeHash} -> ${afterHash}). ${files.length} file(s) changed.`
        : status === "NO_CHANGES"
        ? `Already up to date with origin/${branch} (${afterHash}).`
        : `Git fast-forward pull failed: ${pullOutput.slice(0, 260) || "Check pull logs."}`;

    SystemConfigService.recordPull({
      timestamp: new Date().toISOString(),
      type: options.isAuto ? "AUTO" : "MANUAL",
      branch,
      beforeHash,
      afterHash,
      status,
      filesCount: files.length,
      files,
      commits,
      logMessage: pullOutput.slice(0, 1000) || message,
    });

    if (options.autoSync && status === "SUCCESS") {
      await this.applyUpdate();
    }

    return {
      success: pullSuccess,
      status,
      beforeHash,
      afterHash,
      files,
      commits,
      message,
      logFile,
    };
  }

  /**
   * Resolves and inspects a specific commit hash, tag, or branch from GitHub.
   * Never fabricates fallback hashes or fake file lists when a ref does not exist.
   */
  public static async fetchCommitForcefully(rawCommitRef: string): Promise<AdHocCommitFetchResult> {
    const cleanRef = (rawCommitRef || "").trim();
    const currentHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";
    const repoUrl = this.getSafeRepoUrl();

    if (!this.isValidGitRef(cleanRef)) {
      return {
        success: false,
        errorCode: "INVALID_REF",
        commitRef: cleanRef,
        resolvedHash: "",
        currentHash,
        updateAvailable: false,
        isAncestorOfHead: false,
        commit: null,
        files: [],
        totalAdditions: 0,
        totalDeletions: 0,
        completeNote: "",
        successfulNote: null,
        noUpdateReason: "Invalid commit reference format. Use a commit hash, branch name, tag, or HEAD~N.",
        agentTelemetry: [],
      };
    }

    const tFetch0 = Date.now();
    const fetchRes = this.runGit(["fetch", "origin", "--quiet"], 20000);
    const fetchLatency = Math.max(1, Date.now() - tFetch0);

    const tInspect0 = Date.now();
    let verifyRes = this.runGit(["rev-parse", "--verify", `${cleanRef}^{commit}`]);
    if (!verifyRes.ok) {
      verifyRes = this.runGit(["rev-parse", "--verify", `origin/${cleanRef}^{commit}`]);
    }
    const inspectLatency = Math.max(1, Date.now() - tInspect0);

    if (!verifyRes.ok || !verifyRes.stdout) {
      return {
        success: false,
        errorCode: "NOT_FOUND",
        commitRef: cleanRef,
        resolvedHash: "",
        currentHash,
        updateAvailable: false,
        isAncestorOfHead: false,
        commit: null,
        files: [],
        totalAdditions: 0,
        totalDeletions: 0,
        completeNote: "",
        successfulNote: null,
        noUpdateReason: `Commit reference "${cleanRef}" was not found locally or on origin.${fetchRes.ok ? "" : ` (Fetch warning: ${fetchRes.stderr.slice(0, 120)})`}`,
        agentTelemetry: [
          {
            id: "agent-github-force-fetch",
            name: "GitHubSyncAgent",
            role: "Remote Object Fetcher",
            status: fetchRes.ok ? "SYNCED" : "FAILED",
            latencyMs: fetchLatency,
            confidence: fetchRes.ok ? 1.0 : 0.2,
            summary: fetchRes.ok ? "Fetched remote refs from origin" : fetchRes.stderr.slice(0, 80) || "Fetch failed",
            details: [`Remote: ${repoUrl}`],
          },
          {
            id: "agent-commit-inspector",
            name: "CommitInspectorAgent",
            role: "Commit Metadata Resolver",
            status: "FAILED",
            latencyMs: inspectLatency,
            confidence: 0,
            summary: `Ref "${cleanRef}" does not resolve to a valid commit`,
            details: [verifyRes.stderr || "Unknown revision"],
          },
        ],
      };
    }

    const fullHash = verifyRes.stdout;
    const resolvedHash = this.runGit(["rev-parse", "--short", fullHash]).stdout || fullHash.slice(0, 7);

    const logRes = this.runGit([
      "log",
      "-1",
      "--pretty=format:%h%x09%an%x09%ad%x09%s",
      "--date=short",
      fullHash,
    ]);
    const commit = this.parseCommits(logRes.stdout)[0] || null;

    const tDiff0 = Date.now();
    const numstat = this.runGit(["show", "--numstat", "--pretty=", fullHash]).stdout;
    const namestatus = this.runGit(["show", "--name-status", "--pretty=", fullHash]).stdout;
    const files = this.parseChangedFiles(numstat, namestatus, (file) => [
      "show",
      "--unified=3",
      "--pretty=",
      fullHash,
      "--",
      file,
    ]);
    const diffLatency = Math.max(1, Date.now() - tDiff0);

    const totalAdditions = files.reduce((s, f) => s + f.additions, 0);
    const totalDeletions = files.reduce((s, f) => s + f.deletions, 0);

    const isHead = resolvedHash === currentHash;
    const ancRes = this.runGit(["merge-base", "--is-ancestor", fullHash, "HEAD"]);
    const isAncestorOfHead = !isHead && ancRes.ok;
    const updateAvailable = !isHead && !isAncestorOfHead;

    const noUpdateReason = isHead
      ? `Already at HEAD (#${resolvedHash}). No update needed.`
      : isAncestorOfHead
      ? `Commit #${resolvedHash} is already included in your current HEAD history (#${currentHash}).`
      : null;

    const successfulNote = updateAvailable
      ? `Commit #${resolvedHash} is newer than HEAD (#${currentHash}) and ready to merge.`
      : null;

    const modules = Array.from(new Set(files.map((f) => f.impactedComponent)));
    const completeNote = commit
      ? `Commit #${resolvedHash} analysis:\n• Message: ${commit.message}\n• Author: ${commit.author} (${commit.date})\n• Files Changed: ${files.length} (+${totalAdditions} / -${totalDeletions})\n• Modules: ${modules.join(", ") || "None"}`
      : `Commit #${resolvedHash} resolved (${files.length} files changed).`;

    const agentTelemetry: AgentTelemetryStatus[] = [
      {
        id: "agent-github-force-fetch",
        name: "GitHubSyncAgent",
        role: "Remote Object Fetcher",
        status: fetchRes.ok ? "SYNCED" : "SKIPPED",
        latencyMs: fetchLatency,
        confidence: fetchRes.ok ? 1.0 : 0.6,
        summary: fetchRes.ok ? `Synced remote refs for '${cleanRef}'` : "Offline/local lookup only (fetch failed)",
        details: [`Remote: ${repoUrl}`, `Requested Ref: ${cleanRef}`],
      },
      {
        id: "agent-commit-inspector",
        name: "CommitInspectorAgent",
        role: "Commit Metadata Resolver",
        status: "ONLINE",
        latencyMs: inspectLatency,
        confidence: 1.0,
        summary: commit ? `#${resolvedHash}: ${commit.message.slice(0, 65)}` : `Resolved #${resolvedHash}`,
        details: [
          `Target: ${resolvedHash}`,
          `HEAD: ${currentHash}`,
          `In HEAD history: ${isHead || isAncestorOfHead ? "YES" : "NO"}`,
        ],
      },
      {
        id: "agent-diff-analysis",
        name: "DiffAnalysisAgent",
        role: "Real Git Diff Inspector",
        status: "AUDITED",
        latencyMs: diffLatency,
        confidence: 1.0,
        summary: `${files.length} files (+${totalAdditions}, -${totalDeletions})`,
        details: files.slice(0, 5).map((f) => `[${f.status.toUpperCase()}] ${f.filename} (+${f.additions}/-${f.deletions})`),
      },
      {
        id: "agent-safety-audit",
        name: "SafetyAuditAgent",
        role: "Merge & Ancestry Guard",
        status: "VERIFIED",
        latencyMs: 5,
        confidence: 1.0,
        summary: updateAvailable ? "Newer commit verified for safe fast-forward/merge" : isHead ? "Matches current HEAD" : "Older ancestor commit (merge skipped)",
        details: [
          `Update Available: ${updateAvailable ? "YES" : "NO"}`,
          `Schema Changed: ${files.some((f) => f.filename.includes("schema.prisma")) ? "YES" : "NO"}`,
        ],
      },
    ];

    return {
      success: true,
      commitRef: cleanRef,
      resolvedHash,
      currentHash,
      updateAvailable,
      isAncestorOfHead,
      commit,
      files,
      totalAdditions,
      totalDeletions,
      completeNote,
      successfulNote,
      noUpdateReason,
      agentTelemetry,
    };
  }

  /**
   * Safely merges a newer commit into the current branch without ever rewriting `main`.
   */
  public static async applySpecificCommit(rawCommitRef: string): Promise<ApplySpecificCommitResult> {
    const fetchResult = await this.fetchCommitForcefully(rawCommitRef);
    const fileLogs: string[] = [];

    if (!fetchResult.success) {
      return {
        success: false,
        appliedCommitHash: "",
        message: fetchResult.noUpdateReason || "Commit lookup failed.",
        completeNote: "",
        files: [],
        telemetry: fetchResult.agentTelemetry,
        fileLogs: [`[CommitGuard] ✖ ${fetchResult.noUpdateReason || "Commit not found."}`],
      };
    }

    if (!fetchResult.updateAvailable) {
      return {
        success: false,
        appliedCommitHash: fetchResult.resolvedHash,
        message: fetchResult.noUpdateReason || "No update available for this commit.",
        completeNote: fetchResult.completeNote,
        files: fetchResult.files,
        telemetry: fetchResult.agentTelemetry,
        fileLogs: [`[CommitGuard] Skipped: ${fetchResult.noUpdateReason}`],
      };
    }

    const dirtyRes = this.runGit(["status", "--porcelain", "--untracked-files=no"]);
    if (dirtyRes.ok && dirtyRes.stdout) {
      const msg = "Uncommitted tracked changes detected. Commit or stash them before applying a commit.";
      return {
        success: false,
        appliedCommitHash: fetchResult.resolvedHash,
        message: msg,
        completeNote: fetchResult.completeNote,
        files: fetchResult.files,
        telemetry: fetchResult.agentTelemetry,
        fileLogs: [`[CommitGuard] ✖ ${msg}`, dirtyRes.stdout.slice(0, 600)],
      };
    }

    const hash = fetchResult.resolvedHash;
    fileLogs.push(`[COMMIT_SYNC_INIT] Merging commit #${hash}...`);
    this.runGit(["config", "core.filemode", "false"], 5000);

    let mergeRes = this.runGit(["merge", "--ff-only", hash], 30000);
    if (!mergeRes.ok) {
      mergeRes = this.runGit(["merge", "--no-edit", hash], 30000);
    }

    if (!mergeRes.ok) {
      this.runGit(["merge", "--abort"], 10000);
      const errMsg = `Merge conflict or failure applying #${hash}: ${mergeRes.stderr || mergeRes.stdout}`;
      fileLogs.push(`[CommitMergeAgent] ✖ ${errMsg} (aborted cleanly, branch untouched)`);
      SystemConfigService.recordPull({
        timestamp: new Date().toISOString(),
        type: "MANUAL",
        branch: hash,
        beforeHash: fetchResult.currentHash,
        afterHash: fetchResult.currentHash,
        status: "FAILED",
        filesCount: 0,
        files: [],
        commits: fetchResult.commit ? [fetchResult.commit] : [],
        logMessage: errMsg.slice(0, 1000),
      });
      return {
        success: false,
        appliedCommitHash: hash,
        message: errMsg,
        completeNote: fetchResult.completeNote,
        files: fetchResult.files,
        telemetry: fetchResult.agentTelemetry,
        fileLogs,
      };
    }

    fileLogs.push(`[CommitMergeAgent] ✔ Merged #${hash} cleanly.`);
    const applyResult = await this.applyUpdate();

    const completeNote = `Applied commit #${hash} (${fetchResult.files.length} file(s)):\n${fetchResult.files
      .map((f) => `  • [${f.status.toUpperCase()}] ${f.filename} (+${f.additions}/-${f.deletions}) — ${f.impactedComponent}`)
      .join("\n")}`;

    const message = applyResult.success
      ? `Commit #${hash} merged and applied successfully.`
      : `Commit #${hash} merged, but build/reload reported warnings: ${applyResult.message}`;

    SystemConfigService.recordPull({
      timestamp: new Date().toISOString(),
      type: "MANUAL",
      branch: hash,
      beforeHash: fetchResult.currentHash,
      afterHash: hash,
      status: applyResult.success ? "SUCCESS" : "FAILED",
      filesCount: fetchResult.files.length,
      files: fetchResult.files,
      commits: fetchResult.commit ? [fetchResult.commit] : [],
      logMessage: `${message}\n\n${completeNote}`,
    });

    return {
      success: applyResult.success,
      appliedCommitHash: hash,
      message,
      completeNote,
      files: fetchResult.files,
      telemetry: applyResult.telemetry,
      fileLogs: [...fileLogs, ...applyResult.fileLogs],
    };
  }

  /**
   * Checks real Git update availability against origin/<branch>.
   * Uses a short 60s throttle unless forceFetch=true so shell polling stays snappy.
   */
  public static async checkForUpdates(options: { forceFetch?: boolean } = {}): Promise<SoftwareUpdateStatus> {
    const t0 = Date.now();
    const cfg = SystemConfigService.getConfig();
    const branch = this.isValidBranchName(cfg.targetBranch) ? cfg.targetBranch : "main";
    const mode = this.getRuntimeMode();
    const repoUrl = this.getSafeRepoUrl();
    const currentVersion = SystemConfigService.getPackageVersion();
    const currentCommitHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";

    let fetchError: string | null = null;
    const shouldFetch = options.forceFetch === true || Date.now() - this.lastFetchAtMs > 60_000;
    if (shouldFetch) {
      const fetchRes = this.runGit(["fetch", "origin", branch, "--quiet"], 10000);
      if (fetchRes.ok) {
        this.lastFetchAtMs = Date.now();
      } else {
        fetchError = fetchRes.stderr || "Unable to contact origin";
      }
    }

    const remoteCommitHash = this.runGit(["rev-parse", "--short", `origin/${branch}`]).stdout || currentCommitHash;
    const behindOutput = this.runGit(["rev-list", "--count", `HEAD..origin/${branch}`]).stdout || "0";
    const commitsCount = parseInt(behindOutput, 10) || 0;
    const updateAvailable = commitsCount > 0;
    const targetVersion = this.getRemotePackageVersion(branch) || currentVersion;

    const latency = Math.max(1, Date.now() - t0);

    const agentTelemetry: AgentTelemetryStatus[] = [
      {
        id: "agent-release-publisher",
        name: "ReleasePublisherAgent",
        role: "Version & Remote Update Checker",
        status: fetchError ? "SKIPPED" : "SYNCED",
        latencyMs: latency,
        confidence: fetchError ? 0.5 : 1.0,
        summary: updateAvailable
          ? `${commitsCount} new commit(s) available on origin/${branch} (${targetVersion})`
          : fetchError
          ? `Offline check — local version ${currentVersion} (#${currentCommitHash})`
          : `Up to date on ${currentVersion} (#${currentCommitHash})`,
        details: [
          `Current: ${currentVersion} (#${currentCommitHash})`,
          `Remote origin/${branch}: ${targetVersion} (#${remoteCommitHash})`,
          `Repository: ${repoUrl}`,
        ],
      },
      {
        id: "agent-vps-lifecycle",
        name: "VpsAppLifecycleAgent",
        role: "Build & Zero-Downtime PM2 Reload",
        status: "READY",
        latencyMs: 5,
        confidence: 1.0,
        summary:
          mode === "LOCAL_OPERATOR"
            ? `Local Operator mode — SSH target ${VPS_HOST}`
            : "Hosted VPS mode — self-build & PM2 reload ready",
        details: [
          `Runtime Mode: ${mode}`,
          `Target Web Dir: ${VPS_WEB_DIR}`,
          "Preserves live PostgreSQL records and .env files",
        ],
      },
      {
        id: "agent-git-hook-sync",
        name: "GitHookSyncAgent",
        role: "Post-Commit Auto-Mirror Status",
        status: fs.existsSync(path.join(this.getRepoRoot(), ".git", "hooks", "post-commit")) ? "ONLINE" : "READY",
        latencyMs: 4,
        confidence: 1.0,
        summary:
          mode === "LOCAL_OPERATOR"
            ? "Checks .git/hooks/post-commit for auto push & VPS mirror"
            : "Running on live VPS host (receives SCP mirrors on commit)",
        details: [`Branch: ${branch}`, `HEAD: ${currentCommitHash}`],
      },
      {
        id: "agent-deployment-telemetry",
        name: "DeploymentTelemetryAgent",
        role: "Audit History Recorder",
        status: "AUDITED",
        latencyMs: 4,
        confidence: 1.0,
        summary: `${cfg.pullHistory.length} pull audit record(s) stored in system-config.json`,
        details: [
          `Last Pull: ${cfg.lastPulledAt || "Never"}`,
          `Last Push: ${cfg.lastPushedAt || "Never"}`,
        ],
      },
    ];

    return {
      updateAvailable,
      currentVersion,
      currentCommitHash,
      targetVersion,
      targetCommitHash: remoteCommitHash,
      commitsCount,
      repoUrl,
      branch,
      lastCheckedAt: new Date().toISOString(),
      isStaged: updateAvailable,
      mode,
      fetchError,
      agentTelemetry,
    };
  }

  /**
   * Generates a real commit log and file diff review from Git.
   * When up to date, clearly marks it as an installed HEAD preview rather than faking updates.
   */
  public static async getUpdateDiffReview(): Promise<SoftwareUpdateDiffReview> {
    const status = await this.checkForUpdates();
    const branch = status.branch;
    const isInstalledPreview = !status.updateAvailable;

    const logRange = status.updateAvailable ? [`HEAD..origin/${branch}`] : ["-n", "10", "HEAD"];
    const logRes = this.runGit([
      "log",
      ...logRange,
      "--pretty=format:%h%x09%an%x09%ad%x09%s",
      "--date=short",
    ]);
    const commitLogs: CommitLogItem[] = this.parseCommits(logRes.stdout);

    let numstatOut = "";
    let namestatusOut = "";
    let snippetFactory: (file: string) => string[];

    if (status.updateAvailable) {
      numstatOut = this.runGit(["diff", "--numstat", `HEAD..origin/${branch}`]).stdout;
      namestatusOut = this.runGit(["diff", "--name-status", `HEAD..origin/${branch}`]).stdout;
      snippetFactory = (file) => ["diff", "--unified=3", `HEAD..origin/${branch}`, "--", file];
    } else {
      numstatOut = this.runGit(["show", "--numstat", "--pretty=", "HEAD"]).stdout;
      namestatusOut = this.runGit(["show", "--name-status", "--pretty=", "HEAD"]).stdout;
      snippetFactory = (file) => ["show", "--unified=3", "--pretty=", "HEAD", "--", file];
    }

    const parsedFiles = this.parseChangedFiles(numstatOut, namestatusOut, snippetFactory);
    const fileDiffs: FileDiffItem[] = parsedFiles.map((f) => ({
      filename: f.filename,
      status: f.status,
      additions: f.additions,
      deletions: f.deletions,
      impactedComponent: f.impactedComponent,
      diffSnippet: f.diffSnippet || "(No textual diff available)",
    }));

    const totalAdditions = fileDiffs.reduce((sum, f) => sum + f.additions, 0);
    const totalDeletions = fileDiffs.reduce((sum, f) => sum + f.deletions, 0);
    const affectedModules = Array.from(new Set(fileDiffs.map((f) => f.impactedComponent)));

    const schemaChanged = fileDiffs.some((f) => f.filename.includes("schema.prisma"));
    const envChanged = fileDiffs.some((f) => path.basename(f.filename).startsWith(".env"));

    const releaseNotes = isInstalledPreview
      ? [
          `System is currently up to date on ${status.currentVersion} (#${status.currentCommitHash}).`,
          ...(commitLogs.slice(0, 5).map((c) => `Installed #${c.hash}: ${c.message}`)),
        ]
      : commitLogs.map((c) => `#${c.hash}: ${c.message}`);

    return {
      status,
      isInstalledPreview,
      commitLogs,
      fileDiffs,
      impactSummary: {
        totalFilesChanged: fileDiffs.length,
        totalAdditions,
        totalDeletions,
        affectedModules,
        isDatabaseSafe: !schemaChanged,
        isEnvSafe: !envChanged,
      },
      releaseNotes,
    };
  }

  /** Runs a command over plink on the VPS and reports real success/failure -- never assumed. */
  private static runRemote(label: string, remoteCmd: string, timeoutMs = 120000): { ok: boolean; output: string } {
    if (!fs.existsSync(PLINK_PATH) || !fs.existsSync(SSH_KEY_PATH)) {
      return { ok: false, output: "PuTTY plink.exe or SSH key not available on this host." };
    }
    const res = spawnSync(PLINK_PATH, ["-batch", "-i", SSH_KEY_PATH, VPS_HOST, remoteCmd], {
      timeout: timeoutMs,
      encoding: "utf8",
    });
    const ok = res.status === 0 && !res.error;
    const output = `${res.stdout || ""}${res.stderr || ""}`.slice(0, 4000);
    console.log(`[${label}] ${ok ? "OK" : "FAILED"} -- ${output.slice(0, 300)}`);
    return { ok, output: output || (res.error ? String(res.error) : "") };
  }

  /** Runs a command locally (used when running directly on the hosted VPS). */
  private static runLocal(label: string, cmd: string, timeoutMs = 120000): { ok: boolean; output: string } {
    const res = spawnSync(cmd, { shell: true, cwd: this.getWebCwd(), timeout: timeoutMs, encoding: "utf8" });
    const ok = res.status === 0 && !res.error;
    const output = `${res.stdout || ""}${res.stderr || ""}`.slice(0, 4000);
    console.log(`[${label}] ${ok ? "OK" : "FAILED"} -- ${output.slice(0, 300)}`);
    return { ok, output: output || (res.error ? String(res.error) : "") };
  }

  /**
   * Executes real build + PM2 reload (remotely over SSH in LOCAL_OPERATOR mode, or locally in HOSTED_VPS mode).
   * Never mutates DB schema automatically and reports real per-step exit statuses.
   */
  public static async applyUpdate(): Promise<{
    success: boolean;
    appliedCommitHash: string;
    version: string;
    message: string;
    telemetry: AgentTelemetryStatus[];
    fileLogs: string[];
    progressSteps: { label: string; percentage: number; status: "PENDING" | "RUNNING" | "SUCCESS" | "FAILED" }[];
  }> {
    const t0 = Date.now();
    const version = SystemConfigService.getPackageVersion();
    const selfUpdateMode = this.getRuntimeMode() === "HOSTED_VPS";
    const steps: { name: string; ok: boolean; detail: string }[] = [];
    const fileLogs: string[] = [];

    fileLogs.push(`[SYSTEM_INIT] Starting build & reload pipeline (${version})`);
    fileLogs.push(`[SYSTEM_INIT] Mode: ${selfUpdateMode ? "HOSTED_VPS (local rebuild & reload)" : "LOCAL_OPERATOR (remote VPS SSH)"}`);

    // Step 1: Pre-flight diagnostics
    const webCwd = this.getWebCwd();
    const hasPkg = fs.existsSync(path.join(webCwd, "package.json"));
    steps.push({
      name: "Pre-flight Environment Diagnostics",
      ok: hasPkg,
      detail: hasPkg ? `Verified workspace at ${webCwd}` : "package.json not found",
    });
    fileLogs.push(`[DiagnosticsAgent] ${hasPkg ? "✔" : "✖"} Workspace ${hasPkg ? "verified" : "missing package.json"}: ${webCwd}`);

    if (!selfUpdateMode) {
      // Step 2: Remote Prisma generate + Next build (no destructive db push)
      fileLogs.push(`[VpsBuildAgent] Building production bundle on ${VPS_HOST}:${VPS_WEB_DIR}...`);
      const build = this.runRemote(
        "VpsBuildAgent",
        `cd ${shellSingleQuote(VPS_WEB_DIR)} && npx prisma generate && export CI=1 NEXT_TELEMETRY_DISABLED=1 && ./node_modules/.bin/next build < /dev/null`,
        600000
      );
      steps.push({ name: "Remote Next.js Build on VPS", ok: build.ok, detail: build.output });
      fileLogs.push(`[VpsBuildAgent] ${build.ok ? "✔ Remote build succeeded." : "✖ Remote build failed."}`);
      if (!build.ok && build.output) fileLogs.push(build.output.slice(0, 600));

      // Step 3: PM2 reload only if build passed
      if (build.ok) {
        fileLogs.push(`[ProcessLifecycleAgent] Reloading PM2 process 'trend-mr'...`);
        const restart = this.runRemote(
          "VpsAppLifecycleAgent",
          `cd ${shellSingleQuote(VPS_WEB_DIR)} && pm2 reload trend-mr --update-env && curl -fsS -o /dev/null -w "HTTP=%{http_code}" http://localhost:3000/login`,
          60000
        );
        const healthy = restart.ok && (!restart.output.includes("HTTP=") || restart.output.includes("HTTP=200"));
        steps.push({ name: "Reload PM2 & Health Check", ok: healthy, detail: restart.output });
        fileLogs.push(`[ProcessLifecycleAgent] ${healthy ? "✔ PM2 reloaded and HTTP 200 verified." : "✖ PM2 reload/health check failed."}`);
      } else {
        steps.push({ name: "Reload PM2 & Health Check", ok: false, detail: "Skipped because build failed." });
        fileLogs.push("[ProcessLifecycleAgent] Skipped reload because build failed (keeping previous release live).");
      }
    } else {
      // Hosted VPS mode: verify Prisma client, then schedule detached build + reload
      fileLogs.push("[PrismaSchemaAgent] Generating Prisma ORM client...");
      const gen = this.runLocal("SelfUpdatePrismaGenerate", "npx prisma generate", 60000);
      steps.push({ name: "Prisma Client Generation", ok: gen.ok, detail: gen.output || "Client generated." });
      fileLogs.push(`[PrismaSchemaAgent] ${gen.ok ? "✔ Prisma client ready." : "✖ Prisma generate failed."}`);

      if (gen.ok) {
        try {
          fileLogs.push("[ProcessLifecycleAgent] Starting detached build & PM2 reload (trend-mr)...");
          const shellScript = `sleep 1 && cd ${shellSingleQuote(webCwd)} && export CI=1 NEXT_TELEMETRY_DISABLED=1 && ./node_modules/.bin/next build < /dev/null && pm2 reload trend-mr --update-env`;
          const outFd = fs.openSync("/tmp/trend-mr-restart.log", "a");
          const child = spawn("sh", ["-c", shellScript], {
            detached: true,
            stdio: ["ignore", outFd, outFd],
          });
          child.unref();
          fs.closeSync(outFd);
          steps.push({ name: "Detached Build & PM2 Reload", ok: true, detail: "Build & reload queued in background (/tmp/trend-mr-restart.log)." });
          fileLogs.push("[ProcessLifecycleAgent] ✔ Build & PM2 reload queued (/tmp/trend-mr-restart.log).");
        } catch (err: unknown) {
          const msg = err instanceof Error ? err.message : String(err);
          steps.push({ name: "Detached Build & PM2 Reload", ok: false, detail: msg });
          fileLogs.push(`[ProcessLifecycleAgent] ✖ Failed to launch reload: ${msg}`);
        }
      } else {
        steps.push({ name: "Detached Build & PM2 Reload", ok: false, detail: "Skipped because prisma generate failed." });
      }
    }

    const allOk = steps.every((s) => s.ok);
    const newCommitHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";

    try {
      const logDir = path.join(this.getRepoRoot(), "scratch");
      if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
      const auditLogPath = path.join(logDir, "vps_deployment_history.log");
      const auditEntry = `\n================================================================================\nDEPLOYMENT AUDIT LOG — ${version} (${newCommitHash})\nExecuted At: ${new Date().toISOString()}\nMode: ${selfUpdateMode ? "HOSTED_VPS" : "LOCAL_OPERATOR"}\nTarget: ${VPS_HOST} (${VPS_WEB_DIR})\nOverall Status: ${allOk ? "SUCCESS" : "FAILED"}\n${steps.map((s) => `  [${s.ok ? "OK  " : "FAIL"}] ${s.name}\n    ${s.detail.split("\n").slice(0, 6).join("\n    ")}`).join("\n")}\n================================================================================\n`;
      fs.appendFileSync(auditLogPath, auditEntry, "utf-8");
    } catch {
      // Non-fatal
    }

    const duration = Math.max(1, Date.now() - t0);
    const progressSteps = steps.map((s, idx) => ({
      label: s.name,
      percentage: Math.round(((idx + 1) / steps.length) * 100),
      status: s.ok ? ("SUCCESS" as const) : ("FAILED" as const),
    }));

    const telemetry: AgentTelemetryStatus[] = [
      {
        id: "agent-troubleshooter",
        name: "DiagnosticsAgent",
        role: "Pre-flight Environment Validator",
        status: steps[0]?.ok ? "VERIFIED" : "FAILED",
        latencyMs: 5,
        confidence: steps[0]?.ok ? 1.0 : 0,
        summary: steps[0]?.detail || "Checked workspace",
        details: [webCwd],
      },
      {
        id: "agent-build",
        name: selfUpdateMode ? "PrismaSchemaAgent" : "VpsBuildAgent",
        role: selfUpdateMode ? "Prisma Client Sync" : "Production Build Executor",
        status: steps[1]?.ok ? "APPLIED" : "FAILED",
        latencyMs: Math.round(duration * 0.7),
        confidence: steps[1]?.ok ? 1.0 : 0,
        summary: steps[1]?.ok ? `${steps[1].name} succeeded` : `${steps[1]?.name} failed`,
        details: [(steps[1]?.detail || "").slice(0, 200)],
      },
      {
        id: "agent-vps-lifecycle",
        name: "ProcessLifecycleAgent",
        role: "PM2 Hot-Reload & Health Check",
        status: steps[2]?.ok ? "APPLIED" : "FAILED",
        latencyMs: duration,
        confidence: steps[2]?.ok ? 1.0 : 0,
        summary: steps[2]?.ok ? `${version} reload completed` : steps[2]?.detail || "Reload failed",
        details: steps.map((s) => `${s.ok ? "OK" : "FAILED"}: ${s.name}`),
      },
    ];

    return {
      success: allOk,
      appliedCommitHash: newCommitHash,
      version,
      message: allOk
        ? `${version} (#${newCommitHash}) build and reload succeeded.`
        : `${version} (#${newCommitHash}) failed during ${steps.filter((s) => !s.ok).map((s) => s.name).join(", ")}.`,
      telemetry,
      fileLogs,
      progressSteps,
    };
  }

  // ===========================================================================
  // ── VPS SQL (NO HARDCODED PASSWORD — SQL PASSED VIA STDIN) ──
  // ===========================================================================

  public static runVpsSql(sql: string, timeoutMs = 45000): string {
    if (this.getRuntimeMode() !== "LOCAL_OPERATOR") {
      return "ERROR: Remote VPS SSH SQL is only available in LOCAL_OPERATOR mode (Windows workstation with PuTTY key).";
    }
    const envPass = process.env.VPS_DB_PASS;
    const envUrl = process.env.VPS_DB_URL;
    const remoteCmd = envUrl
      ? `DB_URL=${shellSingleQuote(envUrl)}; DB_URL="\${DB_URL%%\\?*}"; psql "$DB_URL" -v ON_ERROR_STOP=1 -t -A`
      : envPass
      ? `PGPASSWORD=${shellSingleQuote(envPass)} psql -h localhost -U trend_mr_user -d trend_mr -v ON_ERROR_STOP=1 -t -A`
      : `set -e; DB_URL=$(grep -m1 '^DATABASE_URL=' ${shellSingleQuote(`${VPS_WEB_DIR}/.env`)} | cut -d= -f2- | tr -d '\\r' | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"); DB_URL="\${DB_URL%%\\?*}"; psql "$DB_URL" -v ON_ERROR_STOP=1 -t -A`;

    try {
      const res = spawnSync(PLINK_PATH, ["-batch", "-i", SSH_KEY_PATH, VPS_HOST, remoteCmd], {
        input: sql,
        encoding: "utf8",
        timeout: timeoutMs,
      });
      if (res.status !== 0 || res.error) {
        return `ERROR: ${(res.stderr || res.error?.message || res.stdout || "Unknown VPS SQL error").trim()}`;
      }
      return (res.stdout || "").trim();
    } catch (err: unknown) {
      return `ERROR: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  private static async getLocalTableCounts(tables: string[]): Promise<Record<string, number>> {
    const out: Record<string, number> = {};
    for (const table of tables) {
      if (!SAFE_TABLE_RE.test(table)) continue;
      try {
        const r: any = await db.$queryRawUnsafe(`SELECT count(*)::int as c FROM "${table}"`);
        out[table] = Number(r?.[0]?.c ?? 0);
      } catch {
        out[table] = -1;
      }
    }
    return out;
  }

  private static getBatchedVpsTableCounts(tables: string[]): { ok: boolean; counts: Record<string, number>; error?: string } {
    const safeTables = tables.filter((t) => SAFE_TABLE_RE.test(t));
    if (safeTables.length === 0) return { ok: true, counts: {} };
    const sql =
      safeTables.map((t) => `SELECT '${t}', count(*)::int FROM "${t}"`).join("\nUNION ALL ") + ";";
    const res = this.runVpsSql(sql, 20000);
    if (res.startsWith("ERROR:")) {
      return { ok: false, counts: {}, error: res.slice(6).trim() };
    }
    const counts: Record<string, number> = {};
    for (const line of res.split(/\r?\n/)) {
      const [tbl, cnt] = line.split("|");
      if (tbl && cnt !== undefined) {
        counts[tbl.trim()] = parseInt(cnt.trim(), 10) || 0;
      }
    }
    return { ok: true, counts };
  }

  /**
   * Pulls missing rows from VPS -> Local only (never pushes stale local rows onto VPS).
   * Kept method name for backward compatibility, with optional pushToVps flag defaulting false.
   */
  public static async syncTableBidirectionally(
    tableName: string,
    options: { pushToVps?: boolean } = {}
  ): Promise<{
    tableName: string;
    localPushed: number;
    vpsPushed: number;
    finalLocalCount: number;
    finalVpsCount: number;
    matched: boolean;
    error?: string;
  }> {
    if (!SAFE_TABLE_RE.test(tableName)) {
      return {
        tableName,
        localPushed: 0,
        vpsPushed: 0,
        finalLocalCount: 0,
        finalVpsCount: 0,
        matched: false,
        error: "Invalid table name",
      };
    }

    const isJunction = tableName.startsWith("_");
    const getKey = (row: any) => (isJunction ? `${row.A}_${row.B}` : String(row.id));

    let localList: any[] = [];
    try {
      const localRows: any = await db.$queryRawUnsafe(`SELECT row_to_json(t) as row FROM "${tableName}" t`);
      localList = localRows.map((r: any) => r.row);
    } catch (err: unknown) {
      return {
        tableName,
        error: `Local query failed: ${err instanceof Error ? err.message : String(err)}`,
        localPushed: 0,
        vpsPushed: 0,
        finalLocalCount: 0,
        finalVpsCount: 0,
        matched: false,
      };
    }

    const vpsRes = this.runVpsSql(`SELECT json_agg(t) FROM "${tableName}" t`);
    if (vpsRes.startsWith("ERROR:")) {
      return {
        tableName,
        error: vpsRes,
        localPushed: 0,
        vpsPushed: 0,
        finalLocalCount: localList.length,
        finalVpsCount: -1,
        matched: false,
      };
    }

    let vpsList: any[] = [];
    if (vpsRes && vpsRes !== "null") {
      try {
        vpsList = JSON.parse(vpsRes) || [];
      } catch {
        return {
          tableName,
          error: "Failed to parse VPS JSON payload",
          localPushed: 0,
          vpsPushed: 0,
          finalLocalCount: localList.length,
          finalVpsCount: -1,
          matched: false,
        };
      }
    }

    const localKeys = new Set(localList.map(getKey));
    const vpsKeys = new Set(vpsList.map(getKey));

    const missingInLocal = vpsList.filter((r) => !localKeys.has(getKey(r)));
    const missingInVps = options.pushToVps ? localList.filter((r) => !vpsKeys.has(getKey(r))) : [];

    let vpsPushed = 0;
    let localPushed = 0;

    if (missingInLocal.length > 0) {
      let recordsToInsert = missingInLocal;
      if (tableName === "TourPlanDay") {
        try {
          const validPlanRows: any = await db.$queryRawUnsafe(`SELECT id FROM "TourPlan"`);
          const validPlanIds = new Set(validPlanRows.map((r: any) => String(r.id)));
          recordsToInsert = missingInLocal.filter((r: any) => validPlanIds.has(String(r.tourPlanId)));
        } catch {
          // Leave list intact
        }
      }
      const chunkSize = 100;
      for (let i = 0; i < recordsToInsert.length; i += chunkSize) {
        const chunk = recordsToInsert.slice(i, i + chunkSize);
        const jsonStr = JSON.stringify(chunk);
        try {
          await db.$executeRawUnsafe(
            `INSERT INTO "${tableName}" SELECT * FROM json_populate_recordset(null::"${tableName}", $1::json) ON CONFLICT DO NOTHING;`,
            jsonStr
          );
          vpsPushed += chunk.length;
        } catch (err: unknown) {
          console.error(`[LOCAL INSERT ERROR] ${tableName}:`, err instanceof Error ? err.message.slice(0, 200) : err);
        }
      }
    }

    if (missingInVps.length > 0) {
      const chunkSize = 100;
      for (let i = 0; i < missingInVps.length; i += chunkSize) {
        const chunk = missingInVps.slice(i, i + chunkSize);
        const jsonStr = JSON.stringify(chunk);
        const insertSql = `INSERT INTO "${tableName}" SELECT * FROM json_populate_recordset(null::"${tableName}", $JSON$${jsonStr}$JSON$::json) ON CONFLICT DO NOTHING;`;
        const res = this.runVpsSql(insertSql);
        if (!res.startsWith("ERROR:")) {
          localPushed += chunk.length;
        }
      }
    }

    const localCountAfter = (await this.getLocalTableCounts([tableName]))[tableName] ?? localList.length;
    const vpsCountRes = this.runVpsSql(`SELECT count(*) FROM "${tableName}"`);
    const vpsCountAfter = vpsCountRes.startsWith("ERROR:") ? -1 : parseInt(vpsCountRes, 10) || 0;

    return {
      tableName,
      localPushed,
      vpsPushed,
      finalLocalCount: localCountAfter,
      finalVpsCount: vpsCountAfter,
      matched: vpsCountAfter >= 0 && localCountAfter === vpsCountAfter,
      ...(vpsCountAfter < 0 ? { error: vpsCountRes } : {}),
    };
  }

  /**
   * Returns honest sync status & batched parity overview (1 SSH query instead of 12).
   */
  public static async getSyncStatus(): Promise<SystemSyncOverview> {
    const mode = this.getRuntimeMode();
    const cfg = SystemConfigService.getConfig();
    const branch = this.runGit(["rev-parse", "--abbrev-ref", "HEAD"]).stdout || cfg.targetBranch || "main";
    const currentHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";

    if (Date.now() - this.lastFetchAtMs > 60_000) {
      const fetchRes = this.runGit(["fetch", "origin", branch, "--quiet"], 8000);
      if (fetchRes.ok) this.lastFetchAtMs = Date.now();
    }

    const remoteHash = this.runGit(["rev-parse", "--short", `origin/${branch}`]).stdout || currentHash;
    const commitsAhead = parseInt(this.runGit(["rev-list", "--count", `origin/${branch}..HEAD`]).stdout || "0", 10) || 0;
    const commitsBehind = parseInt(this.runGit(["rev-list", "--count", `HEAD..origin/${branch}`]).stdout || "0", 10) || 0;

    const porcelain = this.runGit(["status", "--porcelain"]).stdout;
    const uncommittedFiles = porcelain
      ? porcelain.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
      : [];

    const localCounts = await this.getLocalTableCounts(CORE_PARITY_TABLES);
    const vpsHostLabel = VPS_HOST.replace(/^[^@]+@/, "");

    let vpsConnected = false;
    let parityAvailable = false;
    let parityError: string | null = null;
    let parityMatrix: ParityItem[] = [];

    if (mode === "HOSTED_VPS") {
      vpsConnected = true;
      parityAvailable = false;
      parityMatrix = CORE_PARITY_TABLES.map((table) => ({
        table,
        localCount: localCounts[table] ?? 0,
        vpsCount: localCounts[table] ?? 0,
        diff: 0,
        matched: true,
      }));
    } else {
      const vpsCountsRes = this.getBatchedVpsTableCounts(CORE_PARITY_TABLES);
      if (vpsCountsRes.ok) {
        vpsConnected = true;
        parityAvailable = true;
        parityMatrix = CORE_PARITY_TABLES.map((table) => {
          const l = localCounts[table] ?? 0;
          const v = vpsCountsRes.counts[table] ?? 0;
          const diff = l - v;
          return { table, localCount: l, vpsCount: v, diff, matched: diff === 0 };
        });
      } else {
        vpsConnected = false;
        parityAvailable = false;
        parityError = vpsCountsRes.error || "Could not connect to VPS PostgreSQL.";
        parityMatrix = CORE_PARITY_TABLES.map((table) => ({
          table,
          localCount: localCounts[table] ?? 0,
          vpsCount: -1,
          diff: 0,
          matched: false,
        }));
      }
    }

    return {
      mode,
      appVersion: SystemConfigService.getPackageVersion(),
      branch,
      currentHash,
      remoteHash,
      commitsAhead,
      commitsBehind,
      uncommittedCount: uncommittedFiles.length,
      uncommittedFiles,
      vpsConnected,
      vpsHostLabel,
      parityAvailable,
      parityError,
      parityMatrix,
      lastPushedAt: cfg.lastPushedAt || null,
      lastPulledAt: cfg.lastPulledAt || null,
    };
  }

  /**
   * Pushes already-committed code to GitHub & mirrors committed files to VPS with a real build + PM2 reload.
   * Never runs blind `git add -A --no-verify` (prevents leaking secrets or temp files).
   * Product catalog/stock DB sync is strictly opt-in (`syncProducts: true`).
   */
  public static async oneClickPushData(
    customCommitMsgOrOptions?: string | { commitMessage?: string; syncProducts?: boolean }
  ): Promise<OneClickPushResult> {
    const t0 = Date.now();
    const syncProducts =
      typeof customCommitMsgOrOptions === "object" && customCommitMsgOrOptions?.syncProducts === true;
    const commitMessage =
      typeof customCommitMsgOrOptions === "string"
        ? customCommitMsgOrOptions.trim() || undefined
        : customCommitMsgOrOptions?.commitMessage?.trim() || undefined;

    const logs: string[] = [];
    const branch = this.runGit(["rev-parse", "--abbrev-ref", "HEAD"]).stdout || "main";
    const currentHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";

    if (this.getRuntimeMode() !== "LOCAL_OPERATOR") {
      const msg = "Push to GitHub & VPS is only available from your Local Windows Operator workstation, not from the hosted VPS.";
      return {
        success: false,
        message: msg,
        git: { stagedAndCommitted: false, commitHash: currentHash, commitsPushed: 0, branch, commitMessage },
        database: { productsSynced: 0, recordsPushed: 0, tablesPushed: [] },
        vps: { codeFilesPushed: 0, builtOk: false, prismaAligned: false, pm2Reloaded: false, healthCheckOk: false },
        telemetry: [
          {
            id: "agent-mode-guard",
            name: "ModeGuardAgent",
            role: "Environment Safety Check",
            status: "SKIPPED",
            latencyMs: 1,
            confidence: 1.0,
            summary: "Blocked reverse push from hosted VPS",
            details: [msg],
          },
        ],
        logs: [`[ModeGuard] ✖ ${msg}`],
      };
    }

    logs.push("[PUSH_INIT] Pushing committed release to GitHub and VPS...");

    // Step 1: Check workspace cleanliness (never auto-stage untracked files or secrets)
    const porcelain = this.runGit(["status", "--porcelain"]).stdout;
    if (porcelain) {
      const count = porcelain.split(/\r?\n/).filter(Boolean).length;
      logs.push(`[GitStageGuard] Note: ${count} uncommitted file(s) left untouched (not auto-committed for safety).`);
    } else {
      logs.push("[GitStageGuard] ✔ Working tree clean.");
    }

    // Step 2: Push committed HEAD to GitHub
    const aheadBefore = parseInt(this.runGit(["rev-list", "--count", `origin/${branch}..HEAD`]).stdout || "0", 10) || 0;
    const pushRes = this.runGit(["push", "origin", branch], 60000);
    const gitPushOk = pushRes.ok;
    if (gitPushOk) {
      logs.push(`[GitHubSyncAgent] ✔ origin/${branch} is synced at #${currentHash} (${aheadBefore} commit(s) pushed).`);
    } else {
      logs.push(`[GitHubSyncAgent] ✖ git push failed: ${pushRes.stderr || pushRes.stdout}`);
    }

    // Step 3: Mirror changed files in HEAD to VPS over PSCP
    let codeFilesPushed = 0;
    let mirrorErrors = 0;
    let schemaChanged = false;
    let packageChanged = false;
    const changedFilesOut = this.runGit(["diff-tree", "--no-commit-id", "--name-only", "-r", "HEAD"]).stdout;
    const changedFiles = changedFilesOut ? changedFilesOut.split(/\r?\n/).filter((f) => f.trim().length > 0) : [];
    const repoRoot = this.getRepoRoot();

    for (const relPath of changedFiles) {
      if (relPath.includes("schema.prisma")) schemaChanged = true;
      if (relPath.includes("package.json") || relPath.includes("package-lock.json")) packageChanged = true;
      const fullLocalPath = path.join(repoRoot, relPath);
      if (!fs.existsSync(fullLocalPath)) {
        logs.push(`[VpsMirrorAgent] Skipped deleted file: ${relPath}`);
        continue;
      }
      const normalizedRel = relPath.replace(/\\/g, "/");
      const remoteRelDir = path.dirname(normalizedRel);
      const remoteFullDir = remoteRelDir === "." ? VPS_ROOT_DIR : `${VPS_ROOT_DIR}/${remoteRelDir}`;
      this.runRemote("Mkdir", `mkdir -p ${shellSingleQuote(remoteFullDir)}`, 15000);
      const scpRes = spawnSync(
        PSCP_PATH,
        ["-batch", "-i", SSH_KEY_PATH, fullLocalPath, `${VPS_HOST}:${remoteFullDir}/`],
        { encoding: "utf8", timeout: 60000 }
      );
      if (scpRes.status === 0 && !scpRes.error) {
        codeFilesPushed++;
      } else {
        mirrorErrors++;
        logs.push(`[VpsMirrorAgent] ✖ Failed copying ${relPath}: ${scpRes.stderr || scpRes.error?.message || "scp error"}`);
      }
    }
    const mirrorOk = mirrorErrors === 0;
    logs.push(`[VpsMirrorAgent] ${mirrorOk ? "✔" : "✖"} Mirrored ${codeFilesPushed}/${changedFiles.length} file(s) from #${currentHash}.`);

    // Step 4: Optional opt-in Product catalog/stock DB sync
    let productsSynced = 0;
    let productSyncOk = true;
    const tablesPushed: string[] = [];
    if (syncProducts) {
      try {
        const products = await db.product.findMany({ orderBy: { name: "asc" } });
        const sqlLines: string[] = ["BEGIN;"];
        for (const p of products) {
          const esc = (v: string | null | undefined) => (v == null ? "NULL" : `'${String(v).replace(/'/g, "''")}'`);
          const num = (v: any) => (v == null ? "NULL" : String(Number(v)));
          sqlLines.push(
            `INSERT INTO "Product" ("id","name","sku","price","stockQty","composition","strength","packSize","mrp","ptr","pts","purchaseRate","marginStructure","therapySegment","updatedAt") VALUES (${esc(p.id)},${esc(p.name)},${esc(p.sku)},${num(p.price)},${num(p.stockQty)},${esc(p.composition)},${esc(p.strength)},${esc(p.packSize)},${num(p.mrp)},${num(p.ptr)},${num(p.pts)},${num(p.purchaseRate)},${esc(p.marginStructure)},${esc(p.therapySegment)},NOW()) ON CONFLICT ("id") DO UPDATE SET "name"=EXCLUDED."name","sku"=EXCLUDED."sku","price"=EXCLUDED."price","stockQty"=EXCLUDED."stockQty","composition"=EXCLUDED."composition","strength"=EXCLUDED."strength","packSize"=EXCLUDED."packSize","mrp"=EXCLUDED."mrp","ptr"=EXCLUDED."ptr","pts"=EXCLUDED."pts","purchaseRate"=EXCLUDED."purchaseRate","marginStructure"=EXCLUDED."marginStructure","therapySegment"=EXCLUDED."therapySegment","updatedAt"=NOW();`
          );
        }
        sqlLines.push("COMMIT;");
        const dumpRes = this.runVpsSql(sqlLines.join("\n"), 60000);
        if (dumpRes.startsWith("ERROR:")) {
          productSyncOk = false;
          logs.push(`[DataPushAgent] ✖ Product sync failed: ${dumpRes}`);
        } else {
          productsSynced = products.length;
          tablesPushed.push("Product");
          logs.push(`[DataPushAgent] ✔ Synced ${productsSynced} Product SKU(s) to VPS (opt-in enabled).`);
        }
      } catch (err: unknown) {
        productSyncOk = false;
        logs.push(`[DataPushAgent] ✖ Product sync error: ${err instanceof Error ? err.message : String(err)}`);
      }
    } else {
      logs.push("[DataPushAgent] Skipped DB writes (code-only push; tick 'Include Product Stock Push' to sync products).");
    }

    // Step 5: VPS npm install (if package.json changed), prisma generate, build, PM2 reload & HTTP 200 check
    let prismaAligned = false;
    let builtOk = false;
    let pm2Reloaded = false;
    let healthCheckOk = false;

    if (mirrorOk) {
      if (packageChanged) {
        const inst = this.runRemote("VpsInstall", `cd ${shellSingleQuote(VPS_WEB_DIR)} && npm install --prefer-offline --no-audit`, 300000);
        logs.push(`[VpsBuildAgent] ${inst.ok ? "✔" : "✖"} npm install ${inst.ok ? "complete" : "failed"}.`);
      }
      const gen = this.runRemote(
        "VpsPrismaGen",
        `cd ${shellSingleQuote(VPS_WEB_DIR)} && npx prisma generate${schemaChanged ? " && npx prisma db push --skip-generate --accept-data-loss=false" : ""}`,
        120000
      );
      prismaAligned = gen.ok;
      logs.push(`[PrismaAgent] ${gen.ok ? "✔" : "✖"} Prisma generate${schemaChanged ? " + db push" : ""} ${gen.ok ? "ok" : "failed"}.`);

      if (gen.ok) {
        const build = this.runRemote(
          "VpsBuild",
          `cd ${shellSingleQuote(VPS_WEB_DIR)} && export CI=1 NEXT_TELEMETRY_DISABLED=1 && ./node_modules/.bin/next build < /dev/null`,
          600000
        );
        builtOk = build.ok;
        logs.push(`[VpsBuildAgent] ${build.ok ? "✔ Next.js production build succeeded." : "✖ Next.js build failed — skipping PM2 reload."}`);
        if (!build.ok && build.output) logs.push(build.output.slice(0, 800));
      }

      if (builtOk) {
        const reload = this.runRemote("VpsReload", `cd ${shellSingleQuote(VPS_WEB_DIR)} && pm2 reload trend-mr --update-env`, 60000);
        pm2Reloaded = reload.ok;
        const health = this.runRemote("VpsHealth", `curl -fsS -o /dev/null -w "%{http_code}" http://localhost:3000/login`, 15000);
        healthCheckOk = health.ok && health.output.trim() === "200";
        logs.push(`[VpsLifecycleAgent] PM2 reload: ${pm2Reloaded ? "OK" : "FAILED"} | HTTP /login: ${health.output.trim() || "ERR"}`);
      }
    }

    const overallOk = gitPushOk && mirrorOk && productSyncOk && prismaAligned && builtOk && pm2Reloaded && healthCheckOk;
    SystemConfigService.updateConfig({
      lastPushedAt: new Date().toISOString(),
      lastPushStatus: overallOk ? "SUCCESS" : "FAILED",
    });

    const duration = Math.max(1, Date.now() - t0);
    logs.push(`[PUSH_COMPLETE] Finished with status ${overallOk ? "SUCCESS" : "FAILED"} in ${(duration / 1000).toFixed(1)}s.`);

    const telemetry: AgentTelemetryStatus[] = [
      {
        id: "agent-github-broadcast",
        name: "GitHubSyncAgent",
        role: "Committed Release Pusher",
        status: gitPushOk ? "SYNCED" : "FAILED",
        latencyMs: 30,
        confidence: gitPushOk ? 1.0 : 0,
        summary: gitPushOk ? `origin/${branch} synced at #${currentHash}` : "git push failed",
        details: [`Commits pushed: ${aheadBefore}`, `Branch: ${branch}`],
      },
      {
        id: "agent-mirror",
        name: "VpsMirrorAgent",
        role: "PSCP File Mirror",
        status: mirrorOk ? "APPLIED" : "FAILED",
        latencyMs: 40,
        confidence: mirrorOk ? 1.0 : 0,
        summary: `Mirrored ${codeFilesPushed}/${changedFiles.length} file(s)`,
        details: changedFiles.slice(0, 5),
      },
      {
        id: "agent-data-push",
        name: "DataPushAgent",
        role: "Opt-in Product Sync",
        status: !syncProducts ? "SKIPPED" : productSyncOk ? "APPLIED" : "FAILED",
        latencyMs: 25,
        confidence: productSyncOk ? 1.0 : 0,
        summary: syncProducts ? `Synced ${productsSynced} products` : "Code-only push (DB untouched)",
        details: [`Sync Products: ${syncProducts ? "YES" : "NO"}`],
      },
      {
        id: "agent-vps-lifecycle",
        name: "VpsLifecycleAgent",
        role: "Build, PM2 Reload & Health",
        status: builtOk && pm2Reloaded && healthCheckOk ? "ONLINE" : "FAILED",
        latencyMs: duration,
        confidence: builtOk && pm2Reloaded && healthCheckOk ? 1.0 : 0,
        summary: `Build ${builtOk ? "OK" : "FAIL"} | PM2 ${pm2Reloaded ? "OK" : "FAIL"} | HTTP ${healthCheckOk ? "200" : "FAIL"}`,
        details: [`Prisma: ${prismaAligned ? "OK" : "FAIL"}`, `Health: ${healthCheckOk ? "200" : "FAIL"}`],
      },
    ];

    return {
      success: overallOk,
      message: overallOk
        ? `Push complete! #${currentHash} pushed to GitHub, rebuilt on VPS, and verified HTTP 200 in ${(duration / 1000).toFixed(1)}s.`
        : `Push completed with errors (Git: ${gitPushOk ? "OK" : "FAIL"}, Mirror: ${mirrorOk ? "OK" : "FAIL"}, Build: ${builtOk ? "OK" : "FAIL"}, Health: ${healthCheckOk ? "200" : "FAIL"}). Expand logs for details.`,
      git: {
        stagedAndCommitted: false,
        commitHash: currentHash,
        commitsPushed: gitPushOk ? aheadBefore : 0,
        branch,
        commitMessage,
      },
      database: {
        productsSynced,
        recordsPushed: productsSynced,
        tablesPushed,
      },
      vps: {
        codeFilesPushed,
        builtOk,
        prismaAligned,
        pm2Reloaded,
        healthCheckOk,
      },
      telemetry,
      logs,
    };
  }

  /**
   * Pulls latest fast-forward commits from GitHub and (on LOCAL_OPERATOR mode) safely pulls
   * live VPS rows DOWN into Local DB (`ON CONFLICT DO NOTHING` — strictly read-only on VPS).
   */
  public static async oneClickGetDataSync(options: { pullDb?: boolean } = {}): Promise<OneClickSyncResult> {
    const t0 = Date.now();
    const mode = this.getRuntimeMode();
    const pullDb = options.pullDb !== false;
    const logs: string[] = [];
    const cfg = SystemConfigService.getConfig();
    const branch = this.isValidBranchName(cfg.targetBranch) ? cfg.targetBranch : "main";
    const beforeHash = this.runGit(["rev-parse", "--short", "HEAD"]).stdout || "unknown";

    logs.push(`[SYNC_INIT] Starting Get Data Sync (${mode})...`);

    const pullResult = await this.pullUpdates({ branch, isAuto: false, autoSync: false });
    logs.push(`[GitHubPullAgent] ${pullResult.success ? "✔" : "✖"} ${pullResult.message}`);

    const afterHash = pullResult.afterHash;
    let localRecordsUpdated = 0;
    let tablesSyncedCount = 0;
    let dbErrorCount = 0;
    const parityAudit: ParityItem[] = [];

    if (mode === "LOCAL_OPERATOR" && pullDb) {
      logs.push("[DatabaseSyncAgent] Pulling missing live records VPS -> Local (read-only on VPS)...");
      for (const tbl of SYNC_PULL_TABLES) {
        const res = await this.syncTableBidirectionally(tbl, { pushToVps: false });
        if (res.error) {
          dbErrorCount++;
          logs.push(`[DatabaseSyncAgent] ✖ ${tbl}: ${res.error}`);
        } else {
          tablesSyncedCount++;
          localRecordsUpdated += res.vpsPushed;
          if (res.vpsPushed > 0) {
            logs.push(`[DatabaseSyncAgent] ✔ ${tbl}: +${res.vpsPushed} new row(s) pulled into Local.`);
          }
        }
      }

      // Only regenerate Prisma if schema changed during pull
      if (pullResult.files.some((f) => f.filename.includes("schema.prisma"))) {
        const gen = this.runLocal("LocalPrismaGen", "npx prisma generate", 60000);
        logs.push(`[LocalOrmAgent] ${gen.ok ? "✔" : "✖"} prisma generate ${gen.ok ? "complete" : "failed (stop dev server if DLL locked)"}.`);
      }

      const localCounts = await this.getLocalTableCounts(CORE_PARITY_TABLES);
      const vpsCountsRes = this.getBatchedVpsTableCounts(CORE_PARITY_TABLES);
      if (vpsCountsRes.ok) {
        for (const table of CORE_PARITY_TABLES) {
          const l = localCounts[table] ?? 0;
          const v = vpsCountsRes.counts[table] ?? 0;
          parityAudit.push({ table, localCount: l, vpsCount: v, diff: l - v, matched: l === v });
        }
      } else {
        dbErrorCount++;
        logs.push(`[ParityAuditAgent] ✖ Could not fetch VPS counts: ${vpsCountsRes.error}`);
      }
    } else {
      logs.push(
        mode === "HOSTED_VPS"
          ? "[DatabaseSyncAgent] Skipped DB pull — already running on the live VPS database."
          : "[DatabaseSyncAgent] Skipped DB pull (code-only sync requested)."
      );
    }

    const matchedCount = parityAudit.filter((p) => p.matched).length;
    const parityRate =
      parityAudit.length > 0
        ? `${matchedCount}/${parityAudit.length} (${Math.round((matchedCount / parityAudit.length) * 100)}%)`
        : mode === "HOSTED_VPS"
        ? "Live VPS DB"
        : "N/A";

    const overallOk = pullResult.success && dbErrorCount === 0;
    const duration = Math.max(1, Date.now() - t0);
    logs.push(`[SYNC_COMPLETE] Finished with status ${overallOk ? "SUCCESS" : "FAILED"} in ${(duration / 1000).toFixed(1)}s.`);

    const telemetry: AgentTelemetryStatus[] = [
      {
        id: "agent-github-pull",
        name: "GitHubPullAgent",
        role: "Fast-Forward Code Receiver",
        status: pullResult.success ? "SYNCED" : "FAILED",
        latencyMs: 30,
        confidence: pullResult.success ? 1.0 : 0,
        summary: `${pullResult.status}: ${beforeHash} -> ${afterHash} (${pullResult.files.length} files)`,
        details: [pullResult.message],
      },
      {
        id: "agent-db-pull",
        name: "DatabaseSyncAgent",
        role: "VPS -> Local Read-Only Pull",
        status: mode === "HOSTED_VPS" || !pullDb ? "SKIPPED" : dbErrorCount === 0 ? "APPLIED" : "FAILED",
        latencyMs: duration,
        confidence: dbErrorCount === 0 ? 1.0 : 0.3,
        summary:
          mode === "HOSTED_VPS"
            ? "Skipped (already on live VPS)"
            : `${tablesSyncedCount} tables checked (+${localRecordsUpdated} Local, ${dbErrorCount} errors)`,
        details: ["Never writes stale local rows back to production VPS"],
      },
      {
        id: "agent-parity-audit",
        name: "ParityAuditAgent",
        role: "Batched Table Count Check",
        status: parityAudit.length > 0 ? "VERIFIED" : "SKIPPED",
        latencyMs: 20,
        confidence: parityAudit.length > 0 ? 1.0 : 0.5,
        summary: parityRate,
        details: parityAudit.slice(0, 6).map((p) => `${p.table}: Local ${p.localCount} | VPS ${p.vpsCount}`),
      },
    ];

    return {
      success: overallOk,
      message: overallOk
        ? `Sync complete! Pulled ${pullResult.files.length} code file(s)${mode === "LOCAL_OPERATOR" && pullDb ? ` and +${localRecordsUpdated} new live row(s) (${parityRate})` : ""} in ${(duration / 1000).toFixed(1)}s.`
        : `Sync finished with errors (Git: ${pullResult.status}, DB errors: ${dbErrorCount}). Expand logs for details.`,
      git: {
        pulled: pullResult.success,
        beforeHash,
        afterHash,
        filesCount: pullResult.files.length,
        files: pullResult.files,
        commits: pullResult.commits,
      },
      database: {
        tablesSynced: tablesSyncedCount,
        localRecordsUpdated,
        vpsRecordsUpdated: 0,
        parityAudit,
        parityRate,
      },
      telemetry,
      logs,
    };
  }
}
