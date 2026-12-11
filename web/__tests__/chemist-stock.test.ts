import {
  aggregateInvoicedMedicines,
  computeEstimatedSellThrough,
  evaluateLeftoverQuantityCheck,
  validateCompulsoryLeftoverCounts,
} from "../lib/chemist-stock";

describe("Compulsory Chemist Leftover Stock — Rules & Sell-Through Logic", () => {
  const jan1 = new Date("2026-12-01T10:00:00.000Z");
  const dec5 = new Date("2026-12-05T10:00:00.000Z");
  const dec8 = new Date("2026-12-08T10:00:00.000Z");

  it("marks chemist un-required when zero non-cancelled invoices exist", () => {
    const emptyCtx = aggregateInvoicedMedicines({
      chemistId: "chem-1",
      chemistName: "New Medical Store",
      lines: [],
      priorAudits: [],
    });
    expect(emptyCtx.hasInvoices).toBe(false);
    expect(emptyCtx.requiresLeftoverCount).toBe(false);
    expect(emptyCtx.items).toEqual([]);

    const cancelledOnlyCtx = aggregateInvoicedMedicines({
      chemistId: "chem-1",
      chemistName: "New Medical Store",
      lines: [
        {
          invoiceId: "inv-cancel",
          invoiceNo: "INV-000",
          invoiceCreatedAt: dec5,
          orderStatus: "CANCELLED",
          productId: "prod-1",
          productName: "CardioMax 10mg",
          sku: "CM-10",
          packSize: "10x10",
          quantity: 10,
          freeQty: 1,
          batchNo: "B1",
          expDate: null,
        },
      ],
      priorAudits: [],
    });
    expect(cancelledOnlyCtx.hasInvoices).toBe(false);
    expect(cancelledOnlyCtx.requiresLeftoverCount).toBe(false);
  });

  it("aggregates distinct invoiced medicines across invoices and tracks post-audit inflows accurately", () => {
    const ctx = aggregateInvoicedMedicines({
      chemistId: "chem-1",
      chemistName: "Sri Sai Pharmacy",
      lines: [
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-2026-001",
          invoiceCreatedAt: jan1,
          orderStatus: "DELIVERED",
          productId: "prod-1",
          productName: "CardioMax 10mg",
          sku: "CM-10",
          packSize: "1x10",
          quantity: 20,
          freeQty: 2,
          batchNo: "B-101",
          expDate: new Date("2028-01-01T00:00:00Z"),
        },
        {
          invoiceId: "inv-2",
          invoiceNo: "INV-2026-002",
          invoiceCreatedAt: dec8,
          orderStatus: "CONFIRMED",
          productId: "prod-1",
          productName: "CardioMax 10mg",
          sku: "CM-10",
          packSize: "1x10",
          quantity: 10,
          freeQty: 1,
          batchNo: "B-202",
          expDate: new Date("2028-06-01T00:00:00Z"),
        },
        {
          invoiceId: "inv-2",
          invoiceNo: "INV-2026-002",
          invoiceCreatedAt: dec8,
          orderStatus: "CONFIRMED",
          productId: "prod-2",
          productName: "GlucoSafe 500",
          sku: "GS-500",
          packSize: "1x15",
          quantity: 30,
          freeQty: 0,
          batchNo: "G-90",
          expDate: null,
        },
      ],
      priorAudits: [
        {
          productId: "prod-1",
          leftoverQty: 8,
          recordedAt: dec5,
        },
      ],
    });

    expect(ctx.hasInvoices).toBe(true);
    expect(ctx.requiresLeftoverCount).toBe(true);
    expect(ctx.invoiceCount).toBe(2);
    expect(ctx.latestInvoiceNo).toBe("INV-2026-002");

    const cardio = ctx.items.find((i) => i.productId === "prod-1")!;
    expect(cardio.totalInvoicedBilledQty).toBe(30);
    expect(cardio.totalInvoicedFreeQty).toBe(3);
    expect(cardio.totalInvoicedUnits).toBe(33);
    expect(cardio.invoiceCount).toBe(2);
    expect(cardio.lastBatchNo).toBe("B-202");
    expect(cardio.previousLeftoverQty).toBe(8);
    expect(cardio.invoicedSinceLastAudit).toBe(11); // Only dec8 invoice (10 + 1) after dec5 audit

    const sellThrough = computeEstimatedSellThrough({
      previousLeftoverQty: cardio.previousLeftoverQty,
      invoicedSinceLastAudit: cardio.invoicedSinceLastAudit,
      currentLeftoverQty: 5,
    });
    expect(sellThrough).toBe(14); // 8 + 11 - 5
  });

  it("enforces compulsory counts strictly for invoiced chemists, allows 0, and rejects missing/negative/float", () => {
    const ctx = aggregateInvoicedMedicines({
      chemistId: "chem-1",
      chemistName: "Sri Sai Pharmacy",
      lines: [
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-1",
          invoiceCreatedAt: dec5,
          orderStatus: "DELIVERED",
          productId: "prod-1",
          productName: "CardioMax 10mg",
          sku: "CM-10",
          packSize: "1x10",
          quantity: 10,
          freeQty: 0,
          batchNo: "B1",
          expDate: null,
        },
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-1",
          invoiceCreatedAt: dec5,
          orderStatus: "DELIVERED",
          productId: "prod-2",
          productName: "GlucoSafe 500",
          sku: "GS-500",
          packSize: "1x10",
          quantity: 5,
          freeQty: 0,
          batchNo: "G1",
          expDate: null,
        },
      ],
      priorAudits: [],
    });

    // Missing prod-2 fails
    const missingRes = validateCompulsoryLeftoverCounts({
      isChemistVisit: true,
      requiredItems: ctx.items,
      submittedItems: [{ productId: "prod-1", leftoverQty: 4 }],
    });
    expect(missingRes.valid).toBe(false);
    if (!missingRes.valid) {
      expect(missingRes.missingProductIds).toEqual(["prod-2"]);
      expect(missingRes.missingProductNames).toEqual(["GlucoSafe 500"]);
    }

    // Negative / decimal rejected
    const negRes = validateCompulsoryLeftoverCounts({
      isChemistVisit: true,
      requiredItems: ctx.items,
      submittedItems: [
        { productId: "prod-1", leftoverQty: -1 },
        { productId: "prod-2", leftoverQty: 2 },
      ],
    });
    expect(negRes.valid).toBe(false);

    const floatRes = validateCompulsoryLeftoverCounts({
      isChemistVisit: true,
      requiredItems: ctx.items,
      submittedItems: [
        { productId: "prod-1", leftoverQty: 2.5 },
        { productId: "prod-2", leftoverQty: 0 },
      ],
    });
    expect(floatRes.valid).toBe(false);

    // Zero (0) + positive integer both accepted cleanly
    const okRes = validateCompulsoryLeftoverCounts({
      isChemistVisit: true,
      requiredItems: ctx.items,
      submittedItems: [
        { productId: "prod-1", leftoverQty: 0, notes: "Sold out on shelf" },
        { productId: "prod-2", leftoverQty: 3 },
      ],
    });
    expect(okRes.valid).toBe(true);
    if (okRes.valid) {
      expect(okRes.entries).toHaveLength(2);
      expect(okRes.entries.find((e) => e.productId === "prod-1")).toMatchObject({
        leftoverQty: 0,
        invoicedQtyToDate: 10,
        notes: "Sold out on shelf",
      });
    }

    // Doctor visit or uninvoiced chemist passes with 0 entries required
    expect(
      validateCompulsoryLeftoverCounts({
        isChemistVisit: false,
        requiredItems: ctx.items,
        submittedItems: [],
      })
    ).toEqual({ valid: true, entries: [] });
  });

  it("checks quantity against invoiced and previous shelf ceiling, blocking typos unless explanation note given", () => {
    const ctx = aggregateInvoicedMedicines({
      chemistId: "chem-1",
      chemistName: "Sri Sai Pharmacy",
      lines: [
        {
          invoiceId: "inv-1",
          invoiceNo: "INV-1",
          invoiceCreatedAt: jan1,
          orderStatus: "DELIVERED",
          productId: "prod-1",
          productName: "CardioMax 10mg",
          sku: "CM-10",
          packSize: "1x10",
          quantity: 20,
          freeQty: 0,
          batchNo: "B1",
          expDate: null,
        },
      ],
      priorAudits: [{ productId: "prod-1", leftoverQty: 8, recordedAt: dec5 }],
    });

    const item = ctx.items[0];
    const okCheck = evaluateLeftoverQuantityCheck(item, 5);
    expect(okCheck.exceedsExpectedStep).toBe(false);
    expect(okCheck.movedSinceLastAudit).toBe(3);

    const highCheck = evaluateLeftoverQuantityCheck(item, 15);
    expect(highCheck.exceedsExpectedStep).toBe(true);
    expect(highCheck.maxExpectedShelf).toBe(8);
    expect(highCheck.warningMessage).toContain("exceeds expected shelf max 8");

    // Without note -> rejected by quantity check
    const rejected = validateCompulsoryLeftoverCounts({
      isChemistVisit: true,
      requiredItems: ctx.items,
      submittedItems: [{ productId: "prod-1", leftoverQty: 15 }],
    });
    expect(rejected.valid).toBe(false);
    if (!rejected.valid) {
      expect(rejected.message).toMatch(/Quantity check failed/i);
    }

    // With explicit explanation note -> accepted so Admin sees COUNT_DISCREPANCY if applicable
    const acceptedWithNote = validateCompulsoryLeftoverCounts({
      isChemistVisit: true,
      requiredItems: ctx.items,
      submittedItems: [{ productId: "prod-1", leftoverQty: 15, notes: "Returned old stock found" }],
    });
    expect(acceptedWithNote.valid).toBe(true);
  });
});
