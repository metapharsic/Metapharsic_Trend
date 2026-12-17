import { computeLineTotals } from "@/lib/gst";

export type MovementStatus =
  | "STOCK_OUT_REORDER"
  | "LOW_STOCK"
  | "FAST_MOVING"
  | "STEADY"
  | "SLOW_MOVING"
  | "UNAUDITED"
  | "COUNT_DISCREPANCY";

export type MovementSortKey =
  | "LATEST_UPDATE"
  | "PRIORITY"
  | "LAST_INVOICED"
  | "SELL_THROUGH_DESC"
  | "MOVED_UNITS_DESC"
  | "SHELF_VALUE_DESC"
  | "DAYS_LEFT_ASC"
  | "REORDER_DESC"
  | "CHEMIST_ASC";

export interface RecentChemistAuditFeedItem {
  auditId: string;
  visitId: string;
  chemistId: string;
  chemistName: string;
  chemistPhone?: string | null;
  territoryName: string;
  productId: string;
  productName: string;
  sku: string;
  leftoverQty: number;
  previousLeftoverQty: number | null;
  totalSuppliedUnits: number;
  movedUnits: number;
  sellThroughPct: number | null;
  movementStatus: MovementStatus;
  mrName: string;
  notes: string | null;
  recordedAt: string;
}

export interface RawMovementInvoiceLine {
  invoiceId: string;
  invoiceNo: string;
  invoiceCreatedAt: Date;
  orderStatus: string;
  chemistId: string;
  chemistName: string;
  chemistPhone?: string | null;
  chemistArea: string | null;
  territoryId: string | null;
  territoryName: string;
  region: string;
  productId: string;
  productName: string;
  sku: string;
  packSize: string | null;
  quantity: number;
  freeQty: number;
  price: number;
  discountPct: number;
  gstPct: number;
  batchNo: string | null;
}

export interface RawMovementAudit {
  auditId: string;
  visitId: string;
  chemistId: string;
  productId: string;
  leftoverQty: number;
  invoicedQtyToDate: number;
  previousLeftoverQty: number | null;
  notes: string | null;
  recordedAt: Date;
  mrName: string;
}

export interface MovementTimelineEvent {
  type: "INVOICE" | "AUDIT";
  timestamp: string;
  refLabel: string;
  actorName: string;
  invoicedUnits?: number;
  freeUnits?: number;
  netValue?: number;
  leftoverQty?: number;
  movedSincePrev?: number | null;
  notes?: string | null;
  visitId?: string;
}

export interface ChemistProductMovementRow {
  key: string;
  chemistId: string;
  chemistName: string;
  chemistPhone?: string | null;
  chemistArea: string;
  territoryId: string | null;
  territoryName: string;
  region: string;
  productId: string;
  productName: string;
  sku: string;
  packSize: string | null;
  invoiceCount: number;
  totalInvoicedBilled: number;
  totalInvoicedFree: number;
  totalSuppliedUnits: number;
  invoicedToLatestAuditUnits: number;
  invoicedAfterLatestAuditUnits: number;
  netInvoicedValue: number;
  avgUnitValue?: number;
  estimatedMovedValue?: number;
  estimatedLeftoverValue?: number;
  firstInvoiceDate: string;
  lastInvoiceDate: string;
  lastInvoiceNo: string;
  daysSinceFirstInvoice?: number;
  daysSinceLastInvoice?: number;
  daysSinceLastAudit?: number | null;
  auditsCount: number;
  latestAuditId: string | null;
  latestVisitId: string | null;
  latestAuditedAt: string | null;
  latestAuditedByMr: string | null;
  latestNotes: string | null;
  previousLeftoverQty: number | null;
  latestLeftoverQty: number | null;
  estimatedShelfUnits: number;
  cumulativeMovedUnits: number;
  recentMovedUnits: number | null;
  dailyMoveRate: number | null;
  estimatedDaysLeft: number | null;
  suggestedReorderQty?: number;
  sellThroughPct: number | null;
  movementStatus: MovementStatus;
  priorityReason?: string;
  timeline: MovementTimelineEvent[];
}

export interface ChemistMovementSummaryRow {
  chemistId: string;
  chemistName: string;
  chemistPhone?: string | null;
  chemistArea: string;
  territoryId?: string | null;
  territoryName: string;
  region: string;
  totalInvoicedSkus: number;
  auditedSkusCount: number;
  unauditedSkusCount: number;
  totalSuppliedUnits: number;
  totalMovedUnits: number;
  totalLatestLeftoverUnits: number;
  overallSellThroughPct: number;
  stockOutSkusCount: number;
  lowStockSkusCount: number;
  slowMovingSkusCount?: number;
  discrepancySkusCount: number;
  suggestedReorderUnits?: number;
  highestAlertStatus?: MovementStatus;
  netInvoicedValue: number;
  estimatedMovedValue?: number;
  estimatedLeftoverValue?: number;
  lastInvoiceDate: string | null;
  lastAuditedAt: string | null;
  lastAuditedByMr: string | null;
  latestNotes?: string | null;
  skusPreview?: string[];
}

export interface ProductMovementSummaryRow {
  productId: string;
  productName: string;
  sku: string;
  packSize: string | null;
  invoicedChemistsCount: number;
  auditedChemistsCount: number;
  totalSuppliedUnits: number;
  totalMovedUnits: number;
  totalLatestLeftoverUnits: number;
  overallSellThroughPct: number;
  stockOutChemistsCount: number;
  lowStockChemistsCount: number;
  netInvoicedValue: number;
  estimatedMovedValue?: number;
  estimatedLeftoverValue?: number;
  suggestedReorderUnits?: number;
  lastAuditedAt?: string | null;
  lastAuditedByMr?: string | null;
}

export interface TerritoryMovementSummaryRow {
  territoryId: string | null;
  territoryName: string;
  region: string;
  chemistsCount: number;
  invoicedPairsCount: number;
  auditedPairsCount: number;
  unauditedPairsCount: number;
  auditCoveragePct: number;
  totalSuppliedUnits: number;
  totalMovedUnits: number;
  totalLatestLeftoverUnits: number;
  overallSellThroughPct: number;
  netInvoicedValue: number;
  estimatedMovedValue: number;
  estimatedLeftoverValue: number;
  stockOutReorderCount: number;
  lowStockCount: number;
  slowMovingCount: number;
  discrepancyCount: number;
}

export interface AdminMovementInsights {
  slowMovingCapitalValue: number;
  oldestUnauditedDays: number;
  topTerritoryName: string | null;
  laggingAuditTerritoryName: string | null;
  headlineBullets: string[];
}

export interface AdminChemistMovementOverview {
  generatedAt: string;
  kpis: {
    totalInvoicedPairs: number;
    auditedPairs: number;
    unauditedPairs: number;
    auditCoveragePct: number;
    totalChemistsInvoiced: number;
    totalSuppliedUnits: number;
    totalMovedUnits: number;
    totalLatestLeftoverUnits: number;
    overallSellThroughPct: number;
    stockOutReorderCount: number;
    lowStockCount: number;
    discrepancyCount: number;
    totalInvoicedValue: number;
    estimatedMovedValueTotal?: number;
    estimatedLeftoverValueTotal?: number;
    slowMovingCount?: number;
    staleAuditCount?: number;
    suggestedTotalReorderUnits?: number;
  };
  insights?: AdminMovementInsights;
  recentAudits?: RecentChemistAuditFeedItem[];
  items: ChemistProductMovementRow[];
  byChemist: ChemistMovementSummaryRow[];
  byProduct: ProductMovementSummaryRow[];
  byTerritory?: TerritoryMovementSummaryRow[];
}

const MOVEMENT_STATUS_PRIORITY: Record<MovementStatus, number> = {
  COUNT_DISCREPANCY: 1,
  STOCK_OUT_REORDER: 2,
  LOW_STOCK: 3,
  FAST_MOVING: 4,
  STEADY: 5,
  SLOW_MOVING: 6,
  UNAUDITED: 7,
};

function isoMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) ? t : 0;
}

export function normalizeMovementSortKey(raw?: string | null): MovementSortKey {
  switch ((raw || "").trim().toUpperCase()) {
    case "PRIORITY":
      return "PRIORITY";
    case "LAST_INVOICED":
      return "LAST_INVOICED";
    case "SELL_THROUGH_DESC":
      return "SELL_THROUGH_DESC";
    case "MOVED_UNITS_DESC":
      return "MOVED_UNITS_DESC";
    case "SHELF_VALUE_DESC":
      return "SHELF_VALUE_DESC";
    case "DAYS_LEFT_ASC":
      return "DAYS_LEFT_ASC";
    case "REORDER_DESC":
      return "REORDER_DESC";
    case "CHEMIST_ASC":
      return "CHEMIST_ASC";
    default:
      return "LATEST_UPDATE";
  }
}

export function sortChemistMovementItems(
  rows: ChemistProductMovementRow[],
  sortBy: MovementSortKey = "LATEST_UPDATE"
): ChemistProductMovementRow[] {
  const list = [...rows];
  return list.sort((a, b) => {
    const aAudit = isoMs(a.latestAuditedAt);
    const bAudit = isoMs(b.latestAuditedAt);
    const aPri = MOVEMENT_STATUS_PRIORITY[a.movementStatus];
    const bPri = MOVEMENT_STATUS_PRIORITY[b.movementStatus];

    switch (sortBy) {
      case "PRIORITY":
        return (
          aPri - bPri ||
          bAudit - aAudit ||
          b.totalSuppliedUnits - a.totalSuppliedUnits ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "LAST_INVOICED":
        return (
          isoMs(b.lastInvoiceDate) - isoMs(a.lastInvoiceDate) ||
          bAudit - aAudit ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "SELL_THROUGH_DESC":
        return (
          (b.sellThroughPct ?? -1) - (a.sellThroughPct ?? -1) ||
          bAudit - aAudit ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "MOVED_UNITS_DESC":
        return (
          b.cumulativeMovedUnits - a.cumulativeMovedUnits ||
          bAudit - aAudit ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "SHELF_VALUE_DESC":
        return (
          (b.estimatedLeftoverValue ?? b.netInvoicedValue) -
            (a.estimatedLeftoverValue ?? a.netInvoicedValue) ||
          bAudit - aAudit
        );
      case "DAYS_LEFT_ASC":
        return (
          (a.estimatedDaysLeft ?? 999999) - (b.estimatedDaysLeft ?? 999999) ||
          bAudit - aAudit
        );
      case "REORDER_DESC":
        return (
          (b.suggestedReorderQty ?? 0) - (a.suggestedReorderQty ?? 0) ||
          bAudit - aAudit ||
          aPri - bPri
        );
      case "CHEMIST_ASC":
        return (
          a.chemistName.localeCompare(b.chemistName) ||
          a.productName.localeCompare(b.productName) ||
          bAudit - aAudit
        );
      case "LATEST_UPDATE":
      default: {
        const aHasAudit = aAudit > 0 ? 1 : 0;
        const bHasAudit = bAudit > 0 ? 1 : 0;
        if (aHasAudit !== bHasAudit) return bHasAudit - aHasAudit;
        if (bAudit !== aAudit) return bAudit - aAudit;
        if (aHasAudit === 0) {
          return (
            isoMs(b.lastInvoiceDate) - isoMs(a.lastInvoiceDate) ||
            b.totalSuppliedUnits - a.totalSuppliedUnits ||
            a.chemistName.localeCompare(b.chemistName)
          );
        }
        return (
          aPri - bPri ||
          a.chemistName.localeCompare(b.chemistName) ||
          a.productName.localeCompare(b.productName)
        );
      }
    }
  });
}

export function sortChemistSummaryRows(
  rows: ChemistMovementSummaryRow[],
  sortBy: MovementSortKey = "LATEST_UPDATE"
): ChemistMovementSummaryRow[] {
  const list = [...rows];
  return list.sort((a, b) => {
    const aAudit = isoMs(a.lastAuditedAt);
    const bAudit = isoMs(b.lastAuditedAt);
    const aPri = a.highestAlertStatus ? MOVEMENT_STATUS_PRIORITY[a.highestAlertStatus] : 99;
    const bPri = b.highestAlertStatus ? MOVEMENT_STATUS_PRIORITY[b.highestAlertStatus] : 99;

    switch (sortBy) {
      case "PRIORITY":
        return (
          aPri - bPri ||
          b.stockOutSkusCount - a.stockOutSkusCount ||
          bAudit - aAudit ||
          b.totalSuppliedUnits - a.totalSuppliedUnits ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "LAST_INVOICED":
        return (
          isoMs(b.lastInvoiceDate) - isoMs(a.lastInvoiceDate) ||
          bAudit - aAudit ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "SELL_THROUGH_DESC":
        return (
          b.overallSellThroughPct - a.overallSellThroughPct ||
          bAudit - aAudit ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "MOVED_UNITS_DESC":
        return (
          b.totalMovedUnits - a.totalMovedUnits ||
          bAudit - aAudit ||
          a.chemistName.localeCompare(b.chemistName)
        );
      case "SHELF_VALUE_DESC":
        return (
          (b.estimatedLeftoverValue ?? b.netInvoicedValue) -
            (a.estimatedLeftoverValue ?? a.netInvoicedValue) ||
          bAudit - aAudit
        );
      case "REORDER_DESC":
        return (
          (b.suggestedReorderUnits ?? 0) - (a.suggestedReorderUnits ?? 0) ||
          b.stockOutSkusCount - a.stockOutSkusCount ||
          bAudit - aAudit
        );
      case "CHEMIST_ASC":
        return a.chemistName.localeCompare(b.chemistName);
      case "DAYS_LEFT_ASC":
      case "LATEST_UPDATE":
      default: {
        const aHasAudit = aAudit > 0 ? 1 : 0;
        const bHasAudit = bAudit > 0 ? 1 : 0;
        if (aHasAudit !== bHasAudit) return bHasAudit - aHasAudit;
        if (bAudit !== aAudit) return bAudit - aAudit;
        if (aHasAudit === 0) {
          return (
            isoMs(b.lastInvoiceDate) - isoMs(a.lastInvoiceDate) ||
            b.totalSuppliedUnits - a.totalSuppliedUnits ||
            a.chemistName.localeCompare(b.chemistName)
          );
        }
        return (
          aPri - bPri ||
          b.stockOutSkusCount - a.stockOutSkusCount ||
          b.totalMovedUnits - a.totalMovedUnits ||
          a.chemistName.localeCompare(b.chemistName)
        );
      }
    }
  });
}

export function groupItemsIntoChemistSummaries(
  rows: ChemistProductMovementRow[],
  sortBy: MovementSortKey = "LATEST_UPDATE"
): ChemistMovementSummaryRow[] {
  const chemistMap = new Map<
    string,
    {
      chemistId: string;
      chemistName: string;
      chemistPhone: string | null;
      chemistArea: string;
      territoryId?: string | null;
      territoryName: string;
      region: string;
      totalSkus: number;
      auditedSkus: number;
      supplied: number;
      auditedSupplied: number;
      moved: number;
      leftover: number;
      stockOut: number;
      lowStock: number;
      slowMoving: number;
      discrepancy: number;
      reorderUnits: number;
      highestAlertStatus: MovementStatus;
      netVal: number;
      movedVal: number;
      leftoverVal: number;
      lastInvoice: string | null;
      lastAudit: string | null;
      lastMr: string | null;
      latestNotes: string | null;
      skusPreview: string[];
    }
  >();

  for (const r of rows) {
    const c = chemistMap.get(r.chemistId);
    if (!c) {
      chemistMap.set(r.chemistId, {
        chemistId: r.chemistId,
        chemistName: r.chemistName,
        chemistPhone: r.chemistPhone ?? null,
        chemistArea: r.chemistArea,
        territoryId: r.territoryId,
        territoryName: r.territoryName,
        region: r.region,
        totalSkus: 1,
        auditedSkus: r.auditsCount > 0 ? 1 : 0,
        supplied: r.totalSuppliedUnits,
        auditedSupplied: r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0,
        moved: r.cumulativeMovedUnits,
        leftover: r.latestLeftoverQty ?? 0,
        stockOut: r.movementStatus === "STOCK_OUT_REORDER" ? 1 : 0,
        lowStock: r.movementStatus === "LOW_STOCK" ? 1 : 0,
        slowMoving: r.movementStatus === "SLOW_MOVING" ? 1 : 0,
        discrepancy: r.movementStatus === "COUNT_DISCREPANCY" ? 1 : 0,
        reorderUnits: r.suggestedReorderQty ?? 0,
        highestAlertStatus: r.movementStatus,
        netVal: r.netInvoicedValue,
        movedVal: r.estimatedMovedValue ?? 0,
        leftoverVal: r.estimatedLeftoverValue ?? 0,
        lastInvoice: r.lastInvoiceDate,
        lastAudit: r.latestAuditedAt,
        lastMr: r.latestAuditedByMr,
        latestNotes: r.latestNotes,
        skusPreview: [r.productName],
      });
    } else {
      c.totalSkus++;
      if (r.auditsCount > 0) c.auditedSkus++;
      c.supplied += r.totalSuppliedUnits;
      c.auditedSupplied += r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0;
      c.moved += r.cumulativeMovedUnits;
      c.leftover += r.latestLeftoverQty ?? 0;
      if (r.movementStatus === "STOCK_OUT_REORDER") c.stockOut++;
      if (r.movementStatus === "LOW_STOCK") c.lowStock++;
      if (r.movementStatus === "SLOW_MOVING") c.slowMoving++;
      if (r.movementStatus === "COUNT_DISCREPANCY") c.discrepancy++;
      c.reorderUnits += r.suggestedReorderQty ?? 0;
      if (MOVEMENT_STATUS_PRIORITY[r.movementStatus] < MOVEMENT_STATUS_PRIORITY[c.highestAlertStatus]) {
        c.highestAlertStatus = r.movementStatus;
      }
      c.netVal += r.netInvoicedValue;
      c.movedVal += r.estimatedMovedValue ?? 0;
      c.leftoverVal += r.estimatedLeftoverValue ?? 0;
      if (r.lastInvoiceDate && (!c.lastInvoice || r.lastInvoiceDate > c.lastInvoice)) {
        c.lastInvoice = r.lastInvoiceDate;
      }
      if (r.latestAuditedAt && (!c.lastAudit || r.latestAuditedAt > c.lastAudit)) {
        c.lastAudit = r.latestAuditedAt;
        c.lastMr = r.latestAuditedByMr;
        c.latestNotes = r.latestNotes ?? c.latestNotes;
      }
      if (c.skusPreview.length < 3 && !c.skusPreview.includes(r.productName)) {
        c.skusPreview.push(r.productName);
      }
    }
  }

  const summaries: ChemistMovementSummaryRow[] = [...chemistMap.values()].map((c) => ({
    chemistId: c.chemistId,
    chemistName: c.chemistName,
    chemistPhone: c.chemistPhone,
    chemistArea: c.chemistArea,
    territoryId: c.territoryId,
    territoryName: c.territoryName,
    region: c.region,
    totalInvoicedSkus: c.totalSkus,
    auditedSkusCount: c.auditedSkus,
    unauditedSkusCount: c.totalSkus - c.auditedSkus,
    totalSuppliedUnits: c.supplied,
    totalMovedUnits: c.moved,
    totalLatestLeftoverUnits: c.leftover,
    overallSellThroughPct:
      c.auditedSupplied > 0
        ? Math.min(100, round1((c.moved / c.auditedSupplied) * 100))
        : 0,
    stockOutSkusCount: c.stockOut,
    lowStockSkusCount: c.lowStock,
    slowMovingSkusCount: c.slowMoving,
    discrepancySkusCount: c.discrepancy,
    suggestedReorderUnits: c.reorderUnits,
    highestAlertStatus: c.highestAlertStatus,
    netInvoicedValue: round2(c.netVal),
    estimatedMovedValue: round2(c.movedVal),
    estimatedLeftoverValue: round2(c.leftoverVal),
    lastInvoiceDate: c.lastInvoice,
    lastAuditedAt: c.lastAudit,
    lastAuditedByMr: c.lastMr,
    latestNotes: c.latestNotes,
    skusPreview: c.skusPreview,
  }));

  return sortChemistSummaryRows(summaries, sortBy);
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function fmtInrCompact(n: number): string {
  const val = Math.round(Number(n) || 0);
  if (val >= 100000) return `₹${round1(val / 100000)}L`;
  if (val >= 1000) return `₹${round1(val / 1000)}K`;
  return `₹${val.toLocaleString("en-IN")}`;
}

export function normalizeChemistPhone(raw: string | null | undefined): string | null {
  const trimmed = String(raw || "").trim();
  if (!trimmed) return null;
  const digits = trimmed.replace(/\D/g, "");
  if (!digits) return null;
  if (digits === "9848011223" || /^(\d)\1{9}$/.test(digits.slice(-10))) return null;
  return trimmed;
}

/**
 * Pure computation engine for Admin Chemist Leftover & Item Movement Progress.
 * Uses only factual invoices + ChemistStockAudit observations — never fabricates sales.
 */
export function buildAdminChemistMovementOverview(params: {
  lines: RawMovementInvoiceLine[];
  audits: RawMovementAudit[];
  now?: Date;
  sortBy?: MovementSortKey;
}): AdminChemistMovementOverview {
  const now = params.now ?? new Date();
  const activeLines = params.lines.filter((l) => l.orderStatus !== "CANCELLED");

  // Group invoices by chemistId::productId
  const pairMap = new Map<
    string,
    {
      chemistId: string;
      chemistName: string;
      chemistPhone: string | null;
      chemistArea: string;
      territoryId: string | null;
      territoryName: string;
      region: string;
      productId: string;
      productName: string;
      sku: string;
      packSize: string | null;
      invoiceIds: Set<string>;
      billed: number;
      free: number;
      netValue: number;
      firstInvoiceAt: Date;
      lastInvoiceAt: Date;
      lastInvoiceNo: string;
      invoicesList: RawMovementInvoiceLine[];
    }
  >();

  for (const line of activeLines) {
    const key = `${line.chemistId}::${line.productId}`;
    const lineTotals = computeLineTotals({
      quantity: line.quantity,
      price: line.price,
      discountPct: line.discountPct,
      gstPct: line.gstPct,
    });
    const cur = pairMap.get(key);
    if (!cur) {
      pairMap.set(key, {
        chemistId: line.chemistId,
        chemistName: line.chemistName,
        chemistPhone: normalizeChemistPhone(line.chemistPhone),
        chemistArea: line.chemistArea || "—",
        territoryId: line.territoryId,
        territoryName: line.territoryName,
        region: line.region,
        productId: line.productId,
        productName: line.productName,
        sku: line.sku,
        packSize: line.packSize,
        invoiceIds: new Set([line.invoiceId]),
        billed: line.quantity,
        free: line.freeQty || 0,
        netValue: lineTotals.taxableValue,
        firstInvoiceAt: line.invoiceCreatedAt,
        lastInvoiceAt: line.invoiceCreatedAt,
        lastInvoiceNo: line.invoiceNo,
        invoicesList: [line],
      });
    } else {
      cur.invoiceIds.add(line.invoiceId);
      cur.billed += line.quantity;
      cur.free += line.freeQty || 0;
      cur.netValue += lineTotals.taxableValue;
      if (line.invoiceCreatedAt.getTime() < cur.firstInvoiceAt.getTime()) {
        cur.firstInvoiceAt = line.invoiceCreatedAt;
      }
      if (line.invoiceCreatedAt.getTime() >= cur.lastInvoiceAt.getTime()) {
        cur.lastInvoiceAt = line.invoiceCreatedAt;
        cur.lastInvoiceNo = line.invoiceNo;
      }
      if (!cur.chemistPhone && line.chemistPhone) {
        cur.chemistPhone = normalizeChemistPhone(line.chemistPhone);
      }
      cur.invoicesList.push(line);
    }
  }

  // Group audits chronologically by chemistId::productId
  const auditsByPair = new Map<string, RawMovementAudit[]>();
  for (const a of params.audits) {
    const key = `${a.chemistId}::${a.productId}`;
    if (!auditsByPair.has(key)) auditsByPair.set(key, []);
    auditsByPair.get(key)!.push(a);
  }
  for (const list of auditsByPair.values()) {
    list.sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime());
  }

  const items: ChemistProductMovementRow[] = [];

  for (const [key, pair] of pairMap.entries()) {
    const pairAudits = auditsByPair.get(key) ?? [];
    const totalSuppliedUnits = pair.billed + pair.free;
    const netInvoicedValue = round2(pair.netValue);
    const avgUnitValue =
      totalSuppliedUnits > 0 ? round2(netInvoicedValue / totalSuppliedUnits) : 0;

    const chronoInvoices = [...pair.invoicesList].sort(
      (a, b) => a.invoiceCreatedAt.getTime() - b.invoiceCreatedAt.getTime()
    );

    const timeline: MovementTimelineEvent[] = [];
    for (const inv of chronoInvoices) {
      const invTotals = computeLineTotals({
        quantity: inv.quantity,
        price: inv.price,
        discountPct: inv.discountPct,
        gstPct: inv.gstPct,
      });
      timeline.push({
        type: "INVOICE",
        timestamp: inv.invoiceCreatedAt.toISOString(),
        refLabel: inv.invoiceNo,
        actorName: "Invoice Dispatch",
        invoicedUnits: inv.quantity + (inv.freeQty || 0),
        freeUnits: inv.freeQty || 0,
        netValue: round2(invTotals.taxableValue),
        notes: inv.batchNo ? `Batch ${inv.batchNo}` : null,
      });
    }

    let prevAuditTimeMs = 0;
    let prevLeftoverForStep = 0;
    let lastRecentMoved: number | null = null;
    let lastStepDays = 1;

    for (const aud of pairAudits) {
      const audMs = aud.recordedAt.getTime();
      let inflowInWindow = 0;
      for (const inv of chronoInvoices) {
        const invMs = inv.invoiceCreatedAt.getTime();
        if (invMs > prevAuditTimeMs && invMs <= audMs) {
          inflowInWindow += inv.quantity + (inv.freeQty || 0);
        }
      }
      const movedStep = prevLeftoverForStep + inflowInWindow - aud.leftoverQty;
      lastRecentMoved = movedStep;
      const startRefMs = prevAuditTimeMs > 0 ? prevAuditTimeMs : pair.firstInvoiceAt.getTime();
      lastStepDays = Math.max(1, (audMs - startRefMs) / 86400000);

      timeline.push({
        type: "AUDIT",
        timestamp: aud.recordedAt.toISOString(),
        refLabel: `Counted: ${aud.leftoverQty} left`,
        actorName: aud.mrName,
        leftoverQty: aud.leftoverQty,
        movedSincePrev: movedStep,
        notes: aud.notes,
        visitId: aud.visitId,
      });

      prevAuditTimeMs = audMs;
      prevLeftoverForStep = aud.leftoverQty;
    }

    timeline.sort(
      (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
    );

    const latestAudit = pairAudits.length > 0 ? pairAudits[pairAudits.length - 1] : null;
    const prevAudit = pairAudits.length > 1 ? pairAudits[pairAudits.length - 2] : null;

    let invoicedToLatestAuditUnits = 0;
    let invoicedAfterLatestAuditUnits = totalSuppliedUnits;

    if (latestAudit) {
      const latestMs = latestAudit.recordedAt.getTime();
      let beforeOrAt = 0;
      let after = 0;
      for (const inv of chronoInvoices) {
        const u = inv.quantity + (inv.freeQty || 0);
        if (inv.invoiceCreatedAt.getTime() <= latestMs) beforeOrAt += u;
        else after += u;
      }
      invoicedToLatestAuditUnits = Math.max(beforeOrAt, latestAudit.invoicedQtyToDate);
      invoicedAfterLatestAuditUnits = Math.max(0, totalSuppliedUnits - invoicedToLatestAuditUnits);
      if (beforeOrAt >= latestAudit.invoicedQtyToDate) {
        invoicedToLatestAuditUnits = beforeOrAt;
        invoicedAfterLatestAuditUnits = after;
      }
    }

    const latestLeftoverQty = latestAudit ? latestAudit.leftoverQty : null;
    const isDiscrepancy =
      latestLeftoverQty !== null && latestLeftoverQty > invoicedToLatestAuditUnits;

    const cumulativeMovedUnits = latestAudit
      ? Math.max(0, invoicedToLatestAuditUnits - latestAudit.leftoverQty)
      : 0;

    const estimatedShelfUnits =
      latestAudit !== null
        ? latestAudit.leftoverQty + invoicedAfterLatestAuditUnits
        : totalSuppliedUnits;

    const sellThroughPct =
      latestAudit !== null && invoicedToLatestAuditUnits > 0
        ? Math.min(100, Math.max(0, round1((cumulativeMovedUnits / invoicedToLatestAuditUnits) * 100)))
        : null;

    let dailyMoveRate: number | null = null;
    let estimatedDaysLeft: number | null = null;
    if (latestAudit) {
      const spanDays = Math.max(
        1,
        (latestAudit.recordedAt.getTime() - pair.firstInvoiceAt.getTime()) / 86400000
      );
      if (cumulativeMovedUnits > 0) {
        dailyMoveRate = round2(cumulativeMovedUnits / spanDays);
        estimatedDaysLeft =
          estimatedShelfUnits > 0 && dailyMoveRate > 0
            ? Math.round(estimatedShelfUnits / dailyMoveRate)
            : 0;
      } else {
        dailyMoveRate = 0;
      }
    }

    const daysSinceFirstInvoice = Math.max(
      0,
      Math.floor((now.getTime() - pair.firstInvoiceAt.getTime()) / 86400000)
    );
    const daysSinceLastInvoice = Math.max(
      0,
      Math.floor((now.getTime() - pair.lastInvoiceAt.getTime()) / 86400000)
    );
    const daysSinceLastAudit = latestAudit
      ? Math.max(0, Math.floor((now.getTime() - latestAudit.recordedAt.getTime()) / 86400000))
      : null;

    let movementStatus: MovementStatus = "UNAUDITED";
    if (!latestAudit) {
      movementStatus = "UNAUDITED";
    } else if (isDiscrepancy) {
      movementStatus = "COUNT_DISCREPANCY";
    } else if (estimatedShelfUnits === 0) {
      movementStatus = "STOCK_OUT_REORDER";
    } else if (
      (sellThroughPct !== null && sellThroughPct >= 75) ||
      (estimatedDaysLeft !== null && estimatedDaysLeft <= 7)
    ) {
      movementStatus = "LOW_STOCK";
    } else if (sellThroughPct !== null && sellThroughPct >= 50) {
      movementStatus = "FAST_MOVING";
    } else if (
      ((sellThroughPct !== null && sellThroughPct < 20) ||
        (lastRecentMoved !== null && lastRecentMoved <= 0 && lastStepDays >= 7)) &&
      daysSinceFirstInvoice >= 14
    ) {
      movementStatus = "SLOW_MOVING";
    } else {
      movementStatus = "STEADY";
    }

    const estimatedMovedValue = round2(cumulativeMovedUnits * avgUnitValue);
    const estimatedLeftoverValue = round2(estimatedShelfUnits * avgUnitValue);

    const suggestedReorderQty =
      movementStatus === "STOCK_OUT_REORDER" || movementStatus === "LOW_STOCK"
        ? Math.max(
            5,
            Math.ceil((dailyMoveRate && dailyMoveRate > 0 ? dailyMoveRate : 0.5) * 30) -
              estimatedShelfUnits
          )
        : 0;

    let priorityReason = "";
    if (movementStatus === "COUNT_DISCREPANCY") {
      priorityReason = `Reported leftover (${latestLeftoverQty}) exceeds invoiced units (${invoicedToLatestAuditUnits}) — verify batch or credit note.`;
    } else if (movementStatus === "STOCK_OUT_REORDER") {
      priorityReason = `0 shelf units remaining (${dailyMoveRate ?? 0}/day sell-through) — suggest reordering ~${suggestedReorderQty} units.`;
    } else if (movementStatus === "LOW_STOCK") {
      priorityReason = `${sellThroughPct ?? 0}% sold through (${estimatedShelfUnits} left, ~${estimatedDaysLeft ?? 0}d cover) — prepare ~${suggestedReorderQty} units refill.`;
    } else if (movementStatus === "SLOW_MOVING") {
      priorityReason = `Slow velocity (${sellThroughPct ?? 0}% over ${daysSinceFirstInvoice}d) — ${fmtInrCompact(estimatedLeftoverValue)} sitting unsold on shelf.`;
    } else if (movementStatus === "UNAUDITED") {
      priorityReason = `Invoiced ${daysSinceLastInvoice}d ago (${totalSuppliedUnits} units) — MR leftover count still pending.`;
    } else if (movementStatus === "FAST_MOVING") {
      priorityReason = `Strong traction (${sellThroughPct ?? 0}% sold at ${dailyMoveRate ?? 0}/day, ~${estimatedDaysLeft ?? 0}d cover).`;
    } else {
      priorityReason = `Healthy balanced movement (${sellThroughPct ?? 0}% sold, ${estimatedShelfUnits} left on shelf).`;
    }

    items.push({
      key,
      chemistId: pair.chemistId,
      chemistName: pair.chemistName,
      chemistPhone: pair.chemistPhone,
      chemistArea: pair.chemistArea,
      territoryId: pair.territoryId,
      territoryName: pair.territoryName,
      region: pair.region,
      productId: pair.productId,
      productName: pair.productName,
      sku: pair.sku,
      packSize: pair.packSize,
      invoiceCount: pair.invoiceIds.size,
      totalInvoicedBilled: pair.billed,
      totalInvoicedFree: pair.free,
      totalSuppliedUnits,
      invoicedToLatestAuditUnits,
      invoicedAfterLatestAuditUnits,
      netInvoicedValue,
      avgUnitValue,
      estimatedMovedValue,
      estimatedLeftoverValue,
      firstInvoiceDate: pair.firstInvoiceAt.toISOString(),
      lastInvoiceDate: pair.lastInvoiceAt.toISOString(),
      lastInvoiceNo: pair.lastInvoiceNo,
      daysSinceFirstInvoice,
      daysSinceLastInvoice,
      daysSinceLastAudit,
      auditsCount: pairAudits.length,
      latestAuditId: latestAudit?.auditId ?? null,
      latestVisitId: latestAudit?.visitId ?? null,
      latestAuditedAt: latestAudit ? latestAudit.recordedAt.toISOString() : null,
      latestAuditedByMr: latestAudit?.mrName ?? null,
      latestNotes: latestAudit?.notes ?? null,
      previousLeftoverQty: prevAudit ? prevAudit.leftoverQty : latestAudit?.previousLeftoverQty ?? null,
      latestLeftoverQty,
      estimatedShelfUnits,
      cumulativeMovedUnits,
      recentMovedUnits: lastRecentMoved,
      dailyMoveRate,
      estimatedDaysLeft,
      suggestedReorderQty,
      sellThroughPct,
      movementStatus,
      priorityReason,
      timeline,
    });
  }

  const sortedItems = sortChemistMovementItems(items, params.sortBy ?? "LATEST_UPDATE");
  items.length = 0;
  items.push(...sortedItems);

  const pairLookup = new Map(items.map((r) => [r.key, r]));
  const recentAudits: RecentChemistAuditFeedItem[] = [...params.audits]
    .sort((a, b) => b.recordedAt.getTime() - a.recordedAt.getTime())
    .map((aud): RecentChemistAuditFeedItem | null => {
      const row = pairLookup.get(`${aud.chemistId}::${aud.productId}`);
      if (!row) return null;
      const movedUnits = Math.max(0, row.invoicedToLatestAuditUnits - aud.leftoverQty);
      return {
        auditId: aud.auditId,
        visitId: aud.visitId,
        chemistId: row.chemistId,
        chemistName: row.chemistName,
        chemistPhone: row.chemistPhone ?? null,
        territoryName: row.territoryName,
        productId: row.productId,
        productName: row.productName,
        sku: row.sku,
        leftoverQty: aud.leftoverQty,
        previousLeftoverQty: aud.previousLeftoverQty,
        totalSuppliedUnits: row.totalSuppliedUnits,
        movedUnits,
        sellThroughPct: row.sellThroughPct,
        movementStatus: row.movementStatus,
        mrName: aud.mrName,
        notes: aud.notes,
        recordedAt: aud.recordedAt.toISOString(),
      };
    })
    .filter((x): x is RecentChemistAuditFeedItem => Boolean(x))
    .slice(0, 30);

  // Per-chemist summary (shared grouping helper)
  const byChemist = groupItemsIntoChemistSummaries(items, params.sortBy ?? "LATEST_UPDATE");

  // Per-product summary
  const productMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      sku: string;
      packSize: string | null;
      chemists: Set<string>;
      auditedChemists: Set<string>;
      supplied: number;
      auditedSupplied: number;
      moved: number;
      leftover: number;
      stockOut: number;
      lowStock: number;
      netVal: number;
      movedVal: number;
      leftoverVal: number;
      reorderUnits: number;
      lastAudit: string | null;
      lastMr: string | null;
    }
  >();

  for (const r of items) {
    const p = productMap.get(r.productId);
    if (!p) {
      productMap.set(r.productId, {
        productId: r.productId,
        productName: r.productName,
        sku: r.sku,
        packSize: r.packSize,
        chemists: new Set([r.chemistId]),
        auditedChemists: r.auditsCount > 0 ? new Set([r.chemistId]) : new Set(),
        supplied: r.totalSuppliedUnits,
        auditedSupplied: r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0,
        moved: r.cumulativeMovedUnits,
        leftover: r.latestLeftoverQty ?? 0,
        stockOut: r.movementStatus === "STOCK_OUT_REORDER" ? 1 : 0,
        lowStock: r.movementStatus === "LOW_STOCK" ? 1 : 0,
        netVal: r.netInvoicedValue,
        movedVal: r.estimatedMovedValue ?? 0,
        leftoverVal: r.estimatedLeftoverValue ?? 0,
        reorderUnits: r.suggestedReorderQty ?? 0,
        lastAudit: r.latestAuditedAt,
        lastMr: r.latestAuditedByMr,
      });
    } else {
      p.chemists.add(r.chemistId);
      if (r.auditsCount > 0) p.auditedChemists.add(r.chemistId);
      p.supplied += r.totalSuppliedUnits;
      p.auditedSupplied += r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0;
      p.moved += r.cumulativeMovedUnits;
      p.leftover += r.latestLeftoverQty ?? 0;
      if (r.movementStatus === "STOCK_OUT_REORDER") p.stockOut++;
      if (r.movementStatus === "LOW_STOCK") p.lowStock++;
      p.netVal += r.netInvoicedValue;
      p.movedVal += r.estimatedMovedValue ?? 0;
      p.leftoverVal += r.estimatedLeftoverValue ?? 0;
      p.reorderUnits += r.suggestedReorderQty ?? 0;
      if (r.latestAuditedAt && (!p.lastAudit || r.latestAuditedAt > p.lastAudit)) {
        p.lastAudit = r.latestAuditedAt;
        p.lastMr = r.latestAuditedByMr;
      }
    }
  }

  const byProduct: ProductMovementSummaryRow[] = [...productMap.values()]
    .map((p) => ({
      productId: p.productId,
      productName: p.productName,
      sku: p.sku,
      packSize: p.packSize,
      invoicedChemistsCount: p.chemists.size,
      auditedChemistsCount: p.auditedChemists.size,
      totalSuppliedUnits: p.supplied,
      totalMovedUnits: p.moved,
      totalLatestLeftoverUnits: p.leftover,
      overallSellThroughPct:
        p.auditedSupplied > 0
          ? Math.min(100, round1((p.moved / p.auditedSupplied) * 100))
          : 0,
      stockOutChemistsCount: p.stockOut,
      lowStockChemistsCount: p.lowStock,
      netInvoicedValue: round2(p.netVal),
      estimatedMovedValue: round2(p.movedVal),
      estimatedLeftoverValue: round2(p.leftoverVal),
      suggestedReorderUnits: p.reorderUnits,
      lastAuditedAt: p.lastAudit,
      lastAuditedByMr: p.lastMr,
    }))
    .sort(
      (a, b) =>
        isoMs(b.lastAuditedAt) - isoMs(a.lastAuditedAt) ||
        b.totalMovedUnits - a.totalMovedUnits ||
        b.totalSuppliedUnits - a.totalSuppliedUnits
    );

  // Per-territory summary
  const territoryMap = new Map<
    string,
    {
      territoryId: string | null;
      territoryName: string;
      region: string;
      chemists: Set<string>;
      pairs: number;
      auditedPairs: number;
      supplied: number;
      auditedSupplied: number;
      moved: number;
      leftover: number;
      netVal: number;
      movedVal: number;
      leftoverVal: number;
      stockOut: number;
      lowStock: number;
      slowMoving: number;
      discrepancy: number;
    }
  >();

  for (const r of items) {
    const tKey = r.territoryId || r.territoryName;
    const t = territoryMap.get(tKey);
    if (!t) {
      territoryMap.set(tKey, {
        territoryId: r.territoryId,
        territoryName: r.territoryName,
        region: r.region,
        chemists: new Set([r.chemistId]),
        pairs: 1,
        auditedPairs: r.auditsCount > 0 ? 1 : 0,
        supplied: r.totalSuppliedUnits,
        auditedSupplied: r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0,
        moved: r.cumulativeMovedUnits,
        leftover: r.latestLeftoverQty ?? 0,
        netVal: r.netInvoicedValue,
        movedVal: r.estimatedMovedValue ?? 0,
        leftoverVal: r.estimatedLeftoverValue ?? 0,
        stockOut: r.movementStatus === "STOCK_OUT_REORDER" ? 1 : 0,
        lowStock: r.movementStatus === "LOW_STOCK" ? 1 : 0,
        slowMoving: r.movementStatus === "SLOW_MOVING" ? 1 : 0,
        discrepancy: r.movementStatus === "COUNT_DISCREPANCY" ? 1 : 0,
      });
    } else {
      t.chemists.add(r.chemistId);
      t.pairs++;
      if (r.auditsCount > 0) t.auditedPairs++;
      t.supplied += r.totalSuppliedUnits;
      t.auditedSupplied += r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0;
      t.moved += r.cumulativeMovedUnits;
      t.leftover += r.latestLeftoverQty ?? 0;
      t.netVal += r.netInvoicedValue;
      t.movedVal += r.estimatedMovedValue ?? 0;
      t.leftoverVal += r.estimatedLeftoverValue ?? 0;
      if (r.movementStatus === "STOCK_OUT_REORDER") t.stockOut++;
      if (r.movementStatus === "LOW_STOCK") t.lowStock++;
      if (r.movementStatus === "SLOW_MOVING") t.slowMoving++;
      if (r.movementStatus === "COUNT_DISCREPANCY") t.discrepancy++;
    }
  }

  const byTerritory: TerritoryMovementSummaryRow[] = [...territoryMap.values()]
    .map((t) => ({
      territoryId: t.territoryId,
      territoryName: t.territoryName,
      region: t.region,
      chemistsCount: t.chemists.size,
      invoicedPairsCount: t.pairs,
      auditedPairsCount: t.auditedPairs,
      unauditedPairsCount: t.pairs - t.auditedPairs,
      auditCoveragePct: t.pairs > 0 ? round1((t.auditedPairs / t.pairs) * 100) : 0,
      totalSuppliedUnits: t.supplied,
      totalMovedUnits: t.moved,
      totalLatestLeftoverUnits: t.leftover,
      overallSellThroughPct:
        t.auditedSupplied > 0
          ? Math.min(100, round1((t.moved / t.auditedSupplied) * 100))
          : 0,
      netInvoicedValue: round2(t.netVal),
      estimatedMovedValue: round2(t.movedVal),
      estimatedLeftoverValue: round2(t.leftoverVal),
      stockOutReorderCount: t.stockOut,
      lowStockCount: t.lowStock,
      slowMovingCount: t.slowMoving,
      discrepancyCount: t.discrepancy,
    }))
    .sort((a, b) => b.netInvoicedValue - a.netInvoicedValue || b.overallSellThroughPct - a.overallSellThroughPct);

  const auditedPairsList = items.filter((i) => i.auditsCount > 0);
  const totalSuppliedUnits = items.reduce((s, i) => s + i.totalSuppliedUnits, 0);
  const auditedSuppliedTotal = auditedPairsList.reduce(
    (s, i) => s + i.invoicedToLatestAuditUnits,
    0
  );
  const totalMovedUnits = auditedPairsList.reduce((s, i) => s + i.cumulativeMovedUnits, 0);
  const totalLatestLeftoverUnits = auditedPairsList.reduce(
    (s, i) => s + (i.latestLeftoverQty ?? 0),
    0
  );
  const totalInvoicedValue = round2(items.reduce((s, i) => s + i.netInvoicedValue, 0));
  const estimatedMovedValueTotal = round2(items.reduce((s, i) => s + (i.estimatedMovedValue ?? 0), 0));
  const estimatedLeftoverValueTotal = round2(items.reduce((s, i) => s + (i.estimatedLeftoverValue ?? 0), 0));
  const slowMovingRows = items.filter((i) => i.movementStatus === "SLOW_MOVING");
  const slowMovingCapitalValue = round2(
    slowMovingRows.reduce((s, i) => s + (i.estimatedLeftoverValue ?? 0), 0)
  );
  const staleAuditCount = items.filter(
    (i) => i.daysSinceLastAudit !== null && i.daysSinceLastAudit !== undefined && i.daysSinceLastAudit >= 15
  ).length;
  const suggestedTotalReorderUnits = items.reduce((s, i) => s + (i.suggestedReorderQty ?? 0), 0);
  const stockOutReorderCount = items.filter((i) => i.movementStatus === "STOCK_OUT_REORDER").length;
  const lowStockCount = items.filter((i) => i.movementStatus === "LOW_STOCK").length;
  const discrepancyCount = items.filter((i) => i.movementStatus === "COUNT_DISCREPANCY").length;
  const unauditedPairs = items.length - auditedPairsList.length;
  const auditCoveragePct =
    items.length > 0 ? round1((auditedPairsList.length / items.length) * 100) : 0;
  const overallSellThroughPct =
    auditedSuppliedTotal > 0 ? Math.min(100, round1((totalMovedUnits / auditedSuppliedTotal) * 100)) : 0;

  const oldestUnauditedDays = items
    .filter((i) => i.movementStatus === "UNAUDITED")
    .reduce((maxD, i) => Math.max(maxD, i.daysSinceFirstInvoice ?? 0), 0);

  const topTerritoryName =
    byTerritory.length > 0
      ? [...byTerritory].sort((a, b) => b.overallSellThroughPct - a.overallSellThroughPct || b.estimatedMovedValue - a.estimatedMovedValue)[0].territoryName
      : null;

  const laggingAuditTerritoryName =
    byTerritory.length > 0
      ? [...byTerritory].sort((a, b) => b.unauditedPairsCount - a.unauditedPairsCount || a.auditCoveragePct - b.auditCoveragePct)[0]
          .unauditedPairsCount > 0
        ? [...byTerritory].sort((a, b) => b.unauditedPairsCount - a.unauditedPairsCount || a.auditCoveragePct - b.auditCoveragePct)[0]
            .territoryName
        : null
      : null;

  const headlineBullets: string[] = [];
  headlineBullets.push(
    `${auditedPairsList.length}/${items.length} invoiced chemist-SKU pairs audited (${auditCoveragePct}% coverage); ${fmtInrCompact(estimatedMovedValueTotal)} realized movement vs ${fmtInrCompact(estimatedLeftoverValueTotal)} sitting in chemist stock.`
  );
  if (stockOutReorderCount + lowStockCount > 0) {
    headlineBullets.push(
      `${stockOutReorderCount} stocked-out & ${lowStockCount} low-stock chemist lines ready for refill (~${suggestedTotalReorderUnits.toLocaleString("en-IN")} suggested reorder units).`
    );
  }
  if (slowMovingRows.length > 0) {
    headlineBullets.push(
      `${slowMovingRows.length} slow-moving lines hold ${fmtInrCompact(slowMovingCapitalValue)} on shelves (>=14d, <20% sell-through) — push doctor detailing or scheme support.`
    );
  }
  if (unauditedPairs > 0) {
    headlineBullets.push(
      `${unauditedPairs} invoiced lines still lack MR leftover verification (oldest invoiced ${oldestUnauditedDays}d ago${laggingAuditTerritoryName ? `, highest blind spot in ${laggingAuditTerritoryName}` : ""}).`
    );
  }
  if (discrepancyCount > 0) {
    headlineBullets.push(
      `${discrepancyCount} audit(s) show leftover > invoiced-to-date count and require immediate Admin review.`
    );
  }

  return {
    generatedAt: now.toISOString(),
    kpis: {
      totalInvoicedPairs: items.length,
      auditedPairs: auditedPairsList.length,
      unauditedPairs,
      auditCoveragePct,
      totalChemistsInvoiced: byChemist.length,
      totalSuppliedUnits,
      totalMovedUnits,
      totalLatestLeftoverUnits,
      overallSellThroughPct,
      stockOutReorderCount,
      lowStockCount,
      discrepancyCount,
      totalInvoicedValue,
      estimatedMovedValueTotal,
      estimatedLeftoverValueTotal,
      slowMovingCount: slowMovingRows.length,
      staleAuditCount,
      suggestedTotalReorderUnits,
    },
    insights: {
      slowMovingCapitalValue,
      oldestUnauditedDays,
      topTerritoryName,
      laggingAuditTerritoryName,
      headlineBullets,
    },
    recentAudits,
    items,
    byChemist,
    byProduct,
    byTerritory,
  };
}
