/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ChemistMovementTracker } from "../components/admin/chemist-movement-tracker";
import { apiClient } from "../lib/api-client";

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

describe("Admin ChemistMovementTracker UI", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("displays Admin-Only Restricted screen cleanly when API returns 403", async () => {
    mockedGet.mockRejectedValueOnce({ response: { status: 403 } });
    render(<ChemistMovementTracker />);
    expect(await screen.findByText(/Admin-Only Access Restricted/i)).toBeInTheDocument();
  });

  it("renders item progress, tabs, and opens chronological movement drawer with timeline filter", async () => {
    mockedGet.mockResolvedValue({
      data: {
        data: {
          overview: {
            generatedAt: "2026-12-10T00:00:00Z",
            kpis: {
              totalInvoicedPairs: 1,
              auditedPairs: 1,
              unauditedPairs: 0,
              auditCoveragePct: 100,
              totalChemistsInvoiced: 1,
              totalSuppliedUnits: 20,
              totalMovedUnits: 18,
              totalLatestLeftoverUnits: 2,
              overallSellThroughPct: 90,
              stockOutReorderCount: 0,
              lowStockCount: 1,
              discrepancyCount: 0,
              totalInvoicedValue: 2000,
            },
            recentAudits: [
              {
                auditId: "a-9",
                visitId: "v-9",
                chemistId: "c-9",
                chemistName: "MedPlus Pune",
                territoryName: "Pune North",
                productId: "p-9",
                productName: "CardioMax 10",
                sku: "CM-10",
                leftoverQty: 0,
                previousLeftoverQty: 5,
                totalSuppliedUnits: 15,
                movedUnits: 15,
                sellThroughPct: 100,
                movementStatus: "STOCK_OUT_REORDER",
                mrName: "Rohit",
                notes: "Just audited shelf empty",
                recordedAt: "2026-12-10T08:00:00Z",
              },
            ],
            items: [
              {
                key: "c-1::p-1",
                chemistId: "c-1",
                chemistName: "Sri Sai Pharmacy",
                chemistArea: "Madhapur",
                territoryId: "t-1",
                territoryName: "Hyderabad West",
                region: "South",
                productId: "p-1",
                productName: "CardioMax 10mg",
                sku: "CM-10",
                packSize: "10s",
                invoiceCount: 1,
                totalInvoicedBilled: 20,
                totalInvoicedFree: 0,
                totalSuppliedUnits: 20,
                invoicedToLatestAuditUnits: 20,
                invoicedAfterLatestAuditUnits: 0,
                netInvoicedValue: 2000,
                firstInvoiceDate: "2026-12-01T10:00:00Z",
                lastInvoiceDate: "2026-12-01T10:00:00Z",
                lastInvoiceNo: "INV-001",
                auditsCount: 1,
                latestAuditId: "a-1",
                latestVisitId: "v-1",
                latestAuditedAt: "2026-12-09T10:00:00Z",
                latestAuditedByMr: "Aarav Reddy",
                latestNotes: "2 strips left on shelf",
                previousLeftoverQty: null,
                latestLeftoverQty: 2,
                estimatedShelfUnits: 2,
                cumulativeMovedUnits: 18,
                recentMovedUnits: 18,
                dailyMoveRate: 2.25,
                estimatedDaysLeft: 1,
                sellThroughPct: 90,
                movementStatus: "LOW_STOCK",
                timeline: [
                  {
                    type: "AUDIT",
                    timestamp: "2026-12-09T10:00:00Z",
                    refLabel: "Counted: 2 left",
                    actorName: "Aarav Reddy",
                    leftoverQty: 2,
                    movedSincePrev: 18,
                    notes: "2 strips left on shelf",
                  },
                  {
                    type: "INVOICE",
                    timestamp: "2026-12-01T10:00:00Z",
                    refLabel: "INV-001",
                    actorName: "Invoice Dispatch",
                    invoicedUnits: 20,
                    freeUnits: 0,
                    netValue: 2000,
                  },
                ],
              },
            ],
            byChemist: [
              {
                chemistId: "c-1",
                chemistName: "Sri Sai Pharmacy",
                chemistArea: "Madhapur",
                territoryName: "Hyderabad West",
                region: "South",
                totalInvoicedSkus: 1,
                auditedSkusCount: 1,
                unauditedSkusCount: 0,
                totalSuppliedUnits: 20,
                totalMovedUnits: 18,
                totalLatestLeftoverUnits: 2,
                overallSellThroughPct: 90,
                stockOutSkusCount: 0,
                lowStockSkusCount: 1,
                discrepancySkusCount: 0,
                netInvoicedValue: 2000,
                lastInvoiceDate: "2026-12-01T10:00:00Z",
                lastAuditedAt: "2026-12-09T10:00:00Z",
                lastAuditedByMr: "Aarav Reddy",
              },
            ],
            byProduct: [
              {
                productId: "p-1",
                productName: "CardioMax 10mg",
                sku: "CM-10",
                packSize: "10s",
                invoicedChemistsCount: 1,
                auditedChemistsCount: 1,
                totalSuppliedUnits: 20,
                totalMovedUnits: 18,
                totalLatestLeftoverUnits: 2,
                overallSellThroughPct: 90,
                stockOutChemistsCount: 0,
                lowStockChemistsCount: 1,
                netInvoicedValue: 2000,
              },
            ],
          },
          filteredItems: [
            {
              key: "c-1::p-1",
              chemistId: "c-1",
              chemistName: "Sri Sai Pharmacy",
              chemistArea: "Madhapur",
              territoryId: "t-1",
              territoryName: "Hyderabad West",
              region: "South",
              productId: "p-1",
              productName: "CardioMax 10mg",
              sku: "CM-10",
              packSize: "10s",
              invoiceCount: 1,
              totalInvoicedBilled: 20,
              totalInvoicedFree: 0,
              totalSuppliedUnits: 20,
              invoicedToLatestAuditUnits: 20,
              invoicedAfterLatestAuditUnits: 0,
              netInvoicedValue: 2000,
              firstInvoiceDate: "2026-12-01T10:00:00Z",
              lastInvoiceDate: "2026-12-01T10:00:00Z",
              lastInvoiceNo: "INV-001",
              auditsCount: 1,
              latestAuditId: "a-1",
              latestVisitId: "v-1",
              latestAuditedAt: "2026-12-09T10:00:00Z",
              latestAuditedByMr: "Aarav Reddy",
              latestNotes: "2 strips left on shelf",
              previousLeftoverQty: null,
              latestLeftoverQty: 2,
              estimatedShelfUnits: 2,
              cumulativeMovedUnits: 18,
              recentMovedUnits: 18,
              dailyMoveRate: 2.25,
              estimatedDaysLeft: 1,
              sellThroughPct: 90,
              movementStatus: "LOW_STOCK",
              timeline: [
                {
                  type: "AUDIT",
                  timestamp: "2026-12-09T10:00:00Z",
                  refLabel: "Counted: 2 left",
                  actorName: "Aarav Reddy",
                  leftoverQty: 2,
                  movedSincePrev: 18,
                  notes: "2 strips left on shelf",
                },
                {
                  type: "INVOICE",
                  timestamp: "2026-12-01T10:00:00Z",
                  refLabel: "INV-001",
                  actorName: "Invoice Dispatch",
                  invoicedUnits: 20,
                  freeUnits: 0,
                  netValue: 2000,
                },
              ],
            },
          ],
          filterOptions: { territories: [], chemists: [], products: [] },
        },
      },
    });

    render(<ChemistMovementTracker />);
    expect(await screen.findByText("Sri Sai Pharmacy")).toBeInTheDocument();
    expect(screen.getByText("90% moved")).toBeInTheDocument();
    const inspectBtn = screen.getByRole("button", { name: /Inspect Sri Sai Pharmacy/i });
    expect(inspectBtn).toBeInTheDocument();

    // Open Entity Inspection Drawer via Inspect button
    fireEvent.click(inspectBtn);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Invoiced Medicines at Sri Sai Pharmacy/i)).toBeInTheDocument();
    expect(within(dialog).getByText("Counted: 2 left")).toBeInTheDocument();
    expect(within(dialog).getByText("INV-001")).toBeInTheDocument();

    // Filter timeline inside drawer
    const timelineFilter = within(dialog).getByPlaceholderText("Filter invoices or MR audits…");
    fireEvent.change(timelineFilter, { target: { value: "INV-001" } });
    expect(within(dialog).queryByText("Counted: 2 left")).not.toBeInTheDocument();
    expect(within(dialog).getByText("INV-001")).toBeInTheDocument();
  });

  it("renders Admin Executive Decision Brief, triage cards, Priority Actions tab, and Territory scorecard", async () => {
    mockedGet.mockResolvedValue({
      data: {
        data: {
          overview: {
            generatedAt: "2026-12-10T00:00:00Z",
            kpis: {
              totalInvoicedPairs: 2,
              auditedPairs: 2,
              unauditedPairs: 0,
              auditCoveragePct: 100,
              totalChemistsInvoiced: 2,
              totalSuppliedUnits: 30,
              totalMovedUnits: 25,
              totalLatestLeftoverUnits: 5,
              overallSellThroughPct: 83.3,
              stockOutReorderCount: 1,
              lowStockCount: 1,
              discrepancyCount: 0,
              totalInvoicedValue: 3000,
              estimatedMovedValueTotal: 2500,
              estimatedLeftoverValueTotal: 500,
              slowMovingCount: 0,
              staleAuditCount: 0,
              suggestedTotalReorderUnits: 45,
            },
            insights: {
              slowMovingCapitalValue: 0,
              oldestUnauditedDays: 0,
              topTerritoryName: "Pune North",
              laggingAuditTerritoryName: null,
              headlineBullets: [
                "2/2 invoiced pairs audited (100% coverage); ₹2.5K realized movement vs ₹500 sitting in chemist stock.",
              ],
            },
            recentAudits: [
              {
                auditId: "a-9",
                visitId: "v-9",
                chemistId: "c-9",
                chemistName: "MedPlus Pune",
                territoryName: "Pune North",
                productId: "p-9",
                productName: "CardioMax 10",
                sku: "CM-10",
                leftoverQty: 0,
                previousLeftoverQty: 5,
                totalSuppliedUnits: 15,
                movedUnits: 15,
                sellThroughPct: 100,
                movementStatus: "STOCK_OUT_REORDER",
                mrName: "Rohit",
                notes: "Just audited shelf empty",
                recordedAt: "2026-12-10T08:00:00Z",
              },
            ],
            items: [
              {
                key: "c-9::p-9",
                chemistId: "c-9",
                chemistName: "MedPlus Pune",
                chemistArea: "Kothrud",
                territoryId: "t-9",
                territoryName: "Pune North",
                region: "West",
                productId: "p-9",
                productName: "CardioMax 10",
                sku: "CM-10",
                packSize: "10s",
                invoiceCount: 1,
                totalInvoicedBilled: 15,
                totalInvoicedFree: 0,
                totalSuppliedUnits: 15,
                invoicedToLatestAuditUnits: 15,
                invoicedAfterLatestAuditUnits: 0,
                netInvoicedValue: 1500,
                estimatedMovedValue: 1500,
                estimatedLeftoverValue: 0,
                firstInvoiceDate: "2026-12-01T10:00:00Z",
                lastInvoiceDate: "2026-12-01T10:00:00Z",
                lastInvoiceNo: "INV-900",
                auditsCount: 1,
                latestAuditId: "a-9",
                latestVisitId: "v-9",
                latestAuditedAt: "2026-12-09T10:00:00Z",
                latestAuditedByMr: "Rohit",
                latestNotes: "Stock empty",
                previousLeftoverQty: null,
                latestLeftoverQty: 0,
                estimatedShelfUnits: 0,
                cumulativeMovedUnits: 15,
                recentMovedUnits: 15,
                dailyMoveRate: 1.88,
                estimatedDaysLeft: 0,
                suggestedReorderQty: 57,
                sellThroughPct: 100,
                movementStatus: "STOCK_OUT_REORDER",
                priorityReason: "0 shelf units remaining — suggest reordering ~57 units.",
                timeline: [],
              },
            ],
            byChemist: [],
            byProduct: [],
            byTerritory: [
              {
                territoryId: "t-9",
                territoryName: "Pune North",
                region: "West",
                chemistsCount: 2,
                invoicedPairsCount: 2,
                auditedPairsCount: 2,
                unauditedPairsCount: 0,
                auditCoveragePct: 100,
                totalSuppliedUnits: 30,
                totalMovedUnits: 25,
                totalLatestLeftoverUnits: 5,
                overallSellThroughPct: 83.3,
                netInvoicedValue: 3000,
                estimatedMovedValue: 2500,
                estimatedLeftoverValue: 500,
                stockOutReorderCount: 1,
                lowStockCount: 1,
                slowMovingCount: 0,
                discrepancyCount: 0,
              },
            ],
          },
          filteredItems: [],
          filterOptions: { territories: [], chemists: [], products: [] },
        },
      },
    });

    render(<ChemistMovementTracker />);
    expect(await screen.findByText(/Admin Executive Analysis Brief/i)).toBeInTheDocument();
    expect(screen.getByText(/Top Velocity: Pune North/i)).toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: /Sort movement rows/i })).toHaveValue("LATEST_UPDATE");

    fireEvent.click(screen.getByRole("button", { name: /Priority Actions/i }));
    expect(await screen.findByText(/Immediate Refill \/ Reorder Queue/i)).toBeInTheDocument();
    expect(screen.getByText(/\+57 units/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /By Territory/i }));
    expect(await screen.findByText("Pune North")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Latest MR Updates/i }));
    expect(await screen.findByText("Just audited shelf empty")).toBeInTheDocument();
  });

  it("merges multiple medicines under one Chemist row and inspects all SKUs cleanly inside Entity Inspector", async () => {
    const sku1 = {
      key: "c-multi::p-1",
      chemistId: "c-multi",
      chemistName: "Kaveri Wellness Chemist",
      chemistArea: "Banjara Hills",
      territoryId: "t-1",
      territoryName: "Central Zone",
      region: "South",
      productId: "p-1",
      productName: "CardioMax 10",
      sku: "CM-10",
      packSize: "10s",
      invoiceCount: 1,
      totalInvoicedBilled: 20,
      totalInvoicedFree: 0,
      totalSuppliedUnits: 20,
      invoicedToLatestAuditUnits: 20,
      invoicedAfterLatestAuditUnits: 0,
      netInvoicedValue: 2000,
      estimatedMovedValue: 1800,
      estimatedLeftoverValue: 200,
      firstInvoiceDate: "2026-12-01T10:00:00Z",
      lastInvoiceDate: "2026-12-01T10:00:00Z",
      lastInvoiceNo: "INV-101",
      auditsCount: 1,
      latestAuditId: "a-1",
      latestVisitId: "v-1",
      latestAuditedAt: "2026-12-11T07:30:00Z",
      latestAuditedByMr: "Aarav Reddy",
      latestNotes: "2 left",
      previousLeftoverQty: null,
      latestLeftoverQty: 2,
      estimatedShelfUnits: 2,
      cumulativeMovedUnits: 18,
      recentMovedUnits: 18,
      dailyMoveRate: 2.0,
      estimatedDaysLeft: 1,
      suggestedReorderQty: 58,
      sellThroughPct: 90,
      movementStatus: "LOW_STOCK",
      priorityReason: "Low cover",
      timeline: [
        {
          type: "AUDIT",
          timestamp: "2026-12-11T07:30:00Z",
          refLabel: "Counted: 2 left",
          actorName: "Aarav Reddy",
          leftoverQty: 2,
          movedSincePrev: 18,
        },
      ],
    };
    const sku2 = {
      ...sku1,
      key: "c-multi::p-2",
      productId: "p-2",
      productName: "GlucoSafe 500",
      sku: "GS-500",
      lastInvoiceNo: "INV-102",
      latestAuditId: "a-2",
      latestAuditedAt: "2026-12-10T07:30:00Z",
      latestLeftoverQty: 0,
      estimatedShelfUnits: 0,
      cumulativeMovedUnits: 20,
      sellThroughPct: 100,
      movementStatus: "STOCK_OUT_REORDER",
      timeline: [
        {
          type: "AUDIT",
          timestamp: "2026-12-10T07:30:00Z",
          refLabel: "Counted: 0 left",
          actorName: "Aarav Reddy",
          leftoverQty: 0,
          movedSincePrev: 20,
        },
      ],
    };

    mockedGet.mockResolvedValue({
      data: {
        data: {
          overview: {
            generatedAt: "2026-12-11T08:00:00Z",
            kpis: {
              totalInvoicedPairs: 2,
              auditedPairs: 2,
              unauditedPairs: 0,
              auditCoveragePct: 100,
              totalChemistsInvoiced: 1,
              totalSuppliedUnits: 40,
              totalMovedUnits: 38,
              totalLatestLeftoverUnits: 2,
              overallSellThroughPct: 95,
              stockOutReorderCount: 1,
              lowStockCount: 1,
              discrepancyCount: 0,
              totalInvoicedValue: 4000,
              estimatedMovedValueTotal: 3800,
              estimatedLeftoverValueTotal: 200,
              suggestedTotalReorderUnits: 110,
            },
            items: [sku1, sku2],
            byChemist: [],
            byProduct: [],
            byTerritory: [],
          },
          filteredItems: [sku1, sku2],
          filterOptions: { territories: [], chemists: [], products: [] },
        },
      },
    });

    render(<ChemistMovementTracker />);
    // Merged: 1 single Inspect button & 1 Chemist row for Kaveri Wellness Chemist (covering 2/2 SKUs)
    const inspectBtns = await screen.findAllByRole("button", { name: /Inspect Kaveri Wellness Chemist/i });
    expect(inspectBtns).toHaveLength(1);
    expect(screen.getAllByText("2/2").length).toBeGreaterThanOrEqual(2);

    // Clicking Inspect opens Drawer listing BOTH medicines and switches live timeline ledger cleanly
    fireEvent.click(inspectBtns[0]);
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/Invoiced Medicines at Kaveri Wellness Chemist \(2\/2\)/i)).toBeInTheDocument();
    expect(within(dialog).getByText("Counted: 2 left")).toBeInTheDocument();

    fireEvent.click(within(dialog).getByRole("button", { name: /GlucoSafe 500/i }));
    expect(within(dialog).getByText("Counted: 0 left")).toBeInTheDocument();
  });
});
