import { Role } from "@prisma/client";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import {
  buildPcdDraftAgreementHtml,
  buildPcdJson,
  buildPcdReportHtml,
  buildPcdSummaryCsv,
  computePcdUnitEconomics,
  detectMonopolyConflict,
  evaluatePcdLegalReadiness,
  MANDATORY_PCD_LEGAL_DOCS,
  type LinkedDmsLegalDoc,
  type PcdAgreementSummary,
  type PcdProductSummary,
} from "../lib/pcd-model";
import { INITIAL_MODULES_DATA } from "../services/modules.service";
import { buildPcdWorkbookXlsx } from "../lib/pcd-export";

const mockProductFindMany = jest.fn().mockResolvedValue([]);
const mockProductCreate = jest.fn(async ({ data }: any) => ({ id: "prod-new-1", ...data }));
const mockMovementCreate = jest.fn(async ({ data }: any) => ({ id: "mov-new-1", ...data }));
const mockPcdTermCreate = jest.fn(async ({ data }: any) => ({ id: "term-new-1", ...data }));
const mockAgreementFindMany = jest.fn().mockResolvedValue([]);
const mockAgreementFindUnique = jest.fn();
const mockDmsFindMany = jest.fn().mockResolvedValue([]);
const mockDmsFindUnique = jest.fn();
const mockDispatchFindMany = jest.fn().mockResolvedValue([]);
const mockDistributorFindMany = jest.fn().mockResolvedValue([]);
const mockTerritoryFindMany = jest.fn().mockResolvedValue([]);
const mockCompanyFindUnique = jest.fn().mockResolvedValue(null);

const mockTx = {
  product: { create: (...a: any[]) => mockProductCreate(...a) },
  inventoryMovement: { create: (...a: any[]) => mockMovementCreate(...a) },
  pcdProductTerm: { create: (...a: any[]) => mockPcdTermCreate(...a) },
};

jest.mock("../lib/db", () => ({
  db: {
    product: {
      findMany: (...a: unknown[]) => mockProductFindMany(...a),
      findUnique: jest.fn(),
      create: (...a: any[]) => mockProductCreate(...a),
      count: jest.fn().mockResolvedValue(0),
    },
    inventoryMovement: {
      create: (...a: any[]) => mockMovementCreate(...a),
      groupBy: jest.fn().mockResolvedValue([]),
      findMany: jest.fn().mockResolvedValue([]),
    },
    sampleInventory: { groupBy: jest.fn().mockResolvedValue([]) },
    orderItem: { findMany: jest.fn().mockResolvedValue([]) },
    pcdProductTerm: { create: (...a: any[]) => mockPcdTermCreate(...a) },
    pcdFranchiseAgreement: {
      findMany: (...a: unknown[]) => mockAgreementFindMany(...a),
      findUnique: (...a: unknown[]) => mockAgreementFindUnique(...a),
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
    },
    dmsDocument: {
      findMany: (...a: unknown[]) => mockDmsFindMany(...a),
      findUnique: (...a: unknown[]) => mockDmsFindUnique(...a),
      update: jest.fn(),
    },
    pcdDispatch: { findMany: (...a: unknown[]) => mockDispatchFindMany(...a), count: jest.fn().mockResolvedValue(0) },
    distributor: { findMany: (...a: unknown[]) => mockDistributorFindMany(...a), findUnique: jest.fn() },
    territory: { findMany: (...a: unknown[]) => mockTerritoryFindMany(...a), findUnique: jest.fn() },
    companySettings: { findUnique: (...a: unknown[]) => mockCompanyFindUnique(...a) },
    employee: { findUnique: jest.fn().mockResolvedValue(null) },
    dmsAuditTrail: { create: jest.fn() },
    $transaction: jest.fn(async (cb: any) => cb(mockTx)),
  },
}));

import { GET as getPcd } from "../app/api/inventory/pcd/route";
import { DELETE as deleteDms } from "../app/api/dms/[id]/route";
import { GET as getProducts, POST as createProduct } from "../app/api/products/route";
import { GET as getReports } from "../app/api/reports/route";

function tokenFor(role: Role): string {
  return jwt.sign(
    { sub: `u-${role}`, role, email: `${role.toLowerCase()}@test.com` },
    process.env.JWT_ACCESS_SECRET || "test-access-secret"
  );
}

describe("PCD Franchise Model & DMS Legal Compliance", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("computes PCD unit economics with scheme factor, cash discount, margins, and floor warnings", () => {
    const okEcon = computePcdUnitEconomics(
      { mrp: 200, ptr: 150, purchaseRate: 50, gstPct: 5 },
      {
        pcdRate: 110,
        defaultSchemeText: "10+1",
        cashDiscountPct: 2,
        promoSupportPct: 3,
      }
    );

    expect(okEcon.hasExplicitPcdTerm).toBe(true);
    expect(okEcon.netAfterCdRate).toBe(107.8);
    // 107.8 / 1.1 = 98
    expect(okEcon.effectiveSchemeLandedRate).toBe(98);
    expect(okEcon.invoiceRateInclGst).toBe(102.9);
    expect(okEcon.hierarchyValid).toBe(true);
    expect(okEcon.companyMarginPct).toBeGreaterThan(40);
    expect(okEcon.franchiseeMarginVsPtrPct).toBeCloseTo(34.7, 1);

    const lowEcon = computePcdUnitEconomics(
      { mrp: 100, ptr: 80, purchaseRate: 75, gstPct: 5 },
      { pcdRate: 65, cashDiscountPct: 0, promoSupportPct: 0 }
    );
    expect(lowEcon.hierarchyValid).toBe(false);
    expect(lowEcon.warnings.length).toBeGreaterThan(0);
  });

  it("enforces exclusive monopoly lock conflicts per territory, district scope, and term overlap", () => {
    const existing = [
      {
        id: "ag-1",
        agreementNo: "PCD-2026-0001",
        distributorName: "Apex Pharma Agencies",
        territoryId: "terr-hyd",
        districtScope: "Ranga Reddy, Medchal",
        modelType: "MONOPOLY_DISTRICT" as const,
        status: "ACTIVE_COMPLIANT" as const,
        startDate: "2026-01-01",
        endDate: "2026-12-31",
        lockMonopolyConflict: true,
      },
    ];

    const overlapping = detectMonopolyConflict(
      {
        territoryId: "terr-hyd",
        districtScope: "Medchal District",
        modelType: "MONOPOLY_DISTRICT",
        startDate: "2026-06-01",
        endDate: "2027-05-31",
      },
      existing
    );
    expect(overlapping.hasConflict).toBe(true);
    expect(overlapping.conflictWith?.agreementNo).toBe("PCD-2026-0001");

    const nonExclusive = detectMonopolyConflict(
      {
        territoryId: "terr-hyd",
        districtScope: "Medchal District",
        modelType: "NON_EXCLUSIVE",
        startDate: "2026-06-01",
        endDate: "2027-05-31",
      },
      existing
    );
    expect(nonExclusive.hasConflict).toBe(false);
  });

  it("evaluates 6-point mandatory DMS legal readiness and triggers hold on expired Drug License", () => {
    const now = new Date("2026-12-17T00:00:00Z");
    const docs: LinkedDmsLegalDoc[] = MANDATORY_PCD_LEGAL_DOCS.map((docType, idx) => ({
      id: `DOC-00${idx + 1}`,
      title: `Doc ${docType}`,
      category: "Legal",
      status: "Active",
      legalDocType: docType,
      distributorId: "dist-1",
      pcdAgreementId: "ag-1",
      verifiedByLegal: true,
      lockLegalDelete: true,
      expiryDate: docType === "DRUG_LICENSE_20B" ? "2028-05-01" : null,
    }));

    const compliant = evaluatePcdLegalReadiness(
      { id: "ag-1", distributorId: "dist-1", status: "PENDING_LEGAL", endDate: "2027-12-31" },
      docs,
      now
    );
    expect(compliant.isCompliant).toBe(true);
    expect(compliant.score).toBe(6);
    expect(compliant.recommendedStatus).toBe("ACTIVE_COMPLIANT");

    // Expire Form 20B license
    docs[1].expiryDate = "2026-12-01";
    const expiredReport = evaluatePcdLegalReadiness(
      { id: "ag-1", distributorId: "dist-1", status: "ACTIVE_COMPLIANT", endDate: "2027-12-31" },
      docs,
      now
    );
    expect(expiredReport.isCompliant).toBe(false);
    expect(expiredReport.recommendedStatus).toBe("HOLD_EXPIRED_DOCS");
    expect(expiredReport.expiredDocs[0]).toContain("Form 20B");
  });

  it("builds watermarked Draft Agreement HTML, CSV, and two-sheet Excel workbook", async () => {
    const prod: PcdProductSummary = {
      id: "p-1",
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
        productId: "p-1",
        pcdRate: 110,
        moqUnits: 100,
        defaultSchemeText: "10+1",
        cashDiscountPct: 0,
        promoSupportPct: 2,
        isMonopolyEligible: true,
        isActiveForPcd: true,
      },
      economics: computePcdUnitEconomics(
        { mrp: 196.7, ptr: 157.4, purchaseRate: 47.4, gstPct: 5 },
        { pcdRate: 110, defaultSchemeText: "10+1", cashDiscountPct: 0, promoSupportPct: 2 }
      ),
    };

    const agreement: PcdAgreementSummary = {
      id: "ag-1",
      agreementNo: "PCD-2026-0001",
      distributorId: "dist-1",
      distributorName: "Sri Venkateshwara Pharma",
      distributorAddress: "Hyderabad",
      distributorGstNo: "36ABCDE1234F1Z5",
      distributorLicenseNo: "DL-TS-20B-101",
      territoryId: "t-1",
      territoryName: "Hyderabad Central",
      territoryRegion: "South",
      districtScope: "Hyderabad Urban",
      modelType: "MONOPOLY_DISTRICT",
      status: "ACTIVE_COMPLIANT",
      minimumMonthlyTarget: 150000,
      securityDepositAmount: 50000,
      securityDepositRef: "CHQ-778811",
      creditDays: 15,
      defaultSchemeNote: "10+1",
      startDate: "2026-01-01",
      endDate: "2027-12-31",
      jurisdictionCity: "Hyderabad",
      arbitrationClause: true,
      lockMonopolyConflict: true,
      legalOverrideReason: null,
      linkedDocsCount: 6,
      dispatchesCount: 0,
      totalDispatchedValue: 0,
      legalReadiness: evaluatePcdLegalReadiness(
        { id: "ag-1", distributorId: "dist-1", status: "ACTIVE_COMPLIANT", endDate: "2027-12-31" },
        MANDATORY_PCD_LEGAL_DOCS.map((d, i) => ({
          id: `D-${i}`,
          title: d,
          category: "Legal",
          status: "Active",
          legalDocType: d,
          distributorId: "dist-1",
          pcdAgreementId: "ag-1",
          verifiedByLegal: true,
        }))
      ),
    };

    const html = buildPcdDraftAgreementHtml({
      company: { name: "Metapharsic Lifesciences", address: "Hyderabad", gstin: "36AAAAA0000A1Z5" },
      agreement,
      products: [prod],
    });
    expect(html).toContain("tmr-watermark-layer");
    expect(html).toContain("Sri Venkateshwara Pharma");
    expect(html).toContain("Metamox-CV");

    const csv = buildPcdSummaryCsv({ products: [prod], agreements: [agreement], generatedBy: "Admin" });
    expect(csv).toContain("PCD-2026-0001");
    expect(csv).toContain('"WATERMARK"');

    const xlsx = await buildPcdWorkbookXlsx({ products: [prod], agreements: [agreement], generatedBy: "Admin" });
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(xlsx) as any);
    expect(wb.getWorksheet("Executive PCD Summary")).toBeDefined();
    expect(wb.getWorksheet("PCD Rate Card")).toBeDefined();
    expect(wb.getWorksheet("Monopoly & Legal Matrix")).toBeDefined();
    expect(wb.getWorksheet("PCD Dispatches & GST")).toBeDefined();

    const fullHtml = buildPcdReportHtml({ products: [prod], agreements: [agreement], generatedBy: "Admin" });
    expect(fullHtml).toContain("tmr-watermark-layer");
    expect(fullHtml).toContain("Exclusive PCD Scope");

    const fullJson = JSON.parse(buildPcdJson({ products: [prod], agreements: [agreement], generatedBy: "Admin" }));
    expect(fullJson.scope).toBe("PCD_FRANCHISE_EXCLUSIVE");
    expect(fullJson._watermark).toBeDefined();
  });

  it("enforces ADMIN-only access on /api/inventory/pcd and legal delete protection on /api/dms/[id]", async () => {
    const mrReq = new NextRequest("http://localhost:5555/api/inventory/pcd", {
      headers: { Authorization: `Bearer ${tokenFor(Role.MR)}` },
    });
    const mrRes = await getPcd(mrReq, { params: {} });
    expect(mrRes.status).toBe(403);

    const adminReq = new NextRequest("http://localhost:5555/api/inventory/pcd", {
      headers: { Authorization: `Bearer ${tokenFor(Role.ADMIN)}` },
    });
    const adminRes = await getPcd(adminReq, { params: {} });
    expect(adminRes.status).toBe(200);
    // Must strictly filter to exclusive PCD products (never Company stock)
    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { inventoryScope: "PCD" } })
    );

    mockDmsFindUnique.mockResolvedValueOnce({
      id: "DOC-0001",
      title: "Signed PCD Agreement",
      status: "Active",
      lockLegalDelete: true,
      pcdAgreement: { agreementNo: "PCD-2026-0001", status: "ACTIVE_COMPLIANT" },
    });

    const delReq = new NextRequest("http://localhost:5555/api/dms/DOC-0001", {
      method: "DELETE",
      headers: { Authorization: `Bearer ${tokenFor(Role.ADMIN)}` },
    });
    const delRes = await deleteDms(delReq, { params: { id: "DOC-0001" } });
    expect(delRes.status).toBe(409);
  });

  it("supports creating company products and atomic Product + PcdProductTerm entries via POST /api/products", async () => {
    const reqCompany = new NextRequest("http://localhost:5555/api/products", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenFor(Role.ASM)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "CalciMax D3",
        sku: "CAL-D3-10",
        price: 80,
        mrp: 100,
        ptr: 80,
        purchaseRate: 40,
        gstPct: 0,
        stockQty: 25,
      }),
    });
    const resCompany = await createProduct(reqCompany, { params: {} });
    expect(resCompany.status).toBe(201);
    expect(mockProductCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ name: "CalciMax D3", sku: "CAL-D3-10", gstPct: 0, stockQty: 25 }),
      })
    );
    expect(mockMovementCreate).toHaveBeenCalledTimes(1);
    expect(mockPcdTermCreate).not.toHaveBeenCalled();

    // Non-admin cannot set pcdTerm directly
    const reqAsmPcd = new NextRequest("http://localhost:5555/api/products", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenFor(Role.ASM)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Azimax-500",
        sku: "AZI-500",
        price: 90,
        pcdTerm: { pcdRate: 65 },
      }),
    });
    const resAsmPcd = await createProduct(reqAsmPcd, { params: {} });
    expect(resAsmPcd.status).toBe(403);

    // Admin creates Product + PCD term atomically
    const reqAdminPcd = new NextRequest("http://localhost:5555/api/products", {
      method: "POST",
      headers: { Authorization: `Bearer ${tokenFor(Role.ADMIN)}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Azimax-500",
        sku: "AZI-500",
        price: 90,
        mrp: 120,
        ptr: 90,
        purchaseRate: 45,
        stockQty: 100,
        pcdTerm: { pcdRate: 65, moqUnits: 150, defaultSchemeText: "10+1", isMonopolyEligible: true },
      }),
    });
    const resAdminPcd = await createProduct(reqAdminPcd, { params: {} });
    expect(resAdminPcd.status).toBe(201);
    expect(mockPcdTermCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          productId: "prod-new-1",
          pcdRate: 65,
          moqUnits: 150,
          defaultSchemeText: "10+1",
        }),
      })
    );
  });

  it("isolates GET /api/products & /api/reports between COMPANY and PCD scopes and registers PCD sidebar links", async () => {
    // Non-admin blocked from ?scope=PCD on /api/products and pcd reports on /api/reports
    const asmPcdProducts = await getProducts(
      new NextRequest("http://localhost:5555/api/products?scope=PCD", {
        headers: { Authorization: `Bearer ${tokenFor(Role.ASM)}` },
      }),
      { params: {} }
    );
    expect(asmPcdProducts.status).toBe(403);

    const asmCompanyProducts = await getProducts(
      new NextRequest("http://localhost:5555/api/products", {
        headers: { Authorization: `Bearer ${tokenFor(Role.ASM)}` },
      }),
      { params: {} }
    );
    expect(asmCompanyProducts.status).toBe(200);
    expect(mockProductFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ inventoryScope: "COMPANY" }),
      })
    );

    const asmPcdReport = await getReports(
      new NextRequest("http://localhost:5555/api/reports?report=pcd-stock-rate-card", {
        headers: { Authorization: `Bearer ${tokenFor(Role.ASM)}` },
      }),
      { params: {} }
    );
    expect(asmPcdReport.status).toBe(403);

    const adminPcdReport = await getReports(
      new NextRequest("http://localhost:5555/api/reports?report=pcd-stock-rate-card", {
        headers: { Authorization: `Bearer ${tokenFor(Role.ADMIN)}` },
      }),
      { params: {} }
    );
    expect(adminPcdReport.status).toBe(200);

    // Sidebar links wired across associated categories
    const codes = new Set(INITIAL_MODULES_DATA.map((m) => m.code));
    expect(codes.has("NAV_PCD_FRANCHISE")).toBe(true);
    expect(codes.has("NAV_PCD_TERRITORY_LOCKS")).toBe(true);
    expect(codes.has("NAV_PCD_REPORTS")).toBe(true);
    expect(codes.has("NAV_PCD_LEGAL_DMS")).toBe(true);
  });
});
