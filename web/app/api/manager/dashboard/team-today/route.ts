import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError } from "@/lib/api-response";
import {
  COMMAND_ALLOWED_ROLES,
  getTeamCommandSnapshot,
  TeamCommandAccessError,
} from "@/services/team-command.service";

/**
 * Hierarchy-scoped Team Field Command snapshot.
 * Strictly READ-ONLY: supports ADMIN/MD (global) and NSM/ZSM/RM/ASM (org subtree),
 * flexible date periods, and optional rep drill-down call logs.
 */
async function handler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const preset = searchParams.get("preset");
    const startDate = searchParams.get("startDate");
    const endDate = searchParams.get("endDate");
    const managerId = searchParams.get("managerId");
    const territoryId = searchParams.get("territoryId");
    const employeeId = searchParams.get("employeeId");
    const includeCallLogs =
      searchParams.get("includeCallLogs") === "1" ||
      searchParams.get("includeCallLogs") === "true";

    const result = await getTeamCommandSnapshot(db, req.user, {
      preset,
      startDate,
      endDate,
      managerId,
      territoryId,
      employeeIds: employeeId ? [employeeId] : undefined,
      includeCallLogs,
    });

    return ok({
      team: result.payload.team,
      date: result.payload.date,
      period: result.payload.period,
      summary: result.payload.summary,
      territoryRollup: result.payload.territoryRollup,
      ...(includeCallLogs
        ? {
            callLogs: result.payload.callLogs,
            callLogsTotalCount: result.payload.callLogsTotalCount,
            callLogsTruncated: result.payload.callLogsTruncated,
          }
        : {}),
      filterOptions: result.filterOptions,
      caller: result.caller,
    });
  } catch (err) {
    if (err instanceof TeamCommandAccessError) {
      return apiError(err.code, err.message, err.status);
    }
    console.error("[GET /api/manager/dashboard/team-today]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch team activity", 500);
  }
}

export const GET = withAuth(handler, [...COMMAND_ALLOWED_ROLES]);
