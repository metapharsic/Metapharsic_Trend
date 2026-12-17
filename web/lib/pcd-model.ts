import {
  appendCsvWatermark,
  buildWatermarkMetadata,
  DEFAULT_WATERMARK_COMPANY,
  DEFAULT_WATERMARK_PLATFORM,
  injectHtmlWatermark,
} from "@/lib/watermark";
import { numberToWords } from "@/lib/gst";

export type PcdAgreementStatusType =
  | "DRAFT"
  | "PENDING_LEGAL"
  | "ACTIVE_COMPLIANT"
  | "HOLD_EXPIRED_DOCS"
  | "SUSPENDED"
  | "TERMINATED";

export type PcdModelTypeValue =
  | "MONOPOLY_DISTRICT"
  | "NON_EXCLUSIVE"
  | "CO_MARKETING"
  | "INSTITUTIONAL";

export type PcdLegalDocTypeValue =
  | "FRANCHISE_AGREEMENT"
  | "DRUG_LICENSE_20B"
  | "DRUG_LICENSE_21B"
  | "GST_CERTIFICATE"
  | "PAN_KYC"
  | "SECURITY_CHEQUE_UNDERTAKING"
  | "MONOPOLY_LETTER"
  | "TRADEMARK_NOC"
  | "BANK_MANDATE"
  | "LEGAL_NOTICE"
  | "OTHER";

export const PCD_LEGAL_DOC_LABELS: Record<PcdLegalDocTypeValue, string> = {
  FRANCHISE_AGREEMENT: "Signed PCD Franchise Agreement",
  DRUG_LICENSE_20B: "Wholesale Drug License (Form 20B)",
  DRUG_LICENSE_21B: "Biological Drug License (Form 21B)",
  GST_CERTIFICATE: "GST Registration Certificate (REG-06)",
  PAN_KYC: "Partner PAN & Identity KYC",
  SECURITY_CHEQUE_UNDERTAKING: "Security Deposit / PDC Undertaking",
  MONOPOLY_LETTER: "Monopoly Rights Allocation Letter",
  TRADEMARK_NOC: "Brand / Trademark Authorization NOC",
  BANK_MANDATE: "Cancelled Cheque / Bank Mandate",
  LEGAL_NOTICE: "Legal Notice / Dispute Record",
  OTHER: "Other Legal / Statutory Document",
};

export const MANDATORY_PCD_LEGAL_DOCS: PcdLegalDocTypeValue[] = [
  "FRANCHISE_AGREEMENT",
  "DRUG_LICENSE_20B",
  "DRUG_LICENSE_21B",
  "GST_CERTIFICATE",
  "PAN_KYC",
  "SECURITY_CHEQUE_UNDERTAKING",
];

export interface PcdProductTermInput {
  id?: string;
  productId: string;
  pcdRate: number;
  ptsRate?: number | null;
  moqUnits: number;
  defaultSchemeText?: string | null;
  cashDiscountPct: number;
  promoSupportPct: number;
  isMonopolyEligible: boolean;
  isActiveForPcd: boolean;
  promotionalKitItems?: string | null;
  notes?: string | null;
}

export interface PcdProductSummary {
  id: string;
  name: string;
  sku: string;
  packSize: string | null;
  stripsPerPack?: number;
  boxEquivalent?: number;
  therapySegment: string | null;
  hsnCode: string | null;
  gstPct: number;
  mrp: number;
  ptr: number;
  pts: number;
  purchaseRate: number;
  stockQty: number;
  currentBatchNo: string | null;
  currentExpDate: string | null;
  pcdTerm: PcdProductTermInput | null;
  economics: PcdUnitEconomics;
}

export interface PcdUnitEconomics {
  hasExplicitPcdTerm: boolean;
  basePcdRate: number;
  netAfterCdRate: number;
  effectiveSchemeLandedRate: number;
  gstPct: number;
  gstPerUnit: number;
  invoiceRateInclGst: number;
  promoSupportCostPerUnit: number;
  companyPurchaseCost: number;
  companyNetUnitMargin: number;
  companyMarginPct: number | null;
  franchiseeMarginVsPtrPct: number | null;
  franchiseeMarginVsMrpPct: number | null;
  schemeFactor: number;
  schemeFreeLabel: string;
  hierarchyValid: boolean;
  warnings: string[];
}

export interface LinkedDmsLegalDoc {
  id: string;
  title: string;
  category: string;
  status: string;
  legalDocType?: PcdLegalDocTypeValue | null;
  distributorId?: string | null;
  pcdAgreementId?: string | null;
  referenceNumber?: string | null;
  executionDate?: string | null;
  expiryDate?: string | null;
  jurisdictionCity?: string | null;
  stampDutyPaid?: boolean;
  verifiedByLegal?: boolean;
  lockLegalDelete?: boolean;
  fileUrl?: string | null;
  fileName?: string | null;
}

export interface LegalChecklistItem {
  docType: PcdLegalDocTypeValue;
  label: string;
  present: boolean;
  verified: boolean;
  expired: boolean;
  expiringSoon: boolean;
  daysRemaining: number | null;
  statusLabel: "VERIFIED" | "EXPIRING_SOON" | "EXPIRED" | "PENDING_VERIFY" | "MISSING";
  docId: string | null;
  title: string | null;
  referenceNumber: string | null;
  expiryDate: string | null;
  fileUrl: string | null;
}

export interface PcdLegalReadinessReport {
  isCompliant: boolean;
  score: number;
  maxScore: number;
  readinessPct: number;
  checklist: LegalChecklistItem[];
  missingDocTypes: PcdLegalDocTypeValue[];
  unverifiedDocTypes: PcdLegalDocTypeValue[];
  expiredDocs: string[];
  expiringSoonDocs: string[];
  blockers: string[];
  recommendedStatus: PcdAgreementStatusType;
}

export interface PcdAgreementSummary {
  id: string;
  agreementNo: string;
  distributorId: string;
  distributorName: string;
  distributorAddress: string;
  distributorGstNo: string | null;
  distributorLicenseNo: string | null;
  territoryId: string;
  territoryName: string;
  territoryRegion: string;
  districtScope: string;
  modelType: PcdModelTypeValue;
  status: PcdAgreementStatusType;
  minimumMonthlyTarget: number;
  securityDepositAmount: number;
  securityDepositRef: string | null;
  creditDays: number;
  defaultSchemeNote: string | null;
  startDate: string;
  endDate: string;
  jurisdictionCity: string;
  arbitrationClause: boolean;
  lockMonopolyConflict: boolean;
  legalOverrideReason: string | null;
  linkedDocsCount: number;
  dispatchesCount: number;
  totalDispatchedValue: number;
  legalReadiness: PcdLegalReadinessReport;
}

export interface PcdDispatchItemSummary {
  lineNo?: number;
  productId?: string;
  hsnCode?: string | null;
  name: string;
  sku: string;
  packSize?: string | null;
  quantity: number;
  freeQty: number;
  batchNo?: string | null;
  manufacturerName?: string | null;
  expDate?: string | null;
  expLabelRaw?: string | null;
  oldMrp?: number | null;
  mrp?: number;
  pcdRate?: number;
  discountPct?: number;
  schemeAmount?: number;
  gstPct?: number;
  taxAmount?: number;
  taxableValue?: number;
  lineTotal: number;
}

export interface PcdDispatchSummary {
  id: string;
  dispatchNo: string;
  agreementId: string;
  agreementNo: string;
  districtScope: string;
  distributorId: string;
  distributorName: string;
  distributorAddress?: string | null;
  distributorGstNo?: string | null;
  distributorLicenseNo?: string | null;
  distributorDlNo21B?: string | null;
  distributorPhone?: string | null;
  invoiceType?: string;
  paymentTermsType?: string;
  invoiceDate?: string;
  dueDate?: string | null;
  orderNo?: string | null;
  orderDate?: string | null;
  lrNo?: string | null;
  lrDate?: string | null;
  cases?: number;
  transport?: string | null;
  weight?: string | null;
  eWayBillNo?: string | null;
  deliveryAt?: string | null;
  specialNote?: string | null;
  ackNo?: string | null;
  ackDate?: string | null;
  irnNo?: string | null;
  taxSplit?: string;
  totalItems?: number;
  totalQty?: number;
  totalFreeQty?: number;
  schemeTotal?: number;
  discountTotal?: number;
  totalTaxableValue: number;
  totalGstValue: number;
  cgstTotal?: number;
  sgstTotal?: number;
  igstTotal?: number;
  crDrNoteAmount?: number;
  roundOff?: number;
  grandTotal: number;
  slabSummaryJson?: Array<{
    gstPct: number;
    taxableTotal: number;
    schemeTotal: number;
    discountTotal: number;
    cgstTotal: number;
    sgstTotal: number;
    igstTotal: number;
    gstTotal: number;
  }> | null;
  bankDetailsSnapshot?: string | null;
  termsSnapshot?: string | null;
  sourceScanFileUrl?: string | null;
  deductedStock: boolean;
  legalClearancePass: boolean;
  legalSnapshotJson?: {
    score?: number;
    maxScore?: number;
    isCompliant?: boolean;
    overrideReason?: string | null;
  } | null;
  itemsJson?: PcdDispatchItemSummary[];
  notes?: string | null;
  createdAt: string;
}

function r2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function r1(n: number): number {
  return Math.round((Number(n) || 0) * 10) / 10;
}

export function parseFreeSchemeMultiplier(schemeText?: string | null): {
  billed: number;
  free: number;
  factor: number;
} | null {
  const s = String(schemeText || "").trim();
  const m = s.match(/(\d+(?:\.\d+)?)\s*\+\s*(\d+(?:\.\d+)?)/);
  if (!m) return null;
  const billed = Number(m[1]);
  const free = Number(m[2]);
  if (!Number.isFinite(billed) || billed <= 0 || !Number.isFinite(free) || free < 0) return null;
  return {
    billed,
    free,
    factor: (billed + free) / billed,
  };
}

export function computePcdUnitEconomics(
  product: {
    mrp?: number | string | null;
    ptr?: number | string | null;
    pts?: number | string | null;
    price?: number | string | null;
    purchaseRate?: number | string | null;
    gstPct?: number | string | null;
  },
  term?: Partial<PcdProductTermInput> | null
): PcdUnitEconomics {
  const mrp = Number(product.mrp || 0);
  const ptr = Number(product.ptr || product.price || 0);
  const purchaseCost = Number(product.purchaseRate || 0);
  const gstPct = Number(product.gstPct ?? 5);

  const hasExplicitPcdTerm = Boolean(term && Number(term.pcdRate) > 0);
  const suggestedBase = ptr > 0 ? r2(ptr * 0.85) : mrp > 0 ? r2((mrp / (1 + gstPct / 100)) * 0.65) : 0;
  const basePcdRate = hasExplicitPcdTerm ? r2(Number(term!.pcdRate)) : suggestedBase;

  const cashDiscountPct = Math.max(0, Math.min(50, Number(term?.cashDiscountPct ?? 0)));
  const promoSupportPct = Math.max(0, Math.min(50, Number(term?.promoSupportPct ?? 0)));
  const parsedScheme = parseFreeSchemeMultiplier(term?.defaultSchemeText);
  const schemeFactor = parsedScheme ? parsedScheme.factor : 1;

  const netAfterCdRate = r2(basePcdRate * (1 - cashDiscountPct / 100));
  const effectiveSchemeLandedRate = schemeFactor > 0 ? r2(netAfterCdRate / schemeFactor) : netAfterCdRate;
  const gstPerUnit = r2(effectiveSchemeLandedRate * (gstPct / 100));
  const invoiceRateInclGst = r2(effectiveSchemeLandedRate + gstPerUnit);
  const promoSupportCostPerUnit = r2(effectiveSchemeLandedRate * (promoSupportPct / 100));

  const netRealizedBeforeTax = r2(effectiveSchemeLandedRate - promoSupportCostPerUnit);
  const companyNetUnitMargin = purchaseCost > 0 ? r2(netRealizedBeforeTax - purchaseCost) : 0;
  const companyMarginPct =
    purchaseCost > 0 && effectiveSchemeLandedRate > 0
      ? r1((companyNetUnitMargin / effectiveSchemeLandedRate) * 100)
      : null;

  const franchiseeMarginVsPtrPct =
    ptr > 0 && effectiveSchemeLandedRate > 0
      ? r1(((ptr - effectiveSchemeLandedRate) / ptr) * 100)
      : null;
  const mrpExclGst = mrp > 0 ? mrp / (1 + gstPct / 100) : 0;
  const franchiseeMarginVsMrpPct =
    mrpExclGst > 0 && effectiveSchemeLandedRate > 0
      ? r1(((mrpExclGst - effectiveSchemeLandedRate) / mrpExclGst) * 100)
      : null;

  const warnings: string[] = [];
  let hierarchyValid = true;
  if (purchaseCost > 0 && netRealizedBeforeTax <= purchaseCost) {
    hierarchyValid = false;
    warnings.push("Effective net realization after scheme & promo support is at or below purchase cost.");
  }
  if (ptr > 0 && basePcdRate > ptr) {
    hierarchyValid = false;
    warnings.push("PCD billing rate exceeds standard PTR.");
  }
  if (mrp > 0 && ptr > mrp) {
    hierarchyValid = false;
    warnings.push("PTR exceeds MRP ceiling.");
  }

  return {
    hasExplicitPcdTerm,
    basePcdRate,
    netAfterCdRate,
    effectiveSchemeLandedRate,
    gstPct,
    gstPerUnit,
    invoiceRateInclGst,
    promoSupportCostPerUnit,
    companyPurchaseCost: r2(purchaseCost),
    companyNetUnitMargin,
    companyMarginPct,
    franchiseeMarginVsPtrPct,
    franchiseeMarginVsMrpPct,
    schemeFactor: r2(schemeFactor),
    schemeFreeLabel: parsedScheme ? `${parsedScheme.billed}+${parsedScheme.free}` : "Net (No Free)",
    hierarchyValid,
    warnings,
  };
}

function normalizeTokens(scope: string): string[] {
  return String(scope || "")
    .toLowerCase()
    .split(/[,;/|]+/)
    .map((x) => x.replace(/[^a-z0-9\s]/g, "").trim())
    .filter(Boolean);
}

export function detectMonopolyConflict(
  candidate: {
    id?: string;
    territoryId: string;
    districtScope: string;
    modelType: PcdModelTypeValue;
    startDate: string | Date;
    endDate: string | Date;
    lockMonopolyConflict?: boolean;
  },
  existingAgreements: Array<{
    id: string;
    agreementNo: string;
    distributorName?: string;
    territoryId: string;
    districtScope: string;
    modelType: PcdModelTypeValue;
    status: PcdAgreementStatusType;
    startDate: string | Date;
    endDate: string | Date;
    lockMonopolyConflict: boolean;
  }>
): { hasConflict: boolean; conflictWith: { id: string; agreementNo: string; distributorName: string; districtScope: string } | null; reason: string | null } {
  if (candidate.modelType !== "MONOPOLY_DISTRICT" || candidate.lockMonopolyConflict === false) {
    return { hasConflict: false, conflictWith: null, reason: null };
  }

  const candStart = new Date(candidate.startDate).getTime();
  const candEnd = new Date(candidate.endDate).getTime();
  const candTokens = normalizeTokens(candidate.districtScope);
  const candCoversAll = candTokens.some((t) => t === "all" || t.includes("entire"));

  for (const ex of existingAgreements) {
    if (candidate.id && ex.id === candidate.id) continue;
    if (ex.territoryId !== candidate.territoryId) continue;
    if (ex.modelType !== "MONOPOLY_DISTRICT") continue;
    if (ex.status === "TERMINATED" || ex.status === "SUSPENDED") continue;
    if (!ex.lockMonopolyConflict) continue;

    const exStart = new Date(ex.startDate).getTime();
    const exEnd = new Date(ex.endDate).getTime();
    const datesOverlap = candStart <= exEnd && exStart <= candEnd;
    if (!datesOverlap) continue;

    const exTokens = normalizeTokens(ex.districtScope);
    const exCoversAll = exTokens.some((t) => t === "all" || t.includes("entire"));
    const overlappingScope =
      candCoversAll ||
      exCoversAll ||
      candTokens.length === 0 ||
      exTokens.length === 0 ||
      candTokens.some((ct) => exTokens.some((et) => et === ct || et.includes(ct) || ct.includes(et)));

    if (overlappingScope) {
      return {
        hasConflict: true,
        conflictWith: {
          id: ex.id,
          agreementNo: ex.agreementNo,
          distributorName: ex.distributorName || "Existing Partner",
          districtScope: ex.districtScope,
        },
        reason: `Monopoly lock conflict with active agreement ${ex.agreementNo} (${ex.distributorName || "Existing Partner"}) covering "${ex.districtScope}" in the same territory and date window.`,
      };
    }
  }

  return { hasConflict: false, conflictWith: null, reason: null };
}

export function evaluatePcdLegalReadiness(
  agreement: {
    id: string;
    distributorId: string;
    status: PcdAgreementStatusType;
    endDate: string | Date;
  },
  linkedDocs: LinkedDmsLegalDoc[],
  now: Date = new Date()
): PcdLegalReadinessReport {
  const activePool = linkedDocs.filter(
    (d) =>
      d.status !== "Deleted" &&
      d.status !== "Archived" &&
      (d.pcdAgreementId === agreement.id || (!d.pcdAgreementId && d.distributorId === agreement.distributorId))
  );

  const checklist: LegalChecklistItem[] = [];
  const missingDocTypes: PcdLegalDocTypeValue[] = [];
  const unverifiedDocTypes: PcdLegalDocTypeValue[] = [];
  const expiredDocs: string[] = [];
  const expiringSoonDocs: string[] = [];
  const blockers: string[] = [];

  for (const docType of MANDATORY_PCD_LEGAL_DOCS) {
    const label = PCD_LEGAL_DOC_LABELS[docType];
    const candidates = activePool.filter((d) => d.legalDocType === docType);
    // Prefer agreement-specific doc and verified/active status
    const chosen =
      candidates.find((d) => d.pcdAgreementId === agreement.id && d.verifiedByLegal) ||
      candidates.find((d) => d.verifiedByLegal) ||
      candidates[0] ||
      null;

    if (!chosen) {
      missingDocTypes.push(docType);
      blockers.push(`Missing mandatory document: ${label}`);
      checklist.push({
        docType,
        label,
        present: false,
        verified: false,
        expired: false,
        expiringSoon: false,
        daysRemaining: null,
        statusLabel: "MISSING",
        docId: null,
        title: null,
        referenceNumber: null,
        expiryDate: null,
        fileUrl: null,
      });
      continue;
    }

    let daysRemaining: number | null = null;
    let expired = false;
    let expiringSoon = false;
    if (chosen.expiryDate) {
      const expMs = new Date(chosen.expiryDate).getTime();
      daysRemaining = Math.ceil((expMs - now.getTime()) / 86400000);
      if (daysRemaining <= 0 || chosen.status === "Expiring") {
        if (daysRemaining <= 0) {
          expired = true;
          expiredDocs.push(`${label} (expired ${chosen.expiryDate.slice(0, 10)})`);
          blockers.push(`Expired mandatory document: ${label}`);
        } else if (daysRemaining <= 15) {
          expiringSoon = true;
          expiringSoonDocs.push(`${label} (${daysRemaining}d left)`);
        }
      }
    }

    const verified = Boolean(chosen.verifiedByLegal && chosen.status === "Active" && !expired);
    if (!verified && !expired) {
      unverifiedDocTypes.push(docType);
      blockers.push(`Pending DMS legal verification: ${label}`);
    }

    const statusLabel: LegalChecklistItem["statusLabel"] = expired
      ? "EXPIRED"
      : !verified
      ? "PENDING_VERIFY"
      : expiringSoon
      ? "EXPIRING_SOON"
      : "VERIFIED";

    checklist.push({
      docType,
      label,
      present: true,
      verified,
      expired,
      expiringSoon,
      daysRemaining,
      statusLabel,
      docId: chosen.id,
      title: chosen.title,
      referenceNumber: chosen.referenceNumber ?? null,
      expiryDate: chosen.expiryDate ?? null,
      fileUrl: chosen.fileUrl ?? null,
    });
  }

  const endMs = new Date(agreement.endDate).getTime();
  if (endMs < now.getTime()) {
    blockers.push("PCD Franchise Agreement term has expired — renew end date before dispatch.");
  }

  const verifiedCount = checklist.filter((c) => c.verified && !c.expired).length;
  const maxScore = MANDATORY_PCD_LEGAL_DOCS.length;
  const readinessPct = Math.round((verifiedCount / maxScore) * 100);
  const isCompliant =
    agreement.status !== "SUSPENDED" &&
    agreement.status !== "TERMINATED" &&
    verifiedCount === maxScore &&
    expiredDocs.length === 0 &&
    endMs >= now.getTime();

  let recommendedStatus: PcdAgreementStatusType = agreement.status;
  if (agreement.status !== "SUSPENDED" && agreement.status !== "TERMINATED") {
    if (expiredDocs.length > 0 || endMs < now.getTime()) {
      recommendedStatus = "HOLD_EXPIRED_DOCS";
    } else if (isCompliant) {
      recommendedStatus = "ACTIVE_COMPLIANT";
    } else {
      recommendedStatus = "PENDING_LEGAL";
    }
  }

  return {
    isCompliant,
    score: verifiedCount,
    maxScore,
    readinessPct,
    checklist,
    missingDocTypes,
    unverifiedDocTypes,
    expiredDocs,
    expiringSoonDocs,
    blockers,
    recommendedStatus,
  };
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDate(iso: string | Date): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function buildPcdDraftAgreementHtml(params: {
  company: {
    name: string;
    address: string;
    phone?: string | null;
    gstin?: string | null;
    dlNo1?: string | null;
    dlNo2?: string | null;
    panNo?: string | null;
  };
  agreement: PcdAgreementSummary;
  products: PcdProductSummary[];
}): string {
  const { company, agreement, products } = params;
  const activeSkus = products.filter((p) => !p.pcdTerm || p.pcdTerm.isActiveForPcd);
  const skuRows = activeSkus
    .map(
      (p, idx) => `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escHtml(p.name)}</strong><br/><span class="muted">${escHtml(p.sku)}${p.packSize ? ` · ${escHtml(p.packSize)}` : ""}</span></td>
        <td>${escHtml(p.hsnCode || "30049099")}</td>
        <td class="num">${p.economics.gstPct}%</td>
        <td class="num">₹${p.mrp.toFixed(2)}</td>
        <td class="num">₹${p.ptr.toFixed(2)}</td>
        <td class="num"><strong>₹${p.economics.basePcdRate.toFixed(2)}</strong></td>
        <td class="num">${p.pcdTerm?.moqUnits ?? 100}</td>
        <td>${escHtml(p.pcdTerm?.defaultSchemeText || "Net Billing")}</td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>PCD Franchise & Monopoly Agreement — ${escHtml(agreement.agreementNo)}</title>
<style>
  body { font-family: "Georgia", "Times New Roman", serif; color: #0f172a; margin: 32px; line-height: 1.5; background: #fff; font-size: 12px; }
  .head { border-bottom: 2px solid #0f172a; padding-bottom: 10px; margin-bottom: 16px; display: flex; justify-content: space-between; align-items: flex-start; }
  h1 { font-size: 18px; margin: 0; text-transform: uppercase; letter-spacing: .04em; }
  .meta { font-family: "Segoe UI", sans-serif; font-size: 11px; color: #475569; margin-top: 4px; }
  .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 12px; margin-bottom: 14px; background: #f8fafc; font-family: "Segoe UI", sans-serif; font-size: 11px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 14px; }
  h2 { font-size: 13px; text-transform: uppercase; border-bottom: 1px solid #cbd5e1; padding-bottom: 3px; margin-top: 16px; font-family: "Segoe UI", sans-serif; }
  ol { padding-left: 20px; }
  li { margin-bottom: 7px; }
  table { width: 100%; border-collapse: collapse; margin-top: 8px; font-family: "Segoe UI", sans-serif; font-size: 10.5px; }
  th { background: #0f172a; color: #fff; text-align: left; padding: 6px; }
  td { border: 1px solid #cbd5e1; padding: 5px 6px; }
  .num { text-align: right; }
  .muted { color: #64748b; font-size: 9.5px; }
  .sigs { display: grid; grid-template-columns: 1fr 1fr; gap: 40px; margin-top: 38px; font-family: "Segoe UI", sans-serif; }
  .sig-box { border-top: 1px solid #0f172a; padding-top: 6px; }
  @media print { .no-print { display: none; } body { margin: 14mm; } }
</style>
</head>
<body>
  <div class="head">
    <div>
      <h1>Pharmaceutical PCD Franchise &amp; Monopoly Distribution Agreement</h1>
      <div class="meta">Agreement Ref: <strong>${escHtml(agreement.agreementNo)}</strong> · Term: ${escHtml(fmtDate(agreement.startDate))} to ${escHtml(fmtDate(agreement.endDate))} · Model: ${escHtml(agreement.modelType)}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="background:#0f172a;color:#fff;border:none;padding:7px 14px;border-radius:6px;cursor:pointer;font-family:sans-serif;font-weight:700;">Print / Save PDF</button>
  </div>

  <div class="grid2">
    <div class="box">
      <strong>FIRST PARTY (MARKETING / PRINCIPAL COMPANY)</strong><br/>
      <strong>${escHtml(company.name || DEFAULT_WATERMARK_COMPANY)}</strong><br/>
      ${escHtml(company.address || "Registered Corporate Office")}<br/>
      GSTIN: ${escHtml(company.gstin || "On File")} · PAN: ${escHtml(company.panNo || "On File")}<br/>
      DL Nos: ${escHtml([company.dlNo1, company.dlNo2].filter(Boolean).join(" / ") || "On File")}
    </div>
    <div class="box">
      <strong>SECOND PARTY (PCD FRANCHISEE / STOCKIST)</strong><br/>
      <strong>${escHtml(agreement.distributorName)}</strong><br/>
      ${escHtml(agreement.distributorAddress)}<br/>
      GSTIN: ${escHtml(agreement.distributorGstNo || "REQUIRED BEFORE DISPATCH")} · DL No: ${escHtml(agreement.distributorLicenseNo || "REQUIRED BEFORE DISPATCH")}<br/>
      Allocated Territory: <strong>${escHtml(agreement.territoryName)}</strong> (${escHtml(agreement.districtScope)})
    </div>
  </div>

  <h2>1. Statutory &amp; Legal Covenants (Drugs &amp; Cosmetics Act 1940 &amp; GST Compliance)</h2>
  <ol>
    <li><strong>Mandatory Drug Licenses &amp; KYC:</strong> The Second Party warrants maintaining valid Wholesale Drug Licenses in Form 20B &amp; Form 21B, valid GSTIN, PAN, and Security Deposit undertaking uploaded and verified inside the First Party&apos;s Document Management System (DMS) prior to any primary dispatch.</li>
    <li><strong>Territory Monopoly Covenant:</strong> Subject to achieving Minimum Monthly Offtake of <strong>₹${agreement.minimumMonthlyTarget.toLocaleString("en-IN")}</strong>, First Party grants ${agreement.modelType === "MONOPOLY_DISTRICT" ? "exclusive district monopoly" : "authorized"} marketing rights for <strong>${escHtml(agreement.districtScope)} (${escHtml(agreement.territoryName)})</strong>.</li>
    <li><strong>Security Deposit &amp; Credit Discipline:</strong> Security Deposit of <strong>₹${agreement.securityDepositAmount.toLocaleString("en-IN")}</strong> (Ref: ${escHtml(agreement.securityDepositRef || "Pending")}) and approved credit window of <strong>${agreement.creditDays} days</strong> apply strictly. Overdue invoices suspend dispatch automatically.</li>
    <li><strong>Anti-Sub-Distributorship &amp; Price Integrity:</strong> Second Party shall not tamper with batch/expiry markings, undercut PTR, or supply outside the allocated district scope without written NOC.</li>
    <li><strong>Expiry, Breakage &amp; Dispute Resolution:</strong> Short-expiry intimations require 90 days advance written notice. All disputes are subject to ${agreement.arbitrationClause ? "Arbitration under Arbitration & Conciliation Act, 1996 and " : ""}exclusive jurisdiction of Courts at <strong>${escHtml(agreement.jurisdictionCity)}</strong>.</li>
  </ol>

  <h2>2. Annexure-A: Approved PCD Franchise Product &amp; Rate Schedule (${activeSkus.length} SKUs)</h2>
  <table>
    <thead>
      <tr><th>#</th><th>Brand &amp; Pack</th><th>HSN</th><th class="num">GST</th><th class="num">MRP</th><th class="num">PTR</th><th class="num">PCD Rate</th><th class="num">MOQ</th><th>Scheme</th></tr>
    </thead>
    <tbody>${skuRows}</tbody>
  </table>

  <div class="sigs">
    <div class="sig-box">
      <strong>For ${escHtml(company.name || DEFAULT_WATERMARK_COMPANY)}</strong><br/>
      Authorized Signatory &amp; Company Seal<br/>
      Date: ____________________
    </div>
    <div class="sig-box">
      <strong>For ${escHtml(agreement.distributorName)}</strong><br/>
      Proprietor / Partner / Director Sign &amp; Stamp<br/>
      Date: ____________________
    </div>
  </div>
</body>
</html>`;

  return injectHtmlWatermark(html, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: `PCD Agreement ${agreement.agreementNo}`,
    notice: "CONFIDENTIAL LEGAL DRAFT · VERIFY ON STAMP PAPER",
  });
}

export function buildPcdSummaryCsv(params: {
  products: PcdProductSummary[];
  agreements: PcdAgreementSummary[];
  dispatches?: PcdDispatchSummary[];
  generatedBy: string;
}): string {
  const { products, agreements, dispatches = [], generatedBy } = params;
  const lines: string[] = [
    ["Report", "PCD Franchise Model — Exclusive PCD Stock, Rate Card, Agreements & Dispatch Register"].map(csvCell).join(","),
    ["Scope", "PCD_FRANCHISE_EXCLUSIVE (Company Own PTR Catalog Excluded)"].map(csvCell).join(","),
    ["Generated By", `${generatedBy} @ ${new Date().toISOString()}`].map(csvCell).join(","),
    "",
    ["SECTION 1: EXCLUSIVE PCD PRODUCT RATE CARD & STOCK VALUATION"].map(csvCell).join(","),
    [
      "SKU",
      "Medicine Name",
      "Pack Size",
      "Strips / Box",
      "Batch / Expiry",
      "PCD Stock (Strips)",
      "Box Equiv",
      "MRP / Strip",
      "PTR / Strip",
      "Cost / Strip",
      "PCD Net Rate / Strip",
      "Scheme",
      "Cash Disc %",
      "Effective Landed Rate",
      "GST %",
      "Invoice Rate Incl GST",
      "MOQ",
      "Stock Cost Outlay",
      "Stock Value @ PCD Rate",
      "Co. Net Margin %",
      "Partner Margin vs PTR %",
      "Monopoly Eligible",
    ]
      .map(csvCell)
      .join(","),
    ...products.map((p) => {
      const strips = p.stripsPerPack && p.stripsPerPack > 0 ? p.stripsPerPack : 1;
      const boxEq = p.boxEquivalent ?? r2(p.stockQty / strips);
      return [
        p.sku,
        p.name,
        p.packSize || "",
        strips,
        p.currentBatchNo ? `${p.currentBatchNo} (${p.currentExpDate || "N/A"})` : p.currentExpDate || "",
        p.stockQty,
        boxEq,
        p.mrp.toFixed(2),
        p.ptr.toFixed(2),
        p.economics.companyPurchaseCost.toFixed(2),
        p.economics.basePcdRate.toFixed(2),
        p.economics.schemeFreeLabel,
        p.pcdTerm?.cashDiscountPct ?? 0,
        p.economics.effectiveSchemeLandedRate.toFixed(2),
        p.economics.gstPct,
        p.economics.invoiceRateInclGst.toFixed(2),
        p.pcdTerm?.moqUnits ?? 100,
        r2(p.stockQty * p.economics.companyPurchaseCost).toFixed(2),
        r2(p.stockQty * p.economics.basePcdRate).toFixed(2),
        p.economics.companyMarginPct !== null ? `${p.economics.companyMarginPct}%` : "N/A",
        p.economics.franchiseeMarginVsPtrPct !== null ? `${p.economics.franchiseeMarginVsPtrPct}%` : "N/A",
        p.pcdTerm?.isMonopolyEligible !== false ? "YES" : "NO",
      ]
        .map(csvCell)
        .join(",");
    }),
    "",
    ["SECTION 2: PCD FRANCHISE AGREEMENTS & DMS LEGAL COMPLIANCE"].map(csvCell).join(","),
    [
      "Agreement No",
      "Distributor",
      "Territory",
      "District Scope",
      "Model Type",
      "Agreement Status",
      "Legal Readiness",
      "Missing / Expired Legal Docs",
      "Monthly Target (INR)",
      "Security Deposit (INR)",
      "Valid Until",
    ]
      .map(csvCell)
      .join(","),
    ...agreements.map((a) =>
      [
        a.agreementNo,
        a.distributorName,
        a.territoryName,
        a.districtScope,
        a.modelType,
        a.status,
        `${a.legalReadiness.score}/${a.legalReadiness.maxScore} (${a.legalReadiness.readinessPct}%)`,
        a.legalReadiness.blockers.join(" | ") || "Compliant",
        a.minimumMonthlyTarget,
        a.securityDepositAmount,
        String(a.endDate).slice(0, 10),
      ]
        .map(csvCell)
        .join(",")
    ),
    "",
    ["SECTION 3: PCD PRIMARY DISPATCHES & GST LEDGER"].map(csvCell).join(","),
    [
      "Dispatch No",
      "Invoice Type",
      "Date",
      "Due Date",
      "Agreement No",
      "Distributor Partner",
      "District Scope",
      "LR No",
      "Transport",
      "Cases",
      "Weight",
      "E-Way Bill",
      "IRN No",
      "Tax Split",
      "Taxable Value (INR)",
      "CGST (INR)",
      "SGST (INR)",
      "IGST (INR)",
      "GST Total (INR)",
      "Cr/Dr Note",
      "Round Off",
      "Grand Total (INR)",
      "Legal Clearance",
      "Stock Deducted",
    ]
      .map(csvCell)
      .join(","),
    ...dispatches.map((d) =>
      [
        d.dispatchNo,
        `${d.invoiceType || "GST INVOICE"} (${d.paymentTermsType || "CREDIT"})`,
        String(d.invoiceDate || d.createdAt).slice(0, 10),
        d.dueDate ? String(d.dueDate).slice(0, 10) : "—",
        d.agreementNo,
        d.distributorName,
        d.districtScope,
        d.lrNo || "—",
        d.transport || "—",
        d.cases ?? 0,
        d.weight || "—",
        d.eWayBillNo || "—",
        d.irnNo || "—",
        d.taxSplit || "IGST",
        r2(d.totalTaxableValue).toFixed(2),
        r2(d.cgstTotal ?? 0).toFixed(2),
        r2(d.sgstTotal ?? 0).toFixed(2),
        r2(d.igstTotal ?? 0).toFixed(2),
        r2(d.totalGstValue).toFixed(2),
        r2(d.crDrNoteAmount ?? 0).toFixed(2),
        r2(d.roundOff ?? 0).toFixed(2),
        r2(d.grandTotal).toFixed(2),
        d.legalClearancePass ? "VERIFIED_PASS" : "ADMIN_OVERRIDE",
        d.deductedStock ? "YES" : "NO",
      ]
        .map(csvCell)
        .join(",")
    ),
  ];

  return appendCsvWatermark("\uFEFF" + lines.join("\r\n"), {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: "PCD Franchise Commercial & Legal Export",
  });
}

function inrText(val: number): string {
  const abs = Math.abs(val);
  const s = `₹${abs.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return val < -0.004 ? `(${s})` : s;
}

export function buildPcdJson(params: {
  products: PcdProductSummary[];
  agreements: PcdAgreementSummary[];
  dispatches?: PcdDispatchSummary[];
  generatedBy: string;
}): string {
  const { products, agreements, dispatches = [], generatedBy } = params;
  const totalUnits = products.reduce((s, p) => s + Number(p.stockQty || 0), 0);
  const stockCost = r2(products.reduce((s, p) => s + p.stockQty * p.economics.companyPurchaseCost, 0));
  const stockValuePcd = r2(products.reduce((s, p) => s + p.stockQty * p.economics.basePcdRate, 0));

  return JSON.stringify(
    {
      _watermark: buildWatermarkMetadata({ documentTitle: "PCD Franchise Exclusive Report" }),
      generatedAt: new Date().toISOString(),
      generatedBy,
      scope: "PCD_FRANCHISE_EXCLUSIVE",
      billingBasis: "PCD Net Franchise Rate (Excludes Own Company PTR Stock)",
      summary: {
        pcdSkus: products.length,
        totalPcdUnits: totalUnits,
        stockCostOutlay: stockCost,
        stockValueAtPcdRate: stockValuePcd,
        potentialStockMargin: r2(stockValuePcd - stockCost),
        totalAgreements: agreements.length,
        compliantAgreements: agreements.filter((a) => a.legalReadiness.isCompliant).length,
        securityDeposits: r2(agreements.reduce((s, a) => s + a.securityDepositAmount, 0)),
        dispatchesCount: dispatches.length,
        totalDispatchedValue: r2(dispatches.reduce((s, d) => s + d.grandTotal, 0)),
      },
      products,
      agreements,
      dispatches,
    },
    null,
    2
  );
}

export function buildPcdReportHtml(params: {
  products: PcdProductSummary[];
  agreements: PcdAgreementSummary[];
  dispatches?: PcdDispatchSummary[];
  generatedBy: string;
}): string {
  const { products, agreements, dispatches = [], generatedBy } = params;
  const totalUnits = products.reduce((s, p) => s + Number(p.stockQty || 0), 0);
  const totalStockCost = r2(products.reduce((s, p) => s + p.stockQty * p.economics.companyPurchaseCost, 0));
  const totalStockPcd = r2(products.reduce((s, p) => s + p.stockQty * p.economics.basePcdRate, 0));
  const totalStockMargin = r2(totalStockPcd - totalStockCost);
  const totalDispatched = r2(dispatches.reduce((s, d) => s + d.grandTotal, 0));
  const compliantCount = agreements.filter((a) => a.legalReadiness.isCompliant).length;

  const prodRows = products
    .map((p, i) => {
      const ec = p.economics;
      const strips = p.stripsPerPack && p.stripsPerPack > 0 ? p.stripsPerPack : 1;
      const boxEq = p.boxEquivalent ?? r2(p.stockQty / strips);
      const stockCost = r2(p.stockQty * ec.companyPurchaseCost);
      const stockPcd = r2(p.stockQty * ec.basePcdRate);
      return `<tr>
        <td class="c">${i + 1}</td>
        <td><strong>${escHtml(p.name)}</strong><div class="sub">${escHtml(p.sku)}${p.packSize ? ` · ${escHtml(p.packSize)}` : ""}${strips > 1 ? ` · ${strips} strips/box` : ""}</div></td>
        <td>${escHtml(p.currentBatchNo || "—")}<div class="sub">${escHtml(p.currentExpDate || "No expiry")}</div></td>
        <td class="r">${p.stockQty.toLocaleString("en-IN")} ${strips > 1 ? "strips" : "units"}${strips > 1 ? `<div class="sub">${boxEq} Box equiv</div>` : ""}</td>
        <td class="r">${inrText(p.mrp)} / ${inrText(p.ptr)}</td>
        <td class="r"><strong>${inrText(ec.basePcdRate)}</strong>${strips > 1 ? `<div class="sub">Box: ${inrText(r2(ec.basePcdRate * strips))}</div>` : ""}</td>
        <td>${escHtml(ec.schemeFreeLabel)}${(p.pcdTerm?.cashDiscountPct ?? 0) > 0 ? `<div class="sub">CD ${p.pcdTerm?.cashDiscountPct}%</div>` : ""}</td>
        <td class="r">${inrText(ec.effectiveSchemeLandedRate)}<div class="sub">Incl GST: ${inrText(ec.invoiceRateInclGst)}</div></td>
        <td class="r">${inrText(ec.companyPurchaseCost)}</td>
        <td class="r">${inrText(stockPcd)}</td>
        <td class="r pos">${ec.companyMarginPct !== null ? `${ec.companyMarginPct}%` : "—"}</td>
        <td class="r">${ec.franchiseeMarginVsPtrPct !== null ? `${ec.franchiseeMarginVsPtrPct}% vs PTR` : "—"}</td>
      </tr>`;
    })
    .join("");

  const agRows = agreements
    .map(
      (a) => `<tr>
        <td><strong>${escHtml(a.agreementNo)}</strong></td>
        <td>${escHtml(a.distributorName)}<div class="sub">${escHtml(a.territoryName)}</div></td>
        <td>${escHtml(a.districtScope)}<div class="sub">${escHtml(a.modelType)}</div></td>
        <td>${escHtml(a.status)}</td>
        <td class="${a.legalReadiness.isCompliant ? "pos" : "neg"}">${a.legalReadiness.score}/${a.legalReadiness.maxScore} (${a.legalReadiness.readinessPct}%)</td>
        <td class="r">${inrText(a.securityDepositAmount)}</td>
        <td class="r">${inrText(a.minimumMonthlyTarget)}</td>
        <td>${escHtml(String(a.endDate).slice(0, 10))}</td>
      </tr>`
    )
    .join("");

  const dispRows = dispatches
    .map(
      (d) => `<tr>
        <td><strong>${escHtml(d.dispatchNo)}</strong><div class="sub">${escHtml(String(d.createdAt).slice(0, 10))}</div></td>
        <td>${escHtml(d.distributorName)}</td>
        <td>${escHtml(d.agreementNo)} · ${escHtml(d.districtScope)}</td>
        <td>${d.legalClearancePass ? '<span class="pos">DMS VERIFIED</span>' : '<span class="neg">ADMIN OVERRIDE</span>'}</td>
        <td class="r">${inrText(d.totalTaxableValue)}</td>
        <td class="r">${inrText(d.totalGstValue)}</td>
        <td class="r"><strong>${inrText(d.grandTotal)}</strong></td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>PCD Franchise Model — Exclusive Inventory &amp; Compliance Report</title>
<style>
  @page { size: landscape; margin: 10mm; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 18px; background: #f8fafc; font-size: 11px; }
  .hero { background: linear-gradient(135deg, #0f172a, #064e3b); color: #fff; padding: 16px 20px; border-radius: 12px; margin-bottom: 14px; }
  .hero h1 { margin: 0; font-size: 19px; }
  .hero p { margin: 4px 0 0; color: #cbd5e1; font-size: 11px; }
  .kpis { display: grid; grid-template-columns: repeat(4, minmax(160px, 1fr)); gap: 10px; margin-bottom: 14px; }
  .kpi { background: #fff; border: 1px solid #cbd5e1; border-radius: 10px; padding: 10px 12px; }
  .kpi .lbl { font-size: 9px; text-transform: uppercase; letter-spacing: .05em; color: #64748b; font-weight: 700; }
  .kpi .val { font-size: 16px; font-weight: 800; margin-top: 4px; font-variant-numeric: tabular-nums; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .05em; color: #0f172a; margin: 14px 0 6px; }
  table { width: 100%; border-collapse: collapse; background: #fff; margin-bottom: 14px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 7px; vertical-align: top; }
  thead th { background: #1e293b; color: #fff; font-size: 9.5px; text-transform: uppercase; white-space: nowrap; }
  tfoot td { background: #e2e8f0; font-weight: 700; }
  .sub { font-size: 9.5px; color: #64748b; margin-top: 2px; }
  .c { text-align: center; } .r { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  .pos { color: #047857; font-weight: 700; } .neg { color: #be123c; font-weight: 700; }
</style>
</head>
<body>
  <div class="hero">
    <h1>PCD Franchise Model — Exclusive Stock, Commercial Rate Card &amp; DMS Legal Report</h1>
    <p>Generated by ${escHtml(generatedBy)} · ${escHtml(new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))} IST · Exclusive PCD Scope (${products.length} PCD SKUs · Excludes Company Own PTR Stock)</p>
  </div>
  <div class="kpis">
    <div class="kpi"><div class="lbl">Exclusive PCD Stock</div><div class="val">${totalUnits.toLocaleString("en-IN")} strips (${products.length} SKUs)</div></div>
    <div class="kpi"><div class="lbl">PCD Cost Outlay / Stock Value</div><div class="val">${inrText(totalStockCost)} / ${inrText(totalStockPcd)}</div></div>
    <div class="kpi"><div class="lbl">Potential PCD Margin</div><div class="val pos">${inrText(totalStockMargin)}</div></div>
    <div class="kpi"><div class="lbl">Agreements &amp; Dispatches</div><div class="val">${compliantCount}/${agreements.length} Compliant · ${inrText(totalDispatched)}</div></div>
  </div>

  <h2>1. Exclusive PCD Product Rate Card &amp; Warehouse Valuation</h2>
  <table>
    <thead>
      <tr><th>#</th><th>PCD Medicine</th><th>Batch &amp; Expiry</th><th>Stock (Strips)</th><th>MRP / PTR (Strip)</th><th>PCD Rate (Strip)</th><th>Scheme</th><th>Effective + GST</th><th>Cost / Strip</th><th>Stock @ PCD</th><th>Co Margin %</th><th>Partner Margin</th></tr>
    </thead>
    <tbody>${prodRows || '<tr><td colspan="12" class="c">No PCD-exclusive SKUs added yet.</td></tr>'}</tbody>
    <tfoot>
      <tr><td class="c">Σ</td><td>PCD EXCLUSIVE TOTAL (${products.length} SKUs)</td><td></td><td class="r">${totalUnits.toLocaleString("en-IN")}</td><td></td><td></td><td></td><td></td><td class="r">${inrText(totalStockCost)}</td><td class="r pos">${inrText(totalStockPcd)}</td><td class="r pos">${totalStockPcd > 0 ? `${((totalStockMargin / totalStockPcd) * 100).toFixed(1)}%` : "—"}</td><td></td></tr>
    </tfoot>
  </table>

  <h2>2. Monopoly Franchise Partners &amp; DMS Legal Compliance</h2>
  <table>
    <thead>
      <tr><th>Agreement #</th><th>Franchise Partner</th><th>District Lock &amp; Model</th><th>Status</th><th>DMS Legal Checklist</th><th>Security Deposit</th><th>Monthly Target</th><th>Valid Until</th></tr>
    </thead>
    <tbody>${agRows || '<tr><td colspan="8" class="c">No PCD agreements configured.</td></tr>'}</tbody>
  </table>

  <h2>3. PCD Primary Dispatches &amp; GST Ledger</h2>
  <table>
    <thead>
      <tr><th>Dispatch # &amp; Date</th><th>Franchisee</th><th>Agreement &amp; District</th><th>Legal Gate</th><th>Taxable Value</th><th>GST Total</th><th>Grand Total</th></tr>
    </thead>
    <tbody>${dispRows || '<tr><td colspan="7" class="c">No PCD dispatches recorded yet.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  return injectHtmlWatermark(html, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: "Exclusive PCD Franchise Report",
  });
}

export function buildSinglePcdCsv(params: {
  product: PcdProductSummary;
  dispatches?: PcdDispatchSummary[];
  generatedBy: string;
}): string {
  const { product: p, dispatches = [], generatedBy } = params;
  const ec = p.economics;
  const matchingDispatches = dispatches.filter((d) => (d.itemsJson || []).some((it) => it.sku === p.sku || it.productId === p.id));
  const rows: string[] = [
    ["PCD Medicine Dossier", `${p.name} (${p.sku})`].map(csvCell).join(","),
    ["Scope", "PCD_FRANCHISE_EXCLUSIVE"].map(csvCell).join(","),
    ["Generated By", `${generatedBy} @ ${new Date().toISOString()}`].map(csvCell).join(","),
    "",
    ["Field", "Value"].map(csvCell).join(","),
    ["Pack Size", p.packSize || "—"].map(csvCell).join(","),
    ["PCD Warehouse Stock", p.stockQty].map(csvCell).join(","),
    ["Batch / Expiry", `${p.currentBatchNo || "—"} (${p.currentExpDate || "N/A"})`].map(csvCell).join(","),
    ["MRP", p.mrp.toFixed(2)].map(csvCell).join(","),
    ["PTR", p.ptr.toFixed(2)].map(csvCell).join(","),
    ["Purchase Cost", ec.companyPurchaseCost.toFixed(2)].map(csvCell).join(","),
    ["PCD Base Rate", ec.basePcdRate.toFixed(2)].map(csvCell).join(","),
    ["Scheme & CD", `${ec.schemeFreeLabel} / CD ${p.pcdTerm?.cashDiscountPct ?? 0}%`].map(csvCell).join(","),
    ["Effective Landed Rate Excl GST", ec.effectiveSchemeLandedRate.toFixed(2)].map(csvCell).join(","),
    ["Invoice Rate Incl GST", ec.invoiceRateInclGst.toFixed(2)].map(csvCell).join(","),
    ["MOQ Units", p.pcdTerm?.moqUnits ?? 100].map(csvCell).join(","),
    ["Company Net Margin %", ec.companyMarginPct !== null ? `${ec.companyMarginPct}%` : "N/A"].map(csvCell).join(","),
    ["Franchisee Margin vs PTR %", ec.franchiseeMarginVsPtrPct !== null ? `${ec.franchiseeMarginVsPtrPct}%` : "N/A"].map(csvCell).join(","),
    ["Promotional Kit Items", p.pcdTerm?.promotionalKitItems || "—"].map(csvCell).join(","),
    "",
    ["MATCHING PCD DISPATCHES"].map(csvCell).join(","),
    ["Dispatch No", "Date", "Partner", "District", "Qty", "Free Qty", "Line Value"].map(csvCell).join(","),
    ...matchingDispatches.flatMap((d) =>
      (d.itemsJson || [])
        .filter((it) => it.sku === p.sku || it.productId === p.id)
        .map((it) => [d.dispatchNo, d.createdAt.slice(0, 10), d.distributorName, d.districtScope, it.quantity, it.freeQty, it.lineTotal].map(csvCell).join(","))
    ),
  ];

  return appendCsvWatermark("\uFEFF" + rows.join("\r\n"), {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: `PCD Dossier ${p.sku}`,
  });
}

export function buildSinglePcdJson(params: {
  product: PcdProductSummary;
  dispatches?: PcdDispatchSummary[];
  generatedBy: string;
}): string {
  const { product, dispatches = [], generatedBy } = params;
  const matchingDispatches = dispatches.filter((d) => (d.itemsJson || []).some((it) => it.sku === product.sku || it.productId === product.id));
  return JSON.stringify(
    {
      _watermark: buildWatermarkMetadata({ documentTitle: `PCD Medicine Dossier - ${product.name}` }),
      generatedAt: new Date().toISOString(),
      generatedBy,
      scope: "PCD_FRANCHISE_EXCLUSIVE",
      product,
      dispatches: matchingDispatches,
    },
    null,
    2
  );
}

export function buildSinglePcdReportHtml(params: {
  product: PcdProductSummary;
  dispatches?: PcdDispatchSummary[];
  generatedBy: string;
}): string {
  const { product: p, dispatches = [], generatedBy } = params;
  const ec = p.economics;
  const matchingDispatches = dispatches.filter((d) => (d.itemsJson || []).some((it) => it.sku === p.sku || it.productId === p.id));
  const dispHtml = matchingDispatches
    .flatMap((d) =>
      (d.itemsJson || [])
        .filter((it) => it.sku === p.sku || it.productId === p.id)
        .map(
          (it) =>
            `<tr><td>${escHtml(d.dispatchNo)}</td><td>${escHtml(d.createdAt.slice(0, 10))}</td><td>${escHtml(d.distributorName)}</td><td>${escHtml(d.districtScope)}</td><td class="r">${it.quantity} + ${it.freeQty}</td><td class="r">${inrText(it.lineTotal)}</td></tr>`
        )
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>PCD Medicine Dossier — ${escHtml(p.name)}</title>
<style>
  @page { size: landscape; margin: 10mm; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; margin: 18px; background: #f8fafc; font-size: 11px; }
  .hero { background: #0f172a; color: #fff; padding: 14px 18px; border-radius: 10px; margin-bottom: 14px; }
  .hero h1 { margin: 0; font-size: 18px; }
  .hero p { margin: 4px 0 0; color: #cbd5e1; font-size: 11px; }
  table { width: 100%; border-collapse: collapse; background: #fff; margin-bottom: 14px; }
  th, td { border: 1px solid #cbd5e1; padding: 6px 8px; }
  th { background: #1e293b; color: #fff; text-align: left; font-size: 10px; text-transform: uppercase; }
  .r { text-align: right; font-variant-numeric: tabular-nums; }
</style>
</head>
<body>
  <div class="hero">
    <h1>PCD Medicine Dossier — ${escHtml(p.name)} (${escHtml(p.sku)})</h1>
    <p>Exclusive PCD Franchise Profile · Generated by ${escHtml(generatedBy)} · Pack: ${escHtml(p.packSize || "N/A")} · Batch: ${escHtml(p.currentBatchNo || "—")}</p>
  </div>
  <table>
    <thead><tr><th>Warehouse Stock</th><th>MRP / PTR</th><th>PCD Base Rate</th><th>Effective Landed Rate</th><th>GST %</th><th>Company Cost</th><th>Co. Net Margin %</th><th>Partner Margin vs PTR</th></tr></thead>
    <tbody><tr><td class="r">${p.stockQty}</td><td class="r">${inrText(p.mrp)} / ${inrText(p.ptr)}</td><td class="r">${inrText(ec.basePcdRate)}</td><td class="r">${inrText(ec.effectiveSchemeLandedRate)}</td><td class="r">${ec.gstPct}%</td><td class="r">${inrText(ec.companyPurchaseCost)}</td><td class="r">${ec.companyMarginPct !== null ? `${ec.companyMarginPct}%` : "—"}</td><td class="r">${ec.franchiseeMarginVsPtrPct !== null ? `${ec.franchiseeMarginVsPtrPct}%` : "—"}</td></tr></tbody>
  </table>
  <table>
    <thead><tr><th>Dispatch No</th><th>Date</th><th>Partner</th><th>District Scope</th><th>Billed + Free</th><th>Line Value</th></tr></thead>
    <tbody>${dispHtml || '<tr><td colspan="6" style="text-align:center;">No PCD dispatches yet for this SKU.</td></tr>'}</tbody>
  </table>
</body>
</html>`;

  return injectHtmlWatermark(html, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: `PCD Medicine Dossier - ${p.name}`,
  });
}

export function buildPcdDispatchInvoiceSlipHtml(params: {
  dispatch: PcdDispatchSummary;
  company?: {
    name?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    gstin?: string | null;
    dlNo1?: string | null;
    dlNo2?: string | null;
    bankName?: string | null;
    bankBranch?: string | null;
    accountNo?: string | null;
    ifscCode?: string | null;
  } | null;
  generatedBy?: string;
}): string {
  const { dispatch: d, company, generatedBy = "Admin" } = params;
  const items = d.itemsJson || [];
  const slabs = d.slabSummaryJson || [];
  const taxSplit = d.taxSplit || "IGST";
  const isIgst = taxSplit === "IGST";
  const totalQty = d.totalQty ?? items.reduce((s, it) => s + Number(it.quantity || 0), 0);
  const totalFree = d.totalFreeQty ?? items.reduce((s, it) => s + Number(it.freeQty || 0), 0);
  const words = numberToWords(d.grandTotal, "RS");

  const bankText =
    d.bankDetailsSnapshot ||
    (company?.bankName
      ? `${company.bankName} A/C:${company.accountNo || ""}, IFSC-${company.ifscCode || ""}, ${company.bankBranch || ""}`
      : "Refer Master Agreement");

  const itemRows = items
    .map((it, idx) => {
      const taxVal = Number(it.taxAmount ?? 0);
      const taxable = Number(it.taxableValue ?? it.lineTotal - taxVal);
      return `<tr>
        <td class="c">${it.lineNo ?? idx + 1}</td>
        <td>${escHtml(it.hsnCode || "—")}</td>
        <td><strong>${escHtml(it.name)}</strong><div class="sub">${escHtml(it.sku)}</div></td>
        <td>${escHtml(it.packSize || "—")}</td>
        <td class="r">${it.quantity}</td>
        <td class="r">${it.freeQty > 0 ? it.freeQty : "-"}</td>
        <td>${escHtml(it.batchNo || "—")}</td>
        <td>${escHtml(it.manufacturerName || "—")}</td>
        <td class="c">${escHtml(it.expLabelRaw || it.expDate || "—")}</td>
        <td class="r">${Number(it.oldMrp ?? 0).toFixed(2)}</td>
        <td class="r">${Number(it.mrp ?? 0).toFixed(2)}</td>
        <td class="r">${Number(it.pcdRate ?? 0).toFixed(2)}</td>
        <td class="r">${Number(it.discountPct ?? 0).toFixed(2)}</td>
        <td class="r">${Number(it.gstPct ?? 5).toFixed(2)}</td>
        <td class="r">${taxVal.toFixed(2)}</td>
        <td class="r"><strong>${taxable.toFixed(2)}</strong></td>
      </tr>`;
    })
    .join("");

  const slabRows = slabs
    .map(
      (s) => `<tr>
        <td><strong>${isIgst ? `IGST ${s.gstPct.toFixed(2)}%` : `GST ${s.gstPct.toFixed(2)}%`}</strong></td>
        <td class="r">${Number(s.taxableTotal || 0).toFixed(2)}</td>
        <td class="r">${Number(s.schemeTotal || 0).toFixed(2)}</td>
        <td class="r">${Number(s.discountTotal || 0).toFixed(2)}</td>
        <td class="r">${Number(isIgst ? s.igstTotal : (s.cgstTotal || 0) + (s.sgstTotal || 0)).toFixed(2)}</td>
      </tr>`
    )
    .join("");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>PCD GST Invoice — ${escHtml(d.dispatchNo)}</title>
<style>
  @page { size: A4 portrait; margin: 8mm; }
  body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; margin: 14px; font-size: 10.5px; }
  table { width: 100%; border-collapse: collapse; }
  .box { border: 1px solid #334155; }
  .hdr td { border: 1px solid #475569; vertical-align: top; padding: 6px; }
  .title { text-align: center; font-size: 14px; font-weight: 800; color: #1e1b4b; border-bottom: 1px solid #475569; padding: 4px 0; }
  .meta td { border: 1px solid #94a3b8; padding: 3px 6px; font-size: 10px; }
  .items th { background: #e2e8f0; border: 1px solid #475569; padding: 4px; font-size: 9.5px; }
  .items td { border: 1px solid #cbd5e1; padding: 4px; font-variant-numeric: tabular-nums; }
  .sub { font-size: 8.5px; color: #64748b; }
  .c { text-align: center; } .r { text-align: right; white-space: nowrap; }
  .gt { background: #e2e8f0; padding: 10px; text-align: center; margin-top: 8px; border-radius: 4px; }
</style>
</head>
<body>
  <table class="hdr box">
    <tr>
      <td style="width:34%">
        <div style="font-size:14px;font-weight:900;color:#1e1b4b;">${escHtml(company?.name || DEFAULT_WATERMARK_COMPANY)}</div>
        <div>${escHtml(company?.address || "")}</div>
        ${company?.phone ? `<div>Phone : ${escHtml(company.phone)}</div>` : ""}
        <div>D.L NO.: ${escHtml([company?.dlNo1, company?.dlNo2].filter(Boolean).join(",") || "—")}</div>
        <div><strong>GSTIN : ${escHtml(company?.gstin || "—")}</strong></div>
        ${company?.email ? `<div>E-Mail : ${escHtml(company.email)}</div>` : ""}
      </td>
      <td style="width:36%;padding:0;">
        <div class="title">${escHtml(d.invoiceType || "GST INVOICE")} &middot; ${escHtml(d.paymentTermsType || "CREDIT")}</div>
        <table class="meta">
          <tr><td>Invoice No</td><td><strong>${escHtml(d.dispatchNo)}</strong></td><td>L.R. No.</td><td>${escHtml(d.lrNo || "")}</td></tr>
          <tr><td>Invoice Date</td><td>${escHtml(String(d.invoiceDate || d.createdAt).slice(0, 10))}</td><td>L.R. Date</td><td>${escHtml(d.lrDate ? String(d.lrDate).slice(0, 10) : "")}</td></tr>
          <tr><td>Order No.</td><td>${escHtml(d.orderNo || d.agreementNo)}</td><td>Cases</td><td>${d.cases ?? 0}</td></tr>
          <tr><td>Order Date</td><td>${escHtml(d.orderDate ? String(d.orderDate).slice(0, 10) : "")}</td><td>Due Date</td><td>${escHtml(d.dueDate ? String(d.dueDate).slice(0, 10) : "")}</td></tr>
        </table>
        <div style="padding:5px 6px;font-size:9.5px;">
          <div>Transport :- ${escHtml(d.transport || "")}</div>
          <div>WEIGHT : ${escHtml(d.weight || "")} &middot; E-WAY BILL NO.: ${escHtml(d.eWayBillNo || "")}</div>
          ${d.specialNote ? `<div style="margin-top:3px;"><strong>NOTE: ${escHtml(d.specialNote)}</strong></div>` : ""}
        </div>
      </td>
      <td style="width:30%">
        <div style="text-decoration:underline;font-weight:700;">Party Name (PCD Franchisee) :</div>
        <div style="font-size:12px;font-weight:800;margin-top:2px;">${escHtml(d.distributorName)}</div>
        <div>${escHtml(d.distributorAddress || d.districtScope)}</div>
        ${d.distributorPhone ? `<div>PHONE: ${escHtml(d.distributorPhone)}</div>` : ""}
        <div><strong>GSTIN : ${escHtml(d.distributorGstNo || "—")}</strong></div>
        <div>Licence No.: ${escHtml([d.distributorLicenseNo, d.distributorDlNo21B].filter(Boolean).join(", ") || "—")}</div>
        <div style="font-style:italic;margin-top:4px;">Delivery At: ${escHtml(d.deliveryAt || d.districtScope)}</div>
      </td>
    </tr>
  </table>

  <table class="items box" style="margin-top:6px;">
    <thead>
      <tr>
        <th>S.N</th><th>HSN</th><th>Product Name</th><th>Pack</th><th>Qty</th><th>Free</th><th>Batch</th><th>Mfg</th><th>Exp</th><th>OLD MRP</th><th>NEW MRP</th><th>Rate</th><th>Dis%</th><th>GST%</th><th>Value</th><th>Amount</th>
      </tr>
    </thead>
    <tbody>${itemRows}</tbody>
  </table>

  <table class="hdr box" style="margin-top:6px;">
    <tr>
      <td style="width:65%">
        ${slabs.length > 0 ? `<table class="meta" style="margin-bottom:6px;"><thead><tr><th>CLASS</th><th class="r">TOTAL</th><th class="r">SCHEME</th><th class="r">DISCOUNT</th><th class="r">${isIgst ? "IGST" : "CGST+SGST"}</th></tr></thead><tbody>${slabRows}</tbody></table>` : ""}
        <div><strong>Total Items :- ${d.totalItems ?? items.length} &nbsp;|&nbsp; Total Qty :- ${totalQty}${totalFree > 0 ? ` (+${totalFree} Free)` : ""}</strong></div>
        <div style="font-weight:700;margin:4px 0;">${escHtml(words)}</div>
        <div style="border-top:1px solid #94a3b8;padding-top:4px;">
          <div style="font-weight:800;text-decoration:underline;">OUR BANK DETAILS AS :-</div>
          <div style="font-weight:700;">${escHtml(bankText)}</div>
          <div style="margin-top:4px;white-space:pre-line;font-size:9.5px;">${escHtml(d.termsSnapshot || "1. Goods once sold will not be taken back or exchanged.\n2. Bills not paid on due date will attract 24% interest.")}</div>
          <div style="margin-top:4px;">ACK NO.: ${escHtml(d.ackNo || "")} &nbsp; ACK DATE: ${escHtml(d.ackDate || "")}</div>
          <div style="font-family:monospace;">IRN NO.: ${escHtml(d.irnNo || "")}</div>
        </div>
      </td>
      <td style="width:35%">
        <table class="meta">
          <tr><td><strong>TOTAL</strong></td><td class="r"><strong>${Number(d.totalTaxableValue).toFixed(2)}</strong></td></tr>
          <tr><td>DIS AMT.</td><td class="r">${Number(d.discountTotal ?? 0).toFixed(2)}</td></tr>
          <tr><td>${isIgst ? "IGST PAYABLE" : "CGST + SGST"}</td><td class="r">${Number(d.totalGstValue).toFixed(2)}</td></tr>
          <tr><td>Round off</td><td class="r">${Number(d.roundOff ?? 0).toFixed(2)}</td></tr>
          <tr><td>CR/DR NOTE</td><td class="r">${Number(d.crDrNoteAmount ?? 0).toFixed(2)}</td></tr>
        </table>
        <div class="gt">
          <div style="font-weight:700;">Grand Total</div>
          <div style="font-size:18px;font-weight:900;">${Number(d.grandTotal).toFixed(2)}</div>
        </div>
        <div style="text-align:right;margin-top:16px;font-size:9px;color:#475569;">FOR ${escHtml(company?.name || DEFAULT_WATERMARK_COMPANY)} · Generated by ${escHtml(generatedBy)}</div>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return injectHtmlWatermark(html, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: `PCD GST Invoice - ${d.dispatchNo}`,
  });
}
