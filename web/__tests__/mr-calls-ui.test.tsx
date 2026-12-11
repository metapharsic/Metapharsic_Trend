/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import CallHistoryPage from "../app/(dashboard)/mr/calls/page";
import { apiClient } from "../lib/api-client";

const mockPush = jest.fn();

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
}));

jest.mock("../components/mr/mr-client-dl-upload-modal", () => ({
  MrClientDlUploadModal: ({ isOpen }: { isOpen: boolean }) =>
    isOpen ? <div data-testid="client-dl-modal">DL Modal Open</div> : null,
}));

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

const MOCK_VISITS = [
  {
    id: "visit-chem-1",
    purpose: "Leftover Check & Stockist Push",
    feedback: "Need refill for GlucoSafe",
    createdAt: "2026-12-11T10:30:00.000Z",
    durationMinutes: 14,
    cqsScore: 8.6,
    boxesPlaced: 4,
    receptiveness: "POSITIVE",
    followUpDate: "2026-12-10T00:00:00.000Z",
    photoUrl: null,
    employeeName: "Aarav Reddy",
    latitude: 17.44,
    longitude: 78.48,
    locationUnavailable: false,
    startedAt: "2026-12-11T10:15:00.000Z",
    startLatitude: 17.44,
    startLongitude: 78.48,
    endedAt: "2026-12-11T10:30:00.000Z",
    subArea: "Jubilee Hills",
    beatName: "Checkpost",
    doctor: null,
    chemist: {
      id: "chem-1",
      name: "Sri Sai Pharmacy",
      address: "Checkpost",
      mobile: "9988776655",
      licenseNo: "DL-TS-441",
      dlStatus: "VERIFIED",
    },
    lead: null,
    samples: [],
    stockAudits: [
      {
        id: "aud-1",
        leftoverQty: 0,
        invoicedQtyToDate: 20,
        previousLeftoverQty: 5,
        notes: "Sold out",
        product: { id: "p-2", name: "GlucoSafe 500", sku: "GS-500", packSize: "1x15" },
      },
    ],
  },
];

describe("My Calls Enhanced Page UI", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockedGet.mockImplementation(async (url: string) => {
      if (url === "/api/manager/mrs") {
        return {
          data: {
            data: {
              mrs: [
                { id: "u-1", employeeId: "emp-1", firstName: "Aarav", lastName: "Reddy" },
                { id: "u-2", employeeId: "emp-2", firstName: "Priya", lastName: "Sharma" },
              ],
            },
          },
        };
      }
      if (url === "/api/mr/visits/summary") {
        return { data: { data: { counts: { "2026-12-11": 1 }, total: 1 } } };
      }
      if (url === "/api/mr/visits/visit-chem-1") {
        return { data: { data: { visit: MOCK_VISITS[0] } } };
      }
      return {
        data: {
          data: {
            visits: MOCK_VISITS,
            total: 1,
            page: 1,
            limit: 20,
            areaCounts: [{ id: "Jubilee Hills", name: "Jubilee Hills", count: 1 }],
            subAreaCounts: [{ id: "Jubilee Hills", name: "Jubilee Hills", count: 1 }],
            territoryCounts: [{ id: "t-1", name: "Hyderabad West", count: 1 }],
            kpis: {
              totalCalls: 1,
              doctorCalls: 0,
              chemistCalls: 1,
              otherCalls: 0,
              avgCqs: 8.6,
              avgDurationMinutes: 14,
              totalDurationMinutes: 14,
              totalSampleUnits: 0,
              sampledCalls: 0,
              samplingCoveragePct: 0,
              totalSampleMrp: 0,
              totalSamplePtr: 0,
              totalBoxesPlaced: 4,
              counterStockCalls: 1,
              leadsGenerated: 0,
              followUpsScheduled: 1,
              followUpsDueTodayOrOverdue: 1,
              stockAuditedVisits: 1,
              stockAuditLines: 1,
              stockOutCount: 1,
              gpsVerifiedCalls: 1,
              photoVerifiedCalls: 0,
              topTherapies: [],
              topSampledProducts: [],
            },
          },
        },
      };
    });
  });

  it("renders executive KPI strip, manager rep scope selector, shelf audit chip, and Inspect vs Edit actions", async () => {
    render(<CallHistoryPage />);

    await waitFor(() => {
      expect(screen.getByText("Sri Sai Pharmacy")).toBeInTheDocument();
    });

    expect(screen.getByText("Viewing all 2 MRs")).toBeInTheDocument();
    expect(screen.getByLabelText("Filter by MR")).toBeInTheDocument();
    expect(screen.getByText("1 Shelf Audited")).toBeInTheDocument();
    expect(screen.getByText(/1 Stock-Out/)).toBeInTheDocument();
    expect(screen.getByText("POSITIVE")).toBeInTheDocument();
    expect(screen.getByText("DL DL-TS-441")).toBeInTheDocument();

    // Clicking Inspect opens VisitDetailModal without opening Edit
    fireEvent.click(screen.getByRole("button", { name: /Inspect/i }));
    await waitFor(() => {
      expect(screen.getByText("Call Details & Audit Dossier")).toBeInTheDocument();
      expect(screen.getByText("Chemist Leftover Medicine Audit")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByRole("button", { name: "Close call details" }));

    // Clicking Edit opens Edit Call Record modal with Receptiveness & Follow-Up fields
    fireEvent.click(screen.getByRole("button", { name: /^Edit$/i }));
    expect(screen.getByText("Edit Call Record")).toBeInTheDocument();
    expect(screen.getByDisplayValue("Leftover Check & Stockist Push")).toBeInTheDocument();
    expect(screen.getByDisplayValue("POSITIVE")).toBeInTheDocument();
    expect(screen.getByDisplayValue("2026-12-10")).toBeInTheDocument();
  });

  it("sends entityType, MR filter, and export format parameters cleanly to /api/mr/visits", async () => {
    render(<CallHistoryPage />);

    await waitFor(() => {
      expect(screen.getByText("Sri Sai Pharmacy")).toBeInTheDocument();
    });

    fireEvent.click(screen.getByRole("button", { name: /Chemists/i }));
    await waitFor(() => {
      expect(mockedGet).toHaveBeenCalledWith(
        "/api/mr/visits",
        expect.objectContaining({
          params: expect.objectContaining({ entityType: "CHEMIST" }),
        })
      );
    });

    fireEvent.change(screen.getByLabelText("Filter by MR"), { target: { value: "emp-1" } });
    await waitFor(() => {
      expect(mockedGet).toHaveBeenCalledWith(
        "/api/mr/visits",
        expect.objectContaining({
          params: expect.objectContaining({ employeeId: "emp-1" }),
        })
      );
    });

    // Trigger Watermarked Excel Export
    fireEvent.click(screen.getByRole("button", { name: /Export/i }));
    expect(screen.getByText("Watermarked Downloads")).toBeInTheDocument();
  });
});
