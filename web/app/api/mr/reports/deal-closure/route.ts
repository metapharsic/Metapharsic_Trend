import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { asmTeamIds } from "@/lib/team-scope";
import { ok, badRequest, apiError, forbidden } from "@/lib/api-response";
import { DealClosureAgentsService } from "@/services/deal-closure-agents.service";

const VALID_TARGETS = new Set(["DOCTOR", "CHEMIST", "HOSPITAL"]);

async function handler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const employeeId = searchParams.get("employeeId");
    const targetType = searchParams.get("targetType")?.toUpperCase() || undefined;
    const canCloseThisWeekOnly = searchParams.get("canCloseThisWeekOnly") === "true";
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const rawLimit = searchParams.get("limit");

    if (targetType && !VALID_TARGETS.has(targetType)) {
      return badRequest(`Invalid targetType: ${targetType}`);
    }

    let limit = 50;
    if (rawLimit !== null && rawLimit !== "") {
      const parsed = Number(rawLimit);
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 200) {
        return badRequest("limit must be a number between 1 and 200");
      }
      limit = Math.floor(parsed);
    }

    const startDate = startDateParam ? new Date(startDateParam) : undefined;
    const endDate = endDateParam ? new Date(endDateParam) : undefined;
    if ((startDate && Number.isNaN(startDate.getTime())) || (endDate && Number.isNaN(endDate.getTime()))) {
      return badRequest("Invalid startDate or endDate");
    }

    const isManager = ([
      Role.ADMIN,
      Role.MD,
      Role.NSM,
      Role.ZSM,
      Role.RM,
      Role.ASM,
    ] as Role[]).includes(req.user.role as Role);

    const teamAllowed = await asmTeamIds(req.user);
    let scopeEmployeeId: string | undefined;
    let scopeEmployeeIds: string[] | undefined;

    if (!isManager) {
      const emp = await db.employee.findUnique({
        where: { userId: req.user.sub },
        select: { id: true, userId: true },
      });
      if (!emp) return badRequest("Employee record not found for representative");
      if (employeeId && employeeId !== emp.id && employeeId !== emp.userId) {
        return forbidden("You may only view your own deal closure analysis");
      }
      scopeEmployeeId = emp.id;
    } else if (employeeId) {
      const employee = await db.employee.findFirst({
        where: { OR: [{ id: employeeId }, { userId: employeeId }] },
        select: { id: true },
      });
      if (!employee) return badRequest("Employee not found");
      if (teamAllowed && !teamAllowed.includes(employee.id)) {
        return forbidden("You may only view deal closures for your own team");
      }
      scopeEmployeeId = employee.id;
    } else if (teamAllowed) {
      scopeEmployeeIds = teamAllowed;
    }

    const summary = await DealClosureAgentsService.analyzeDealClosures({
      startDate,
      endDate,
      employeeId: scopeEmployeeId,
      employeeIds: scopeEmployeeIds,
      targetType,
      canCloseThisWeekOnly,
      limit,
    });

    return ok(summary);
  } catch (err) {
    console.error("[GET /api/mr/reports/deal-closure]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to analyze deal closures", 500);
  }
}

export const GET = withAuth(handler, [
  Role.MR,
  Role.ASM,
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
]);
