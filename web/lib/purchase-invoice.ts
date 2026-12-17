import { determineTaxSplit, numberToWords, round2, type TaxSplit } from "@/lib/gst";

export interface PurchaseLineInput {
  lineNo?: number;
  productId?: string | null;
  productName: string;
  sku?: string | null;
  hsnCode?: string | null;
  packSize?: string | null;
  qty: number;
  freeQty?: number;
  batchNo: string;
  manufacturerName?: string | null;
  expRaw: string;
  oldMrp?: number | null;
  mrp: number;
  rate: number;
  discountPct?: number;
  schemeAmount?: number;
  gstPct: number;
  sellingPtrOverride?: number | null;
  pcdRateOverride?: number | null;
  stripsPerPack?: number | null;
  convertToStrips?: boolean | null;
}

export interface ComputedPurchaseLine {
  lineNo: number;
  productName: string;
  skuSuggested: string;
  hsnCode: string | null;
  packSize: string | null;
  qty: number;
  freeQty: number;
  batchNo: string;
  manufacturerName: string | null;
  expDate: Date | null;
  expLabelRaw: string;
  oldMrp: number | null;
  mrp: number;
  mrpRevised: boolean;
  rate: number;
  discountPct: number;
  discountAmount: number;
  schemeAmount: number;
  taxableAmount: number;
  gstPct: number;
  taxAmount: number;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
  lineTotal: number;
  effectiveUnitCost: number;
}

export interface PurchaseTaxSlabRow {
  gstPct: number;
  taxableTotal: number;
  schemeTotal: number;
  discountTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  gstTotal: number;
}

export interface PurchaseInvoiceTotalsResult {
  taxSplit: TaxSplit;
  totalItems: number;
  totalQty: number;
  totalFreeQty: number;
  taxableTotal: number;
  schemeTotal: number;
  discountTotal: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  totalGst: number;
  crDrNoteAmount: number;
  subtotalBeforeRound: number;
  roundOff: number;
  grandTotal: number;
  amountInWords: string;
  slabSummary: PurchaseTaxSlabRow[];
  mrpRevisedCount: number;
  lines: ComputedPurchaseLine[];
}

/**
 * Parses pharma invoice expiry strings like "2/28", "02/28", "10/2028", "2028-02-28"
 * into a normalized UTC last-day-of-month Date (for MM/YY) or explicit Date.
 */
export function parseExpiryMonthYear(raw: string | null | undefined): Date | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;

  // ISO YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s.slice(0, 10) + "T00:00:00.000Z");
    return Number.isNaN(d.getTime()) ? null : d;
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(Date.UTC(year, month - 1, day));
    }
  }

  // MM/YY or MM-YY or MM/YYYY or MM-YYYY -> last day of expiry month
  const my = s.match(/^(\d{1,2})[\/\-](\d{2}|\d{4})$/);
  if (my) {
    const month = Number(my[1]);
    const yrRaw = my[2];
    const year = yrRaw.length === 2 ? 2000 + Number(yrRaw) : Number(yrRaw);
    if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) {
      // Day 0 of next month gives last calendar day of `month` (handles Feb 28/29 automatically)
      return new Date(Date.UTC(year, month, 0));
    }
  }

  return null;
}

export function formatExpiryMonthYear(date: Date | string | null | undefined): string {
  if (!date) return "—";
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.getTime())) return "—";
  const mm = d.getUTCMonth() + 1;
  const yy = String(d.getUTCFullYear()).slice(-2);
  return `${mm}/${yy}`;
}

export function parseInvoiceDateInput(raw: string | null | undefined): Date | null {
  const s = String(raw ?? "").trim();
  if (!s) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(s.slice(0, 10) + "T00:00:00.000Z");
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const day = Number(dmy[1]);
    const month = Number(dmy[2]);
    const year = Number(dmy[3]);
    if (month >= 1 && month <= 12 && day >= 1 && day <= 31) {
      return new Date(Date.UTC(year, month - 1, day));
    }
  }
  return null;
}

/**
 * Infers how many sellable strips (or bottles/jars) are contained inside 1 supplier billing box.
 * Examples:
 * - "10*10", "10X10", "10X10 Blister", "10*1*10", "10X1X4", "10*6", "10X3" -> 10 strips/box
 * - "3*10" -> 3 strips/box
 * - "1*10", "200ML", "60ML", "200GM" -> 1 unit/pack
 */
export function parseStripsPerPack(packSize: string | null | undefined): number {
  const raw = String(packSize ?? "").trim().toUpperCase();
  if (!raw) return 1;

  // Single bottle / jar / tube / powder / sachet without a box-multiplier prefix
  if (/^\d+(?:\.\d+)?\s*(ML|GM|G|MG|MCG|KG|LTR|L|TABS?|CAPS?|S|UNIT|UNITS)\b/.test(raw)) {
    return 1;
  }

  // Standard Indian pharma box expressions: A*B, AXB, A*B*C, AXBXC (e.g. "3*10", "10X1X10", "10*6", "10X3 Blister")
  const match = raw.match(/^(\d+)\s*[*X×]\s*(\d+)(?:\s*[*X×]\s*(\d+))?/);
  if (match) {
    const firstCount = Number(match[1]);
    if (Number.isFinite(firstCount) && firstCount >= 1 && firstCount <= 1000) {
      return Math.round(firstCount);
    }
  }

  return 1;
}

export function convertBoxToStripPricing(params: {
  qty: number;
  freeQty?: number;
  effectiveUnitCost: number;
  mrp: number;
  oldMrp?: number | null;
  stripsPerPack: number;
  sellingPtrOverride?: number | null;
  pcdRateOverride?: number | null;
}) {
  const strips = Math.max(1, Math.round(Number(params.stripsPerPack) || 1));
  const stripQty = Math.max(0, Math.round(Number(params.qty) || 0)) * strips;
  const stripFreeQty = Math.max(0, Math.round(Number(params.freeQty) || 0)) * strips;
  const stripTotalQty = stripQty + stripFreeQty;
  const stripCost = round2((Number(params.effectiveUnitCost) || 0) / strips);
  const stripMrp =
    params.mrp > 0 ? round2(Number(params.mrp) / strips) : round2(stripCost * 1.4);
  const stripOldMrp =
    params.oldMrp != null && Number(params.oldMrp) > 0
      ? round2(Number(params.oldMrp) / strips)
      : null;
  const stripPtr =
    params.sellingPtrOverride && Number(params.sellingPtrOverride) > 0
      ? round2(Number(params.sellingPtrOverride))
      : round2(stripMrp * 0.8);
  const stripPts = round2(stripPtr * 0.9);
  const stripPcdRate =
    params.pcdRateOverride && Number(params.pcdRateOverride) > 0
      ? round2(Number(params.pcdRateOverride))
      : round2(Math.max(stripCost * 1.15, stripMrp * 0.68));

  return {
    stripsPerPack: strips,
    stripQty,
    stripFreeQty,
    stripTotalQty,
    stripCost,
    stripMrp,
    stripOldMrp,
    stripPtr,
    stripPts,
    stripPcdRate,
  };
}

export function parsePackMetadata(packSize: string | null | undefined): {
  unitsPerPack: number;
  stripsPerPack: number;
  measureLabel: string;
} {
  const raw = String(packSize ?? "").trim().toUpperCase();
  const stripsPerPack = parseStripsPerPack(raw);
  if (!raw) return { unitsPerPack: 1, stripsPerPack: 1, measureLabel: "UNIT" };

  if (/\d+\s*(ML|GM|G|MG|KG|L)$/.test(raw)) {
    return { unitsPerPack: 1, stripsPerPack: 1, measureLabel: raw };
  }

  const parts = raw.split(/[X*×]/).map((p) => Number(p.trim())).filter((n) => Number.isFinite(n) && n > 0);
  if (parts.length > 0) {
    return { unitsPerPack: parts.reduce((a, b) => a * b, 1), stripsPerPack, measureLabel: raw };
  }
  return { unitsPerPack: 1, stripsPerPack, measureLabel: raw };
}

export function normalizeSkuSlug(name: string): string {
  const cleaned = name
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 28) || `SKU-${Date.now().toString().slice(-6)}`;
}

export function computePurchaseLine(line: PurchaseLineInput, taxSplit: TaxSplit, idx: number): ComputedPurchaseLine {
  const qty = Math.max(0, Math.round(Number(line.qty) || 0));
  const freeQty = Math.max(0, Math.round(Number(line.freeQty) || 0));
  const rate = Math.max(0, Number(line.rate) || 0);
  const discountPct = Math.max(0, Math.min(100, Number(line.discountPct) || 0));
  const schemeAmount = Math.max(0, Number(line.schemeAmount) || 0);
  const gstPct = Math.max(0, Math.min(28, Number(line.gstPct) || 0));

  const grossValue = round2(qty * rate);
  const discountAmount = round2(grossValue * (discountPct / 100));
  const taxableAmount = Math.max(0, round2(grossValue - discountAmount - schemeAmount));
  const taxAmount = round2(taxableAmount * (gstPct / 100));
  const cgstAmount = taxSplit === "CGST_SGST" ? round2(taxAmount / 2) : 0;
  const sgstAmount = taxSplit === "CGST_SGST" ? round2(taxAmount - cgstAmount) : 0;
  const igstAmount = taxSplit === "IGST" ? taxAmount : 0;
  const lineTotal = round2(taxableAmount + taxAmount);
  const totalReceived = qty + freeQty;
  const effectiveUnitCost = totalReceived > 0 ? round2(taxableAmount / totalReceived) : rate;

  const oldMrpVal =
    line.oldMrp !== null && line.oldMrp !== undefined && Number(line.oldMrp) > 0 ? round2(Number(line.oldMrp)) : null;
  const mrpVal = Math.max(0, round2(Number(line.mrp) || 0));

  return {
    lineNo: line.lineNo ?? idx + 1,
    productName: line.productName.trim(),
    skuSuggested: line.sku?.trim() || normalizeSkuSlug(line.productName),
    hsnCode: line.hsnCode?.trim() || null,
    packSize: line.packSize?.trim() || null,
    qty,
    freeQty,
    batchNo: line.batchNo.trim(),
    manufacturerName: line.manufacturerName?.trim() || null,
    expDate: parseExpiryMonthYear(line.expRaw),
    expLabelRaw: String(line.expRaw || "").trim(),
    oldMrp: oldMrpVal,
    mrp: mrpVal,
    mrpRevised: Boolean(oldMrpVal && oldMrpVal > 0 && mrpVal > 0 && oldMrpVal !== mrpVal),
    rate: round2(rate),
    discountPct: round2(discountPct),
    discountAmount,
    schemeAmount: round2(schemeAmount),
    taxableAmount,
    gstPct: round2(gstPct),
    taxAmount,
    cgstAmount,
    sgstAmount,
    igstAmount,
    lineTotal,
    effectiveUnitCost,
  };
}

export function computePurchaseInvoiceSummary(
  items: PurchaseLineInput[],
  options: {
    supplierGstin?: string | null;
    companyGstin?: string | null;
    crDrNoteAmount?: number;
    explicitRoundOff?: number | null;
  } = {}
): PurchaseInvoiceTotalsResult {
  const taxSplit = determineTaxSplit(options.supplierGstin, options.companyGstin);
  const lines = items.map((item, idx) => computePurchaseLine(item, taxSplit, idx));

  const totalQty = lines.reduce((s, l) => s + l.qty, 0);
  const totalFreeQty = lines.reduce((s, l) => s + l.freeQty, 0);
  const taxableTotal = round2(lines.reduce((s, l) => s + l.taxableAmount, 0));
  const schemeTotal = round2(lines.reduce((s, l) => s + l.schemeAmount, 0));
  const discountTotal = round2(lines.reduce((s, l) => s + l.discountAmount, 0));
  const cgstTotal = round2(lines.reduce((s, l) => s + l.cgstAmount, 0));
  const sgstTotal = round2(lines.reduce((s, l) => s + l.sgstAmount, 0));
  const igstTotal = round2(lines.reduce((s, l) => s + l.igstAmount, 0));
  const totalGst = round2(cgstTotal + sgstTotal + igstTotal);
  const crDrNoteAmount = round2(Number(options.crDrNoteAmount) || 0);

  const subtotalBeforeRound = round2(taxableTotal + totalGst + crDrNoteAmount);
  const hasExplicitRoundOff =
    options.explicitRoundOff !== null &&
    options.explicitRoundOff !== undefined &&
    Number.isFinite(Number(options.explicitRoundOff));
  const roundOff = hasExplicitRoundOff
    ? round2(Number(options.explicitRoundOff))
    : round2(Math.round(subtotalBeforeRound) - subtotalBeforeRound);
  const grandTotal = round2(subtotalBeforeRound + roundOff);

  const slabMap = new Map<number, PurchaseTaxSlabRow>();
  for (const r of [5, 12, 18, 28]) {
    slabMap.set(r, {
      gstPct: r,
      taxableTotal: 0,
      schemeTotal: 0,
      discountTotal: 0,
      cgstTotal: 0,
      sgstTotal: 0,
      igstTotal: 0,
      gstTotal: 0,
    });
  }
  for (const l of lines) {
    const existing = slabMap.get(l.gstPct) ?? {
      gstPct: l.gstPct,
      taxableTotal: 0,
      schemeTotal: 0,
      discountTotal: 0,
      cgstTotal: 0,
      sgstTotal: 0,
      igstTotal: 0,
      gstTotal: 0,
    };
    existing.taxableTotal = round2(existing.taxableTotal + l.taxableAmount);
    existing.schemeTotal = round2(existing.schemeTotal + l.schemeAmount);
    existing.discountTotal = round2(existing.discountTotal + l.discountAmount);
    existing.cgstTotal = round2(existing.cgstTotal + l.cgstAmount);
    existing.sgstTotal = round2(existing.sgstTotal + l.sgstAmount);
    existing.igstTotal = round2(existing.igstTotal + l.igstAmount);
    existing.gstTotal = round2(existing.gstTotal + l.taxAmount);
    slabMap.set(l.gstPct, existing);
  }

  return {
    taxSplit,
    totalItems: lines.length,
    totalQty,
    totalFreeQty,
    taxableTotal,
    schemeTotal,
    discountTotal,
    cgstTotal,
    sgstTotal,
    igstTotal,
    totalGst,
    crDrNoteAmount,
    subtotalBeforeRound,
    roundOff,
    grandTotal,
    amountInWords: numberToWords(grandTotal, "RS"),
    slabSummary: [...slabMap.values()].sort((a, b) => a.gstPct - b.gstPct),
    mrpRevisedCount: lines.filter((l) => l.mrpRevised).length,
    lines,
  };
}

/**
 * Parses CSV or Excel (.xlsx) rows following pharma supplier invoice headers
 * (HSN, Product Name, Pack, Qty, Free, Batch, Mfg, Exp, OLD MRP, NEW MRP, Rate, Dis, IGST/GST).
 */
export async function parsePurchaseImportSpreadsheet(
  buffer: Buffer,
  fileName: string
): Promise<{
  items: PurchaseLineInput[];
  warnings: string[];
}> {
  const lower = fileName.toLowerCase();
  const warnings: string[] = [];

  const splitCsvLine = (line: string): string[] => {
    const out: string[] = [];
    let cur = "";
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === "," && !inQuotes) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    out.push(cur.trim());
    return out;
  };

  let matrix: string[][] = [];
  if (lower.endsWith(".csv") || lower.endsWith(".txt")) {
    const text = buffer.toString("utf-8").replace(/^\uFEFF/, "");
    matrix = text
      .split(/\r?\n/)
      .filter((l) => l.trim().length > 0)
      .map(splitCsvLine);
  } else if (lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as any);
    const ws = wb.worksheets[0];
    if (!ws) throw new Error("Spreadsheet has no worksheets.");
    ws.eachRow((row) => {
      const vals = (row.values as unknown[]).slice(1).map((v) => {
        if (v && typeof v === "object" && "result" in (v as any)) return String((v as any).result ?? "").trim();
        if (v && typeof v === "object" && "text" in (v as any)) return String((v as any).text ?? "").trim();
        return String(v ?? "").trim();
      });
      if (vals.some((c) => c.length > 0)) matrix.push(vals);
    });
  } else {
    throw new Error("Unsupported file format for tabular import. Upload .xlsx or .csv.");
  }

  if (matrix.length < 2) {
    throw new Error("File contains no line-item rows to import.");
  }

  // Locate header row containing Product / Name + Rate / Batch
  let headerIdx = 0;
  for (let i = 0; i < Math.min(matrix.length, 15); i++) {
    const joined = matrix[i].join("|").toLowerCase();
    if ((joined.includes("product") || joined.includes("item")) && (joined.includes("batch") || joined.includes("rate"))) {
      headerIdx = i;
      break;
    }
  }

  const headers = matrix[headerIdx].map((h) => h.toLowerCase().replace(/[^a-z0-9]/g, ""));
  const findCol = (...candidates: string[]) =>
    headers.findIndex((h) => candidates.some((c) => h === c || h.includes(c)));

  const colSn = findCol("sn", "sno", "srno");
  const colHsn = findCol("hsn");
  const colName = findCol("productname", "product", "itemname", "medicine");
  const colSku = findCol("sku");
  const colPack = findCol("pack");
  const colQty = findCol("qty", "quantity");
  const colFree = findCol("free");
  const colBatch = findCol("batch");
  const colMfg = findCol("mfg", "manufacturer", "make");
  const colExp = findCol("exp", "expiry");
  const colOldMrp = findCol("oldmrp");
  const colNewMrp = findCol("newmrp", "mrp");
  const colRate = findCol("rate", "purchaserate", "cost");
  const colDis = findCol("dis", "discount");
  const colGst = findCol("igst", "gst");

  if (colName < 0) {
    throw new Error("Could not find 'Product Name' column in spreadsheet.");
  }

  const items: PurchaseLineInput[] = [];
  for (let r = headerIdx + 1; r < matrix.length; r++) {
    const row = matrix[r];
    const prodName = row[colName] || "";
    if (!prodName || /^total$/i.test(prodName) || /watermark/i.test(prodName)) continue;

    const qty = Number(String(row[colQty] || "0").replace(/,/g, "")) || 0;
    const rate = Number(String(row[colRate] || "0").replace(/,/g, "")) || 0;
    if (qty <= 0 && rate <= 0) {
      warnings.push(`Skipped row ${r + 1} (${prodName}): missing Qty/Rate.`);
      continue;
    }

    const freeRaw = colFree >= 0 ? row[colFree] : "0";
    const freeQty = freeRaw === "-" || !freeRaw ? 0 : Number(freeRaw) || 0;
    const oldMrpRaw = colOldMrp >= 0 ? Number(String(row[colOldMrp] || "0").replace(/,/g, "")) : 0;
    const newMrpRaw = colNewMrp >= 0 ? Number(String(row[colNewMrp] || "0").replace(/,/g, "")) : 0;

    items.push({
      lineNo: colSn >= 0 && Number(row[colSn]) > 0 ? Number(row[colSn]) : items.length + 1,
      productName: prodName,
      sku: colSku >= 0 ? row[colSku] || null : null,
      hsnCode: colHsn >= 0 ? row[colHsn] || null : null,
      packSize: colPack >= 0 ? row[colPack] || null : null,
      qty,
      freeQty,
      batchNo: colBatch >= 0 ? row[colBatch] || "BATCH-1" : "BATCH-1",
      manufacturerName: colMfg >= 0 ? row[colMfg] || null : null,
      expRaw: colExp >= 0 ? row[colExp] || "" : "",
      oldMrp: oldMrpRaw > 0 ? oldMrpRaw : null,
      mrp: newMrpRaw > 0 ? newMrpRaw : oldMrpRaw,
      rate,
      discountPct: colDis >= 0 ? Number(row[colDis]) || 0 : 0,
      gstPct: colGst >= 0 ? Number(row[colGst]) || 5 : 5,
    });
  }

  return { items, warnings };
}
