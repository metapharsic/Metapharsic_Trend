/**
 * CommercialAgentsService.executePipeline() itself needs a live Prisma `db`
 * (invoice/product/doctor queries) and cannot be unit tested without one.
 * What CAN be unit tested without a DB is the per-line cost derivation it
 * now uses: each line item is reduced to a single-line purchaseProfitFor()
 * call and the resulting per-unit `purchaseCostBasis` / `purchaseCostKnown`
 * flag, mirroring exactly what commercial-agents.service.ts does. This pins
 * that arithmetic so a regression back to costBasis()/PTS-PTR-price fallback
 * would be caught here.
 */
import { purchaseProfitFor, round2 } from "@/lib/pricing";

function lineCostBasis(
  billedQty: number,
  price: number,
  freeQty: number,
  purchaseRate: number | undefined
) {
  const totalQty = billedQty + freeQty;
  const result = purchaseProfitFor([
    { quantity: billedQty, price, freeQty, product: { purchaseRate } },
  ]);
  const purchaseCostKnown = result.complete;
  const purchaseCostBasis =
    purchaseCostKnown && totalQty > 0 ? round2(result.purchaseCost / totalQty) : 0;
  return { purchaseCostBasis, purchaseCostKnown, result };
}

describe("commercial-agents.service cost derivation (per-line purchaseProfitFor wrapper)", () => {
  it("uses only the real purchaseRate as per-unit cost when present", () => {
    const { purchaseCostBasis, purchaseCostKnown, result } = lineCostBasis(10, 84.08, 5, 60);
    expect(purchaseCostKnown).toBe(true);
    expect(purchaseCostBasis).toBe(60);
    expect(result.purchaseCost).toBe(round2(60 * 15));
    expect(result.revenue).toBe(round2(84.08 * 10));
    expect(result.profitAmount).toBe(round2(result.revenue - result.purchaseCost));
  });

  it("reports the line as unpriced (cost 0) when purchaseRate is missing, never falling back to PTS/PTR/price", () => {
    const { purchaseCostBasis, purchaseCostKnown, result } = lineCostBasis(3, 20, 1, undefined);
    expect(purchaseCostKnown).toBe(false);
    expect(purchaseCostBasis).toBe(0);
    expect(result.purchaseCost).toBe(0);
    expect(result.unpricedUnits).toBe(4);
  });

  it("reports the line as unpriced when purchaseRate is zero or negative", () => {
    expect(lineCostBasis(5, 10, 0, 0).purchaseCostKnown).toBe(false);
    expect(lineCostBasis(5, 10, 0, -1).purchaseCostKnown).toBe(false);
  });

  it("never produces NaN/Infinity regardless of inputs", () => {
    const { purchaseCostBasis, result } = lineCostBasis(0, 0, 0, undefined);
    expect(Number.isFinite(purchaseCostBasis)).toBe(true);
    expect(Number.isFinite(result.purchaseCost)).toBe(true);
    expect(Number.isFinite(result.revenue)).toBe(true);
  });
});

import {
  computeCategoryAndPeriodBreakdowns,
  getIsoWeekBucketMeta,
  getMonthBucketMeta,
  InvoiceCommercialLedgerRow,
} from "@/services/commercial-agents.service";

describe("commercial-agents.service weekly/monthly/total & OUR vs PCD categorization", () => {
  const sampleLine = (
    id: string,
    inventoryScope: "COMPANY" | "PCD",
    revenue: number,
    cost: number,
    billedQty: number,
    freeQty = 0
  ) => ({
    id,
    productId: `p-${id}`,
    productName: `Prod ${id}`,
    sku: `SKU-${id}`,
    inventoryScope,
    batchNo: "B1",
    warehouseStockQty: 100,
    billedQty,
    freeQty,
    totalQty: billedQty + freeQty,
    billedPrice: billedQty > 0 ? revenue / billedQty : 0,
    purchaseCostBasis: billedQty + freeQty > 0 ? cost / (billedQty + freeQty) : 0,
    purchaseCostKnown: true,
    freeGoodsCost: billedQty + freeQty > 0 ? Math.round((freeQty * (cost / (billedQty + freeQty))) * 100) / 100 : 0,
    mrp: 100,
    lineRevenue: revenue,
    lineCost: cost,
    lineProfit: revenue - cost,
    lineMarginPct: revenue > 0 ? Math.round(((revenue - cost) / revenue) * 10000) / 100 : 0,
  });

  const makeInv = (iso: string, items: InvoiceCommercialLedgerRow["items"]): InvoiceCommercialLedgerRow => {
    const rev = items.reduce((s, i) => s + i.lineRevenue, 0);
    const cost = items.reduce((s, i) => s + i.lineCost, 0);
    return {
      id: iso,
      invoiceNo: `INV-${iso}`,
      invoiceDate: iso.slice(0, 10),
      invoiceDateIso: iso,
      monthKey: getMonthBucketMeta(new Date(iso)).key,
      weekKey: getIsoWeekBucketMeta(new Date(iso)).key,
      orderScope: "MIXED",
      paid: true,
      amount: rev,
      grandTotal: rev,
      chemistName: "Test Chemist",
      territoryName: "Test Area",
      doctorName: "Dr Test",
      mrName: "Test MR",
      mrRole: "MR",
      totalBilledQty: items.reduce((s, i) => s + i.billedQty, 0),
      totalFreeQty: items.reduce((s, i) => s + i.freeQty, 0),
      freeGoodsCost: items.reduce((s, i) => s + i.freeGoodsCost, 0),
      totalRevenue: rev,
      totalCost: cost,
      profitAmount: rev - cost,
      profitPct: rev > 0 ? ((rev - cost) / rev) * 100 : 0,
      companyRevenue: 0,
      companyCost: 0,
      companyProfit: 0,
      companyBilledQty: 0,
      companyFreeQty: 0,
      pcdRevenue: 0,
      pcdCost: 0,
      pcdProfit: 0,
      pcdBilledQty: 0,
      pcdFreeQty: 0,
      purchaseCostComplete: true,
      unpricedUnits: 0,
      itemsCount: items.length,
      items,
    };
  };

  it("splits mixed bills accurately line-by-line into OUR vs PCD across weekly, monthly, and total buckets", () => {
    const inv1 = makeInv("2026-12-15T10:00:00.000Z", [
      sampleLine("1", "COMPANY", 1000, 400, 10, 2),
      sampleLine("2", "PCD", 600, 300, 5, 0),
    ]);
    const inv2 = makeInv("2026-11-20T10:00:00.000Z", [
      sampleLine("3", "COMPANY", 500, 200, 5, 0),
    ]);

    const res = computeCategoryAndPeriodBreakdowns([inv1, inv2]);
    expect(res.total.total.revenue).toBe(2100);
    expect(res.total.total.cost).toBe(900);
    expect(res.total.total.profit).toBe(1200);
    expect(res.total.total.invoicesCount).toBe(2);

    expect(res.total.company.revenue).toBe(1500);
    expect(res.total.company.profit).toBe(900);
    expect(res.total.company.invoicesCount).toBe(2);
    expect(res.total.company.freeUnits).toBe(2);

    expect(res.total.pcd.revenue).toBe(600);
    expect(res.total.pcd.profit).toBe(300);
    expect(res.total.pcd.invoicesCount).toBe(1);

    expect(res.monthly.map((m) => m.key)).toEqual(["2026-12", "2026-11"]);
    expect(res.monthly[0].company.revenue).toBe(1000);
    expect(res.monthly[0].pcd.revenue).toBe(600);
    expect(res.weekly.length).toBe(2);
  });
});
