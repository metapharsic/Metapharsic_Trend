import { round2 } from "@/lib/gst";
import { computePurchaseInvoiceSummary, type PurchaseLineInput } from "@/lib/purchase-invoice";

export interface ScannedSupplierBlock {
  name: string;
  tagline: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  stateCode: string | null;
  dlNo20B: string | null;
  dlNo21B: string | null;
  bankName: string | null;
  bankBranch: string | null;
  accountNo: string | null;
  ifscCode: string | null;
  creditDays: number;
  lateInterestPct: number;
  jurisdictionCity: string | null;
  territorialRestrictionNote: string | null;
  defaultTerms: string | null;
}

export interface ScannedBuyerBlock {
  name: string | null;
  address: string | null;
  phone: string | null;
  gstin: string | null;
  licenseNos: string | null;
}

export interface ScannedHeaderBlock {
  invoiceNo: string;
  invoiceType: string;
  paymentTermsType: "CREDIT" | "CASH";
  invoiceDate: string;
  dueDate: string;
  orderNo: string;
  orderDate: string;
  lrNo: string;
  lrDate: string;
  cases: number;
  transport: string;
  weight: string;
  eWayBillNo: string;
  deliveryAt: string;
  specialNote: string;
  ackNo: string;
  ackDate: string;
  irnNo: string;
}

export interface ScannedFooterBlock {
  printedTotalTaxable: number | null;
  printedDiscountAmount: number | null;
  printedGstPayable: number | null;
  printedRoundOff: number | null;
  printedCrDrNote: number | null;
  printedGrandTotal: number | null;
  printedTotalItems: number | null;
  printedTotalQty: number | null;
  printedAmountInWords: string | null;
}

export interface ScannedPharmaInvoiceResult {
  engine: "PDF_TEXT" | "TESSERACT_OCR" | "TEXT_PARSER" | "SPREADSHEET";
  confidence: number;
  rawText: string;
  supplier: ScannedSupplierBlock;
  buyer: ScannedBuyerBlock;
  header: ScannedHeaderBlock;
  items: PurchaseLineInput[];
  footer: ScannedFooterBlock;
  reconciliation: {
    computedTaxable: number;
    computedGst: number;
    computedGrandTotal: number;
    computedItems: number;
    computedQty: number;
    taxableMatch: boolean;
    gstMatch: boolean;
    grandTotalMatch: boolean;
    itemsMatch: boolean;
    qtyMatch: boolean;
    fieldsExtractedCount: number;
  };
  warnings: string[];
}

function cleanNum(raw: string | undefined): number {
  if (!raw) return NaN;
  const normalized = raw
    .replace(/[Oo]/g, "0")
    .replace(/,/g, "")
    .replace(/[^\d.-]/g, "");
  if (!normalized || normalized === "-" || normalized === ".") return NaN;
  return Number(normalized);
}

function normalizeDateToken(raw: string | undefined): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const dmy = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (!dmy) return "";
  const day = Number(dmy[1]);
  const month = Number(dmy[2]);
  let year = Number(dmy[3]);
  if (year < 100) year += 2000;
  if (day < 1 || day > 31 || month < 1 || month > 12) return "";
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function normalizeGstinCandidate(raw: string | undefined): string | null {
  if (!raw) return null;
  const compact = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (compact.length !== 15) return null;
  const chars = compact.split("");
  [0, 1, 7, 8, 9, 10].forEach((idx) => {
    if (chars[idx] === "O" || chars[idx] === "Q") chars[idx] = "0";
    if (chars[idx] === "I" || chars[idx] === "L") chars[idx] = "1";
  });
  const fixed = chars.join("");
  if (/^\d{2}[A-Z]{5}\d{4}[A-Z][0-9A-Z]{3}$/.test(fixed)) return fixed;
  return null;
}

function splitDrugLicenses(raw: string): { dl20B: string | null; dl21B: string | null } {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  if (!cleaned) return { dl20B: null, dl21B: null };
  const parts = cleaned
    .split(/[,;|]+/)
    .map((p) => p.trim())
    .filter(Boolean);
  let dl20B: string | null = null;
  let dl21B: string | null = null;
  for (const part of parts) {
    if (/20\s*B/i.test(part) && !dl20B) dl20B = part;
    else if (/21\s*B/i.test(part) && !dl21B) dl21B = part;
  }
  if (!dl20B && parts.length > 0) dl20B = parts[0];
  if (!dl21B && parts.length > 1) dl21B = parts[1];
  return { dl20B, dl21B };
}

function reconstructPackToken(raw: string): string {
  // Handle OCR glitches like 10°10 -> 10*10, 10%6 -> 10*6
  return raw.replace(/[°×%]/g, "*").toUpperCase();
}

function parsePackQtyFreeBatchMfg(
  tokens: string[],
  rateHint: number,
  printedLineTaxableHint: number | null
): {
  productName: string;
  packSize: string | null;
  qty: number;
  freeQty: number;
  batchNo: string;
  manufacturerName: string | null;
} | null {
  if (tokens.length < 4) return null;

  // Locate Batch token scanning backwards from end (Batch almost always contains digits, while Mfg Maker is letters)
  let batchIdx = -1;
  for (let i = tokens.length - 1; i >= 1; i--) {
    const t = tokens[i];
    if (/\d/.test(t) && t.length >= 3 && !/^[-\u2014\u2013]$/.test(t)) {
      batchIdx = i;
      break;
    }
  }
  if (batchIdx < 1) return null;

  const mfgTokens = tokens.slice(batchIdx + 1);
  const manufacturerName = mfgTokens.length > 0 ? mfgTokens.join(" ").trim() : null;
  const batchNo = tokens[batchIdx].trim();

  let idx = batchIdx - 1;
  let freeQty = 0;
  let qty = 0;

  const rightBeforeBatch = tokens[idx];
  const leftBeforeBatch = idx - 1 >= 0 ? tokens[idx - 1] : null;
  const isFreeDash = /^[-\u2014\u2013_.]$/.test(rightBeforeBatch);

  if (isFreeDash) {
    freeQty = 0;
    idx -= 1;
    if (idx >= 0 && /^\d{1,6}$/.test(tokens[idx])) {
      qty = Number(tokens[idx]);
      idx -= 1;
    }
  } else if (
    leftBeforeBatch &&
    /^\d{1,5}$/.test(rightBeforeBatch) &&
    /^\d{1,6}$/.test(leftBeforeBatch)
  ) {
    // Check if left token is actually Pack missing '*' (e.g. "310 12" when printed amount / rate == 12, or "106 12")
    const rNum = Number(rightBeforeBatch);
    const lNum = Number(leftBeforeBatch);
    if (
      printedLineTaxableHint &&
      rateHint > 0 &&
      rNum > 0 &&
      Math.abs(rNum * rateHint - printedLineTaxableHint) <= 0.5 &&
      Math.abs(lNum * rateHint - printedLineTaxableHint) > 1
    ) {
      // Rightmost was actual Qty; left was Pack with missing '*' (e.g. "310" -> "3*10", "106" -> "10*6")
      qty = rNum;
      freeQty = 0;
      const reconstructedPack =
        leftBeforeBatch.length === 3 && leftBeforeBatch.endsWith("10")
          ? `${leftBeforeBatch[0]}*10`
          : leftBeforeBatch.length === 3 && leftBeforeBatch.startsWith("10")
          ? `10*${leftBeforeBatch.slice(2)}`
          : leftBeforeBatch;
      idx -= 2;
      const productName = tokens
        .slice(0, idx + 1)
        .join(" ")
        .replace(/^\|+|\|+$/g, "")
        .trim();
      if (!productName) return null;
      return { productName, packSize: reconstructedPack, qty, freeQty, batchNo, manufacturerName };
    }

    qty = lNum;
    freeQty = rNum;
    idx -= 2;
  } else if (/^\d{1,6}$/.test(rightBeforeBatch)) {
    qty = Number(rightBeforeBatch);
    idx -= 1;
  } else {
    return null;
  }

  let packSize: string | null = null;
  if (
    idx >= 1 &&
    (/(\d+[*xX°×%]\d+|\d+(?:GM|MG|ML|G|L|TAB|CAP|S|'S)$)/i.test(tokens[idx]) ||
      /^\d+[*xX%]\d+[*xX%]\d+$/i.test(tokens[idx]))
  ) {
    packSize = reconstructPackToken(tokens[idx]);
    idx -= 1;
  }

  const productName = tokens
    .slice(0, idx + 1)
    .join(" ")
    .replace(/^\|+|\|+$/g, "")
    .trim();

  if (!productName || qty <= 0) return null;

  return {
    productName,
    packSize,
    qty,
    freeQty,
    batchNo,
    manufacturerName,
  };
}

function parseInvoiceLineRow(rawLine: string, fallbackIndex: number): PurchaseLineInput | null {
  const cleanedLine = rawLine
    .replace(/[|\[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleanedLine || cleanedLine.length < 15) return null;
  if (/^(S\.?\s*N|HSN|CLASS|IGST|TOTAL|OUR BANK|Terms|ACK|IRN|Rs\.)/i.test(cleanedLine)) {
    return null;
  }

  const expRegex = /\b(0?[1-9]|1[0-2])\/(\d{2,4})\b/g;
  let match: RegExpExecArray | null = null;
  let chosenMatch: RegExpExecArray | null = null;
  while ((match = expRegex.exec(cleanedLine)) !== null) {
    const afterExp = cleanedLine.slice(match.index + match[0].length).trim();
    const afterTokens = afterExp.split(/\s+/).map(cleanNum).filter((n) => Number.isFinite(n));
    if (afterTokens.length >= 5) {
      chosenMatch = match;
    }
  }
  if (!chosenMatch) return null;

  const expRaw = chosenMatch[0];
  const leftStr = cleanedLine.slice(0, chosenMatch.index).trim();
  const rightStr = cleanedLine.slice(chosenMatch.index + expRaw.length).trim();
  const trailingNums = rightStr
    .split(/\s+/)
    .map(cleanNum)
    .filter((n) => Number.isFinite(n));

  if (trailingNums.length < 5) return null;

  let oldMrp: number | null = null;
  let mrp = 0;
  let rate = 0;
  let discountPct = 0;
  let gstPct = 5;
  let printedTaxVal: number | null = null;
  let printedAmount: number | null = null;

  if (trailingNums.length >= 7) {
    const n = trailingNums;
    oldMrp = n[0] > 0 ? n[0] : null;
    mrp = n[1];
    rate = n[2];
    discountPct = n[3];
    gstPct = n[4];
    printedTaxVal = n[5];
    printedAmount = n[6];
  } else if (trailingNums.length === 6) {
    const n = trailingNums;
    mrp = n[0];
    rate = n[1];
    discountPct = n[2];
    gstPct = n[3];
    printedTaxVal = n[4];
    printedAmount = n[5];
  } else {
    const n = trailingNums;
    mrp = n[0];
    rate = n[1];
    discountPct = n[2];
    gstPct = n[3];
    printedAmount = n[4];
  }

  // Repair vertical grid bar '|' read as leading '1' on OLD MRP (e.g. |900.00 -> 1900.00 while NEW MRP is 843.75)
  if (oldMrp && mrp > 0 && oldMrp >= 1000 && Math.floor(oldMrp / 1000) === 1 && mrp < 1000) {
    const stripped = oldMrp - 1000;
    if (stripped > mrp && stripped / mrp <= 1.35) {
      oldMrp = stripped;
    }
  }

  let leftTokens = leftStr.split(/\s+/).filter(Boolean);
  let lineNo = fallbackIndex;
  let hsnCode: string | null = null;

  const cleanTok = (t: string) => t.replace(/[^A-Za-z0-9]/g, "");
  if (leftTokens.length >= 2 && /^\d{1,3}$/.test(cleanTok(leftTokens[0])) && /^\d{4,8}$/.test(cleanTok(leftTokens[1]))) {
    lineNo = Number(cleanTok(leftTokens[0]));
    hsnCode = cleanTok(leftTokens[1]);
    leftTokens = leftTokens.slice(2);
  } else if (leftTokens.length >= 1 && /^\d{4,8}$/.test(cleanTok(leftTokens[0]))) {
    hsnCode = cleanTok(leftTokens[0]);
    leftTokens = leftTokens.slice(1);
  } else if (leftTokens.length >= 1 && /^\d{1,3}$/.test(cleanTok(leftTokens[0]))) {
    lineNo = Number(cleanTok(leftTokens[0]));
    leftTokens = leftTokens.slice(1);
  }

  const parsedMid = parsePackQtyFreeBatchMfg(leftTokens, rate, printedAmount);
  if (!parsedMid) return null;

  // Mathematical OCR Cross-Validation:
  // If Qty * Rate === printedAmount (within 0.50), then Discount % MUST BE 0
  // (fixes Tesseract misreading slanted 0.00 in Dis% box as 9.00 / §.00)
  if (printedAmount != null && Math.abs(parsedMid.qty * rate - printedAmount) <= 0.5) {
    discountPct = 0;
  }

  // Similarly validate GST % against printed Tax Val & Amount
  if (printedTaxVal != null && printedAmount != null && printedAmount > 0) {
    const impliedGst = round2((printedTaxVal / printedAmount) * 100);
    if ([0, 5, 12, 18, 28].includes(Math.round(impliedGst))) {
      if (Math.abs(impliedGst - gstPct) > 0.25) {
        gstPct = Math.round(impliedGst);
      }
    }
  }

  return {
    lineNo,
    hsnCode,
    productName: parsedMid.productName,
    packSize: parsedMid.packSize,
    qty: parsedMid.qty,
    freeQty: parsedMid.freeQty,
    batchNo: parsedMid.batchNo,
    manufacturerName: parsedMid.manufacturerName,
    expRaw,
    oldMrp: oldMrp && oldMrp > 0 ? oldMrp : null,
    mrp: mrp > 0 ? mrp : oldMrp || 0,
    rate,
    discountPct: discountPct >= 0 && discountPct <= 100 ? discountPct : 0,
    schemeAmount: 0,
    gstPct: gstPct >= 0 && gstPct <= 50 ? gstPct : 5,
  };
}

/**
 * Splits wide multi-column OCR lines (Seller | Invoice Metadata | Buyer) into clean left/mid/right streams.
 */
function splitHeaderColumns(headerLines: string[]): { leftText: string; rightText: string; allText: string } {
  const leftParts: string[] = [];
  const rightParts: string[] = [];
  for (const line of headerLines) {
    const idxParty = line.search(/Party\s*Name|METAPHARSIC|H\.?\s*NO\.?\s*4-9-147|DIST\.?\s*TELANGANA|Delivery\s*At/i);
    if (idxParty > 10) {
      leftParts.push(line.slice(0, idxParty).trim());
      rightParts.push(line.slice(idxParty).trim());
    } else {
      leftParts.push(line);
    }
  }
  return {
    leftText: leftParts.join("\n"),
    rightText: rightParts.join("\n"),
    allText: headerLines.join("\n"),
  };
}

export function parsePharmaInvoiceText(
  rawText: string,
  options?: { engine?: ScannedPharmaInvoiceResult["engine"]; confidence?: number; fileName?: string }
): ScannedPharmaInvoiceResult {
  const warnings: string[] = [];
  const normalizedText = String(rawText ?? "").replace(/\r\n/g, "\n");
  const lines = normalizedText.split("\n").map((l) => l.trimEnd());

  const gstMatches: string[] = [];
  const gstRegex = /\b([0-9O]{2}[A-Z]{5}[0-9O]{4}[A-Z][A-Z0-9]{3})\b/gi;
  let gm: RegExpExecArray | null;
  while ((gm = gstRegex.exec(normalizedText)) !== null) {
    const fixed = normalizeGstinCandidate(gm[1]);
    if (fixed && !gstMatches.includes(fixed)) {
      gstMatches.push(fixed);
    }
  }
  const supplierGstin = gstMatches[0] || null;
  const buyerGstin = gstMatches[1] || null;

  const tableStartIdx = lines.findIndex((l) =>
    /(?:Product\s*Name|HSN.*Batch|OLD\s*MRP|NEW\s*MRP|^\s*1\s+\d{4,8}\s+)/i.test(l)
  );
  const effectiveHeaderEnd =
    tableStartIdx > 0 && /^\s*1\s+\d{4,8}\s+/.test(lines[tableStartIdx])
      ? tableStartIdx
      : tableStartIdx > 0
      ? tableStartIdx
      : 30;
  const headerLines = lines.slice(0, Math.min(lines.length, Math.max(effectiveHeaderEnd, 15))).filter((l) => l.trim().length > 0);
  const { leftText, rightText, allText } = splitHeaderColumns(headerLines);

  const emailMatch =
    leftText.match(/E[-\s]?Mail\s*[:.]?\s*([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})/i) ||
    normalizedText.match(/\b([A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,})\b/i);
  const supplierEmail = emailMatch ? emailMatch[1].trim() : null;

  // Clean Supplier Name (never allow \n)
  const forCompanyMatch = normalizedText.match(/FOR\s+([A-Z][A-Z0-9\s.&()-]{3,50})/i);
  let supplierName = forCompanyMatch ? forCompanyMatch[1].split(/[\r\n]/)[0].trim() : "";
  let supplierTagline: string | null = null;
  const addressParts: string[] = [];

  for (const hl of leftText.split("\n")) {
    const cleanHl = hl
      .replace(/\[?(?:Invoice\s*No|Invoice\s*Date|Order\s*No|Order\s*Date|Transport|WEIGHT|E-W)[\s\S]*$/i, "")
      .replace(/\|/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!cleanHl) continue;
    if (/\(An Ethical Company\)|\(\s*ISO/i.test(cleanHl) && !supplierTagline) {
      supplierTagline = cleanHl;
      continue;
    }
    if (!supplierName && /\b(INC\.?|PHARMA|LIFESCIENCES|PVT|LTD|LLP|AGENCIES|DISTRIBUTOR)/i.test(cleanHl)) {
      supplierName = cleanHl;
      continue;
    }
    if (/^(PLOT|H\.?NO|BASEMENT|SECTOR|PHASE|INDUSTRIAL|SCO|SHOP|STREET|ROAD|DIST|ALIPUR|BARWALA|PANCHKULA)/i.test(cleanHl)) {
      addressParts.push(cleanHl);
    }
  }
  if (!supplierName) {
    supplierName = "Scanned Supplier";
  }

  const supplierPhoneMatch = leftText.match(/Phone\s*[:.]?\s*([\d,\s/-]{7,30})/i);
  const supplierDlMatch = leftText.match(/D\.?\s*L\.?\s*N[Oo]\.?\s*[:.]?\s*([^\n|]+)/i);
  const { dl20B: supplierDl20B, dl21B: supplierDl21B } = splitDrugLicenses(supplierDlMatch?.[1] || "");

  // Buyer Block from rightText or Party Name section
  const buyerText = rightText || allText;
  const buyerNameMatch = buyerText.match(/(?:Party\s*Name\s*[:.]?\s*\n?|GST\s*INVOICE\s+)([A-Z][A-Z0-9\s.&()-]{4,60})/i);
  const buyerName = buyerNameMatch ? buyerNameMatch[1].split(/[\r\n]/)[0].trim() : null;
  const buyerPhoneMatch = buyerText.match(/PHONE\s*[:.]?\s*([\d.,\s/-]{8,45})/i);
  const buyerLicMatch = buyerText.match(/Licen[cs]e\s*N[Oo]\.?\s*[:.]?\s*([^\n]+)/i);

  // Header & Logistics Fields
  const invoiceNoMatch = allText.match(/Invoice\s*No\.?\s*[:.|]*\s*([A-Z0-9/_-]{4,})/i);
  const invDateMatch = allText.match(/Invoice\s*Date\s*[:.|]*\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i);
  const dueDateMatch = allText.match(/Due\s*Date\s*[:.|]*\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i);
  const lrDateMatch = allText.match(/L\.?\s*R\.?\s*Date\s*[:.|]*\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i);
  const lrNoMatch = allText.match(/L\.?\s*R\.?\s*No\.?\s*[:.|]*\s*([A-Z0-9/_-]{2,})/i);
  const orderDateMatch = allText.match(/Order\s*Date\s*[:.|]*\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i);
  const orderNoMatch = allText.match(/Order\s*No\.?\s*[:.|]*\s*([A-Z0-9/_-]{2,})/i);
  const casesMatch = allText.match(/Cases\s*[:.|]*\s*(\d{1,5})/i);
  const transportMatch = allText.match(/Transport\s*[:-]+\s*([^\n|]*)/i);
  const weightMatch = allText.match(/WEIGHT\s*[:.]?\s*([A-Z0-9.\s]{1,20})/i);
  const ewbMatch = allText.match(/E[-\s]?W(?:A)?Y\s*BILL\s*NO\.?\s*[:.]?\s*([A-Z0-9]{6,20})/i);
  const deliveryAtMatch = allText.match(/Delivery\s*At\s*[:.]?\s*([^\n]+)/i);
  const noteMatch = normalizedText.match(/NOTE\s*[:.]?\s*([^\n]+)/i);

  const invoiceNoRaw = invoiceNoMatch?.[1]?.trim() || "";
  const invoiceNo = /^(L\.?R\.?|Date|No|Cases)$/i.test(invoiceNoRaw) ? "" : invoiceNoRaw;
  const lrNoRaw = lrNoMatch?.[1]?.trim() || "";
  const lrNo = /^(Invoice|Date|Cases|Order|L\.?R\.?)$/i.test(lrNoRaw) ? "" : lrNoRaw;
  const orderNoRaw = orderNoMatch?.[1]?.trim() || "";
  const orderNo = /^(Date|Cases|Due|L\.?R\.?)$/i.test(orderNoRaw) ? "" : orderNoRaw;

  const transportClean = (transportMatch?.[1] || "")
    .replace(/Delivery\s*Att?/i, "")
    .replace(/WEIGHT.*$/i, "")
    .trim();
  const weightClean = (weightMatch?.[1] || "").replace(/D\.?L\.?\s*NO\.?/i, "").trim();

  const paymentTermsType: "CREDIT" | "CASH" =
    /\bCASH\b/i.test(allText) && !/\bCREDIT\b/i.test(allText) ? "CASH" : "CREDIT";

  const ackNoMatch = normalizedText.match(/ACK\s*NO\.?\s*[:.]?\s*([A-Z0-9-]{4,})/i);
  const ackDateMatch = normalizedText.match(/ACK\s*DATE\s*[:.]?\s*(\d{1,2}[\/.-]\d{1,2}[\/.-]\d{2,4})/i);
  const irnNoMatch = normalizedText.match(/IRN\s*NO\.?\s*[:.]?\s*([a-f0-9]{20,64})/i);

  // 3. Parse Line Items
  const items: PurchaseLineInput[] = [];
  const footerStartIdx = lines.findIndex(
    (l, idx) => idx > Math.max(0, tableStartIdx) && /^(?:\|\s*)?(?:CLASS|IGST\s*5|OUR\s*BANK\s*DETAILS)/i.test(l.trim())
  );
  const tableLines = lines.slice(
    tableStartIdx >= 0 ? tableStartIdx : 0,
    footerStartIdx > 0 ? footerStartIdx : lines.length
  );

  for (const tl of tableLines) {
    const parsedRow = parseInvoiceLineRow(tl, items.length + 1);
    if (parsedRow) {
      items.push(parsedRow);
    }
  }

  if (items.length === 0) {
    warnings.push(
      "Could not detect structured table rows cleanly from scan text — verify bill preview or import Excel/CSV template."
    );
  }

  // 4. Footer Bank, Terms & Totals
  const bankLineMatch = normalizedText.match(
    /(?:OUR\s*BANK\s*DETAILS[^\n]*\n)?([^\n]*?(?:BANK|HDFC|ICICI|SBI|AXIS|KOTAK|PNB)[^\n]*A\/?C\s*[:.]?\s*\d{6,24}[^\n]*)/i
  );
  const rawBankLine = bankLineMatch ? bankLineMatch[1].trim() : "";
  const acMatch = rawBankLine.match(/A\/?C\s*[:.]?\s*(\d{6,24})/i);
  const ifscMatch = rawBankLine.match(/IFSC\s*[:-]?\s*([A-Z]{4}0[A-Z0-9]{6})/i);
  let bankName: string | null = null;
  let bankBranch: string | null = null;
  if (rawBankLine) {
    const beforeAc = rawBankLine.split(/A\/?C/i)[0]?.trim();
    if (beforeAc) bankName = beforeAc;
    if (ifscMatch) {
      const afterIfsc = rawBankLine
        .slice(rawBankLine.indexOf(ifscMatch[1]) + ifscMatch[1].length)
        .replace(/^[,\s-]+/, "")
        .replace(/Grand\s*Total[\s\S]*$/i, "")
        .trim();
      if (afterIfsc) bankBranch = afterIfsc;
    }
  }

  const lateInterestMatch = normalizedText.match(/(\d{1,2}(?:\.\d+)?)\s*%\s*interest/i);
  const jurisdictionMatch = normalizedText.match(
    /disputes?\s+subjects?\s+to\s+([A-Za-z\s]{3,30}?)\s+Jurisdiction/i
  );
  const territorialMatch = normalizedText.match(
    /((?:Above\s+goods\s+can\s+be\s+sold|within\s+the\s+district\s+territory)[^\n]+)/i
  );
  const termsBlockMatch = normalizedText.match(
    /Terms\s*&\s*Conditions\s*([\s\S]{10,600}?)(?:ACK\s*NO|FOR\s+|Grand\s*Total)/i
  );

  const printedTotalItemsMatch = normalizedText.match(/Total\s*Items\s*[:.-]+\s*(\d+)/i);
  const printedTotalQtyMatch = normalizedText.match(/Total\s*Qty\s*[:.-]+\s*(\d+)/i);
  const printedTaxableMatch = normalizedText.match(/TOTAL\s+([\d,]+\.\d{2})/i);
  const printedGstMatch = normalizedText.match(/(?:IGST\s*PAYA?B?L?E?|GST\s*PAYA?B?L?E?)\s+([\d,]+\.\d{2})/i);
  const printedDisMatch = normalizedText.match(/DIS\s*AMT\.?\s+([\d,]+\.\d{2})/i);
  const printedRoundOffMatch = normalizedText.match(/Round\s*off\s+(-?[\d,]+\.\d{2})/i);
  const printedCrDrMatch = normalizedText.match(/CR\/?DR\s*NOTE\s+(-?[\d,]+\.\d{2})/i);
  const printedGrandTotalMatch = normalizedText.match(/Gr\s*and\s*Total[\s\S]{0,280}?\b([\d,]+\.\d{2})\b/i);
  const wordsMatch = normalizedText.match(/(Rs\.?\s*[A-Za-z\s-]+only)/i);

  const printedTotalTaxable = printedTaxableMatch ? cleanNum(printedTaxableMatch[1]) : null;
  const printedGstPayable = printedGstMatch ? cleanNum(printedGstMatch[1]) : null;
  const printedRoundOff = printedRoundOffMatch ? cleanNum(printedRoundOffMatch[1]) : null;
  const printedCrDrNote = printedCrDrMatch ? cleanNum(printedCrDrMatch[1]) : null;
  const printedGrandTotal = printedGrandTotalMatch ? cleanNum(printedGrandTotalMatch[1]) : null;
  const printedTotalItems = printedTotalItemsMatch ? Number(printedTotalItemsMatch[1]) : null;
  const printedTotalQty = printedTotalQtyMatch ? Number(printedTotalQtyMatch[1]) : null;

  const summary = computePurchaseInvoiceSummary(items, {
    supplierGstin,
    companyGstin: buyerGstin,
    crDrNoteAmount: Number.isFinite(printedCrDrNote as number) ? Number(printedCrDrNote) : 0,
    explicitRoundOff: Number.isFinite(printedRoundOff as number) ? Number(printedRoundOff) : null,
  });

  const taxableMatch = printedTotalTaxable != null && Math.abs(summary.taxableTotal - printedTotalTaxable) <= 0.1;
  const gstMatch = printedGstPayable != null && Math.abs(summary.totalGst - printedGstPayable) <= 0.1;
  const grandTotalMatch = printedGrandTotal != null && Math.abs(summary.grandTotal - printedGrandTotal) <= 0.5;
  const itemsMatch = printedTotalItems != null && summary.totalItems === printedTotalItems;
  const qtyMatch = printedTotalQty != null && summary.totalQty === printedTotalQty;

  if (printedGrandTotal != null && !grandTotalMatch && items.length > 0) {
    warnings.push(
      `Audit check: Computed Grand Total ₹${summary.grandTotal.toFixed(2)} differs from printed ₹${printedGrandTotal.toFixed(2)}. Review flagged numbers.`
    );
  }
  if (printedTotalItems != null && !itemsMatch) {
    warnings.push(
      `Audit check: Extracted ${summary.totalItems} rows vs ${printedTotalItems} printed Total Items.`
    );
  }

  const parsedInvoiceDate = normalizeDateToken(invDateMatch?.[1]) || new Date().toISOString().slice(0, 10);
  const parsedDueDate = normalizeDateToken(dueDateMatch?.[1]) || parsedInvoiceDate;

  let fieldsExtractedCount = 0;
  [
    supplierName,
    supplierGstin,
    supplierDl20B,
    acMatch?.[1],
    ifscMatch?.[1],
    invoiceNo,
    parsedInvoiceDate,
    buyerGstin,
    jurisdictionMatch?.[1],
  ].forEach((v) => {
    if (v) fieldsExtractedCount += 1;
  });
  fieldsExtractedCount += items.length;

  return {
    engine: options?.engine ?? "TEXT_PARSER",
    confidence: options?.confidence ?? 100,
    rawText: normalizedText,
    supplier: {
      name: supplierName,
      tagline: supplierTagline,
      address: addressParts.join(", "),
      phone: supplierPhoneMatch ? supplierPhoneMatch[1].trim() : null,
      email: supplierEmail,
      gstin: supplierGstin,
      stateCode: supplierGstin ? supplierGstin.slice(0, 2) : null,
      dlNo20B: supplierDl20B,
      dlNo21B: supplierDl21B,
      bankName,
      bankBranch,
      accountNo: acMatch ? acMatch[1] : null,
      ifscCode: ifscMatch ? ifscMatch[1].toUpperCase() : null,
      creditDays: 30,
      lateInterestPct: lateInterestMatch ? Number(lateInterestMatch[1]) : 24,
      jurisdictionCity: jurisdictionMatch ? jurisdictionMatch[1].trim().toUpperCase() : null,
      territorialRestrictionNote: territorialMatch ? territorialMatch[1].trim() : null,
      defaultTerms: termsBlockMatch ? termsBlockMatch[1].trim() : null,
    },
    buyer: {
      name: buyerName,
      address: null,
      phone: buyerPhoneMatch ? buyerPhoneMatch[1].trim() : null,
      gstin: buyerGstin,
      licenseNos: buyerLicMatch ? buyerLicMatch[1].trim() : null,
    },
    header: {
      invoiceNo,
      invoiceType: /\bCREDIT\s*NOTE\b/i.test(allText) ? "CREDIT NOTE" : "GST INVOICE",
      paymentTermsType,
      invoiceDate: parsedInvoiceDate,
      dueDate: parsedDueDate,
      orderNo,
      orderDate: normalizeDateToken(orderDateMatch?.[1]),
      lrNo,
      lrDate: normalizeDateToken(lrDateMatch?.[1]),
      cases: casesMatch ? Number(casesMatch[1]) || 0 : 0,
      transport: transportClean,
      weight: weightClean,
      eWayBillNo: ewbMatch ? ewbMatch[1].trim() : "",
      deliveryAt: deliveryAtMatch ? deliveryAtMatch[1].trim() : "",
      specialNote: noteMatch ? noteMatch[1].trim() : "",
      ackNo: ackNoMatch ? ackNoMatch[1].trim() : "",
      ackDate: normalizeDateToken(ackDateMatch?.[1]),
      irnNo: irnNoMatch ? irnNoMatch[1].trim() : "",
    },
    items,
    footer: {
      printedTotalTaxable,
      printedDiscountAmount: printedDisMatch ? cleanNum(printedDisMatch[1]) : null,
      printedGstPayable,
      printedRoundOff,
      printedCrDrNote,
      printedGrandTotal,
      printedTotalItems,
      printedTotalQty,
      printedAmountInWords: wordsMatch ? wordsMatch[1].trim() : null,
    },
    reconciliation: {
      computedTaxable: round2(summary.taxableTotal),
      computedGst: round2(summary.totalGst),
      computedGrandTotal: round2(summary.grandTotal),
      computedItems: summary.totalItems,
      computedQty: summary.totalQty,
      taxableMatch,
      gstMatch,
      grandTotalMatch,
      itemsMatch,
      qtyMatch,
      fieldsExtractedCount,
    },
    warnings,
  };
}

async function runTesseractOnImageBuffer(buffer: Buffer): Promise<{ text: string; confidence: number }> {
  let ocrInputBuffer: Buffer = buffer;
  try {
    const sharpMod: any = await import("sharp");
    const sharpFn = sharpMod.default || sharpMod;
    const img = sharpFn(buffer).rotate();
    const meta = await img.metadata();
    const targetWidth = meta?.width && meta.width < 2600 ? 2800 : meta?.width;
    ocrInputBuffer = await img
      .resize(targetWidth ? { width: targetWidth, kernel: "lanczos3" } : undefined)
      .grayscale()
      .normalize()
      .png()
      .toBuffer();
  } catch {
    ocrInputBuffer = buffer;
  }

  const { createWorker } = await import("tesseract.js");
  const worker = await createWorker("eng", 1, {
    cachePath: process.cwd(),
  });
  try {
    await worker.setParameters({
      preserve_interword_spaces: "1",
    });
    const {
      data: { text, confidence },
    } = await worker.recognize(ocrInputBuffer);

    return {
      text: String(text || ""),
      confidence: Math.round(Number(confidence || 0)),
    };
  } finally {
    await worker.terminate();
  }
}

export async function scanInvoiceDocumentBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType?: string
): Promise<ScannedPharmaInvoiceResult> {
  const lower = (fileName || "").toLowerCase();
  const isPdf = lower.endsWith(".pdf") || mimeType === "application/pdf";

  if (isPdf) {
    const { PDFParse } = await import("pdf-parse");
    const parser = new PDFParse({ data: buffer });
    try {
      const textResult = await parser.getText({ cellSeparator: " " });
      const extractedText = String(textResult?.text || "").trim();

      if (extractedText.length >= 30) {
        return parsePharmaInvoiceText(extractedText, {
          engine: "PDF_TEXT",
          confidence: 98,
          fileName,
        });
      }

      // Image-only scanned PDF fallback: rasterize pages -> local Tesseract OCR
      const shots = await parser.getScreenshot({ desiredWidth: 2600, first: 2, imageBuffer: true, imageDataUrl: false });
      const pageBuffers = (shots?.pages || [])
        .map((pg: any) => (pg?.data ? Buffer.from(pg.data) : null))
        .filter((b): b is Buffer => Boolean(b));

      if (pageBuffers.length > 0) {
        const pageTexts: string[] = [];
        let confSum = 0;
        for (const pBuf of pageBuffers) {
          const ocr = await runTesseractOnImageBuffer(pBuf);
          if (ocr.text.trim()) pageTexts.push(ocr.text);
          confSum += ocr.confidence;
        }
        const combined = pageTexts.join("\n").trim();
        if (combined.length >= 15) {
          return parsePharmaInvoiceText(combined, {
            engine: "TESSERACT_OCR",
            confidence: Math.round(confSum / pageBuffers.length),
            fileName,
          });
        }
      }

      const emptyRes = parsePharmaInvoiceText("", {
        engine: "PDF_TEXT",
        confidence: 0,
        fileName,
      });
      emptyRes.warnings = [
        "Could not extract text from this PDF. Export or screenshot the bill page as PNG/JPG for local OCR scanning, or import rows via Excel/CSV.",
      ];
      return emptyRes;
    } finally {
      await parser.destroy();
    }
  }

  const ocr = await runTesseractOnImageBuffer(buffer);
  return parsePharmaInvoiceText(ocr.text, {
    engine: "TESSERACT_OCR",
    confidence: ocr.confidence,
    fileName,
  });
}
