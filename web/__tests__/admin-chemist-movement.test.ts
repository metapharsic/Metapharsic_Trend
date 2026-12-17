import { Role } from "@prisma/client";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";

jest.mock("../lib/db", () => ({
  db: {
    invoice: { findMany: jest.fn().mockResolvedValue([]) },
    chemistStockAudit: { findMany: jest.fn().mockResolvedValue([]) },
    territory: { findMany: jest.fn().mockResolvedValue([]) },
  },
}));

import * as dbMod from "../lib/db";
import {
  buildAdminChemistMovementOverview,
  groupItemsIntoChemistSummaries,
  sortChemistMovementItems,
  sortChemistSummaryRows,
} from "../lib/admin-chemist-movement";
import {
  buildAdminChemistMovementCsv,
  buildAdminChemistMovementHtml,
  buildAdminChemistMovementXlsx,
} from "../lib/admin-chemist-movement-report";
import { GET as getAdminMovement } from "../app/api/admin/chemist-movement/route";

const mockDb = (dbMod as any).db;

function tokenForRole(role: Role): string {
  return jwt.sign(
    { sub: `user-${role}`, role, email: `${role.toLowerCase()}@test.com` },
    process.env.JWT_ACCESS_SECRET || "test-access-secret"
  );
}

describe("Admin-Only Chemist Leftover Stock & Item Movement Progress", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("enforces strict Role.ADMIN access — rejects MD, NSM, ASM, MR, FINANCE with 403", async () => {
    for (const nonAdmin of [Role.MD, Role.NSM, Role.ZSM, Role.RM, Role.ASM, Role.MR, Role.FINANCE]) {
      const req = new NextRequest("http://localhost/api/admin/chemist-movement", {
        headers: { Authorization: `Bearer ${tokenForRole(nonAdmin)}` },
      });
      const res = await getAdminMovement(req, { params: {} });
      expect(res.status).toBe(403);
    }

    const adminReq = new NextRequest("http://localhost/api/admin/chemist-movement", {
      headers: { Authorization: `Bearer ${tokenForRole(Role.ADMIN)}` },
    });
    const adminRes = await getAdminMovement(adminReq, { params: {} });
    expect(adminRes.status).toBe(200);
    const json = await adminRes.json();
    expect(json.data._watermark.company).toBe("METAPHARSIC LIFESCIENCES");
  });

  it("computes multi-invoice + multi-audit sell-through velocity, stock-out reorder & discrepancy cleanly", () => {
    const overview = buildAdminChemistMovementOverview({
      now: new Date("2026-12-10T00:00:00Z"),
      lines: [
        // Chemist 1 - CardioMax: supplied 20+2 on Dec 1, 10+0 on Dec 8 = 32 total
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-001",
          invoiceCreatedAt: new Date("2026-12-01T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-1",
          chemistName: "Sri Sai Pharmacy",
          chemistArea: "Madhapur",
          territoryId: "t-1",
          territoryName: "Hyderabad West",
          region: "South",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 20,
          freeQty: 2,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B1",
        },
        {
          invoiceId: "inv-2",
          invoiceNo: "INV-002",
          invoiceCreatedAt: new Date("2026-12-08T10:00:00Z"),
          orderStatus: "CONFIRMED",
          chemistId: "c-1",
          chemistName: "Sri Sai Pharmacy",
          chemistArea: "Madhapur",
          territoryId: "t-1",
          territoryName: "Hyderabad West",
          region: "South",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 10,
          freeQty: 0,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B2",
        },
        // Chemist 1 - GlucoSafe: supplied 15, leftover 0 -> STOCK_OUT_REORDER
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-001",
          invoiceCreatedAt: new Date("2026-12-01T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-1",
          chemistName: "Sri Sai Pharmacy",
          chemistArea: "Madhapur",
          territoryId: "t-1",
          territoryName: "Hyderabad West",
          region: "South",
          productId: "p-2",
          productName: "GlucoSafe 500",
          sku: "GS-500",
          packSize: "15s",
          quantity: 15,
          freeQty: 0,
          price: 80,
          discountPct: 0,
          gstPct: 12,
          batchNo: "G1",
        },
        // Chemist 2 - CardioMax: supplied 12, never audited -> UNAUDITED
        {
          invoiceId: "inv-3",
          invoiceNo: "INV-003",
          invoiceCreatedAt: new Date("2026-12-06T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-2",
          chemistName: "Apollo Point",
          chemistArea: "Gachibowli",
          territoryId: "t-1",
          territoryName: "Hyderabad West",
          region: "South",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 12,
          freeQty: 0,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B2",
        },
      ],
      audits: [
        // Audit 1 for c-1/p-1 on Dec 5 (10 left -> 12 moved from initial 22)
        {
          auditId: "a-1",
          visitId: "v-1",
          chemistId: "c-1",
          productId: "p-1",
          leftoverQty: 10,
          invoicedQtyToDate: 22,
          previousLeftoverQty: null,
          notes: "Moving fast",
          recordedAt: new Date("2026-12-05T10:00:00Z"),
          mrName: "Aarav Reddy",
        },
        // Audit 2 for c-1/p-1 on Dec 9 (4 left -> 10 + 10 - 4 = 16 moved recently; total 32 supplied - 4 = 28 moved)
        {
          auditId: "a-2",
          visitId: "v-2",
          chemistId: "c-1",
          productId: "p-1",
          leftoverQty: 4,
          invoicedQtyToDate: 32,
          previousLeftoverQty: 10,
          notes: "Only 4 strips left",
          recordedAt: new Date("2026-12-09T10:00:00Z"),
          mrName: "Aarav Reddy",
        },
        // Audit for c-1/p-2 on Dec 9 (0 left -> STOCK_OUT_REORDER)
        {
          auditId: "a-3",
          visitId: "v-2",
          chemistId: "c-1",
          productId: "p-2",
          leftoverQty: 0,
          invoicedQtyToDate: 15,
          previousLeftoverQty: null,
          notes: "Needs refill order",
          recordedAt: new Date("2026-12-09T10:00:00Z"),
          mrName: "Aarav Reddy",
        },
      ],
    });

    expect(overview.kpis.totalInvoicedPairs).toBe(3);
    expect(overview.kpis.auditedPairs).toBe(2);
    expect(overview.kpis.unauditedPairs).toBe(1);
    expect(overview.kpis.stockOutReorderCount).toBe(1);

    const cardioChemist1 = overview.items.find(
      (r) => r.chemistId === "c-1" && r.productId === "p-1"
    )!;
    expect(cardioChemist1.totalSuppliedUnits).toBe(32);
    expect(cardioChemist1.latestLeftoverQty).toBe(4);
    expect(cardioChemist1.cumulativeMovedUnits).toBe(28);
    expect(cardioChemist1.recentMovedUnits).toBe(16);
    expect(cardioChemist1.sellThroughPct).toBe(87.5);
    expect(cardioChemist1.movementStatus).toBe("LOW_STOCK");
    expect(cardioChemist1.timeline).toHaveLength(4); // 2 invoices + 2 audits

    const glucoChemist1 = overview.items.find(
      (r) => r.chemistId === "c-1" && r.productId === "p-2"
    )!;
    expect(glucoChemist1.movementStatus).toBe("STOCK_OUT_REORDER");
    expect(glucoChemist1.sellThroughPct).toBe(100);
    expect(glucoChemist1.suggestedReorderQty).toBeGreaterThan(0);
    expect(glucoChemist1.estimatedMovedValue).toBeGreaterThan(0);
    expect(glucoChemist1.estimatedLeftoverValue).toBe(0);
    expect(glucoChemist1.priorityReason).toContain("0 shelf units remaining");

    expect(overview.byChemist).toHaveLength(2);
    expect(overview.byProduct).toHaveLength(2);
    expect(overview.byTerritory).toHaveLength(1);
    expect(overview.byTerritory![0].territoryName).toBe("Hyderabad West");
    expect(overview.byTerritory![0].unauditedPairsCount).toBe(1);
    expect(overview.insights?.headlineBullets.length).toBeGreaterThanOrEqual(2);
    expect(overview.kpis.suggestedTotalReorderUnits).toBeGreaterThan(0);
  });

  it("generates watermarked XLSX, CSV, and HTML exports cleanly with Chemist Phone for Admin", async () => {
    mockDb.invoice.findMany.mockResolvedValue([]);
    const overview = buildAdminChemistMovementOverview({
      now: new Date("2026-12-10T00:00:00Z"),
      lines: [
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-001",
          invoiceCreatedAt: new Date("2026-12-01T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-1",
          chemistName: "Sri Sai Pharmacy",
          chemistPhone: "9876543210",
          chemistArea: "Madhapur",
          territoryId: "t-1",
          territoryName: "Hyderabad West",
          region: "South",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 10,
          freeQty: 0,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B1",
        },
        {
          invoiceId: "inv-dummy",
          invoiceNo: "INV-002",
          invoiceCreatedAt: new Date("2026-12-02T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-dummy",
          chemistName: "Dummy Phone Meds",
          chemistPhone: "9848011223",
          chemistArea: "Kukatpally",
          territoryId: "t-1",
          territoryName: "Hyderabad West",
          region: "South",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 5,
          freeQty: 0,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B2",
        },
      ],
      audits: [
        {
          auditId: "a-1",
          visitId: "v-1",
          chemistId: "c-1",
          productId: "p-1",
          leftoverQty: 2,
          invoicedQtyToDate: 10,
          previousLeftoverQty: null,
          notes: "Quick moving",
          recordedAt: new Date("2026-12-09T10:00:00Z"),
          mrName: "Aarav Reddy",
        },
      ],
    });

    const xlsx = await buildAdminChemistMovementXlsx(overview, overview.items, "All", "Admin");
    expect(xlsx.byteLength).toBeGreaterThan(2000);

    const ExcelJS = (await import("exceljs")).default;
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(xlsx) as any);

    const ws1 = wb.getWorksheet("Item x Chemist Progress")!;
    expect(ws1.getRow(4).getCell(3).value).toBe("Chemist Phone");
    expect(ws1.getRow(5).getCell(2).value).toBe("Sri Sai Pharmacy");
    expect(ws1.getRow(5).getCell(3).value).toBe("9876543210");
    // Formula indices remain shifted cleanly to H5 / I5 -> col 10 (J5)
    expect((ws1.getRow(5).getCell(10).value as any)?.formula).toBe("MAX(0,H5-I5)");
    // Placeholder dummy number 9848011223 is normalized away to "—"
    expect(ws1.getRow(6).getCell(3).value).toBe("—");

    const ws2 = wb.getWorksheet("Chemist Summary")!;
    expect(ws2.getRow(4).getCell(2).value).toBe("Chemist Phone");
    expect(ws2.getRow(5).getCell(2).value).toBe("9876543210");

    const csv = buildAdminChemistMovementCsv(overview.items, "All", "Admin");
    expect(csv).toContain("Sri Sai Pharmacy");
    expect(csv).toContain("Chemist,Chemist Phone,Territory");
    expect(csv).toContain("9876543210");
    expect(csv).not.toContain("9848011223");
    expect(csv).toContain('"WATERMARK"');

    const html = buildAdminChemistMovementHtml(overview, overview.items, "All", "Admin");
    expect(html).toContain("Sri Sai Pharmacy");
    expect(html).toContain("Ph: 9876543210");
    expect(html).toContain("tmr-watermark-layer");
  });

  it("sorts items strictly by latest MR update first (LATEST_UPDATE default) and builds chronological recentAudits feed", () => {
    const overview = buildAdminChemistMovementOverview({
      now: new Date("2026-12-11T08:00:00Z"),
      lines: [
        {
          invoiceId: "inv-old",
          invoiceNo: "INV-OLD",
          invoiceCreatedAt: new Date("2026-12-01T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-old",
          chemistName: "Alpha Meds",
          chemistArea: "Area A",
          territoryId: "t-1",
          territoryName: "North Zone",
          region: "North",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 20,
          freeQty: 0,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B1",
        },
        {
          invoiceId: "inv-new",
          invoiceNo: "INV-NEW",
          invoiceCreatedAt: new Date("2026-12-05T10:00:00Z"),
          orderStatus: "DELIVERED",
          chemistId: "c-new",
          chemistName: "Zulu Pharmacy",
          chemistArea: "Area B",
          territoryId: "t-1",
          territoryName: "North Zone",
          region: "North",
          productId: "p-1",
          productName: "CardioMax 10",
          sku: "CM-10",
          packSize: "10s",
          quantity: 20,
          freeQty: 0,
          price: 100,
          discountPct: 0,
          gstPct: 12,
          batchNo: "B2",
        },
      ],
      audits: [
        {
          auditId: "aud-older",
          visitId: "v-1",
          chemistId: "c-old",
          productId: "p-1",
          leftoverQty: 0, // STOCK_OUT_REORDER
          invoicedQtyToDate: 20,
          previousLeftoverQty: null,
          notes: "Stock empty days ago",
          recordedAt: new Date("2026-12-06T09:00:00Z"),
          mrName: "Old Rep",
        },
        {
          auditId: "aud-just-now",
          visitId: "v-2",
          chemistId: "c-new",
          productId: "p-1",
          leftoverQty: 12, // STEADY (lower urgency than stock-out, but MOST RECENT update)
          invoicedQtyToDate: 20,
          previousLeftoverQty: null,
          notes: "Just counted during morning call",
          recordedAt: new Date("2026-12-11T07:55:00Z"),
          mrName: "Fresh Rep",
        },
      ],
    });

    // Default sort puts the latest MR update ("Zulu Pharmacy") at index 0
    expect(overview.items[0].chemistName).toBe("Zulu Pharmacy");
    expect(overview.items[1].chemistName).toBe("Alpha Meds");

    // Recent audits chronological feed puts newest update at index 0
    expect(overview.recentAudits?.[0]).toMatchObject({
      auditId: "aud-just-now",
      chemistName: "Zulu Pharmacy",
      leftoverQty: 12,
      mrName: "Fresh Rep",
    });

    // Switching to PRIORITY puts STOCK_OUT_REORDER ("Alpha Meds") first
    const byPriority = sortChemistMovementItems(overview.items, "PRIORITY");
    expect(byPriority[0].chemistName).toBe("Alpha Meds");

    // By Chemist also brings most recently updated chemist first, while PRIORITY brings stock-outs first
    expect(overview.byChemist[0].chemistName).toBe("Zulu Pharmacy");
    const grouped = groupItemsIntoChemistSummaries(overview.items, "PRIORITY");
    expect(grouped[0].chemistName).toBe("Alpha Meds");
    expect(grouped[0].stockOutSkusCount).toBe(1);
    expect(grouped[0].skusPreview).toContain("CardioMax 10");
    expect(sortChemistSummaryRows(grouped, "LATEST_UPDATE")[0].chemistName).toBe("Zulu Pharmacy");
  });
});
