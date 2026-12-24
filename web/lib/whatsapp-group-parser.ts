import crypto from "crypto";

export type IntakeEventType =
  | "BOXES_PLACED"
  | "PRODUCT_PLACED"
  | "SAMPLE_GIVEN"
  | "CASH_COLLECTED"
  | "UNKNOWN";

export interface ParserEmployeeRef {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  role: string;
  isActive: boolean;
}

export interface ParserProductRef {
  id: string;
  name: string;
  sku: string;
}

export interface ParserChemistRef {
  id: string;
  name: string;
  billingName?: string | null;
}

export interface ParserDoctorRef {
  id: string;
  fullName: string;
}

export interface RawWhatsAppMessage {
  messageId?: string | null;
  senderPhone?: string | null;
  senderName?: string | null;
  text: string;
  timestamp: Date;
}

export interface ParsedGroupIntakeEvent {
  dedupeKey: string;
  messageId: string | null;
  messageTimestamp: Date;
  senderPhone: string | null;
  senderName: string | null;
  rawMessage: string;
  eventType: IntakeEventType;
  employeeId: string | null;
  chemistId: string | null;
  chemistNameRaw: string | null;
  doctorId: string | null;
  doctorNameRaw: string | null;
  productId: string | null;
  productNameRaw: string | null;
  quantity: number | null;
  amount: number | null;
  confidence: number;
}

export interface ParserCatalog {
  employees: ParserEmployeeRef[];
  products: ParserProductRef[];
  chemists: ParserChemistRef[];
  doctors: ParserDoctorRef[];
}

function normText(value: string | null | undefined): string {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function last10Digits(phone: string | null | undefined): string {
  const digits = String(phone || "").replace(/\D/g, "");
  return digits.length >= 10 ? digits.slice(-10) : digits;
}

function parseWhatsAppDateTime(datePart: string, timePart: string): Date {
  const dMatch = datePart.trim().match(/^(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{2,4})$/);
  const tMatch = timePart
    .replace(/\u202f/g, " ")
    .trim()
    .match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);

  if (!dMatch) return new Date();
  let day = parseInt(dMatch[1], 10);
  let month = parseInt(dMatch[2], 10);
  let year = parseInt(dMatch[3], 10);
  if (year < 100) year += 2000;
  // Swap only if clearly MM/DD
  if (month > 12 && day <= 12) {
    const tmp = day;
    day = month;
    month = tmp;
  }

  let hour = 12;
  let min = 0;
  let sec = 0;
  if (tMatch) {
    hour = parseInt(tMatch[1], 10);
    min = parseInt(tMatch[2], 10);
    sec = tMatch[3] ? parseInt(tMatch[3], 10) : 0;
    const mer = tMatch[4]?.toLowerCase();
    if (mer === "pm" && hour < 12) hour += 12;
    if (mer === "am" && hour === 12) hour = 0;
  }

  // Interpret WhatsApp local group timestamps as IST (UTC+05:30)
  const utcMs = Date.UTC(year, month - 1, day, hour, min, sec) - 5.5 * 60 * 60 * 1000;
  const dt = new Date(utcMs);
  return Number.isNaN(dt.getTime()) ? new Date() : dt;
}

/**
 * Parses WhatsApp `.txt` chat exports (Android 12h/24h & iOS bracket format)
 * as well as raw single/multi-line copy-pasted messages.
 */
export function parseWhatsAppChatText(rawText: string): RawWhatsAppMessage[] {
  const lines = String(rawText || "").replace(/\r\n/g, "\n").split("\n");
  const messages: RawWhatsAppMessage[] = [];
  let current: RawWhatsAppMessage | null = null;

  const androidRe =
    /^(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:[\s\u202f]*(?:am|pm))?)\s*[-–]\s*([^:]+):\s*(.*)$/i;
  const iosRe =
    /^\[(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:[\s\u202f]*(?:am|pm))?)\]\s*([^:]+):\s*(.*)$/i;
  const systemRe =
    /^(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?(?:[\s\u202f]*(?:am|pm))?)\s*[-–]\s*/i;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const match = line.match(iosRe) || line.match(androidRe);
    if (match) {
      if (current) messages.push(current);
      const [, datePart, timePart, senderRaw, body] = match;
      const cleanBody = body.trim();
      if (!cleanBody || cleanBody === "<Media omitted>") {
        current = null;
        continue;
      }
      const digitsOnly = last10Digits(senderRaw);
      const looksLikePhone = /^\+?[\d\s\-()]{10,}$/.test(senderRaw.trim());
      current = {
        senderPhone: looksLikePhone ? digitsOnly : null,
        senderName: looksLikePhone ? null : senderRaw.trim(),
        text: cleanBody,
        timestamp: parseWhatsAppDateTime(datePart, timePart),
      };
      continue;
    }

    // Ignore WhatsApp system lines ("Messages and calls are end-to-end encrypted", "... joined")
    if (systemRe.test(line)) {
      if (current) messages.push(current);
      current = null;
      continue;
    }

    if (current) {
      current.text = `${current.text}\n${line}`;
    } else {
      // Raw pasted line without timestamp; handle optional "Sender: message"
      const simpleSender = line.match(/^([A-Za-z][A-Za-z\s.]{1,35}):\s+(.+)$/);
      if (simpleSender && !/^(sample|samples|given|placed|box|boxes|cash|collected|date|chemist|doctor|dr)$/i.test(simpleSender[1].trim())) {
        messages.push({
          senderPhone: null,
          senderName: simpleSender[1].trim(),
          text: simpleSender[2].trim(),
          timestamp: new Date(),
        });
      } else {
        messages.push({
          senderPhone: null,
          senderName: null,
          text: line,
          timestamp: new Date(),
        });
      }
    }
  }

  if (current) messages.push(current);
  return messages;
}

export function matchEmployeeFromSender(
  senderPhone: string | null | undefined,
  senderName: string | null | undefined,
  employees: ParserEmployeeRef[]
): { employeeId: string | null; score: number } {
  const targetPhone = last10Digits(senderPhone);
  if (targetPhone.length === 10) {
    const matches = employees.filter((e) => last10Digits(e.phone) === targetPhone);
    if (matches.length > 0) {
      // Prefer active MR first (avoids Admin phone collision on shared numbers), then inactive MR, then active staff
      const best =
        matches.find((e) => e.isActive && e.role === "MR") ||
        matches.find((e) => e.role === "MR") ||
        matches.find((e) => e.isActive) ||
        matches[0];
      return { employeeId: best.id, score: best.role === "MR" && best.isActive ? 1.0 : 0.85 };
    }
  }

  const targetName = normText(senderName);
  if (targetName) {
    const ranked = employees
      .map((e) => {
        const full = normText(`${e.firstName} ${e.lastName}`);
        const first = normText(e.firstName);
        const last = normText(e.lastName);
        let s = 0;
        if (full && targetName === full) s = 0.98;
        else if (full && (targetName.includes(full) || full.includes(targetName))) s = 0.9;
        else if (last && last.length >= 4 && targetName.includes(last) && first && targetName.includes(first)) s = 0.92;
        else if (last && last.length >= 4 && targetName.includes(last)) s = 0.72;
        else if (first && first.length >= 4 && !/^(abdul|mohammed|mohd|dr|mr)$/.test(first) && targetName.includes(first)) {
          s = 0.7;
        }
        if (s > 0 && e.isActive && e.role === "MR") s += 0.02;
        return { emp: e, score: Math.min(1, s) };
      })
      .filter((x) => x.score >= 0.7)
      .sort((a, b) => b.score - a.score);
    if (ranked.length > 0) return { employeeId: ranked[0].emp.id, score: ranked[0].score };
  }

  return { employeeId: null, score: 0 };
}

export function matchProductFromText(
  text: string,
  products: ParserProductRef[]
): { productId: string | null; productNameRaw: string | null; score: number } {
  const clean = normText(text);
  if (!clean) return { productId: null, productNameRaw: null, score: 0 };

  let best: { id: string; name: string; score: number } | null = null;
  for (const p of products) {
    const pName = normText(p.name);
    const pCompact = pName.replace(/\s+/g, "");
    const cleanCompact = clean.replace(/\s+/g, "");
    const pSku = normText(p.sku);
    let score = 0;

    if (pName && clean.includes(pName)) {
      score = 0.98;
    } else if (pCompact.length >= 5 && cleanCompact.includes(pCompact)) {
      score = 0.95;
    } else if (pSku.length >= 4 && clean.includes(pSku)) {
      score = 0.94;
    } else {
      // Handle short "meta*" forms e.g. "meta p" -> Metace-P, "meta sp" -> Metace-SP, "meta 200" -> Metacef-200
      const pTokens = pName.split(" ").filter((t) => t.length > 0);
      if (pTokens.length >= 2) {
        const suffix = pTokens[pTokens.length - 1];
        const stem = pTokens[0];
        const suffixPattern = new RegExp(`\\bmeta(?:ce|cef|col|mox)?\\s*${suffix}\\b`, "i");
        if (suffixPattern.test(clean) && (stem.startsWith("meta") || pCompact.includes("meta"))) {
          score = 0.88;
        }
      }
      if (score === 0 && clean.includes("metacef") && pName.includes("metacef")) score = 0.86;
      if (score === 0 && clean.includes("metacol") && pName.includes("metacol")) score = 0.86;
      if (score === 0 && clean.includes("metamox") && pName.includes("metamox")) score = 0.86;
      if (score === 0 && clean.includes("pantometa") && pName.includes("pantometa")) score = 0.88;
      if (score === 0 && clean.includes("rabemeta") && pName.includes("rabemeta")) score = 0.88;
    }

    if (score > 0 && (!best || score > best.score || (score === best.score && pName.length > normText(best.name).length))) {
      best = { id: p.id, name: p.name, score };
    }
  }

  if (best) return { productId: best.id, productNameRaw: best.name, score: best.score };

  // Capture raw `meta*` mention even if it doesn't map uniquely yet
  const metaMatch = text.match(/\b((?:panto|rabe)?meta[a-z0-9\-]*(?:\s+(?:p|sp|dsr|cv|200|650))?)\b/i);
  return {
    productId: null,
    productNameRaw: metaMatch ? metaMatch[1].trim() : null,
    score: 0,
  };
}

const STOP_WORDS = new Set([
  "m", "s", "ms", "medical", "medicals", "general", "store", "stores", "pharmacy", "hall",
  "chemist", "clinic", "hospital", "wholesale", "retail", "and", "the", "new", "shop", "at", "dr",
]);

function significantTokens(text: string): string[] {
  return normText(text)
    .split(" ")
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function matchAccountFromText(
  text: string,
  chemists: ParserChemistRef[],
  doctors: ParserDoctorRef[]
): {
  chemistId: string | null;
  chemistNameRaw: string | null;
  doctorId: string | null;
  doctorNameRaw: string | null;
  score: number;
} {
  const clean = normText(text);
  const textWords = new Set(clean.split(" ").filter(Boolean));
  let bestChem: { id: string; name: string; score: number } | null = null;

  for (const c of chemists) {
    const rawName = c.name?.trim();
    if (!rawName || /^(address|name|shop|store|n\/?a|unknown)$/i.test(rawName)) continue;
    const cNorm = normText(rawName);
    const sig = significantTokens(rawName);
    if (sig.length === 0) continue;

    let score = 0;
    if (cNorm.length >= 4 && clean.includes(cNorm)) {
      score = 0.96;
    } else {
      const matched = sig.filter((t) => textWords.has(t) || (t.length >= 4 && clean.includes(t)));
      const ratio = matched.length / sig.length;
      if (matched.length >= 2 && ratio >= 0.6) score = 0.72 + ratio * 0.2;
      else if (sig.length === 1 && matched.length === 1 && sig[0].length >= 4) score = 0.78;
    }

    if (score > 0 && (!bestChem || score > bestChem.score)) {
      bestChem = { id: c.id, name: rawName, score: Math.min(0.96, score) };
    }
  }

  let bestDoc: { id: string; name: string; score: number } | null = null;
  const hasDrHint = /\bdr\.?\s+/i.test(text);
  if (hasDrHint) {
    for (const d of doctors) {
      const dClean = normText(d.fullName.replace(/^dr\.?\s+/i, ""));
      const dTokens = dClean.split(" ").filter((t) => t.length >= 3);
      if (dTokens.length === 0) continue;
      if (dClean.length >= 4 && clean.includes(dClean)) {
        bestDoc = { id: d.id, name: d.fullName, score: 0.92 };
        break;
      }
      const matched = dTokens.filter((t) => textWords.has(t));
      if (matched.length >= 1 && matched.length / dTokens.length >= 0.6) {
        const s = 0.75 + (matched.length / dTokens.length) * 0.15;
        if (!bestDoc || s > bestDoc.score) bestDoc = { id: d.id, name: d.fullName, score: s };
      }
    }
  }

  // Fallback raw "at <Shop>" extraction if DB match missed
  const atMatch = text.match(/\b(?:at|from|to)\s+([A-Za-z][A-Za-z0-9\s.&'-]{2,40}?)(?=\s*(?:[,.;\n]|cash|rs\.?|₹|sample|box|placed|$))/i);
  const rawShop = atMatch ? atMatch[1].trim() : null;

  return {
    chemistId: bestChem?.id ?? null,
    chemistNameRaw: bestChem?.name ?? (!bestDoc ? rawShop : null),
    doctorId: bestDoc?.id ?? null,
    doctorNameRaw: bestDoc?.name ?? null,
    score: Math.max(bestChem?.score ?? 0, bestDoc?.score ?? 0),
  };
}

function extractCashAmount(text: string): number | null {
  const rsMatch = text.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/i);
  if (rsMatch) {
    const val = parseFloat(rsMatch[1].replace(/,/g, ""));
    if (val > 0) return val;
  }
  const slashMatch = text.match(/\b([\d,]+(?:\.\d{1,2})?)\s*\/-/);
  if (slashMatch) {
    const val = parseFloat(slashMatch[1].replace(/,/g, ""));
    if (val > 0) return val;
  }
  const cashNumMatch = text.match(/(?:cash|collect(?:ed|ion)?|payment|paid|received|rcvd)\D{0,18}([\d,]+(?:\.\d{1,2})?)/i);
  if (cashNumMatch) {
    const val = parseFloat(cashNumMatch[1].replace(/,/g, ""));
    if (val > 0) return val;
  }
  const preCashMatch = text.match(/\b([\d,]+(?:\.\d{1,2})?)\s*(?:cash|collected|received|rcvd)\b/i);
  if (preCashMatch) {
    const val = parseFloat(preCashMatch[1].replace(/,/g, ""));
    if (val > 0) return val;
  }
  return null;
}

function extractQuantityNear(text: string, keywordRe: RegExp): number | null {
  const after = text.match(new RegExp(`(?:${keywordRe.source})\\s*(?:of|:|-)?\\s*(\\d{1,4})\\b`, "i"));
  if (after) return parseInt(after[1], 10);
  const before = text.match(new RegExp(`\\b(\\d{1,4})\\s*(?:nos?|pcs?|strips?|qty)?\\s*(?:${keywordRe.source})`, "i"));
  if (before) return parseInt(before[1], 10);
  return null;
}

function splitClauses(text: string): string[] {
  const rawParts = text
    .split(/[\n;]+|,(?!\d)|\s+\|\s+|\s+&\s+(?=(?:given|sample|placed|box|cash|collect|paid|rs|₹))/i)
    .map((p) => p.trim())
    .filter(Boolean);
  return rawParts.length > 0 ? rawParts : [text.trim()];
}

export function buildIntakeDedupeKey(
  msg: RawWhatsAppMessage,
  eventType: IntakeEventType,
  eventIndex: number
): string {
  const base = msg.messageId
    ? `msg:${msg.messageId}:${eventIndex}:${eventType}`
    : `txt:${last10Digits(msg.senderPhone)}|${normText(msg.senderName)}|${msg.timestamp.toISOString().slice(0, 16)}|${normText(msg.text)}|${eventIndex}:${eventType}`;
  return crypto.createHash("sha256").update(base).digest("hex").slice(0, 40);
}

/**
 * Extracts one or more structured field events (SAMPLE_GIVEN, BOXES_PLACED,
 * PRODUCT_PLACED for `meta*` products, CASH_COLLECTED) from a single WhatsApp message.
 */
export function parseGroupMessageEvents(
  msg: RawWhatsAppMessage,
  catalog: ParserCatalog
): ParsedGroupIntakeEvent[] {
  const senderMatch = matchEmployeeFromSender(msg.senderPhone, msg.senderName, catalog.employees);
  const fullAccount = matchAccountFromText(msg.text, catalog.chemists, catalog.doctors);
  const clauses = splitClauses(msg.text);
  const events: ParsedGroupIntakeEvent[] = [];

  for (const clause of clauses) {
    const hasSample = /\b(?:given\s+samples?|samples?\s+given|samples?|smp)\b/i.test(clause);
    const hasBoxes = /\b(?:boxes?|box|bx|cartons?)\b/i.test(clause);
    const hasCash = /\b(?:cash|collect(?:ed|ion)?|payment|paid|received|rcvd)\b/i.test(clause) || /₹|\brs\.?\s*\d|\d+\s*\/-/i.test(clause);
    const hasPlaced = /\b(?:placed|place|kept|put)\b/i.test(clause);

    const clauseProduct = matchProductFromText(clause, catalog.products);
    const clauseAccount = matchAccountFromText(clause, catalog.chemists, catalog.doctors);
    const chemistId = clauseAccount.chemistId ?? fullAccount.chemistId;
    const chemistNameRaw = clauseAccount.chemistNameRaw ?? fullAccount.chemistNameRaw;
    const doctorId = clauseAccount.doctorId ?? fullAccount.doctorId;
    const doctorNameRaw = clauseAccount.doctorNameRaw ?? fullAccount.doctorNameRaw;

    let emittedForClause = false;

    if (hasSample) {
      const qty = extractQuantityNear(clause, /samples?|smp|given/) ?? 1;
      const conf = computeConfidence(senderMatch.score, clauseProduct.score, chemistId || doctorId ? 0.85 : 0, qty > 0);
      events.push({
        dedupeKey: buildIntakeDedupeKey(msg, "SAMPLE_GIVEN", events.length),
        messageId: msg.messageId ?? null,
        messageTimestamp: msg.timestamp,
        senderPhone: msg.senderPhone ?? null,
        senderName: msg.senderName ?? null,
        rawMessage: msg.text,
        eventType: "SAMPLE_GIVEN",
        employeeId: senderMatch.employeeId,
        chemistId,
        chemistNameRaw,
        doctorId,
        doctorNameRaw,
        productId: clauseProduct.productId,
        productNameRaw: clauseProduct.productNameRaw,
        quantity: qty,
        amount: null,
        confidence: conf,
      });
      emittedForClause = true;
    }

    if (hasBoxes) {
      const qty = extractQuantityNear(clause, /boxes?|box|bx|cartons?/) ?? 1;
      const conf = computeConfidence(senderMatch.score, clauseProduct.score || 0.5, chemistId || doctorId ? 0.85 : 0, qty > 0);
      events.push({
        dedupeKey: buildIntakeDedupeKey(msg, "BOXES_PLACED", events.length),
        messageId: msg.messageId ?? null,
        messageTimestamp: msg.timestamp,
        senderPhone: msg.senderPhone ?? null,
        senderName: msg.senderName ?? null,
        rawMessage: msg.text,
        eventType: "BOXES_PLACED",
        employeeId: senderMatch.employeeId,
        chemistId,
        chemistNameRaw,
        doctorId,
        doctorNameRaw,
        productId: clauseProduct.productId,
        productNameRaw: clauseProduct.productNameRaw,
        quantity: qty,
        amount: null,
        confidence: conf,
      });
      emittedForClause = true;
    } else if (hasPlaced && (clauseProduct.productId || clauseProduct.productNameRaw)) {
      let qty = extractQuantityNear(clause, /placed|place|kept|put/);
      if (qty === null) {
        const trailingQty = clause.match(/(?:^|[\s\-:])(\d{1,3})\s*(?:nos?|pcs?|strips?|qty|box(?:es)?)?\s*$/i);
        const rawProd = normText(clauseProduct.productNameRaw);
        if (trailingQty && (!rawProd || !rawProd.endsWith(trailingQty[1]))) {
          qty = parseInt(trailingQty[1], 10);
        }
      }
      qty = qty ?? 1;
      const conf = computeConfidence(senderMatch.score, clauseProduct.score, chemistId || doctorId ? 0.85 : 0, qty > 0);
      events.push({
        dedupeKey: buildIntakeDedupeKey(msg, "PRODUCT_PLACED", events.length),
        messageId: msg.messageId ?? null,
        messageTimestamp: msg.timestamp,
        senderPhone: msg.senderPhone ?? null,
        senderName: msg.senderName ?? null,
        rawMessage: msg.text,
        eventType: "PRODUCT_PLACED",
        employeeId: senderMatch.employeeId,
        chemistId,
        chemistNameRaw,
        doctorId,
        doctorNameRaw,
        productId: clauseProduct.productId,
        productNameRaw: clauseProduct.productNameRaw,
        quantity: qty,
        amount: null,
        confidence: conf,
      });
      emittedForClause = true;
    }

    if (hasCash) {
      const amount = extractCashAmount(clause);
      if (amount !== null && amount > 0) {
        const conf = computeConfidence(senderMatch.score, 0.9, chemistId ? 0.9 : 0, true);
        events.push({
          dedupeKey: buildIntakeDedupeKey(msg, "CASH_COLLECTED", events.length),
          messageId: msg.messageId ?? null,
          messageTimestamp: msg.timestamp,
          senderPhone: msg.senderPhone ?? null,
          senderName: msg.senderName ?? null,
          rawMessage: msg.text,
          eventType: "CASH_COLLECTED",
          employeeId: senderMatch.employeeId,
          chemistId,
          chemistNameRaw,
          doctorId: null,
          doctorNameRaw: null,
          productId: null,
          productNameRaw: null,
          quantity: null,
          amount,
          confidence: conf,
        });
        emittedForClause = true;
      }
    }

    // If single clause had no recognized keyword but matches nothing yet, ignore chatter unless message looks actionable
    void emittedForClause;
  }

  return events;
}

function computeConfidence(
  senderScore: number,
  itemScore: number,
  accountScore: number,
  hasNumericValue: boolean
): number {
  const raw = senderScore * 0.35 + itemScore * 0.25 + accountScore * 0.25 + (hasNumericValue ? 0.15 : 0);
  return Math.round(Math.min(1, Math.max(0, raw)) * 100) / 100;
}
