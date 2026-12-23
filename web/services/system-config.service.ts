import fs from "fs";
import path from "path";

export type AutoPullSchedule = "TWICE_WEEKLY" | "DAILY" | "OFF";

export interface PulledFileInfo {
  filename: string;
  status: "added" | "modified" | "deleted";
  additions: number;
  deletions: number;
  impactedComponent: string;
  diffSnippet?: string;
}

export interface CommitInfo {
  hash: string;
  author: string;
  date: string;
  message: string;
}

export interface PullHistoryRecord {
  id: string;
  timestamp: string;
  type: "AUTO" | "MANUAL";
  branch: string;
  beforeHash: string;
  afterHash: string;
  status: "SUCCESS" | "NO_CHANGES" | "FAILED";
  filesCount: number;
  files: PulledFileInfo[];
  commits: CommitInfo[];
  logMessage: string;
}

export interface SystemConfigData {
  appVersion: string;
  targetVersion: string;
  githubRepoUrl: string;
  targetBranch: string;
  autoPullEnabled: boolean;
  autoPullSchedule: AutoPullSchedule; // TWICE_WEEKLY (Mon & Thu 03:00 IST), DAILY (03:00 IST), or OFF
  autoSyncOnPull: boolean; // Auto-apply migrations & PM2 reload on pull
  lastCheckedAt: string | null;
  lastPulledAt: string | null;
  lastPullStatus: "SUCCESS" | "NO_CHANGES" | "FAILED" | "PENDING" | null;
  lastPushedAt?: string | null;
  lastPushStatus?: "SUCCESS" | "FAILED" | null;
  lastPulledFiles: PulledFileInfo[];
  lastFetchedCommits: CommitInfo[];
  pullHistory: PullHistoryRecord[];
}

function readPackageVersion(): string {
  const candidates = [
    path.resolve(process.cwd(), "package.json"),
    path.resolve(process.cwd(), "web", "package.json"),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        const pkg = JSON.parse(fs.readFileSync(candidate, "utf8"));
        if (pkg?.name === "web" && typeof pkg?.version === "string" && pkg.version.trim()) {
          const v = pkg.version.trim();
          return v.startsWith("v") ? v : `v${v}`;
        }
      }
    } catch {
      // Ignore and try next candidate
    }
  }
  return "v1.0.0";
}

function getDefaultConfig(): SystemConfigData {
  const pkgVersion = readPackageVersion();
  return {
    appVersion: pkgVersion,
    targetVersion: pkgVersion,
    githubRepoUrl: "https://github.com/metapharsic/Metapharsic_Trend.git",
    targetBranch: "main",
    autoPullEnabled: true,
    autoPullSchedule: "TWICE_WEEKLY",
    autoSyncOnPull: false,
    lastCheckedAt: null,
    lastPulledAt: null,
    lastPullStatus: null,
    lastPushedAt: null,
    lastPushStatus: null,
    lastPulledFiles: [],
    lastFetchedCommits: [],
    pullHistory: [],
  };
}

export class SystemConfigService {
  public static getPackageVersion(): string {
    return readPackageVersion();
  }

  private static getConfigPath(): string {
    const base = path.resolve(process.cwd(), "data");
    if (!fs.existsSync(base)) {
      try {
        fs.mkdirSync(base, { recursive: true });
      } catch {
        // Fallback
      }
    }
    return path.join(base, "system-config.json");
  }

  public static getConfig(): SystemConfigData {
    const defaults = getDefaultConfig();
    try {
      const p = this.getConfigPath();
      if (fs.existsSync(p)) {
        const raw = fs.readFileSync(p, "utf8");
        const parsed = JSON.parse(raw);
        return {
          ...defaults,
          ...parsed,
          appVersion: defaults.appVersion,
        };
      }
    } catch (err) {
      console.error("[SystemConfigService] Error reading config file, falling back to defaults:", err);
    }
    return defaults;
  }

  public static updateConfig(patch: Partial<SystemConfigData>): SystemConfigData {
    const current = this.getConfig();
    const next: SystemConfigData = {
      ...current,
      ...patch,
    };
    try {
      const p = this.getConfigPath();
      fs.writeFileSync(p, JSON.stringify(next, null, 2), "utf8");
    } catch (err) {
      console.error("[SystemConfigService] Error writing config file:", err);
    }
    return next;
  }

  public static recordPull(record: Omit<PullHistoryRecord, "id">): SystemConfigData {
    const current = this.getConfig();
    const newRecord: PullHistoryRecord = {
      ...record,
      id: `pull-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
    };

    const nextHistory = [newRecord, ...(current.pullHistory || [])].slice(0, 50); // Keep last 50
    return this.updateConfig({
      lastPulledAt: record.timestamp,
      lastPullStatus: record.status,
      lastPulledFiles: record.files.length > 0 ? record.files : current.lastPulledFiles,
      lastFetchedCommits: record.commits.length > 0 ? record.commits : current.lastFetchedCommits,
      pullHistory: nextHistory,
    });
  }

  public static getNextScheduledPull(): string {
    const config = this.getConfig();
    if (!config.autoPullEnabled || config.autoPullSchedule === "OFF") {
      return "Automatic pull disabled (Manual sync only)";
    }

    // Compute current day/hour explicitly in IST (UTC+05:30) so VPS (UTC) matches Local
    const istMs = Date.now() + 5.5 * 60 * 60 * 1000;
    const istNow = new Date(istMs);
    const day = istNow.getUTCDay();
    const hour = istNow.getUTCHours();

    if (config.autoPullSchedule === "DAILY") {
      return hour < 3 ? "Today at 03:00 AM IST (Daily)" : "Tomorrow at 03:00 AM IST (Daily)";
    }

    // TWICE_WEEKLY: Monday (1) and Thursday (4) at 03:00 AM IST
    if (day === 1 && hour < 3) return "Today (Monday) at 03:00 AM IST";
    if (day === 4 && hour < 3) return "Today (Thursday) at 03:00 AM IST";
    if (day < 1) return "Monday at 03:00 AM IST";
    if (day < 4) return "Thursday at 03:00 AM IST";
    return "Next Monday at 03:00 AM IST";
  }
}
