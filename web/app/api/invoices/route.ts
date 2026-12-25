import { db } from "@/lib/db";
import { Prisma, Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError, unauthorized, forbidden } from "@/lib/api-response";
import { PaginationSchema } from "@/lib/validators";
import { CacheService } from "@/services/cache.service";
import {
  COST_BASIS_SELECT,
  costBasis,
  profitFor,
  purchaseProfitFor,
  round2,
  type CostBasisSource,
} from "@/lib/pricing";

// Shape of the item data the profit math needs — kept identical between the
// paged query and the totals query so both compute profit the same way.
// The product fields come from COST_BASIS_SELECT so the cost basis here is the
// same one every other module uses.
const PROFIT_ITEM_SELECT = {
  id: true,
  price: true,
  quantity: true,
  freeQty: true,
  discountPct: true,
  gstPct: true,
  product: { select: { ...COST_BASIS_SELECT, name: true, sku: true, inventoryScope: true } },
} as const;

type ProfitItem = {
  id?: string;
  price: Prisma.Decimal;
  quantity: number;
  freeQty: number;
  discountPct?: Prisma.Decimal | null;
  gstPct?: Prisma.Decimal | null;
  product: {
    id: string;
    name?: string;
    sku?: string;
    inventoryScope?: "COMPANY" | "PCD";
    purchaseRate: Prisma.Decimal | null;
    pts: Prisma.Decimal | null;
    ptr: Prisma.Decimal | null;
    price: Prisma.Decimal;
  };
};

export interface LineItemProfitBreakdown {
  id?: string;
  productId: string;
  productName: string;
  sku?: string;
  inventoryScope: "COMPANY" | "PCD";
  quantity: number;
  freeQty: number;
  billedPrice: number;
  costBasis: number;
  costBasisSource: CostBasisSource;
  lineRevenue: number;
  lineCost: number;
  lineProfit: number;
  lineProfitPct: number | null;
}

/**
 * Per-invoice and line-item margin, computed at read time (nothing is persisted).
 *
 * All cost/profit derivation is delegated to lib/pricing — this route does not
 * own a cost basis and must never invent one.
 */
function computeProfit(items: ProfitItem[]) {
  const totals = profitFor(items);
  const purchaseTotals = purchaseProfitFor(items);

  const companyItems = items.filter((it) => it.product.inventoryScope !== "PCD");
  const pcdItems = items.filter((it) => it.product.inventoryScope === "PCD");
  const companyTotals = profitFor(companyItems);
  const pcdTotals = profitFor(pcdItems);
  const companyPurchase = purchaseProfitFor(companyItems);
  const pcdPurchase = purchaseProfitFor(pcdItems);

  const lineItems: LineItemProfitBreakdown[] = items.map((item) => {
    const line = profitFor([item]);
    const basis = costBasis(item.product);
    return {
      id: item.id,
      productId: item.product.id,
      productName: item.product.name ?? "Pharmaceutical Product",
      sku: item.product.sku,
      inventoryScope: item.product.inventoryScope === "PCD" ? "PCD" : "COMPANY",
      quantity: item.quantity,
      freeQty: item.freeQty ?? 0,
      billedPrice: Number(item.price),
      costBasis: basis.value,
      costBasisSource: basis.source,
      lineRevenue: line.revenue,
      lineCost: line.cost,
      lineProfit: line.profitAmount,
      lineProfitPct: line.profitPct,
    };
  });

  return {
    revenue: totals.revenue,
    cost: totals.cost,
    profitAmount: totals.profitAmount,
    profitPct: totals.profitPct,
    costBasisExact: totals.exact,
    costBasisSources: totals.sources,
    lineItems,
    purchaseCost: purchaseTotals.purchaseCost,
    purchaseProfitAmount: purchaseTotals.profitAmount,
    purchaseProfitPct: purchaseTotals.profitPct,
    purchaseCostComplete: purchaseTotals.complete,
    purchaseUnpricedUnits: purchaseTotals.unpricedUnits,
    companyRevenue: companyTotals.revenue,
    companyCost: companyTotals.cost,
    companyProfitAmount: companyTotals.profitAmount,
    companyProfitPct: companyTotals.profitPct,
    companyPurchaseCost: companyPurchase.purchaseCost,
    companyPurchaseProfitAmount: companyPurchase.profitAmount,
    companyItemsCount: companyItems.length,
    pcdRevenue: pcdTotals.revenue,
    pcdCost: pcdTotals.cost,
    pcdProfitAmount: pcdTotals.profitAmount,
    pcdProfitPct: pcdTotals.profitPct,
    pcdPurchaseCost: pcdPurchase.purchaseCost,
    pcdPurchaseProfitAmount: pcdPurchase.profitAmount,
    pcdItemsCount: pcdItems.length,
  };
}

async function getInvoices(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const { page, limit } = PaginationSchema.parse({
      page: searchParams.get("page") ?? 1,
      limit: searchParams.get("limit") ?? 20,
    });

    const q = searchParams.get("q")?.trim() || undefined;
    const customer = searchParams.get("customer")?.trim() || undefined;
    const paidParam = searchParams.get("paid");
    const overdueOnly = searchParams.get("overdueOnly") === "true";
    const from = searchParams.get("from") || undefined;
    const to = searchParams.get("to") || undefined;
    const territoryId = searchParams.get("territoryId") || undefined;
    const subArea = searchParams.get("subArea") || undefined;
    const employeeId = searchParams.get("employeeId") || undefined;
    const cadence = searchParams.get("cadence")?.toLowerCase() || undefined; // "daily" | "monthly" | "quarterly"
    const dateParam = searchParams.get("date") || undefined;
    const monthParam = searchParams.get("month") || undefined;
    const quarterParam = searchParams.get("quarter") || undefined;
    const rawScope = searchParams.get("scope")?.toUpperCase();
    const canViewOwnPcd = req.user.role === Role.ADMIN || req.user.role === Role.MR;
    if (rawScope === "PCD" && !canViewOwnPcd) {
      return forbidden("Only Admin and booking MR can access exclusive PCD invoices");
    }
    const scopeFilter: "COMPANY" | "PCD" | "ALL" = !canViewOwnPcd
      ? "COMPANY"
      : rawScope === "PCD"
      ? "PCD"
      : rawScope === "COMPANY"
      ? "COMPANY"
      : "ALL";

    const isManager =
      req.user.role === Role.ASM ||
      req.user.role === Role.ADMIN ||
      req.user.role === Role.MD ||
      req.user.role === Role.NSM ||
      req.user.role === Role.ZSM ||
      req.user.role === Role.RM ||
      req.user.role === Role.FINANCE ||
      req.user.role === Role.WAREHOUSE ||
      req.user.role === Role.MARKETING ||
      req.user.role === Role.HR;

    const filters: Prisma.InvoiceWhereInput[] = [];

    if (!isManager) {
      if (req.user.role === Role.DISTRIBUTOR) {
        const distributor = await db.distributor.findFirst({
          where: { OR: [{ id: req.user.sub }, { userId: req.user.sub }] },
        });
        if (distributor) {
          filters.push({ order: { distributorId: distributor.id } });
        } else {
          return unauthorized("Distributor record not found");
        }
      } else {
        // Find MR employee record — an MR only ever sees invoices for orders
        // they booked themselves (same scope as /api/orders/secondary).
        const employee = await db.employee.findUnique({
          where: { userId: req.user.sub },
        });
        if (!employee) return unauthorized("Employee record not found");
        filters.push({ order: { employeeId: employee.id } });
      }
    }

    const like = (value: string) => ({ contains: value, mode: "insensitive" as const });

    if (q) {
      filters.push({
        OR: [
          { invoiceNo: like(q) },
          { partyName: like(q) },
          { order: { chemist: { name: like(q) } } },
          { order: { distributor: { name: like(q) } } },
        ],
      });
    }

    if (customer) {
      filters.push({
        OR: [
          { partyName: like(customer) },
          { order: { chemist: { name: like(customer) } } },
          { order: { distributor: { name: like(customer) } } },
        ],
      });
    }

    if (paidParam === "true" || paidParam === "false") {
      filters.push({ paid: paidParam === "true" });
    }
    if (overdueOnly) {
      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      filters.push({ paid: false, createdAt: { lt: thirtyDaysAgo } });
    }

    const createdAt: Prisma.DateTimeFilter = {};
    if (from) {
      const d = new Date(from);
      if (!Number.isNaN(d.getTime())) createdAt.gte = d;
    }
    if (to) {
      const d = new Date(to);
      if (!Number.isNaN(d.getTime())) createdAt.lte = d;
    }
    if (createdAt.gte || createdAt.lte) filters.push({ createdAt });

    if (territoryId) {
      filters.push({ order: { chemist: { territoryId } } });
    }
    if (subArea) {
      filters.push({ order: { chemist: { subArea: { equals: subArea, mode: "insensitive" } } } });
    }
    if (employeeId && isManager) {
      filters.push({ order: { employeeId } });
    }
    if (scopeFilter === "PCD") {
      filters.push({ order: { items: { some: { product: { inventoryScope: "PCD" } } } } });
    } else if (scopeFilter === "COMPANY") {
      filters.push({ order: { items: { none: { product: { inventoryScope: "PCD" } } } } });
    }

    if (!from && !to && cadence) {
      if (cadence === "daily" && dateParam) {
        filters.push({
          createdAt: {
            gte: new Date(`${dateParam}T00:00:00.000Z`),
            lte: new Date(`${dateParam}T23:59:59.999Z`),
          },
        });
      } else if (cadence === "monthly" && monthParam) {
        const [yStr, mStr] = monthParam.split("-");
        const y = parseInt(yStr, 10);
        const m = parseInt(mStr, 10) - 1;
        filters.push({
          createdAt: {
            gte: new Date(Date.UTC(y, m, 1, 0, 0, 0)),
            lte: new Date(Date.UTC(y, m + 1, 0, 23, 59, 59, 999)),
          },
        });
      } else if (cadence === "quarterly" && quarterParam) {
        let qStr = quarterParam;
        let y = new Date().getFullYear();
        if (qStr.includes("-")) {
          const parts = qStr.split("-");
          y = parseInt(parts[0], 10) || y;
          qStr = parts[1];
        }
        const qNum = parseInt(qStr.replace(/\D/g, ""), 10) || 1;
        const startMonth = (qNum - 1) * 3;
        filters.push({
          createdAt: {
            gte: new Date(Date.UTC(y, startMonth, 1, 0, 0, 0)),
            lte: new Date(Date.UTC(y, startMonth + 3, 0, 23, 59, 59, 999)),
          },
        });
      }
    }

    const where: Prisma.InvoiceWhereInput = filters.length ? { AND: filters } : {};

    // Run paged query and count concurrently
    const [rows, total] = await Promise.all([
      db.invoice.findMany({
        where,
        include: {
          order: {
            select: {
              id: true,
              status: true,
              employeeId: true,
              employee: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                  user: {
                    select: {
                      role: true,
                    },
                  },
                },
              },
              doctorId: true,
              doctor: {
                select: {
                  id: true,
                  fullName: true,
                  primarySpecialty: true,
                  clinicAddress: true,
                  registrationNo: true,
                },
              },
              chemist: {
                select: {
                  id: true,
                  name: true,
                  address: true,
                  subArea: true,
                  beatName: true,
                  territoryId: true,
                  territory: { select: { id: true, name: true } },
                },
              },
              distributor: { select: { id: true, name: true } },
              items: { select: PROFIT_ITEM_SELECT },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
      }),
      db.invoice.count({ where }),
    ]);

    const invoices = rows.map((inv) => {
      const profit = computeProfit(inv.order?.items ?? []);
      const hasPcd = (inv.order?.items ?? []).some((it: any) => it.product?.inventoryScope === "PCD");
      const hasCompany = (inv.order?.items ?? []).some((it: any) => it.product?.inventoryScope !== "PCD");
      const billingScope = hasPcd && hasCompany ? "MIXED" : hasPcd ? "PCD" : "COMPANY";
      return {
        ...inv,
        billingScope,
        revenue: profit.revenue,
        cost: profit.cost,
        profitAmount: profit.profitAmount,
        profitPct: profit.profitPct,
        costBasisExact: profit.costBasisExact,
        costBasisSources: profit.costBasisSources,
        profitItems: profit.lineItems,
        purchaseCost: profit.purchaseCost,
        purchaseProfitAmount: profit.purchaseProfitAmount,
        purchaseProfitPct: profit.purchaseProfitPct,
        purchaseCostComplete: profit.purchaseCostComplete,
        purchaseUnpricedUnits: profit.purchaseUnpricedUnits,
        companyRevenue: profit.companyRevenue,
        companyCost: profit.companyCost,
        companyProfitAmount: profit.companyProfitAmount,
        companyProfitPct: profit.companyProfitPct,
        companyItemsCount: profit.companyItemsCount,
        pcdRevenue: profit.pcdRevenue,
        pcdCost: profit.pcdCost,
        pcdProfitAmount: profit.pcdProfitAmount,
        pcdProfitPct: profit.pcdProfitPct,
        pcdItemsCount: profit.pcdItemsCount,
      };
    });

    // High-performance caching for totals across all matching invoices
    const cacheKey = `invoices_totals_${req.user.role}_${req.user.sub}_${scopeFilter}_${q || ""}_${customer || ""}_${paidParam || ""}_${overdueOnly ? "1" : "0"}_${from || ""}_${to || ""}_${cadence || ""}_${dateParam || ""}_${monthParam || ""}_${quarterParam || ""}_${territoryId || ""}_${subArea || ""}_${employeeId || ""}`;
    const totals = await CacheService.getOrCompute(
      cacheKey,
      async () => {
        const allForTotals = await db.invoice.findMany({
          where,
          select: { order: { select: { items: { select: PROFIT_ITEM_SELECT } } } },
        });

        let totalProfitAmount = 0;
        let totalRevenue = 0;
        let totalCost = 0;
        let totalPurchaseCost = 0;
        let totalPurchaseProfitAmount = 0;
        let purchaseCostComplete = true;
        let totalUnpricedUnits = 0;
        let totalCompanyRevenue = 0;
        let totalCompanyCost = 0;
        let totalCompanyProfitAmount = 0;
        let totalCompanyPurchaseCost = 0;
        let totalCompanyPurchaseProfitAmount = 0;
        let totalPcdRevenue = 0;
        let totalPcdCost = 0;
        let totalPcdProfitAmount = 0;
        let totalPcdPurchaseCost = 0;
        let totalPcdPurchaseProfitAmount = 0;

        for (const inv of allForTotals) {
          const p = computeProfit(inv.order?.items ?? []);
          totalProfitAmount += p.profitAmount;
          totalRevenue += p.revenue;
          totalCost += p.cost;
          totalPurchaseCost += p.purchaseCost;
          totalPurchaseProfitAmount += p.purchaseProfitAmount;
          if (!p.purchaseCostComplete) purchaseCostComplete = false;
          totalUnpricedUnits += p.purchaseUnpricedUnits;

          totalCompanyRevenue += p.companyRevenue;
          totalCompanyCost += p.companyCost;
          totalCompanyProfitAmount += p.companyProfitAmount;
          totalCompanyPurchaseCost += p.companyPurchaseCost;
          totalCompanyPurchaseProfitAmount += p.companyPurchaseProfitAmount;

          totalPcdRevenue += p.pcdRevenue;
          totalPcdCost += p.pcdCost;
          totalPcdProfitAmount += p.pcdProfitAmount;
          totalPcdPurchaseCost += p.pcdPurchaseCost;
          totalPcdPurchaseProfitAmount += p.pcdPurchaseProfitAmount;
        }

        const companyRevenueRounded = round2(totalCompanyRevenue);
        const companyProfitRounded = round2(totalCompanyProfitAmount);
        const pcdRevenueRounded = round2(totalPcdRevenue);
        const pcdProfitRounded = round2(totalPcdProfitAmount);

        return {
          cost: round2(totalCost),
          profitAmount: round2(totalProfitAmount),
          revenue: round2(totalRevenue),
          profitPct: totalRevenue === 0 ? null : round2((totalProfitAmount / totalRevenue) * 100),
          purchaseCost: round2(totalPurchaseCost),
          purchaseProfitAmount: round2(totalPurchaseProfitAmount),
          purchaseProfitPct:
            totalRevenue === 0 ? null : round2((totalPurchaseProfitAmount / totalRevenue) * 100),
          purchaseCostComplete,
          purchaseUnpricedUnits: totalUnpricedUnits,
          companyRevenue: companyRevenueRounded,
          companyCost: round2(totalCompanyCost),
          companyProfitAmount: companyProfitRounded,
          companyProfitPct:
            companyRevenueRounded === 0 ? null : round2((companyProfitRounded / companyRevenueRounded) * 100),
          companyPurchaseCost: round2(totalCompanyPurchaseCost),
          companyPurchaseProfitAmount: round2(totalCompanyPurchaseProfitAmount),
          pcdRevenue: pcdRevenueRounded,
          pcdCost: round2(totalPcdCost),
          pcdProfitAmount: pcdProfitRounded,
          pcdProfitPct:
            pcdRevenueRounded === 0 ? null : round2((pcdProfitRounded / pcdRevenueRounded) * 100),
          pcdPurchaseCost: round2(totalPcdPurchaseCost),
          pcdPurchaseProfitAmount: round2(totalPcdPurchaseProfitAmount),
        };
      },
      20 // 20s TTL
    );

    return ok({
      invoices,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      totals,
    });
  } catch (err) {
    console.error("[GET /api/invoices]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch invoices", 500);
  }
}

export const GET = withAuth(getInvoices);
