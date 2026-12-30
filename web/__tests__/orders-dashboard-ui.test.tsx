/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import OrdersDashboard from "../app/(dashboard)/orders/page";
import { apiClient } from "../lib/api-client";

jest.mock("next/link", () => {
  return function MockLink({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: any;
  }) {
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  };
});

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock("../components/edit-invoice-modal", () => ({
  EditInvoiceModal: () => <div data-testid="edit-invoice-modal" />,
}));

jest.mock("../components/prescribed-doctor-picker", () => ({
  PrescribedDoctorPicker: () => <div data-testid="prescribed-doctor-picker" />,
}));

jest.mock("../components/orders/invoicing-charts", () => ({
  InvoicingCharts: () => <div data-testid="invoicing-charts" />,
}));

jest.mock("../lib/orders-excel-export", () => ({
  downloadOrdersInvoicingExcel: jest.fn().mockResolvedValue(undefined),
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;

function makeAdminJwt(): string {
  const header = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = btoa(JSON.stringify({ sub: "user-admin-1", role: "ADMIN" }));
  return `${header}.${payload}.sig`;
}

const sampleOrdersResponse = {
  orders: [
    {
      id: "ord-11112222",
      status: "PENDING",
      createdAt: "2026-11-25T09:00:00.000Z",
      chemist: {
        id: "chem-1",
        name: "Apollo Pharmacy",
        subArea: "Banjara Hills",
        beatName: "Beat Alpha",
        territory: { id: "ter-1", name: "Hyderabad South" },
      },
      doctor: { id: "doc-1", fullName: "Dr. Meera Nair", primarySpecialty: "Cardiology" },
      employee: { id: "emp-1", firstName: "Abdul", lastName: "Mannan" },
      distributor: { id: "dist-1", name: "MedLife Distributors" },
      items: [
        {
          id: "oi-1",
          quantity: 10,
          freeQty: 2,
          price: "120",
          discountPct: 5,
          gstPct: 12,
          batchNo: "B-204",
          expDate: "2027-08-01",
          product: { id: "prod-1", name: "CardioCare 10mg", sku: "CC-10" },
        },
      ],
      invoice: { id: "inv-1", invoiceNo: "INV-202611-1111", amount: "1200", grandTotal: "1344", paid: false },
      chemistOutstanding: 3500,
    },
  ],
  pagination: { page: 1, limit: 20, total: 1, totalPages: 1 },
  statusCounts: { PENDING: 1, CONFIRMED: 2, SHIPPED: 0, DELIVERED: 3, CANCELLED: 0 },
};

const sampleInvoicesResponse = {
  invoices: [
    {
      id: "inv-1",
      orderId: "ord-11112222",
      invoiceNo: "INV-202611-1111",
      amount: "1200",
      grandTotal: "1344",
      paid: false,
      createdAt: "2026-11-25T09:00:00.000Z",
      order: {
        id: "ord-11112222",
        status: "PENDING",
        chemist: {
          id: "chem-1",
          name: "Apollo Pharmacy",
          subArea: "Banjara Hills",
          beatName: "Beat Alpha",
          territory: { id: "ter-1", name: "Hyderabad South" },
        },
        distributor: { id: "dist-1", name: "MedLife Distributors" },
        doctor: { id: "doc-1", fullName: "Dr. Meera Nair", primarySpecialty: "Cardiology" },
        employee: { id: "emp-1", firstName: "Abdul", lastName: "Mannan", user: { role: "MR" } },
        items: [],
      },
      revenue: 1200,
      cost: 800,
      profitAmount: 400,
      profitPct: 33.3,
      profitItems: [
        {
          id: "oi-1",
          productId: "prod-1",
          productName: "CardioCare 10mg",
          inventoryScope: "COMPANY",
          quantity: 10,
          freeQty: 2,
          billedPrice: 120,
          costBasis: 66.67,
          costBasisSource: "purchaseRate",
          lineRevenue: 1200,
          lineCost: 800,
          lineProfit: 400,
          lineProfitPct: 33.3,
        },
      ],
    },
  ],
  pagination: { page: 1, limit: 20, total: 25, totalPages: 2 },
  totals: {
    revenue: 42000,
    cost: 28000,
    profitAmount: 14000,
    profitPct: 33.3,
    purchaseProfitAmount: 14000,
    purchaseCostComplete: true,
    companyRevenue: 30000,
    companyCost: 20000,
    companyProfitAmount: 10000,
    companyProfitPct: 33.3,
    pcdRevenue: 12000,
    pcdCost: 8000,
    pcdProfitAmount: 4000,
    pcdProfitPct: 33.3,
  },
};

const sampleSummaryResponse = {
  summary: {
    totalInvoicedAmount: 42000,
    totalInvoicesCount: 25,
    totalPaidAmount: 26000,
    totalUnpaidAmount: 16000,
    collectionRatePct: 61.9,
    totalPendingOrdersCount: 1,
    totalPendingOrdersAmount: 5400,
    cadence: "ALL",
  },
  agingSummary: {
    current0To15Count: 3,
    current0To15Amount: 7000,
    aging16To30Count: 1,
    aging16To30Amount: 4000,
    overdue30PlusCount: 2,
    overdue30PlusAmount: 5000,
  },
  cadenceBreakdowns: [
    {
      bucketKey: "2026-11",
      bucketLabel: "November 2026",
      invoicedAmount: 42000,
      invoiceCount: 25,
      paidAmount: 26000,
      unpaidAmount: 16000,
      pendingOrdersCount: 1,
      pendingOrdersAmount: 5400,
    },
  ],
  areaBreakdowns: [
    {
      territoryId: "ter-1",
      territoryName: "Hyderabad South",
      subArea: "Banjara Hills",
      totalInvoiced: 42000,
      invoiceCount: 25,
      paidAmount: 26000,
      unpaidAmount: 16000,
      pendingOrdersCount: 1,
      pendingOrdersAmount: 5400,
    },
  ],
  personBreakdowns: [
    {
      employeeId: "emp-1",
      employeeName: "Abdul Mannan",
      role: "MR",
      totalInvoiced: 42000,
      invoiceCount: 25,
      paidAmount: 26000,
      unpaidAmount: 16000,
      pendingOrdersCount: 1,
      pendingOrdersAmount: 5400,
    },
  ],
  uninvoicedOrders: [
    {
      id: "ord-unbilled-1",
      orderDate: "2026-11-25T07:00:00.000Z",
      amount: 5400,
      chemistName: "MedPlus Chemist",
      doctorName: "Dr. Arvind Kumar",
      territoryName: "Hyderabad South",
      subArea: "Jubilee Hills",
      employeeName: "Abdul Mannan",
      itemsCount: 3,
    },
  ],
};

describe("Orders & Invoicing Central UI", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.localStorage.setItem("accessToken", makeAdminJwt());

    mockedGet.mockImplementation((url: string, config?: any) => {
      if (url === "/api/orders/secondary") {
        return Promise.resolve({ data: { data: sampleOrdersResponse } });
      }
      if (url === "/api/orders/ord-11112222") {
        return Promise.resolve({ data: { data: { order: sampleOrdersResponse.orders[0] } } });
      }
      if (url === "/api/invoices") {
        return Promise.resolve({ data: { data: sampleInvoicesResponse } });
      }
      if (url === "/api/invoices/summary") {
        return Promise.resolve({ data: { data: sampleSummaryResponse } });
      }
      if (url === "/api/orders/history") {
        return Promise.resolve({
          data: {
            data: {
              transactions: [
                {
                  id: "inv-1",
                  orderId: "ord-11112222",
                  type: "INVOICE",
                  date: "2026-11-25T09:00:00.000Z",
                  referenceNo: "INV-202611-1111",
                  partyName: "Apollo Pharmacy",
                  amount: 1200,
                  description: "Invoice Generated (Unpaid)",
                },
              ],
              pagination: { page: 1, limit: 30, total: 1, totalPages: 1 },
              totals: { ordersAmt: 1200, invoicedAmt: 1200, collectedAmt: 0 },
            },
          },
        });
      }
      if (url === "/api/orders/booking-context") {
        return Promise.resolve({
          data: {
            data: {
              activeSchemes: [
                { id: "sch-1", name: "Monsoon 10+1", productId: "prod-1", minQuantity: 10, discountPct: 10 },
              ],
              chemistCredit: config?.params?.chemistId
                ? {
                    chemistId: config.params.chemistId,
                    chemistName: "Apollo Pharmacy",
                    creditLimit: 50000,
                    outstanding: 12000,
                    availableHeadroom: 38000,
                    status: "OK",
                    unpaidInvoicesCount: 2,
                  }
                : null,
            },
          },
        });
      }
      if (url === "/api/manager/entities" || url === "/api/mr/entities") {
        return Promise.resolve({
          data: {
            data: {
              entities:
                config?.params?.type === "CHEMIST"
                  ? [{ id: "chem-1", name: "Apollo Pharmacy", territoryName: "Hyderabad South" }]
                  : [{ id: "dist-1", name: "MedLife Distributors" }],
            },
          },
        });
      }
      if (url === "/api/mr/territories") {
        return Promise.resolve({ data: { data: { territories: [] } } });
      }
      if (url === "/api/products") {
        if (config?.params?.scope === "PCD") {
          return Promise.resolve({
            data: {
              data: {
                products: [
                  {
                    id: "pcd-prod-1",
                    name: "UBICO-Q10",
                    sku: "UBICO-Q10",
                    inventoryScope: "PCD",
                    pcdRate: 162,
                    price: "162",
                    ptr: "190",
                    mrp: "237.50",
                    stockQty: 12,
                  },
                ],
              },
            },
          });
        }
        return Promise.resolve({
          data: {
            data: {
              products: [{ id: "prod-1", name: "CardioCare 10mg", sku: "CC-10", price: "120", ptr: "120", mrp: "160", stockQty: 50 }],
            },
          },
        });
      }
      return Promise.reject(new Error(`Unexpected GET ${url}`));
    });
  });

  it("supports server-filtered orders, inline SKU breakdown, slide-over drawer, and bulk status transitions", async () => {
    mockedPost.mockResolvedValueOnce({
      data: { data: { message: "Updated 1 order to CONFIRMED." } },
    });

    render(<OrdersDashboard />);

    expect(await screen.findByText("Orders & Invoicing Central")).toBeInTheDocument();
    expect((await screen.findAllByText("Apollo Pharmacy")).length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: /Unbilled Only/i })).not.toBeInTheDocument();

    // Expand inline SKUs
    fireEvent.click(screen.getAllByRole("button", { name: /Expand SKUs/i })[0]);
    expect((await screen.findAllByText("CardioCare 10mg")).length).toBeGreaterThan(0);

    // Open slide-over Inspector Drawer
    fireEvent.click(screen.getAllByTitle("Inspect Order & Dispatch Drawer")[0]);
    expect(await screen.findByText("Commercial Audit Inspector")).toBeInTheDocument();
    expect(await screen.findByText("Full Print View")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Close inspector drawer/i }));

    // Bulk status transition (use the bulk action bar button at index 0)
    fireEvent.click(screen.getAllByLabelText("Select order ord-11112222")[0]);
    fireEvent.click(screen.getAllByRole("button", { name: /^Mark CONFIRMED$/i })[0]);

    await waitFor(() =>
      expect(mockedPost).toHaveBeenCalledWith("/api/orders/bulk-status", {
        orderIds: ["ord-11112222"],
        status: "CONFIRMED",
      })
    );

    // Click Pending KPI card -> server status filter
    fireEvent.click(screen.getByRole("button", { name: /^Pending/i }));
    await waitFor(() =>
      expect(mockedGet).toHaveBeenCalledWith("/api/orders/secondary", {
        params: { page: 1, limit: 20, status: "PENDING" },
      })
    );
  });

  it("supports Invoicing Hub: QA selectors, aging, bulk print link, inline collection settlement, and timeline buckets", async () => {
    mockedPost.mockImplementation((url: string) => {
      if (url === "/api/mr/collections") {
        return Promise.resolve({ data: { data: { collection: { id: "col-1" } } } });
      }
      if (url === "/api/invoices/generate-batch") {
        return Promise.resolve({ data: { data: { message: "Generated 1 invoice successfully." } } });
      }
      return Promise.reject(new Error(`Unexpected POST ${url}`));
    });

    render(<OrdersDashboard />);
    expect(await screen.findByText("Orders & Invoicing Central")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Generated Invoices/i }));

    // Verify required QA testids + read-only profit banner + aging card
    expect(await screen.findByTestId("invoice-search-q")).toBeInTheDocument();
    expect(screen.getByTestId("invoice-search-customer")).toBeInTheDocument();
    expect(screen.getByTestId("invoice-search-paid")).toBeInTheDocument();
    expect(screen.getByTestId("invoice-total-profit")).toHaveTextContent("₹14,000");
    expect(screen.getByText(/30\+d Overdue \(2\)/i)).toBeInTheDocument();
    expect(screen.queryByText(/Batch Generator/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/Generate All .* Invoices/i)).not.toBeInTheDocument();

    // Toggle Charts
    fireEvent.click(screen.getByRole("button", { name: /Visual Analytics/i }));
    expect(await screen.findByTestId("invoicing-charts")).toBeInTheDocument();

    // Select invoice checkbox -> Bulk Print button appears
    fireEvent.click(screen.getByLabelText("Select invoice INV-202611-1111"));
    expect(screen.getByRole("link", { name: /Bulk Print \(1\)/i })).toHaveAttribute(
      "href",
      "/invoices/batch-print?ids=ord-11112222"
    );

    // Open inline Collect Payment Modal
    fireEvent.click(screen.getByTitle("Record Payment Collection"));
    expect(await screen.findByText("Record Payment Collection")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText(/UPI-431982/i), { target: { value: "UPI-9988" } });
    fireEvent.click(screen.getByRole("button", { name: /Confirm Collection/i }));

    await waitFor(() =>
      expect(mockedPost).toHaveBeenCalledWith(
        "/api/mr/collections",
        expect.objectContaining({
          chemistId: "chem-1",
          invoiceId: "inv-1",
          amount: 1344,
          refNumber: "UPI-9988",
        })
      )
    );

    // Test pagination Next on invoices tab
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(mockedGet).toHaveBeenCalledWith("/api/invoices", {
        params: expect.objectContaining({ page: 2, limit: 20 }),
      })
    );

    // Unbilled Queue tab removed safely without data changes
    expect(screen.queryByRole("button", { name: /Unbilled Queue/i })).not.toBeInTheDocument();
  });

  it("shows live chemist credit headroom and enforces orders.yaml validations in NewOrderModal", async () => {
    render(<OrdersDashboard />);
    expect(await screen.findByText("Orders & Invoicing Central")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /New Sale/i }));
    expect(await screen.findByText("Book Secondary Order")).toBeInTheDocument();

    // Validation check before chemist selected
    fireEvent.click(screen.getByRole("button", { name: /Book Order & Issue Tax Invoice/i }));
    expect(await screen.findByText("Select a chemist.")).toBeInTheDocument();

    // Select chemist -> shows live credit headroom
    fireEvent.focus(screen.getByPlaceholderText(/Search chemist name/i));
    const chemistMatches = await screen.findAllByText("Apollo Pharmacy", { selector: "p.text-sm" });
    fireEvent.click(chemistMatches[chemistMatches.length - 1]);
    expect(await screen.findByText(/Headroom: ₹38,000/i)).toBeInTheDocument();
  });

  it("loads paginated ledger history on Complete History tab", async () => {
    render(<OrdersDashboard />);
    expect(await screen.findByText("Orders & Invoicing Central")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Complete History/i }));
    await waitFor(() =>
      expect(mockedGet).toHaveBeenCalledWith("/api/orders/history", {
        params: expect.objectContaining({ page: 1, limit: 30 }),
      })
    );
    expect(await screen.findByText("INV-202611-1111")).toBeInTheDocument();
  });

  it("lets Admin select both Our Product & PCD medicines in one bill and view separate profit breakdowns", async () => {
    render(<OrdersDashboard />);
    expect(await screen.findByText("Orders & Invoicing Central")).toBeInTheDocument();

    // Admin sees 3 pool filters + separate Our Product & PCD Profit cards on Generated Invoices
    expect(screen.getByRole("button", { name: /All Bills \(Our \+ PCD\)/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Our Product Bills/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /PCD Bills/i })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Generated Invoices/i }));
    const compCard = await screen.findByTestId("company-profit-breakdown");
    const pcdCard = await screen.findByTestId("pcd-profit-breakdown");
    expect(compCard).toHaveTextContent("₹10,000");
    expect(pcdCard).toHaveTextContent("₹4,000");

    // Open Book Secondary Order -> loads both COMPANY & PCD products for per-item selection in one bill
    fireEvent.click(screen.getByRole("button", { name: /New Sale/i }));
    expect(await screen.findByText("Book Secondary Order")).toBeInTheDocument();
    await waitFor(() =>
      expect(mockedGet).toHaveBeenCalledWith("/api/products", {
        params: { scope: "PCD", limit: 500 },
      })
    );
    expect(await screen.findByText(/\[OUR\] CardioCare 10mg/i)).toBeInTheDocument();
    expect(await screen.findByText(/\[PCD\] UBICO-Q10/i)).toBeInTheDocument();

    // Per-row Our Product / PCD toggles work on the item row, and PCD uses PTR (₹190) rather than pcdRate (₹162)
    expect(screen.getByRole("button", { name: /Our Product \(1\)/i })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /PCD \(1\)/i }));
    expect(await screen.findByText(/\[PCD\] UBICO-Q10 .*₹190/i)).toBeInTheDocument();
    expect(screen.queryByText(/₹162/)).not.toBeInTheDocument();

    // Switch top filter to PCD Bills
    fireEvent.click(screen.getByRole("button", { name: /PCD Bills/i }));
    await waitFor(() =>
      expect(mockedGet).toHaveBeenCalledWith("/api/orders/secondary", {
        params: expect.objectContaining({ page: 1, limit: 20, scope: "PCD" }),
      })
    );
  });

  it("lets an MR with 0 territories book an order via booking-context distributors, /api/mr/entities chemists, and ?chemistId= deep link", async () => {
    const mrHeader = btoa(JSON.stringify({ alg: "HS256", typ: "JWT" }));
    const mrPayload = btoa(JSON.stringify({ sub: "user-mr-1", role: "MR" }));
    window.localStorage.setItem("accessToken", `${mrHeader}.${mrPayload}.sig`);
    window.history.pushState({}, "", "/orders?chemistId=chem-1");

    mockedGet.mockImplementation((url: string, config?: any) => {
      if (url === "/api/orders/secondary") {
        return Promise.resolve({ data: { data: sampleOrdersResponse } });
      }
      if (url === "/api/invoices") {
        return Promise.resolve({ data: { data: sampleInvoicesResponse } });
      }
      if (url === "/api/invoices/summary") {
        return Promise.resolve({ data: { data: sampleSummaryResponse } });
      }
      if (url === "/api/mr/territories") {
        return Promise.resolve({ data: { data: { territories: [], assignedTerritories: [] } } });
      }
      if (url === "/api/mr/entities") {
        return Promise.resolve({
          data: {
            data: {
              entities: [
                { id: "chem-1", name: "Apollo Pharmacy", address: "Banjara Hills", territoryId: "ter-1", territoryName: "Hyderabad South" },
              ],
            },
          },
        });
      }
      if (url === "/api/manager/entities") {
        // Simulates 0-territory MR getting empty scoped results from manager/entities
        return Promise.resolve({ data: { data: { entities: [] } } });
      }
      if (url === "/api/orders/booking-context") {
        return Promise.resolve({
          data: {
            data: {
              activeSchemes: [],
              distributors: [
                { id: "dist-1", name: "Hyderabad Distributor", address: "Hyd", territoryId: "ter-1", territoryName: "Hyderabad South" },
              ],
              chemistCredit: config?.params?.chemistId
                ? {
                    chemistId: config.params.chemistId,
                    chemistName: "Apollo Pharmacy",
                    creditLimit: 50000,
                    outstanding: 0,
                    availableHeadroom: 50000,
                    status: "OK",
                    unpaidInvoicesCount: 0,
                  }
                : null,
            },
          },
        });
      }
      if (url === "/api/products") {
        const isPcd = config?.params?.scope === "PCD";
        return Promise.resolve({
          data: {
            data: {
              products: [
                isPcd
                  ? { id: "prod-pcd-1", name: "UBICO-Q10", sku: "UB-Q10", price: "299", ptr: "299", mrp: "440", gstPct: "5", stockQty: 36 }
                  : { id: "prod-our-1", name: "CardioCare 10mg", sku: "CC-10", price: "120", ptr: "120", mrp: "150", gstPct: "5", stockQty: 20 },
              ],
            },
          },
        });
      }
      return Promise.resolve({ data: { data: {} } });
    });

    try {
      render(<OrdersDashboard />);
      expect(await screen.findByText("Book Secondary Order")).toBeInTheDocument();
      // MRs can filter their own All / Our / PCD bills (Admin-only dispatch link & profits stay hidden)
      expect(screen.getByRole("button", { name: /All Bills \(Our \+ PCD\)/i })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /PCD Bills/i })).toBeInTheDocument();
      expect(screen.queryByText(/PCD Monopoly Dispatch & Legal Gate/i)).not.toBeInTheDocument();
      expect(await screen.findByText(/Headroom: ₹50,000/i)).toBeInTheDocument();
      expect(mockedGet).toHaveBeenCalledWith("/api/mr/entities", { params: { type: "CHEMIST", limit: 500 } });
      await waitFor(() => {
        const distSelect = document.querySelector('select[name="distributorId"]') as HTMLSelectElement | null;
        expect(distSelect).not.toBeNull();
        expect(distSelect!.value).toBe("dist-1");
        expect(distSelect!.textContent).toContain("Hyderabad Distributor");
      });

      // Book a COMPANY order -> shows Invoice Generated screen with View / Print link
      mockedPost.mockResolvedValueOnce({
        data: {
          data: {
            order: { id: "ord-comp-99" },
            invoice: { id: "inv-comp-99", invoiceNo: "INV-COMP-99", grandTotal: 126 },
          },
        },
      });
      fireEvent.click(screen.getByRole("button", { name: /Select product \(Our or PCD\)/i }));
      fireEvent.click(await screen.findByRole("option", { name: /\[OUR\] CardioCare 10mg/i }));
      fireEvent.click(screen.getByRole("button", { name: /Book Order & Issue Tax Invoice/i }));
      expect(await screen.findByText("Invoice Generated")).toBeInTheDocument();
      expect(screen.getByText("INV-COMP-99")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /View \/ Print Invoice/i })).toHaveAttribute(
        "href",
        "/invoices/ord-comp-99"
      );

      // Book a PCD order as MR -> shows Invoice Generated screen WITH View / Print link
      mockedPost.mockResolvedValueOnce({
        data: {
          data: {
            order: { id: "ord-pcd-77" },
            invoice: { id: "inv-pcd-77", invoiceNo: "INV-PCD-77", grandTotal: 314 },
          },
        },
      });
      fireEvent.click(screen.getByRole("button", { name: /Book Another Order/i }));
      fireEvent.focus(screen.getByPlaceholderText(/Search chemist name/i));
      const chemMatches = await screen.findAllByText("Apollo Pharmacy", { selector: "p.text-sm" });
      fireEvent.click(chemMatches[chemMatches.length - 1]);
      fireEvent.click(screen.getByRole("button", { name: /Select product \(Our or PCD\)/i }));
      fireEvent.click(await screen.findByRole("option", { name: /\[PCD\] UBICO-Q10/i }));
      fireEvent.click(screen.getByRole("button", { name: /Book Order & Issue Tax Invoice/i }));
      expect(await screen.findByText("Invoice Generated")).toBeInTheDocument();
      expect(screen.getByText("INV-PCD-77")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /View \/ Print Invoice/i })).toHaveAttribute(
        "href",
        "/invoices/ord-pcd-77"
      );
    } finally {
      window.history.pushState({}, "", "/");
    }
  });
});
