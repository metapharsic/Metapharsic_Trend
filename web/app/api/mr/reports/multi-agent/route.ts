import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { asmTeamIds } from "@/lib/team-scope";
import { ok, apiError, forbidden } from "@/lib/api-response";
import { multiAgentCouncil } from "@/lib/multi-agent-council";

const MANAGER_ROLES: Role[] = [Role.ADMIN, Role.MD, Role.NSM, Role.ZSM, Role.RM, Role.ASM];
const READ_ONLY_AUDIT_ROLES: Role[] = [Role.FINANCE, Role.HR, Role.MARKETING, Role.WAREHOUSE];

async function handler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const period = (searchParams.get("period") as any) || "all";
    const startDate = searchParams.get("startDate") || undefined;
    const endDate = searchParams.get("endDate") || undefined;

    const timeFilter = {
      period: period as "daily" | "weekly" | "monthly" | "custom" | "all",
      startDate,
      endDate,
    };

    const isManager =
      MANAGER_ROLES.includes(req.user.role as Role) ||
      READ_ONLY_AUDIT_ROLES.includes(req.user.role as Role);
    const teamAllowed = await asmTeamIds(req.user);

    if (employeeId) {
      if (!isManager && req.user.role === Role.MR) {
        const myReport = await multiAgentCouncil.generateMrReport(req.user.sub, timeFilter);
        if (!myReport || (myReport.mrId !== employeeId && myReport.userId !== employeeId)) {
          return forbidden("You can only view your own Multi-Agent Council report");
        }
        return ok(myReport);
      }
      const report = await multiAgentCouncil.generateMrReport(employeeId, timeFilter);
      if (!report) {
        return apiError("NOT_FOUND", "MR report could not be generated or MR not found", 404);
      }
      if (teamAllowed && !teamAllowed.includes(report.mrId)) {
        return forbidden("You can only view reports for your own team");
      }
      return ok(report);
    }

    if (req.user.role === Role.MR) {
      const report = await multiAgentCouncil.generateMrReport(req.user.sub, timeFilter);
      return ok({ reports: report ? [report] : [] });
    }

    const allReports = await multiAgentCouncil.generateAllMrReports(timeFilter, teamAllowed);
    return ok({
      totalMrs: allReports.length,
      timeFilter,
      environment: process.env.NODE_ENV === "production" || process.env.VPS_ENV ? "VPS_PRODUCTION" : "LOCAL",
      timestamp: new Date().toISOString(),
      reports: allReports,
    });
  } catch (err) {
    console.error("[GET /api/mr/reports/multi-agent]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to run Multi-Agent Council evaluation", 500);
  }
}

export const GET = withAuth(handler, [...MANAGER_ROLES, ...READ_ONLY_AUDIT_ROLES, Role.MR]);
