import { OrderStatus } from "@prisma/client";
import { db } from "@/lib/db";
import {
  buildAdminChemistMovementOverview,
  groupItemsIntoChemistSummaries,
  normalizeMovementSortKey,
  sortChemistMovementItems,
  type AdminChemistMovementOverview,
  type ChemistMovementSummaryRow,
  type MovementStatus,
  type RawMovementAudit,
  type RawMovementInvoiceLine,
} from "@/lib/admin-chemist-movement";

export interface AdminChemistMovementFilters {
  territoryId?: string | null;
  chemistId?: string | null;
  productId?: string | null;
  status?: string | null;
  search?: string | null;
  sortBy?: string | null;
}

export interface AdminChemistMovementResponse {
  overview: AdminChemistMovementOverview;
  filteredItems: AdminChemistMovementOverview["items"];
  filteredChemists?: ChemistMovementSummaryRow[];
  filterOptions: {
    territories: Array<{ id: string; name: string; region: string }>;
    chemists: Array<{ id: string; name: string; territoryName: string }>;
    products: Array<{ id: string; name: string; sku: string }>;
  };
}

export class AdminChemistMovementService {
  /**
   * Strictly READ-ONLY loader compiling invoiced supplies and MR leftover stock audits
   * exclusively for the System Administrator (`Role.ADMIN`).
   */
  static async getMovementReport(
    filters: AdminChemistMovementFilters = {}
  ): Promise<AdminChemistMovementResponse> {
    const [invoicesRaw, auditsRaw, territories] = await Promise.all([
      db.invoice.findMany({
        where: {
          order: {
            chemistId: { not: null },
            status: { not: OrderStatus.CANCELLED },
          },
        },
        select: {
          id: true,
          invoiceNo: true,
          createdAt: true,
          order: {
            select: {
              status: true,
              chemist: {
                select: {
                  id: true,
                  name: true,
                  mobile: true,
                  subArea: true,
                  territoryId: true,
                  territory: { select: { name: true, region: true } },
                },
              },
              items: {
                select: {
                  productId: true,
                  quantity: true,
                  freeQty: true,
                  price: true,
                  discountPct: true,
                  gstPct: true,
                  batchNo: true,
                  product: {
                    select: { id: true, name: true, sku: true, packSize: true },
                  },
                },
              },
            },
          },
        },
        orderBy: { createdAt: "asc" },
      }),
      db.chemistStockAudit.findMany({
        select: {
          id: true,
          visitId: true,
          chemistId: true,
          productId: true,
          leftoverQty: true,
          invoicedQtyToDate: true,
          previousLeftoverQty: true,
          notes: true,
          recordedAt: true,
          employee: { select: { firstName: true, lastName: true } },
        },
        orderBy: { recordedAt: "asc" },
      }),
      db.territory.findMany({
        select: { id: true, name: true, region: true },
        orderBy: { name: "asc" },
      }),
    ]);

    const lines: RawMovementInvoiceLine[] = [];
    for (const inv of invoicesRaw) {
      const chem = inv.order.chemist;
      if (!chem) continue;
      for (const item of inv.order.items) {
        lines.push({
          invoiceId: inv.id,
          invoiceNo: inv.invoiceNo,
          invoiceCreatedAt: inv.createdAt,
          orderStatus: inv.order.status,
          chemistId: chem.id,
          chemistName: chem.name,
          chemistPhone: chem.mobile ?? null,
          chemistArea: chem.subArea,
          territoryId: chem.territoryId,
          territoryName: chem.territory?.name ?? "Unassigned",
          region: chem.territory?.region ?? "—",
          productId: item.productId,
          productName: item.product.name,
          sku: item.product.sku,
          packSize: item.product.packSize,
          quantity: item.quantity,
          freeQty: item.freeQty,
          price: Number(item.price),
          discountPct: Number(item.discountPct ?? 0),
          gstPct: Number(item.gstPct ?? 0),
          batchNo: item.batchNo,
        });
      }
    }

    const audits: RawMovementAudit[] = auditsRaw.map((a) => ({
      auditId: a.id,
      visitId: a.visitId,
      chemistId: a.chemistId,
      productId: a.productId,
      leftoverQty: a.leftoverQty,
      invoicedQtyToDate: a.invoicedQtyToDate,
      previousLeftoverQty: a.previousLeftoverQty,
      notes: a.notes,
      recordedAt: a.recordedAt,
      mrName: `${a.employee.firstName} ${a.employee.lastName}`.trim(),
    }));

    const normalizedSort = normalizeMovementSortKey(filters.sortBy);
    const overview = buildAdminChemistMovementOverview({
      lines,
      audits,
      sortBy: normalizedSort,
    });

    const q = (filters.search || "").trim().toLowerCase();
    const statusFilter = (filters.status || "").trim().toUpperCase();

    const filteredItems = sortChemistMovementItems(
      overview.items.filter((row) => {
        if (filters.territoryId && row.territoryId !== filters.territoryId) return false;
        if (filters.chemistId && row.chemistId !== filters.chemistId) return false;
        if (filters.productId && row.productId !== filters.productId) return false;
        if (statusFilter && statusFilter !== "ALL") {
          if (row.movementStatus !== (statusFilter as MovementStatus)) return false;
        }
        if (q) {
          return (
            row.chemistName.toLowerCase().includes(q) ||
            (row.chemistPhone || "").toLowerCase().includes(q) ||
            row.productName.toLowerCase().includes(q) ||
            row.sku.toLowerCase().includes(q) ||
            row.territoryName.toLowerCase().includes(q) ||
            (row.latestAuditedByMr || "").toLowerCase().includes(q)
          );
        }
        return true;
      }),
      normalizedSort
    );

    const chemistOptsMap = new Map<string, { id: string; name: string; territoryName: string }>();
    const productOptsMap = new Map<string, { id: string; name: string; sku: string }>();
    for (const r of overview.items) {
      if (!chemistOptsMap.has(r.chemistId)) {
        chemistOptsMap.set(r.chemistId, {
          id: r.chemistId,
          name: r.chemistName,
          territoryName: r.territoryName,
        });
      }
      if (!productOptsMap.has(r.productId)) {
        productOptsMap.set(r.productId, {
          id: r.productId,
          name: r.productName,
          sku: r.sku,
        });
      }
    }

    const filteredChemists = groupItemsIntoChemistSummaries(
      filteredItems,
      normalizedSort
    );

    return {
      overview,
      filteredItems,
      filteredChemists,
      filterOptions: {
        territories,
        chemists: [...chemistOptsMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
        products: [...productOptsMap.values()].sort((a, b) => a.name.localeCompare(b.name)),
      },
    };
  }
}
