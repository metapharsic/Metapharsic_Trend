import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, notFound, apiError } from "@/lib/api-response";
import {
  ChemistStockNotFoundError,
  ChemistStockService,
} from "@/services/chemist-stock.service";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getInvoicedMedicines(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const chemistId = searchParams.get("chemistId")?.trim();

    if (!chemistId) {
      return badRequest("Missing chemistId query parameter");
    }
    if (!UUID_RE.test(chemistId)) {
      return badRequest("Invalid chemistId format");
    }

    const context = await ChemistStockService.getInvoicedMedicinesForChemist(chemistId);
    return ok(context);
  } catch (err: unknown) {
    if (err instanceof ChemistStockNotFoundError) {
      return notFound(err.message);
    }
    console.error("[GET /api/chemists/invoiced-medicines]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to load invoiced medicines for chemist", 500);
  }
}

export const GET = withAuth(getInvoicedMedicines, [
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.FINANCE,
  Role.WAREHOUSE,
]);
