import { startOfUtcDay, startOfUtcMonth, addUtcDays } from "@/lib/date";
import { computeLineTotals } from "@/lib/gst";
import { evaluateGpsStatus, travelDistanceKm, type GpsStatus, type TrackPoint } from "@/lib/field-tracking";
import { achievementPercent } from "@/lib/hierarchy";

export type TeamCommandPreset = "TODAY" | "YESTERDAY" | "7D" | "MTD" | "CUSTOM";

export type TeamCommandSectionId =
  | "EXEC_SUMMARY"
  | "ATTENDANCE"
  | "GPS_TELEMETRY"
  | "CALLS_COVERAGE"
  | "SALES_TARGETS"
  | "COLLECTIONS_EXPENSES"
  | "TOUR_ANOMALIES"
  | "TERRITORY_ROLLUP"
  | "CALL_LOGS";

export interface TeamCommandSectionMeta {
  id: TeamCommandSectionId;
  label: string;
  description: string;
  sheetName: string;
}

export const TEAM_COMMAND_SECTIONS: readonly TeamCommandSectionMeta[] = [
  {
    id: "EXEC_SUMMARY",
    label: "Executive KPI & Benchmarks",
    description: "Team totals, attendance rate, call averages, target attainment & GPS alerts",
    sheetName: "Executive Summary",
  },
  {
    id: "ATTENDANCE",
    label: "Attendance & Shift Discipline",
    description: "Present days, check-in/out timestamps, shift hours & approved leaves",
    sheetName: "Attendance & Shift",
  },
  {
    id: "GPS_TELEMETRY",
    label: "GPS Telemetry, Distance & Spoof Alerts",
    description: "Live signal state, last coordinates/fix age, per-day route km & mock alerts",
    sheetName: "GPS & Telemetry",
  },
  {
    id: "CALLS_COVERAGE",
    label: "Field Calls & Entity Coverage",
    description: "Doctor/Chemist/Hospital split, unique covered entities, CQS & boxes placed",
    sheetName: "Calls & Coverage",
  },
  {
    id: "SALES_TARGETS",
    label: "Orders, Net Sales & Target Achievement",
    description: "Non-cancelled orders, net PTR value, free units, prorated period target & %",
    sheetName: "Sales & Targets",
  },
  {
    id: "COLLECTIONS_EXPENSES",
    label: "Collections & Expense Claims",
    description: "Collections banked, receipt counts, submitted/approved/pending claims",
    sheetName: "Collections & Claims",
  },
  {
    id: "TOUR_ANOMALIES",
    label: "Tour Plan & Anomaly Audit",
    description: "Planned vs completed tour days, compliance %, flagged & unreviewed anomalies",
    sheetName: "Tour & Anomalies",
  },
  {
    id: "TERRITORY_ROLLUP",
    label: "Territory Rollup Matrix",
    description: "Deduplicated territory-level aggregation (chemist/entity geo-attributed)",
    sheetName: "Territory Rollup",
  },
  {
    id: "CALL_LOGS",
    label: "Granular Visit / Call Log",
    description: "Chronological field visit records with purpose, feedback, CQS & flags",
    sheetName: "Call Logs",
  },
] as const;

export const TEAM_COMMAND_PRESETS: Record<
  "EXEC_BRIEF" | "SALES_COLLECTION" | "GPS_DISCIPLINE" | "FULL_PACK",
  { label: string; sections: TeamCommandSectionId[] }
> = {
  EXEC_BRIEF: {
    label: "Executive Brief",
    sections: ["EXEC_SUMMARY", "CALLS_COVERAGE", "SALES_TARGETS"],
  },
  SALES_COLLECTION: {
    label: "Sales & Collections Audit",
    sections: ["EXEC_SUMMARY", "SALES_TARGETS", "COLLECTIONS_EXPENSES", "TERRITORY_ROLLUP"],
  },
  GPS_DISCIPLINE: {
    label: "GPS & Field Discipline",
    sections: ["EXEC_SUMMARY", "ATTENDANCE", "GPS_TELEMETRY", "TOUR_ANOMALIES"],
  },
  FULL_PACK: {
    label: "Full Command Pack",
    sections: [
      "EXEC_SUMMARY",
      "ATTENDANCE",
      "GPS_TELEMETRY",
      "CALLS_COVERAGE",
      "SALES_TARGETS",
      "COLLECTIONS_EXPENSES",
      "TOUR_ANOMALIES",
      "TERRITORY_ROLLUP",
      "CALL_LOGS",
    ],
  },
};

export interface PeriodBounds {
  preset: TeamCommandPreset;
  startYmd: string;
  endYmd: string;
  startUtc: Date;
  endExclusiveUtc: Date;
  daysCount: number;
  isSingleDay: boolean;
  includesToday: boolean;
  monthStartUtc: Date;
  label: string;
}

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatUtcYmd(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatReadableDate(d: Date): string {
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

function parseStrictUtcYmd(ymd: string): Date {
  if (!YMD_RE.test(ymd)) {
    throw new Error(`Invalid date format "${ymd}". Expected YYYY-MM-DD.`);
  }
  const [y, m, d] = ymd.split("-").map(Number);
  const parsed = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.getUTCFullYear() !== y ||
    parsed.getUTCMonth() !== m - 1 ||
    parsed.getUTCDate() !== d
  ) {
    throw new Error(`Invalid calendar date "${ymd}".`);
  }
  return parsed;
}

/**
 * Resolves a command period window using the exact UTC-day conventions shared
 * with Attendance.date (@db.Date), TourPlanDay.date, and Visit/Order timestamps.
 */
export function resolveTeamCommandPeriod(params: {
  preset?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  now?: Date;
}): PeriodBounds {
  const now = params.now ?? new Date();
  const todayUtc = startOfUtcDay(now);
  const rawPreset = (params.preset ?? "TODAY").toUpperCase();

  let preset: TeamCommandPreset = "TODAY";
  if (
    rawPreset === "TODAY" ||
    rawPreset === "YESTERDAY" ||
    rawPreset === "7D" ||
    rawPreset === "MTD" ||
    rawPreset === "CUSTOM"
  ) {
    preset = rawPreset;
  } else if (params.startDate || params.endDate) {
    preset = "CUSTOM";
  }

  let startUtc: Date;
  let endInclusiveUtc: Date;
  let label: string;

  if (preset === "CUSTOM" || (params.startDate && params.endDate && rawPreset === "CUSTOM")) {
    const startStr = params.startDate?.trim() || formatUtcYmd(todayUtc);
    const endStr = params.endDate?.trim() || startStr;
    startUtc = parseStrictUtcYmd(startStr);
    endInclusiveUtc = parseStrictUtcYmd(endStr);
    if (startUtc.getTime() > endInclusiveUtc.getTime()) {
      throw new Error("startDate cannot be after endDate.");
    }
    const maxSpanDays = 366;
    const spanDays = Math.round((endInclusiveUtc.getTime() - startUtc.getTime()) / 86400000) + 1;
    if (spanDays > maxSpanDays) {
      throw new Error(`Date range cannot exceed ${maxSpanDays} days.`);
    }
    label =
      startStr === endStr
        ? formatReadableDate(startUtc)
        : `${formatReadableDate(startUtc)} – ${formatReadableDate(endInclusiveUtc)}`;
  } else if (preset === "YESTERDAY") {
    startUtc = addUtcDays(todayUtc, -1);
    endInclusiveUtc = startUtc;
    label = `Yesterday (${formatReadableDate(startUtc)})`;
  } else if (preset === "7D") {
    startUtc = addUtcDays(todayUtc, -6);
    endInclusiveUtc = todayUtc;
    label = `Last 7 Days (${formatReadableDate(startUtc)} – ${formatReadableDate(endInclusiveUtc)})`;
  } else if (preset === "MTD") {
    startUtc = startOfUtcMonth(now);
    endInclusiveUtc = todayUtc;
    label = `Month to Date (${formatReadableDate(startUtc)} – ${formatReadableDate(endInclusiveUtc)})`;
  } else {
    startUtc = todayUtc;
    endInclusiveUtc = todayUtc;
    label = `Today (${formatReadableDate(todayUtc)})`;
  }

  const endExclusiveUtc = addUtcDays(endInclusiveUtc, 1);
  const daysCount = Math.max(1, Math.round((endExclusiveUtc.getTime() - startUtc.getTime()) / 86400000));
  const includesToday =
    todayUtc.getTime() >= startUtc.getTime() && todayUtc.getTime() < endExclusiveUtc.getTime();

  return {
    preset,
    startYmd: formatUtcYmd(startUtc),
    endYmd: formatUtcYmd(endInclusiveUtc),
    startUtc,
    endExclusiveUtc,
    daysCount,
    isSingleDay: daysCount === 1,
    includesToday,
    monthStartUtc: startOfUtcMonth(startUtc),
    label,
  };
}

/**
 * Computes the prorated portion of a Target overlapping [periodStart, periodEndExclusive).
 * Targets are date-inclusive [targetStart, targetEnd] in standard pharma monthly quotas.
 */
export function prorateTargetForPeriod(params: {
  targetValue: number;
  targetStart: Date;
  targetEnd: Date;
  periodStart: Date;
  periodEndExclusive: Date;
}): number {
  const val = Number(params.targetValue) || 0;
  if (val <= 0) return 0;

  const targetStartDay = startOfUtcDay(params.targetStart).getTime();
  const targetEndExcl = addUtcDays(startOfUtcDay(params.targetEnd), 1).getTime();
  const totalSpanDays = Math.max(1, Math.round((targetEndExcl - targetStartDay) / 86400000));

  const overlapStart = Math.max(targetStartDay, params.periodStart.getTime());
  const overlapEnd = Math.min(targetEndExcl, params.periodEndExclusive.getTime());
  if (overlapEnd <= overlapStart) return 0;

  const overlapDays = Math.round((overlapEnd - overlapStart) / 86400000);
  if (overlapDays <= 0) return 0;
  if (overlapDays >= totalSpanDays) return round2(val);

  return round2((val * overlapDays) / totalSpanDays);
}

/**
 * Groups location logs by UTC calendar day before summing consecutive legs
 * via travelDistanceKm so multi-day reports never count overnight straight-line jumps.
 */
export function computeMultiDayTravelDistanceKm(points: TrackPoint[]): number {
  if (points.length < 2) return 0;
  const byDay = new Map<string, TrackPoint[]>();
  for (const pt of points) {
    const key = pt.recordedAt.toISOString().slice(0, 10);
    if (!byDay.has(key)) byDay.set(key, []);
    byDay.get(key)!.push(pt);
  }
  let total = 0;
  for (const dayPoints of byDay.values()) {
    total += travelDistanceKm(dayPoints);
  }
  return round2(total);
}

export function parsePlannedChemistMeta(notes?: string | null): { id: string; name: string } | null {
  if (!notes) return null;
  const m = notes.match(/<!--PLANNED_CHEMIST:(.*?)-->/);
  if (!m) return null;
  try {
    const parsed = JSON.parse(m[1]);
    return parsed?.id ? { id: String(parsed.id), name: String(parsed.name || "Retail Chemist") } : null;
  } catch {
    return null;
  }
}

export function isPlannedStopCompleted(
  day: {
    date: Date;
    plannedDoctorId: string | null;
    completionNotes: string | null;
    isCompleted: boolean;
    visitStatus: string;
  },
  visitedDoctorKeysByDay: Set<string>,
  visitedChemistKeysByDay: Set<string>
): { isStop: boolean; completed: boolean } {
  const dayKey = day.date.toISOString().slice(0, 10);
  if (day.plannedDoctorId) {
    const done =
      day.isCompleted ||
      day.visitStatus === "DONE" ||
      visitedDoctorKeysByDay.has(`${dayKey}::${day.plannedDoctorId}`);
    return { isStop: true, completed: done };
  }
  const chem = parsePlannedChemistMeta(day.completionNotes);
  if (chem) {
    const done =
      day.isCompleted ||
      day.visitStatus === "DONE" ||
      visitedChemistKeysByDay.has(`${dayKey}::${chem.id}`);
    return { isStop: true, completed: done };
  }
  return { isStop: false, completed: false };
}

export interface RawEmployeeRecord {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  managerId: string | null;
  managerName: string | null;
  isActive: boolean;
  lockedAt: Date | null;
  lockedReason: string | null;
  territories: Array<{ id: string; name: string; region: string; zone: string }>;
}

export interface RawAttendanceRecord {
  employeeId: string;
  date: Date;
  status: string;
  checkIn: Date;
  checkOut: Date | null;
}

export interface RawLeaveRecord {
  employeeId: string;
  startDate: Date;
  endDate: Date;
  status: string;
}

export interface RawLocationRecord extends TrackPoint {
  employeeId: string;
}

export interface RawVisitRecord {
  id: string;
  employeeId: string;
  doctorId: string | null;
  doctorName: string | null;
  doctorTerritoryId: string | null;
  doctorTerritoryName: string | null;
  doctorBeatName: string | null;
  chemistId: string | null;
  chemistName: string | null;
  chemistTerritoryId: string | null;
  chemistTerritoryName: string | null;
  chemistBeatName: string | null;
  hospitalId: string | null;
  hospitalName: string | null;
  hospitalTerritoryId: string | null;
  hospitalTerritoryName: string | null;
  purpose: string;
  feedback: string | null;
  receptiveness: string | null;
  durationMinutes: number | null;
  cqsScore: number | null;
  boxesPlaced: number | null;
  anomalyFlag: boolean;
  anomalyDetails: string | null;
  hasReviewedAnomaly: boolean;
  createdAt: Date;
}

export interface RawOrderItemRecord {
  orderId: string;
  employeeId: string | null;
  price: number;
  quantity: number;
  freeQty: number;
  discountPct: number;
  gstPct: number;
  chemistTerritoryId: string | null;
  doctorTerritoryId: string | null;
}

export interface RawCollectionRecord {
  employeeId: string;
  amount: number;
  chemistTerritoryId: string | null;
}

export interface RawTargetRecord {
  employeeId: string;
  territoryId: string;
  value: number;
  startDate: Date;
  endDate: Date;
}

export interface RawTourPlanDayRecord {
  employeeId: string;
  date: Date;
  territoryId: string;
  plannedDoctorId: string | null;
  completionNotes: string | null;
  isCompleted: boolean;
  visitStatus: string;
}

export interface RawTourPlanStatusRecord {
  employeeId: string;
  status: string;
}

export interface RawExpenseRecord {
  employeeId: string;
  amount: number;
  status: string;
}

export interface RawTerritoryRecord {
  id: string;
  name: string;
  region: string;
  zone: string;
  employeeId: string | null;
}

export interface TeamCommandRow {
  // Backward-compatible core fields used by existing UI & tests
  employeeId: string;
  name: string;
  territory: string;
  checkedIn: boolean;
  checkInTime: string | null;
  checkedOut: boolean;
  callsToday: number;
  salesToday: number;
  collectionToday: number;
  gpsStatus: GpsStatus;

  // Extended operational & compliance fields
  phone: string;
  isActive: boolean;
  isLocked: boolean;
  managerId: string | null;
  managerName: string;
  territoryIds: string[];
  territories: string[];
  attendanceStatus: "ACTIVE" | "CHECKED_OUT" | "NOT_IN" | "ON_LEAVE" | "ABSENT";
  checkOutTime: string | null;
  presentDays: number;
  leaveDays: number;
  attendanceRatePct: number;
  shiftMinutes: number;
  gpsCritical: boolean;
  lastFixAt: string | null;
  minutesSinceLastFix: number | null;
  lastLatitude: number | null;
  lastLongitude: number | null;
  distanceKm: number;
  pingCount: number;
  mockedPingCount: number;
  doctorCalls: number;
  chemistCalls: number;
  hospitalCalls: number;
  uniqueDoctors: number;
  uniqueChemists: number;
  totalBoxesPlaced: number;
  avgCqsScore: number | null;
  avgCallDurationMinutes: number | null;
  anomalyCount: number;
  pendingAnomalyReviews: number;
  ordersCount: number;
  billedUnits: number;
  freeUnits: number;
  grossSales: number;
  netSales: number;
  invoicedSales: number;
  collectionsCount: number;
  periodTarget: number;
  fullTarget: number;
  targetAchievementPct: number;
  expenseClaimed: number;
  expenseApproved: number;
  expensePendingAmount: number;
  expensePendingCount: number;
  expenseRejectedCount: number;
  tourPlanStatus: string | null;
  plannedStops: number;
  completedPlannedStops: number;
  tourCompliancePct: number | null;
}

export interface TerritoryRollupRow {
  territoryId: string;
  territoryName: string;
  region: string;
  zone: string;
  assignedRepsCount: number;
  totalCalls: number;
  doctorCalls: number;
  chemistCalls: number;
  ordersCount: number;
  netSales: number;
  freeUnits: number;
  collections: number;
  periodTarget: number;
  targetAchievementPct: number;
  anomalies: number;
}

export interface TeamCallLogRow {
  visitId: string;
  employeeId: string;
  mrName: string;
  dateTime: string;
  entityType: "DOCTOR" | "CHEMIST" | "HOSPITAL" | "OTHER";
  entityName: string;
  territoryName: string;
  beatName: string;
  purpose: string;
  receptiveness: string | null;
  cqsScore: number | null;
  durationMinutes: number | null;
  boxesPlaced: number | null;
  anomalyFlag: boolean;
  anomalyDetails: string | null;
  feedback: string | null;
}

export interface TeamCommandSummary {
  totalReps: number;
  activeRepsCount: number;
  checkedInCount: number;
  checkedOutCount: number;
  notInCount: number;
  onLeaveCount: number;
  totalCalls: number;
  doctorCalls: number;
  chemistCalls: number;
  hospitalCalls: number;
  totalUniqueDoctors: number;
  totalUniqueChemists: number;
  avgCallsPerActiveRep: number;
  avgCqsScore: number | null;
  ordersCount: number;
  billedUnits: number;
  freeUnits: number;
  grossSales: number;
  netSales: number;
  invoicedSales: number;
  totalCollections: number;
  totalPeriodTarget: number;
  teamTargetAchievementPct: number;
  totalDistanceKm: number;
  gpsAlertCount: number;
  mockedGpsCount: number;
  noSignalGpsCount: number;
  staleGpsCount: number;
  totalAnomalies: number;
  pendingAnomalyReviews: number;
  expenseClaimed: number;
  expenseApproved: number;
  expensePendingCount: number;
  plannedStops: number;
  completedPlannedStops: number;
  tourCompliancePct: number | null;
}

export interface TeamCommandPayload {
  date: string;
  period: PeriodBounds;
  team: TeamCommandRow[];
  summary: TeamCommandSummary;
  territoryRollup: TerritoryRollupRow[];
  callLogs: TeamCallLogRow[];
  callLogsTotalCount: number;
  callLogsTruncated: boolean;
}

export const MAX_EXPORT_CALL_LOGS = 1000;

function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function round1(n: number): number {
  return Math.round((n + Number.EPSILON) * 10) / 10;
}

export interface AggregateInput {
  now: Date;
  period: PeriodBounds;
  employees: RawEmployeeRecord[];
  attendances: RawAttendanceRecord[];
  leaves: RawLeaveRecord[];
  locationLogs: RawLocationRecord[];
  visits: RawVisitRecord[];
  orderItems: RawOrderItemRecord[];
  collections: RawCollectionRecord[];
  targets: RawTargetRecord[];
  tourPlanDays: RawTourPlanDayRecord[];
  tourPlanStatuses: RawTourPlanStatusRecord[];
  expenses: RawExpenseRecord[];
  allTerritories: RawTerritoryRecord[];
  includeCallLogs?: boolean;
}

export function aggregateTeamCommandData(input: AggregateInput): TeamCommandPayload {
  const {
    now,
    period,
    employees,
    attendances,
    leaves,
    locationLogs,
    visits,
    orderItems,
    collections,
    targets,
    tourPlanDays,
    tourPlanStatuses,
    expenses,
    allTerritories,
    includeCallLogs = false,
  } = input;

  const todayUtc = startOfUtcDay(now);
  const todayUtcMs = todayUtc.getTime();

  const employeeById = new Map(employees.map((e) => [e.id, e]));
  const primaryTerritoryByEmp = new Map(
    employees.map((e) => [e.id, e.territories[0]?.id ?? "__UNASSIGNED__"])
  );

  // Group inputs by employeeId
  const attByEmp = new Map<string, RawAttendanceRecord[]>();
  for (const a of attendances) {
    if (!attByEmp.has(a.employeeId)) attByEmp.set(a.employeeId, []);
    attByEmp.get(a.employeeId)!.push(a);
  }

  const leaveByEmp = new Map<string, RawLeaveRecord[]>();
  for (const l of leaves) {
    if (!leaveByEmp.has(l.employeeId)) leaveByEmp.set(l.employeeId, []);
    leaveByEmp.get(l.employeeId)!.push(l);
  }

  const locByEmp = new Map<string, RawLocationRecord[]>();
  for (const loc of locationLogs) {
    if (!locByEmp.has(loc.employeeId)) locByEmp.set(loc.employeeId, []);
    locByEmp.get(loc.employeeId)!.push(loc);
  }

  const visitByEmp = new Map<string, RawVisitRecord[]>();
  const visitedDoctorsGlobal = new Set<string>();
  const visitedChemistsGlobal = new Set<string>();
  const visitedDocByEmpDay = new Map<string, Set<string>>();
  const visitedChemByEmpDay = new Map<string, Set<string>>();

  for (const v of visits) {
    if (!visitByEmp.has(v.employeeId)) visitByEmp.set(v.employeeId, []);
    visitByEmp.get(v.employeeId)!.push(v);

    const dayKey = v.createdAt.toISOString().slice(0, 10);
    if (v.doctorId) {
      visitedDoctorsGlobal.add(v.doctorId);
      if (!visitedDocByEmpDay.has(v.employeeId)) visitedDocByEmpDay.set(v.employeeId, new Set());
      visitedDocByEmpDay.get(v.employeeId)!.add(`${dayKey}::${v.doctorId}`);
    }
    if (v.chemistId) {
      visitedChemistsGlobal.add(v.chemistId);
      if (!visitedChemByEmpDay.has(v.employeeId)) visitedChemByEmpDay.set(v.employeeId, new Set());
      visitedChemByEmpDay.get(v.employeeId)!.add(`${dayKey}::${v.chemistId}`);
    }
  }

  const itemsByEmp = new Map<string, RawOrderItemRecord[]>();
  for (const item of orderItems) {
    if (!item.employeeId) continue;
    if (!itemsByEmp.has(item.employeeId)) itemsByEmp.set(item.employeeId, []);
    itemsByEmp.get(item.employeeId)!.push(item);
  }

  const colByEmp = new Map<string, RawCollectionRecord[]>();
  for (const c of collections) {
    if (!colByEmp.has(c.employeeId)) colByEmp.set(c.employeeId, []);
    colByEmp.get(c.employeeId)!.push(c);
  }

  const targetsByEmp = new Map<string, RawTargetRecord[]>();
  for (const t of targets) {
    if (!targetsByEmp.has(t.employeeId)) targetsByEmp.set(t.employeeId, []);
    targetsByEmp.get(t.employeeId)!.push(t);
  }

  const tpDaysByEmp = new Map<string, RawTourPlanDayRecord[]>();
  for (const d of tourPlanDays) {
    if (!tpDaysByEmp.has(d.employeeId)) tpDaysByEmp.set(d.employeeId, []);
    tpDaysByEmp.get(d.employeeId)!.push(d);
  }

  const tpStatusByEmp = new Map(tourPlanStatuses.map((s) => [s.employeeId, s.status]));

  const expByEmp = new Map<string, RawExpenseRecord[]>();
  for (const ex of expenses) {
    if (!expByEmp.has(ex.employeeId)) expByEmp.set(ex.employeeId, []);
    expByEmp.get(ex.employeeId)!.push(ex);
  }

  // Per-MR metrics assembly
  const rows: TeamCommandRow[] = employees.map((emp) => {
    const empAtts = [...(attByEmp.get(emp.id) ?? [])].sort(
      (a, b) => a.checkIn.getTime() - b.checkIn.getTime()
    );
    const empLeaves = leaveByEmp.get(emp.id) ?? [];

    // Compute distinct present/leave calendar days inside period
    const presentDayKeys = new Set<string>();
    const leaveDayKeys = new Set<string>();
    let shiftMinutes = 0;

    for (const a of empAtts) {
      const dKey = a.date.toISOString().slice(0, 10);
      if (a.status === "PRESENT") {
        presentDayKeys.add(dKey);
        const endTs = a.checkOut
          ? a.checkOut.getTime()
          : startOfUtcDay(a.date).getTime() === todayUtcMs
          ? Math.max(a.checkIn.getTime(), now.getTime())
          : a.checkIn.getTime();
        shiftMinutes += Math.max(0, Math.round((endTs - a.checkIn.getTime()) / 60000));
      } else if (a.status === "LEAVE") {
        leaveDayKeys.add(dKey);
      }
    }

    for (const lv of empLeaves) {
      if (lv.status !== "APPROVED") continue;
      let cursor = Math.max(startOfUtcDay(lv.startDate).getTime(), period.startUtc.getTime());
      const lvEnd = Math.min(
        addUtcDays(startOfUtcDay(lv.endDate), 1).getTime(),
        period.endExclusiveUtc.getTime()
      );
      while (cursor < lvEnd) {
        leaveDayKeys.add(new Date(cursor).toISOString().slice(0, 10));
        cursor += 86400000;
      }
    }

    // Focus attendance for today (if period includes today) or latest attendance in period
    const focusAtt = period.includesToday
      ? empAtts.find((a) => startOfUtcDay(a.date).getTime() === todayUtcMs) ?? null
      : empAtts[0] ?? null;
    const lastAtt = empAtts[empAtts.length - 1] ?? null;

    const hasFocusLeave =
      focusAtt?.status === "LEAVE" ||
      (period.isSingleDay && leaveDayKeys.has(period.startYmd)) ||
      (!period.isSingleDay && leaveDayKeys.size > 0 && presentDayKeys.size === 0);

    const checkedIn = period.includesToday
      ? Boolean(focusAtt) && focusAtt?.status === "PRESENT" && !focusAtt?.checkOut
      : Boolean(lastAtt) && lastAtt?.status === "PRESENT" && !lastAtt?.checkOut;
    const checkedOut = period.includesToday
      ? Boolean(focusAtt?.checkOut)
      : Boolean(lastAtt?.checkOut);

    const attendanceStatus: TeamCommandRow["attendanceStatus"] = checkedIn
      ? "ACTIVE"
      : checkedOut
      ? "CHECKED_OUT"
      : hasFocusLeave
      ? "ON_LEAVE"
      : focusAtt?.status === "ABSENT"
      ? "ABSENT"
      : presentDayKeys.size > 0
      ? "CHECKED_OUT"
      : "NOT_IN";

    const checkInTime = focusAtt?.checkIn
      ? focusAtt.checkIn.toISOString()
      : lastAtt?.checkIn
      ? lastAtt.checkIn.toISOString()
      : null;
    const checkOutTime = focusAtt?.checkOut
      ? focusAtt.checkOut.toISOString()
      : lastAtt?.checkOut
      ? lastAtt.checkOut.toISOString()
      : null;

    const workingDenom = Math.max(1, period.daysCount - leaveDayKeys.size);
    const attendanceRatePct =
      presentDayKeys.size > 0 ? Math.min(100, Math.round((presentDayKeys.size / workingDenom) * 100)) : 0;

    // GPS Telemetry: live evaluation uses today's logs when period includes today.
    // For closed historical periods (!period.includesToday), evaluate against latest fix time
    // so genuine fixes report ACTIVE rather than falsely flagging as STALE relative to `now`.
    const empLocs = locByEmp.get(emp.id) ?? [];
    const liveEvalPoints =
      period.includesToday && !period.isSingleDay
        ? empLocs.filter((l) => l.recordedAt.getTime() >= todayUtcMs)
        : empLocs;
    const gpsEvalInput = liveEvalPoints.length > 0 ? liveEvalPoints : empLocs;
    const latestLoc =
      [...empLocs].sort((a, b) => a.recordedAt.getTime() - b.recordedAt.getTime()).pop() ?? null;
    const gpsEvalRefTime = period.includesToday ? now : latestLoc?.recordedAt ?? now;
    const gpsResult = evaluateGpsStatus(gpsEvalInput, gpsEvalRefTime);
    const actualMinutesSinceLastFix = latestLoc
      ? Math.max(0, Math.floor((now.getTime() - latestLoc.recordedAt.getTime()) / 60000))
      : null;
    // Any mocked fix anywhere inside the requested period still triggers MOCKED alert!
    const periodMockCount = empLocs.filter((l) => l.isMocked).length;
    const gpsStatus: GpsStatus = periodMockCount > 0 ? "MOCKED" : gpsResult.status;
    const gpsCritical = gpsStatus === "MOCKED" || gpsStatus === "NO_SIGNAL";
    const genuineLocs = empLocs.filter((l) => !l.isMocked);
    const distanceKm = computeMultiDayTravelDistanceKm(empLocs);

    // Visits & Field Calls
    const empVisits = visitByEmp.get(emp.id) ?? [];
    let doctorCalls = 0;
    let chemistCalls = 0;
    let hospitalCalls = 0;
    let totalBoxesPlaced = 0;
    let cqsSum = 0;
    let cqsCount = 0;
    let durSum = 0;
    let durCount = 0;
    let anomalyCount = 0;
    let pendingAnomalyReviews = 0;
    const docSet = new Set<string>();
    const chemSet = new Set<string>();

    for (const v of empVisits) {
      if (v.doctorId) {
        doctorCalls++;
        docSet.add(v.doctorId);
      }
      if (v.chemistId) {
        chemistCalls++;
        chemSet.add(v.chemistId);
      }
      if (v.hospitalId) hospitalCalls++;
      if (v.boxesPlaced) totalBoxesPlaced += v.boxesPlaced;
      if (typeof v.cqsScore === "number") {
        cqsSum += v.cqsScore;
        cqsCount++;
      }
      if (typeof v.durationMinutes === "number") {
        durSum += v.durationMinutes;
        durCount++;
      }
      if (v.anomalyFlag) {
        anomalyCount++;
        if (!v.hasReviewedAnomaly) pendingAnomalyReviews++;
      }
    }

    // Orders & Sales Valuation (using exact GST line math; cancelled orders already excluded at query)
    const empItems = itemsByEmp.get(emp.id) ?? [];
    const distinctOrders = new Set<string>();
    let billedUnits = 0;
    let freeUnits = 0;
    let grossSales = 0;
    let netSales = 0;
    let invoicedSales = 0;

    for (const item of empItems) {
      distinctOrders.add(item.orderId);
      billedUnits += item.quantity;
      freeUnits += item.freeQty;
      const line = computeLineTotals({
        quantity: item.quantity,
        price: item.price,
        discountPct: item.discountPct,
        gstPct: item.gstPct,
      });
      grossSales += line.grossValue;
      netSales += line.taxableValue;
      invoicedSales += line.amount;
    }

    grossSales = round2(grossSales);
    netSales = round2(netSales);
    invoicedSales = round2(invoicedSales);

    // Collections
    const empCols = colByEmp.get(emp.id) ?? [];
    const collectionToday = round2(empCols.reduce((s, c) => s + c.amount, 0));

    // Targets (prorated accurately + full target preserved)
    const empTargets = targetsByEmp.get(emp.id) ?? [];
    const fullTarget = round2(empTargets.reduce((s, t) => s + t.value, 0));
    const periodTarget = round2(
      empTargets.reduce(
        (s, t) =>
          s +
          prorateTargetForPeriod({
            targetValue: t.value,
            targetStart: t.startDate,
            targetEnd: t.endDate,
            periodStart: period.startUtc,
            periodEndExclusive: period.endExclusiveUtc,
          }),
        0
      )
    );
    const targetAchievementPct = achievementPercent(netSales, periodTarget);

    // Expenses
    const empExpenses = expByEmp.get(emp.id) ?? [];
    let expenseClaimed = 0;
    let expenseApproved = 0;
    let expensePendingAmount = 0;
    let expensePendingCount = 0;
    let expenseRejectedCount = 0;
    for (const ex of empExpenses) {
      if (ex.status === "DRAFT") continue;
      expenseClaimed += ex.amount;
      if (ex.status === "APPROVED") {
        expenseApproved += ex.amount;
      } else if (ex.status === "REJECTED") {
        expenseRejectedCount++;
      } else {
        expensePendingAmount += ex.amount;
        expensePendingCount++;
      }
    }

    // Tour Plan Adherence
    const empTpDays = tpDaysByEmp.get(emp.id) ?? [];
    const empVisitedDocs = visitedDocByEmpDay.get(emp.id) ?? new Set<string>();
    const empVisitedChems = visitedChemByEmpDay.get(emp.id) ?? new Set<string>();
    let plannedStops = 0;
    let completedPlannedStops = 0;
    for (const day of empTpDays) {
      const check = isPlannedStopCompleted(day, empVisitedDocs, empVisitedChems);
      if (check.isStop) {
        plannedStops++;
        if (check.completed) completedPlannedStops++;
      }
    }

    const territoryNames = emp.territories.map((t) => t.name);
    const territoryIds = emp.territories.map((t) => t.id);

    return {
      employeeId: emp.id,
      name: `${emp.firstName} ${emp.lastName}`.trim(),
      territory: territoryNames.length > 0 ? territoryNames.join(", ") : "Unassigned",
      checkedIn,
      checkInTime,
      checkedOut,
      callsToday: empVisits.length,
      salesToday: netSales,
      collectionToday,
      gpsStatus,

      phone: emp.phone,
      isActive: emp.isActive,
      isLocked: Boolean(emp.lockedAt),
      managerId: emp.managerId,
      managerName: emp.managerName || "Top Level",
      territoryIds,
      territories: territoryNames,
      attendanceStatus,
      checkOutTime,
      presentDays: presentDayKeys.size,
      leaveDays: leaveDayKeys.size,
      attendanceRatePct,
      shiftMinutes,
      gpsCritical,
      lastFixAt: latestLoc ? latestLoc.recordedAt.toISOString() : null,
      minutesSinceLastFix: actualMinutesSinceLastFix,
      lastLatitude: latestLoc ? round2(latestLoc.latitude * 10000) / 10000 : null,
      lastLongitude: latestLoc ? round2(latestLoc.longitude * 10000) / 10000 : null,
      distanceKm,
      pingCount: genuineLocs.length + periodMockCount,
      mockedPingCount: periodMockCount,
      doctorCalls,
      chemistCalls,
      hospitalCalls,
      uniqueDoctors: docSet.size,
      uniqueChemists: chemSet.size,
      totalBoxesPlaced,
      avgCqsScore: cqsCount > 0 ? round1(cqsSum / cqsCount) : null,
      avgCallDurationMinutes: durCount > 0 ? round1(durSum / durCount) : null,
      anomalyCount,
      pendingAnomalyReviews,
      ordersCount: distinctOrders.size,
      billedUnits,
      freeUnits,
      grossSales,
      netSales,
      invoicedSales,
      collectionsCount: empCols.length,
      periodTarget,
      fullTarget,
      targetAchievementPct,
      expenseClaimed: round2(expenseClaimed),
      expenseApproved: round2(expenseApproved),
      expensePendingAmount: round2(expensePendingAmount),
      expensePendingCount,
      expenseRejectedCount,
      tourPlanStatus: tpStatusByEmp.get(emp.id) ?? null,
      plannedStops,
      completedPlannedStops,
      tourCompliancePct: plannedStops > 0 ? Math.round((completedPlannedStops / plannedStops) * 100) : null,
    };
  });

  // Deduplicated Territory Rollup Matrix (geo-owned attribution, never double-counts multi-territory MRs)
  const territoryMetaMap = new Map<string, RawTerritoryRecord>(
    allTerritories.map((t) => [t.id, t])
  );
  const scopeEmpIdSet = new Set(employees.map((e) => e.id));
  const territoryBucketMap = new Map<
    string,
    {
      territoryId: string;
      territoryName: string;
      region: string;
      zone: string;
      repIds: Set<string>;
      totalCalls: number;
      doctorCalls: number;
      chemistCalls: number;
      orderIds: Set<string>;
      netSales: number;
      freeUnits: number;
      collections: number;
      periodTarget: number;
      anomalies: number;
    }
  >();

  const ensureTerritoryBucket = (territoryId: string | null | undefined) => {
    const tid = territoryId && territoryMetaMap.has(territoryId) ? territoryId : "__UNASSIGNED__";
    if (!territoryBucketMap.has(tid)) {
      const meta = territoryMetaMap.get(tid);
      territoryBucketMap.set(tid, {
        territoryId: tid,
        territoryName: meta?.name ?? "Unassigned Territory",
        region: meta?.region ?? "—",
        zone: meta?.zone ?? "—",
        repIds: new Set<string>(),
        totalCalls: 0,
        doctorCalls: 0,
        chemistCalls: 0,
        orderIds: new Set<string>(),
        netSales: 0,
        freeUnits: 0,
        collections: 0,
        periodTarget: 0,
        anomalies: 0,
      });
    }
    return territoryBucketMap.get(tid)!;
  };

  for (const emp of employees) {
    for (const t of emp.territories) {
      const b = ensureTerritoryBucket(t.id);
      b.repIds.add(emp.id);
    }
  }
  for (const t of allTerritories) {
    if (t.employeeId && scopeEmpIdSet.has(t.employeeId)) {
      ensureTerritoryBucket(t.id).repIds.add(t.employeeId);
    }
  }

  for (const v of visits) {
    const tid =
      v.doctorTerritoryId ??
      v.chemistTerritoryId ??
      v.hospitalTerritoryId ??
      primaryTerritoryByEmp.get(v.employeeId);
    const b = ensureTerritoryBucket(tid);
    b.totalCalls++;
    if (v.doctorId) b.doctorCalls++;
    if (v.chemistId) b.chemistCalls++;
    if (v.anomalyFlag) b.anomalies++;
  }

  for (const item of orderItems) {
    const fallbackTid = item.employeeId ? primaryTerritoryByEmp.get(item.employeeId) : "__UNASSIGNED__";
    const tid = item.chemistTerritoryId ?? item.doctorTerritoryId ?? fallbackTid;
    const b = ensureTerritoryBucket(tid);
    b.orderIds.add(item.orderId);
    const line = computeLineTotals({
      quantity: item.quantity,
      price: item.price,
      discountPct: item.discountPct,
      gstPct: item.gstPct,
    });
    b.netSales += line.taxableValue;
    b.freeUnits += item.freeQty;
  }

  for (const c of collections) {
    const tid = c.chemistTerritoryId ?? primaryTerritoryByEmp.get(c.employeeId);
    const b = ensureTerritoryBucket(tid);
    b.collections += c.amount;
  }

  for (const t of targets) {
    const b = ensureTerritoryBucket(t.territoryId);
    b.periodTarget += prorateTargetForPeriod({
      targetValue: t.value,
      targetStart: t.startDate,
      targetEnd: t.endDate,
      periodStart: period.startUtc,
      periodEndExclusive: period.endExclusiveUtc,
    });
  }

  const territoryRollup: TerritoryRollupRow[] = [...territoryBucketMap.values()]
    .filter(
      (b) =>
        b.repIds.size > 0 ||
        b.totalCalls > 0 ||
        b.netSales > 0 ||
        b.collections > 0 ||
        b.periodTarget > 0
    )
    .map((b) => {
      const netSales = round2(b.netSales);
      const periodTarget = round2(b.periodTarget);
      return {
        territoryId: b.territoryId,
        territoryName: b.territoryName,
        region: b.region,
        zone: b.zone,
        assignedRepsCount: b.repIds.size,
        totalCalls: b.totalCalls,
        doctorCalls: b.doctorCalls,
        chemistCalls: b.chemistCalls,
        ordersCount: b.orderIds.size,
        netSales,
        freeUnits: b.freeUnits,
        collections: round2(b.collections),
        periodTarget,
        targetAchievementPct: achievementPercent(netSales, periodTarget),
        anomalies: b.anomalies,
      };
    })
    .sort((a, b) => b.netSales - a.netSales || b.totalCalls - a.totalCalls || a.territoryName.localeCompare(b.territoryName));

  // Optional Granular Call Logs
  const callLogsTotalCount = visits.length;
  let callLogs: TeamCallLogRow[] = [];
  let callLogsTruncated = false;

  if (includeCallLogs) {
    const sortedVisits = [...visits].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    callLogsTruncated = sortedVisits.length > MAX_EXPORT_CALL_LOGS;
    callLogs = sortedVisits.slice(0, MAX_EXPORT_CALL_LOGS).map((v) => {
      const emp = employeeById.get(v.employeeId);
      const mrName = emp ? `${emp.firstName} ${emp.lastName}`.trim() : v.employeeId;
      let entityType: TeamCallLogRow["entityType"] = "OTHER";
      let entityName = "Field Interaction";
      let territoryName = emp?.territories[0]?.name ?? "Unassigned";
      let beatName = "";

      if (v.doctorId) {
        entityType = "DOCTOR";
        entityName = v.doctorName ?? "Doctor";
        territoryName = v.doctorTerritoryName ?? territoryName;
        beatName = v.doctorBeatName ?? "";
      } else if (v.chemistId) {
        entityType = "CHEMIST";
        entityName = v.chemistName ?? "Chemist";
        territoryName = v.chemistTerritoryName ?? territoryName;
        beatName = v.chemistBeatName ?? "";
      } else if (v.hospitalId) {
        entityType = "HOSPITAL";
        entityName = v.hospitalName ?? "Hospital";
        territoryName = v.hospitalTerritoryName ?? territoryName;
      }

      return {
        visitId: v.id,
        employeeId: v.employeeId,
        mrName,
        dateTime: v.createdAt.toISOString(),
        entityType,
        entityName,
        territoryName,
        beatName,
        purpose: v.purpose,
        receptiveness: v.receptiveness,
        cqsScore: v.cqsScore,
        durationMinutes: v.durationMinutes,
        boxesPlaced: v.boxesPlaced,
        anomalyFlag: v.anomalyFlag,
        anomalyDetails: v.anomalyDetails,
        feedback: v.feedback,
      };
    });
  }

  const summary = computeSummaryFromRows(rows, visitedDoctorsGlobal.size, visitedChemistsGlobal.size);

  return {
    date: period.startUtc.toISOString(),
    period,
    team: rows,
    summary,
    territoryRollup,
    callLogs,
    callLogsTotalCount,
    callLogsTruncated,
  };
}

export function computeSummaryFromRows(
  rows: TeamCommandRow[],
  uniqueDoctorsOverride?: number,
  uniqueChemistsOverride?: number
): TeamCommandSummary {
  const checkedInCount = rows.filter((r) => r.checkedIn).length;
  const checkedOutCount = rows.filter((r) => r.attendanceStatus === "CHECKED_OUT").length;
  const notInCount = rows.filter((r) => r.attendanceStatus === "NOT_IN" || r.attendanceStatus === "ABSENT").length;
  const onLeaveCount = rows.filter((r) => r.attendanceStatus === "ON_LEAVE").length;

  const totalCalls = rows.reduce((s, r) => s + r.callsToday, 0);
  const doctorCalls = rows.reduce((s, r) => s + r.doctorCalls, 0);
  const chemistCalls = rows.reduce((s, r) => s + r.chemistCalls, 0);
  const hospitalCalls = rows.reduce((s, r) => s + r.hospitalCalls, 0);

  const activeFieldCount = rows.filter((r) => r.presentDays > 0 || r.callsToday > 0).length;
  const cqsRows = rows.filter((r) => r.avgCqsScore !== null);
  const avgCqsScore =
    cqsRows.length > 0
      ? round1(cqsRows.reduce((s, r) => s + (r.avgCqsScore ?? 0), 0) / cqsRows.length)
      : null;

  const ordersCount = rows.reduce((s, r) => s + r.ordersCount, 0);
  const billedUnits = rows.reduce((s, r) => s + r.billedUnits, 0);
  const freeUnits = rows.reduce((s, r) => s + r.freeUnits, 0);
  const grossSales = round2(rows.reduce((s, r) => s + r.grossSales, 0));
  const netSales = round2(rows.reduce((s, r) => s + r.netSales, 0));
  const invoicedSales = round2(rows.reduce((s, r) => s + r.invoicedSales, 0));
  const totalCollections = round2(rows.reduce((s, r) => s + r.collectionToday, 0));
  const totalPeriodTarget = round2(rows.reduce((s, r) => s + r.periodTarget, 0));
  const totalDistanceKm = round2(rows.reduce((s, r) => s + r.distanceKm, 0));

  const mockedGpsCount = rows.filter((r) => r.gpsStatus === "MOCKED").length;
  const noSignalGpsCount = rows.filter((r) => r.gpsStatus === "NO_SIGNAL").length;
  const staleGpsCount = rows.filter((r) => r.gpsStatus === "STALE").length;
  const gpsAlertCount = mockedGpsCount + noSignalGpsCount + staleGpsCount;

  const totalAnomalies = rows.reduce((s, r) => s + r.anomalyCount, 0);
  const pendingAnomalyReviews = rows.reduce((s, r) => s + r.pendingAnomalyReviews, 0);
  const expenseClaimed = round2(rows.reduce((s, r) => s + r.expenseClaimed, 0));
  const expenseApproved = round2(rows.reduce((s, r) => s + r.expenseApproved, 0));
  const expensePendingCount = rows.reduce((s, r) => s + r.expensePendingCount, 0);

  const plannedStops = rows.reduce((s, r) => s + r.plannedStops, 0);
  const completedPlannedStops = rows.reduce((s, r) => s + r.completedPlannedStops, 0);

  return {
    totalReps: rows.length,
    activeRepsCount: rows.filter((r) => r.isActive).length,
    checkedInCount,
    checkedOutCount,
    notInCount,
    onLeaveCount,
    totalCalls,
    doctorCalls,
    chemistCalls,
    hospitalCalls,
    totalUniqueDoctors:
      uniqueDoctorsOverride ?? rows.reduce((s, r) => s + r.uniqueDoctors, 0),
    totalUniqueChemists:
      uniqueChemistsOverride ?? rows.reduce((s, r) => s + r.uniqueChemists, 0),
    avgCallsPerActiveRep: activeFieldCount > 0 ? round1(totalCalls / activeFieldCount) : 0,
    avgCqsScore,
    ordersCount,
    billedUnits,
    freeUnits,
    grossSales,
    netSales,
    invoicedSales,
    totalCollections,
    totalPeriodTarget,
    teamTargetAchievementPct: achievementPercent(netSales, totalPeriodTarget),
    totalDistanceKm,
    gpsAlertCount,
    mockedGpsCount,
    noSignalGpsCount,
    staleGpsCount,
    totalAnomalies,
    pendingAnomalyReviews,
    expenseClaimed,
    expenseApproved,
    expensePendingCount,
    plannedStops,
    completedPlannedStops,
    tourCompliancePct: plannedStops > 0 ? Math.round((completedPlannedStops / plannedStops) * 100) : null,
  };
}
