/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import InventoryPage from "../app/(dashboard)/inventory/page";
import PcdFranchisePage from "../app/(dashboard)/pcd/page";
import { apiClient } from "../lib/api-client";

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn(),
    post: jest.fn(),
    put: jest.fn(),
    delete: jest.fn(),
  },
}));

const mockedGet = apiClient.get as jest.Mock;
const mockedPost = apiClient.post as jest.Mock;

describe("Central Product Inventory — PCD Franchise Model Tab UI", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    const fakePayload = btoa(JSON.stringify({ sub: "admin-1", role: "ADMIN" }));
    localStorage.setItem("accessToken", `hdr.${fakePayload}.sig`);

    mockedGet.mockImplementation(async (url: string) => {
      if (url === "/api/products") {
        return {
          data: {
            data: {
              products: [
                {
                  id: "prod-1",
                  name: "Metamox-CV",
                  sku: "MET-CV-100",
                  price: 157.4,
                  mrp: 196.7,
                  ptr: 157.4,
                  pts: 140,
                  purchaseRate: 47.4,
                  stockQty: 500,
                  hsnCode: "30049099",
                  gstPct: 5,
                  composition: "Amoxicillin + Clavulanic Acid",
                  strength: "625mg",
                  packSize: "10x10",
                  therapySegment: "Anti-infectives",
                  currentBatchNo: "B1",
                  currentMfgDate: null,
                  currentExpDate: null,
                },
              ],
            },
          },
        };
      }
      if (url === "/api/manager/mr-stock") return { data: { data: { reps: [] } } };
      if (url === "/api/team") return { data: { data: { team: [] } } };
      if (url === "/api/inventory/pcd") {
        return {
          data: {
            data: {
              kpis: {
                totalSkus: 1,
                configuredSkus: 1,
                activeMonopolyAgreements: 1,
                totalAgreements: 1,
                compliantAgreements: 0,
                holdOrPendingAgreements: 1,
                totalSecurityDeposits: 50000,
                totalMonthlyCommitments: 150000,
                dispatchesCount: 0,
                totalDispatchedValue: 0,
              },
              products: [
                {
                  id: "prod-1",
                  name: "Metamox-CV",
                  sku: "MET-CV-100",
                  packSize: "10x10",
                  therapySegment: "Anti-infectives",
                  hsnCode: "30049099",
                  gstPct: 5,
                  mrp: 196.7,
                  ptr: 157.4,
                  pts: 140,
                  purchaseRate: 47.4,
                  stockQty: 500,
                  currentBatchNo: "B1",
                  currentExpDate: "2028-04-30",
                  pcdTerm: {
                    productId: "prod-1",
                    pcdRate: 110,
                    moqUnits: 100,
                    defaultSchemeText: "10+1",
                    cashDiscountPct: 2,
                    promoSupportPct: 3,
                    isMonopolyEligible: true,
                    isActiveForPcd: true,
                    promotionalKitItems: "Visual Aid, LBL",
                  },
                  economics: {
                    hasExplicitPcdTerm: true,
                    basePcdRate: 110,
                    netAfterCdRate: 107.8,
                    effectiveSchemeLandedRate: 98,
                    gstPct: 5,
                    gstPerUnit: 4.9,
                    invoiceRateInclGst: 102.9,
                    promoSupportCostPerUnit: 2.94,
                    companyPurchaseCost: 47.4,
                    companyNetUnitMargin: 47.66,
                    companyMarginPct: 48.6,
                    franchiseeMarginVsPtrPct: 37.7,
                    franchiseeMarginVsMrpPct: 47.7,
                    schemeFactor: 1.1,
                    schemeFreeLabel: "10+1",
                    hierarchyValid: true,
                    warnings: [],
                  },
                },
              ],
              agreements: [
                {
                  id: "ag-1",
                  agreementNo: "PCD-2026-0001",
                  distributorId: "dist-1",
                  distributorName: "Sri Sai Distributors",
                  distributorAddress: "Hyderabad",
                  distributorGstNo: "36AAAAA0000A1Z5",
                  distributorLicenseNo: "DL-TS-20B-99",
                  territoryId: "t-1",
                  territoryName: "Hyderabad Central",
                  territoryRegion: "South",
                  districtScope: "Ranga Reddy",
                  modelType: "MONOPOLY_DISTRICT",
                  status: "PENDING_LEGAL",
                  minimumMonthlyTarget: 150000,
                  securityDepositAmount: 50000,
                  securityDepositRef: "CHQ-1001",
                  creditDays: 15,
                  defaultSchemeNote: "10+1",
                  startDate: "2026-01-01",
                  endDate: "2027-12-31",
                  jurisdictionCity: "Hyderabad",
                  arbitrationClause: true,
                  lockMonopolyConflict: true,
                  legalOverrideReason: null,
                  linkedDocsCount: 1,
                  dispatchesCount: 0,
                  totalDispatchedValue: 0,
                  legalReadiness: {
                    isCompliant: false,
                    score: 1,
                    maxScore: 6,
                    readinessPct: 17,
                    missingDocTypes: ["DRUG_LICENSE_20B", "DRUG_LICENSE_21B"],
                    unverifiedDocTypes: [],
                    expiredDocs: [],
                    expiringSoonDocs: [],
                    blockers: ["Missing mandatory document: Wholesale Drug License (Form 20B)"],
                    recommendedStatus: "PENDING_LEGAL",
                    checklist: [
                      {
                        docType: "FRANCHISE_AGREEMENT",
                        label: "Signed PCD Franchise Agreement",
                        present: true,
                        verified: true,
                        expired: false,
                        expiringSoon: false,
                        daysRemaining: null,
                        statusLabel: "VERIFIED",
                        docId: "DOC-001",
                        title: "Signed Agreement",
                        referenceNumber: "AGR-1",
                        expiryDate: null,
                        fileUrl: "/uploads/dms/a.pdf",
                      },
                      {
                        docType: "DRUG_LICENSE_20B",
                        label: "Wholesale Drug License (Form 20B)",
                        present: false,
                        verified: false,
                        expired: false,
                        expiringSoon: false,
                        daysRemaining: null,
                        statusLabel: "MISSING",
                        docId: null,
                        title: null,
                        referenceNumber: null,
                        expiryDate: null,
                        fileUrl: null,
                      },
                    ],
                  },
                },
              ],
              dispatches: [],
              linkedDocs: [],
              distributors: [],
              territories: [],
            },
          },
        };
      }
      return { data: { data: {} } };
    });
  });

  it("switches into PCD Franchise Model tab inside Central Product Inventory and opens DMS Legal Checklist drawer", async () => {
    render(<InventoryPage />);

    expect(await screen.findByText("Central Product Inventory")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: /Catalog & PTR Stock/i })).toBeInTheDocument();
    const pcdTabBtn = screen.getByRole("tab", { name: /PCD Franchise Model/i });
    expect(pcdTabBtn).toBeInTheDocument();

    fireEvent.click(pcdTabBtn);

    expect(await screen.findByTestId("pcd-inventory-tab")).toBeInTheDocument();
    expect(await screen.findByText("48.6%")).toBeInTheDocument();
    // Hero banner isolates PCD Pool cleanly (no Company PTR clutter)
    expect(screen.queryByText(/PTR Billing Only/i)).not.toBeInTheDocument();
    expect(screen.getByText(/Exclusive PCD Pool/i)).toBeInTheDocument();

    // Open 5-format Exclusive PCD Download Report dropdown
    fireEvent.click(screen.getAllByRole("button", { name: /Download PCD Report/i })[0]);
    expect(screen.getByRole("menuitem", { name: /Excel Workbook \(\.xlsx\)/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /CSV Spreadsheet \(\.csv\)/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Styled HTML Report \(\.html\)/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /Print \/ Save as PDF/i })).toBeInTheDocument();
    expect(screen.getByRole("menuitem", { name: /JSON Audit Snapshot \(\.json\)/i })).toBeInTheDocument();

    // Switch to Monopoly Partners & Agreements sub-view
    fireEvent.click(screen.getByRole("button", { name: /2. Monopoly Partners & Agreements/i }));
    expect(await screen.findByText("Sri Sai Distributors")).toBeInTheDocument();
    expect(screen.getByText(/DMS Legal Checklist: 1\/6 Verified/i)).toBeInTheDocument();

    // Open DMS Legal Checklist drawer
    fireEvent.click(screen.getByRole("button", { name: /Manage Legal Docs \(DMS\)/i }));
    expect((await screen.findAllByText("Wholesale Drug License (Form 20B)")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("Signed PCD Franchise Agreement").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/Mandatory Statutory & Contractual Checklist/i)).toBeInTheDocument();
  });

  it("adds a company catalog product cleanly and shows inline API error on duplicate SKU before succeeding", async () => {
    render(<InventoryPage />);
    expect(await screen.findByText("Central Product Inventory")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /^Add Product$/i }));
    const dialog = await screen.findByRole("dialog", { name: /Add New Product/i });
    expect(dialog).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("e.g. Pancloc-40"), { target: { value: "Pancloc-40" } });
    fireEvent.change(screen.getByPlaceholderText("e.g. PAN-40MG-10"), { target: { value: "PAN-40" } });

    // Set 0% GST and 50 stock qty cleanly
    const gstInput = screen.getByPlaceholderText("e.g. 5");
    fireEvent.change(gstInput, { target: { value: "0" } });
    const stockInput = screen.getByPlaceholderText("0");
    fireEvent.change(stockInput, { target: { value: "50" } });

    // First simulate backend conflict error (visible inline in dialog)
    mockedPost.mockRejectedValueOnce({
      response: { data: { error: { message: "Another product already uses this SKU" } } },
    });
    fireEvent.click(screen.getByRole("button", { name: /Create Company Product/i }));
    expect((await screen.findAllByText("Another product already uses this SKU")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByRole("dialog", { name: /Add New Product/i })).toBeInTheDocument();

    // Now simulate successful creation
    mockedPost.mockResolvedValueOnce({ data: { data: { product: { id: "prod-2", name: "Pancloc-40" } } } });
    fireEvent.click(screen.getByRole("button", { name: /Create Company Product/i }));

    await waitFor(() =>
      expect(mockedPost).toHaveBeenLastCalledWith(
        "/api/products",
        expect.objectContaining({
          name: "Pancloc-40",
          sku: "PAN-40",
          inventoryScope: "COMPANY",
          gstPct: 0,
          stockQty: 50,
        })
      )
    );
    const lastPayload = mockedPost.mock.calls[mockedPost.mock.calls.length - 1][1];
    expect(lastPayload.pcdTerm).toBeUndefined();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Add New Product/i })).not.toBeInTheDocument());
  });

  it("opens Add Product inside PCD Franchise Model tab and dedicated /pcd page creating exclusive PCD Product + PcdProductTerm", async () => {
    mockedPost.mockResolvedValue({ data: { data: { product: { id: "prod-pcd-1", name: "Azimax-500" } } } });
    render(<InventoryPage />);

    const pcdTabBtn = await screen.findByRole("tab", { name: /PCD Franchise Model/i });
    fireEvent.click(pcdTabBtn);
    expect(await screen.findByTestId("pcd-inventory-tab")).toBeInTheDocument();

    // Click in-tab Add PCD Product
    fireEvent.click(screen.getAllByRole("button", { name: /Add PCD Product/i })[0]);
    expect(await screen.findByRole("dialog", { name: /Add Exclusive PCD Product/i })).toBeInTheDocument();
    expect(screen.getByPlaceholderText("e.g. 65")).toBeInTheDocument();

    fireEvent.change(screen.getByPlaceholderText("e.g. Pancloc-40"), { target: { value: "Azimax-500" } });
    fireEvent.change(screen.getByPlaceholderText("e.g. PAN-40MG-10"), { target: { value: "AZI-500" } });
    fireEvent.change(screen.getByPlaceholderText("e.g. 65"), { target: { value: "72.5" } });
    fireEvent.change(screen.getByPlaceholderText("100"), { target: { value: "200" } });

    fireEvent.click(screen.getByRole("button", { name: /Create Exclusive PCD Product/i }));

    await waitFor(() =>
      expect(mockedPost).toHaveBeenCalledWith(
        "/api/products",
        expect.objectContaining({
          name: "Azimax-500",
          sku: "AZI-500",
          inventoryScope: "PCD",
          pcdTerm: expect.objectContaining({
            pcdRate: 72.5,
            moqUnits: 200,
            defaultSchemeText: "10+1",
            isMonopolyEligible: true,
          }),
        })
      )
    );
    await waitFor(() => expect(screen.queryByRole("dialog", { name: /Add Exclusive PCD Product/i })).not.toBeInTheDocument());

    // Render standalone /pcd route directly and verify quick associated module links
    render(<PcdFranchisePage />);
    expect((await screen.findAllByText("PCD BI Reports")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Own Company Stock")).toBeInTheDocument();
  });

  it("exposes Scan Pharma Invoice right at top of PCD tab, scans bill file, and provisions exclusive PCD stock or fills Dispatch form", async () => {
    (global as any).URL.createObjectURL = jest.fn(() => "blob:mock-preview");
    (global as any).URL.revokeObjectURL = jest.fn();

    mockedPost.mockImplementation(async (url: string, payload?: any) => {
      if (url === "/api/purchase-invoices/parse") {
        return {
          data: {
            data: {
              engine: "TESSERACT_OCR",
              confidence: 79,
              supplier: { name: "MEDIQUEST INC.", gstin: "06ABBFM9923E1ZB", dlNo20B: "WLF20B2024HR002117" },
              header: { invoiceNo: "M26-27/03862", invoiceDate: "2026-12-14", lrNo: "LR-99", cases: 2 },
              footer: { printedGrandTotal: 20840, printedRoundOff: -0.4, printedCrDrNote: 0 },
              reconciliation: { computedGrandTotal: 20840, grandTotalMatch: true },
              items: [
                {
                  lineNo: 1,
                  hsnCode: "21069099",
                  productName: "UBICO-Q10",
                  packSize: "3*10",
                  qty: 12,
                  freeQty: 0,
                  batchNo: "ASS-26581",
                  manufacturerName: "LAKRA",
                  expRaw: "2/28",
                  oldMrp: 1350,
                  mrp: 1320,
                  rate: 162,
                  discountPct: 0,
                  gstPct: 5,
                },
              ],
            },
          },
        };
      }
      if (url === "/api/inventory/pcd" && payload?.action === "IMPORT_SCANNED_PCD_GRN") {
        return {
          data: {
            data: {
              invoiceNo: "M26-27/03862",
              message: "Scanned PCD Bill M26-27/03862 provisioned into exclusive PCD stock (1 SKUs, 12 Qty).",
            },
          },
        };
      }
      return { data: { data: {} } };
    });

    render(<InventoryPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /PCD Franchise Model/i }));
    expect(await screen.findByTestId("pcd-inventory-tab")).toBeInTheDocument();

    // Verify Scan bar & input are immediately visible on default Rate Card tab (no sub-tab click required)
    expect(screen.getByText(/Scan Pharma Invoice for PCD/i)).toBeInTheDocument();
    const scanInput = screen.getByTestId("pcd-scan-file-input");

    const file = new File([new Uint8Array([137, 80, 78, 71])], "bill.png", { type: "image/png" });
    fireEvent.change(scanInput, { target: { files: [file] } });

    expect(await screen.findByText(/Scanned bill\.png/i)).toBeInTheDocument();
    expect(screen.getByText("UBICO-Q10")).toBeInTheDocument();
    expect(screen.getByText(/Computed Total: ₹20840\.00/i)).toBeInTheDocument();

    // Provision all lines into exclusive PCD stock
    fireEvent.click(screen.getByRole("button", { name: /Provision All Lines into Exclusive PCD Stock/i }));
    await waitFor(() =>
      expect(mockedPost).toHaveBeenCalledWith(
        "/api/inventory/pcd",
        expect.objectContaining({
          action: "IMPORT_SCANNED_PCD_GRN",
          invoiceNo: "M26-27/03862",
        })
      )
    );
  });

  it("displays strip-wise Rate Card breakdown, Configure PCD Box->Strip calculator, and triggers Box -> Strip Sync", async () => {
    render(<InventoryPage />);
    fireEvent.click(await screen.findByRole("tab", { name: /PCD Franchise Model/i }));
    expect(await screen.findByTestId("pcd-inventory-tab")).toBeInTheDocument();

    // Metamox-CV has packSize 10x10 (10 strips/box), stockQty 500, pcdRate 110
    expect(await screen.findByText("10 strips/box")).toBeInTheDocument();
    expect(screen.getByText("500 strips")).toBeInTheDocument();
    expect(screen.getByText("50 Box equiv")).toBeInTheDocument();
    expect(screen.getByText("Box: ₹1100.00")).toBeInTheDocument();

    // Open Configure PCD modal and test Box Rate ÷ 10 calculator
    fireEvent.click(screen.getByRole("button", { name: /Configure PCD/i }));
    const boxInput = await screen.findByPlaceholderText(/e\.g\. Box rate/i);
    fireEvent.change(boxInput, { target: { value: "736.24" } });
    fireEvent.click(screen.getByRole("button", { name: /Apply ÷ 10/i }));
    expect(screen.getByDisplayValue("73.62")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));

    // Trigger Box -> Strip Sync button
    mockedPost.mockResolvedValueOnce({
      data: { data: { convertedCount: 0, skippedCount: 1, message: "All PCD medicines are already strip-wise." } },
    });
    fireEvent.click(screen.getByRole("button", { name: /Box → Strip Sync/i }));
    await waitFor(() =>
      expect(mockedPost).toHaveBeenCalledWith("/api/inventory/pcd", { action: "NORMALIZE_PCD_STRIP_WISE" })
    );
    expect(await screen.findByText("All PCD medicines are already strip-wise.")).toBeInTheDocument();
  });
});
