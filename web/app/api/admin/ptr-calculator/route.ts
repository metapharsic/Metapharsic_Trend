import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError } from "@/lib/api-response";
import {
  CommercialAgentsService,
  ScopeFilter,
  TimeframeFilter,
} from "@/services/commercial-agents.service";

function parseTimeframe(val?: string | null): TimeframeFilter {
  const v = String(val || "").toLowerCase();
  if (v === "weekly" || v === "monthly" || v === "total") return v;
  return "total";
}

function parseScope(val?: string | null): ScopeFilter {
  const v = String(val || "").toUpperCase();
  if (v === "COMPANY" || v === "PCD" || v === "ALL") return v;
  return "ALL";
}

/**
 * GET /api/admin/ptr-calculator
 * Fetches 100% live database invoices, inventory, doctors, chemists, and MRs.
 * Supports optional timeframe=total|monthly|weekly, periodKey=YYYY-MM|YYYY-Www, scope=ALL|COMPANY|PCD.
 */
async function getCalculator(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const timeframe = parseTimeframe(searchParams.get("timeframe"));
    const periodKey = searchParams.get("periodKey")?.trim() || null;
    const scope = parseScope(searchParams.get("scope"));

    const result = await CommercialAgentsService.executePipeline({}, { timeframe, periodKey, scope });
    return ok(result);
  } catch (err: any) {
    console.error("[GET /api/admin/ptr-calculator]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to execute commercial calculator", 500);
  }
}

/**
 * POST /api/admin/ptr-calculator
 * Accepts dynamic simulation inputs + timeframe/periodKey/scope filters.
 */
async function runSimulation(req: AuthedRequest) {
  try {
    const body = await req.json().catch(() => ({}));
    const { timeframe, periodKey, scope, ...simInputs } = body || {};
    const result = await CommercialAgentsService.executePipeline(simInputs, {
      timeframe: parseTimeframe(timeframe),
      periodKey: typeof periodKey === "string" && periodKey.trim() ? periodKey.trim() : null,
      scope: parseScope(scope),
    });
    return ok(result);
  } catch (err: any) {
    console.error("[POST /api/admin/ptr-calculator]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to process commercial data", 500);
  }
}

const ALLOWED_ROLES = [Role.ADMIN, Role.MD, Role.FINANCE];
export const GET = withAuth(getCalculator, ALLOWED_ROLES);
export const POST = withAuth(runSimulation, ALLOWED_ROLES);
