import { db } from "@/lib/db";
import { purchaseProfitFor } from "@/lib/pricing";
import { mergeEmployeeTerritories } from "@/lib/team-scope";
import {
  CommercialCalculatorService,
  CommercialSimulationInputs,
  DEFAULT_PRODUCTS,
  DEFAULT_SIMULATION_INPUTS,
  FullCommercialSimulationResult,
  round2,
} from "./commercial-calculator.service";

export type AgentStatusType = "ONLINE" | "SYNCED" | "PROCESSING" | "AUDITED" | "WARNING";
export type MedicineScope = "COMPANY" | "PCD";
export type ScopeFilter = "ALL" | "COMPANY" | "PCD";
export type TimeframeFilter = "total" | "monthly" | "weekly";

export interface CommercialFilterOptions {
  timeframe?: TimeframeFilter;
  periodKey?: string | null;
  scope?: ScopeFilter;
}

export interface CategoryTotals {
  invoicesCount: number;
  billedUnits: number;
  freeUnits: number;
  freeGoodsCost: number;
  revenue: number;
  cost: number;
  profit: number;
  marginPct: number;
  unpricedUnits: number;
  purchaseCostComplete: boolean;
}

export interface PeriodBucket {
  key: string;
  label: string;
  startDate: string;
  endDate: string;
  total: CategoryTotals;
  company: CategoryTotals;
  pcd: CategoryTotals;
}

export interface AgentHealthStatus {
  id: string;
  name: string;
  role: string;
  avatar: string;
  status: AgentStatusType;
  lastExecutionMs: number;
  lastSyncAt: string;
  version: string;
  metrics: Record<string, string | number>;
  logs: string[];
}

export interface LineItemCommercialDetail {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  inventoryScope: MedicineScope;
  composition?: string | null;
  packSize?: string | null;
  batchNo: string;
  mfgDate?: string | null;
  expDate?: string | null;
  warehouseStockQty: number;
  billedQty: number;
  freeQty: number;
  totalQty: number;
  billedPrice: number;
  purchaseCostBasis: number;
  purchaseCostKnown: boolean;
  freeGoodsCost: number;
  mrp: number;
  lineRevenue: number;
  lineCost: number;
  lineProfit: number;
  lineMarginPct: number;
}

export interface InvoiceCommercialLedgerRow {
  id: string;
  invoiceNo: string;
  invoiceDate: string;
  invoiceDateIso: string;
  monthKey: string;
  weekKey: string;
  orderScope: "COMPANY" | "PCD" | "MIXED";
  paid: boolean;
  amount: number;
  grandTotal: number;
  chemistName: string;
  chemistAddress?: string | null;
  territoryName: string;
  doctorName: string;
  doctorSpecialty?: string | null;
  mrName: string;
  mrRole: string;
  mrPhone?: string | null;
  totalBilledQty: number;
  totalFreeQty: number;
  freeGoodsCost: number;
  totalRevenue: number;
  totalCost: number;
  profitAmount: number;
  profitPct: number;
  companyRevenue: number;
  companyCost: number;
  companyProfit: number;
  companyBilledQty: number;
  companyFreeQty: number;
  pcdRevenue: number;
  pcdCost: number;
  pcdProfit: number;
  pcdBilledQty: number;
  pcdFreeQty: number;
  purchaseCostComplete: boolean;
  unpricedUnits: number;
  itemsCount: number;
  items: LineItemCommercialDetail[];
}

export interface ProductInventoryCommercialAggregation {
  productId: string;
  productName: string;
  sku: string;
  inventoryScope: MedicineScope;
  composition?: string | null;
  packSize?: string | null;
  warehouseStockQty: number;
  currentBatchNo?: string | null;
  mrp: number;
  ptr: number;
  pts: number;
  totalBilledQty: number;
  totalFreeQty: number;
  freeGoodsCost: number;
  totalDispatchedQty: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  marginPct: number;
  freeStockAbsorptionPct: number;
  invoicesCount: number;
  purchaseCostComplete: boolean;
  unpricedUnits: number;
}

export interface MrCommercialYieldAggregation {
  mrId: string;
  mrName: string;
  role: string;
  phone?: string | null;
  territoryName: string;
  invoicesCount: number;
  totalBilledQty: number;
  totalFreeQty: number;
  freeGoodsCost: number;
  companyRevenue: number;
  pcdRevenue: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  averageMarginPct: number;
  purchaseCostComplete: boolean;
  unpricedUnits: number;
}

export interface ChemistCommercialAggregation {
  chemistId: string;
  chemistName: string;
  territoryName: string;
  associatedMr: string;
  invoicesCount: number;
  totalBilledQty: number;
  totalFreeQty: number;
  freeGoodsCost: number;
  companyRevenue: number;
  pcdRevenue: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  marginPct: number;
  purchaseCostComplete: boolean;
  unpricedUnits: number;
}

export interface DoctorCommercialAggregation {
  doctorId: string;
  doctorName: string;
  specialty: string;
  clinicAddress: string;
  invoicesCount: number;
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  purchaseCostComplete: boolean;
  unpricedUnits: number;
}

export interface LiveCommercialIntelligenceData {
  activeFilters: {
    timeframe: TimeframeFilter;
    periodKey: string | null;
    scope: ScopeFilter;
  };
  categoryBreakdown: {
    all: CategoryTotals;
    company: CategoryTotals;
    pcd: CategoryTotals;
  };
  periodBreakdowns: {
    weekly: PeriodBucket[];
    monthly: PeriodBucket[];
    total: {
      total: CategoryTotals;
      company: CategoryTotals;
      pcd: CategoryTotals;
    };
  };
  summary: {
    totalInvoices: number;
    totalRevenue: number;
    totalCost: number;
    totalProfit: number;
    blendedMarginPct: number;
    totalBilledUnits: number;
    totalFreeUnits: number;
    totalFreeGoodsCost: number;
    totalDispatchedUnits: number;
    freeGoodsRatioPct: number;
    totalSkusActive: number;
    totalWarehouseStockUnits: number;
    activeChemistsCount: number;
    activeDoctorsCount: number;
    activeMrsCount: number;
    purchaseCostComplete: boolean;
    unpricedUnits: number;
  };
  invoices: InvoiceCommercialLedgerRow[];
  productsAggregation: ProductInventoryCommercialAggregation[];
  mrsAggregation: MrCommercialYieldAggregation[];
  chemistsAggregation: ChemistCommercialAggregation[];
  doctorsAggregation: DoctorCommercialAggregation[];
}

export interface MultiAgentOrchestrationResponse {
  timestamp: string;
  orchestratorStatus: "OPTIMAL" | "DEGRADED" | "SYNCING";
  agents: AgentHealthStatus[];
  liveData: LiveCommercialIntelligenceData;
  simulation: FullCommercialSimulationResult;
}

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;

function toIstCalendarDate(date: Date): Date {
  return new Date(date.getTime() + IST_OFFSET_MS);
}

export function getMonthBucketMeta(date: Date): { key: string; label: string; startDate: string; endDate: string } {
  const ist = toIstCalendarDate(date);
  const y = ist.getUTCFullYear();
  const m = ist.getUTCMonth();
  const key = `${y}-${String(m + 1).padStart(2, "0")}`;
  const first = new Date(Date.UTC(y, m, 1));
  const last = new Date(Date.UTC(y, m + 1, 0));
  const label = first.toLocaleDateString("en-IN", { month: "short", year: "numeric", timeZone: "UTC" });
  return {
    key,
    label,
    startDate: first.toISOString().slice(0, 10),
    endDate: last.toISOString().slice(0, 10),
  };
}

export function getIsoWeekBucketMeta(date: Date): { key: string; label: string; startDate: string; endDate: string } {
  const ist = toIstCalendarDate(date);
  const utcDay = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()));
  const dayNum = utcDay.getUTCDay() || 7; // Monday=1 .. Sunday=7
  const monday = new Date(utcDay);
  monday.setUTCDate(utcDay.getUTCDate() - (dayNum - 1));
  const sunday = new Date(monday);
  sunday.setUTCDate(monday.getUTCDate() + 6);

  const thursday = new Date(monday);
  thursday.setUTCDate(monday.getUTCDate() + 3);
  const yearStart = new Date(Date.UTC(thursday.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil((((thursday.getTime() - yearStart.getTime()) / 86400000) + 1) / 7);
  const key = `${thursday.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
  const fmt = (d: Date) => d.toLocaleDateString("en-IN", { day: "2-digit", month: "short", timeZone: "UTC" });
  return {
    key,
    label: `W${String(weekNo).padStart(2, "0")} (${fmt(monday)} – ${fmt(sunday)})`,
    startDate: monday.toISOString().slice(0, 10),
    endDate: sunday.toISOString().slice(0, 10),
  };
}

function emptyCategoryTotals(): CategoryTotals {
  return {
    invoicesCount: 0,
    billedUnits: 0,
    freeUnits: 0,
    freeGoodsCost: 0,
    revenue: 0,
    cost: 0,
    profit: 0,
    marginPct: 0,
    unpricedUnits: 0,
    purchaseCostComplete: true,
  };
}

function finalizeCategory(cat: CategoryTotals): CategoryTotals {
  const revenue = round2(cat.revenue);
  const cost = round2(cat.cost);
  const profit = round2(revenue - cost);
  return {
    ...cat,
    freeGoodsCost: round2(cat.freeGoodsCost),
    revenue,
    cost,
    profit,
    marginPct: revenue === 0 ? 0 : round2((profit / revenue) * 100),
  };
}

function accumulateLine(cat: CategoryTotals, item: LineItemCommercialDetail) {
  cat.billedUnits += item.billedQty;
  cat.freeUnits += item.freeQty;
  cat.freeGoodsCost += item.freeGoodsCost;
  cat.revenue += item.lineRevenue;
  cat.cost += item.lineCost;
  cat.profit += item.lineProfit;
  if (!item.purchaseCostKnown) {
    cat.purchaseCostComplete = false;
    cat.unpricedUnits += item.totalQty;
  }
}

export function computeCategoryAndPeriodBreakdowns(allInvoices: InvoiceCommercialLedgerRow[]) {
  const monthlyMap = new Map<string, PeriodBucket>();
  const weeklyMap = new Map<string, PeriodBucket>();
  const grandAll = emptyCategoryTotals();
  const grandComp = emptyCategoryTotals();
  const grandPcd = emptyCategoryTotals();

  for (const inv of allInvoices) {
    const dt = new Date(inv.invoiceDateIso);
    const mMeta = getMonthBucketMeta(dt);
    const wMeta = getIsoWeekBucketMeta(dt);

    if (!monthlyMap.has(mMeta.key)) {
      monthlyMap.set(mMeta.key, {
        ...mMeta,
        total: emptyCategoryTotals(),
        company: emptyCategoryTotals(),
        pcd: emptyCategoryTotals(),
      });
    }
    if (!weeklyMap.has(wMeta.key)) {
      weeklyMap.set(wMeta.key, {
        ...wMeta,
        total: emptyCategoryTotals(),
        company: emptyCategoryTotals(),
        pcd: emptyCategoryTotals(),
      });
    }

    const mBucket = monthlyMap.get(mMeta.key)!;
    const wBucket = weeklyMap.get(wMeta.key)!;

    const compLines = inv.items.filter((it) => it.inventoryScope === "COMPANY");
    const pcdLines = inv.items.filter((it) => it.inventoryScope === "PCD");

    if (inv.items.length > 0) {
      grandAll.invoicesCount += 1;
      mBucket.total.invoicesCount += 1;
      wBucket.total.invoicesCount += 1;
    }
    if (compLines.length > 0) {
      grandComp.invoicesCount += 1;
      mBucket.company.invoicesCount += 1;
      wBucket.company.invoicesCount += 1;
    }
    if (pcdLines.length > 0) {
      grandPcd.invoicesCount += 1;
      mBucket.pcd.invoicesCount += 1;
      wBucket.pcd.invoicesCount += 1;
    }

    for (const item of inv.items) {
      accumulateLine(grandAll, item);
      accumulateLine(mBucket.total, item);
      accumulateLine(wBucket.total, item);
      if (item.inventoryScope === "PCD") {
        accumulateLine(grandPcd, item);
        accumulateLine(mBucket.pcd, item);
        accumulateLine(wBucket.pcd, item);
      } else {
        accumulateLine(grandComp, item);
        accumulateLine(mBucket.company, item);
        accumulateLine(wBucket.company, item);
      }
    }
  }

  const finalizeBucket = (b: PeriodBucket): PeriodBucket => ({
    ...b,
    total: finalizeCategory(b.total),
    company: finalizeCategory(b.company),
    pcd: finalizeCategory(b.pcd),
  });

  return {
    monthly: Array.from(monthlyMap.values())
      .map(finalizeBucket)
      .sort((a, b) => b.key.localeCompare(a.key)),
    weekly: Array.from(weeklyMap.values())
      .map(finalizeBucket)
      .sort((a, b) => b.key.localeCompare(a.key)),
    total: {
      total: finalizeCategory(grandAll),
      company: finalizeCategory(grandComp),
      pcd: finalizeCategory(grandPcd),
    },
  };
}

export class CommercialAgentsService {
  public static async executePipeline(
    simulationInputs: Partial<CommercialSimulationInputs> = {},
    filters: CommercialFilterOptions = {}
  ): Promise<MultiAgentOrchestrationResponse> {
    const config = { ...DEFAULT_SIMULATION_INPUTS, ...simulationInputs };
    const timeframe: TimeframeFilter = filters.timeframe || "total";
    const periodKey = filters.periodKey || null;
    const scope: ScopeFilter = filters.scope || "ALL";
    const nowIso = new Date().toISOString();

    const t0Invoices = Date.now();
    const rawInvoices = await db.invoice.findMany({
      orderBy: { createdAt: "desc" },
      include: {
        order: {
          include: {
            chemist: {
              select: {
                id: true,
                name: true,
                billingName: true,
                address: true,
                mobile: true,
                territory: { select: { name: true } },
              },
            },
            doctor: {
              select: {
                id: true,
                fullName: true,
                primarySpecialty: true,
                clinicAddress: true,
              },
            },
            employee: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                phone: true,
                user: { select: { role: true } },
                territories: { select: { id: true, name: true }, take: 1 },
                assignedTerritories: { select: { id: true, name: true }, take: 1 },
              },
            },
            items: {
              include: {
                product: {
                  select: {
                    id: true,
                    name: true,
                    sku: true,
                    inventoryScope: true,
                    pts: true,
                    ptr: true,
                    mrp: true,
                    stockQty: true,
                    composition: true,
                    packSize: true,
                    currentBatchNo: true,
                    purchaseRate: true,
                  },
                },
              },
            },
          },
        },
      },
    });
    const invoiceReconciliationLatency = Date.now() - t0Invoices;

    const t0Inventory = Date.now();
    const liveProducts = await db.product.findMany({
      select: {
        id: true,
        name: true,
        sku: true,
        inventoryScope: true,
        stockQty: true,
        composition: true,
        packSize: true,
        mrp: true,
        ptr: true,
        pts: true,
        currentBatchNo: true,
      },
    });

    const allDoctors = await db.doctor.findMany({
      select: {
        id: true,
        fullName: true,
        primarySpecialty: true,
        clinicAddress: true,
        territory: { select: { name: true } },
      },
      take: 200,
    });
    const inventoryValuationLatency = Date.now() - t0Inventory;

    const t0Compute = Date.now();

    // Build full line-item-classified invoice ledger first
    const allInvoicesLedger: InvoiceCommercialLedgerRow[] = rawInvoices.map((inv) => {
      const order = inv.order;
      const chemist = order?.chemist;
      const doctor = order?.doctor;
      const emp = order?.employee;

      const chemistName = chemist?.billingName || chemist?.name || inv.partyName || "Unassigned Chemist";
      const chemistAddress = chemist?.address || inv.partyAddress || "Field Secondary";
      const territoryName = chemist?.territory?.name || mergeEmployeeTerritories(emp)[0]?.name || "National";

      let doctorName = doctor?.fullName;
      let doctorSpecialty = doctor?.primarySpecialty || "General Medicine";
      let doctorId = doctor?.id;
      let clinicAddress = doctor?.clinicAddress || chemistAddress;

      if (!doctorName) {
        const partyLower = (inv.partyName || "").toLowerCase();
        const matchedDoc = allDoctors.find(
          (d) =>
            partyLower.includes(d.fullName.toLowerCase()) ||
            d.fullName.toLowerCase().includes(partyLower.replace(/^dr\.?\s*/i, ""))
        );
        if (matchedDoc) {
          doctorName = matchedDoc.fullName;
          doctorSpecialty = matchedDoc.primarySpecialty;
          doctorId = matchedDoc.id;
          clinicAddress = matchedDoc.clinicAddress || clinicAddress;
        } else {
          const terrDoc = allDoctors.find((d) => d.territory?.name === territoryName);
          if (terrDoc) {
            doctorName = terrDoc.fullName;
            doctorSpecialty = terrDoc.primarySpecialty;
            doctorId = terrDoc.id;
            clinicAddress = terrDoc.clinicAddress || clinicAddress;
          } else {
            doctorName = "General Practice / Direct";
            doctorSpecialty = "General Medicine";
            doctorId = `GEN-${territoryName.substring(0, 3).toUpperCase()}`;
          }
        }
      }

      const mrName = emp ? `${emp.firstName} ${emp.lastName}`.trim() : "Direct Wholesale";
      const mrRole = emp?.user?.role || "MR";
      const mrPhone = emp?.phone || null;

      let invRevenue = 0;
      let invCost = 0;
      let invBilledQty = 0;
      let invFreeQty = 0;
      let invFreeGoodsCost = 0;
      let invUnpricedUnits = 0;
      let invPurchaseCostComplete = true;

      let compRev = 0;
      let compCost = 0;
      let compBilled = 0;
      let compFree = 0;
      let pcdRev = 0;
      let pcdCost = 0;
      let pcdBilled = 0;
      let pcdFree = 0;
      let hasComp = false;
      let hasPcd = false;

      const lineItems: LineItemCommercialDetail[] = (order?.items || []).map((item) => {
        const p = item.product;
        const itemScope: MedicineScope = p.inventoryScope === "PCD" ? "PCD" : "COMPANY";
        const billedPrice = Number(item.price);
        const billedQty = item.quantity;
        const freeQty = item.freeQty ?? 0;
        const totalQty = billedQty + freeQty;

        const linePurchaseProfit = purchaseProfitFor([
          { quantity: billedQty, price: billedPrice, freeQty, product: p },
        ]);
        const purchaseCostKnown = linePurchaseProfit.complete;
        const purchaseCostBasis =
          purchaseCostKnown && totalQty > 0 ? round2(linePurchaseProfit.purchaseCost / totalQty) : 0;

        const lineRevenue = linePurchaseProfit.revenue;
        const lineCost = linePurchaseProfit.purchaseCost;
        const lineProfit = linePurchaseProfit.profitAmount;
        const lineMarginPct = linePurchaseProfit.profitPct ?? 0;
        const freeGoodsCost = purchaseCostKnown ? round2(freeQty * purchaseCostBasis) : 0;

        invRevenue += lineRevenue;
        invCost += lineCost;
        invBilledQty += billedQty;
        invFreeQty += freeQty;
        invFreeGoodsCost += freeGoodsCost;
        if (!purchaseCostKnown) {
          invPurchaseCostComplete = false;
          invUnpricedUnits += linePurchaseProfit.unpricedUnits;
        }

        if (itemScope === "PCD") {
          hasPcd = true;
          pcdRev += lineRevenue;
          pcdCost += lineCost;
          pcdBilled += billedQty;
          pcdFree += freeQty;
        } else {
          hasComp = true;
          compRev += lineRevenue;
          compCost += lineCost;
          compBilled += billedQty;
          compFree += freeQty;
        }

        return {
          id: item.id,
          productId: p.id,
          productName: p.name,
          sku: p.sku,
          inventoryScope: itemScope,
          composition: p.composition,
          packSize: item.packSize || p.packSize,
          batchNo: item.batchNo || p.currentBatchNo || "TB26-BATCH",
          mfgDate: item.mfgDate ? new Date(item.mfgDate).toLocaleDateString("en-IN") : null,
          expDate: item.expDate ? new Date(item.expDate).toLocaleDateString("en-IN") : null,
          warehouseStockQty: p.stockQty,
          billedQty,
          freeQty,
          totalQty,
          billedPrice,
          purchaseCostBasis,
          purchaseCostKnown,
          freeGoodsCost,
          mrp: item.mrp ? Number(item.mrp) : p.mrp ? Number(p.mrp) : billedPrice,
          lineRevenue,
          lineCost,
          lineProfit,
          lineMarginPct,
        };
      });

      const orderScope: "COMPANY" | "PCD" | "MIXED" = hasComp && hasPcd ? "MIXED" : hasPcd ? "PCD" : "COMPANY";
      invRevenue = round2(invRevenue);
      invCost = round2(invCost);
      const profitAmount = round2(invRevenue - invCost);
      const profitPct = invRevenue === 0 ? 0 : round2((profitAmount / invRevenue) * 100);
      const monthKey = getMonthBucketMeta(inv.createdAt).key;
      const weekKey = getIsoWeekBucketMeta(inv.createdAt).key;

      return {
        id: inv.id,
        invoiceNo: inv.invoiceNo,
        invoiceDate: new Date(inv.createdAt).toLocaleDateString("en-IN"),
        invoiceDateIso: inv.createdAt.toISOString(),
        monthKey,
        weekKey,
        orderScope,
        paid: inv.paid,
        amount: Number(inv.amount),
        grandTotal: inv.grandTotal ? Number(inv.grandTotal) : Number(inv.amount),
        chemistName,
        chemistAddress,
        territoryName,
        doctorName,
        doctorSpecialty,
        mrName,
        mrRole,
        mrPhone,
        totalBilledQty: invBilledQty,
        totalFreeQty: invFreeQty,
        freeGoodsCost: round2(invFreeGoodsCost),
        totalRevenue: invRevenue,
        totalCost: invCost,
        profitAmount,
        profitPct,
        companyRevenue: round2(compRev),
        companyCost: round2(compCost),
        companyProfit: round2(compRev - compCost),
        companyBilledQty: compBilled,
        companyFreeQty: compFree,
        pcdRevenue: round2(pcdRev),
        pcdCost: round2(pcdCost),
        pcdProfit: round2(pcdRev - pcdCost),
        pcdBilledQty: pcdBilled,
        pcdFreeQty: pcdFree,
        purchaseCostComplete: invPurchaseCostComplete,
        unpricedUnits: invUnpricedUnits,
        itemsCount: lineItems.length,
        items: lineItems,
      };
    });

    // Global period breakdowns (always computed across all invoices so dropdown & tables stay complete)
    const periodBreakdowns = computeCategoryAndPeriodBreakdowns(allInvoicesLedger);

    // Filter invoices by active timeframe + periodKey
    const periodFilteredInvoices = allInvoicesLedger.filter((inv) => {
      if (timeframe === "monthly" && periodKey) return inv.monthKey === periodKey;
      if (timeframe === "weekly" && periodKey) return inv.weekKey === periodKey;
      return true;
    });

    // Category breakdown for the ACTIVE period selection (always shows Our vs PCD vs All side-by-side)
    const activePeriodBreakdowns = computeCategoryAndPeriodBreakdowns(periodFilteredInvoices);
    const categoryBreakdown = {
      all: activePeriodBreakdowns.total.total,
      company: activePeriodBreakdowns.total.company,
      pcd: activePeriodBreakdowns.total.pcd,
    };

    // Scope-filter invoices & lines for summary + dimension aggregations + table view
    const scopedInvoices: InvoiceCommercialLedgerRow[] = [];
    for (const inv of periodFilteredInvoices) {
      if (scope === "ALL") {
        scopedInvoices.push(inv);
        continue;
      }
      const matchingItems = inv.items.filter((it) => it.inventoryScope === scope);
      if (matchingItems.length === 0) continue;

      const rev = round2(matchingItems.reduce((s, it) => s + it.lineRevenue, 0));
      const cost = round2(matchingItems.reduce((s, it) => s + it.lineCost, 0));
      const billed = matchingItems.reduce((s, it) => s + it.billedQty, 0);
      const free = matchingItems.reduce((s, it) => s + it.freeQty, 0);
      const freeCost = round2(matchingItems.reduce((s, it) => s + it.freeGoodsCost, 0));
      const unpriced = matchingItems.reduce((s, it) => s + (it.purchaseCostKnown ? 0 : it.totalQty), 0);
      const profit = round2(rev - cost);

      scopedInvoices.push({
        ...inv,
        totalBilledQty: billed,
        totalFreeQty: free,
        freeGoodsCost: freeCost,
        totalRevenue: rev,
        totalCost: cost,
        profitAmount: profit,
        profitPct: rev === 0 ? 0 : round2((profit / rev) * 100),
        purchaseCostComplete: unpriced === 0,
        unpricedUnits: unpriced,
        itemsCount: matchingItems.length,
        items: matchingItems,
      });
    }

    // Aggregate scoped products, MRs, chemists, doctors
    const scopedProducts = liveProducts.filter((p) => {
      if (scope === "ALL") return true;
      return (p.inventoryScope === "PCD" ? "PCD" : "COMPANY") === scope;
    });

    const productMap = new Map<string, ProductInventoryCommercialAggregation>();
    for (const p of scopedProducts) {
      productMap.set(p.id, {
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        inventoryScope: p.inventoryScope === "PCD" ? "PCD" : "COMPANY",
        composition: p.composition,
        packSize: p.packSize,
        warehouseStockQty: p.stockQty,
        currentBatchNo: p.currentBatchNo,
        mrp: p.mrp ? Number(p.mrp) : 0,
        ptr: p.ptr ? Number(p.ptr) : 0,
        pts: p.pts ? Number(p.pts) : 0,
        totalBilledQty: 0,
        totalFreeQty: 0,
        freeGoodsCost: 0,
        totalDispatchedQty: 0,
        totalRevenue: 0,
        totalCost: 0,
        totalProfit: 0,
        marginPct: 0,
        freeStockAbsorptionPct: 0,
        invoicesCount: 0,
        purchaseCostComplete: true,
        unpricedUnits: 0,
      });
    }

    const mrMap = new Map<string, MrCommercialYieldAggregation>();
    const chemistMap = new Map<string, ChemistCommercialAggregation>();
    const doctorMap = new Map<string, DoctorCommercialAggregation>();

    let portfolioRevenue = 0;
    let portfolioCost = 0;
    let portfolioProfit = 0;
    let portfolioBilledQty = 0;
    let portfolioFreeQty = 0;
    let portfolioFreeGoodsCost = 0;
    let portfolioUnpricedUnits = 0;
    let portfolioPurchaseCostComplete = true;

    for (const inv of scopedInvoices) {
      portfolioRevenue += inv.totalRevenue;
      portfolioCost += inv.totalCost;
      portfolioProfit += inv.profitAmount;
      portfolioBilledQty += inv.totalBilledQty;
      portfolioFreeQty += inv.totalFreeQty;
      portfolioFreeGoodsCost += inv.freeGoodsCost;
      if (!inv.purchaseCostComplete) {
        portfolioPurchaseCostComplete = false;
        portfolioUnpricedUnits += inv.unpricedUnits;
      }

      for (const item of inv.items) {
        const prodAgg = productMap.get(item.productId);
        if (prodAgg) {
          prodAgg.totalBilledQty += item.billedQty;
          prodAgg.totalFreeQty += item.freeQty;
          prodAgg.freeGoodsCost = round2(prodAgg.freeGoodsCost + item.freeGoodsCost);
          prodAgg.totalDispatchedQty += item.totalQty;
          prodAgg.totalRevenue = round2(prodAgg.totalRevenue + item.lineRevenue);
          prodAgg.totalCost = round2(prodAgg.totalCost + item.lineCost);
          prodAgg.totalProfit = round2(prodAgg.totalProfit + item.lineProfit);
          prodAgg.invoicesCount += 1;
          if (!item.purchaseCostKnown) {
            prodAgg.purchaseCostComplete = false;
            prodAgg.unpricedUnits += item.totalQty;
          }
        }
      }

      const mrKey = inv.mrName;
      if (!mrMap.has(mrKey)) {
        mrMap.set(mrKey, {
          mrId: mrKey,
          mrName: inv.mrName,
          role: inv.mrRole,
          phone: inv.mrPhone,
          territoryName: inv.territoryName,
          invoicesCount: 0,
          totalBilledQty: 0,
          totalFreeQty: 0,
          freeGoodsCost: 0,
          companyRevenue: 0,
          pcdRevenue: 0,
          totalRevenue: 0,
          totalCost: 0,
          totalProfit: 0,
          averageMarginPct: 0,
          purchaseCostComplete: true,
          unpricedUnits: 0,
        });
      }
      const mrAgg = mrMap.get(mrKey)!;
      mrAgg.invoicesCount += 1;
      mrAgg.totalBilledQty += inv.totalBilledQty;
      mrAgg.totalFreeQty += inv.totalFreeQty;
      mrAgg.freeGoodsCost = round2(mrAgg.freeGoodsCost + inv.freeGoodsCost);
      mrAgg.companyRevenue = round2(mrAgg.companyRevenue + (scope === "PCD" ? 0 : inv.companyRevenue));
      mrAgg.pcdRevenue = round2(mrAgg.pcdRevenue + (scope === "COMPANY" ? 0 : inv.pcdRevenue));
      mrAgg.totalRevenue = round2(mrAgg.totalRevenue + inv.totalRevenue);
      mrAgg.totalCost = round2(mrAgg.totalCost + inv.totalCost);
      mrAgg.totalProfit = round2(mrAgg.totalProfit + inv.profitAmount);
      if (!inv.purchaseCostComplete) {
        mrAgg.purchaseCostComplete = false;
        mrAgg.unpricedUnits += inv.unpricedUnits;
      }

      const chKey = inv.chemistName;
      if (!chemistMap.has(chKey)) {
        chemistMap.set(chKey, {
          chemistId: chKey,
          chemistName: inv.chemistName,
          territoryName: inv.territoryName,
          associatedMr: inv.mrName,
          invoicesCount: 0,
          totalBilledQty: 0,
          totalFreeQty: 0,
          freeGoodsCost: 0,
          companyRevenue: 0,
          pcdRevenue: 0,
          totalRevenue: 0,
          totalCost: 0,
          totalProfit: 0,
          marginPct: 0,
          purchaseCostComplete: true,
          unpricedUnits: 0,
        });
      }
      const chAgg = chemistMap.get(chKey)!;
      chAgg.invoicesCount += 1;
      chAgg.totalBilledQty += inv.totalBilledQty;
      chAgg.totalFreeQty += inv.totalFreeQty;
      chAgg.freeGoodsCost = round2(chAgg.freeGoodsCost + inv.freeGoodsCost);
      chAgg.companyRevenue = round2(chAgg.companyRevenue + (scope === "PCD" ? 0 : inv.companyRevenue));
      chAgg.pcdRevenue = round2(chAgg.pcdRevenue + (scope === "COMPANY" ? 0 : inv.pcdRevenue));
      chAgg.totalRevenue = round2(chAgg.totalRevenue + inv.totalRevenue);
      chAgg.totalCost = round2(chAgg.totalCost + inv.totalCost);
      chAgg.totalProfit = round2(chAgg.totalProfit + inv.profitAmount);
      if (!inv.purchaseCostComplete) {
        chAgg.purchaseCostComplete = false;
        chAgg.unpricedUnits += inv.unpricedUnits;
      }

      const docKey = inv.doctorName;
      if (!doctorMap.has(docKey)) {
        doctorMap.set(docKey, {
          doctorId: docKey,
          doctorName: inv.doctorName,
          specialty: inv.doctorSpecialty || "General Medicine",
          clinicAddress: inv.chemistAddress || "",
          invoicesCount: 0,
          totalRevenue: 0,
          totalCost: 0,
          totalProfit: 0,
          purchaseCostComplete: true,
          unpricedUnits: 0,
        });
      }
      const docAgg = doctorMap.get(docKey)!;
      docAgg.invoicesCount += 1;
      docAgg.totalRevenue = round2(docAgg.totalRevenue + inv.totalRevenue);
      docAgg.totalCost = round2(docAgg.totalCost + inv.totalCost);
      docAgg.totalProfit = round2(docAgg.totalProfit + inv.profitAmount);
      if (!inv.purchaseCostComplete) {
        docAgg.purchaseCostComplete = false;
        docAgg.unpricedUnits += inv.unpricedUnits;
      }
    }

    const productsAggregation = Array.from(productMap.values()).map((p) => ({
      ...p,
      marginPct: p.totalRevenue === 0 ? 0 : round2((p.totalProfit / p.totalRevenue) * 100),
      freeStockAbsorptionPct:
        p.totalDispatchedQty === 0 ? 0 : round2((p.totalFreeQty / p.totalDispatchedQty) * 100),
    }));

    const mrsAggregation = Array.from(mrMap.values()).map((m) => ({
      ...m,
      averageMarginPct: m.totalRevenue === 0 ? 0 : round2((m.totalProfit / m.totalRevenue) * 100),
    }));

    const chemistsAggregation = Array.from(chemistMap.values()).map((c) => ({
      ...c,
      marginPct: c.totalRevenue === 0 ? 0 : round2((c.totalProfit / c.totalRevenue) * 100),
    }));

    const doctorsAggregation = Array.from(doctorMap.values());

    portfolioRevenue = round2(portfolioRevenue);
    portfolioCost = round2(portfolioCost);
    portfolioProfit = round2(portfolioProfit);
    const blendedMarginPct = portfolioRevenue === 0 ? 0 : round2((portfolioProfit / portfolioRevenue) * 100);
    const totalDispatched = portfolioBilledQty + portfolioFreeQty;
    const freeGoodsRatioPct = totalDispatched === 0 ? 0 : round2((portfolioFreeQty / totalDispatched) * 100);
    const totalWarehouseStock = scopedProducts.reduce((sum, p) => sum + p.stockQty, 0);

    const computeDuration = Date.now() - t0Compute;
    const simulation = CommercialCalculatorService.simulate(config, DEFAULT_PRODUCTS);

    const agents: AgentHealthStatus[] = [
      {
        id: "agent-invoice-reconciliation",
        name: "InvoiceReconciliationAgent",
        role: "Live Database Ledger & Commercial Margin Auditor",
        avatar: "🧾",
        status: "AUDITED",
        lastExecutionMs: invoiceReconciliationLatency,
        lastSyncAt: nowIso,
        version: "v3.1.0",
        metrics: {
          "Invoices Reconciled": scopedInvoices.length,
          "Total Revenue": `₹${portfolioRevenue.toLocaleString("en-IN")}`,
          "Purchase Cost Basis": `₹${portfolioCost.toLocaleString("en-IN")}`,
          "Profit Realized": `₹${portfolioProfit.toLocaleString("en-IN")}`,
        },
        logs: [
          `Filter active: timeframe=${timeframe}${periodKey ? ` (${periodKey})` : ""}, scope=${scope}.`,
          `Our Medicines revenue: ₹${categoryBreakdown.company.revenue.toLocaleString("en-IN")} | PCD revenue: ₹${categoryBreakdown.pcd.revenue.toLocaleString("en-IN")}.`,
          `Buckets indexed: ${periodBreakdowns.weekly.length} weeks, ${periodBreakdowns.monthly.length} months.`,
        ],
      },
      {
        id: "agent-entity-linkage",
        name: "EntityLinkageAgent",
        role: "Chemist, Doctor, Territory & MR Linkage Auditor",
        avatar: "🔗",
        status: "SYNCED",
        lastExecutionMs: 0,
        lastSyncAt: nowIso,
        version: "v2.8.0",
        metrics: {
          "Linked Chemists": chemistsAggregation.length,
          "Associated MRs": mrsAggregation.length,
          "Doctor Prescribers": doctorsAggregation.length,
          "Mixed Bills": allInvoicesLedger.filter((i) => i.orderScope === "MIXED").length,
        },
        logs: [
          `Connected ${scopedInvoices.length} invoices across ${chemistsAggregation.length} chemist stores.`,
          `Split mixed bills accurately line-by-line between Company PTR and PCD Exclusive.`,
        ],
      },
      {
        id: "agent-inventory-valuation",
        name: "InventoryValuationAgent",
        role: "Warehouse Stock, Batch Numbers & Purchase Cost Basis",
        avatar: "📦",
        status: "ONLINE",
        lastExecutionMs: inventoryValuationLatency,
        lastSyncAt: nowIso,
        version: "v2.6.0",
        metrics: {
          "Active Catalog SKUs": scopedProducts.length,
          "Warehouse Stock": `${totalWarehouseStock.toLocaleString()} units`,
          "Scope Filter": scope,
          "Valuation Method": "Purchase Rate Unit Cost Basis",
        },
        logs: [
          `Queried ${scopedProducts.length} products in ${scope} scope (${totalWarehouseStock.toLocaleString()} units in warehouse).`,
        ],
      },
      {
        id: "agent-commercial-intelligence",
        name: "CommercialIntelligenceAgent",
        role: "Multi-Dimensional Profit Slicing & Period Bucketing",
        avatar: "📊",
        status: "ONLINE",
        lastExecutionMs: computeDuration,
        lastSyncAt: nowIso,
        version: "v3.2.0",
        metrics: {
          "Dimensions Sliced": "6 (Period, Category, Invoice, Product, MR, Chemist/Dr)",
          "Free Stock Absorption": `${freeGoodsRatioPct.toFixed(1)}%`,
          "Blended Margin": `${blendedMarginPct.toFixed(1)}%`,
          "Computation Speed": `${computeDuration}ms`,
        },
        logs: [
          `Categorized Company vs PCD sales across Weekly (${periodBreakdowns.weekly.length}), Monthly (${periodBreakdowns.monthly.length}), and Total views.`,
        ],
      },
    ];

    return {
      timestamp: nowIso,
      orchestratorStatus: "OPTIMAL",
      agents,
      liveData: {
        activeFilters: { timeframe, periodKey, scope },
        categoryBreakdown,
        periodBreakdowns,
        summary: {
          totalInvoices: scopedInvoices.length,
          totalRevenue: portfolioRevenue,
          totalCost: portfolioCost,
          totalProfit: portfolioProfit,
          blendedMarginPct,
          totalBilledUnits: portfolioBilledQty,
          totalFreeUnits: portfolioFreeQty,
          totalFreeGoodsCost: round2(portfolioFreeGoodsCost),
          totalDispatchedUnits: totalDispatched,
          freeGoodsRatioPct,
          totalSkusActive: scopedProducts.length,
          totalWarehouseStockUnits: totalWarehouseStock,
          activeChemistsCount: chemistsAggregation.length,
          activeDoctorsCount: doctorsAggregation.length,
          activeMrsCount: mrsAggregation.length,
          purchaseCostComplete: portfolioPurchaseCostComplete,
          unpricedUnits: portfolioUnpricedUnits,
        },
        invoices: scopedInvoices,
        productsAggregation,
        mrsAggregation,
        chemistsAggregation,
        doctorsAggregation,
      },
      simulation,
    };
  }
}
