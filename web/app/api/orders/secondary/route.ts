import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, created, badRequest, notFound, unauthorized, apiError } from "@/lib/api-response";
import { CreateOrderSchema, PaginationSchema } from "@/lib/validators";
import { bestSchemeFor, round2 } from "@/lib/scheme";
import { outstandingBalance, canPlaceOrder } from "@/lib/credit";
import { computeInvoiceTotals, PTR_DISCOUNT_PCT, rateFromMrpDiscount, type InvoicePricingMode } from "@/lib/gst";
import { postAutoLedger, SYSTEM_ACCOUNT_CODES } from "@/lib/ledger";
import { CacheService } from "@/services/cache.service";
import { autoSendInvoiceWhatsApp } from "@/services/invoice-whatsapp.service";


async function getOrders(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const status = searchParams.get("status") ?? undefined;
    const search = searchParams.get("search")?.trim() || undefined;
    const territoryId = searchParams.get("territoryId")?.trim() || undefined;
    const requestedEmployeeId = searchParams.get("employeeId")?.trim() || undefined;
    const from = searchParams.get("from")?.trim() || undefined;
    const to = searchParams.get("to")?.trim() || undefined;
    const unbilledOnly = searchParams.get("unbilledOnly") === "true";
    const rawScope = searchParams.get("scope")?.toUpperCase();
    const scopeFilter: "COMPANY" | "PCD" | "ALL" =
      rawScope === "PCD"
        ? "PCD"
        : rawScope === "COMPANY"
        ? "COMPANY"
        : "ALL";

    const { page, limit } = PaginationSchema.parse({
      page: searchParams.get("page") ?? 1,
      limit: searchParams.get("limit") ?? 20,
    });

    const isManager =
      req.user.role === Role.ADMIN ||
      req.user.role === Role.MD ||
      req.user.role === Role.NSM ||
      req.user.role === Role.ZSM ||
      req.user.role === Role.RM ||
      req.user.role === Role.ASM ||
      req.user.role === Role.FINANCE ||
      req.user.role === Role.WAREHOUSE ||
      req.user.role === Role.MARKETING ||
      req.user.role === Role.HR;

    let employeeFilter: string | undefined;
    if (!isManager) {
      // "My Sales" — an MR sees their own bookings, same scope as their
      // invoices and ledger history (see /api/invoices, /api/orders/history).
      const employee = await db.employee.findUnique({ where: { userId: req.user.sub } });
      if (!employee) return unauthorized("Employee record not found");
      employeeFilter = employee.id;
    } else if (requestedEmployeeId) {
      employeeFilter = requestedEmployeeId;
    }

    const createdAtFilter: { gte?: Date; lte?: Date } = {};
    if (from) {
      const d = new Date(`${from}T00:00:00.000Z`);
      if (!Number.isNaN(d.getTime())) createdAtFilter.gte = d;
    }
    if (to) {
      const d = new Date(`${to}T23:59:59.999Z`);
      if (!Number.isNaN(d.getTime())) createdAtFilter.lte = d;
    }

    const baseScopeWhere: any = {
      ...(employeeFilter ? { employeeId: employeeFilter } : {}),
      ...(territoryId ? { chemist: { territoryId } } : {}),
      ...(createdAtFilter.gte || createdAtFilter.lte ? { createdAt: createdAtFilter } : {}),
      ...(unbilledOnly ? { invoice: null, status: { not: "CANCELLED" } } : {}),
      ...(scopeFilter === "PCD"
        ? { items: { some: { product: { inventoryScope: "PCD" as const } } } }
        : scopeFilter === "COMPANY"
        ? { items: { none: { product: { inventoryScope: "PCD" as const } } } }
        : {}),
      ...(search
        ? {
            OR: [
              { id: { contains: search, mode: "insensitive" as const } },
              { chemist: { name: { contains: search, mode: "insensitive" as const } } },
              { chemist: { billingName: { contains: search, mode: "insensitive" as const } } },
              { chemist: { subArea: { contains: search, mode: "insensitive" as const } } },
              { chemist: { beatName: { contains: search, mode: "insensitive" as const } } },
              { distributor: { name: { contains: search, mode: "insensitive" as const } } },
              { doctor: { fullName: { contains: search, mode: "insensitive" as const } } },
              { invoice: { invoiceNo: { contains: search, mode: "insensitive" as const } } },
              { employee: { firstName: { contains: search, mode: "insensitive" as const } } },
              { employee: { lastName: { contains: search, mode: "insensitive" as const } } },
            ],
          }
        : {}),
    };

    const where = {
      ...baseScopeWhere,
      ...(status ? { status: status as any } : {}),
    };

    const [orders, total, statusGroups] = await Promise.all([
      db.order.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          chemist: {
            select: {
              id: true,
              name: true,
              billingName: true,
              gstNo: true,
              licenseNo: true,
              mobile: true,
              creditLimit: true,
              address: true,
              subArea: true,
              beatName: true,
              territory: { select: { id: true, name: true } },
            },
          },
          doctor: {
            select: {
              id: true,
              fullName: true,
              primarySpecialty: true,
            },
          },
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
            },
          },
          distributor: { select: { id: true, name: true } },
          items: { include: { product: { select: { id: true, name: true, sku: true, inventoryScope: true } } } },
          invoice: { select: { id: true, invoiceNo: true, amount: true, grandTotal: true, paid: true } },
        },
      }),
      db.order.count({ where }),
      // Status tallies must reflect the full scope, not just the current page.
      db.order.groupBy({
        by: ["status"],
        where: baseScopeWhere,
        _count: { _all: true },
      }),
    ]);

    const statusCounts = { PENDING: 0, CONFIRMED: 0, SHIPPED: 0, DELIVERED: 0, CANCELLED: 0 };
    for (const g of statusGroups) {
      statusCounts[g.status as keyof typeof statusCounts] = g._count._all;
    }

    // Attach each order's chemist's current outstanding balance so the list
    // doubles as a running "what's left to collect" view, not just a log.
    const chemistIds = [...new Set(orders.map((o) => o.chemistId).filter(Boolean))] as string[];
    const [chemistOrderItems, chemistCollections] = await Promise.all([
      db.orderItem.findMany({
        where: { order: { chemistId: { in: chemistIds }, status: { not: "CANCELLED" } } },
        select: { price: true, quantity: true, order: { select: { chemistId: true } } },
      }),
      db.collection.findMany({
        where: { chemistId: { in: chemistIds } },
        select: { amount: true, chemistId: true },
      }),
    ]);
    const orderedByChemist = new Map<string, number>();
    for (const item of chemistOrderItems) {
      const key = item.order.chemistId;
      if (!key) continue;
      orderedByChemist.set(key, (orderedByChemist.get(key) ?? 0) + Number(item.price) * item.quantity);
    }
    const collectedByChemist = new Map<string, number>();
    for (const c of chemistCollections) {
      collectedByChemist.set(c.chemistId, (collectedByChemist.get(c.chemistId) ?? 0) + Number(c.amount));
    }

    const ordersWithBalance = orders.map((o) => {
      const hasPcdItem = o.items.some((it) => it.product?.inventoryScope === "PCD");
      const hasCompanyItem = o.items.some((it) => it.product?.inventoryScope !== "PCD");
      return {
        ...o,
        billingScope: hasPcdItem && hasCompanyItem ? "MIXED" : hasPcdItem ? "PCD" : "COMPANY",
        chemistOutstanding: o.chemistId
          ? outstandingBalance(orderedByChemist.get(o.chemistId) ?? 0, collectedByChemist.get(o.chemistId) ?? 0)
          : null,
      };
    });

    return ok({ orders: ordersWithBalance, pagination: { page, limit, total, totalPages: Math.ceil(total / limit) }, statusCounts });
  } catch (err) {
    console.error("[GET /api/orders/secondary]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch orders", 500);
  }
}

async function createOrder(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = CreateOrderSchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const { chemistId, distributorId, doctorId, inventoryScope, pricingMode, items, lrNo, lrDate, cases, dueDate, transport, vehicleNo } = parsed.data;
    const effectivePricingMode: InvoicePricingMode = pricingMode ?? "PTR_SCHEME";

    const [chemist, distributor] = await Promise.all([
      db.chemist.findUnique({ where: { id: chemistId } }),
      db.distributor.findUnique({ where: { id: distributorId } }),
    ]);
    if (!chemist) return notFound("Chemist not found");
    if (!distributor) return notFound("Distributor not found");

    const productIds = items.map((i) => i.productId);
    const uniqueProductIds = Array.from(new Set(productIds));
    const products = await db.product.findMany({
      where: { id: { in: uniqueProductIds } },
    });
    if (products.length !== uniqueProductIds.length) {
      return badRequest("One or more products could not be found");
    }
    const priceMap = new Map(
      products.map((p) => [
        p.id,
        p.ptr != null && Number(p.ptr) > 0 ? Number(p.ptr) : Number(p.price),
      ])
    );
    const productMap = new Map(products.map((p) => [p.id, p]));

    // Auto-apply the best qualifying discount scheme per line (Phase 2 Week 8 spec).
    const now = new Date();
    const schemes = await db.discountScheme.findMany({
      where: { isActive: true, productId: { in: productIds }, validFrom: { lte: now }, validTo: { gte: now } },
    });

    const appliedSchemes: { productId: string; scheme: string; discountPct: number }[] = [];

    const lineItems = items.map((item) => {
      const fallbackListPrice = priceMap.get(item.productId)!;
      const product = productMap.get(item.productId)!;
      const candidates = schemes
        .filter((s) => s.productId === item.productId)
        .map((s) => ({
          id: s.id,
          name: s.name,
          minQuantity: s.minQuantity,
          discountPct: s.discountPct,
          isActive: s.isActive,
          validFrom: s.validFrom,
          validTo: s.validTo,
        }));

      const mrpNum = product.mrp != null ? Number(product.mrp) : 0;
      const gstPct = item.gstPct ?? (product.gstPct !== null ? Number(product.gstPct) : 0);

      let listPrice: number;
      let discountPct: number;
      let price: number;
      let scheme: ReturnType<typeof bestSchemeFor> = null;

      if (pricingMode === "MRP_DISCOUNT") {
        // Direct MRP − Discount mode: no PTR concept and no automatic PTR scheme stacking.
        listPrice = mrpNum > 0 ? mrpNum : fallbackListPrice;
        discountPct = Math.min(100, Math.max(0, item.discountPct ?? item.mrpDiscountPct ?? 0));
        price = rateFromMrpDiscount(listPrice, discountPct);
      } else {
        // PTR_SCHEME enforces PTR = 20% off MRP when explicitly selected;
        // omitted pricingMode preserves legacy product.ptr/price lookup verbatim.
        listPrice =
          pricingMode === "PTR_SCHEME" && mrpNum > 0
            ? rateFromMrpDiscount(mrpNum, PTR_DISCOUNT_PCT)
            : fallbackListPrice;
        scheme = bestSchemeFor(candidates, item.quantity, now);
        // Optional MRP-based discount override without disturbing PTR/scheme behavior when omitted.
        const useMrpDiscount = item.mrpDiscountPct !== undefined && mrpNum > 0;
        // A manual line discount only applies when no automatic scheme fired —
        // schemes and manual discounts are alternatives, never stacked.
        discountPct = useMrpDiscount ? 0 : scheme ? scheme.discountPct : item.discountPct ?? 0;
        price = useMrpDiscount
          ? rateFromMrpDiscount(mrpNum, item.mrpDiscountPct!)
          : round2(listPrice * (1 - discountPct / 100));

        if (scheme && !useMrpDiscount) {
          appliedSchemes.push({
            productId: item.productId,
            scheme: scheme.name,
            discountPct: scheme.discountPct,
          });
        }
      }

      return {
        productId: item.productId,
        quantity: item.quantity,
        price,
        hsnCode: product.hsnCode,
        // Falls back to the product's current warehouse batch so a booking
        // MR doesn't have to know/type it — update it once in Inventory and
        // every new sale/invoice picks it up automatically.
        batchNo: item.batchNo ?? product.currentBatchNo ?? null,
        mfgDate: item.mfgDate ?? product.currentMfgDate ?? null,
        expDate: item.expDate ?? product.currentExpDate ?? null,
        packSize: product.packSize,
        freeQty: item.freeQty ?? 0,
        mrp: product.mrp,
        discountPct,
        gstPct,
        listPrice,
        inventoryScope: product.inventoryScope,
      };
    });

    // Credit gate: block the order if it would push this chemist's outstanding
    // balance past their configured limit. A null limit is unrestricted.
    const newOrderValue = lineItems.reduce((sum, li) => sum + li.price * li.quantity, 0);
    if (chemist.creditLimit !== null) {
      const [priorOrders, priorCollections] = await Promise.all([
        db.orderItem.findMany({
          where: { order: { chemistId, status: { not: "CANCELLED" } } },
          select: { price: true, quantity: true },
        }),
        db.collection.aggregate({ where: { chemistId }, _sum: { amount: true } }),
      ]);
      const totalOrdered = priorOrders.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);
      const totalCollected = Number(priorCollections._sum.amount ?? 0);
      const outstanding = outstandingBalance(totalOrdered, totalCollected);

      const decision = canPlaceOrder(
        { creditLimit: Number(chemist.creditLimit), outstanding },
        newOrderValue
      );
      if (!decision.allowed) return badRequest(decision.reason);
    }

    // Attribute the order to the booking employee so per-rep sales can be reported.
    const bookingEmployee = await db.employee.findUnique({
      where: { userId: req.user.sub },
      select: { id: true },
    });

    // GST math for the invoice — driven off the pre-discount list price, so
    // discount% and taxable value reconcile the same way a printed invoice does.
    const gstTotals = computeInvoiceTotals(
      lineItems.map((li) => ({ quantity: li.quantity, price: li.listPrice, discountPct: li.discountPct, gstPct: li.gstPct }))
    );
    const orderItemsData = lineItems.map(({ listPrice, inventoryScope: _scope, ...rest }) => rest);

    // Every booked order is a sale on credit — generate its invoice in the same
    // transaction so an order can never exist without one to collect against.
    const { order, invoice } = await db.$transaction(async (tx) => {
      const createdOrder = await tx.order.create({
        data: {
          chemistId,
          distributorId,
          doctorId: doctorId || null,
          employeeId: bookingEmployee?.id ?? null,
          items: { create: orderItemsData },
        },
        include: { items: true },
      });

      const createdInvoice = await tx.invoice.create({
        data: {
          orderId: createdOrder.id,
          invoiceNo: `INV-${createdOrder.createdAt.getTime()}-${createdOrder.id.slice(0, 6).toUpperCase()}`,
          amount: newOrderValue,
          paid: false,
          // Snapshot the legal firm name (`chemist.name`) rather than proprietor/billing contact.
          partyName: chemist.name || chemist.billingName,
          partyGstNo: chemist.gstNo,
          partyAddress: chemist.address,
          partyDlNo: chemist.licenseNo,
          partyPhone: chemist.mobile,
          lrNo,
          lrDate,
          cases,
          dueDate,
          transport,
          vehicleNo,
          totalItems: gstTotals.totalItems,
          totalQty: gstTotals.totalQty,
          totalDiscount: gstTotals.totalDiscount,
          totalGst: gstTotals.totalGst,
          roundOff: gstTotals.roundOff,
          grandTotal: gstTotals.grandTotal,
          pricingMode: effectivePricingMode,
        },
      });

      // Every booked line consumes warehouse stock — deduct it and log the
      // movement so "leftover quantity" reflects real sales, not just the
      // last manual stock-take. Guarded by stockQty >= quantity in the WHERE
      // clause so a concurrent booking can never push stock negative.
      for (const li of lineItems) {
        const decremented = await tx.product.updateMany({
          where: { id: li.productId, stockQty: { gte: li.quantity } },
          data: { stockQty: { decrement: li.quantity } },
        });
        if (decremented.count === 0) {
          throw new Error(`Insufficient stock for product ${li.productId}`);
        }
        const updatedProduct = await tx.product.findUniqueOrThrow({ where: { id: li.productId } });
        const isPcdLine = li.inventoryScope === "PCD";
        await tx.inventoryMovement.create({
          data: {
            productId: li.productId,
            type: isPcdLine ? "PCD_DISPATCH" : "ORDER_DEDUCTION",
            delta: -li.quantity,
            quantityAfter: updatedProduct.stockQty,
            employeeId: bookingEmployee?.id ?? null,
            note: `${isPcdLine ? "PCD " : ""}Order ${createdOrder.id.slice(0, 8).toUpperCase()}`,
          },
        });
      }

      // Auto-post the sale to the ledger in the same transaction as the invoice
      // itself — a rolled-back order/invoice must never leave a ledger entry behind.
      const gstAmount = Number(gstTotals.totalGst ?? 0);
      const salesAmount = Number(gstTotals.grandTotal ?? newOrderValue) - gstAmount;
      await postAutoLedger(tx, {
        sourceType: "INVOICE",
        sourceId: createdInvoice.id,
        date: createdInvoice.createdAt,
        narration: `Invoice ${createdInvoice.invoiceNo} — ${chemist.billingName || chemist.name}`,
        lines: [
          { accountCode: SYSTEM_ACCOUNT_CODES.accountsReceivable, debit: Number(gstTotals.grandTotal ?? newOrderValue) },
          { accountCode: SYSTEM_ACCOUNT_CODES.salesRevenue, credit: salesAmount },
          ...(gstAmount > 0 ? [{ accountCode: SYSTEM_ACCOUNT_CODES.gstPayable, credit: gstAmount }] : []),
        ],
      });

      return { order: createdOrder, invoice: createdInvoice };
    });

    CacheService.invalidate("invoices_totals_");
    autoSendInvoiceWhatsApp(invoice.id, req.user.sub);
    return created({ order, invoice, appliedSchemes });
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("Insufficient stock")) {
      return badRequest(err.message);
    }
    console.error("[POST /api/orders/secondary]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to create order", 500);
  }
}

export const GET = withAuth(getOrders, [
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.FINANCE,
  Role.WAREHOUSE,
  Role.MARKETING,
  Role.HR,
]);
export const POST = withAuth(createOrder, [Role.MR, Role.ASM, Role.ADMIN, Role.MD]);
