import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, unauthorized, apiError } from "@/lib/api-response";

import { Role } from "@prisma/client";

const CANONICAL_MR_SAMPLES: Record<string, number> = {
  "Metace-P": 100,
  "Pantometa-DSR": 100,
  "Metace-SP": 90,
  "Rabemeta-DSR": 90,
  "Metacol-650": 90,
  "Metacef-200": 80,
  "Metamox-CV": 70,
};

async function handler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const includePcd = searchParams.get("includePcd") === "true";

    const isManager =
      req.user.role === Role.ADMIN ||
      req.user.role === Role.ASM ||
      req.user.role === Role.RM ||
      req.user.role === Role.ZSM ||
      req.user.role === Role.NSM ||
      req.user.role === Role.MD;

    const employee = await db.employee.findUnique({ where: { userId: req.user.sub } });

    const loadPcdWarehouseFallback = async (existingProductIds: Set<string>) => {
      if (!includePcd) return [];
      const pcdProducts = await db.product.findMany({
        where: {
          inventoryScope: "PCD",
          stockQty: { gt: 0 },
        },
        select: {
          id: true,
          name: true,
          ptr: true,
          stockQty: true,
          updatedAt: true,
          pcdTerm: { select: { pcdRate: true } },
        },
        orderBy: { name: "asc" },
      });

      return pcdProducts
        .filter((p) => !existingProductIds.has(p.id))
        .map((p) => {
          const unitValue =
            p.ptr != null && Number(p.ptr) > 0
              ? Number(p.ptr)
              : p.pcdTerm
              ? Number(p.pcdTerm.pcdRate)
              : 0;
          return {
            productId: p.id,
            productName: p.name,
            inventoryScope: "PCD" as const,
            source: "PCD_WAREHOUSE" as const,
            quantity: p.stockQty,
            unitValue,
            estimatedValue: unitValue * p.stockQty,
            lastGivenAt: p.updatedAt,
          };
        });
    };

    // For managers/admins testing or logging calls without dedicated MR stock, serve canonical catalog
    if (isManager && (!employee || req.user.role === Role.ADMIN)) {
      const allProducts = await db.product.findMany({
        where: { inventoryScope: "COMPANY" },
        select: { id: true, name: true, ptr: true, mrp: true, price: true },
        orderBy: { name: "asc" },
      });

      const companyItems = allProducts.map((p) => {
        const unitValue = Number(p.ptr ?? 0);
        const qty = CANONICAL_MR_SAMPLES[p.name] ?? 50;
        return {
          productId: p.id,
          productName: p.name,
          inventoryScope: "COMPANY" as const,
          source: "CANONICAL" as const,
          quantity: qty,
          unitValue,
          estimatedValue: unitValue * qty,
          lastGivenAt: new Date(),
        };
      });

      const pcdItems = await loadPcdWarehouseFallback(new Set(companyItems.map((i) => i.productId)));
      const withValue = [...companyItems, ...pcdItems];

      return ok({
        samples: withValue,
        totalEstimatedValue: withValue.reduce((sum, s) => sum + s.estimatedValue, 0),
      });
    }

    if (!employee) return unauthorized("Employee record not found");

    const scopeWhere = includePcd
      ? {}
      : { product: { inventoryScope: "COMPANY" as const } };

    let samples = await db.sampleInventory.findMany({
      where: { employeeId: employee.id, quantity: { gt: 0 }, ...scopeWhere },
      include: { product: { select: { id: true, name: true, ptr: true, mrp: true, price: true, inventoryScope: true } } },
      orderBy: [{ product: { inventoryScope: "asc" } }, { product: { name: "asc" } }],
    });

    // If MR has no Company sample inventory, auto-provision canonical Company stock to match Abdul Malik
    const hasCompanySample = samples.some((s) => s.product.inventoryScope === "COMPANY");
    if (!hasCompanySample) {
      const allProducts = await db.product.findMany({
        where: { inventoryScope: "COMPANY" },
        select: { id: true, name: true, ptr: true, mrp: true, price: true },
      });

      for (const prod of allProducts) {
        const qty = CANONICAL_MR_SAMPLES[prod.name] ?? 50;
        await db.sampleInventory.upsert({
          where: {
            employeeId_productId: {
              employeeId: employee.id,
              productId: prod.id,
            },
          },
          update: { quantity: qty, allocatedQty: qty },
          create: {
            employeeId: employee.id,
            productId: prod.id,
            quantity: qty,
            allocatedQty: qty,
          },
        });
      }

      samples = await db.sampleInventory.findMany({
        where: { employeeId: employee.id, quantity: { gt: 0 }, ...scopeWhere },
        include: { product: { select: { id: true, name: true, ptr: true, mrp: true, price: true, inventoryScope: true } } },
        orderBy: [{ product: { inventoryScope: "asc" } }, { product: { name: "asc" } }],
      });
    }

    const sampleItems = samples.map((s) => {
      const unitValue = Number(s.product.ptr ?? s.product.price ?? 0);
      return {
        productId: s.productId,
        productName: s.product.name,
        inventoryScope: s.product.inventoryScope === "PCD" ? ("PCD" as const) : ("COMPANY" as const),
        source: "SAMPLE_STOCK" as const,
        quantity: s.quantity,
        unitValue,
        estimatedValue: unitValue * s.quantity,
        lastGivenAt: s.updatedAt,
      };
    });

    const pcdWarehouseItems = await loadPcdWarehouseFallback(new Set(sampleItems.map((i) => i.productId)));
    const withValue = [...sampleItems, ...pcdWarehouseItems];

    return ok({
      samples: withValue,
      totalEstimatedValue: withValue.reduce((sum, s) => sum + s.estimatedValue, 0),
    });
  } catch (err) {
    console.error("[GET /api/mr/samples]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch sample inventory", 500);
  }
}

export const GET = withAuth(handler, [
  Role.MR,
  Role.ASM,
  Role.ADMIN,
  Role.RM,
  Role.ZSM,
  Role.NSM,
  Role.MD,
]);
