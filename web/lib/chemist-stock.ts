/**
 * Pure domain logic for Compulsory Chemist Leftover Medicine Stock Audits.
 * Applies strictly when visiting a Chemist who has >= 1 non-cancelled Invoice,
 * and strictly for distinct products invoiced to that chemist.
 */

export interface RawInvoicedLine {
  invoiceId: string;
  invoiceNo: string;
  invoiceCreatedAt: Date;
  orderStatus: string;
  productId: string;
  productName: string;
  sku: string;
  packSize: string | null;
  quantity: number;
  freeQty: number;
  batchNo: string | null;
  expDate: Date | null;
}

export interface RawPriorAudit {
  productId: string;
  leftoverQty: number;
  recordedAt: Date;
}

export interface InvoicedChemistMedicine {
  productId: string;
  productName: string;
  sku: string;
  packSize: string | null;
  totalInvoicedBilledQty: number;
  totalInvoicedFreeQty: number;
  totalInvoicedUnits: number;
  invoiceCount: number;
  lastInvoiceNo: string;
  lastInvoiceDate: string;
  lastBatchNo: string | null;
  lastExpDate: string | null;
  previousLeftoverQty: number | null;
  previousCountedAt: string | null;
  invoicedSinceLastAudit: number;
}

export interface InvoicedChemistStockContext {
  chemistId: string;
  chemistName: string | null;
  hasInvoices: boolean;
  requiresLeftoverCount: boolean;
  invoiceCount: number;
  latestInvoiceNo: string | null;
  latestInvoiceDate: string | null;
  items: InvoicedChemistMedicine[];
}

export interface LeftoverStockSubmissionItem {
  productId: string;
  leftoverQty: number;
  notes?: string;
}

export interface ValidatedLeftoverAuditEntry {
  productId: string;
  leftoverQty: number;
  invoicedQtyToDate: number;
  previousLeftoverQty: number | null;
  notes: string | null;
}

export type LeftoverValidationResult =
  | { valid: true; entries: ValidatedLeftoverAuditEntry[] }
  | {
      valid: false;
      message: string;
      missingProductIds: string[];
      missingProductNames: string[];
    };

export function aggregateInvoicedMedicines(params: {
  chemistId: string;
  chemistName: string | null;
  lines: RawInvoicedLine[];
  priorAudits: RawPriorAudit[];
}): InvoicedChemistStockContext {
  const activeLines = params.lines.filter((l) => l.orderStatus !== "CANCELLED");

  if (activeLines.length === 0) {
    return {
      chemistId: params.chemistId,
      chemistName: params.chemistName,
      hasInvoices: false,
      requiresLeftoverCount: false,
      invoiceCount: 0,
      latestInvoiceNo: null,
      latestInvoiceDate: null,
      items: [],
    };
  }

  // Latest prior leftover audit per product
  const latestAuditByProduct = new Map<string, RawPriorAudit>();
  for (const audit of params.priorAudits) {
    const existing = latestAuditByProduct.get(audit.productId);
    if (!existing || audit.recordedAt.getTime() > existing.recordedAt.getTime()) {
      latestAuditByProduct.set(audit.productId, audit);
    }
  }

  const allInvoiceIds = new Set<string>();
  let latestInvNo: string | null = null;
  let latestInvAt: Date | null = null;

  const byProduct = new Map<
    string,
    {
      productId: string;
      productName: string;
      sku: string;
      packSize: string | null;
      billed: number;
      free: number;
      invoiceIds: Set<string>;
      lastInvoiceNo: string;
      lastInvoiceAt: Date;
      lastBatchNo: string | null;
      lastExpDate: Date | null;
      invoicedAfterAudit: number;
    }
  >();

  // Sort chronological asc so lastInvoice / lastBatch accurately reflect latest dispatch
  const chrono = [...activeLines].sort(
    (a, b) => a.invoiceCreatedAt.getTime() - b.invoiceCreatedAt.getTime()
  );

  for (const line of chrono) {
    allInvoiceIds.add(line.invoiceId);
    if (!latestInvAt || line.invoiceCreatedAt.getTime() >= latestInvAt.getTime()) {
      latestInvAt = line.invoiceCreatedAt;
      latestInvNo = line.invoiceNo;
    }

    const totalUnits = line.quantity + (line.freeQty || 0);
    const prior = latestAuditByProduct.get(line.productId);
    const isAfterPriorAudit = !prior || line.invoiceCreatedAt.getTime() > prior.recordedAt.getTime();

    const cur = byProduct.get(line.productId);
    if (!cur) {
      byProduct.set(line.productId, {
        productId: line.productId,
        productName: line.productName,
        sku: line.sku,
        packSize: line.packSize,
        billed: line.quantity,
        free: line.freeQty || 0,
        invoiceIds: new Set([line.invoiceId]),
        lastInvoiceNo: line.invoiceNo,
        lastInvoiceAt: line.invoiceCreatedAt,
        lastBatchNo: line.batchNo,
        lastExpDate: line.expDate,
        invoicedAfterAudit: isAfterPriorAudit ? totalUnits : 0,
      });
    } else {
      cur.billed += line.quantity;
      cur.free += line.freeQty || 0;
      cur.invoiceIds.add(line.invoiceId);
      cur.lastInvoiceNo = line.invoiceNo;
      cur.lastInvoiceAt = line.invoiceCreatedAt;
      if (line.batchNo) cur.lastBatchNo = line.batchNo;
      if (line.expDate) cur.lastExpDate = line.expDate;
      if (isAfterPriorAudit) cur.invoicedAfterAudit += totalUnits;
    }
  }

  const items: InvoicedChemistMedicine[] = [...byProduct.values()]
    .map((p) => {
      const prior = latestAuditByProduct.get(p.productId) ?? null;
      return {
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        packSize: p.packSize,
        totalInvoicedBilledQty: p.billed,
        totalInvoicedFreeQty: p.free,
        totalInvoicedUnits: p.billed + p.free,
        invoiceCount: p.invoiceIds.size,
        lastInvoiceNo: p.lastInvoiceNo,
        lastInvoiceDate: p.lastInvoiceAt.toISOString(),
        lastBatchNo: p.lastBatchNo,
        lastExpDate: p.lastExpDate ? p.lastExpDate.toISOString().slice(0, 10) : null,
        previousLeftoverQty: prior ? prior.leftoverQty : null,
        previousCountedAt: prior ? prior.recordedAt.toISOString() : null,
        invoicedSinceLastAudit: p.invoicedAfterAudit,
      };
    })
    .sort(
      (a, b) =>
        new Date(b.lastInvoiceDate).getTime() - new Date(a.lastInvoiceDate).getTime() ||
        a.productName.localeCompare(b.productName)
    );

  return {
    chemistId: params.chemistId,
    chemistName: params.chemistName,
    hasInvoices: items.length > 0,
    requiresLeftoverCount: items.length > 0,
    invoiceCount: allInvoiceIds.size,
    latestInvoiceNo: latestInvNo,
    latestInvoiceDate: latestInvAt ? latestInvAt.toISOString() : null,
    items,
  };
}

export interface LeftoverQuantityCheck {
  valid: boolean;
  maxExpectedShelf: number;
  estimatedMovedTotal: number;
  movedSinceLastAudit: number | null;
  exceedsExpectedStep: boolean;
  exceedsTotalInvoiced: boolean;
  warningMessage: string | null;
}

/**
 * Evaluates a physical leftover count against cumulative invoiced quantity
 * and prior audit shelf balance to flag potential typos or excess discrepancies.
 */
export function evaluateLeftoverQuantityCheck(
  item: Pick<
    InvoicedChemistMedicine,
    "totalInvoicedUnits" | "previousLeftoverQty" | "invoicedSinceLastAudit"
  >,
  leftoverQty: number
): LeftoverQuantityCheck {
  if (!Number.isInteger(leftoverQty) || leftoverQty < 0 || leftoverQty > 100000) {
    return {
      valid: false,
      maxExpectedShelf: item.totalInvoicedUnits,
      estimatedMovedTotal: 0,
      movedSinceLastAudit: null,
      exceedsExpectedStep: false,
      exceedsTotalInvoiced: false,
      warningMessage: "Enter a non-negative whole number (0 or higher).",
    };
  }

  const maxExpectedShelf =
    item.previousLeftoverQty !== null
      ? item.previousLeftoverQty + item.invoicedSinceLastAudit
      : item.totalInvoicedUnits;
  const exceedsTotalInvoiced = leftoverQty > item.totalInvoicedUnits;
  const exceedsExpectedStep =
    item.previousLeftoverQty !== null && leftoverQty > maxExpectedShelf;
  const estimatedMovedTotal = Math.max(0, item.totalInvoicedUnits - leftoverQty);
  const movedSinceLastAudit =
    item.previousLeftoverQty !== null
      ? item.previousLeftoverQty + item.invoicedSinceLastAudit - leftoverQty
      : null;

  let warningMessage: string | null = null;
  if (exceedsExpectedStep) {
    warningMessage = `Entered ${leftoverQty} exceeds expected shelf max ${maxExpectedShelf} (Prev ${item.previousLeftoverQty} + ${item.invoicedSinceLastAudit} new invoiced). Fix typo or add verification note.`;
  } else if (exceedsTotalInvoiced) {
    warningMessage = `Entered ${leftoverQty} exceeds total invoiced ${item.totalInvoicedUnits}. Fix typo or add verification note.`;
  }

  return {
    valid: true,
    maxExpectedShelf,
    estimatedMovedTotal,
    movedSinceLastAudit,
    exceedsExpectedStep,
    exceedsTotalInvoiced,
    warningMessage,
  };
}

export function validateCompulsoryLeftoverCounts(params: {
  isChemistVisit: boolean;
  requiredItems: InvoicedChemistMedicine[];
  submittedItems: LeftoverStockSubmissionItem[];
}): LeftoverValidationResult {
  if (!params.isChemistVisit || params.requiredItems.length === 0) {
    return { valid: true, entries: [] };
  }

  const requiredMap = new Map(params.requiredItems.map((i) => [i.productId, i]));
  const submittedMap = new Map<string, LeftoverStockSubmissionItem>();

  for (const sub of params.submittedItems) {
    if (!requiredMap.has(sub.productId)) {
      // Only products actually invoiced to this chemist are recorded
      continue;
    }
    if (submittedMap.has(sub.productId)) {
      const prod = requiredMap.get(sub.productId)!;
      return {
        valid: false,
        message: `Duplicate leftover stock count entry for invoiced medicine: ${prod.productName}.`,
        missingProductIds: [],
        missingProductNames: [],
      };
    }
    if (
      typeof sub.leftoverQty !== "number" ||
      !Number.isInteger(sub.leftoverQty) ||
      sub.leftoverQty < 0 ||
      sub.leftoverQty > 100000
    ) {
      const prod = requiredMap.get(sub.productId)!;
      return {
        valid: false,
        message: `Leftover exact count for "${prod.productName}" must be a non-negative whole number (0 or higher).`,
        missingProductIds: [sub.productId],
        missingProductNames: [prod.productName],
      };
    }
    submittedMap.set(sub.productId, sub);
  }

  const missing = params.requiredItems.filter((req) => !submittedMap.has(req.productId));
  if (missing.length > 0) {
    const names = missing.map((m) => m.productName);
    const preview = names.slice(0, 4).join(", ");
    const suffix = names.length > 4 ? ` (+${names.length - 4} more)` : "";
    return {
      valid: false,
      message: `Compulsory leftover medicine count missing for invoiced chemist (${missing.length} of ${params.requiredItems.length} medicine(s) uncounted: ${preview}${suffix}).`,
      missingProductIds: missing.map((m) => m.productId),
      missingProductNames: names,
    };
  }

  const entries: ValidatedLeftoverAuditEntry[] = [];
  for (const req of params.requiredItems) {
    const sub = submittedMap.get(req.productId)!;
    const cleanNote = sub.notes?.trim() ? sub.notes.trim().slice(0, 300) : null;
    const qtyCheck = evaluateLeftoverQuantityCheck(req, sub.leftoverQty);
    if ((qtyCheck.exceedsTotalInvoiced || qtyCheck.exceedsExpectedStep) && !cleanNote) {
      return {
        valid: false,
        message: `Quantity check failed for "${req.productName}": entered ${sub.leftoverQty} exceeds ${
          req.previousLeftoverQty !== null
            ? `expected shelf ceiling ${qtyCheck.maxExpectedShelf} (Prev ${req.previousLeftoverQty} + ${req.invoicedSinceLastAudit} new invoiced)`
            : `total invoiced ${req.totalInvoicedUnits}`
        }. Fix the count or enter a brief verification note.`,
        missingProductIds: [req.productId],
        missingProductNames: [req.productName],
      };
    }
    entries.push({
      productId: req.productId,
      leftoverQty: sub.leftoverQty,
      invoicedQtyToDate: req.totalInvoicedUnits,
      previousLeftoverQty: req.previousLeftoverQty,
      notes: cleanNote,
    });
  }

  return { valid: true, entries };
}

export function computeEstimatedSellThrough(params: {
  previousLeftoverQty: number | null;
  invoicedSinceLastAudit: number;
  currentLeftoverQty: number;
}): number {
  return (params.previousLeftoverQty ?? 0) + params.invoicedSinceLastAudit - params.currentLeftoverQty;
}
