import { Role } from "@prisma/client";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";

jest.mock("../lib/db", () => {
  const mockTxChemistAuditCreateMany = jest.fn().mockResolvedValue({ count: 1 });
  const mockTxVisitCreate = jest.fn().mockImplementation(async ({ data }: any) => ({
    id: data.id,
    durationMinutes: data.durationMinutes,
    cqsScore: data.cqsScore,
    boxesPlaced: data.boxesPlaced,
    locationUnavailable: data.locationUnavailable,
    latitude: data.latitude,
    longitude: data.longitude,
    photoPath: data.photoPath,
  }));

  return {
    __mockTxChemistAuditCreateMany: mockTxChemistAuditCreateMany,
    db: {
      employee: {
        findUnique: jest.fn().mockResolvedValue({
          id: "emp-1",
          userId: "u-mr1",
          firstName: "Aarav",
          lastName: "Reddy",
          manager: { userId: "u-asm1" },
        }),
      },
      chemist: {
        findUnique: jest.fn().mockResolvedValue({
          id: "11111111-1111-4111-8111-111111111111",
          name: "Sri Sai Pharmacy",
          latitude: 17.44,
          longitude: 78.48,
        }),
      },
      invoice: {
        findMany: jest.fn(),
      },
      chemistStockAudit: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      workflowSettings: {
        findUnique: jest.fn().mockResolvedValue({
          id: "singleton",
          enforceTourPlan: false,
          requirePhoto: false,
        }),
      },
      visit: {
        findFirst: jest.fn().mockResolvedValue(null),
        findUnique: jest.fn(),
      },
      locationLog: { findFirst: jest.fn().mockResolvedValue(null) },
      tourPlanDay: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn(async (cb: any) => {
        const tx = {
          visit: { create: mockTxVisitCreate },
          locationLog: { create: jest.fn() },
          lead: { create: jest.fn() },
          sample: { create: jest.fn() },
          sampleInventory: { updateMany: jest.fn() },
          gift: { create: jest.fn() },
          giftCatalog: { updateMany: jest.fn() },
          competitorLog: { createMany: jest.fn() },
          chemistStockAudit: { createMany: mockTxChemistAuditCreateMany },
        };
        return cb(tx);
      }),
    },
  };
});

jest.mock("../services/visit-deduplication-agents.service", () => ({
  VisitDeduplicationAgentsService: {
    findExistingDuplicateVisit: jest.fn().mockResolvedValue({ isDuplicate: false }),
  },
}));
jest.mock("../services/nearby-chemist-agents.service", () => ({
  NearbyChemistAgentsService: {
    syncScheduledStopOnVisit: jest.fn().mockResolvedValue({ tourPlanSynced: false }),
  },
}));
jest.mock("../services/cache.service", () => ({
  CacheService: { invalidate: jest.fn() },
}));

import * as dbMod from "../lib/db";
import { GET as getInvoicedMedicines } from "../app/api/chemists/invoiced-medicines/route";
import { POST as createVisit } from "../app/api/mr/visits/route";

const mockDb = (dbMod as any).db;
const mockTxChemistAuditCreateMany = (dbMod as any).__mockTxChemistAuditCreateMany as jest.Mock;

function mrToken(): string {
  return jwt.sign(
    { sub: "u-mr1", role: Role.MR, email: "mr@test.com" },
    process.env.JWT_ACCESS_SECRET || "test-access-secret"
  );
}

describe("Chemist Leftover Stock API Routes — Compulsory Server Validation & Persistence", () => {
  const chemistId = "11111111-1111-4111-8111-111111111111";
  const prodId = "22222222-2222-4222-8222-222222222222";

  beforeEach(() => {
    jest.clearAllMocks();
    mockDb.chemist.findUnique.mockResolvedValue({
      id: chemistId,
      name: "Sri Sai Pharmacy",
      latitude: 17.44,
      longitude: 78.48,
    });
    mockDb.chemistStockAudit.findMany.mockResolvedValue([]);
  });

  it("returns requiresLeftoverCount=false when chemist has no invoices, and allows POST /api/mr/visits without leftoverStock", async () => {
    mockDb.invoice.findMany.mockResolvedValueOnce([]);
    const getReq = new NextRequest(
      `http://localhost/api/chemists/invoiced-medicines?chemistId=${chemistId}`,
      { headers: { Authorization: `Bearer ${mrToken()}` } }
    );
    const getRes = await getInvoicedMedicines(getReq, { params: {} });
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.data.requiresLeftoverCount).toBe(false);

    mockDb.invoice.findMany.mockResolvedValueOnce([]);
    const fd = new FormData();
    fd.append("chemistId", chemistId);
    fd.append("purpose", "First visit");
    fd.append("latitude", "17.44");
    fd.append("longitude", "78.48");

    const postReq = new NextRequest("http://localhost/api/mr/visits", {
      method: "POST",
      headers: { Authorization: `Bearer ${mrToken()}` },
      body: fd,
    });
    const postRes = await createVisit(postReq, { params: {} });
    expect(postRes.status).toBe(200);
    const postBody = await postRes.json();
    expect(postBody.data.stockAuditsCount).toBe(0);
    expect(mockTxChemistAuditCreateMany).not.toHaveBeenCalled();
  });

  it("blocks POST /api/mr/visits with 400 when invoiced chemist lacks leftoverStock, and persists when provided", async () => {
    const invoicedRows = [
      {
        id: "inv-1",
        invoiceNo: "INV-2026-009",
        createdAt: new Date("2026-12-04T10:00:00Z"),
        order: {
          status: "DELIVERED",
          items: [
            {
              productId: prodId,
              quantity: 20,
              freeQty: 2,
              batchNo: "B9",
              expDate: null,
              product: { name: "CardioMax 10mg", sku: "CM-10", packSize: "1x10" },
            },
          ],
        },
      },
    ];
    mockDb.invoice.findMany.mockResolvedValue(invoicedRows);

    // 1. Attempt without leftoverStock -> blocked 400
    const badFd = new FormData();
    badFd.append("chemistId", chemistId);
    badFd.append("purpose", "Order collection");
    badFd.append("latitude", "17.44");
    badFd.append("longitude", "78.48");

    const badRes = await createVisit(
      new NextRequest("http://localhost/api/mr/visits", {
        method: "POST",
        headers: { Authorization: `Bearer ${mrToken()}` },
        body: badFd,
      }),
      { params: {} }
    );
    expect(badRes.status).toBe(400);
    const badBody = await badRes.json();
    expect(badBody.error.message).toMatch(/Compulsory leftover medicine count missing/i);
    expect(mockTxChemistAuditCreateMany).not.toHaveBeenCalled();

    // 2. Submit exact leftover count = 0 (sold out) -> succeeds 200 & persists audit row
    const okFd = new FormData();
    okFd.append("chemistId", chemistId);
    okFd.append("purpose", "Order collection");
    okFd.append("latitude", "17.44");
    okFd.append("longitude", "78.48");
    okFd.append(
      "leftoverStock",
      JSON.stringify([{ productId: prodId, leftoverQty: 0, notes: "Shelf empty" }])
    );

    const okRes = await createVisit(
      new NextRequest("http://localhost/api/mr/visits", {
        method: "POST",
        headers: { Authorization: `Bearer ${mrToken()}` },
        body: okFd,
      }),
      { params: {} }
    );
    expect(okRes.status).toBe(200);
    const okBody = await okRes.json();
    expect(okBody.data.stockAuditsCount).toBe(1);
    expect(mockTxChemistAuditCreateMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          chemistId,
          productId: prodId,
          employeeId: "emp-1",
          leftoverQty: 0,
          invoicedQtyToDate: 22,
          notes: "Shelf empty",
        }),
      ],
    });

    // 3. Reject empty-string leftoverQty instead of silently coercing Number("") -> 0,
    // and reject leftoverQty > invoiced ceiling when no verification note is supplied
    const blankQtyFd = new FormData();
    blankQtyFd.append("chemistId", chemistId);
    blankQtyFd.append("purpose", "Order collection");
    blankQtyFd.append(
      "leftoverStock",
      JSON.stringify([{ productId: prodId, leftoverQty: "" }])
    );
    const blankRes = await createVisit(
      new NextRequest("http://localhost/api/mr/visits", {
        method: "POST",
        headers: { Authorization: `Bearer ${mrToken()}` },
        body: blankQtyFd,
      }),
      { params: {} }
    );
    expect(blankRes.status).toBe(400);

    const excessNoNoteFd = new FormData();
    excessNoNoteFd.append("chemistId", chemistId);
    excessNoNoteFd.append("purpose", "Order collection");
    excessNoNoteFd.append(
      "leftoverStock",
      JSON.stringify([{ productId: prodId, leftoverQty: 99 }])
    );
    const excessRes = await createVisit(
      new NextRequest("http://localhost/api/mr/visits", {
        method: "POST",
        headers: { Authorization: `Bearer ${mrToken()}` },
        body: excessNoNoteFd,
      }),
      { params: {} }
    );
    expect(excessRes.status).toBe(400);
    const excessBody = await excessRes.json();
    expect(excessBody.error.message).toMatch(/Quantity check failed/i);
  });
});
