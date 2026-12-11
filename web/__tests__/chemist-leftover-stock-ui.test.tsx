/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen } from "@testing-library/react";
import { ChemistLeftoverStockCard } from "../components/mr/chemist-leftover-stock-card";
import { VisitDetailModal } from "../components/mr/visit-detail-modal";
import { apiClient } from "../lib/api-client";
import type { InvoicedChemistStockContext } from "../lib/chemist-stock";

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

function buildContext(count = 2): InvoicedChemistStockContext {
  const items = Array.from({ length: count }, (_, idx) => ({
    productId: `prod-${idx + 1}`,
    productName: idx === 0 ? "CardioMax 10mg" : idx === 1 ? "GlucoSafe 500" : `Medicine SKU ${idx + 1}`,
    sku: `SKU-${idx + 1}`,
    packSize: "1x10",
    totalInvoicedBilledQty: 20 + idx,
    totalInvoicedFreeQty: 2,
    totalInvoicedUnits: 22 + idx,
    invoiceCount: 1,
    lastInvoiceNo: `INV-2026-00${idx + 1}`,
    lastInvoiceDate: "2026-12-05T10:00:00.000Z",
    lastBatchNo: `B-${idx + 1}`,
    lastExpDate: "2028-05-01",
    previousLeftoverQty: idx === 0 ? 6 : null,
    previousCountedAt: idx === 0 ? "2026-12-01T10:00:00.000Z" : null,
    invoicedSinceLastAudit: 10,
  }));

  return {
    chemistId: "chem-1",
    chemistName: "Sri Sai Pharmacy",
    hasInvoices: count > 0,
    requiresLeftoverCount: count > 0,
    invoiceCount: count > 0 ? 2 : 0,
    latestInvoiceNo: count > 0 ? "INV-2026-002" : null,
    latestInvoiceDate: count > 0 ? "2026-12-05T10:00:00.000Z" : null,
    items,
  };
}

describe("Chemist Leftover Stock Audit UI & Visit Detail Modal", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("shows non-compulsory info banner when chemist has zero invoices", () => {
    render(
      <ChemistLeftoverStockCard
        context={buildContext(0)}
        loading={false}
        loadError={null}
        countsByProduct={{}}
        notesByProduct={{}}
        showMissingHighlight={false}
        onChangeCount={jest.fn()}
        onChangeNotes={jest.fn()}
        onRetryLoad={jest.fn()}
      />
    );

    expect(screen.getByTestId("uninvoiced-chemist-stock-notice")).toBeInTheDocument();
    expect(screen.queryByTestId("chemist-leftover-stock-card")).not.toBeInTheDocument();
  });

  it("renders compulsory invoiced medicine inputs, ScrollSearchBar filter, and 0 Left quick button", () => {
    const onChangeCount = jest.fn();
    render(
      <ChemistLeftoverStockCard
        context={buildContext(4)}
        loading={false}
        loadError={null}
        countsByProduct={{ "prod-1": "12" }}
        notesByProduct={{}}
        showMissingHighlight={true}
        onChangeCount={onChangeCount}
        onChangeNotes={jest.fn()}
        onRetryLoad={jest.fn()}
      />
    );

    expect(screen.getByTestId("chemist-leftover-stock-card")).toBeInTheDocument();
    expect(screen.getByText(/1 \/ 4 counted/i)).toBeInTheDocument();
    expect(screen.getByText("CardioMax 10mg")).toBeInTheDocument();
    expect(screen.getByText("GlucoSafe 500")).toBeInTheDocument();

    // Filter with ScrollSearchBar (>3 items)
    const searchInput = screen.getByPlaceholderText("Filter invoiced medicines or SKU…");
    fireEvent.change(searchInput, { target: { value: "GlucoSafe" } });
    expect(screen.getByText("GlucoSafe 500")).toBeInTheDocument();
    expect(screen.queryByText("CardioMax 10mg")).not.toBeInTheDocument();

    // Quick "0 Left" button records exact 0 count
    fireEvent.click(screen.getByRole("button", { name: "0 Left" }));
    expect(onChangeCount).toHaveBeenCalledWith("prod-2", "0");

    // Live quantity check renders both Quantity OK (for prod-1 count=12 vs max 16) and warning when > max
    fireEvent.change(searchInput, { target: { value: "" } });
    expect(screen.getByText(/Quantity OK/i)).toBeInTheDocument();
  });

  it("flags leftover quantity exceeding expected shelf ceiling with verification prompt", () => {
    render(
      <ChemistLeftoverStockCard
        context={buildContext(1)}
        loading={false}
        loadError={null}
        countsByProduct={{ "prod-1": "40" }}
        notesByProduct={{}}
        showMissingHighlight={true}
        onChangeCount={jest.fn()}
        onChangeNotes={jest.fn()}
        onRetryLoad={jest.fn()}
      />
    );

    expect(screen.getByText(/exceeds expected shelf max 16/i)).toBeInTheDocument();
    expect(
      screen.getByPlaceholderText(/Verification reason required/i)
    ).toBeInTheDocument();
  });

  it("renders audited leftover medicine table inside VisitDetailModal", async () => {
    mockedGet.mockResolvedValueOnce({
      data: {
        data: {
          visit: {
            id: "v-1",
            createdAt: "2026-12-09T10:00:00Z",
            purpose: "Order collection",
            feedback: "Checked shelf",
            latitude: 17.44,
            longitude: 78.48,
            locationUnavailable: false,
            startedAt: null,
            startLatitude: null,
            startLongitude: null,
            endedAt: null,
            durationMinutes: 10,
            boxesPlaced: 2,
            photoUrl: null,
            doctor: null,
            chemist: { id: "chem-1", name: "Sri Sai Pharmacy", address: "Hyderabad" },
            lead: null,
            samples: [],
            stockAudits: [
              {
                id: "aud-1",
                leftoverQty: 7,
                invoicedQtyToDate: 33,
                previousLeftoverQty: 12,
                notes: "Near expiry 1 strip",
                product: { id: "prod-1", name: "CardioMax 10mg", sku: "CM-10", packSize: "1x10" },
              },
            ],
          },
        },
      },
    });

    render(<VisitDetailModal visitId="v-1" onClose={jest.fn()} />);
    expect(await screen.findByText("Chemist Leftover Medicine Audit")).toBeInTheDocument();
    expect(screen.getByText("CardioMax 10mg")).toBeInTheDocument();
    expect(screen.getByText("Near expiry 1 strip")).toBeInTheDocument();
    expect(screen.getByText("33")).toBeInTheDocument();
    expect(screen.getByText("7")).toBeInTheDocument();
  });
});
