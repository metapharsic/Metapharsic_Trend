import {
  appendCsvWatermark,
  DEFAULT_WATERMARK_COMPANY,
  DEFAULT_WATERMARK_PLATFORM,
  injectHtmlWatermark,
} from "@/lib/watermark";

export type MrCallEntityFilter =
  | "ALL"
  | "DOCTOR"
  | "CHEMIST"
  | "STOCK_AUDIT"
  | "FOLLOW_UP"
  | "WITH_LEAD";

export type MrCallSampleFilter =
  | "ALL"
  | "WITH_SAMPLES"
  | "COUNTER_STOCK"
  | "NO_SAMPLES";

export type MrCallSortKey =
  | "LATEST"
  | "CQS_DESC"
  | "DURATION_DESC"
  | "SAMPLES_DESC";

export interface MrCallSampleProduct {
  id: string;
  name: string;
  sku?: string | null;
  therapySegment?: string | null;
  mrp?: number | string | null;
  ptr?: number | string | null;
  packSize?: string | null;
  currentBatchNo?: string | null;
  currentExpDate?: string | null;
}

export interface MrCallSample {
  id: string;
  quantity: number;
  product: MrCallSampleProduct;
}

export interface MrCallStockAudit {
  id: string;
  leftoverQty: number;
  invoicedQtyToDate: number;
  previousLeftoverQty: number | null;
  notes: string | null;
  recordedAt?: string | Date;
  product: {
    id: string;
    name: string;
    sku?: string | null;
    packSize?: string | null;
  };
}

export interface MrCallRecord {
  id: string;
  createdAt: string;
  purpose: string;
  feedback: string | null;
  durationMinutes: number | null;
  boxesPlaced: number | null;
  cqsScore: number | null;
  receptiveness?: string | null;
  followUpDate?: string | null;
  locationUnavailable?: boolean;
  latitude?: number | null;
  longitude?: number | null;
  photoUrl?: string | null;
  employeeName?: string | null;
  area?: string | null;
  subArea?: string | null;
  beatName?: string | null;
  address?: string | null;
  territory?: {
    id: string;
    name: string;
    region?: string | null;
    zone?: string | null;
  } | null;
  doctor: {
    id: string;
    fullName: string;
    clinicAddress: string | null;
    mobile?: string | null;
    whatsApp?: string | null;
  } | null;
  chemist: {
    id: string;
    name: string;
    address: string | null;
    mobile?: string | null;
    licenseNo?: string | null;
    dlCopyUrl?: string | null;
    dlStatus?: string | null;
  } | null;
  lead: {
    id: string;
    status: string;
    details?: string | null;
    followUpAction?: string | null;
    followUpDate?: string | Date | null;
  } | null;
  samples: MrCallSample[];
  stockAudits?: MrCallStockAudit[];
}

export interface MrCallAnalytics {
  totalCalls: number;
  doctorCalls: number;
  chemistCalls: number;
  otherCalls: number;
  avgCqs: number | null;
  avgDurationMinutes: number | null;
  totalDurationMinutes: number;
  totalSampleUnits: number;
  sampledCalls: number;
  samplingCoveragePct: number;
  totalSampleMrp: number;
  totalSamplePtr: number;
  totalBoxesPlaced: number;
  counterStockCalls: number;
  leadsGenerated: number;
  followUpsScheduled: number;
  followUpsDueTodayOrOverdue: number;
  stockAuditedVisits: number;
  stockAuditLines: number;
  stockOutCount: number;
  gpsVerifiedCalls: number;
  photoVerifiedCalls: number;
  topTherapies: { name: string; units: number; valueMrp: number }[];
  topSampledProducts: { name: string; units: number; valueMrp: number }[];
}

export interface MrCallFilterOptions {
  date?: string | null;
  entityFilter?: MrCallEntityFilter;
  sampleFilter?: MrCallSampleFilter;
  search?: string | null;
  sortBy?: MrCallSortKey;
}

export function getCallEntityType(v: Pick<MrCallRecord, "doctor" | "chemist">): "DOCTOR" | "CHEMIST" | "OTHER" {
  if (v.doctor) return "DOCTOR";
  if (v.chemist) return "CHEMIST";
  return "OTHER";
}

export function getCallEntityName(v: Pick<MrCallRecord, "doctor" | "chemist" | "purpose">): string {
  return v.doctor?.fullName || v.chemist?.name || v.purpose || "Field Call";
}

export function getCallLocationLabel(v: Pick<MrCallRecord, "subArea" | "beatName" | "area" | "territory">): string {
  const parts: string[] = [];
  if (v.subArea) parts.push(v.subArea);
  if (v.beatName && v.beatName !== v.subArea) parts.push(v.beatName);
  if (parts.length === 0) {
    if (v.area) parts.push(v.area);
    else if (v.territory?.name) parts.push(v.territory.name);
  }
  return parts.join(" · ") || "General Area";
}

export function getSampleTotals(samples: MrCallSample[] | undefined | null) {
  let units = 0;
  let mrp = 0;
  let ptr = 0;
  for (const s of samples || []) {
    const qty = Number(s.quantity || 0);
    units += qty;
    mrp += qty * Number(s.product?.mrp || 0);
    ptr += qty * Number(s.product?.ptr || 0);
  }
  return {
    units,
    mrp: Math.round(mrp),
    ptr: Math.round(ptr),
  };
}

export function matchesMrCallSearch(v: MrCallRecord, rawQuery: string | null | undefined): boolean {
  const q = String(rawQuery || "").trim().toLowerCase();
  if (!q) return true;

  const sampleFields = (v.samples || []).flatMap((s) => [
    s.product?.name,
    s.product?.sku,
    s.product?.therapySegment,
  ]);
  const auditFields = (v.stockAudits || []).flatMap((a) => [
    a.product?.name,
    a.product?.sku,
    a.notes,
  ]);

  const haystack = [
    v.doctor?.fullName,
    v.doctor?.clinicAddress,
    v.doctor?.mobile,
    v.doctor?.whatsApp,
    v.chemist?.name,
    v.chemist?.address,
    v.chemist?.mobile,
    v.chemist?.licenseNo,
    v.employeeName,
    v.purpose,
    v.feedback,
    v.receptiveness,
    v.area,
    v.subArea,
    v.beatName,
    v.territory?.name,
    v.lead?.status,
    v.lead?.details,
    ...sampleFields,
    ...auditFields,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return haystack.includes(q);
}

export function filterAndSortMrCalls<T extends MrCallRecord>(
  visits: T[],
  options: MrCallFilterOptions = {}
): T[] {
  const {
    date,
    entityFilter = "ALL",
    sampleFilter = "ALL",
    search,
    sortBy = "LATEST",
  } = options;

  const filtered = visits.filter((v) => {
    if (date && String(v.createdAt).slice(0, 10) !== date) return false;

    if (entityFilter === "DOCTOR" && !v.doctor) return false;
    if (entityFilter === "CHEMIST" && !v.chemist) return false;
    if (entityFilter === "STOCK_AUDIT" && (!v.stockAudits || v.stockAudits.length === 0)) return false;
    if (entityFilter === "FOLLOW_UP" && !v.followUpDate) return false;
    if (entityFilter === "WITH_LEAD" && !v.lead) return false;

    const hasSamples = Boolean(v.samples && v.samples.length > 0);
    const boxes = Number(v.boxesPlaced || 0);
    if (sampleFilter === "WITH_SAMPLES" && !hasSamples) return false;
    if (sampleFilter === "COUNTER_STOCK" && (boxes <= 0 || hasSamples)) return false;
    if (sampleFilter === "NO_SAMPLES" && (hasSamples || boxes > 0)) return false;

    if (!matchesMrCallSearch(v, search)) return false;
    return true;
  });

  const sorted = [...filtered];
  sorted.sort((a, b) => {
    if (sortBy === "CQS_DESC") {
      const diff = (b.cqsScore ?? -1) - (a.cqsScore ?? -1);
      if (diff !== 0) return diff;
    } else if (sortBy === "DURATION_DESC") {
      const diff = (b.durationMinutes ?? -1) - (a.durationMinutes ?? -1);
      if (diff !== 0) return diff;
    } else if (sortBy === "SAMPLES_DESC") {
      const aQty = getSampleTotals(a.samples).units + Number(a.boxesPlaced || 0);
      const bQty = getSampleTotals(b.samples).units + Number(b.boxesPlaced || 0);
      const diff = bQty - aQty;
      if (diff !== 0) return diff;
    }
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  return sorted;
}

export function computeMrCallAnalytics(
  visits: MrCallRecord[],
  now: Date = new Date()
): MrCallAnalytics {
  const todayIso = now.toISOString().slice(0, 10);

  let doctorCalls = 0;
  let chemistCalls = 0;
  let otherCalls = 0;
  let cqsSum = 0;
  let cqsCount = 0;
  let durationSum = 0;
  let durationCount = 0;
  let totalSampleUnits = 0;
  let sampledCalls = 0;
  let totalSampleMrp = 0;
  let totalSamplePtr = 0;
  let totalBoxesPlaced = 0;
  let counterStockCalls = 0;
  let leadsGenerated = 0;
  let followUpsScheduled = 0;
  let followUpsDueTodayOrOverdue = 0;
  let stockAuditedVisits = 0;
  let stockAuditLines = 0;
  let stockOutCount = 0;
  let gpsVerifiedCalls = 0;
  let photoVerifiedCalls = 0;

  const therapyMap = new Map<string, { units: number; valueMrp: number }>();
  const productMap = new Map<string, { units: number; valueMrp: number }>();

  for (const v of visits) {
    if (v.doctor) doctorCalls++;
    else if (v.chemist) chemistCalls++;
    else otherCalls++;

    if (typeof v.cqsScore === "number" && Number.isFinite(v.cqsScore)) {
      cqsSum += v.cqsScore;
      cqsCount++;
    }
    if (typeof v.durationMinutes === "number" && Number.isFinite(v.durationMinutes)) {
      durationSum += v.durationMinutes;
      durationCount++;
    }

    const hasSamples = Boolean(v.samples && v.samples.length > 0);
    if (hasSamples) {
      sampledCalls++;
      for (const s of v.samples) {
        const qty = Number(s.quantity || 0);
        const lineMrp = qty * Number(s.product?.mrp || 0);
        const linePtr = qty * Number(s.product?.ptr || 0);
        totalSampleUnits += qty;
        totalSampleMrp += lineMrp;
        totalSamplePtr += linePtr;

        const seg = s.product?.therapySegment || "General Detailing";
        const t = therapyMap.get(seg) || { units: 0, valueMrp: 0 };
        t.units += qty;
        t.valueMrp += lineMrp;
        therapyMap.set(seg, t);

        const pName = s.product?.name || "Sample SKU";
        const p = productMap.get(pName) || { units: 0, valueMrp: 0 };
        p.units += qty;
        p.valueMrp += lineMrp;
        productMap.set(pName, p);
      }
    }

    const boxes = Number(v.boxesPlaced || 0);
    totalBoxesPlaced += boxes;
    if (boxes > 0 && !hasSamples) {
      counterStockCalls++;
    }

    if (v.lead) leadsGenerated++;
    if (v.followUpDate) {
      followUpsScheduled++;
      const followIso = String(v.followUpDate).slice(0, 10);
      if (followIso <= todayIso) followUpsDueTodayOrOverdue++;
    }

    if (v.stockAudits && v.stockAudits.length > 0) {
      stockAuditedVisits++;
      stockAuditLines += v.stockAudits.length;
      for (const a of v.stockAudits) {
        if (Number(a.leftoverQty) === 0) stockOutCount++;
      }
    }

    if (!v.locationUnavailable && ((v.latitude ?? 0) !== 0 || (v.longitude ?? 0) !== 0)) {
      gpsVerifiedCalls++;
    }
    if (v.photoUrl) photoVerifiedCalls++;
  }

  const totalCalls = visits.length;
  const topTherapies = Array.from(therapyMap.entries())
    .map(([name, val]) => ({ name, units: val.units, valueMrp: Math.round(val.valueMrp) }))
    .sort((a, b) => b.units - a.units);

  const topSampledProducts = Array.from(productMap.entries())
    .map(([name, val]) => ({ name, units: val.units, valueMrp: Math.round(val.valueMrp) }))
    .sort((a, b) => b.units - a.units);

  return {
    totalCalls,
    doctorCalls,
    chemistCalls,
    otherCalls,
    avgCqs: cqsCount > 0 ? Math.round((cqsSum / cqsCount) * 10) / 10 : null,
    avgDurationMinutes: durationCount > 0 ? Math.round(durationSum / durationCount) : null,
    totalDurationMinutes: durationSum,
    totalSampleUnits,
    sampledCalls,
    samplingCoveragePct: totalCalls > 0 ? Math.round((sampledCalls / totalCalls) * 100) : 0,
    totalSampleMrp: Math.round(totalSampleMrp),
    totalSamplePtr: Math.round(totalSamplePtr),
    totalBoxesPlaced,
    counterStockCalls,
    leadsGenerated,
    followUpsScheduled,
    followUpsDueTodayOrOverdue,
    stockAuditedVisits,
    stockAuditLines,
    stockOutCount,
    gpsVerifiedCalls,
    photoVerifiedCalls,
    topTherapies,
    topSampledProducts,
  };
}

function csvCell(v: unknown): string {
  const s = String(v ?? "");
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function escHtml(v: unknown): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtIstDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "Asia/Kolkata",
  });
}

function fmtIstTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

export function buildMrCallsCsv(visits: MrCallRecord[], documentTitle = "My Calls Export"): string {
  const headers = [
    "Date",
    "Time (IST)",
    "MR Name",
    "Entity Type",
    "Entity Name",
    "Area / Beat",
    "Contact / License",
    "Purpose",
    "Receptiveness",
    "CQS Score",
    "Duration (min)",
    "Samples Distributed",
    "Sample MRP (INR)",
    "Boxes Placed",
    "Chemist Leftover Audits",
    "Stock-Outs (0 Left)",
    "Follow-Up Date",
    "Lead Status",
    "GPS Verified",
    "Feedback",
  ];

  const rows = visits.map((v) => {
    const sampleSummary = (v.samples || [])
      .map((s) => `${s.product?.name || "SKU"} x${s.quantity}`)
      .join(" | ");
    const sampleTotals = getSampleTotals(v.samples);
    const auditSummary = (v.stockAudits || [])
      .map((a) => `${a.product?.name || "Med"}: ${a.leftoverQty}/${a.invoicedQtyToDate}`)
      .join(" | ");
    const stockOuts = (v.stockAudits || []).filter((a) => a.leftoverQty === 0).length;
    const contactOrDl = v.doctor
      ? v.doctor.mobile || v.doctor.whatsApp || ""
      : [v.chemist?.mobile, v.chemist?.licenseNo ? `DL:${v.chemist.licenseNo}` : ""].filter(Boolean).join(" / ");
    const gpsOk = !v.locationUnavailable && ((v.latitude ?? 0) !== 0 || (v.longitude ?? 0) !== 0);

    return [
      fmtIstDate(v.createdAt),
      fmtIstTime(v.createdAt),
      v.employeeName || "",
      getCallEntityType(v),
      getCallEntityName(v),
      getCallLocationLabel(v),
      contactOrDl,
      v.purpose || "",
      v.receptiveness || "",
      v.cqsScore ?? "",
      v.durationMinutes ?? "",
      sampleSummary,
      sampleTotals.mrp,
      v.boxesPlaced ?? "",
      auditSummary,
      stockOuts,
      v.followUpDate ? String(v.followUpDate).slice(0, 10) : "",
      v.lead?.status ? v.lead.status.replace(/_/g, " ") : "",
      gpsOk ? "Yes" : "No",
      v.feedback || "",
    ]
      .map(csvCell)
      .join(",");
  });

  const csvBody = [headers.map(csvCell).join(","), ...rows].join("\r\n");
  return appendCsvWatermark(csvBody, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle,
  });
}

export function buildMrCallsHtml(
  visits: MrCallRecord[],
  analytics: MrCallAnalytics,
  filterSummary: string,
  exportedBy = "Field Rep"
): string {
  const rowsHtml = visits
    .map((v, idx) => {
      const entityType = getCallEntityType(v);
      const sampleTotals = getSampleTotals(v.samples);
      const stockOuts = (v.stockAudits || []).filter((a) => a.leftoverQty === 0).length;
      const samplesText =
        v.samples && v.samples.length > 0
          ? v.samples.map((s) => `${escHtml(s.product?.name)} (${s.quantity})`).join(", ")
          : v.boxesPlaced
          ? `${v.boxesPlaced} counter box${v.boxesPlaced === 1 ? "" : "es"}`
          : "Pure Detailing";
      const auditText =
        v.stockAudits && v.stockAudits.length > 0
          ? v.stockAudits
              .map(
                (a) =>
                  `${escHtml(a.product?.name)}: <b>${a.leftoverQty}</b>/${a.invoicedQtyToDate}${
                    a.leftoverQty === 0 ? " (0 LEFT)" : ""
                  }`
              )
              .join("<br/>")
          : "—";

      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escHtml(fmtIstDate(v.createdAt))}</strong><br/><span class="muted">${escHtml(fmtIstTime(v.createdAt))}</span></td>
        <td><span class="pill pill-${entityType.toLowerCase()}">${entityType}</span><br/><strong>${escHtml(getCallEntityName(v))}</strong><br/><span class="muted">${escHtml(getCallLocationLabel(v))}</span></td>
        <td>${escHtml(v.employeeName || exportedBy)}</td>
        <td><strong>${escHtml(v.purpose)}</strong>${v.feedback ? `<br/><span class="muted">"${escHtml(v.feedback)}"</span>` : ""}</td>
        <td class="num">${v.cqsScore !== null && v.cqsScore !== undefined ? `${v.cqsScore.toFixed(1)}/10` : "—"}<br/><span class="muted">${v.durationMinutes ?? "—"} min</span></td>
        <td>${samplesText}${sampleTotals.mrp > 0 ? `<br/><span class="muted">MRP ₹${sampleTotals.mrp.toLocaleString("en-IN")}</span>` : ""}</td>
        <td>${auditText}${stockOuts > 0 ? `<br/><span class="alert">${stockOuts} stock-out</span>` : ""}</td>
        <td>${v.followUpDate ? escHtml(fmtIstDate(v.followUpDate)) : "—"}${v.lead ? `<br/><span class="lead">Lead: ${escHtml(v.lead.status.replace(/_/g, " "))}</span>` : ""}</td>
      </tr>`;
    })
    .join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>My Calls Executive Field Dossier — Trend MR</title>
<style>
  body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; color: #0f172a; margin: 24px; background: #fff; }
  .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #065f46; padding-bottom: 12px; margin-bottom: 16px; }
  .title { font-size: 20px; font-weight: 800; color: #0f172a; margin: 0; }
  .sub { font-size: 12px; color: #475569; margin-top: 4px; }
  .kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 10px; margin-bottom: 18px; }
  .kpi { border: 1px solid #e2e8f0; border-radius: 10px; padding: 10px 12px; background: #f8fafc; }
  .kpi-label { font-size: 10px; text-transform: uppercase; font-weight: 700; color: #64748b; letter-spacing: .04em; }
  .kpi-val { font-size: 18px; font-weight: 800; color: #0f172a; margin-top: 3px; }
  .kpi-note { font-size: 10px; color: #64748b; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; font-size: 11px; }
  th { background: #0f172a; color: #fff; text-align: left; padding: 8px 8px; font-size: 10px; text-transform: uppercase; letter-spacing: .04em; }
  td { border-bottom: 1px solid #e2e8f0; padding: 7px 8px; vertical-align: top; }
  tr:nth-child(even) td { background: #f8fafc; }
  .num { text-align: right; white-space: nowrap; }
  .muted { color: #64748b; font-size: 10px; }
  .pill { display: inline-block; font-size: 9px; font-weight: 700; padding: 1px 6px; border-radius: 999px; margin-bottom: 2px; }
  .pill-doctor { background: #d1fae5; color: #065f46; }
  .pill-chemist { background: #fef3c7; color: #92400e; }
  .pill-other { background: #e2e8f0; color: #334155; }
  .alert { color: #b91c1c; font-weight: 700; font-size: 10px; }
  .lead { color: #0369a1; font-weight: 700; font-size: 10px; }
  @media print { .no-print { display: none; } body { margin: 10px; } }
</style>
</head>
<body>
  <div class="header">
    <div>
      <h1 class="title">Field Calls Executive Dossier (${analytics.totalCalls} calls)</h1>
      <div class="sub">${escHtml(DEFAULT_WATERMARK_COMPANY)} · ${escHtml(DEFAULT_WATERMARK_PLATFORM)} · Scope: ${escHtml(filterSummary)} · Exported by ${escHtml(exportedBy)}</div>
    </div>
    <button class="no-print" onclick="window.print()" style="background:#065f46;color:#fff;border:none;border-radius:8px;padding:8px 14px;font-weight:700;cursor:pointer;">Print / Save PDF</button>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-label">Total Calls</div><div class="kpi-val">${analytics.totalCalls}</div><div class="kpi-note">${analytics.doctorCalls} Doc · ${analytics.chemistCalls} Chem</div></div>
    <div class="kpi"><div class="kpi-label">Avg CQS / Duration</div><div class="kpi-val">${analytics.avgCqs !== null ? `${analytics.avgCqs}/10` : "—"}</div><div class="kpi-note">${analytics.avgDurationMinutes !== null ? `${analytics.avgDurationMinutes} min avg` : "—"}</div></div>
    <div class="kpi"><div class="kpi-label">Sampling Value</div><div class="kpi-val">₹${analytics.totalSampleMrp.toLocaleString("en-IN")}</div><div class="kpi-note">${analytics.totalSampleUnits} units · ${analytics.samplingCoveragePct}% cov</div></div>
    <div class="kpi"><div class="kpi-label">Stock Audits</div><div class="kpi-val">${analytics.stockAuditedVisits}</div><div class="kpi-note">${analytics.stockAuditLines} SKUs · ${analytics.stockOutCount} stock-out</div></div>
    <div class="kpi"><div class="kpi-label">Follow-Ups</div><div class="kpi-val">${analytics.followUpsScheduled}</div><div class="kpi-note">${analytics.followUpsDueTodayOrOverdue} due / overdue</div></div>
    <div class="kpi"><div class="kpi-label">Compliance</div><div class="kpi-val">${analytics.gpsVerifiedCalls}/${analytics.totalCalls}</div><div class="kpi-note">${analytics.photoVerifiedCalls} photo · ${analytics.leadsGenerated} leads</div></div>
  </div>

  <table>
    <thead>
      <tr>
        <th>#</th>
        <th>Date & Time</th>
        <th>Customer & Territory</th>
        <th>MR</th>
        <th>Purpose & Notes</th>
        <th class="num">CQS / Dur</th>
        <th>Samples / Boxes</th>
        <th>Leftover Audits</th>
        <th>Follow-Up / Lead</th>
      </tr>
    </thead>
    <tbody>
      ${rowsHtml || `<tr><td colspan="9" style="text-align:center;color:#64748b;padding:20px;">No calls match the selected filter criteria.</td></tr>`}
    </tbody>
  </table>
</body>
</html>`;

  return injectHtmlWatermark(html, {
    companyName: DEFAULT_WATERMARK_COMPANY,
    platform: DEFAULT_WATERMARK_PLATFORM,
    documentTitle: `Field Calls Dossier (${filterSummary})`,
  });
}
