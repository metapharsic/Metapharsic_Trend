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

    // Open chronological timeline drawer
    fireEvent.click(screen.getByText("Sri Sai Pharmacy"));
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText("Counted: 2 left")).toBeInTheDocument();
    expect(within(dialog).getByText("INV-001")).toBeInTheDocument();

    // Filter timeline inside drawer
    const timelineFilter = within(dialog).getByPlaceholderText("Filter invoices or MR audits…");
    fireEvent.change(timelineFilter, { target: { value: "INV-001" } });
    expect(within(dialog).queryByText("Counted: 2 left")).not.toBeInTheDocument();
    expect(within(dialog).getByText("INV-001")).toBeInTheDocument();
  });
});
