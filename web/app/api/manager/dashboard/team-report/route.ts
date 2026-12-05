import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { z } from "zod";
import {
  COMMAND_ALLOWED_ROLES,
  getTeamCommandSnapshot,
  TeamCommandAccessError,
} from "@/services/team-command.service";
import {
  computeSummaryFromRows,
  type TeamCommandRow,
  type TeamCommandSectionId,
} from "@/lib/team-command-logic";
import {
  buildTeamCommandCsv,
  buildTeamCommandHtml,
  buildTeamCommandJson,
  buildTeamCommandWorkbookBuffer,
  normalizeSelectedSections,
} from "@/lib/team-command-report";

const SectionEnum = z.enum([
  "EXEC_SUMMARY",
  "ATTENDANCE",
  "GPS_TELEMETRY",
  "CALLS_COVERAGE",
  "SALES_TARGETS",
  "COLLECTIONS_EXPENSES",
  "TOUR_ANOMALIES",
  "TERRITORY_ROLLUP",
  "CALL_LOGS",
]);

const ReportBodySchema = z.object({
  preset: z.enum(["TODAY", "YESTERDAY", "7D", "MTD", "CUSTOM"]).optional().default("TODAY"),
  startDate: z.string().optional().nullable(),
  endDate: z.string().optional().nullable(),
  managerId: z.string().optional().nullable(),
  territoryIds: z.array(z.string()).optional(),
  employeeIds: z.array(z.string()).optional(),
  statusFilter: z
    .enum(["ALL", "ACTIVE", "OUT", "NOT_IN", "GPS_ALERT"])
    .optional()
    .default("ALL"),
  search: z.string().optional().default(""),
  sections: z.array(SectionEnum).min(1, "Select at least one report section"),
  format: z.enum(["XLSX", "CSV", "HTML", "PRINT", "JSON"]).optional().default("XLSX"),
  sortBy: z
    .enum(["NAME", "SALES", "CALLS", "COLLECTION", "TARGET_PCT", "DISTANCE", "GPS"])
    .optional()
    .default("SALES"),
  sortDir: z.enum(["asc", "desc"]).optional().default("desc"),
});

function matchesStatus(
  row: TeamCommandRow,
  status: "ALL" | "ACTIVE" | "OUT" | "NOT_IN" | "GPS_ALERT"
): boolean {
  if (status === "ACTIVE") return row.checkedIn;
  if (status === "OUT") return row.checkedOut || row.attendanceStatus === "CHECKED_OUT";
  if (status === "NOT_IN") return row.attendanceStatus === "NOT_IN" || row.attendanceStatus === "ABSENT";
  if (status === "GPS_ALERT") return row.gpsStatus !== "ACTIVE";
  return true;
}

function sortRows(
  rows: TeamCommandRow[],
  sortBy: z.infer<typeof ReportBodySchema>["sortBy"],
  sortDir: "asc" | "desc"
): TeamCommandRow[] {
  const dir = sortDir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    switch (sortBy) {
      case "NAME":
        return a.name.localeCompare(b.name) * dir;
      case "CALLS":
        return (a.callsToday - b.callsToday) * dir || a.name.localeCompare(b.name);
      case "COLLECTION":
        return (a.collectionToday - b.collectionToday) * dir || a.name.localeCompare(b.name);
      case "TARGET_PCT":
        return (a.targetAchievementPct - b.targetAchievementPct) * dir || a.name.localeCompare(b.name);
      case "DISTANCE":
        return (a.distanceKm - b.distanceKm) * dir || a.name.localeCompare(b.name);
      case "GPS":
        return a.gpsStatus.localeCompare(b.gpsStatus) * dir || a.name.localeCompare(b.name);
      case "SALES":
      default:
        return (a.netSales - b.netSales) * dir || a.name.localeCompare(b.name);
    }
  });
}

/**
 * Generates watermarked selective-parts Team Field Command reports
 * in XLSX, CSV, HTML, PRINT, or JSON — strictly READ-ONLY.
 */
async function handler(req: AuthedRequest) {
  try {
    const rawBody = await req.json();
    const parsed = ReportBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return badRequest("Invalid report parameters", parsed.error.flatten());
    }

    const body = parsed.data;
    const sections = normalizeSelectedSections(body.sections as TeamCommandSectionId[]);
    const needsCallLogs = sections.includes("CALL_LOGS");

    const baseResult = await getTeamCommandSnapshot(db, req.user, {
      preset: body.preset,
      startDate: body.startDate,
      endDate: body.endDate,
      managerId: body.managerId,
      territoryIds: body.territoryIds,
      employeeIds: body.employeeIds,
      includeCallLogs: needsCallLogs,
    });

    const q = body.search.trim().toLowerCase();
    const hasClientFilters = body.statusFilter !== "ALL" || q.length > 0;

    let finalPayload = baseResult.payload;
    if (hasClientFilters) {
      const matchedIds = baseResult.payload.team
        .filter((r) => {
          if (!matchesStatus(r, body.statusFilter)) return false;
          if (!q) return true;
          return (
            r.name.toLowerCase().includes(q) ||
            r.territory.toLowerCase().includes(q) ||
            r.managerName.toLowerCase().includes(q)
          );
        })
        .map((r) => r.employeeId);

      if (matchedIds.length === 0) {
        finalPayload = {
          ...baseResult.payload,
          team: [],
          summary: computeSummaryFromRows([], 0, 0),
          territoryRollup: [],
          callLogs: [],
          callLogsTotalCount: 0,
          callLogsTruncated: false,
        };
      } else if (sections.includes("TERRITORY_ROLLUP") || sections.includes("EXEC_SUMMARY")) {
        const refined = await getTeamCommandSnapshot(db, req.user, {
          preset: body.preset,
          startDate: body.startDate,
          endDate: body.endDate,
          managerId: body.managerId,
          territoryIds: body.territoryIds,
          employeeIds: matchedIds,
          includeCallLogs: needsCallLogs,
        });
        finalPayload = refined.payload;
      } else {
        const matchedSet = new Set(matchedIds);
        const filteredRows = baseResult.payload.team.filter((r) => matchedSet.has(r.employeeId));
        finalPayload = {
          ...baseResult.payload,
          team: filteredRows,
          summary: computeSummaryFromRows(filteredRows),
          callLogs: baseResult.payload.callLogs.filter((c) => matchedSet.has(c.employeeId)),
        };
      }
    }

    finalPayload = {
      ...finalPayload,
      team: sortRows(finalPayload.team, body.sortBy, body.sortDir),
    };

    const scopeParts: string[] = [];
    if (body.employeeIds && body.employeeIds.length > 0) {
      scopeParts.push(`${finalPayload.team.length} Selected MRs`);
    } else if (hasClientFilters) {
      scopeParts.push(`Filtered (${finalPayload.team.length} MRs)`);
    } else {
      scopeParts.push(`All In-Scope (${finalPayload.team.length} MRs)`);
    }
    if (body.territoryIds && body.territoryIds.length > 0) {
      scopeParts.push(`${body.territoryIds.length} Territories`);
    }
    const scopeLabel = scopeParts.join(" · ");
    const dateStamp = `${finalPayload.period.startYmd}${
      finalPayload.period.endYmd !== finalPayload.period.startYmd
        ? `_to_${finalPayload.period.endYmd}`
        : ""
    }`;
    const baseFilename = `Team_Field_Command_${dateStamp}`;
    const reportOpts = {
      payload: finalPayload,
      sections,
      scopeLabel,
      generatedBy: baseResult.caller.name,
    };

    if (body.format === "PRINT") {
      const html = buildTeamCommandHtml(reportOpts);
      return ok({
        html,
        filename: `${baseFilename}.html`,
        sections,
        scopeLabel,
        rowCount: finalPayload.team.length,
      });
    }

    if (body.format === "HTML") {
      const html = buildTeamCommandHtml(reportOpts);
      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFilename}.html"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (body.format === "CSV") {
      const csv = buildTeamCommandCsv(reportOpts);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFilename}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (body.format === "JSON") {
      const jsonDoc = buildTeamCommandJson(reportOpts);
      return new NextResponse(JSON.stringify(jsonDoc, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${baseFilename}.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    // Default: XLSX workbook
    const buffer = await buildTeamCommandWorkbookBuffer(reportOpts);
    return new NextResponse(Buffer.from(buffer), {
      status: 200,
      headers: {
        "Content-Type":
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${baseFilename}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    if (err instanceof TeamCommandAccessError) {
      return apiError(err.code, err.message, err.status);
    }
    console.error("[POST /api/manager/dashboard/team-report]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to generate selective team report", 500);
  }
}

export const POST = withAuth(handler, [...COMMAND_ALLOWED_ROLES]);
