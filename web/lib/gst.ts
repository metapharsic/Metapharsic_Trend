/**
 * GST invoice line/total math — pure functions so the numbers on a printed
 * invoice are computed the same way regardless of caller, and are unit-testable.
 */

export interface GstLine {
  quantity: number;
  price: number;
  discountPct: number;
  gstPct: number;
}

export interface GstLineTotals {
  grossValue: number;
  discountAmount: number;
  taxableValue: number;
  gstAmount: number;
  amount: number;
}

export function computeLineTotals(line: GstLine): GstLineTotals {
  const grossValue = round2(line.quantity * line.price);
  const discountAmount = round2(grossValue * (line.discountPct / 100));
  const taxableValue = round2(grossValue - discountAmount);
  const gstAmount = round2(taxableValue * (line.gstPct / 100));
  const amount = round2(taxableValue + gstAmount);
  return { grossValue, discountAmount, taxableValue, gstAmount, amount };
}

export type TaxSplit = "CGST_SGST" | "IGST";

/**
 * Determines whether a transaction should be taxed as CGST+SGST (same-state,
 * intra-state supply) or IGST (different-state, inter-state supply), per
 * Indian GST rules — based on the first 2 digits (state code) of each party's
 * GSTIN.
 *
 * If either GSTIN is missing or too short to read a state code, we default
 * to "IGST". This matches the pre-existing behavior of the invoice UI (which
 * labelled everything IGST unconditionally) and is the safer assumption:
 * incorrectly splitting into CGST/SGST when the supply is actually
 * inter-state would misstate the tax head on a legal document, whereas
 * defaulting to IGST when data is missing is a conservative, correctable
 * presentation choice that doesn't change the total tax collected.
 */
export function determineTaxSplit(
  sellerGstin: string | null | undefined,
  buyerGstin: string | null | undefined
): TaxSplit {
  const sellerState = sellerGstin?.trim().slice(0, 2);
  const buyerState = buyerGstin?.trim().slice(0, 2);
  if (!sellerState || !buyerState || sellerState.length < 2 || buyerState.length < 2) {
    return "IGST";
  }
  return sellerState === buyerState ? "CGST_SGST" : "IGST";
}

export interface GstLineTotalsWithSplit extends GstLineTotals {
  taxSplit: TaxSplit;
  cgstAmount: number;
  sgstAmount: number;
  igstAmount: number;
}

/**
 * Sibling of computeLineTotals that additionally splits gstAmount into
 * CGST+SGST (half rate each) or IGST (full rate) based on taxSplit. Total
 * gstAmount is unchanged — this is a presentation/labeling split, not a
 * rate change.
 */
export function computeLineTotalsWithSplit(line: GstLine, taxSplit: TaxSplit): GstLineTotalsWithSplit {
  const base = computeLineTotals(line);
  if (taxSplit === "CGST_SGST") {
    const cgstAmount = round2(base.gstAmount / 2);
    const sgstAmount = round2(base.gstAmount - cgstAmount);
    return { ...base, taxSplit, cgstAmount, sgstAmount, igstAmount: 0 };
  }
  return { ...base, taxSplit, cgstAmount: 0, sgstAmount: 0, igstAmount: base.gstAmount };
}

export interface GstInvoiceTotals {
  totalItems: number;
  totalQty: number;
  totalDiscount: number;
  totalGst: number;
  subtotal: number;
  roundOff: number;
  grandTotal: number;
}

export function computeInvoiceTotals(lines: (GstLine & { quantity: number })[]): GstInvoiceTotals {
  const totals = lines.map(computeLineTotals);
  const totalDiscount = round2(totals.reduce((s, t) => s + t.discountAmount, 0));
  const totalGst = round2(totals.reduce((s, t) => s + t.gstAmount, 0));
  const subtotal = round2(totals.reduce((s, t) => s + t.amount, 0));
  const grandTotalUnrounded = subtotal;
  const grandTotal = Math.round(grandTotalUnrounded);
  const roundOff = round2(grandTotal - grandTotalUnrounded);

  return {
    totalItems: lines.length,
    totalQty: lines.reduce((s, l) => s + l.quantity, 0),
    totalDiscount,
    totalGst,
    subtotal,
    roundOff,
    grandTotal,
  };
}

/** Groups line totals by GST rate for the class-wise tax summary block. */
export function taxClassSummary(lines: GstLine[]): { gstPct: number; taxableValue: number; gstAmount: number }[] {
  const byRate = new Map<number, { taxableValue: number; gstAmount: number }>();
  for (const line of lines) {
    const t = computeLineTotals(line);
    const existing = byRate.get(line.gstPct) ?? { taxableValue: 0, gstAmount: 0 };
    byRate.set(line.gstPct, {
      taxableValue: round2(existing.taxableValue + t.taxableValue),
      gstAmount: round2(existing.gstAmount + t.gstAmount),
    });
  }
  return [...byRate.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([gstPct, v]) => ({ gstPct, ...v }));
}

/**
 * Same grouping as taxClassSummary, but additionally splits each rate's
 * gstAmount into CGST+SGST or IGST per taxSplit, for the invoice's
 * class-wise tax summary table.
 */
export function taxClassSummaryWithSplit(
  lines: GstLine[],
  taxSplit: TaxSplit
): { gstPct: number; taxableValue: number; gstAmount: number; cgstAmount: number; sgstAmount: number; igstAmount: number }[] {
  return taxClassSummary(lines).map((c) => {
    if (taxSplit === "CGST_SGST") {
      const cgstAmount = round2(c.gstAmount / 2);
      const sgstAmount = round2(c.gstAmount - cgstAmount);
      return { ...c, cgstAmount, sgstAmount, igstAmount: 0 };
    }
    return { ...c, cgstAmount: 0, sgstAmount: 0, igstAmount: c.gstAmount };
  });
}

export interface FreeStripLine {
  freeQty: number;
  rate: number;
}

/** Informational total of the value of free stock given (freeQty * rate), summed across all lines. */
export function computeFreeStripsValue(lines: FreeStripLine[]): number {
  return round2(lines.reduce((sum, l) => sum + l.freeQty * l.rate, 0));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function numberToWords(num: number, prefix: "INR" | "RS" = "INR"): string {
  if (!num || isNaN(num) || num <= 0) return prefix === "RS" ? "Rs. Zero only" : "Zero Rupees Only";
  const a = [
    "",
    "One ",
    "Two ",
    "Three ",
    "Four ",
    "Five ",
    "Six ",
    "Seven ",
    "Eight ",
    "Nine ",
    "Ten ",
    "Eleven ",
    "Twelve ",
    "Thirteen ",
    "Fourteen ",
    "Fifteen ",
    "Sixteen ",
    "Seventeen ",
    "Eighteen ",
    "Nineteen ",
  ];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];

  const formatChunk = (n: number): string => {
    let str = "";
    if (n >= 100) {
      str += a[Math.floor(n / 100)] + "Hundred ";
      n %= 100;
    }
    if (n >= 20) {
      str += b[Math.floor(n / 10)] + " " + a[n % 10];
    } else if (n > 0) {
      str += a[n];
    }
    return str;
  };

  const rupees = Math.floor(num);
  const paise = Math.round((num - rupees) * 100);

  let result = "";
  const crore = Math.floor(rupees / 10000000);
  const lakh = Math.floor((rupees % 10000000) / 100000);
  const thousand = Math.floor((rupees % 100000) / 1000);
  const remaining = rupees % 1000;

  if (crore > 0) result += formatChunk(crore) + "Crore ";
  if (lakh > 0) result += formatChunk(lakh) + "Lakh ";
  if (thousand > 0) result += formatChunk(thousand) + "Thousand ";
  if (remaining > 0) result += formatChunk(remaining);

  const words = result.trim();
  if (prefix === "RS") {
    let out = words ? `Rs. ${words}` : "Rs. Zero";
    if (paise > 0) out += ` and ${formatChunk(paise).trim()} Paise`;
    return `${out} only`;
  }

  let finalOut = words ? `INR ${words} Rupees` : "Zero Rupees";
  if (paise > 0) {
    finalOut += ` and ${formatChunk(paise).trim()} Paise`;
  }
  return `${finalOut} Only`;
}

/** Invoice billing mode: PTR (20% off MRP) + free strips, or direct discount on MRP (no PTR). */
export type InvoicePricingMode = "PTR_SCHEME" | "MRP_DISCOUNT";

/** Standard pharma PTR margin off MRP for PTR_SCHEME invoices. */
export const PTR_DISCOUNT_PCT = 20;

/** Percentage discount relative to MRP for a given billed unit rate. */
export function mrpDiscountPct(mrp: number, rate: number): number {
  const m = Number(mrp) || 0;
  const r = Number(rate) || 0;
  if (m <= 0) return 0;
  return round2(((m - r) / m) * 100);
}

/** Billed unit rate derived from MRP minus an MRP discount percentage. */
export function rateFromMrpDiscount(mrp: number, discPct: number): number {
  const m = Number(mrp) || 0;
  if (m <= 0) return 0;
  const pct = Math.min(100, Math.max(0, Number(discPct) || 0));
  return round2(m * (1 - pct / 100));
}
