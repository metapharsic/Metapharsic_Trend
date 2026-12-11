import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError } from "@/lib/api-response";
import { AdminChemistMovementService } from "@/services/admin-chemist-movement.service";
import {
  buildAdminChemistMovementCsv,
  buildAdminChemistMovementHtml,
  buildAdminChemistMovementJsonMeta,
  buildAdminChemistMovementXlsx,
} from "@/lib/admin-chemist-movement-report";

export const dynamic = "force-dynamic";

/**
 * STRICTLY ADMIN-ONLY (`Role.ADMIN`) endpoint for tracking invoiced Chemist
 * leftover counts, item sell-through movement velocity, and reorder readiness.
 */
async function handler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const territoryId = searchParams.get("territoryId");
    const chemistId = searchParams.get("chemistId");
    const productId = searchParams.get("productId");
    const status = searchParams.get("status");
    const search = searchParams.get("search");
    const sortBy = searchParams.get("sortBy");
    const format = (searchParams.get("format") || "JSON").toUpperCase();

    const data = await AdminChemistMovementService.getMovementReport({
      territoryId,
      chemistId,
      productId,
      status,
      search,
      sortBy,
    });

    const generatedBy = `Administrator (${req.user.sub.slice(0, 8)})`;
    const filterParts: string[] = [];
    if (status && status !== "ALL") filterParts.push(`Status: ${status}`);
    if (territoryId) filterParts.push("Territory Filtered");
    if (chemistId) filterParts.push("Chemist Filtered");
    if (productId) filterParts.push("Medicine Filtered");
    if (search) filterParts.push(`Search: "${search}"`);
    const filterLabel =
      filterParts.length > 0 ? filterParts.join(" · ") : "All Invoiced Chemists & SKUs";
    const dateSlug = new Date().toISOString().slice(0, 10);

    if (format === "XLSX") {
      const buf = await buildAdminChemistMovementXlsx(
        data.overview,
        data.filteredItems,
        filterLabel,
        generatedBy
      );
      return new NextResponse(Buffer.from(buf), {
        status: 200,
        headers: {
          "Content-Type":
            "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="Admin_Chemist_Movement_${dateSlug}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "CSV") {
      const csv = buildAdminChemistMovementCsv(data.filteredItems, filterLabel, generatedBy);
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="Admin_Chemist_Movement_${dateSlug}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "HTML") {
      const html = buildAdminChemistMovementHtml(
        data.overview,
        data.filteredItems,
        filterLabel,
        generatedBy
      );
      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="Admin_Chemist_Movement_${dateSlug}.html"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "PRINT") {
      const html = buildAdminChemistMovementHtml(
        data.overview,
        data.filteredItems,
        filterLabel,
        generatedBy
      );
      return ok({ html, filterLabel });
    }

    const res = ok({
      ...data,
      _watermark: buildAdminChemistMovementJsonMeta(generatedBy),
    });
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err) {
    console.error("[GET /api/admin/chemist-movement]", err);
    return apiError(
      "INTERNAL_SERVER_ERROR",
      "Failed to compile chemist movement report",
      500
    );
  }
}

export const GET = withAuth(handler, [Role.ADMIN]);
