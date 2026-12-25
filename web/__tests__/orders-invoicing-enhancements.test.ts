import { Role } from "@prisma/client";
import { testDb, resetFixture, tokenFor, jsonRequest, readJson, noParams, TestFixture } from "./helpers/api";
import { GET as getBookingContext } from "../app/api/orders/booking-context/route";
import { POST as bulkUpdateStatus } from "../app/api/orders/bulk-status/route";
import { GET as getOrders, POST as createOrder } from "../app/api/orders/secondary/route";
import { GET as getOrderById, PUT as updateOrderById } from "../app/api/orders/[id]/route";
import { GET as getProducts } from "../app/api/products/route";
import { GET as getHistory } from "../app/api/orders/history/route";
import { GET as getInvoices } from "../app/api/invoices/route";
import { GET as getInvoiceById, PUT as updateInvoiceById } from "../app/api/invoices/[id]/route";
import { GET as getInvoicesSummary } from "../app/api/invoices/summary/route";
import { InvoicingService } from "../services/invoicing.service";

describe("Orders & Invoicing Central API Enhancements", () => {
  let fx: TestFixture;

  beforeEach(async () => {
    fx = await resetFixture();
  });

  afterAll(async () => {
    await testDb.$disconnect();
  });

  it("returns chemist credit headroom and active schemes in GET /api/orders/booking-context", async () => {
    await testDb.chemist.update({
      where: { id: fx.chemistId },
      data: { creditLimit: 25000 },
    });

    await testDb.discountScheme.create({
      data: {
        name: "Scheme Test 10+",
        productId: fx.productId,
        minQuantity: 10,
        discountPct: 8,
        isActive: true,
        validFrom: new Date("2025-01-01T00:00:00Z"),
        validTo: new Date("2030-12-31T00:00:00Z"),
      },
    });

    const req = jsonRequest(`/api/orders/booking-context?chemistId=${fx.chemistId}`, {
      token: tokenFor(fx.mrUserId, Role.MR),
    });
    const res = await getBookingContext(req, noParams);
    expect(res.status).toBe(200);
    const body = await readJson(res);
    expect(body.data.chemistCredit.creditLimit).toBe(25000);
    expect(body.data.chemistCredit.availableHeadroom).toBe(25000);
    expect(body.data.activeSchemes.length).toBeGreaterThanOrEqual(1);
    expect(body.data.activeSchemes[0].discountPct).toBe(8);
  });

  it("supports server-side search and bulk status transitions on orders", async () => {
    const createRes = await createOrder(
      jsonRequest("/api/orders/secondary", {
        method: "POST",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: {
          chemistId: fx.chemistId,
          distributorId: fx.distributorId,
          items: [{ productId: fx.productId, quantity: 2 }],
        },
      }),
      noParams
    );
    expect(createRes.status).toBe(201);
    const { order } = (await readJson(createRes)).data;

    // Server-side search finds matching chemist
    const chemist = await testDb.chemist.findUniqueOrThrow({ where: { id: fx.chemistId } });
    const searchHit = await readJson(
      await getOrders(
        jsonRequest(`/api/orders/secondary?search=${encodeURIComponent(chemist.name)}`, {
          token: tokenFor(fx.mrUserId, Role.MR),
        }),
        noParams
      )
    );
    expect(searchHit.data.orders.length).toBe(1);

    const searchMiss = await readJson(
      await getOrders(
        jsonRequest("/api/orders/secondary?search=NonExistentChemistXYZ", {
          token: tokenFor(fx.mrUserId, Role.MR),
        }),
        noParams
      )
    );
    expect(searchMiss.data.orders.length).toBe(0);

    // Bulk status advance PENDING -> CONFIRMED
    const bulkRes = await bulkUpdateStatus(
      jsonRequest("/api/orders/bulk-status", {
        method: "POST",
        token: tokenFor(fx.adminUserId, Role.ADMIN),
        body: { orderIds: [order.id], status: "CONFIRMED" },
      }),
      noParams
    );
    expect(bulkRes.status).toBe(200);
    const bulkBody = await readJson(bulkRes);
    expect(bulkBody.data.updatedCount).toBe(1);

    const updated = await testDb.order.findUnique({ where: { id: order.id } });
    expect(updated?.status).toBe("CONFIRMED");
  });

  it("paginates /api/orders/history and filters overdue invoices + aging buckets", async () => {
    const createRes = await createOrder(
      jsonRequest("/api/orders/secondary", {
        method: "POST",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: {
          chemistId: fx.chemistId,
          distributorId: fx.distributorId,
          items: [{ productId: fx.productId, quantity: 3 }],
        },
      }),
      noParams
    );
    const { invoice } = (await readJson(createRes)).data;

    // Age invoice 45 days back to verify overdue aging
    await testDb.invoice.update({
      where: { id: invoice.id },
      data: { createdAt: new Date(Date.now() - 45 * 24 * 60 * 60 * 1000) },
    });

    const dash = await InvoicingService.getInvoicingDashboard({ cadence: "ALL" });
    expect(dash.agingSummary.overdue30PlusCount).toBeGreaterThanOrEqual(1);
    expect(dash.agingSummary.overdue30PlusAmount).toBeGreaterThan(0);

    const overdueRes = await readJson(
      await getInvoices(
        jsonRequest("/api/invoices?overdueOnly=true", {
          token: tokenFor(fx.adminUserId, Role.ADMIN),
        }),
        noParams
      )
    );
    expect(overdueRes.data.invoices.length).toBeGreaterThanOrEqual(1);

    const histRes = await readJson(
      await getHistory(
        jsonRequest("/api/orders/history?page=1&limit=1&type=INVOICE", {
          token: tokenFor(fx.mrUserId, Role.MR),
        }),
        noParams
      )
    );
    expect(histRes.data.transactions.length).toBe(1);
    expect(histRes.data.pagination.total).toBeGreaterThanOrEqual(1);
    expect(histRes.data.totals.invoicesCount).toBeGreaterThanOrEqual(1);
  });

  it("supports combined Our Product + PCD medicines in one Admin bill and returns separate profit reports while blocking non-admins", async () => {
    await testDb.product.update({
      where: { id: fx.productId },
      data: { ptr: 200, price: 200, purchaseRate: 80, gstPct: 5 },
    });

    const pcdProd = await testDb.product.create({
      data: {
        name: "UBICO-Q10 PCD",
        sku: `UBICO-PCD-${Date.now()}`,
        inventoryScope: "PCD",
        price: 162,
        ptr: 195,
        purchaseRate: 95,
        mrp: 1320,
        gstPct: 5,
        stockQty: 50,
        pcdTerm: {
          create: {
            pcdRate: 162,
            moqUnits: 10,
            isMonopolyEligible: true,
            isActiveForPcd: true,
          },
        },
      },
    });

    // MRs can fetch PCD products for secondary order billing (without confidential cost/margin fields)
    const mrProdRes = await getProducts(
      jsonRequest("/api/products?scope=PCD", { token: tokenFor(fx.mrUserId, Role.MR) }),
      noParams
    );
    expect(mrProdRes.status).toBe(200);

    // Admin sees PCD product with pcdRate and zero Company leakage
    const adminPcdProds = await readJson(
      await getProducts(
        jsonRequest("/api/products?scope=PCD", { token: tokenFor(fx.adminUserId, Role.ADMIN) }),
        noParams
      )
    );
    expect(adminPcdProds.data.products.some((p: any) => p.id === pcdProd.id && p.pcdRate === 162)).toBe(true);
    expect(adminPcdProds.data.products.some((p: any) => p.id === fx.productId)).toBe(false);

    // Non-admin cannot book PCD or combined Company + PCD bill
    const mrMixedRes = await createOrder(
      jsonRequest("/api/orders/secondary", {
        method: "POST",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: {
          chemistId: fx.chemistId,
          distributorId: fx.distributorId,
          items: [
            { productId: fx.productId, quantity: 1 },
            { productId: pcdProd.id, quantity: 2 },
          ],
        },
      }),
      noParams
    );
    expect(mrMixedRes.status).toBe(201);

    // Admin successfully books BOTH Our Company product (PTR 200) and PCD product (PTR 195, ignoring pcdRate 162) in ONE BILL
    const combinedRes = await createOrder(
      jsonRequest("/api/orders/secondary", {
        method: "POST",
        token: tokenFor(fx.adminUserId, Role.ADMIN),
        body: {
          chemistId: fx.chemistId,
          distributorId: fx.distributorId,
          items: [
            { productId: fx.productId, quantity: 3 },
            { productId: pcdProd.id, quantity: 4 },
          ],
        },
      }),
      noParams
    );
    expect(combinedRes.status).toBe(201);
    const combinedData = (await readJson(combinedRes)).data;
    const compLine = combinedData.order.items.find((it: any) => it.productId === fx.productId);
    const pcdLine = combinedData.order.items.find((it: any) => it.productId === pcdProd.id);
    expect(Number(compLine.price)).toBe(200);
    expect(Number(pcdLine.price)).toBe(195);

    const updatedPcdProd = await testDb.product.findUniqueOrThrow({ where: { id: pcdProd.id } });
    expect(updatedPcdProd.stockQty).toBe(44);

    const pcdMov = await testDb.inventoryMovement.findFirst({
      where: { productId: pcdProd.id, type: "PCD_DISPATCH" },
      orderBy: { createdAt: "desc" },
    });
    expect(pcdMov?.delta).toBe(-4);
    const compMov = await testDb.inventoryMovement.findFirst({
      where: { productId: fx.productId, type: "ORDER_DEDUCTION" },
      orderBy: { createdAt: "desc" },
    });
    expect(compMov?.delta).toBe(-3);

    // Admin sees combined bill (`billingScope: MIXED`) in default ALL view; non-admin sees 0 PCD/mixed orders
    const adminOrders = await readJson(
      await getOrders(
        jsonRequest("/api/orders/secondary", { token: tokenFor(fx.adminUserId, Role.ADMIN) }),
        noParams
      )
    );
    expect(adminOrders.data.orders.some((o: any) => o.id === combinedData.order.id && o.billingScope === "MIXED")).toBe(true);

    const mrOrders = await readJson(
      await getOrders(
        jsonRequest("/api/orders/secondary", { token: tokenFor(fx.mrUserId, Role.MR) }),
        noParams
      )
    );
    expect(mrOrders.data.orders.some((o: any) => o.id === combinedData.order.id)).toBe(false);

    // Invoices API reports SEPARATE profit metrics for Our Products vs PCD Products
    const invRes = await readJson(
      await getInvoices(
        jsonRequest("/api/invoices", { token: tokenFor(fx.adminUserId, Role.ADMIN) }),
        noParams
      )
    );
    const invRow = invRes.data.invoices.find((i: any) => i.orderId === combinedData.order.id);
    expect(invRow.billingScope).toBe("MIXED");
    // Our: rev 3*200=600, cost 3*80=240, profit 360 (60%)
    expect(invRow.companyRevenue).toBe(600);
    expect(invRow.companyCost).toBe(240);
    expect(invRow.companyProfitAmount).toBe(360);
    // PCD (billed at PTR 195): rev 4*195=780, cost 4*95=380, profit 400
    expect(invRow.pcdRevenue).toBe(780);
    expect(invRow.pcdCost).toBe(380);
    expect(invRow.pcdProfitAmount).toBe(400);
    // Combined sums reconcile cleanly
    expect(invRow.revenue).toBe(1380);
    expect(invRow.profitAmount).toBe(760);

    expect(invRes.data.totals.companyRevenue).toBe(800);
    expect(invRes.data.totals.companyProfitAmount).toBe(480);
    expect(invRes.data.totals.pcdRevenue).toBe(1170);
    expect(invRes.data.totals.pcdProfitAmount).toBe(600);

    // Summary filter for PCD finds the combined order cleanly
    const pcdSumRes = await readJson(
      await getInvoicesSummary(
        jsonRequest("/api/invoices/summary?scope=PCD", { token: tokenFor(fx.adminUserId, Role.ADMIN) }),
        noParams
      )
    );
    expect(pcdSumRes.data.summary.totalInvoicesCount).toBe(2);

    // Non-admin still blocked from inspecting or editing combined bill by ID
    const mrGetOrderRes = await getOrderById(
      jsonRequest(`/api/orders/${combinedData.order.id}`, { token: tokenFor(fx.mrUserId, Role.MR) }),
      { params: { id: combinedData.order.id } }
    );
    expect(mrGetOrderRes.status).toBe(403);

    // Admin can update combined bill items cleanly while keeping PTR pricing for both pools
    const editCombinedRes = await updateOrderById(
      jsonRequest(`/api/orders/${combinedData.order.id}`, {
        method: "PUT",
        token: tokenFor(fx.adminUserId, Role.ADMIN),
        body: {
          items: [
            { productId: fx.productId, quantity: 2 },
            { productId: pcdProd.id, quantity: 5 },
          ],
        },
      }),
      { params: { id: combinedData.order.id } }
    );
    expect(editCombinedRes.status).toBe(200);
    const editedCombinedData = (await readJson(editCombinedRes)).data;
    const editedPcdLine = editedCombinedData.order.items.find((it: any) => it.productId === pcdProd.id);
    expect(Number(editedPcdLine.price)).toBe(195);

    // MR can view, filter, and edit THEIR OWN mixed OUR+PCD invoice within 2 days (48h)
    const mrOwnData = (await readJson(mrMixedRes)).data;
    const mrViewOwnOrder = await getOrderById(
      jsonRequest(`/api/orders/${mrOwnData.order.id}`, { token: tokenFor(fx.mrUserId, Role.MR) }),
      { params: { id: mrOwnData.order.id } }
    );
    expect(mrViewOwnOrder.status).toBe(200);

    const mrViewOwnInv = await getInvoiceById(
      jsonRequest(`/api/invoices/${mrOwnData.invoice.id}`, { token: tokenFor(fx.mrUserId, Role.MR) }),
      { params: { id: mrOwnData.invoice.id } }
    );
    expect(mrViewOwnInv.status).toBe(200);

    const mrPcdInvList = await readJson(
      await getInvoices(
        jsonRequest("/api/invoices?scope=PCD", { token: tokenFor(fx.mrUserId, Role.MR) }),
        noParams
      )
    );
    expect(mrPcdInvList.data.invoices.some((i: any) => i.id === mrOwnData.invoice.id)).toBe(true);
    expect(mrPcdInvList.data.invoices.some((i: any) => i.orderId === combinedData.order.id)).toBe(false);

    const mrPcdSummary = await getInvoicesSummary(
      jsonRequest("/api/invoices/summary?scope=PCD", { token: tokenFor(fx.mrUserId, Role.MR) }),
      noParams
    );
    expect(mrPcdSummary.status).toBe(200);

    const mrPcdHistory = await getHistory(
      jsonRequest("/api/orders/history?scope=PCD", { token: tokenFor(fx.mrUserId, Role.MR) }),
      noParams
    );
    expect(mrPcdHistory.status).toBe(200);

    // Edit within 2 days succeeds (and invoice.createdAt cannot be altered by MR)
    const originalInvDate = new Date(mrOwnData.invoice.createdAt);
    const mrEditInvOk = await updateInvoiceById(
      jsonRequest(`/api/invoices/${mrOwnData.invoice.id}`, {
        method: "PUT",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: {
          transport: "Local Bike",
          date: "2030-01-01T00:00:00.000Z",
          items: [
            { productId: fx.productId, quantity: 1, price: 200, discountPct: 0, gstPct: 5, freeQty: 0 },
            { productId: pcdProd.id, quantity: 3, price: 195, discountPct: 0, gstPct: 5, freeQty: 0 },
          ],
        },
      }),
      { params: { id: mrOwnData.invoice.id } }
    );
    expect(mrEditInvOk.status).toBe(200);
    const afterMrEdit = await testDb.invoice.findUniqueOrThrow({ where: { id: mrOwnData.invoice.id } });
    expect(Math.abs(afterMrEdit.createdAt.getTime() - originalInvDate.getTime())).toBeLessThan(1000);

    const mrEditOrderOk = await updateOrderById(
      jsonRequest(`/api/orders/${mrOwnData.order.id}`, {
        method: "PUT",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: {
          items: [
            { productId: fx.productId, quantity: 2 },
            { productId: pcdProd.id, quantity: 2 },
          ],
        },
      }),
      { params: { id: mrOwnData.order.id } }
    );
    expect(mrEditOrderOk.status).toBe(200);

    // Backdate invoice > 48 hours -> MR edit strictly blocked (403) on BOTH endpoints
    await testDb.invoice.update({
      where: { id: mrOwnData.invoice.id },
      data: { createdAt: new Date(Date.now() - 49 * 60 * 60 * 1000) },
    });

    const mrEditInvExpired = await updateInvoiceById(
      jsonRequest(`/api/invoices/${mrOwnData.invoice.id}`, {
        method: "PUT",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: { transport: "Should Fail" },
      }),
      { params: { id: mrOwnData.invoice.id } }
    );
    expect(mrEditInvExpired.status).toBe(403);

    const mrEditOrderExpired = await updateOrderById(
      jsonRequest(`/api/orders/${mrOwnData.order.id}`, {
        method: "PUT",
        token: tokenFor(fx.mrUserId, Role.MR),
        body: {
          items: [{ productId: fx.productId, quantity: 1 }],
        },
      }),
      { params: { id: mrOwnData.order.id } }
    );
    expect(mrEditOrderExpired.status).toBe(403);
  });
});
