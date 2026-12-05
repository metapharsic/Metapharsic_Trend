/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { TeamFieldCommand } from "../components/mr/team-field-command";
import { apiClient } from "../lib/api-client";
import type {
  PeriodBounds,
  TeamCommandRow,
  TeamCommandSummary,
} from "../lib/team-command-logic";

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;

function buildSampleRow(overrides: Partial<TeamCommandRow> = {}): TeamCommandRow {
  return {
    employeeId: "emp-1",
    name: "Abdul Mannan",
    territory: "Hyderabad North",
    checkedIn: true,
    checkInTime: "2026-12-05T04:15:00.000Z",
    checkedOut: false,
    callsToday: 11,
    salesToday: 28000,
    collectionToday: 15000,
    gpsStatus: "ACTIVE",
    phone: "9876543210",
    isActive: true,
    isLocked: false,
    managerId: "asm-1",
    managerName: "Kiran ASM",
    territoryIds: ["t-1"],
    territories: ["Hyderabad North"],
    attendanceStatus: "ACTIVE",
    checkOutTime: null,
    presentDays: 1,
    leaveDays: 0,
    attendanceRatePct: 100,
    shiftMinutes: 240,
    gpsCritical: false,
    lastFixAt: "2026-12-05T09:50:00.000Z",
    minutesSinceLastFix: 10,
    lastLatitude: 17.385,
    lastLongitude: 78.4867,
    distanceKm: 24.5,
    pingCount: 18,
    mockedPingCount: 0,
    doctorCalls: 8,
    chemistCalls: 3,
    hospitalCalls: 0,
    uniqueDoctors: 8,
    uniqueChemists: 3,
    totalBoxesPlaced: 6,
    avgCqsScore: 86.5,
    avgCallDurationMinutes: 11,
    anomalyCount: 0,
    pendingAnomalyReviews: 0,
    ordersCount: 4,
    billedUnits: 50,
    freeUnits: 5,
    grossSales: 30000,
    netSales: 28000,
    invoicedSales: 31360,
    collectionsCount: 2,
    periodTarget: 25000,
    fullTarget: 500000,
    targetAchievementPct: 112,
    expenseClaimed: 750,
    expenseApproved: 0,
    expensePendingAmount: 750,
    expensePendingCount: 1,
    expenseRejectedCount: 0,
    tourPlanStatus: "APPROVED",
    plannedStops: 10,
    completedPlannedStops: 9,
    tourCompliancePct: 90,
    ...overrides,
  };
}

const samplePeriod: PeriodBounds = {
  preset: "TODAY",
  startYmd: "2026-12-05",
  endYmd: "2026-12-05",
  startUtc: new Date("2026-12-05T00:00:00Z"),
  endExclusiveUtc: new Date("2026-12-06T00:00:00Z"),
  daysCount: 1,
  isSingleDay: true,
  includesToday: true,
  monthStartUtc: new Date("2026-12-01T00:00:00Z"),
  label: "Today (05 Dec 2026)",
};

const sampleSummary: TeamCommandSummary = {
  totalReps: 2,
  activeRepsCount: 2,
  checkedInCount: 1,
  checkedOutCount: 0,
  notInCount: 1,
  onLeaveCount: 0,
  totalCalls: 15,
  doctorCalls: 10,
  chemistCalls: 5,
  hospitalCalls: 0,
  totalUniqueDoctors: 10,
  totalUniqueChemists: 5,
  avgCallsPerActiveRep: 7.5,
  avgCqsScore: 85,
  ordersCount: 5,
  billedUnits: 60,
  freeUnits: 5,
  grossSales: 36000,
  netSales: 33000,
  invoicedSales: 36960,
  totalCollections: 19000,
  totalPeriodTarget: 40000,
  teamTargetAchievementPct: 82.5,
  totalDistanceKm: 32.5,
  gpsAlertCount: 1,
  mockedGpsCount: 1,
  noSignalGpsCount: 0,
  staleGpsCount: 0,
  totalAnomalies: 1,
  pendingAnomalyReviews: 1,
  expenseClaimed: 750,
  expenseApproved: 0,
  expensePendingCount: 1,
  plannedStops: 10,
  completedPlannedStops: 9,
  tourCompliancePct: 90,
};

describe("TeamFieldCommand UI — Selective Reporting, Drawer Inspect & ScrollSearchBar", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.clear();
    if (!URL.createObjectURL) {
      (URL as any).createObjectURL = jest.fn(() => "blob:mock-url");
      (URL as any).revokeObjectURL = jest.fn();
    }
    jest.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  const baseProps = () => ({
    team: [
      buildSampleRow(),
      buildSampleRow({
        employeeId: "emp-2",
        name: "Ravi Sharma",
        territory: "Vizag Coastal",
        checkedIn: false,
        attendanceStatus: "NOT_IN",
        gpsStatus: "MOCKED",
        mockedPingCount: 2,
        callsToday: 4,
        doctorCalls: 2,
        chemistCalls: 2,
        netSales: 5000,
        salesToday: 5000,
        collectionToday: 4000,
        anomalyCount: 1,
        pendingAnomalyReviews: 1,
      }),
    ],
    summary: sampleSummary,
    period: samplePeriod,
    filterOptions: {
      managers: [{ id: "asm-1", name: "Kiran ASM", role: "ASM" as any }],
      territories: [{ id: "t-1", name: "Hyderabad North", region: "South", zone: "TS" }],
    },
    fallbackReps: [],
    summaryOnly: false,
    loading: false,
    lastRefresh: new Date("2026-12-05T10:00:00Z"),
    preset: "TODAY" as const,
    startDate: "2026-12-05",
    endDate: "2026-12-05",
    managerId: "",
    territoryId: "",
    onChangePreset: jest.fn(),
    onChangeDateRange: jest.fn(),
    onChangeManagerId: jest.fn(),
    onChangeTerritoryId: jest.fn(),
    onRefresh: jest.fn(),
    onSelectRep: jest.fn(),
  });

  it("supports multi-MR checkbox selection and selective report POST payload", async () => {
    mockedPost.mockResolvedValue({
      data: new Blob(["ok"]),
      headers: { "content-disposition": 'attachment; filename="Team_Field_Command_2026-12-05.xlsx"' },
    });

    const props = baseProps();
    render(<TeamFieldCommand {...props} />);

    // Select only Ravi Sharma using table checkbox
    fireEvent.click(screen.getByRole("button", { name: "Select Ravi Sharma" }));
    expect(screen.getByText(/1 MR selected for custom report/i)).toBeInTheDocument();

    // Open Selective Report Builder
    fireEvent.click(screen.getByRole("button", { name: /Selective Report Builder/i }));
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBeInTheDocument();

    // ScrollSearchBar filters the picked MR checklist inside modal
    const modalSearch = within(dialog).getByPlaceholderText("Filter MRs, territories, or manager…");
    fireEvent.change(modalSearch, { target: { value: "Vizag" } });
    expect(within(dialog).getByText("Ravi Sharma")).toBeInTheDocument();
    expect(within(dialog).queryByText("Abdul Mannan")).not.toBeInTheDocument();

    // Pick "GPS & Field Discipline" preset
    fireEvent.click(within(dialog).getByRole("button", { name: "GPS & Field Discipline" }));
    fireEvent.click(within(dialog).getByRole("button", { name: /Download Excel \(\.xlsx\)/i }));

    await waitFor(() => {
      expect(mockedPost).toHaveBeenCalledWith(
        "/api/manager/dashboard/team-report",
        expect.objectContaining({
          employeeIds: ["emp-2"],
          sections: ["EXEC_SUMMARY", "ATTENDANCE", "GPS_TELEMETRY", "TOUR_ANOMALIES"],
          format: "XLSX",
        }),
        expect.objectContaining({ responseType: "blob" })
      );
    });
  });

  it("opens Quick Inspect drawer with searchable period visits and keeps name-click drilling intact", async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        data: {
          callLogs: [
            {
              visitId: "v-101",
              employeeId: "emp-1",
              mrName: "Abdul Mannan",
              dateTime: "2026-12-05T07:00:00Z",
              entityType: "DOCTOR",
              entityName: "Dr. Meenakshi Iyer",
              territoryName: "Hyderabad North",
              beatName: "North Beat",
              purpose: "Cardio Portfolio",
              receptiveness: "INTERESTED",
              cqsScore: 91,
              durationMinutes: 14,
              boxesPlaced: 2,
              anomalyFlag: false,
              anomalyDetails: null,
              feedback: "Interested in trial samples",
            },
          ],
        },
      },
    });

    const props = baseProps();
    render(<TeamFieldCommand {...props} />);

    // Open Inspect drawer for Abdul Mannan
    const inspectButtons = screen.getAllByRole("button", { name: /Inspect/i });
    fireEvent.click(inspectButtons[0]);

    expect(await screen.findByText("Dr. Meenakshi Iyer")).toBeInTheDocument();
    expect(mockedGet).toHaveBeenCalledWith(
      expect.stringContaining("employeeId=emp-1&includeCallLogs=1")
    );

    // Filter call log via ScrollSearchBar inside drawer
    const logSearch = screen.getByPlaceholderText("Filter rep call log…");
    fireEvent.change(logSearch, { target: { value: "NonExistent" } });
    expect(screen.queryByText("Dr. Meenakshi Iyer")).not.toBeInTheDocument();
    fireEvent.change(logSearch, { target: { value: "" } });

    // Open full MR dashboard from drawer
    fireEvent.click(screen.getByRole("button", { name: /Open Full MR Dashboard/i }));
    expect(props.onSelectRep).toHaveBeenCalledWith("emp-1");
  });
});
