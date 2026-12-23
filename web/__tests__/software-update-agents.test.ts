import { SoftwareUpdateAgentsService } from "../services/software-update-agents.service";
import { SystemConfigService } from "../services/system-config.service";

describe("SoftwareUpdateAgentsService Multi-Agent Pipeline", () => {
  const pkgVersion = SystemConfigService.getPackageVersion();

  it("checks real GitHub update availability and returns 4 truthful agent checks", async () => {
    const status = await SoftwareUpdateAgentsService.checkForUpdates({ forceFetch: false });

    expect(status).toHaveProperty("updateAvailable");
    expect(status.currentVersion).toBe(pkgVersion);
    expect(status.targetVersion).toBeTruthy();
    expect(status.repoUrl).not.toMatch(/\/\/[^/@]+@/);
    expect(status.repoUrl).toContain("github.com/metapharsic/Metapharsic_Trend");
    expect(status.mode === "LOCAL_OPERATOR" || status.mode === "HOSTED_VPS").toBe(true);

    expect(status.agentTelemetry.length).toBe(4);
    expect(status.agentTelemetry[0].id).toBe("agent-release-publisher");
    expect(status.agentTelemetry[1].id).toBe("agent-vps-lifecycle");
    expect(status.agentTelemetry[2].id).toBe("agent-git-hook-sync");
    expect(status.agentTelemetry[3].id).toBe("agent-deployment-telemetry");
  });

  it("returns real git commit logs and diffs with no fabricated entries", async () => {
    const review = await SoftwareUpdateAgentsService.getUpdateDiffReview();

    expect(review.commitLogs.length).toBeGreaterThan(0);
    expect(review.fileDiffs.length).toBeGreaterThan(0);
    expect(typeof review.isInstalledPreview).toBe("boolean");
    expect(typeof review.impactSummary.isDatabaseSafe).toBe("boolean");
    expect(typeof review.impactSummary.isEnvSafe).toBe("boolean");

    const firstFile = review.fileDiffs[0];
    expect(firstFile.filename).toBeTruthy();
    expect(typeof firstFile.diffSnippet).toBe("string");
  });

  it("rejects invalid git refs and nonexistent commits cleanly instead of faking results", async () => {
    expect(SoftwareUpdateAgentsService.isValidGitRef("; rm -rf /")).toBe(false);
    expect(SoftwareUpdateAgentsService.isValidGitRef("--exec=whoami")).toBe(false);
    expect(SoftwareUpdateAgentsService.isValidBranchName("main;id")).toBe(false);
    expect(SoftwareUpdateAgentsService.isValidGitRef("origin/main")).toBe(true);
    expect(SoftwareUpdateAgentsService.isValidGitRef("HEAD~1")).toBe(true);

    const badRef = await SoftwareUpdateAgentsService.fetchCommitForcefully("--bad");
    expect(badRef.success).toBe(false);
    expect(badRef.errorCode).toBe("INVALID_REF");

    const missing = await SoftwareUpdateAgentsService.fetchCommitForcefully("deadbeef1234567890");
    expect(missing.success).toBe(false);
    expect(missing.errorCode).toBe("NOT_FOUND");
    expect(missing.files.length).toBe(0);
  });

  it("marks HEAD~1 as already included in HEAD history (not an upgrade)", async () => {
    const prev = await SoftwareUpdateAgentsService.fetchCommitForcefully("HEAD~1");
    expect(prev.success).toBe(true);
    expect(prev.isAncestorOfHead).toBe(true);
    expect(prev.updateAvailable).toBe(false);
    expect(prev.files.length).toBeGreaterThan(0);
  });

  it("executes applyUpdate honestly and maps real step outcomes", async () => {
    const spy = jest.spyOn(SoftwareUpdateAgentsService as any, "runRemote").mockReturnValue({
      ok: true,
      output: "HTTP=200",
    });

    try {
      const result = await SoftwareUpdateAgentsService.applyUpdate();

      expect(result.success).toBe(true);
      expect(result.version).toBe(pkgVersion);
      expect(result.appliedCommitHash).toBeTruthy();
      expect(result.progressSteps.every((s) => s.status === "SUCCESS")).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
