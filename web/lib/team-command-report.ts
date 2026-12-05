import type ExcelJS from "exceljs";
import {
  TEAM_COMMAND_SECTIONS,
  type TeamCommandPayload,
  type TeamCommandRow,
  type TeamCommandSectionId,
} from "@/lib/team-command-logic";
import {
  appendCsvWatermark,
  applyWorkbookWatermark,
  buildWatermarkMetadata,
  injectHtmlWatermark,
} from "@/lib/watermark";

export type TeamCommandExportFormat = "XLSX" | "CSV" | "HTML" | "PRINT" | "JSON";

export interface TeamCommandReportOptions {
  payload: TeamCommandPayload;
  sections: TeamCommandSectionId[];
  scopeLabel: string;
  generatedBy: string;
  generatedAt?: Date;
}

const VALID_SECTION_ORDER = TEAM_COMMAND_SECTIONS.map((s) => s.id);

export function normalizeSelectedSections(sections: TeamCommandSectionId[]): TeamCommandSectionId[] {
  const wanted = new Set(sections);
  const ordered = VALID_SECTION_ORDER.filter((id) => wanted.has(id));
  return ordered.length > 0 ? ordered : ["EXEC_SUMMARY"];
}

function escHtml(val: unknown): string {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function csvCell(val: unknown): string {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function fmtTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleTimeString("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  });
}

function fmtInr(v: number): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Math.round(Number(v) || 0));
}

function fmtNum(v: number, digits = 0): string {
  const n = Number(v) || 0;
  return digits > 0 ? n.toFixed(digits) : String(Math.round(n));
}

// ─── Excel Workbook Generator (Selective Worksheets + Formulas + Watermark) ──

const NAVY = "0F172A";
const SUB_NAVY = "1E293B";
const SLATE_BG = "F1F5F9";
const TOTAL_BG = "E2E8F0";
const RUPEE_FMT = "₹#,##0";
const INT_FMT = "#,##0";
const DEC_FMT = "#,##0.0";
const KM_FMT = "#,##0.00";
const PCT_FMT = "0.0%";

const THIN_BORDER = {
  top: { style: "thin" as const, color: { argb: "CBD5E1" } },
  left: { style: "thin" as const, color: { argb: "CBD5E1" } },
  bottom: { style: "thin" as const, color: { argb: "CBD5E1" } },
  right: { style: "thin" as const, color: { argb: "CBD5E1" } },
};

function setupWorksheetBanner(
  wb: ExcelJS.Workbook,
  sheetName: string,
  title: string,
  subtitle: string,
  colCount: number
): ExcelJS.Worksheet {
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 4 }],
    pageSetup: {
      paperSize: 9,
      orientation: "landscape",
      fitToPage: true,
      fitToWidth: 1,
      fitToHeight: 0,
    },
  });
  const lastCol = ws.getColumn(colCount).letter;
  ws.mergeCells(`A1:${lastCol}1`);
  const titleCell = ws.getCell("A1");
  titleCell.value = title;
  titleCell.font = { name: "Segoe UI", size: 13, bold: true, color: { argb: "FFFFFF" } };
  titleCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
  titleCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(1).height = 26;

  ws.mergeCells(`A2:${lastCol}2`);
  const subCell = ws.getCell("A2");
  subCell.value = subtitle;
  subCell.font = { name: "Segoe UI", size: 9, italic: true, color: { argb: "334155" } };
  subCell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SLATE_BG } };
  subCell.alignment = { vertical: "middle", horizontal: "left", indent: 1 };
  ws.getRow(2).height = 19;

  return ws;
}

function writeTableHeaders(ws: ExcelJS.Worksheet, headers: string[], widths: number[]): void {
  const hdr = ws.getRow(4);
  hdr.values = headers;
  hdr.height = 24;
  hdr.eachCell((cell) => {
    cell.font = { name: "Segoe UI", size: 9.5, bold: true, color: { argb: "FFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SUB_NAVY } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = THIN_BORDER;
  });
  widths.forEach((w, idx) => {
    ws.getColumn(idx + 1).width = w;
  });
}

function styleDataRow(
  row: ExcelJS.Row,
  colCount: number,
  numericCols: number[] = [],
  formats: Record<number, string> = {},
  zebra = false
): void {
  row.height = 20;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.border = THIN_BORDER;
    cell.font = { name: "Segoe UI", size: 9, color: { argb: "0F172A" } };
    if (zebra) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "F8FAFC" } };
    }
    cell.alignment = {
      vertical: "middle",
      horizontal: numericCols.includes(c) ? "right" : "left",
      wrapText: false,
    };
    if (formats[c]) cell.numFmt = formats[c];
  }
}

function styleTotalRow(
  row: ExcelJS.Row,
  colCount: number,
  numericCols: number[] = [],
  formats: Record<number, string> = {}
): void {
  row.height = 23;
  for (let c = 1; c <= colCount; c++) {
    const cell = row.getCell(c);
    cell.border = THIN_BORDER;
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: TOTAL_BG } };
    cell.font = { name: "Segoe UI", size: 9.5, bold: true, color: { argb: "0F172A" } };
    cell.alignment = {
      vertical: "middle",
      horizontal: numericCols.includes(c) ? "right" : "left",
    };
    if (formats[c]) cell.numFmt = formats[c];
  }
}

export async function buildTeamCommandWorkbook(
  opts: TeamCommandReportOptions
): Promise<ExcelJS.Workbook> {
  const ExcelJSModule = (await import("exceljs")).default;
  const wb = new ExcelJSModule.Workbook();
  const generatedAt = opts.generatedAt ?? new Date();
  wb.creator = `${opts.generatedBy} · Trend MR Pharma OS`;
  wb.created = generatedAt;
  wb.calcProperties = { fullCalcOnLoad: true };

  const sections = normalizeSelectedSections(opts.sections);
  const { payload, scopeLabel, generatedBy } = opts;
  const { team, summary, territoryRollup, callLogs, period } = payload;
  const subtitle = `Period: ${period.label} (${period.startYmd} to ${period.endYmd}) · Scope: ${scopeLabel} · Generated By: ${generatedBy} · ${generatedAt.toISOString()}`;

  // 1. EXEC_SUMMARY
  if (sections.includes("EXEC_SUMMARY")) {
    const ws = setupWorksheetBanner(
      wb,
      "Executive Summary",
      "Team Field Command — Executive KPI & Performance Summary",
      subtitle,
      4
    );
    writeTableHeaders(ws, ["Category", "Metric", "Value", "Benchmark / Context"], [22, 34, 22, 42]);

    const kpiRows: Array<[string, string, string | number, string, string?]> = [
      ["Roster & Shift", "Total MRs in Report Scope", summary.totalReps, `${summary.activeRepsCount} active accounts`, INT_FMT],
      ["Roster & Shift", "Active / Checked In Field", summary.checkedInCount, `${summary.checkedOutCount} checked out · ${summary.notInCount} not in · ${summary.onLeaveCount} on leave`, INT_FMT],
      ["Field Execution", "Total Field Calls", summary.totalCalls, `Avg ${summary.avgCallsPerActiveRep} calls per active rep`, INT_FMT],
      ["Field Execution", "Doctor / Chemist / Hospital Split", `${summary.doctorCalls} / ${summary.chemistCalls} / ${summary.hospitalCalls}`, `${summary.totalUniqueDoctors} unique doctors · ${summary.totalUniqueChemists} unique chemists`, undefined],
      ["Field Execution", "Average Call Quality Score (CQS)", summary.avgCqsScore !== null ? summary.avgCqsScore : "N/A", "Average across CQS-scored visits", DEC_FMT],
      ["Commercial Output", "Orders Booked (Non-Cancelled)", summary.ordersCount, `${summary.billedUnits} billed + ${summary.freeUnits} free units`, INT_FMT],
      ["Commercial Output", "Net PTR Sales (Ex-GST)", summary.netSales, `Gross: ${fmtInr(summary.grossSales)} · Invoiced: ${fmtInr(summary.invoicedSales)}`, RUPEE_FMT],
      ["Commercial Output", "Prorated Period Target", summary.totalPeriodTarget, `Team Target Achievement: ${summary.teamTargetAchievementPct}%`, RUPEE_FMT],
      ["Commercial Output", "Team Achievement %", summary.totalPeriodTarget > 0 ? summary.netSales / summary.totalPeriodTarget : 0, "Net Sales / Prorated Target", PCT_FMT],
      ["Collections & Claims", "Collections Banked", summary.totalCollections, `Expenses Claimed: ${fmtInr(summary.expenseClaimed)} · Approved: ${fmtInr(summary.expenseApproved)}`, RUPEE_FMT],
      ["GPS & Discipline", "Total Travel Distance (Km)", summary.totalDistanceKm, "Genuine GPS legs grouped per calendar day", KM_FMT],
      ["GPS & Discipline", "GPS Alerts (Mocked / No Signal / Stale)", summary.gpsAlertCount, `${summary.mockedGpsCount} mocked · ${summary.noSignalGpsCount} no signal · ${summary.staleGpsCount} stale`, INT_FMT],
      ["Compliance", "Tour Plan Adherence %", summary.plannedStops > 0 ? summary.completedPlannedStops / summary.plannedStops : 0, `${summary.completedPlannedStops}/${summary.plannedStops} planned stops completed`, PCT_FMT],
      ["Compliance", "Flagged Visit Anomalies", summary.totalAnomalies, `${summary.pendingAnomalyReviews} awaiting supervisor review`, INT_FMT],
    ];

    kpiRows.forEach((k, idx) => {
      const r = ws.getRow(5 + idx);
      r.values = [k[0], k[1], k[2], k[3]];
      styleDataRow(
        r,
        4,
        typeof k[2] === "number" ? [3] : [],
        k[4] && typeof k[2] === "number" ? { 3: k[4] } : {},
        idx % 2 === 1
      );
      r.getCell(2).font = { name: "Segoe UI", size: 9.5, bold: true, color: { argb: "0F172A" } };
    });
  }

  // 2. ATTENDANCE
  if (sections.includes("ATTENDANCE")) {
    const ws = setupWorksheetBanner(
      wb,
      "Attendance & Shift",
      "Attendance, Check-In Discipline & Leave Summary",
      subtitle,
      10
    );
    writeTableHeaders(
      ws,
      ["#", "MR Name", "Territories", "Reporting Manager", "Shift Status", "Check-In (IST)", "Check-Out (IST)", "Present Days", "Leave Days", "Shift Hours"],
      [6, 24, 28, 22, 16, 15, 15, 13, 12, 13]
    );
    const firstRow = 5;
    team.forEach((m, idx) => {
      const r = ws.getRow(firstRow + idx);
      r.values = [
        idx + 1,
        m.name,
        m.territory,
        m.managerName,
        m.attendanceStatus,
        fmtTime(m.checkInTime),
        fmtTime(m.checkOutTime),
        m.presentDays,
        m.leaveDays,
        Math.round((m.shiftMinutes / 60) * 100) / 100,
      ];
      styleDataRow(r, 10, [1, 8, 9, 10], { 1: INT_FMT, 8: INT_FMT, 9: INT_FMT, 10: KM_FMT }, idx % 2 === 1);
    });
    if (team.length > 0) {
      const lastRow = firstRow + team.length - 1;
      const tot = ws.getRow(lastRow + 1);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${team.length} MRs)`;
      tot.getCell(8).value = { formula: `SUM(H${firstRow}:H${lastRow})`, result: team.reduce((s, m) => s + m.presentDays, 0) };
      tot.getCell(9).value = { formula: `SUM(I${firstRow}:I${lastRow})`, result: team.reduce((s, m) => s + m.leaveDays, 0) };
      tot.getCell(10).value = { formula: `SUM(J${firstRow}:J${lastRow})`, result: Math.round(team.reduce((s, m) => s + m.shiftMinutes / 60, 0) * 100) / 100 };
      styleTotalRow(tot, 10, [8, 9, 10], { 8: INT_FMT, 9: INT_FMT, 10: KM_FMT });
    }
  }

  // 3. GPS_TELEMETRY
  if (sections.includes("GPS_TELEMETRY")) {
    const ws = setupWorksheetBanner(
      wb,
      "GPS & Telemetry",
      "GPS Signal Integrity, Coordinates & Travel Distance",
      subtitle,
      11
    );
    writeTableHeaders(
      ws,
      ["#", "MR Name", "Territories", "GPS Status", "Last Fix (IST)", "Age (Min)", "Last Latitude", "Last Longitude", "Valid Pings", "Mocked Pings", "Distance (Km)"],
      [6, 24, 26, 15, 20, 12, 14, 14, 12, 13, 14]
    );
    const firstRow = 5;
    team.forEach((m, idx) => {
      const r = ws.getRow(firstRow + idx);
      r.values = [
        idx + 1,
        m.name,
        m.territory,
        m.gpsStatus,
        fmtDateTime(m.lastFixAt),
        m.minutesSinceLastFix ?? "—",
        m.lastLatitude ?? "—",
        m.lastLongitude ?? "—",
        m.pingCount - m.mockedPingCount,
        m.mockedPingCount,
        m.distanceKm,
      ];
      styleDataRow(
        r,
        11,
        [1, 6, 7, 8, 9, 10, 11],
        { 1: INT_FMT, 9: INT_FMT, 10: INT_FMT, 11: KM_FMT },
        idx % 2 === 1
      );
      if (m.gpsStatus === "MOCKED") {
        r.getCell(4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FEE2E2" } };
        r.getCell(4).font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "B91C1C" } };
      } else if (m.gpsStatus === "NO_SIGNAL" || m.gpsStatus === "STALE") {
        r.getCell(4).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FEF3C7" } };
        r.getCell(4).font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "B45309" } };
      }
    });
    if (team.length > 0) {
      const lastRow = firstRow + team.length - 1;
      const tot = ws.getRow(lastRow + 1);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${team.length} MRs)`;
      tot.getCell(9).value = { formula: `SUM(I${firstRow}:I${lastRow})`, result: team.reduce((s, m) => s + (m.pingCount - m.mockedPingCount), 0) };
      tot.getCell(10).value = { formula: `SUM(J${firstRow}:J${lastRow})`, result: team.reduce((s, m) => s + m.mockedPingCount, 0) };
      tot.getCell(11).value = { formula: `SUM(K${firstRow}:K${lastRow})`, result: summary.totalDistanceKm };
      styleTotalRow(tot, 11, [9, 10, 11], { 9: INT_FMT, 10: INT_FMT, 11: KM_FMT });
    }
  }

  // 4. CALLS_COVERAGE
  if (sections.includes("CALLS_COVERAGE")) {
    const ws = setupWorksheetBanner(
      wb,
      "Calls & Coverage",
      "Doctor & Chemist Field Calls, Entity Coverage & Quality (CQS)",
      subtitle,
      11
    );
    writeTableHeaders(
      ws,
      ["#", "MR Name", "Territories", "Total Calls", "Doctor Calls", "Chemist Calls", "Hospital Calls", "Unique Doctors", "Unique Chemists", "Boxes Placed", "Avg CQS"],
      [6, 24, 26, 12, 13, 14, 14, 15, 15, 13, 12]
    );
    const firstRow = 5;
    team.forEach((m, idx) => {
      const r = ws.getRow(firstRow + idx);
      r.values = [
        idx + 1,
        m.name,
        m.territory,
        m.callsToday,
        m.doctorCalls,
        m.chemistCalls,
        m.hospitalCalls,
        m.uniqueDoctors,
        m.uniqueChemists,
        m.totalBoxesPlaced,
        m.avgCqsScore ?? "—",
      ];
      styleDataRow(
        r,
        11,
        [1, 4, 5, 6, 7, 8, 9, 10, 11],
        { 1: INT_FMT, 4: INT_FMT, 5: INT_FMT, 6: INT_FMT, 7: INT_FMT, 8: INT_FMT, 9: INT_FMT, 10: INT_FMT, 11: DEC_FMT },
        idx % 2 === 1
      );
    });
    if (team.length > 0) {
      const lastRow = firstRow + team.length - 1;
      const tot = ws.getRow(lastRow + 1);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${team.length} MRs)`;
      for (const colIdx of [4, 5, 6, 7, 8, 9, 10]) {
        const l = ws.getColumn(colIdx).letter;
        tot.getCell(colIdx).value = { formula: `SUM(${l}${firstRow}:${l}${lastRow})` };
      }
      tot.getCell(11).value = { formula: `IFERROR(AVERAGE(K${firstRow}:K${lastRow}),0)`, result: summary.avgCqsScore ?? 0 };
      styleTotalRow(
        tot,
        11,
        [4, 5, 6, 7, 8, 9, 10, 11],
        { 4: INT_FMT, 5: INT_FMT, 6: INT_FMT, 7: INT_FMT, 8: INT_FMT, 9: INT_FMT, 10: INT_FMT, 11: DEC_FMT }
      );
    }
  }

  // 5. SALES_TARGETS
  if (sections.includes("SALES_TARGETS")) {
    const ws = setupWorksheetBanner(
      wb,
      "Sales & Targets",
      "Orders Booked, Free Schemes, Net Sales (PTR) & Target Achievement",
      subtitle,
      11
    );
    writeTableHeaders(
      ws,
      ["#", "MR Name", "Territories", "Orders", "Billed Qty", "Free Qty", "Gross Sales (₹)", "Net Sales Ex-GST (₹)", "Period Target (₹)", "Full Target (₹)", "Achievement %"],
      [6, 24, 26, 10, 12, 11, 16, 18, 17, 16, 15]
    );
    const firstRow = 5;
    team.forEach((m, idx) => {
      const rowNum = firstRow + idx;
      const r = ws.getRow(rowNum);
      r.values = [
        idx + 1,
        m.name,
        m.territory,
        m.ordersCount,
        m.billedUnits,
        m.freeUnits,
        m.grossSales,
        m.netSales,
        m.periodTarget,
        m.fullTarget,
        null,
      ];
      r.getCell(11).value = {
        formula: `IF(I${rowNum}>0,H${rowNum}/I${rowNum},0)`,
        result: m.periodTarget > 0 ? m.netSales / m.periodTarget : 0,
      };
      styleDataRow(
        r,
        11,
        [1, 4, 5, 6, 7, 8, 9, 10, 11],
        { 1: INT_FMT, 4: INT_FMT, 5: INT_FMT, 6: INT_FMT, 7: RUPEE_FMT, 8: RUPEE_FMT, 9: RUPEE_FMT, 10: RUPEE_FMT, 11: PCT_FMT },
        idx % 2 === 1
      );
    });
    if (team.length > 0) {
      const lastRow = firstRow + team.length - 1;
      const totRowNum = lastRow + 1;
      const tot = ws.getRow(totRowNum);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${team.length} MRs)`;
      for (const colIdx of [4, 5, 6, 7, 8, 9, 10]) {
        const l = ws.getColumn(colIdx).letter;
        tot.getCell(colIdx).value = { formula: `SUM(${l}${firstRow}:${l}${lastRow})` };
      }
      tot.getCell(11).value = {
        formula: `IF(I${totRowNum}>0,H${totRowNum}/I${totRowNum},0)`,
        result: summary.totalPeriodTarget > 0 ? summary.netSales / summary.totalPeriodTarget : 0,
      };
      styleTotalRow(
        tot,
        11,
        [4, 5, 6, 7, 8, 9, 10, 11],
        { 4: INT_FMT, 5: INT_FMT, 6: INT_FMT, 7: RUPEE_FMT, 8: RUPEE_FMT, 9: RUPEE_FMT, 10: RUPEE_FMT, 11: PCT_FMT }
      );
    }
  }

  // 6. COLLECTIONS_EXPENSES
  if (sections.includes("COLLECTIONS_EXPENSES")) {
    const ws = setupWorksheetBanner(
      wb,
      "Collections & Claims",
      "Collections Banked & Field Expense Claims Reconciliation",
      subtitle,
      10
    );
    writeTableHeaders(
      ws,
      ["#", "MR Name", "Territories", "Receipts", "Collections (₹)", "Submitted Claims (₹)", "Approved Claims (₹)", "Pending Claims (₹)", "Pending Count", "Rejected Count"],
      [6, 24, 26, 11, 17, 18, 18, 17, 14, 14]
    );
    const firstRow = 5;
    team.forEach((m, idx) => {
      const r = ws.getRow(firstRow + idx);
      r.values = [
        idx + 1,
        m.name,
        m.territory,
        m.collectionsCount,
        m.collectionToday,
        m.expenseClaimed,
        m.expenseApproved,
        m.expensePendingAmount,
        m.expensePendingCount,
        m.expenseRejectedCount,
      ];
      styleDataRow(
        r,
        10,
        [1, 4, 5, 6, 7, 8, 9, 10],
        { 1: INT_FMT, 4: INT_FMT, 5: RUPEE_FMT, 6: RUPEE_FMT, 7: RUPEE_FMT, 8: RUPEE_FMT, 9: INT_FMT, 10: INT_FMT },
        idx % 2 === 1
      );
    });
    if (team.length > 0) {
      const lastRow = firstRow + team.length - 1;
      const tot = ws.getRow(lastRow + 1);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${team.length} MRs)`;
      for (const colIdx of [4, 5, 6, 7, 8, 9, 10]) {
        const l = ws.getColumn(colIdx).letter;
        tot.getCell(colIdx).value = { formula: `SUM(${l}${firstRow}:${l}${lastRow})` };
      }
      styleTotalRow(
        tot,
        10,
        [4, 5, 6, 7, 8, 9, 10],
        { 4: INT_FMT, 5: RUPEE_FMT, 6: RUPEE_FMT, 7: RUPEE_FMT, 8: RUPEE_FMT, 9: INT_FMT, 10: INT_FMT }
      );
    }
  }

  // 7. TOUR_ANOMALIES
  if (sections.includes("TOUR_ANOMALIES")) {
    const ws = setupWorksheetBanner(
      wb,
      "Tour & Anomalies",
      "Tour Plan Compliance & Visit Anomaly Audit",
      subtitle,
      10
    );
    writeTableHeaders(
      ws,
      ["#", "MR Name", "Territories", "Tour Plan Status", "Planned Stops", "Completed Stops", "Compliance %", "Flagged Anomalies", "Unreviewed Anomalies", "Account Lock"],
      [6, 24, 26, 17, 14, 15, 14, 17, 19, 14]
    );
    const firstRow = 5;
    team.forEach((m, idx) => {
      const rowNum = firstRow + idx;
      const r = ws.getRow(rowNum);
      r.values = [
        idx + 1,
        m.name,
        m.territory,
        m.tourPlanStatus ?? "NOT_SUBMITTED",
        m.plannedStops,
        m.completedPlannedStops,
        null,
        m.anomalyCount,
        m.pendingAnomalyReviews,
        m.isLocked ? "LOCKED" : "OK",
      ];
      r.getCell(7).value = {
        formula: `IF(E${rowNum}>0,F${rowNum}/E${rowNum},0)`,
        result: m.plannedStops > 0 ? m.completedPlannedStops / m.plannedStops : 0,
      };
      styleDataRow(
        r,
        10,
        [1, 5, 6, 7, 8, 9],
        { 1: INT_FMT, 5: INT_FMT, 6: INT_FMT, 7: PCT_FMT, 8: INT_FMT, 9: INT_FMT },
        idx % 2 === 1
      );
    });
    if (team.length > 0) {
      const lastRow = firstRow + team.length - 1;
      const totRowNum = lastRow + 1;
      const tot = ws.getRow(totRowNum);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${team.length} MRs)`;
      for (const colIdx of [5, 6, 8, 9]) {
        const l = ws.getColumn(colIdx).letter;
        tot.getCell(colIdx).value = { formula: `SUM(${l}${firstRow}:${l}${lastRow})` };
      }
      tot.getCell(7).value = {
        formula: `IF(E${totRowNum}>0,F${totRowNum}/E${totRowNum},0)`,
        result: summary.plannedStops > 0 ? summary.completedPlannedStops / summary.plannedStops : 0,
      };
      styleTotalRow(tot, 10, [5, 6, 7, 8, 9], { 5: INT_FMT, 6: INT_FMT, 7: PCT_FMT, 8: INT_FMT, 9: INT_FMT });
    }
  }

  // 8. TERRITORY_ROLLUP
  if (sections.includes("TERRITORY_ROLLUP")) {
    const ws = setupWorksheetBanner(
      wb,
      "Territory Rollup",
      "Territory-Level Geo-Attributed Rollup (Zero Double-Counting)",
      subtitle,
      14
    );
    writeTableHeaders(
      ws,
      ["#", "Territory", "Region", "Zone", "Assigned MRs", "Total Calls", "Doctor Calls", "Chemist Calls", "Orders", "Net Sales (₹)", "Free Units", "Collections (₹)", "Period Target (₹)", "Achievement %"],
      [6, 24, 16, 14, 13, 12, 12, 13, 10, 16, 11, 16, 16, 14]
    );
    const firstRow = 5;
    territoryRollup.forEach((t, idx) => {
      const rowNum = firstRow + idx;
      const r = ws.getRow(rowNum);
      r.values = [
        idx + 1,
        t.territoryName,
        t.region,
        t.zone,
        t.assignedRepsCount,
        t.totalCalls,
        t.doctorCalls,
        t.chemistCalls,
        t.ordersCount,
        t.netSales,
        t.freeUnits,
        t.collections,
        t.periodTarget,
        null,
      ];
      r.getCell(14).value = {
        formula: `IF(M${rowNum}>0,J${rowNum}/M${rowNum},0)`,
        result: t.periodTarget > 0 ? t.netSales / t.periodTarget : 0,
      };
      styleDataRow(
        r,
        14,
        [1, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14],
        {
          1: INT_FMT,
          5: INT_FMT,
          6: INT_FMT,
          7: INT_FMT,
          8: INT_FMT,
          9: INT_FMT,
          10: RUPEE_FMT,
          11: INT_FMT,
          12: RUPEE_FMT,
          13: RUPEE_FMT,
          14: PCT_FMT,
        },
        idx % 2 === 1
      );
    });
    if (territoryRollup.length > 0) {
      const lastRow = firstRow + territoryRollup.length - 1;
      const totRowNum = lastRow + 1;
      const tot = ws.getRow(totRowNum);
      tot.getCell(1).value = "Σ";
      tot.getCell(2).value = `TOTAL (${territoryRollup.length} Territories)`;
      for (const colIdx of [6, 7, 8, 9, 10, 11, 12, 13]) {
        const l = ws.getColumn(colIdx).letter;
        tot.getCell(colIdx).value = { formula: `SUM(${l}${firstRow}:${l}${lastRow})` };
      }
      tot.getCell(14).value = {
        formula: `IF(M${totRowNum}>0,J${totRowNum}/M${totRowNum},0)`,
      };
      styleTotalRow(
        tot,
        14,
        [6, 7, 8, 9, 10, 11, 12, 13, 14],
        {
          6: INT_FMT,
          7: INT_FMT,
          8: INT_FMT,
          9: INT_FMT,
          10: RUPEE_FMT,
          11: INT_FMT,
          12: RUPEE_FMT,
          13: RUPEE_FMT,
          14: PCT_FMT,
        }
      );
    }
  }

  // 9. CALL_LOGS
  if (sections.includes("CALL_LOGS")) {
    const logSub = payload.callLogsTruncated
      ? `${subtitle} · NOTE: Showing latest ${callLogs.length} of ${payload.callLogsTotalCount} calls`
      : subtitle;
    const ws = setupWorksheetBanner(
      wb,
      "Call Logs",
      "Granular Field Visit & Detailing Log",
      logSub,
      12
    );
    writeTableHeaders(
      ws,
      ["#", "Date & Time (IST)", "MR Name", "Type", "Doctor / Chemist / Entity", "Territory", "Beat", "Purpose", "Receptiveness", "CQS", "Anomaly", "Feedback"],
      [6, 20, 22, 11, 26, 20, 18, 28, 16, 9, 12, 34]
    );
    callLogs.forEach((c, idx) => {
      const r = ws.getRow(5 + idx);
      r.values = [
        idx + 1,
        fmtDateTime(c.dateTime),
        c.mrName,
        c.entityType,
        c.entityName,
        c.territoryName,
        c.beatName || "—",
        c.purpose,
        c.receptiveness || "—",
        c.cqsScore ?? "—",
        c.anomalyFlag ? "FLAGGED" : "OK",
        c.feedback || "—",
      ];
      styleDataRow(r, 12, [1, 10], { 1: INT_FMT, 10: DEC_FMT }, idx % 2 === 1);
      if (c.anomalyFlag) {
        r.getCell(11).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FEE2E2" } };
        r.getCell(11).font = { name: "Segoe UI", size: 9, bold: true, color: { argb: "B91C1C" } };
      }
    });
  }

  applyWorkbookWatermark(wb, {
    documentTitle: `Team Field Command — ${period.label}`,
    notice: `SELECTIVE REPORT · ${sections.length} SECTIONS`,
  });

  return wb;
}

export async function buildTeamCommandWorkbookBuffer(
  opts: TeamCommandReportOptions
): Promise<Uint8Array> {
  const wb = await buildTeamCommandWorkbook(opts);
  const raw = await wb.xlsx.writeBuffer();
  return new Uint8Array(raw as ArrayBuffer);
}

// ─── HTML / Print-to-PDF Generator (Selective Sections + Watermark Overlay) ──

function gpsBadgeHtml(status: string): string {
  const map: Record<string, string> = {
    ACTIVE: "background:#dcfce7;color:#15803d;",
    STALE: "background:#fef3c7;color:#b45309;",
    MOCKED: "background:#fee2e2;color:#b91c1c;font-weight:700;",
    NO_SIGNAL: "background:#f1f5f9;color:#475569;",
  };
  return `<span style="display:inline-block;padding:2px 7px;border-radius:99px;font-size:9px;font-weight:700;${map[status] || map.NO_SIGNAL}">${escHtml(status)}</span>`;
}

export function buildTeamCommandHtml(opts: TeamCommandReportOptions): string {
  const sections = normalizeSelectedSections(opts.sections);
  const generatedAt = opts.generatedAt ?? new Date();
  const { payload, scopeLabel, generatedBy } = opts;
  const { team, summary, territoryRollup, callLogs, period } = payload;

  const sectionLabels = sections
    .map((id) => TEAM_COMMAND_SECTIONS.find((s) => s.id === id)?.label ?? id)
    .map((label) => `<span class="chip">${escHtml(label)}</span>`)
    .join("");

  const parts: string[] = [];

  if (sections.includes("EXEC_SUMMARY")) {
    parts.push(`<section class="block" data-section="EXEC_SUMMARY">
      <h2>Executive KPI &amp; Benchmarks</h2>
      <div class="kpi-grid">
        <div class="kpi"><div class="k-lbl">Active / Total MRs</div><div class="k-val">${summary.checkedInCount} / ${summary.totalReps}</div><div class="k-sub">${summary.checkedOutCount} out · ${summary.onLeaveCount} leave · ${summary.notInCount} not in</div></div>
        <div class="kpi"><div class="k-lbl">Field Calls (Doc / Chem)</div><div class="k-val">${summary.totalCalls} (${summary.doctorCalls} / ${summary.chemistCalls})</div><div class="k-sub">${summary.totalUniqueDoctors} uniq docs · ${summary.totalUniqueChemists} uniq chems · Avg CQS ${summary.avgCqsScore ?? "—"}</div></div>
        <div class="kpi"><div class="k-lbl">Net Sales (Ex-GST)</div><div class="k-val">${escHtml(fmtInr(summary.netSales))}</div><div class="k-sub">${summary.ordersCount} orders · ${summary.billedUnits}+${summary.freeUnits} free · Target ${summary.teamTargetAchievementPct}%</div></div>
        <div class="kpi"><div class="k-lbl">Collections &amp; GPS</div><div class="k-val">${escHtml(fmtInr(summary.totalCollections))}</div><div class="k-sub">${fmtNum(summary.totalDistanceKm, 1)} km · ${summary.gpsAlertCount} GPS alerts (${summary.mockedGpsCount} mocked)</div></div>
      </div>
    </section>`);
  }

  if (sections.includes("ATTENDANCE")) {
    parts.push(`<section class="block" data-section="ATTENDANCE">
      <h2>Attendance &amp; Shift Discipline</h2>
      <table>
        <thead><tr><th>MR Name</th><th>Territories</th><th>Manager</th><th>Status</th><th>Check-In</th><th>Check-Out</th><th class="r">Present Days</th><th class="r">Leave Days</th><th class="r">Hours</th></tr></thead>
        <tbody>${team
          .map(
            (m) => `<tr>
              <td><strong>${escHtml(m.name)}</strong></td>
              <td>${escHtml(m.territory)}</td>
              <td>${escHtml(m.managerName)}</td>
              <td>${escHtml(m.attendanceStatus)}</td>
              <td>${escHtml(fmtTime(m.checkInTime))}</td>
              <td>${escHtml(fmtTime(m.checkOutTime))}</td>
              <td class="r">${m.presentDays}</td>
              <td class="r">${m.leaveDays}</td>
              <td class="r">${(m.shiftMinutes / 60).toFixed(1)}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("GPS_TELEMETRY")) {
    parts.push(`<section class="block" data-section="GPS_TELEMETRY">
      <h2>GPS Telemetry, Distance &amp; Integrity</h2>
      <table>
        <thead><tr><th>MR Name</th><th>Territories</th><th>GPS Status</th><th>Last Fix</th><th class="r">Age (Min)</th><th class="r">Lat / Lng</th><th class="r">Valid Pings</th><th class="r">Mocked</th><th class="r">Distance (Km)</th></tr></thead>
        <tbody>${team
          .map(
            (m) => `<tr>
              <td><strong>${escHtml(m.name)}</strong></td>
              <td>${escHtml(m.territory)}</td>
              <td>${gpsBadgeHtml(m.gpsStatus)}</td>
              <td>${escHtml(fmtDateTime(m.lastFixAt))}</td>
              <td class="r">${m.minutesSinceLastFix ?? "—"}</td>
              <td class="r">${m.lastLatitude !== null ? `${m.lastLatitude}, ${m.lastLongitude}` : "—"}</td>
              <td class="r">${m.pingCount - m.mockedPingCount}</td>
              <td class="r">${m.mockedPingCount}</td>
              <td class="r">${m.distanceKm.toFixed(2)}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("CALLS_COVERAGE")) {
    parts.push(`<section class="block" data-section="CALLS_COVERAGE">
      <h2>Field Calls &amp; Entity Coverage</h2>
      <table>
        <thead><tr><th>MR Name</th><th>Territories</th><th class="r">Total Calls</th><th class="r">Doctor</th><th class="r">Chemist</th><th class="r">Hospital</th><th class="r">Uniq Docs</th><th class="r">Uniq Chems</th><th class="r">Boxes</th><th class="r">Avg CQS</th></tr></thead>
        <tbody>${team
          .map(
            (m) => `<tr>
              <td><strong>${escHtml(m.name)}</strong></td>
              <td>${escHtml(m.territory)}</td>
              <td class="r">${m.callsToday}</td>
              <td class="r">${m.doctorCalls}</td>
              <td class="r">${m.chemistCalls}</td>
              <td class="r">${m.hospitalCalls}</td>
              <td class="r">${m.uniqueDoctors}</td>
              <td class="r">${m.uniqueChemists}</td>
              <td class="r">${m.totalBoxesPlaced}</td>
              <td class="r">${m.avgCqsScore ?? "—"}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("SALES_TARGETS")) {
    parts.push(`<section class="block" data-section="SALES_TARGETS">
      <h2>Orders, Net Sales (PTR) &amp; Target Achievement</h2>
      <table>
        <thead><tr><th>MR Name</th><th>Territories</th><th class="r">Orders</th><th class="r">Billed + Free</th><th class="r">Gross Sales</th><th class="r">Net Sales</th><th class="r">Period Target</th><th class="r">Full Target</th><th class="r">Ach %</th></tr></thead>
        <tbody>${team
          .map(
            (m) => `<tr>
              <td><strong>${escHtml(m.name)}</strong></td>
              <td>${escHtml(m.territory)}</td>
              <td class="r">${m.ordersCount}</td>
              <td class="r">${m.billedUnits} + ${m.freeUnits}</td>
              <td class="r">${escHtml(fmtInr(m.grossSales))}</td>
              <td class="r"><strong>${escHtml(fmtInr(m.netSales))}</strong></td>
              <td class="r">${escHtml(fmtInr(m.periodTarget))}</td>
              <td class="r">${escHtml(fmtInr(m.fullTarget))}</td>
              <td class="r"><strong>${m.targetAchievementPct.toFixed(1)}%</strong></td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("COLLECTIONS_EXPENSES")) {
    parts.push(`<section class="block" data-section="COLLECTIONS_EXPENSES">
      <h2>Collections &amp; Field Expense Claims</h2>
      <table>
        <thead><tr><th>MR Name</th><th>Territories</th><th class="r">Receipts</th><th class="r">Collections</th><th class="r">Claimed</th><th class="r">Approved</th><th class="r">Pending</th><th class="r">Pending #</th><th class="r">Rejected #</th></tr></thead>
        <tbody>${team
          .map(
            (m) => `<tr>
              <td><strong>${escHtml(m.name)}</strong></td>
              <td>${escHtml(m.territory)}</td>
              <td class="r">${m.collectionsCount}</td>
              <td class="r"><strong>${escHtml(fmtInr(m.collectionToday))}</strong></td>
              <td class="r">${escHtml(fmtInr(m.expenseClaimed))}</td>
              <td class="r">${escHtml(fmtInr(m.expenseApproved))}</td>
              <td class="r">${escHtml(fmtInr(m.expensePendingAmount))}</td>
              <td class="r">${m.expensePendingCount}</td>
              <td class="r">${m.expenseRejectedCount}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("TOUR_ANOMALIES")) {
    parts.push(`<section class="block" data-section="TOUR_ANOMALIES">
      <h2>Tour Plan Compliance &amp; Anomaly Audit</h2>
      <table>
        <thead><tr><th>MR Name</th><th>Territories</th><th>Tour Plan</th><th class="r">Planned Stops</th><th class="r">Completed</th><th class="r">Compliance</th><th class="r">Anomalies</th><th class="r">Unreviewed</th><th>Account</th></tr></thead>
        <tbody>${team
          .map(
            (m) => `<tr>
              <td><strong>${escHtml(m.name)}</strong></td>
              <td>${escHtml(m.territory)}</td>
              <td>${escHtml(m.tourPlanStatus ?? "NOT_SUBMITTED")}</td>
              <td class="r">${m.plannedStops}</td>
              <td class="r">${m.completedPlannedStops}</td>
              <td class="r">${m.tourCompliancePct !== null ? `${m.tourCompliancePct}%` : "—"}</td>
              <td class="r">${m.anomalyCount}</td>
              <td class="r">${m.pendingAnomalyReviews}</td>
              <td>${m.isLocked ? "LOCKED" : "OK"}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("TERRITORY_ROLLUP")) {
    parts.push(`<section class="block" data-section="TERRITORY_ROLLUP">
      <h2>Territory Rollup Matrix (Geo-Attributed)</h2>
      <table>
        <thead><tr><th>Territory</th><th>Region / Zone</th><th class="r">MRs</th><th class="r">Calls (Doc/Chem)</th><th class="r">Orders</th><th class="r">Net Sales</th><th class="r">Free Qty</th><th class="r">Collections</th><th class="r">Target</th><th class="r">Ach %</th></tr></thead>
        <tbody>${territoryRollup
          .map(
            (t) => `<tr>
              <td><strong>${escHtml(t.territoryName)}</strong></td>
              <td>${escHtml(t.region)} · ${escHtml(t.zone)}</td>
              <td class="r">${t.assignedRepsCount}</td>
              <td class="r">${t.totalCalls} (${t.doctorCalls}/${t.chemistCalls})</td>
              <td class="r">${t.ordersCount}</td>
              <td class="r"><strong>${escHtml(fmtInr(t.netSales))}</strong></td>
              <td class="r">${t.freeUnits}</td>
              <td class="r">${escHtml(fmtInr(t.collections))}</td>
              <td class="r">${escHtml(fmtInr(t.periodTarget))}</td>
              <td class="r">${t.targetAchievementPct.toFixed(1)}%</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  if (sections.includes("CALL_LOGS")) {
    const note = payload.callLogsTruncated
      ? `<p class="warn">Showing latest ${callLogs.length} of ${payload.callLogsTotalCount} calls inside the selected range.</p>`
      : "";
    parts.push(`<section class="block" data-section="CALL_LOGS">
      <h2>Granular Field Call Log</h2>${note}
      <table>
        <thead><tr><th>Date/Time</th><th>MR Name</th><th>Entity</th><th>Territory / Beat</th><th>Purpose</th><th>Receptiveness</th><th class="r">CQS</th><th>Flag</th></tr></thead>
        <tbody>${callLogs
          .map(
            (c) => `<tr>
              <td>${escHtml(fmtDateTime(c.dateTime))}</td>
              <td>${escHtml(c.mrName)}</td>
              <td><strong>${escHtml(c.entityName)}</strong> <span class="sub">(${escHtml(c.entityType)})</span></td>
              <td>${escHtml(c.territoryName)}${c.beatName ? ` · ${escHtml(c.beatName)}` : ""}</td>
              <td>${escHtml(c.purpose)}</td>
              <td>${escHtml(c.receptiveness ?? "—")}</td>
              <td class="r">${c.cqsScore ?? "—"}</td>
              <td>${c.anomalyFlag ? `<span style="color:#b91c1c;font-weight:700">FLAGGED</span>` : "OK"}</td>
            </tr>`
          )
          .join("")}</tbody>
      </table>
    </section>`);
  }

  const rawHtml = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<title>Team Field Command — Selective Report (${escHtml(period.label)})</title>
<style>
  @page { size: landscape; margin: 10mm; }
  body { font-family: "Segoe UI", system-ui, sans-serif; color: #0f172a; background: #fff; margin: 16px; font-size: 11px; }
  .banner { background: linear-gradient(135deg, #0f172a 0%, #1e293b 100%); color: #fff; padding: 14px 18px; border-radius: 10px; margin-bottom: 14px; }
  .banner h1 { margin: 0; font-size: 17px; letter-spacing: -0.01em; }
  .banner p { margin: 4px 0 8px; color: #cbd5e1; font-size: 11px; }
  .chips { display: flex; flex-wrap: wrap; gap: 5px; }
  .chip { background: rgba(255,255,255,0.12); color: #e2e8f0; border: 1px solid rgba(255,255,255,0.18); border-radius: 99px; padding: 2px 9px; font-size: 9.5px; font-weight: 600; }
  .block { margin-bottom: 16px; page-break-inside: avoid; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.05em; color: #1e293b; border-bottom: 2px solid #cbd5e1; padding-bottom: 4px; margin: 0 0 8px; }
  .kpi-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
  .kpi { border: 1px solid #cbd5e1; border-radius: 8px; padding: 9px 11px; background: #f8fafc; }
  .k-lbl { font-size: 9.5px; text-transform: uppercase; color: #64748b; font-weight: 700; }
  .k-val { font-size: 16px; font-weight: 800; color: #0f172a; margin: 3px 0; font-variant-numeric: tabular-nums; }
  .k-sub { font-size: 9.5px; color: #475569; }
  table { width: 100%; border-collapse: collapse; margin-top: 4px; }
  th, td { border: 1px solid #cbd5e1; padding: 5px 7px; text-align: left; }
  th { background: #1e293b; color: #fff; font-size: 9.5px; text-transform: uppercase; letter-spacing: 0.03em; }
  tr:nth-child(even) td { background: #f8fafc; }
  .r { text-align: right; font-variant-numeric: tabular-nums; }
  .sub { font-size: 9px; color: #64748b; }
  .warn { background: #fef3c7; border: 1px solid #f59e0b; color: #92400e; padding: 6px 10px; border-radius: 6px; font-size: 10px; margin-bottom: 6px; }
  .footer { margin-top: 14px; font-size: 9.5px; color: #64748b; border-top: 1px solid #e2e8f0; padding-top: 6px; display: flex; justify-content: space-between; }
</style>
</head>
<body>
  <div class="banner">
    <h1>Team Field Command — Selective Operations Report</h1>
    <p>Period: ${escHtml(period.label)} (${escHtml(period.startYmd)} to ${escHtml(period.endYmd)}) · Scope: ${escHtml(scopeLabel)} · Generated by ${escHtml(generatedBy)} on ${escHtml(generatedAt.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" }))} IST</p>
    <div class="chips">${sectionLabels}</div>
  </div>
  ${parts.join("\n")}
  <div class="footer">
    <span>Trend MR Pharma OS · Read-Only Audited Snapshot</span>
    <span>Total Reps: ${team.length} · Sections Included: ${sections.length}</span>
  </div>
</body>
</html>`;

  return injectHtmlWatermark(rawHtml, {
    documentTitle: `Team Field Command — ${period.label}`,
    notice: `SELECTIVE REPORT · ${sections.length} SECTIONS`,
  });
}

// ─── CSV Generator (Stacked Selected Sections + BOM + Watermark) ─────────────

export function buildTeamCommandCsv(opts: TeamCommandReportOptions): string {
  const sections = normalizeSelectedSections(opts.sections);
  const generatedAt = opts.generatedAt ?? new Date();
  const { payload, scopeLabel, generatedBy } = opts;
  const { team, summary, territoryRollup, callLogs, period } = payload;

  const lines: string[] = [
    ["Report", "Team Field Command Selective Report"].map(csvCell).join(","),
    ["Period", `${period.label} (${period.startYmd} to ${period.endYmd})`].map(csvCell).join(","),
    ["Scope", scopeLabel].map(csvCell).join(","),
    ["Generated By", `${generatedBy} @ ${generatedAt.toISOString()}`].map(csvCell).join(","),
    ["Selected Sections", sections.join(" | ")].map(csvCell).join(","),
  ];

  const pushBlock = (heading: string, headers: string[], rows: Array<Array<string | number>>) => {
    lines.push("");
    lines.push([`[SECTION: ${heading}]`].map(csvCell).join(","));
    lines.push(headers.map(csvCell).join(","));
    for (const r of rows) {
      lines.push(r.map(csvCell).join(","));
    }
  };

  if (sections.includes("EXEC_SUMMARY")) {
    pushBlock("Executive KPI Summary", ["Metric", "Value"], [
      ["Total MRs", summary.totalReps],
      ["Checked In", summary.checkedInCount],
      ["Total Field Calls", summary.totalCalls],
      ["Doctor Calls", summary.doctorCalls],
      ["Chemist Calls", summary.chemistCalls],
      ["Orders Count", summary.ordersCount],
      ["Net Sales (Ex-GST INR)", summary.netSales],
      ["Period Target (INR)", summary.totalPeriodTarget],
      ["Target Achievement (%)", summary.teamTargetAchievementPct],
      ["Collections Banked (INR)", summary.totalCollections],
      ["Total Distance (Km)", summary.totalDistanceKm],
      ["GPS Alerts", summary.gpsAlertCount],
      ["Tour Plan Compliance (%)", summary.tourCompliancePct ?? "N/A"],
    ]);
  }

  if (sections.includes("ATTENDANCE")) {
    pushBlock(
      "Attendance & Shift Discipline",
      ["MR Name", "Territories", "Manager", "Status", "Check-In IST", "Check-Out IST", "Present Days", "Leave Days", "Shift Hours"],
      team.map((m) => [
        m.name,
        m.territory,
        m.managerName,
        m.attendanceStatus,
        fmtTime(m.checkInTime),
        fmtTime(m.checkOutTime),
        m.presentDays,
        m.leaveDays,
        (m.shiftMinutes / 60).toFixed(2),
      ])
    );
  }

  if (sections.includes("GPS_TELEMETRY")) {
    pushBlock(
      "GPS Telemetry & Route Integrity",
      ["MR Name", "Territories", "GPS Status", "Last Fix IST", "Age (Min)", "Last Lat", "Last Lng", "Valid Pings", "Mocked Pings", "Distance (Km)"],
      team.map((m) => [
        m.name,
        m.territory,
        m.gpsStatus,
        fmtDateTime(m.lastFixAt),
        m.minutesSinceLastFix ?? "",
        m.lastLatitude ?? "",
        m.lastLongitude ?? "",
        m.pingCount - m.mockedPingCount,
        m.mockedPingCount,
        m.distanceKm,
      ])
    );
  }

  if (sections.includes("CALLS_COVERAGE")) {
    pushBlock(
      "Field Calls & Entity Coverage",
      ["MR Name", "Territories", "Total Calls", "Doctor Calls", "Chemist Calls", "Hospital Calls", "Unique Doctors", "Unique Chemists", "Boxes Placed", "Avg CQS"],
      team.map((m) => [
        m.name,
        m.territory,
        m.callsToday,
        m.doctorCalls,
        m.chemistCalls,
        m.hospitalCalls,
        m.uniqueDoctors,
        m.uniqueChemists,
        m.totalBoxesPlaced,
        m.avgCqsScore ?? "",
      ])
    );
  }

  if (sections.includes("SALES_TARGETS")) {
    pushBlock(
      "Orders, Net Sales & Target Achievement",
      ["MR Name", "Territories", "Orders", "Billed Qty", "Free Qty", "Gross Sales", "Net Sales Ex-GST", "Invoiced Sales", "Period Target", "Full Target", "Achievement %"],
      team.map((m) => [
        m.name,
        m.territory,
        m.ordersCount,
        m.billedUnits,
        m.freeUnits,
        m.grossSales,
        m.netSales,
        m.invoicedSales,
        m.periodTarget,
        m.fullTarget,
        m.targetAchievementPct,
      ])
    );
  }

  if (sections.includes("COLLECTIONS_EXPENSES")) {
    pushBlock(
      "Collections & Field Expense Claims",
      ["MR Name", "Territories", "Receipts Count", "Collections Banked", "Submitted Claims", "Approved Claims", "Pending Claims", "Pending Count", "Rejected Count"],
      team.map((m) => [
        m.name,
        m.territory,
        m.collectionsCount,
        m.collectionToday,
        m.expenseClaimed,
        m.expenseApproved,
        m.expensePendingAmount,
        m.expensePendingCount,
        m.expenseRejectedCount,
      ])
    );
  }

  if (sections.includes("TOUR_ANOMALIES")) {
    pushBlock(
      "Tour Plan Compliance & Anomaly Audit",
      ["MR Name", "Territories", "Tour Plan Status", "Planned Stops", "Completed Stops", "Compliance %", "Flagged Anomalies", "Unreviewed Anomalies", "Account Locked"],
      team.map((m) => [
        m.name,
        m.territory,
        m.tourPlanStatus ?? "NOT_SUBMITTED",
        m.plannedStops,
        m.completedPlannedStops,
        m.tourCompliancePct ?? "",
        m.anomalyCount,
        m.pendingAnomalyReviews,
        m.isLocked ? "LOCKED" : "OK",
      ])
    );
  }

  if (sections.includes("TERRITORY_ROLLUP")) {
    pushBlock(
      "Territory Rollup Matrix",
      ["Territory", "Region", "Zone", "Assigned MRs", "Total Calls", "Doctor Calls", "Chemist Calls", "Orders", "Net Sales", "Free Units", "Collections", "Period Target", "Achievement %"],
      territoryRollup.map((t) => [
        t.territoryName,
        t.region,
        t.zone,
        t.assignedRepsCount,
        t.totalCalls,
        t.doctorCalls,
        t.chemistCalls,
        t.ordersCount,
        t.netSales,
        t.freeUnits,
        t.collections,
        t.periodTarget,
        t.targetAchievementPct,
      ])
    );
  }

  if (sections.includes("CALL_LOGS")) {
    pushBlock(
      "Granular Field Visit Logs",
      ["Date/Time", "MR Name", "Entity Type", "Entity Name", "Territory", "Beat", "Purpose", "Receptiveness", "CQS", "Anomaly Flag", "Feedback"],
      callLogs.map((c) => [
        fmtDateTime(c.dateTime),
        c.mrName,
        c.entityType,
        c.entityName,
        c.territoryName,
        c.beatName,
        c.purpose,
        c.receptiveness ?? "",
        c.cqsScore ?? "",
        c.anomalyFlag ? "FLAGGED" : "OK",
        c.feedback ?? "",
      ])
    );
  }

  const BOM = "\uFEFF";
  return appendCsvWatermark(BOM + lines.join("\r\n"), {
    documentTitle: `Team Field Command — ${period.label}`,
    notice: `SELECTIVE REPORT · ${sections.length} SECTIONS`,
  });
}

// ─── JSON Audit Snapshot (Strictly Selected Parts Only + _watermark) ──────────

export function buildTeamCommandJson(opts: TeamCommandReportOptions): Record<string, unknown> {
  const sections = normalizeSelectedSections(opts.sections);
  const generatedAt = opts.generatedAt ?? new Date();
  const { payload, scopeLabel, generatedBy } = opts;
  const { team, summary, territoryRollup, callLogs, period } = payload;

  const doc: Record<string, unknown> = {
    report: "Team Field Command Selective Report",
    period: {
      preset: period.preset,
      label: period.label,
      startDate: period.startYmd,
      endDate: period.endYmd,
      daysCount: period.daysCount,
    },
    scopeLabel,
    generatedBy,
    generatedAt: generatedAt.toISOString(),
    selectedSections: sections,
    _watermark: buildWatermarkMetadata({
      documentTitle: `Team Field Command — ${period.label}`,
      notice: `SELECTIVE REPORT · ${sections.length} SECTIONS`,
    }),
  };

  if (sections.includes("EXEC_SUMMARY")) {
    doc.executiveSummary = summary;
  }
  if (sections.includes("ATTENDANCE")) {
    doc.attendance = team.map((m) => ({
      employeeId: m.employeeId,
      name: m.name,
      territory: m.territory,
      managerName: m.managerName,
      attendanceStatus: m.attendanceStatus,
      checkInTime: m.checkInTime,
      checkOutTime: m.checkOutTime,
      presentDays: m.presentDays,
      leaveDays: m.leaveDays,
      attendanceRatePct: m.attendanceRatePct,
      shiftMinutes: m.shiftMinutes,
    }));
  }
  if (sections.includes("GPS_TELEMETRY")) {
    doc.gpsTelemetry = team.map((m) => ({
      employeeId: m.employeeId,
      name: m.name,
      territory: m.territory,
      gpsStatus: m.gpsStatus,
      lastFixAt: m.lastFixAt,
      minutesSinceLastFix: m.minutesSinceLastFix,
      lastLatitude: m.lastLatitude,
      lastLongitude: m.lastLongitude,
      pingCount: m.pingCount,
      mockedPingCount: m.mockedPingCount,
      distanceKm: m.distanceKm,
    }));
  }
  if (sections.includes("CALLS_COVERAGE")) {
    doc.callsCoverage = team.map((m) => ({
      employeeId: m.employeeId,
      name: m.name,
      territory: m.territory,
      totalCalls: m.callsToday,
      doctorCalls: m.doctorCalls,
      chemistCalls: m.chemistCalls,
      hospitalCalls: m.hospitalCalls,
      uniqueDoctors: m.uniqueDoctors,
      uniqueChemists: m.uniqueChemists,
      totalBoxesPlaced: m.totalBoxesPlaced,
      avgCqsScore: m.avgCqsScore,
    }));
  }
  if (sections.includes("SALES_TARGETS")) {
    doc.salesTargets = team.map((m) => ({
      employeeId: m.employeeId,
      name: m.name,
      territory: m.territory,
      ordersCount: m.ordersCount,
      billedUnits: m.billedUnits,
      freeUnits: m.freeUnits,
      grossSales: m.grossSales,
      netSales: m.netSales,
      invoicedSales: m.invoicedSales,
      periodTarget: m.periodTarget,
      fullTarget: m.fullTarget,
      targetAchievementPct: m.targetAchievementPct,
    }));
  }
  if (sections.includes("COLLECTIONS_EXPENSES")) {
    doc.collectionsExpenses = team.map((m) => ({
      employeeId: m.employeeId,
      name: m.name,
      territory: m.territory,
      collectionsCount: m.collectionsCount,
      collectionAmount: m.collectionToday,
      expenseClaimed: m.expenseClaimed,
      expenseApproved: m.expenseApproved,
      expensePendingAmount: m.expensePendingAmount,
      expensePendingCount: m.expensePendingCount,
      expenseRejectedCount: m.expenseRejectedCount,
    }));
  }
  if (sections.includes("TOUR_ANOMALIES")) {
    doc.tourAnomalies = team.map((m) => ({
      employeeId: m.employeeId,
      name: m.name,
      territory: m.territory,
      tourPlanStatus: m.tourPlanStatus,
      plannedStops: m.plannedStops,
      completedPlannedStops: m.completedPlannedStops,
      tourCompliancePct: m.tourCompliancePct,
      anomalyCount: m.anomalyCount,
      pendingAnomalyReviews: m.pendingAnomalyReviews,
      isLocked: m.isLocked,
    }));
  }
  if (sections.includes("TERRITORY_ROLLUP")) {
    doc.territoryRollup = territoryRollup;
  }
  if (sections.includes("CALL_LOGS")) {
    doc.callLogs = {
      totalCount: payload.callLogsTotalCount,
      truncated: payload.callLogsTruncated,
      rows: callLogs,
    };
  }

  return doc;
}
