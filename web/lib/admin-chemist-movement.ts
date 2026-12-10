import { computeLineTotals } from "@/lib/gst";

export type MovementStatus =
  | "STOCK_OUT_REORDER"
  | "LOW_STOCK"
  | "FAST_MOVING"
  | "SLOW_MOVING"
  | "STEADY"
  | "UNAUDITED"
  | "COUNT_DISCREPANCY";

export interface RawMovementInvoiceLine {
  invoiceId: string;
  invoiceNo: string;
  invoiceCreatedAt: Date;
  orderStatus: string;
  chemistId: string;
  chemistName: string;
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
  firstInvoiceDate: string;
  lastInvoiceDate: string;
  lastInvoiceNo: string;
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
  sellThroughPct: number | null;
  movementStatus: MovementStatus;
  timeline: MovementTimelineEvent[];
}

export interface ChemistMovementSummaryRow {
  chemistId: string;
  chemistName: string;
  chemistArea: string;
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
  discrepancySkusCount: number;
  netInvoicedValue: number;
  lastInvoiceDate: string | null;
  lastAuditedAt: string | null;
  lastAuditedByMr: string | null;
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
  };
  items: ChemistProductMovementRow[];
  byChemist: ChemistMovementSummaryRow[];
  byProduct: ProductMovementSummaryRow[];
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/**
 * Pure computation engine for Admin Chemist Leftover & Item Movement Progress.
 * Uses only factual invoices + ChemistStockAudit observations — never fabricates sales.
 */
export function buildAdminChemistMovementOverview(params: {
  lines: RawMovementInvoiceLine[];
  audits: RawMovementAudit[];
  now?: Date;
}): AdminChemistMovementOverview {
  const now = params.now ?? new Date();
  const activeLines = params.lines.filter((l) => l.orderStatus !== "CANCELLED");

  // Group invoices by chemistId::productId
  const pairMap = new Map<
    string,
    {
      chemistId: string;
      chemistName: string;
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

    // Annotate each audit step cleanly with exact inflow & movement since prior audit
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
      // Fallback safely if audit was recorded with an invoice snapshot equal to or exceeding timestamps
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

    // Velocity calculation across cumulative invoiced-to-audit window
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
      ((sellThroughPct !== null && sellThroughPct < 20) || (lastRecentMoved !== null && lastRecentMoved <= 0 && lastStepDays >= 7)) &&
      daysSinceFirstInvoice >= 14
    ) {
      movementStatus = "SLOW_MOVING";
    } else {
      movementStatus = "STEADY";
    }

    items.push({
      key,
      chemistId: pair.chemistId,
      chemistName: pair.chemistName,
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
      netInvoicedValue: round2(pair.netValue),
      firstInvoiceDate: pair.firstInvoiceAt.toISOString(),
      lastInvoiceDate: pair.lastInvoiceAt.toISOString(),
      lastInvoiceNo: pair.lastInvoiceNo,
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
      sellThroughPct,
      movementStatus,
      timeline,
    });
  }

  // Sort urgent reorder / high sell-through first, then audited recency
  const statusPriority: Record<MovementStatus, number> = {
    COUNT_DISCREPANCY: 1,
    STOCK_OUT_REORDER: 2,
    LOW_STOCK: 3,
    FAST_MOVING: 4,
    STEADY: 5,
    SLOW_MOVING: 6,
    UNAUDITED: 7,
  };
  items.sort(
    (a, b) =>
      statusPriority[a.movementStatus] - statusPriority[b.movementStatus] ||
      b.totalSuppliedUnits - a.totalSuppliedUnits ||
      a.chemistName.localeCompare(b.chemistName)
  );

  // Chemist rollup
  const chemistMap = new Map<
    string,
    {
      chemistId: string;
      chemistName: string;
      chemistArea: string;
      territoryName: string;
      region: string;
      skus: number;
      auditedSkus: number;
      unauditedSkus: number;
      suppliedUnits: number;
      auditedSuppliedUnits: number;
      movedUnits: number;
      latestLeftover: number;
      stockOut: number;
      lowStock: number;
      discrepancies: number;
      netVal: number;
      lastInvoice: string | null;
      lastAudit: string | null;
      lastMr: string | null;
    }
  >();

  for (const r of items) {
    const c = chemistMap.get(r.chemistId);
    if (!c) {
      chemistMap.set(r.chemistId, {
        chemistId: r.chemistId,
        chemistName: r.chemistName,
        chemistArea: r.chemistArea,
        territoryName: r.territoryName,
        region: r.region,
        skus: 1,
        auditedSkus: r.auditsCount > 0 ? 1 : 0,
        unauditedSkus: r.auditsCount === 0 ? 1 : 0,
        suppliedUnits: r.totalSuppliedUnits,
        auditedSuppliedUnits: r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0,
        movedUnits: r.cumulativeMovedUnits,
        latestLeftover: r.latestLeftoverQty ?? 0,
        stockOut: r.movementStatus === "STOCK_OUT_REORDER" ? 1 : 0,
        lowStock: r.movementStatus === "LOW_STOCK" ? 1 : 0,
        discrepancies: r.movementStatus === "COUNT_DISCREPANCY" ? 1 : 0,
        netVal: r.netInvoicedValue,
        lastInvoice: r.lastInvoiceDate,
        lastAudit: r.latestAuditedAt,
        lastMr: r.latestAuditedByMr,
      });
    } else {
      c.skus++;
      if (r.auditsCount > 0) c.auditedSkus++;
      else c.unauditedSkus++;
      c.suppliedUnits += r.totalSuppliedUnits;
      c.auditedSuppliedUnits += r.auditsCount > 0 ? r.invoicedToLatestAuditUnits : 0;
      c.movedUnits += r.cumulativeMovedUnits;
      c.latestLeftover += r.latestLeftoverQty ?? 0;
      if (r.movementStatus === "STOCK_OUT_REORDER") c.stockOut++;
      if (r.movementStatus === "LOW_STOCK") c.lowStock++;
      if (r.movementStatus === "COUNT_DISCREPANCY") c.discrepancies++;
      c.netVal += r.netInvoicedValue;
      if (!c.lastInvoice || r.lastInvoiceDate > c.lastInvoice) c.lastInvoice = r.lastInvoiceDate;
      if (r.latestAuditedAt && (!c.lastAudit || r.latestAuditedAt > c.lastAudit)) {
        c.lastAudit = r.latestAuditedAt;
        c.lastMr = r.latestAuditedByMr;
      }
    }
  }

  const byChemist: ChemistMovementSummaryRow[] = [...chemistMap.values()]
    .map((c) => ({
      chemistId: c.chemistId,
      chemistName: c.chemistName,
      chemistArea: c.chemistArea,
      territoryName: c.territoryName,
      region: c.region,
      totalInvoicedSkus: c.skus,
      auditedSkusCount: c.auditedSkus,
      unauditedSkusCount: c.unauditedSkus,
      totalSuppliedUnits: c.suppliedUnits,
      totalMovedUnits: c.movedUnits,
      totalLatestLeftoverUnits: c.latestLeftover,
      overallSellThroughPct:
        c.auditedSuppliedUnits > 0
          ? Math.min(100, round1((c.movedUnits / c.auditedSuppliedUnits) * 100))
          : 0,
      stockOutSkusCount: c.stockOut,
      lowStockSkusCount: c.lowStock,
      discrepancySkusCount: c.discrepancies,
      netInvoicedValue: round2(c.netVal),
      lastInvoiceDate: c.lastInvoice,
      lastAuditedAt: c.lastAudit,
      lastAuditedByMr: c.lastMr,
    }))
    .sort((a, b) => b.totalSuppliedUnits - a.totalSuppliedUnits);

  // Product rollup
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
    }))
    .sort((a, b) => b.totalMovedUnits - a.totalMovedUnits || b.totalSuppliedUnits - a.totalSuppliedUnits);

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

  return {
    generatedAt: now.toISOString(),
    kpis: {
      totalInvoicedPairs: items.length,
      auditedPairs: auditedPairsList.length,
      unauditedPairs: items.length - auditedPairsList.length,
      auditCoveragePct:
        items.length > 0 ? round1((auditedPairsList.length / items.length) * 100) : 0,
      totalChemistsInvoiced: byChemist.length,
      totalSuppliedUnits,
      totalMovedUnits,
      totalLatestLeftoverUnits,
      overallSellThroughPct:
        auditedSuppliedTotal > 0
          ? Math.min(100, round1((totalMovedUnits / auditedSuppliedTotal) * 100))
          : 0,
      stockOutReorderCount: items.filter((i) => i.movementStatus === "STOCK_OUT_REORDER").length,
      lowStockCount: items.filter((i) => i.movementStatus === "LOW_STOCK").length,
      discrepancyCount: items.filter((i) => i.movementStatus === "COUNT_DISCREPANCY").length,
      totalInvoicedValue: round2(items.reduce((s, i) => s + i.netInvoicedValue, 0)),
    },
    items,
    byChemist,
    byProduct,
  };
}
