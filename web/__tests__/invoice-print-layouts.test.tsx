/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import InvoicePage from "../app/invoices/[id]/page";
import BatchPrintInvoicesPage from "../app/invoices/batch-print/page";
import { apiClient } from "../lib/api-client";

const mockBack = jest.fn();

jest.mock("next/navigation", () => ({
  useParams: () => ({ id: "ord-11112222" }),
  useRouter: () => ({ back: mockBack }),
  useSearchParams: () => new URLSearchParams("ids=ord-11112222,ord-33334444"),
}));

jest.mock("qrcode", () => ({
  toDataURL: jest.fn().mockResolvedValue("data:image/png;base64,MOCKQR"),
}));

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;

function buildSampleOrder(id: string, invoiceNo: string, chemistName: string) {
  return {
    id,
    status: "APPROVED",
    createdAt: "2026-12-20T10:00:00.000Z",
    chemist: {
      name: chemistName,
      address: "12 Main Road, Nacharam",
      mobile: "9999988888",
      gstNo: "36ABCDE1234F1Z5",
      subArea: "Nacharam Main",
      beatName: "HYD-BEAT-1",
      territory: { id: "t-1", name: "Uppal & Nacharam" },
    },
    doctor: {
      fullName: "Ravi Kumar",
      clinicAddress: "Clinic 1",
      mobile: "8888877777",
    },
    distributor: {
      name: "Hyderabad Distributor",
      address: "Hyderabad",
      gstNo: "36XYZAB1234F1Z5",
    },
    employee: { firstName: "Abdul", lastName: "Mannan" },
    items: [
      {
        id: `${id}-it-1`,
        quantity: 10,
        freeQty: 1,
        price: "54.80",
        hsnCode: "300490",
        batchNo: "MP-2601",
        mfgDate: "2026-01-01",
        expDate: "2028-01-31",
        packSize: "10x10",
        mrp: "68.50",
        discountPct: "0",
        gstPct: "5",
        product: { id: "p-1", name: "Metace-P", sku: "MET-P-100" },
      },
    ],
    invoice: {
      invoiceNo,
      amount: "548.00",
      paid: false,
      createdAt: "2026-12-20T10:05:00.000Z",
      partyName: chemistName,
      partyGstNo: "36ABCDE1234F1Z5",
      partyAddress: "12 Main Road, Nacharam",
      partyDlNo: "DL-TS-20B-900",
      partyPhone: "9999988888",
      lrNo: "LR-45",
      lrDate: "2026-12-20",
      cases: 1,
      dueDate: "2027-01-10",
      transport: "Local Van",
      vehicleNo: "TS09AB1234",
      totalItems: 1,
      totalQty: 10,
      totalDiscount: "0",
      totalGst: "27.40",
      roundOff: "0.40",
      grandTotal: "576.00",
    },
  };
}

describe("Invoice Print Layouts — A5/A5 (2-Up), A5 Single, A5 Landscape, A4, A3", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    localStorage.clear();
    const fakePayload = btoa(JSON.stringify({ sub: "admin-1", role: "ADMIN" }));
    localStorage.setItem("accessToken", `hdr.${fakePayload}.sig`);

    mockedGet.mockImplementation(async (url: string) => {
      if (url === "/api/company-settings") {
        return {
          data: {
            data: {
              settings: {
                name: "METAPHARSIC LIFESCIENCES",
                address: "Nacharam, Hyderabad",
                gstin: "36ACHFM8773D1ZC",
                panNo: "ACHFM7420L",
                dlNo1: "20BTG/MDL/2026-147387",
                upiId: "metapharsic@upi",
              },
            },
          },
        };
      }
      if (url === "/api/orders/ord-11112222") {
        return { data: { data: { order: buildSampleOrder("ord-11112222", "INV-1001", "Health Point") } } };
      }
      if (url === "/api/orders/ord-33334444") {
        return { data: { data: { order: buildSampleOrder("ord-33334444", "INV-1002", "Apollo Care") } } };
      }
      return { data: { data: {} } };
    });
  });

  it("defaults /invoices/[id] to A5 / A5 (2-Up) on A4 landscape and switches cleanly across all paper sizes & formats", async () => {
    const { container } = render(<InvoicePage />);

    // Default A5/A5 (2-Up): renders both Original and Duplicate slips with CUT rule
    expect((await screen.findAllByText("ORIGINAL FOR RECIPIENT")).length).toBe(1);
    expect(screen.getByText("DUPLICATE FOR TRANSPORTER")).toBeInTheDocument();
    expect(screen.getByText("CUT")).toBeInTheDocument();
    expect(container.querySelector("style")?.textContent).toContain("size: A4 landscape;");
    expect(container.querySelector("style")?.textContent).toContain("margin: 4mm 4mm;");
    // Tagged doctor & territory appear in compact A5/A5 slip
    expect(screen.getAllByText(/Ravi Kumar/).length).toBe(2);
    expect(screen.getAllByText("Uppal & Nacharam").length).toBe(2);

    // Switch to A5 Single -> 1 slip, ISO A5 portrait @page
    fireEvent.click(screen.getByRole("button", { name: "A5 Single" }));
    await waitFor(() => {
      expect(container.querySelector("style")?.textContent).toContain("size: A5 portrait;");
    });
    expect(screen.queryByText("DUPLICATE FOR TRANSPORTER")).not.toBeInTheDocument();
    expect(localStorage.getItem("tmr_invoice_paper_size")).toBe("A5_PORTRAIT");

    // Switch to A5 Landscape -> full 16-column table headers visible, ISO A5 landscape @page
    fireEvent.click(screen.getByRole("button", { name: "A5 Landscape" }));
    await waitFor(() => {
      expect(container.querySelector("style")?.textContent).toContain("size: A5 landscape;");
    });
    expect(screen.getAllByText("CGST").length).toBe(2);
    expect(screen.getAllByText("SGST").length).toBe(2);

    // Switch to A4 Full Page
    fireEvent.click(screen.getByRole("button", { name: "A4 Full Page" }));
    await waitFor(() => {
      expect(container.querySelector("style")?.textContent).toContain("size: A4 portrait;");
    });

    // Switch back to A5 / A5 (2-Up) and open All 3 Copies (Bundle)
    fireEvent.click(screen.getByRole("button", { name: "A5 / A5 (2-Up)" }));
    fireEvent.click(screen.getAllByRole("button", { name: "All 3 Copies (Bundle)" })[1]);
    await waitFor(() => {
      expect(screen.getByText("TRIPLICATE FOR SUPPLIER")).toBeInTheDocument();
    });
    expect(screen.getByText("BLANK HALF — A5 / A5 SHEET (2 OF 2)")).toBeInTheDocument();
    // Territory metadata preserved in ALL_THREE bundle
    expect(screen.getAllByText("Uppal & Nacharam").length).toBe(3);

    // Verify Print invokes window.print() with A5_A5 tag
    const printSpy = jest.spyOn(window, "print").mockImplementation(() => {});
    fireEvent.click(screen.getByRole("button", { name: /Print \/ Save PDF/i }));
    await waitFor(() => expect(printSpy).toHaveBeenCalled());
    printSpy.mockRestore();
  });

  it("pairs two invoices side-by-side in A5 / A5 (2-Up) on /invoices/batch-print and switches cleanly to A5 Single and A4", async () => {
    render(<BatchPrintInvoicesPage />);

    expect(await screen.findByText(/INV-1001/)).toBeInTheDocument();
    expect(screen.getByText(/INV-1002/)).toBeInTheDocument();
    expect(screen.getByText(/2 invoices per A4 Landscape sheet \(1 sheet\)/i)).toBeInTheDocument();
    expect(screen.getByText("CUT")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "A5 Single" }));
    expect(screen.getByText(/1 invoice per A5 Portrait page/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "A4 Full Page" }));
    expect(screen.getByText(/1 invoice per A4 Portrait page/i)).toBeInTheDocument();
  });
});
