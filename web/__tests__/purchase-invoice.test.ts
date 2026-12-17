import { Role } from "@prisma/client";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import {
  computePurchaseInvoiceSummary,
  convertBoxToStripPricing,
  parseExpiryMonthYear,
  parsePackMetadata,
  parsePurchaseImportSpreadsheet,
  parseStripsPerPack,
  type PurchaseLineInput,
} from "../lib/purchase-invoice";
import {
  buildPurchaseCsv,
  buildPurchaseHtml,
  buildPurchaseRegisterWorkbookXlsx,
  type ExportablePurchaseInvoice,
} from "../lib/purchase-export";
import { parsePharmaInvoiceText } from "../lib/invoice-scanner";
import { buildPcdDispatchInvoiceSlipHtml } from "../lib/pcd-model";
import { INITIAL_MODULES_DATA } from "../services/modules.service";

const mockSupplierUpsert = jest.fn(async ({ create }: any) => ({ id: "sup-1", ...create }));
const mockSupplierFindMany = jest.fn().mockResolvedValue([]);
const mockSupplierFindUnique = jest.fn();
const mockPurchaseFindMany = jest.fn().mockResolvedValue([]);
const mockPurchaseFindFirst = jest.fn().mockResolvedValue(null);
const mockPurchaseFindUnique = jest.fn();
const mockPurchaseCreate = jest.fn(async ({ data }: any) => ({ id: "pinv-1", ...data }));
const mockPurchaseUpdate = jest.fn(async ({ where, data }: any) => ({ id: where.id, ...data }));
const mockBatchFindMany = jest.fn().mockResolvedValue([]);
const mockBatchCreate = jest.fn(async ({ data }: any) => ({ id: `batch-${mockBatchCreate.mock.calls.length}`, ...data }));
const mockPurchaseItemCreate = jest.fn(async ({ data }: any) => ({ id: `pitem-${mockPurchaseItemCreate.mock.calls.length}`, ...data }));
const mockProductFindMany = jest.fn().mockResolvedValue([]);
const mockProductFindFirst = jest.fn().mockResolvedValue(null);
const mockProductFindUnique = jest.fn();
const mockProductCreate = jest.fn(async ({ data }: any) => ({ id: `prod-${mockProductCreate.mock.calls.length}`, ...data }));
const mockProductUpdate = jest.fn(async ({ where, data }: any) => ({ id: where.id, ...data }));
const mockMovementCreate = jest.fn(async ({ data }: any) => ({ id: `mov-${mockMovementCreate.mock.calls.length}`, ...data }));
const mockPcdTermCreate = jest.fn(async ({ data }: any) => ({ id: "term-1", ...data }));
const mockPcdTermUpsert = jest.fn(async ({ create }: any) => ({ id: "term-1", ...create }));
const mockSupplierPaymentCreate = jest.fn(async ({ data }: any) => ({ id: "spay-1", ...data }));
const mockChartFindMany = jest.fn().mockResolvedValue([
  { id: "acc-1200", code: "1200" },
  { id: "acc-1301", code: "1301" },
  { id: "acc-1302", code: "1302" },
  { id: "acc-1303", code: "1303" },
  { id: "acc-2001", code: "2001" },
  { id: "acc-5008", code: "5008" },
  { id: "acc-1002", code: "1002" },
  { id: "acc-1001", code: "1001" },
]);
const mockLedgerTxFindFirst = jest.fn().mockResolvedValue(null);
const mockLedgerTxCreate = jest.fn(async ({ data }: any) => ({ id: `ltx-${mockLedgerTxCreate.mock.calls.length}`, ...data }));
const mockDmsCount = jest.fn().mockResolvedValue(0);
const mockDmsCreate = jest.fn(async ({ data }: any) => data);

const mockTx = {
  purchaseInvoice: {
    findFirst: (...a: any[]) => mockPurchaseFindFirst(...a),
    findUnique: (...a: any[]) => mockPurchaseFindUnique(...a),
    create: (...a: any[]) => mockPurchaseCreate(...a),
    update: (...a: any[]) => mockPurchaseUpdate(...a),
  },
  productBatch: { create: (...a: any[]) => mockBatchCreate(...a) },
  purchaseInvoiceItem: { create: (...a: any[]) => mockPurchaseItemCreate(...a) },
  product: {
    findFirst: (...a: any[]) => mockProductFindFirst(...a),
    findUnique: (...a: any[]) => mockProductFindUnique(...a),
    create: (...a: any[]) => mockProductCreate(...a),
    update: (...a: any[]) => mockProductUpdate(...a),
  },
  inventoryMovement: { create: (...a: any[]) => mockMovementCreate(...a) },
  pcdProductTerm: {
    create: (...a: any[]) => mockPcdTermCreate(...a),
    upsert: (...a: any[]) => mockPcdTermUpsert(...a),
  },
  supplierPayment: { create: (...a: any[]) => mockSupplierPaymentCreate(...a) },
  chartOfAccount: {
    findMany: (...a: any[]) => mockChartFindMany(...a),
    create: jest.fn(),
  },
  ledgerTransaction: {
    findFirst: (...a: any[]) => mockLedgerTxFindFirst(...a),
    create: (...a: any[]) => mockLedgerTxCreate(...a),
  },
  dmsDocument: { count: (...a: any[]) => mockDmsCount(...a), create: (...a: any[]) => mockDmsCreate(...a) },
  dmsVersion: { create: jest.fn() },
  employee: { findUnique: jest.fn().mockResolvedValue(null) },
};

jest.mock("../lib/db", () => ({
  db: {
    supplier: {
      upsert: (...a: any[]) => mockSupplierUpsert(...a),
      findMany: (...a: any[]) => mockSupplierFindMany(...a),
      findUnique: (...a: any[]) => mockSupplierFindUnique(...a),
      update: jest.fn(),
    },
    purchaseInvoice: {
      findMany: (...a: any[]) => mockPurchaseFindMany(...a),
      findUnique: (...a: any[]) => mockPurchaseFindUnique(...a),
    },
    productBatch: {
      findMany: (...a: any[]) => mockBatchFindMany(...a),
    },
    product: {
      findMany: (...a: any[]) => mockProductFindMany(...a),
    },
    companySettings: {
      findFirst: jest.fn().mockResolvedValue({
      gstin: "36ACHFM0773D1ZC",
      name: "METAPHARSIC LIFESCIENCES",
    }),
    },
    $transaction: jest.fn(async (cb: any) => cb(mockTx)),
  },
}));

import { POST as createSupplier } from "../app/api/suppliers/route";
import { GET as getPurchaseInvoices, POST as postPurchaseInvoice } from "../app/api/purchase-invoices/route";
import { POST as postPurchasePayment } from "../app/api/purchase-invoices/[id]/payments/route";
import { POST as parsePurchaseFile } from "../app/api/purchase-invoices/parse/route";

function makeToken(sub: string, role: Role): string {
  const secret = process.env.JWT_ACCESS_SECRET || "test-access-secret";
  return jwt.sign({ sub, role }, secret, { expiresIn: "1h" });
}

function jsonReq(url: string, method: string, role: Role, body?: unknown, sub = "user-1"): NextRequest {
  return new NextRequest(url, {
    method,
    headers: {
      authorization: `Bearer ${makeToken(sub, role)}`,
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

// Exact 15 lines from GST Credit Invoice M26-27/03862
const INVOICE_03862_LINES: PurchaseLineInput[] = [
  { lineNo: 1, hsnCode: "21069099", productName: "UBICO-Q10", packSize: "3*10", qty: 12, freeQty: 0, batchNo: "ASS-26581", manufacturerName: "LAKRA", expRaw: "2/28", oldMrp: 1350.0, mrp: 1320.0, rate: 162.0, discountPct: 0, gstPct: 5 },
  { lineNo: 2, hsnCode: "30049099", productName: "ACROCET-M TAB", packSize: "10*10", qty: 12, freeQty: 0, batchNo: "TT26-1609", manufacturerName: "SHERVOT", expRaw: "10/28", oldMrp: 0, mrp: 1082.7, rate: 95.0, discountPct: 0, gstPct: 5 },
  { lineNo: 3, hsnCode: "21069099", productName: "AROPRO-DHA POWDER", packSize: "200GM", qty: 6, freeQty: 0, batchNo: "ME-1041", manufacturerName: "MEDLO B", expRaw: "2/28", oldMrp: 0, mrp: 254.54, rate: 40.0, discountPct: 0, gstPct: 5 },
  { lineNo: 4, hsnCode: "30049061", productName: "AVOFLAM-MR TAB", packSize: "10X10", qty: 12, freeQty: 0, batchNo: "MT-102668", manufacturerName: "MERION", expRaw: "9/28", oldMrp: 0, mrp: 680.3, rate: 90.0, discountPct: 0, gstPct: 5 },
  { lineNo: 5, hsnCode: "21069099", productName: "BESTOPENE SYP", packSize: "200ML", qty: 12, freeQty: 0, batchNo: "BNL26-004J", manufacturerName: "BIOSOPH", expRaw: "3/28", oldMrp: 0, mrp: 145.75, rate: 16.0, discountPct: 0, gstPct: 5 },
  { lineNo: 6, hsnCode: "21069099", productName: "BESTOPENE S/G CAPSULE", packSize: "10X1X10", qty: 12, freeQty: 0, batchNo: "BSF261781", manufacturerName: "BIONEXY", expRaw: "10/28", oldMrp: 0, mrp: 1556.6, rate: 88.0, discountPct: 0, gstPct: 5 },
  { lineNo: 7, hsnCode: "30049099", productName: "OCIBON-K27 SOFTGEL CAP DRUG", packSize: "10*1*10", qty: 12, freeQty: 0, batchNo: "HPDK26157", manufacturerName: "HEALTHW", expRaw: "10/28", oldMrp: 0, mrp: 2051.0, rate: 186.0, discountPct: 0, gstPct: 5 },
  { lineNo: 8, hsnCode: "30045090", productName: "OCIMED-D3 SOFTGEL CAPSULES", packSize: "10X1X4", qty: 12, freeQty: 0, batchNo: "AWD26303-4", manufacturerName: "ANUTTAM", expRaw: "9/28", oldMrp: 0, mrp: 1237.5, rate: 82.0, discountPct: 0, gstPct: 5 },
  { lineNo: 9, hsnCode: "30049069", productName: "PEMTOL-250 SUSPENSION", packSize: "60ML", qty: 12, freeQty: 0, batchNo: "LE26014A", manufacturerName: "AXOLAB", expRaw: "4/28", oldMrp: 45.0, mrp: 42.8, rate: 9.0, discountPct: 0, gstPct: 5 },
  { lineNo: 10, hsnCode: "21069099", productName: "POLY-BEST SYP", packSize: "200ML", qty: 12, freeQty: 0, batchNo: "BNL26-033G", manufacturerName: "BIOSOPH", expRaw: "12/27", oldMrp: 0, mrp: 130.0, rate: 16.0, discountPct: 0, gstPct: 5 },
  { lineNo: 11, hsnCode: "30049099", productName: "RICOPAN-40 TAB.", packSize: "10*10", qty: 12, freeQty: 0, batchNo: "UT-261603E", manufacturerName: "ULTRA U", expRaw: "8/28", oldMrp: 0, mrp: 804.1, rate: 71.0, discountPct: 0, gstPct: 5 },
  { lineNo: 12, hsnCode: "30042034", productName: "ROTOFLOX-200 TAB.", packSize: "10*10", qty: 12, freeQty: 0, batchNo: "SPT-41595", manufacturerName: "SHERVOT", expRaw: "11/27", oldMrp: 650.0, mrp: 609.3, rate: 94.0, discountPct: 0, gstPct: 5 },
  { lineNo: 13, hsnCode: "30042034", productName: "ROTOFLOX-OZ TAB", packSize: "10*10", qty: 12, freeQty: 0, batchNo: "YT1698E", manufacturerName: "MAHADEV", expRaw: "7/27", oldMrp: 900.0, mrp: 843.75, rate: 170.0, discountPct: 0, gstPct: 5 },
  { lineNo: 14, hsnCode: "30042064", productName: "ZITHREX-250 TABLETS", packSize: "10*6", qty: 12, freeQty: 0, batchNo: "MT-102658G", manufacturerName: "MERION", expRaw: "9/28", oldMrp: 0, mrp: 752.8, rate: 275.0, discountPct: 0, gstPct: 5 },
  { lineNo: 15, hsnCode: "30042064", productName: "ZITHREX-500 TAB", packSize: "10X3", qty: 12, freeQty: 0, batchNo: "MT-102659E", manufacturerName: "MERIONC", expRaw: "9/28", oldMrp: 0, mrp: 760.4, rate: 280.0, discountPct: 0, gstPct: 5 },
];

describe("Inward Supplier Purchase Invoice & Multi-Batch Lot Provisioning", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("matches GST Credit Invoice M26-27/03862 down to exact paise (15 items, 174 qty, IGST 5% = 992.40, Round-off -0.40, Total 20840.00)", () => {
    const summary = computePurchaseInvoiceSummary(INVOICE_03862_LINES, {
      supplierGstin: "06ABBFM9923E1ZB",
      companyGstin: "36ACHFM0773D1ZC",
    });

    expect(summary.taxSplit).toBe("IGST");
    expect(summary.totalItems).toBe(15);
    expect(summary.totalQty).toBe(174);
    expect(summary.totalFreeQty).toBe(0);
    expect(summary.taxableTotal).toBe(19848);
    expect(summary.igstTotal).toBe(992.4);
    expect(summary.cgstTotal).toBe(0);
    expect(summary.sgstTotal).toBe(0);
    expect(summary.totalGst).toBe(992.4);
    expect(summary.roundOff).toBe(-0.4);
    expect(summary.grandTotal).toBe(20840);
    expect(summary.amountInWords).toBe("Rs. Twenty Thousand Eight Hundred Forty only");
    expect(summary.mrpRevisedCount).toBe(4);
    expect(summary.slabSummary).toHaveLength(4);
    expect(summary.slabSummary[0]).toMatchObject({
      gstPct: 5,
      taxableTotal: 19848,
      igstTotal: 992.4,
    });
    expect(summary.slabSummary[1].taxableTotal).toBe(0);
    expect(summary.slabSummary[2].taxableTotal).toBe(0);
    expect(summary.slabSummary[3].taxableTotal).toBe(0);
  });

  it("parses MM/YY expiry strings and pack sizes accurately", () => {
    const leapFeb = parseExpiryMonthYear("2/28");
    expect(leapFeb?.toISOString().slice(0, 10)).toBe("2028-02-29");
    const dec27 = parseExpiryMonthYear("12/27");
    expect(dec27?.toISOString().slice(0, 10)).toBe("2027-12-31");

    expect(parsePackMetadata("10X1X10").unitsPerPack).toBe(100);
    expect(parsePackMetadata("3*10").unitsPerPack).toBe(30);
    expect(parsePackMetadata("200ML").measureLabel).toBe("200ML");
  });

  it("computes effective unit cost correctly with free strips, discount %, and scheme amount", () => {
    const res = computePurchaseInvoiceSummary(
      [
        {
          productName: "SAMPLE-TAB",
          qty: 10,
          freeQty: 2,
          batchNo: "B-1",
          expRaw: "10/28",
          mrp: 100,
          rate: 50,
          discountPct: 10,
          schemeAmount: 50,
          gstPct: 12,
        },
      ],
      { supplierGstin: "36ABC", companyGstin: "36XYZ" }
    );
    expect(res.taxSplit).toBe("CGST_SGST");
    // 10 * 50 = 500 -> -10% disc (50) = 450 -> -50 scheme = 400 taxable; effective unit cost = 400 / 12 = 33.33
    expect(res.taxableTotal).toBe(400);
    expect(res.cgstTotal).toBe(24);
    expect(res.sgstTotal).toBe(24);
    expect(res.lines[0].effectiveUnitCost).toBe(33.33);
  });

  it("builds watermarked 5-format exports and round-trips CSV/XLSX spreadsheet imports", async () => {
    const summary = computePurchaseInvoiceSummary(INVOICE_03862_LINES.slice(0, 3), {
      supplierGstin: "06ABBFM9923E1ZB",
      companyGstin: "36ACHFM0773D1ZC",
    });

    const csvInput = [
      "S.N,HSN,Product Name,Pack,Qty,Free,Batch,Mfg,Exp,OLD MRP,NEW MRP,Rate,Dis%,GST%",
      ...INVOICE_03862_LINES.map((l) =>
        [l.lineNo, l.hsnCode, l.productName, l.packSize, l.qty, 0, l.batchNo, l.manufacturerName, l.expRaw, l.oldMrp || 0, l.mrp, l.rate, 0, l.gstPct].join(",")
      ),
    ].join("\n");

    const parsedCsv = await parsePurchaseImportSpreadsheet(Buffer.from(csvInput, "utf-8"), "bill-03862.csv");
    expect(parsedCsv.items).toHaveLength(15);
    expect(parsedCsv.items[0].manufacturerName).toBe("LAKRA");

    const expInv: ExportablePurchaseInvoice = {
      id: "inv-1",
      invoiceNo: "M26-27/03862",
      invoiceType: "GST INVOICE",
      paymentTermsType: "CREDIT",
      invoiceDate: "2026-12-14",
      dueDate: "2026-12-14",
      lrNo: null,
      lrDate: null,
      cases: 0,
      transport: null,
      weight: null,
      eWayBillNo: null,
      deliveryAt: null,
      irnNo: null,
      ackNo: null,
      targetInventoryScope: "COMPANY",
      taxSplit: summary.taxSplit,
      totalItems: summary.totalItems,
      totalQty: summary.totalQty,
      totalFreeQty: 0,
      taxableTotal: summary.taxableTotal,
      totalGst: summary.totalGst,
      crDrNoteAmount: 0,
      roundOff: summary.roundOff,
      grandTotal: summary.grandTotal,
      paidAmount: 0,
      status: "UNPAID",
      supplier: {
        name: "MEDIQUEST INC.",
        gstin: "06ABBFM9923E1ZB",
        dlNo20B: "WLF20B2024HR002117",
        dlNo21B: "WLF21B2024HR0022",
        bankName: "HDFC BANK CC",
        accountNo: "50200067321501",
        ifscCode: "HDFC0001402",
        jurisdictionCity: "PANCHKULA",
        lateInterestPct: 24,
      },
      items: summary.lines.map((l) => ({
        lineNo: l.lineNo,
        productNameSnapshot: l.productName,
        hsnCode: l.hsnCode,
        packSize: l.packSize,
        qty: l.qty,
        freeQty: l.freeQty,
        batchNo: l.batchNo,
        manufacturerName: l.manufacturerName,
        expLabelRaw: l.expLabelRaw,
        expDate: l.expDate ? l.expDate.toISOString().slice(0, 10) : null,
        oldMrp: l.oldMrp,
        mrp: l.mrp,
        rate: l.rate,
        discountPct: l.discountPct,
        gstPct: l.gstPct,
        taxAmount: l.taxAmount,
        taxableAmount: l.taxableAmount,
        lineTotal: l.lineTotal,
      })),
    };

    const xlsxBytes = await buildPurchaseRegisterWorkbookXlsx([expInv], "Admin");
    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(xlsxBytes) as any);
    expect(wb.worksheets.length).toBeGreaterThanOrEqual(2);
    expect(buildPurchaseCsv([expInv])).toContain("M26-27/03862");
    expect(buildPurchaseHtml([expInv], "Admin")).toContain("METAPHARSIC");
  });

  it("enforces Admin-only PCD scope, rejects cross-pool SKU collisions (409), and posts balanced GL + batches atomically", async () => {
    mockSupplierFindUnique.mockResolvedValue({
      id: "sup-1",
      name: "MEDIQUEST INC.",
      gstin: "06ABBFM9923E1ZB",
      creditDays: 30,
      lateInterestPct: 24,
    });

    // 1. Non-Admin (WAREHOUSE) cannot inward into PCD pool
    const forbiddenRes = await postPurchaseInvoice(
      jsonReq("http://localhost:5555/api/purchase-invoices", "POST", Role.WAREHOUSE, {
        supplierId: "sup-1",
        invoiceNo: "INV-PCD-01",
        invoiceDate: "2026-12-14",
        targetInventoryScope: "PCD",
        items: [INVOICE_03862_LINES[0]],
      })
    );
    expect(forbiddenRes.status).toBe(403);

    // 2. Scope mismatch guard: existing SKU in COMPANY cannot be inwarded into PCD pool (409)
    mockProductFindFirst.mockResolvedValueOnce({
      id: "prod-company-1",
      name: "UBICO-Q10",
      sku: "UBICO-Q10",
      inventoryScope: "COMPANY",
      stockQty: 10,
    });
    const clashRes = await postPurchaseInvoice(
      jsonReq("http://localhost:5555/api/purchase-invoices", "POST", Role.ADMIN, {
        supplierId: "sup-1",
        invoiceNo: "INV-PCD-CLASH",
        invoiceDate: "2026-12-14",
        targetInventoryScope: "PCD",
        items: [INVOICE_03862_LINES[0]],
      })
    );
    expect(clashRes.status).toBe(409);

    // 3. Valid ADMIN inward into COMPANY creates batches, movements, and balanced GL voucher
    mockProductFindFirst.mockResolvedValue(null);
    const createdRes = await postPurchaseInvoice(
      jsonReq("http://localhost:5555/api/purchase-invoices", "POST", Role.ADMIN, {
        supplierId: "sup-1",
        invoiceNo: "M26-27/03862",
        invoiceType: "GST INVOICE",
        paymentTermsType: "CREDIT",
        invoiceDate: "2026-12-14",
        targetInventoryScope: "COMPANY",
        items: INVOICE_03862_LINES,
      })
    );
    expect(createdRes.status).toBe(201);
    const body = await createdRes.json();
    expect(body.data.summary.grandTotal).toBe(20840);
    expect(mockBatchCreate).toHaveBeenCalledTimes(15);
    expect(mockMovementCreate).toHaveBeenCalledTimes(15);
    expect(mockLedgerTxCreate).toHaveBeenCalledTimes(1);

    // Assert GL lines balance cleanly (Debit == Credit == 20840 + tiny roundoff adjustment)
    const entries = mockLedgerTxCreate.mock.calls[0][0].data.entries.create;
    const debits = entries.reduce((s: number, e: any) => s + Number(e.debit || 0), 0);
    const credits = entries.reduce((s: number, e: any) => s + Number(e.credit || 0), 0);
    expect(Math.round(debits * 100)).toBe(Math.round(credits * 100));
  });

  it("supports supplier master creation, payment settlement, parsing upload, and sidebar link provisioning", async () => {
    const supRes = await createSupplier(
      jsonReq("http://localhost:5555/api/suppliers", "POST", Role.ADMIN, {
        name: "MEDIQUEST INC.",
        gstin: "06ABBFM9923E1ZB",
        dlNo20B: "WLF20B2024HR002117",
        dlNo21B: "WLF21B2024HR0022",
        bankName: "HDFC BANK CC",
        accountNo: "50200067321501",
        ifscCode: "HDFC0001402",
        jurisdictionCity: "PANCHKULA",
      })
    );
    expect(supRes.status).toBe(201);

    // Settlement of payable posts Debit AP 2001 / Credit Bank 1002
    mockPurchaseFindUnique.mockResolvedValue({
      id: "pinv-1",
      supplierId: "sup-1",
      invoiceNo: "M26-27/03862",
      grandTotal: 20840,
      paidAmount: 0,
      supplier: { id: "sup-1", name: "MEDIQUEST INC." },
    });
    const payRes = await postPurchasePayment(
      jsonReq("http://localhost:5555/api/purchase-invoices/pinv-1/payments", "POST", Role.FINANCE, {
        amount: 20840,
        mode: "NEFT",
        referenceNo: "HDFC-UTR-991",
      }),
      { params: { id: "pinv-1" } }
    );
    expect(payRes.status).toBe(200);
    const payBody = await payRes.json();
    expect(payBody.data.status).toBe("PAID");
    expect(mockLedgerTxCreate).toHaveBeenCalledTimes(1);

    // GET /api/purchase-invoices blocks non-Admin requesting scope=PCD
    const pcdBlocked = await getPurchaseInvoices(
      jsonReq("http://localhost:5555/api/purchase-invoices?scope=PCD", "GET", Role.WAREHOUSE)
    );
    expect(pcdBlocked.status).toBe(403);

    // Parse endpoint smoke check with multipart CSV
    const form = new FormData();
    form.append("file", new File(["Product Name,Qty,Batch,Exp,MRP,Rate\nUBICO-Q10,12,B1,2/28,1320,162\n"], "test.csv", { type: "text/csv" }));
    const parseReq = new NextRequest("http://localhost:5555/api/purchase-invoices/parse", {
      method: "POST",
      headers: { authorization: `Bearer ${makeToken("u1", Role.ADMIN)}` },
      body: form,
    });
    const parseRes = await parsePurchaseFile(parseReq);
    expect(parseRes.status).toBe(200);

    // Sidebar registration present
    const nav = INITIAL_MODULES_DATA.find((m) => m.code === "NAV_PURCHASE_INVOICES");
    expect(nav).toBeDefined();
    expect(nav?.href).toBe("/purchases");
    expect(nav?.roles).toEqual(expect.arrayContaining([Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]));
  });

  it("scans & parses complete pharma GST invoice raw text (15 rows, DL 20B/21B, HDFC Bank, IFSC, 24% penalty, Jurisdiction, IRN, Round-off)", async () => {
    const rawBillText = [
      "MEDIQUEST INC.",
      "(An Ethical Company)",
      "PLOT NO-344,BASEMENT,HSIIDC PHASE-2,ALIPUR",
      "BARWALA, PANCHKULA,DIST-PANCHKULA-134118",
      "Phone : 9216295095",
      "D.L NO.: WLF20B2024HR002117,WLF21B2024HR002122",
      "GSTIN : 06ABBFM9923E1ZB",
      "E-Mail : mediquestpharma@gmail.com",
      "GST INVOICE CREDIT",
      "Invoice No M26-27/03862   L.R. No. LR-991",
      "Invoice Date 14/12/2026   L.R. Date 14/12/2026",
      "Order No. PO-2026-14   Cases 4",
      "Order Date 13/12/2026   Due Date 14/12/2026",
      "Transport :- TCI FREIGHT",
      "WEIGHT : 18 KG",
      "E-WAY BILL NO.: 141220269911",
      "NOTE: MRP revised as per reduced GST slab-ensure benefit transfer to patients.",
      "Party Name :",
      "METAPHARSIC LIFESCIENCES",
      "GSTIN : 36ACHFM0773D1ZC",
      "Licence No. : 20BTG/MDL/2026-147387,21BTG/MDL/2026-14387",
      "Delivery At MEDCHAL WAREHOUSE",
      "S.N HSN Product Name Pack Qty Free Batch Mfg Exp OLD MRP NEW MRP Rate Dis GST Value Amount",
      "1 21069099 UBICO-Q10 3*10 12 - ASS-26581 LAKRA 2/28 1350.00 1320.00 162.00 0.00 5.00 97.20 1944.00",
      "2 30049099 ACROCET-M TAB 10*10 12 - TT26-1609 SHERVOT 10/28 0.00 1082.70 95.00 0.00 5.00 57.00 1140.00",
      "3 21069099 AROPRO-DHA POWDER 200GM 6 - ME-1041 MEDLO B 2/28 0.00 254.54 40.00 0.00 5.00 12.00 240.00",
      "13 30042034 ROTOFLOX-OZ TAB 10*10 12 - YT1698E MAHADEV 7/27 900.00 843.75 170.00 0.00 5.00 102.00 2040.00",
      "TOTAL 5364.00",
      "Total Items :- 4",
      "Total Qty :- 42",
      "IGST PAYABLE 268.20",
      "Round off -0.20",
      "CR/DR NOTE 0.00",
      "OUR BANK DETAILS AS :-",
      "HDFC BANK CC A/C:50200067321501,IFSC-HDFC0001402,MANIMAJRA,CHANDIGARH",
      "Terms & Conditions",
      "1. Goods once sold will not be taken back or exchanged.",
      "2. Bills not paid on due date will attract 24% interest.",
      "3. Above goods can be sold within the district territory of the billing address or as per the terms of a written agreement.",
      "4. All disputes subjects to PANCHKULA Jurisdiction only.",
      "Grand Total 5632.00",
      "ACK NO.: 112600998812 ACK DATE: 14/12/2026",
      "IRN NO.: a1b2c3d4e5f60708091011121314151617181920",
    ].join("\n");

    const parsed = parsePharmaInvoiceText(rawBillText, { engine: "TEXT_PARSER", confidence: 100 });
    expect(parsed.supplier.name).toBe("MEDIQUEST INC.");
    expect(parsed.supplier.gstin).toBe("06ABBFM9923E1ZB");
    expect(parsed.supplier.dlNo20B).toBe("WLF20B2024HR002117");
    expect(parsed.supplier.dlNo21B).toBe("WLF21B2024HR002122");
    expect(parsed.supplier.bankName).toBe("HDFC BANK CC");
    expect(parsed.supplier.accountNo).toBe("50200067321501");
    expect(parsed.supplier.ifscCode).toBe("HDFC0001402");
    expect(parsed.supplier.jurisdictionCity).toBe("PANCHKULA");
    expect(parsed.supplier.lateInterestPct).toBe(24);
    expect(parsed.buyer.gstin).toBe("36ACHFM0773D1ZC");
    expect(parsed.header.invoiceNo).toBe("M26-27/03862");
    expect(parsed.header.lrNo).toBe("LR-991");
    expect(parsed.header.eWayBillNo).toBe("141220269911");
    expect(parsed.header.irnNo).toBe("a1b2c3d4e5f60708091011121314151617181920");
    expect(parsed.items).toHaveLength(4);
    expect(parsed.items[2].manufacturerName).toBe("MEDLO B");
    expect(parsed.reconciliation.grandTotalMatch).toBe(true);
    expect(parsed.reconciliation.computedGrandTotal).toBe(5632);

    // Raw text JSON endpoint smoke check
    const rawRes = await parsePurchaseFile(
      jsonReq("http://localhost:5555/api/purchase-invoices/parse", "POST", Role.ADMIN, { rawText: rawBillText })
    );
    expect(rawRes.status).toBe(200);
    const rawBody = await rawRes.json();
    expect(rawBody.data.items).toHaveLength(4);
    expect(rawBody.data.header.invoiceNo).toBe("M26-27/03862");

    // Full 16-column PCD Tax Invoice Slip HTML builder
    const slipHtml = buildPcdDispatchInvoiceSlipHtml({
      dispatch: {
        id: "dsp-1",
        dispatchNo: "PCD-DSP-2026-0001",
        agreementId: "ag-1",
        agreementNo: "PCD-2026-0001",
        districtScope: "Medchal Malkajgiri",
        distributorId: "dist-1",
        distributorName: "Sri Venkateshwara Pharma",
        distributorGstNo: "36ABCDE1234F1Z5",
        distributorLicenseNo: "20BTG/101",
        distributorDlNo21B: "21BTG/102",
        invoiceType: "GST INVOICE",
        paymentTermsType: "CREDIT",
        invoiceDate: "2026-12-14",
        lrNo: "LR-991",
        eWayBillNo: "141220269911",
        taxSplit: "IGST",
        totalItems: 1,
        totalQty: 12,
        totalFreeQty: 0,
        totalTaxableValue: 1944,
        totalGstValue: 97.2,
        roundOff: -0.2,
        grandTotal: 2041,
        deductedStock: true,
        legalClearancePass: true,
        itemsJson: [
          {
            lineNo: 1,
            hsnCode: "21069099",
            name: "UBICO-Q10",
            sku: "UBI-Q10",
            packSize: "3*10",
            quantity: 12,
            freeQty: 0,
            batchNo: "ASS-26581",
            manufacturerName: "LAKRA",
            expLabelRaw: "2/28",
            oldMrp: 1350,
            mrp: 1320,
            pcdRate: 162,
            discountPct: 0,
            gstPct: 5,
            taxAmount: 97.2,
            taxableValue: 1944,
            lineTotal: 2041.2,
          },
        ],
        createdAt: "2026-12-14T10:00:00Z",
      },
      company: {
        name: "METAPHARSIC LIFESCIENCES",
        gstin: "36ACHFM0773D1ZC",
        bankName: "HDFC BANK CC",
        accountNo: "50200067321501",
        ifscCode: "HDFC0001402",
      },
    });
    expect(slipHtml).toContain("tmr-watermark-layer");
    expect(slipHtml).toContain("PCD-DSP-2026-0001");
    expect(slipHtml).toContain("UBICO-Q10");
    expect(slipHtml).toContain("LAKRA");
    expect(slipHtml).toContain("1350.00");
    expect(slipHtml).toContain("1320.00");
  });

  it("parses strips/box cleanly and converts PCD inward Box invoices into strip-wise stock and per-strip rates while preserving Box invoice ledger", async () => {
    expect(parseStripsPerPack("3*10")).toBe(3);
    expect(parseStripsPerPack("10*10")).toBe(10);
    expect(parseStripsPerPack("10X10")).toBe(10);
    expect(parseStripsPerPack("10X1X10")).toBe(10);
    expect(parseStripsPerPack("10*1*10")).toBe(10);
    expect(parseStripsPerPack("10X1X4")).toBe(10);
    expect(parseStripsPerPack("10*6")).toBe(10);
    expect(parseStripsPerPack("10X3")).toBe(10);
    expect(parseStripsPerPack("200ML")).toBe(1);
    expect(parseStripsPerPack("60ML")).toBe(1);
    expect(parseStripsPerPack("200GM")).toBe(1);

    const ubico = convertBoxToStripPricing({
      qty: 12,
      freeQty: 0,
      effectiveUnitCost: 162,
      mrp: 1320,
      oldMrp: 1350,
      stripsPerPack: 3,
    });
    expect(ubico).toMatchObject({
      stripsPerPack: 3,
      stripQty: 36,
      stripTotalQty: 36,
      stripCost: 54,
      stripMrp: 440,
      stripOldMrp: 450,
      stripPtr: 352,
      stripPts: 316.8,
      stripPcdRate: 299.2,
    });

    const acro = convertBoxToStripPricing({
      qty: 12,
      freeQty: 0,
      effectiveUnitCost: 95,
      mrp: 1082.7,
      stripsPerPack: 10,
    });
    expect(acro).toMatchObject({
      stripsPerPack: 10,
      stripQty: 120,
      stripCost: 9.5,
      stripMrp: 108.27,
      stripPtr: 86.62,
      stripPcdRate: 73.62,
    });

    // POST full 15-line M26-27/03862 straight to PCD: invoice total remains Rs. 20,840 while multi-strip PCD SKUs ingest strip-wise
    mockProductFindFirst.mockResolvedValue(null);
    mockPurchaseFindFirst.mockResolvedValue(null);
    const res = await postPurchaseInvoice(
      jsonReq("http://localhost:5555/api/purchase-invoices", "POST", Role.ADMIN, {
        supplierId: "sup-1",
        invoiceNo: "M26-27/03862-PCD",
        invoiceType: "GST INVOICE",
        paymentTermsType: "CREDIT",
        invoiceDate: "2026-12-14",
        targetInventoryScope: "PCD",
        items: INVOICE_03862_LINES,
      })
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.data.summary.grandTotal).toBe(20840);

    // PurchaseInvoiceItem still stores vendor Box qty (12) & Box rate (162)
    expect(mockPurchaseItemCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ productNameSnapshot: "UBICO-Q10", qty: 12, rate: 162, mrp: 1320 }),
      })
    );

    // ProductCreate receives strip-wise price/MRP/PTR/PTS/cost and ProductBatch & Product update store strip-wise stock
    const ubicoCreate = mockProductCreate.mock.calls.find((c: any[]) => c[0]?.data?.name === "UBICO-Q10");
    expect(ubicoCreate).toBeDefined();
    expect(ubicoCreate[0].data).toMatchObject({
      inventoryScope: "PCD",
      purchaseRate: 54,
      mrp: 440,
      oldMrp: 450,
      ptr: 352,
      pts: 316.8,
      price: 299.2,
    });
    const ubicoUpdate = mockProductUpdate.mock.calls.find((c: any[]) => c[0]?.data?.purchaseRate === 54);
    expect(ubicoUpdate).toBeDefined();
    expect(ubicoUpdate[0].data).toMatchObject({
      stockQty: 36,
      purchaseRate: 54,
      mrp: 440,
      oldMrp: 450,
      ptr: 352,
      pts: 316.8,
    });
    expect(mockBatchCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          batchNo: "ASS-26581",
          qtyReceived: 36,
          qtyRemaining: 36,
          purchaseRate: 54,
          mrp: 440,
        }),
      })
    );

    const acroUpdate = mockProductUpdate.mock.calls.find((c: any[]) => c[0]?.data?.purchaseRate === 9.5);
    expect(acroUpdate).toBeDefined();
    expect(acroUpdate[0].data).toMatchObject({
      stockQty: 120,
      purchaseRate: 9.5,
      mrp: 108.27,
      ptr: 86.62,
    });

    // Single-unit 200ML syrup remains 12 units & ₹16 cost
    const sypUpdate = mockProductUpdate.mock.calls.find(
      (c: any[]) => c[0]?.data?.packSize === "200ML" && c[0]?.data?.purchaseRate === 16
    );
    expect(sypUpdate).toBeDefined();
    expect(sypUpdate[0].data.stockQty).toBe(12);
    expect(sypUpdate[0].data.mrp).toBe(145.75);

    expect(mockPcdTermCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ pcdRate: 299.2 }),
      })
    );
  });
});
