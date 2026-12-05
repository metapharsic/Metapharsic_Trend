import { Role } from "@prisma/client";
import {
  aggregateTeamCommandData,
  computeMultiDayTravelDistanceKm,
  isPlannedStopCompleted,
  prorateTargetForPeriod,
  resolveTeamCommandPeriod,
  type AggregateInput,
} from "../lib/team-command-logic";
import {
  buildTeamCommandCsv,
  buildTeamCommandHtml,
  buildTeamCommandJson,
  buildTeamCommandWorkbook,
} from "../lib/team-command-report";
import {
  getTeamCommandSnapshot,
  TeamCommandAccessError,
} from "../services/team-command.service";

describe("Team Field Command — Accurate Provisioning Logic & Selective Reports", () => {
  const fixedNow = new Date("2026-12-05T10:00:00.000Z");

  describe("1. Date Windows, Proration & Multi-Day GPS Distance", () => {
    it("resolves TODAY, YESTERDAY, 7D, MTD, and CUSTOM windows accurately", () => {
      const today = resolveTeamCommandPeriod({ preset: "TODAY", now: fixedNow });
      expect(today.startYmd).toBe("2026-12-05");
      expect(today.endYmd).toBe("2026-12-05");
      expect(today.daysCount).toBe(1);
      expect(today.includesToday).toBe(true);

      const sevenD = resolveTeamCommandPeriod({ preset: "7D", now: fixedNow });
      expect(sevenD.startYmd).toBe("2026-11-29");
      expect(sevenD.endYmd).toBe("2026-12-05");
      expect(sevenD.daysCount).toBe(7);

      const mtd = resolveTeamCommandPeriod({ preset: "MTD", now: fixedNow });
      expect(mtd.startYmd).toBe("2026-12-01");
      expect(mtd.endYmd).toBe("2026-12-05");
      expect(mtd.daysCount).toBe(5);

      expect(() =>
        resolveTeamCommandPeriod({
          preset: "CUSTOM",
          startDate: "2026-12-10",
          endDate: "2026-12-05",
          now: fixedNow,
        })
      ).toThrow(/startDate cannot be after endDate/i);
    });

    it("prorates monthly targets proportionally without distortion", () => {
      const targetStart = new Date("2026-12-01T00:00:00.000Z");
      const targetEnd = new Date("2026-12-31T00:00:00.000Z");

      // 1 day out of 31 days on a 310,000 target = exactly 10,000
      const oneDay = prorateTargetForPeriod({
        targetValue: 310000,
        targetStart,
        targetEnd,
        periodStart: new Date("2026-12-05T00:00:00.000Z"),
        periodEndExclusive: new Date("2026-12-06T00:00:00.000Z"),
      });
      expect(oneDay).toBe(10000);

      // Full month returns exact full target
      const fullMonth = prorateTargetForPeriod({
        targetValue: 310000,
        targetStart,
        targetEnd,
        periodStart: new Date("2026-12-01T00:00:00.000Z"),
        periodEndExclusive: new Date("2027-01-01T00:00:00.000Z"),
      });
      expect(fullMonth).toBe(310000);
    });

    it("computes multi-day GPS distance per calendar day (no overnight jump distortion)", () => {
      // Day 1: same point twice (0 km). Day 2: far away same point twice (0 km).
      // Naive concatenation would measure hundreds of km overnight; day-grouped returns 0 km.
      const dist = computeMultiDayTravelDistanceKm([
        { latitude: 17.385, longitude: 78.486, isMocked: false, recordedAt: new Date("2026-12-04T09:00:00Z") },
        { latitude: 17.385, longitude: 78.486, isMocked: false, recordedAt: new Date("2026-12-04T17:00:00Z") },
        { latitude: 19.076, longitude: 72.877, isMocked: false, recordedAt: new Date("2026-12-05T09:00:00Z") },
        { latitude: 19.076, longitude: 72.877, isMocked: false, recordedAt: new Date("2026-12-05T17:00:00Z") },
      ]);
      expect(dist).toBe(0);
    });

    it("detects both planned doctor stops and encoded PLANNED_CHEMIST stops", () => {
      const visitedDocs = new Set(["2026-12-05::doc-1"]);
      const visitedChems = new Set(["2026-12-05::chem-9"]);

      expect(
        isPlannedStopCompleted(
          {
            date: new Date("2026-12-05T00:00:00Z"),
            plannedDoctorId: "doc-1",
            completionNotes: null,
            isCompleted: false,
            visitStatus: "PENDING",
          },
          visitedDocs,
          visitedChems
        )
      ).toEqual({ isStop: true, completed: true });

      expect(
        isPlannedStopCompleted(
          {
            date: new Date("2026-12-05T00:00:00Z"),
            plannedDoctorId: null,
            completionNotes: '<!--PLANNED_CHEMIST:{"id":"chem-9","name":"City Med"}-->',
            isCompleted: false,
            visitStatus: "PENDING",
          },
          visitedDocs,
          visitedChems
        )
      ).toEqual({ isStop: true, completed: true });
    });
  });

  describe("2. Aggregation Accuracy & Zero Territory Double-Counting", () => {
    const period = resolveTeamCommandPeriod({ preset: "TODAY", now: fixedNow });

    const sampleInput: AggregateInput = {
      now: fixedNow,
      period,
      includeCallLogs: true,
      allTerritories: [
        { id: "t-hyd", name: "Hyderabad North", region: "South", zone: "TS", employeeId: "emp-1" },
        { id: "t-sec", name: "Secunderabad", region: "South", zone: "TS", employeeId: "emp-1" },
        { id: "t-viz", name: "Vizag Coastal", region: "South", zone: "AP", employeeId: "emp-2" },
      ],
      employees: [
        {
          id: "emp-1",
          firstName: "Aarav",
          lastName: "Reddy",
          phone: "9876500001",
          managerId: "asm-1",
          managerName: "Kiran ASM",
          isActive: true,
          lockedAt: null,
          lockedReason: null,
          territories: [
            { id: "t-hyd", name: "Hyderabad North", region: "South", zone: "TS" },
            { id: "t-sec", name: "Secunderabad", region: "South", zone: "TS" },
          ],
        },
        {
          id: "emp-2",
          firstName: "Meera",
          lastName: "Nair",
          phone: "9876500002",
          managerId: "asm-1",
          managerName: "Kiran ASM",
          isActive: true,
          lockedAt: null,
          lockedReason: null,
          territories: [{ id: "t-viz", name: "Vizag Coastal", region: "South", zone: "AP" }],
        },
      ],
      attendances: [
        {
          employeeId: "emp-1",
          date: new Date("2026-12-05T00:00:00Z"),
          status: "PRESENT",
          checkIn: new Date("2026-12-05T04:00:00Z"),
          checkOut: null,
        },
      ],
      leaves: [],
      locationLogs: [
        { employeeId: "emp-1", latitude: 17.44, longitude: 78.48, isMocked: false, recordedAt: new Date("2026-12-05T09:45:00Z") },
        { employeeId: "emp-2", latitude: 17.68, longitude: 83.21, isMocked: true, recordedAt: new Date("2026-12-05T09:50:00Z") },
      ],
      visits: [
        {
          id: "v-1",
          employeeId: "emp-1",
          doctorId: "doc-1",
          doctorName: "Dr. Rao",
          doctorTerritoryId: "t-hyd",
          doctorTerritoryName: "Hyderabad North",
          doctorBeatName: "Jubilee",
          chemistId: null,
          chemistName: null,
          chemistTerritoryId: null,
          chemistTerritoryName: null,
          chemistBeatName: null,
          hospitalId: null,
          hospitalName: null,
          hospitalTerritoryId: null,
          hospitalTerritoryName: null,
          purpose: "Cardio launch",
          feedback: "Positive",
          receptiveness: "INTERESTED",
          durationMinutes: 12,
          cqsScore: 88,
          boxesPlaced: 3,
          anomalyFlag: true,
          anomalyDetails: "Short dwell",
          hasReviewedAnomaly: false,
          createdAt: new Date("2026-12-05T07:30:00Z"),
        },
      ],
      orderItems: [
        // 10 * 1000 with 10% discount = 9,000 Net Ex-GST, +2 free units, assigned to Secunderabad chemist
        {
          orderId: "ord-1",
          employeeId: "emp-1",
          price: 1000,
          quantity: 10,
          freeQty: 2,
          discountPct: 10,
          gstPct: 12,
          chemistTerritoryId: "t-sec",
          doctorTerritoryId: null,
        },
      ],
      collections: [
        { employeeId: "emp-1", amount: 5000, chemistTerritoryId: "t-sec" },
      ],
      targets: [
        {
          employeeId: "emp-1",
          territoryId: "t-sec",
          value: 310000,
          startDate: new Date("2026-12-01T00:00:00Z"),
          endDate: new Date("2026-12-31T00:00:00Z"),
        },
      ],
      tourPlanDays: [
        {
          employeeId: "emp-1",
          date: new Date("2026-12-05T00:00:00Z"),
          territoryId: "t-hyd",
          plannedDoctorId: "doc-1",
          completionNotes: null,
          isCompleted: false,
          visitStatus: "PENDING",
        },
      ],
      tourPlanStatuses: [{ employeeId: "emp-1", status: "APPROVED" }],
      expenses: [
        { employeeId: "emp-1", amount: 650, status: "PENDING_ASM" },
        { employeeId: "emp-1", amount: 350, status: "APPROVED" },
      ],
    };

    it("computes accurate net PTR sales, target %, GPS alerts, and deduplicated territory sums", () => {
      const payload = aggregateTeamCommandData(sampleInput);

      const emp1 = payload.team.find((r) => r.employeeId === "emp-1")!;
      const emp2 = payload.team.find((r) => r.employeeId === "emp-2")!;

      expect(emp1.territory).toBe("Hyderabad North, Secunderabad");
      expect(emp1.checkedIn).toBe(true);
      expect(emp1.grossSales).toBe(10000);
      expect(emp1.netSales).toBe(9000); // 10,000 - 10% discount
      expect(emp1.invoicedSales).toBe(10080); // 9,000 + 12% GST
      expect(emp1.freeUnits).toBe(2);
      expect(emp1.periodTarget).toBe(10000); // 1/31 of 310,000
      expect(emp1.targetAchievementPct).toBe(90); // 9,000 / 10,000
      expect(emp1.tourCompliancePct).toBe(100);
      expect(emp1.pendingAnomalyReviews).toBe(1);
      expect(emp1.expenseClaimed).toBe(1000);
      expect(emp1.expensePendingCount).toBe(1);

      expect(emp2.gpsStatus).toBe("MOCKED");
      expect(emp2.gpsCritical).toBe(true);

      // Reconcile territory rollup: total across all territories MUST match team total (no double-counting)
      const territorySalesSum = payload.territoryRollup.reduce((s, t) => s + t.netSales, 0);
      const territoryCallSum = payload.territoryRollup.reduce((s, t) => s + t.totalCalls, 0);
      expect(territorySalesSum).toBe(payload.summary.netSales);
      expect(territoryCallSum).toBe(payload.summary.totalCalls);
      expect(payload.territoryRollup.find((t) => t.territoryId === "t-sec")?.netSales).toBe(9000);
      expect(payload.territoryRollup.find((t) => t.territoryId === "t-hyd")?.netSales).toBe(0);
    });

    it("does not falsely flag genuine GPS logs from a closed historical day as STALE", () => {
      const yesterdayPeriod = resolveTeamCommandPeriod({ preset: "YESTERDAY", now: fixedNow });
      const histPayload = aggregateTeamCommandData({
        ...sampleInput,
        period: yesterdayPeriod,
        locationLogs: [
          {
            employeeId: "emp-1",
            latitude: 17.44,
            longitude: 78.48,
            isMocked: false,
            recordedAt: new Date("2026-12-04T11:30:00Z"),
          },
        ],
      });
      expect(histPayload.team.find((r) => r.employeeId === "emp-1")?.gpsStatus).toBe("ACTIVE");
      expect(histPayload.team.find((r) => r.employeeId === "emp-2")?.gpsStatus).toBe("NO_SIGNAL");
    });

    it("generates XLSX, HTML, CSV, and JSON strictly containing ONLY selected sections + watermarks", async () => {
      const payload = aggregateTeamCommandData(sampleInput);
      const reportOpts = {
        payload,
        sections: ["ATTENDANCE", "SALES_TARGETS"] as ("ATTENDANCE" | "SALES_TARGETS")[],
        scopeLabel: "All In-Scope (2 MRs)",
        generatedBy: "NSM Lead",
        generatedAt: fixedNow,
      };

      // XLSX: Only 2 sheets created + formulas + watermark metadata
      const wb = await buildTeamCommandWorkbook(reportOpts);
      expect(wb.worksheets.map((w) => w.name)).toEqual(["Attendance & Shift", "Sales & Targets"]);
      expect(wb.subject).toContain("Watermarked");
      const salesWs = wb.getWorksheet("Sales & Targets")!;
      expect(salesWs.headerFooter.oddFooter).toContain("Watermark:");
      const formulaCell = salesWs.getCell(5, 11).value as { formula?: string; result?: number };
      expect(formulaCell.formula).toMatch(/^IF\(I5>0,H5\/I5,0\)$/);

      // HTML: Only requested sections + watermark overlay
      const html = buildTeamCommandHtml(reportOpts);
      expect(html).toContain('data-section="ATTENDANCE"');
      expect(html).toContain('data-section="SALES_TARGETS"');
      expect(html).not.toContain('data-section="GPS_TELEMETRY"');
      expect(html).not.toContain('data-section="CALL_LOGS"');
      expect(html).toContain("tmr-watermark-layer");

      // CSV: UTF-8 BOM, only requested sections + watermark stamp
      const csv = buildTeamCommandCsv(reportOpts);
      expect(csv.charCodeAt(0)).toBe(0xfeff);
      expect(csv).toContain("[SECTION: Attendance & Shift Discipline]");
      expect(csv).toContain("[SECTION: Orders, Net Sales & Target Achievement]");
      expect(csv).not.toContain("[SECTION: GPS Telemetry");
      expect(csv).toContain('"WATERMARK"');

      // JSON: Strictly selected top-level blocks + _watermark
      const jsonDoc = buildTeamCommandJson(reportOpts);
      expect(jsonDoc.attendance).toBeDefined();
      expect(jsonDoc.salesTargets).toBeDefined();
      expect(jsonDoc.gpsTelemetry).toBeUndefined();
      expect(jsonDoc.territoryRollup).toBeUndefined();
      expect((jsonDoc._watermark as Record<string, unknown>).company).toBe("METAPHARSIC LIFESCIENCES");
    });
  });

  describe("3. Read-Only Hierarchy RBAC (Mocked Prisma, Zero DB Changes)", () => {
    function buildMockPrisma() {
      return {
        employee: {
          findUnique: jest.fn().mockImplementation(({ where }: any) => {
            if (where.userId === "u-asm") {
              return Promise.resolve({
                id: "asm-1",
                firstName: "Kiran",
                lastName: "ASM",
                user: { role: Role.ASM },
              });
            }
            return Promise.resolve(null);
          }),
          findMany: jest.fn().mockImplementation(({ where }: any) => {
            // Hierarchy BFS queries use managerId in frontier
            if (where?.managerId?.in) {
              const frontier = where.managerId.in as string[];
              if (frontier.includes("asm-1")) {
                return Promise.resolve([
                  {
                    id: "emp-1",
                    firstName: "Aarav",
                    lastName: "Reddy",
                    managerId: "asm-1",
                    user: { role: Role.MR, isActive: true, id: "u-mr1" },
                  },
                ]);
              }
              return Promise.resolve([]);
            }
            // Directory queries return empty for concise mock assertion
            return Promise.resolve([]);
          }),
        },
        territory: { findMany: jest.fn().mockResolvedValue([]) },
        attendance: { findMany: jest.fn().mockResolvedValue([]) },
        leaveRequest: { findMany: jest.fn().mockResolvedValue([]) },
        locationLog: { findMany: jest.fn().mockResolvedValue([]) },
        visit: { findMany: jest.fn().mockResolvedValue([]) },
        orderItem: { findMany: jest.fn().mockResolvedValue([]) },
        collection: { findMany: jest.fn().mockResolvedValue([]) },
        target: { findMany: jest.fn().mockResolvedValue([]) },
        tourPlanDay: { findMany: jest.fn().mockResolvedValue([]) },
        tourPlan: { findMany: jest.fn().mockResolvedValue([]) },
        expense: { findMany: jest.fn().mockResolvedValue([]) },
      } as any;
    }

    it("denies MR role access with 403 and blocks ASM from requesting out-of-subtree MRs", async () => {
      const mockDb = buildMockPrisma();

      await expect(
        getTeamCommandSnapshot(mockDb, { sub: "u-mr1", role: Role.MR })
      ).rejects.toThrow(TeamCommandAccessError);

      await expect(
        getTeamCommandSnapshot(
          mockDb,
          { sub: "u-asm", role: Role.ASM },
          { employeeIds: ["emp-OUTSIDE-TREE"] }
        )
      ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN" });

      // In-tree request succeeds cleanly for ASM, RM, ZSM, NSM, MD, ADMIN
      const okRes = await getTeamCommandSnapshot(
        mockDb,
        { sub: "u-asm", role: Role.ASM },
        { preset: "7D", now: fixedNow }
      );
      expect(okRes.payload.period.daysCount).toBe(7);
      expect(okRes.caller.isGlobalScope).toBe(false);
    });
  });
});
