import { db } from "@/lib/db";
import { Role, type InventoryScope } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, created, badRequest, conflict, apiError } from "@/lib/api-response";
import { PaginationSchema } from "@/lib/validators";
import { z } from "zod";
import { costBasis, profitFor, round2, type CostBasisSource } from "@/lib/pricing";
import { parseStripsPerPack } from "@/lib/purchase-invoice";
import { ProductPricingAgentsService } from "@/services/product-pricing-agents.service";


const emptyToNull = (val: unknown) => (val === "" || val === null || val === undefined ? null : val);

const CreateProductPcdTermSchema = z.object({
  pcdRate: z.coerce.number().min(0.01),
  moqUnits: z.coerce.number().int().min(1).max(100000).optional().default(100),
  defaultSchemeText: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  cashDiscountPct: z.coerce.number().min(0).max(50).optional().default(0),
  promoSupportPct: z.coerce.number().min(0).max(50).optional().default(0),
  isMonopolyEligible: z.boolean().optional().default(true),
  isActiveForPcd: z.boolean().optional().default(true),
  promotionalKitItems: z.preprocess(emptyToNull, z.string().max(300).nullable().optional()),
  notes: z.preprocess(emptyToNull, z.string().max(400).nullable().optional()),
});

const CreateProductSchema = z.object({
  name: z.string().trim().min(1),
  sku: z.string().trim().min(1),
  inventoryScope: z.enum(["COMPANY", "PCD"]).optional().default("COMPANY"),
  price: z.coerce.number().min(0),
  composition: z.preprocess(emptyToNull, z.string().nullable().optional()),
  strength: z.preprocess(emptyToNull, z.string().nullable().optional()),
  packSize: z.preprocess(emptyToNull, z.string().nullable().optional()),
  oldMrp: z.preprocess(emptyToNull, z.coerce.number().min(0).nullable().optional()),
  mrp: z.coerce.number().min(0).optional(),
  mrpRevisionNote: z.preprocess(emptyToNull, z.string().nullable().optional()),
  ptr: z.coerce.number().min(0).optional(),
  pts: z.coerce.number().min(0).optional(),
  purchaseRate: z.coerce.number().min(0).optional(),
  marginStructure: z.preprocess(emptyToNull, z.string().nullable().optional()),
  therapySegment: z.preprocess(emptyToNull, z.string().nullable().optional()),
  hsnCode: z.preprocess(emptyToNull, z.string().nullable().optional()),
  manufacturer: z.preprocess(emptyToNull, z.string().nullable().optional()),
  gstPct: z.coerce.number().min(0).max(100).nullable().optional(),
  stockQty: z.coerce.number().int().min(0).optional().default(0),
  currentBatchNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
  currentMfgDate: z.preprocess(emptyToNull, z.coerce.date().nullable().optional()),
  currentExpDate: z.preprocess(emptyToNull, z.coerce.date().nullable().optional()),
  pcdTerm: CreateProductPcdTermSchema.nullable().optional(),
});

async function getProducts(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") ?? "";
    const therapySegment = searchParams.get("therapySegment") ?? undefined;
    const scopeParam = (searchParams.get("scope") || "COMPANY").toUpperCase();
    if (scopeParam === "PCD" && req.user.role !== Role.ADMIN) {
      return apiError("FORBIDDEN", "Only Admin can access exclusive PCD inventory", 403);
    }
    const inventoryScope: InventoryScope = scopeParam === "PCD" ? "PCD" : "COMPANY";
    const { page, limit } = PaginationSchema.parse({
      page: searchParams.get("page") ?? 1,
      limit: searchParams.get("limit") ?? 20,
    });

    const where = {
      inventoryScope,
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { sku: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(therapySegment ? { therapySegment } : {}),
    };

    const [products, total] = await Promise.all([
      db.product.findMany({
        where,
        ...(inventoryScope === "PCD" ? { include: { pcdTerm: true } } : {}),
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { name: "asc" },
      }),
      db.product.count({ where }),
    ]);

    // Forecast: burn rate from the last 30 days of actual order deductions,
    // projected forward against current stock. Also surface each product's
    // most recent stock movement so "leftover quantity" has a visible
    // as-of timestamp instead of looking like a static number.
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const productIds = products.map((p) => p.id);
    const isAdminReq = req.user.role === Role.ADMIN;

    const [recentDeductions, lastMovements, firstMovements, invoicedOrderItems, sampleTotals] = await Promise.all([
      db.inventoryMovement.groupBy({
        by: ["productId"],
        where: { productId: { in: productIds }, type: "ORDER_DEDUCTION", createdAt: { gte: thirtyDaysAgo } },
        _sum: { delta: true },
      }),
      db.inventoryMovement.findMany({
        where: { productId: { in: productIds } },
        orderBy: { createdAt: "desc" },
        distinct: ["productId"],
        select: { productId: true, createdAt: true },
      }),
      isAdminReq && productIds.length > 0
        ? db.inventoryMovement.findMany({
            where: { productId: { in: productIds } },
            orderBy: [{ createdAt: "asc" }, { id: "asc" }],
            distinct: ["productId"],
            select: { productId: true, delta: true, quantityAfter: true, createdAt: true },
          })
        : Promise.resolve([]),
      isAdminReq && productIds.length > 0
        ? db.orderItem.findMany({
            where: { productId: { in: productIds }, order: { invoice: { isNot: null } } },
            select: { productId: true, orderId: true, quantity: true, freeQty: true, price: true },
          })
        : Promise.resolve([]),
      isAdminReq && productIds.length > 0
        ? db.sampleInventory.groupBy({
            by: ["productId"],
            where: { productId: { in: productIds } },
            _sum: { quantity: true },
          })
        : Promise.resolve([]),
    ]);
    const burnByProduct = new Map(recentDeductions.map((r) => [r.productId, Math.abs(r._sum.delta ?? 0) / 30]));
    const lastMovementByProduct = new Map(lastMovements.map((m) => [m.productId, m.createdAt]));
    const firstMovementByProduct = new Map(firstMovements.map((m) => [m.productId, m]));
    const sampleQtyByProduct = new Map(sampleTotals.map((s) => [s.productId, s._sum.quantity ?? 0]));

    const itemsByProduct = new Map<string, typeof invoicedOrderItems>();
    for (const item of invoicedOrderItems) {
      const list = itemsByProduct.get(item.productId) ?? [];
      list.push(item);
      itemsByProduct.set(item.productId, list);
    }

    const enriched = products.map((p) => {
      const rate = burnByProduct.get(p.id) ?? 0;
      const unitValue = Number(p.ptr ?? p.price);
      const marginSettings = ProductPricingAgentsService.parseMarginStructure(p.marginStructure);
      const pts = Number(p.pts ?? p.ptr ?? p.price);
      const dbPurchaseRate = (p as any).purchaseRate != null ? Number((p as any).purchaseRate) : null;
      // companyMarginPct is a MARKUP ON COST: pts = cost * (1 + m/100).
      // Reversing it is a DIVISION, not a subtraction - the old
      // `pts * (1 - m/100)` understated cost badly (140 read as 84, not 100).
      const companyMarkupPct = marginSettings?.companyMarginPct ?? ProductPricingAgentsService.DEFAULT_COMPANY_MARGIN_PCT;
      const derivedFromPts = Math.round((pts / Math.max(0.01, 1 + companyMarkupPct / 100)) * 100) / 100;
      const purchaseRate =
        dbPurchaseRate != null && dbPurchaseRate > 0
          ? dbPurchaseRate
          : marginSettings?.purchaseRate || derivedFromPts;
      // Whether the number above is a real paid cost or a derivation, so the
      // UI can label an estimate instead of presenting a guess as fact.
      const costBasisExact = dbPurchaseRate != null && dbPurchaseRate > 0;
      const costInfo = costBasis(p);
      const costBasisSource: CostBasisSource = costBasisExact ? "purchaseRate" : costInfo.source;
      const grossMarginPct = unitValue > 0 ? Math.round(((unitValue - purchaseRate) / unitValue) * 1000) / 10 : 0;

      const stockValue = Math.round(p.stockQty * unitValue * 100) / 100;
      const stockValueAtCost = Math.round(p.stockQty * purchaseRate * 100) / 100;
      const unitProfit = round2(unitValue - purchaseRate);
      const potentialStockProfit = round2(stockValue - stockValueAtCost);
      const stockBoxes = round2(p.stockQty / 10);
      const mrSampleQty = sampleQtyByProduct.get(p.id) ?? 0;

      const productInvItems = itemsByProduct.get(p.id) ?? [];
      const invOrderSet = new Set(productInvItems.map((it) => it.orderId));
      const invoicedBilledQty = productInvItems.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
      const invoicedFreeQty = productInvItems.reduce((s, it) => s + (Number(it.freeQty) || 0), 0);
      const totalDispatched = invoicedBilledQty + invoicedFreeQty;
      const realizedProfitCalc = profitFor(
        productInvItems.map((it) => ({
          quantity: it.quantity,
          freeQty: it.freeQty,
          price: it.price,
          product: p,
        }))
      );
      const effectiveCostPerUnit = costInfo.value;
      const freeCostBurden = round2(invoicedFreeQty * effectiveCostPerUnit);
      const billedCostOnly = round2(Math.max(0, realizedProfitCalc.cost - freeCostBurden));

      const firstMove = firstMovementByProduct.get(p.id);
      const earliestStockQty = firstMove ? firstMove.quantityAfter - firstMove.delta : p.stockQty;

      const full = {
        ...p,
        ...(inventoryScope === "PCD"
          ? {
              pcdRate: (p as any).pcdTerm ? Number((p as any).pcdTerm.pcdRate) : unitValue,
              stripsPerPack: parseStripsPerPack(p.packSize),
            }
          : {}),
        purchaseRate,
        marginSettings,
        grossMarginPct,
        costBasisExact,
        costBasisSource,
        stockValue,
        stockValueAtCost,
        unitProfit,
        potentialStockProfit,
        stockBoxes,
        earliestStockQty,
        mrSampleQty,
        profitAnalytics: {
          invoicedCount: invOrderSet.size,
          invoicedBilledQty,
          invoicedFreeQty,
          freeRatioPct: totalDispatched > 0 ? round2((invoicedFreeQty / totalDispatched) * 100) : 0,
          realizedRevenue: realizedProfitCalc.revenue,
          realizedCost: realizedProfitCalc.cost,
          billedCostOnly,
          freeCostBurden,
          realizedProfit: realizedProfitCalc.profitAmount,
          realizedMarginPct: realizedProfitCalc.profitPct,
          exactCost: realizedProfitCalc.exact,
        },
        lastMovementAt: lastMovementByProduct.get(p.id) ?? p.updatedAt,
        forecast: {
          burnRatePerDay: Math.round(rate * 100) / 100,
          daysRemaining: rate > 0 ? Math.floor(p.stockQty / rate) : null,
        },
      };

      // Purchase rate, margins, stock value/level, movement history, forecast and
      // batch/audit data are commercially confidential -- ADMIN only. Stripped here
      // (not just hidden in the UI) so it never reaches a non-admin browser's network
      // tab in the first place.
      if (req.user.role !== Role.ADMIN) {
        const {
          purchaseRate: _purchaseRate,
          marginSettings: _marginSettings,
          grossMarginPct: _grossMarginPct,
          costBasisExact: _costBasisExact,
          costBasisSource: _costBasisSource,
          stockValue: _stockValue,
          stockValueAtCost: _stockValueAtCost,
          unitProfit: _unitProfit,
          potentialStockProfit: _potentialStockProfit,
          stockBoxes: _stockBoxes,
          earliestStockQty: _earliestStockQty,
          mrSampleQty: _mrSampleQty,
          profitAnalytics: _profitAnalytics,
          lastMovementAt: _lastMovementAt,
          forecast: _forecast,
          currentBatchNo: _currentBatchNo,
          currentMfgDate: _currentMfgDate,
          currentExpDate: _currentExpDate,
          ...restricted
        } = full;
        return restricted;
      }

      return full;
    });

    return ok({
      products: enriched,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error("[GET /api/products]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch products", 500);
  }
}

async function createProduct(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = CreateProductSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      const msg = issue
        ? `Validation error (${issue.path.join(".") || "payload"}): ${issue.message}`
        : "Validation error";
      return badRequest(msg, parsed.error.flatten());
    }

    const { pcdTerm, inventoryScope, ...restProductData } = parsed.data;
    const effectiveScope: InventoryScope =
      inventoryScope === "PCD"
        ? "PCD"
        : pcdTerm
        ? "PCD"
        : "COMPANY";

    if ((effectiveScope === "PCD" || pcdTerm) && req.user.role !== Role.ADMIN) {
      return apiError("FORBIDDEN", "Only Admin can create PCD-exclusive products or pricing", 403);
    }

    const productData = {
      ...restProductData,
      inventoryScope: effectiveScope,
    };

    const employee = await db.employee.findUnique({ where: { userId: req.user.sub } });

    const product = await db.$transaction(async (tx) => {
      const createdRecord = await tx.product.create({ data: productData });

      if (productData.stockQty && productData.stockQty > 0) {
        await tx.inventoryMovement.create({
          data: {
            productId: createdRecord.id,
            type: "RESTOCK",
            delta: productData.stockQty,
            quantityAfter: productData.stockQty,
            employeeId: employee?.id ?? null,
            note: "Initial stock intake",
          },
        });
      }

      if (pcdTerm) {
        await tx.pcdProductTerm.create({
          data: {
            productId: createdRecord.id,
            pcdRate: pcdTerm.pcdRate,
            moqUnits: pcdTerm.moqUnits ?? 100,
            defaultSchemeText: pcdTerm.defaultSchemeText ?? null,
            cashDiscountPct: pcdTerm.cashDiscountPct ?? 0,
            promoSupportPct: pcdTerm.promoSupportPct ?? 0,
            isMonopolyEligible: pcdTerm.isMonopolyEligible ?? true,
            isActiveForPcd: pcdTerm.isActiveForPcd ?? true,
            promotionalKitItems: pcdTerm.promotionalKitItems ?? null,
            notes: pcdTerm.notes ?? null,
          },
        });
      }

      return createdRecord;
    });

    return created({ product });
  } catch (err: any) {
    if (err?.code === "P2002") {
      const fields: string[] = err?.meta?.target ?? [];
      const which = fields.includes("sku") ? "SKU" : fields.includes("name") ? "name" : fields.join(", ");
      return conflict(`Another product already uses this ${which || "name or SKU"}`);
    }
    console.error("[POST /api/products]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to create product", 500);
  }
}

export const GET = withAuth(getProducts, [
  Role.MR,
  Role.ASM,
  Role.ADMIN,
  Role.MD,
  Role.WAREHOUSE,
  Role.FINANCE,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.DISTRIBUTOR,
]);
export const POST = withAuth(createProduct, [Role.ADMIN, Role.MD, Role.ASM, Role.WAREHOUSE]);
