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
    status: "PENDING",
    createdAt: "2026-11-17T10:00:00.000Z",
    chemist: {
      name: chemistName,
      address: "Talab katta",
      mobile: "7569501365",
      gstNo: null,
      subArea: "Talab Katta Main",
      beatName: "HYD-BEAT-4: Talab Katta & Saidabad",
      territory: { id: "t-1", name: "Talab Katta & Saidabad" },
    },
    doctor: null,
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
        freeQty: 10,
        price: "54.80",
        hsnCode: "30049099",
        batchNo: "T-2605075C",
        mfgDate: "2026-01-01",
        expDate: "2028-04-05",
        packSize: "10X10 Blister",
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
      createdAt: "2026-11-17T10:05:00.000Z",
      partyName: chemistName,
      partyGstNo: null,
      partyAddress: "Talab katta",
      partyDlNo: null,
      partyPhone: "7569501365",
      lrNo: null,
      lrDate: null,
      cases: null,
      dueDate: null,
      transport: null,
      vehicleNo: null,
      totalItems: 1,
      totalQty: 10,
      totalDiscount: "0",
      totalGst: "27.40",
      roundOff: "0.60",
      grandTotal: "576.00",
    },
  };
}

describe("Invoice Print Layout — Full A4 Portrait Pattern Only", () => {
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
                address: "H.No.4-9-147, Ground Floor, Street No-5, HMT Nagar, Nacharam Village, Uppal Mandal, Medchal Malkajgiri District, Telangana State, India - 500076",
                phone: "9985589599",
                gstin: "36ACHFM8773D1ZC",
                panNo: "ACHFM7420L",
                dlNo1: "TG/MDL/2026-147387",
                bankName: "SBI",
                bankBranch: "Nacharam",
                accountNo: "45259232976",
                ifscCode: "SBIN0007109",
                upiId: "SBIBHIM.INSTANT90889373636766474@sbipay",
              },
            },
          },
        };
      }
      if (url === "/api/orders/ord-11112222") {
        return {
          data: {
            data: {
              order: buildSampleOrder("ord-11112222", "INV-1794931499655-9352B8", "Fostar medical and general store"),
            },
          },
        };
      }
      if (url === "/api/orders/ord-33334444") {
        return {
          data: {
            data: {
              order: buildSampleOrder("ord-33334444", "INV-1002", "Apollo Care"),
            },
          },
        };
      }
      return { data: { data: {} } };
    });
  });

  it("renders the exact full A4 portrait Tax Invoice template and hides all A5/A3/2-Up controls", async () => {
    localStorage.setItem("tmr_invoice_paper_size", "A5_DUAL");
    const { container } = render(<InvoicePage />);

    // Exact header, consignor/consignee, audit matrix, table, and 3-column footer
    expect(await screen.findByText("ORIGINAL FOR RECIPIENT")).toBeInTheDocument();
    expect(screen.getByText(/CONSIGNOR \/ SUPPLIER \(BILLED FROM\)/i)).toBeInTheDocument();
    expect(screen.getByText(/CONSIGNEE \/ RECIPIENT \(BILLED TO\)/i)).toBeInTheDocument();
    expect(screen.getByText(/REV CHARGE:/i)).toBeInTheDocument();
    expect(screen.getByText(/Territory: Talab Katta & Saidabad/i)).toBeInTheDocument();
    expect(screen.getByText(/Beat: HYD-BEAT-4: Talab Katta & Saidabad/i)).toBeInTheDocument();
    expect(screen.getByText(/Product Description & Pack/i)).toBeInTheDocument();
    expect(screen.getByText(/HSN\/SAC/i)).toBeInTheDocument();
    expect(screen.getByText(/Statutory GST Tax Summary/i)).toBeInTheDocument();
    expect(screen.getByText(/Bank Remittance \(NEFT \/ RTGS\):/i)).toBeInTheDocument();
    expect(screen.getByText(/Statutory Pharma Warranty \(Sec 19\)/i)).toBeInTheDocument();
    expect(screen.getByText(/Conditions of Sale:/i)).toBeInTheDocument();
    expect(screen.getByText(/NET TOTAL:/i)).toBeInTheDocument();
    expect(screen.getByText(/Receiver's Signature:/i)).toBeInTheDocument();
    expect(screen.getByText(/Authorised Signatory/i)).toBeInTheDocument();

    // Strict top-level A4 landscape CSS + explicit Portrait-Printer rotate mode (no buggy Blink orientation query)
    const printCss = container.querySelector("style")?.textContent || "";
    expect(printCss).toMatch(/^\s*@page\s*\{\s*size:\s*A4 landscape;/m);
    expect(printCss).toContain("size: A4 landscape;");
    expect(printCss).not.toContain("@media print and (orientation: portrait)");
    expect(printCss).toContain(".a4-sheet.force-rotate-landscape");
    expect(printCss).toContain("transform: rotate(90deg)");
    expect(printCss).toContain("min-height: 192mm");
    expect(printCss).toContain("width: 262mm !important;");
    expect(printCss).toContain("min-height: 184mm !important;");
    expect(printCss).toContain("display: table-header-group");
    expect(container.querySelector(".invoice-body")).toBeInTheDocument();
    expect(printCss).not.toMatch(/\.invoice-card\s*\{[^}]*break-inside:\s*avoid/);
    expect(container.querySelector(".a4-sheet")).toHaveAttribute("data-single-page", "true");
    expect(container.querySelector(".a4-sheet")).not.toHaveClass("force-rotate-landscape");

    // Manual Portrait-Printer toggle enables 90deg horizontal rotation class
    fireEvent.click(screen.getByRole("button", { name: /Rotate 90°: OFF/i }));
    expect(container.querySelector(".a4-sheet")).toHaveClass("force-rotate-landscape");
    expect(screen.getByRole("button", { name: /Rotate 90°: ON/i })).toBeInTheDocument();

    // Verify colgroup sums to exactly 100% and multi-word headers can wrap without bleeding across borders
    const colWidths = Array.from(container.querySelectorAll("colgroup col")).map((c) =>
      parseFloat((c as HTMLElement).style.width || "0")
    );
    expect(colWidths.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
    expect(screen.getByText("Taxable Val")).not.toHaveClass("whitespace-nowrap");
    expect(screen.getByText("HSN/SAC")).not.toHaveClass("whitespace-nowrap");
    expect(screen.getByText("Total (₹)")).not.toHaveClass("whitespace-nowrap");
    expect(screen.getByText(/For METAPHARSIC LIFESCIENCES/i)).not.toHaveClass("truncate");

    expect(screen.queryByRole("button", { name: /A5/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /A3/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /2-Up/i })).not.toBeInTheDocument();
    expect(localStorage.getItem("tmr_invoice_paper_size")).toBeNull();

    // Bundle renders 3 separate A4 portrait pages
    fireEvent.click(screen.getAllByRole("button", { name: "All 3 Copies (Bundle)" })[1]);
    await waitFor(() => {
      expect(screen.getByText("DUPLICATE FOR TRANSPORTER")).toBeInTheDocument();
      expect(screen.getByText("TRIPLICATE FOR SUPPLIER")).toBeInTheDocument();
    });
  });

  it("renders full A4 Tax Invoice sheets (1 per page) on /invoices/batch-print with no A5 controls", async () => {
    render(<BatchPrintInvoicesPage />);

    expect(await screen.findByText(/INV-1794931499655-9352B8/)).toBeInTheDocument();
    expect(screen.getByText(/INV-1002/)).toBeInTheDocument();
    expect(screen.getByText(/1 full Tax Invoice per A4 Landscape sheet/i)).toBeInTheDocument();
    expect(screen.getAllByText(/Statutory Pharma Warranty \(Sec 19\)/i).length).toBe(2);
    expect(screen.getAllByText(/Bank Remittance \(NEFT \/ RTGS\):/i).length).toBe(2);
    expect(screen.queryByRole("button", { name: /A5/i })).not.toBeInTheDocument();
  });

  it("falls back to Chemist DL No, GSTIN, phone, address, contact person, and avoids double M/S prefix", async () => {
    const order = buildSampleOrder(
      "ord-11112222",
      "INV-DL-FALLBACK",
      "M/s TAJ MEDICAL AND GENERAL STORES"
    );
    (order.chemist as any).licenseNo = "TS/HYD/2017-30000";
    (order.chemist as any).gstNo = "36AAACT1234F1Z2";
    (order.chemist as any).mobile = "9885829202";
    (order.chemist as any).contactPerson = "Mohammed Zubair";
    (order.chemist as any).email = "taj@example.com";
    (order.chemist as any).dlExpiryDate = "2029-12-31T00:00:00.000Z";
    (order.chemist as any).address = "Road No. 11, Bhavani Nagar, Talab Katta";
    order.invoice.partyDlNo = "";
    order.invoice.partyGstNo = "";
    order.invoice.partyPhone = "";
    order.invoice.partyAddress = "";

    mockedGet.mockImplementationOnce(async () => ({
      data: { data: { order } },
    }));

    render(<InvoicePage />);

    expect(await screen.findByText("M/s TAJ MEDICAL AND GENERAL STORES")).toBeInTheDocument();
    expect(screen.queryByText(/M\/S M\/s/i)).not.toBeInTheDocument();
    expect(screen.getByText("TS/HYD/2017-30000")).toBeInTheDocument();
    expect(screen.getByText("36AAACT1234F1Z2")).toBeInTheDocument();
    expect(screen.getByText("9885829202")).toBeInTheDocument();
    expect(screen.getByText("Road No. 11, Bhavani Nagar, Talab Katta")).toBeInTheDocument();
    expect(screen.getByText(/Attn: Mohammed Zubair/i)).toBeInTheDocument();
    expect(screen.getByText("taj@example.com")).toBeInTheDocument();
    expect(screen.getAllByText(/Telangana \(36\)/i).length).toBeGreaterThanOrEqual(2);
  });

  it("extracts DL numbers mistakenly stored inside partyGstNo or partyName without DB edits", async () => {
    const order = buildSampleOrder(
      "ord-11112222",
      "INV-LEGACY-DL",
      "ARUN MEDICAL & GENERAL STORES DL No.: Hyd/1059/95"
    );
    order.invoice.partyDlNo = null;
    order.invoice.partyGstNo = "Licence No. is 63/HD/AP/97/R";

    mockedGet.mockImplementationOnce(async () => ({
      data: { data: { order } },
    }));

    render(<InvoicePage />);

    expect(await screen.findByText("63/HD/AP/97/R")).toBeInTheDocument();
    expect(screen.getByText("UNREGISTERED")).toBeInTheDocument();
  });

  it("prefers updated Master Profile entity name & address over stale snapshot, and ignores placeholder 'Address'", async () => {
    const hpOrder = buildSampleOrder("ord-11112222", "INV-HP", "Health point");
    hpOrder.chemist.name = "M/s HEALTH POINT MEDICAL AND GENERAL STORES";
    (hpOrder.chemist as any).billingName = "Mohammed Anas";
    hpOrder.chemist.address = "D.NO. 18-8-123/B/2, Riyasath Nagar, Edi Bazar, Hyderabad";
    (hpOrder.chemist as any).licenseNo = "AP/16/03/2014-112857, 112858";
    hpOrder.invoice.partyName = "Health point";
    hpOrder.invoice.partyAddress = "Santosh Nagar";
    hpOrder.invoice.partyDlNo = null;

    mockedGet.mockImplementationOnce(async () => ({ data: { data: { order: hpOrder } } }));
    const { unmount } = render(<InvoicePage />);
    expect(await screen.findByText("M/s HEALTH POINT MEDICAL AND GENERAL STORES")).toBeInTheDocument();
    expect(screen.getByText("D.NO. 18-8-123/B/2, Riyasath Nagar, Edi Bazar, Hyderabad")).toBeInTheDocument();
    expect(screen.getByText("AP/16/03/2014-112857, 112858")).toBeInTheDocument();
    expect(screen.getByText(/Attn: Mohammed Anas/i)).toBeInTheDocument();
    unmount();

    const zzOrder = buildSampleOrder("ord-11112222", "INV-ZZ", "Zam Zam Medical and General Store");
    zzOrder.chemist.name = "Address";
    zzOrder.chemist.address = "Verma Health Clinic, New Delhi";
    zzOrder.invoice.partyName = "Zam Zam Medical and General Store";
    zzOrder.invoice.partyAddress = "SantoshNagar";

    mockedGet.mockImplementationOnce(async () => ({ data: { data: { order: zzOrder } } }));
    render(<InvoicePage />);
    expect(await screen.findByText("M/S Zam Zam Medical and General Store")).toBeInTheDocument();
    expect(screen.getByText("SantoshNagar")).toBeInTheDocument();
    expect(screen.queryByText(/Verma Health Clinic/i)).not.toBeInTheDocument();
  });

  it("sums CGST_SGST 16 columns to 100% and disables portrait rotate for >12 line items", async () => {
    const order = buildSampleOrder("ord-11112222", "INV-CGST-15", "M/S Pride Dental");
    order.chemist.gstNo = "36AAACP1234F1Z5";
    order.items = Array.from({ length: 15 }, (_, idx) => ({
      ...order.items[0],
      id: `item-${idx + 1}`,
      batchNo: "TB26-0102",
      expDate: "2028-04-08",
      product: { id: `p-${idx + 1}`, name: `Metamox-CV ${idx + 1}`, sku: `MET-CV-${idx + 1}` },
    }));

    mockedGet.mockImplementationOnce(async () => ({ data: { data: { order } } }));
    const { container } = render(<InvoicePage />);

    expect(await screen.findByText("Metamox-CV 1")).toBeInTheDocument();
    const cols = Array.from(container.querySelectorAll("colgroup col")).map((c) =>
      parseFloat((c as HTMLElement).style.width || "0")
    );
    expect(cols).toHaveLength(17);
    expect(screen.getByText("MRP Dis%")).toBeInTheDocument();
    expect(cols.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
    expect(container.querySelector(".a4-sheet")).toHaveAttribute("data-single-page", "false");
  });

  it("renders MRP − Discount Bill cleanly without PTR/MRP Dis% columns and sums to 100%", async () => {
    const order = buildSampleOrder("ord-11112222", "INV-2026-001", "City Pharmacy");
    order.invoice = {
      ...order.invoice!,
      pricingMode: "MRP_DISCOUNT",
      totalDiscount: "500.00",
      totalGst: "25.00",
      grandTotal: "525.00",
      amount: "500.00",
    } as any;
    order.items = [
      {
        ...order.items[0],
        quantity: 10,
        freeQty: 0,
        mrp: "100.00",
        price: "50.00",
        discountPct: "50.00",
        gstPct: "5.00",
      },
    ];

    mockedGet.mockImplementationOnce(async () => ({ data: { data: { order } } }));
    const { container } = render(<InvoicePage />);

    expect(await screen.findByText(/MRP − Discount Bill/i)).toBeInTheDocument();
    expect(screen.getByText("Dis% (MRP)")).toBeInTheDocument();
    expect(screen.getByText("Net Rate")).toBeInTheDocument();
    expect(screen.queryByText("MRP Dis%")).not.toBeInTheDocument();
    expect(screen.getByText("Gross @ MRP:")).toBeInTheDocument();
    expect(screen.getByText("Discount on MRP:")).toBeInTheDocument();
    const cols = Array.from(container.querySelectorAll("colgroup col")).map((c) =>
      parseFloat((c as HTMLElement).style.width || "0")
    );
    expect(cols).toHaveLength(15);
    expect(cols.reduce((a, b) => a + b, 0)).toBeCloseTo(100, 1);
  });

  it("shows informational free strips total & value on PTR_SCHEME invoices", async () => {
    const order = buildSampleOrder("ord-11112222", "INV-2026-001", "City Pharmacy");
    order.invoice = { ...order.invoice!, pricingMode: "PTR_SCHEME" } as any;
    mockedGet.mockImplementationOnce(async () => ({ data: { data: { order } } }));
    render(<InvoicePage />);

    expect(await screen.findByText(/Free Strips \(10 \| Tot:/i)).toBeInTheDocument();
  });
});
