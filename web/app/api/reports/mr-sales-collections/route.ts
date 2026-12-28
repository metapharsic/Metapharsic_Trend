import { db } from "@/lib/db";
import { Role, OrderStatus, ExpenseStatus } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError } from "@/lib/api-response";
import { startOfUtcMonth } from "@/lib/date";
import { costBasis, round2 } from "@/lib/pricing";
import { mergeEmployeeTerritories, territoryMembershipFilter } from "@/lib/team-scope";

const UNSCOPED_ROLES = new Set<Role>([Role.ADMIN, Role.MD, Role.NSM, Role.FINANCE]);

export type PaymentModeKey = "CASH" | "UPI" | "BANK" | "CHEQUE" | "UNSPECIFIED";

function parseCollectionRef(refNumber: string | null | undefined): {
  paymentMode: PaymentModeKey;
  linkedInvoiceNo: string | null;
} {
  const raw = (refNumber ?? "").trim();
  let paymentMode: PaymentModeKey = "UNSPECIFIED";
  if (/\[CASH\]|\bcash\b/i.test(raw)) paymentMode = "CASH";
  else if (/\[UPI\]|\bupi\b|\bgpay\b|\bphonepe\b|\bpaytm\b/i.test(raw)) paymentMode = "UPI";
  else if (/\bcheque\b|\bchq\b/i.test(raw)) paymentMode = "CHEQUE";
  else if (/\bneft\b|\brtgs\b|\bimps\b|\bbank\b|\btransfer\b/i.test(raw)) paymentMode = "BANK";

  const invMatch = raw.match(/INV-(?:INV-)?([A-Z0-9]+-[A-Z0-9]+)/i);
  const linkedInvoiceNo = invMatch ? `INV-${invMatch[1].toUpperCase()}` : null;
  return { paymentMode, linkedInvoiceNo };
}

function getDateRange(timeframe: string, customStart?: string | null, customEnd?: string | null) {
  const now = new Date();
  if (timeframe === "custom" && customStart) {
    const s = new Date(`${customStart}T00:00:00.000Z`);
    const e = customEnd ? new Date(`${customEnd}T23:59:59.999Z`) : undefined;
    return {
      startDate: isNaN(s.getTime()) ? new Date("2020-01-01T00:00:00.000Z") : s,
      endDate: e && !isNaN(e.getTime()) ? e : undefined,
      label: `${customStart}${customEnd ? ` to ${customEnd}` : " onwards"}`,
    };
  }

  switch (timeframe) {
    case "this_month": {
      return { startDate: startOfUtcMonth(), endDate: undefined, label: "This Month" };
    }
    case "last_month": {
      const s = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const e = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { startDate: s, endDate: e, label: "Last Month" };
    }
    case "qtd": {
      const q = Math.floor(now.getUTCMonth() / 3);
      return { startDate: new Date(Date.UTC(now.getUTCFullYear(), q * 3, 1)), endDate: undefined, label: "Quarter (QTD)" };
    }
    case "ytd": {
      const fy = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      return { startDate: new Date(Date.UTC(fy, 3, 1)), endDate: undefined, label: "Fiscal Year (YTD)" };
    }
    case "all":
    default: {
      return { startDate: new Date("2020-01-01T00:00:00.000Z"), endDate: undefined, label: "All Time" };
    }
  }
}

function emptyModes(): Record<PaymentModeKey, number> {
  return { CASH: 0, UPI: 0, BANK: 0, CHEQUE: 0, UNSPECIFIED: 0 };
}

async function handleGet(req: AuthedRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const timeframe = sp.get("timeframe") || "all";
    const startDateParam = sp.get("startDate");
    const endDateParam = sp.get("endDate");
    const mrIdParam = (sp.get("mrId") || "").trim() || null;
    const orderStatusFilter = (sp.get("orderStatus") || "ACTIVE").toUpperCase(); // ACTIVE | INVOICED | DELIVERED
    const search = (sp.get("search") || "").trim().toLowerCase();

    const range = getDateRange(timeframe, startDateParam, endDateParam);
    const dateCond = {
      gte: range.startDate,
      ...(range.endDate ? (timeframe === "custom" ? { lte: range.endDate } : { lt: range.endDate }) : {}),
    };

    // Determine role scope
    let scopeTerritoryIds: string[] | null = null;
    let forcedEmployeeId: string | null = null;
    if (!UNSCOPED_ROLES.has(req.user.role as Role)) {
      const me = await db.employee.findUnique({
        where: { userId: req.user.sub },
        include: {
          territories: { select: { id: true } },
          assignedTerritories: { select: { id: true } },
        },
      });
      if (!me) return apiError("FORBIDDEN", "No employee profile linked to this account", 403);
      if (req.user.role === Role.MR) {
        forcedEmployeeId = me.id;
      } else {
        scopeTerritoryIds = mergeEmployeeTerritories(me).map((t) => t.id);
      }
    }

    const activeEmployeeFilter = {
      user: { isActive: true },
      ...(forcedEmployeeId ? { id: forcedEmployeeId } : {}),
      ...(scopeTerritoryIds ? territoryMembershipFilter(scopeTerritoryIds) : {}),
    };

    // Directory of employees for dropdown
    const allEmployees = await db.employee.findMany({
      where: activeEmployeeFilter,
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        user: { select: { role: true, email: true } },
        territories: { select: { id: true, name: true } },
        assignedTerritories: { select: { id: true, name: true } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    const empMap = new Map<
      string,
      {
        id: string;
        name: string;
        role: string;
        email: string;
        phone: string;
        territories: string[];
        primaryTerritory: string;
      }
    >();
    for (const e of allEmployees) {
      const terrs = mergeEmployeeTerritories(e).map((t) => t.name);
      empMap.set(e.id, {
        id: e.id,
        name: `${e.firstName} ${e.lastName}`,
        role: e.user.role,
        email: e.user.email,
        phone: e.phone,
        territories: terrs,
        primaryTerritory: terrs[0] || "Unassigned",
      });
    }

    const effectiveMrId = forcedEmployeeId ?? (mrIdParam && empMap.has(mrIdParam) ? mrIdParam : null);
    const allowedEmpIds = effectiveMrId ? [effectiveMrId] : Array.from(empMap.keys());

    // Fetch Orders, Collections, Expenses in parallel
    const [rawOrders, rawCollections, rawExpenses] = await Promise.all([
      db.order.findMany({
        where: {
          createdAt: dateCond,
          status:
            orderStatusFilter === "DELIVERED"
              ? OrderStatus.DELIVERED
              : { not: OrderStatus.CANCELLED },
          ...(orderStatusFilter === "INVOICED" ? { invoice: { isNot: null } } : {}),
          employeeId: { in: allowedEmpIds },
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true } },
          chemist: { select: { id: true, name: true, gstNo: true, territory: { select: { name: true } } } },
          doctor: { select: { id: true, fullName: true, territory: { select: { name: true } } } },
          distributor: { select: { id: true, name: true } },
          invoice: true,
          items: {
            include: {
              product: {
                select: {
                  id: true,
                  name: true,
                  sku: true,
                  hsnCode: true,
                  purchaseRate: true,
                  pts: true,
                  ptr: true,
                  price: true,
                  marginStructure: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.collection.findMany({
        where: {
          createdAt: dateCond,
          employeeId: { in: allowedEmpIds },
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true } },
          chemist: { select: { id: true, name: true, territory: { select: { name: true } } } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.expense.findMany({
        where: {
          createdAt: dateCond,
          status: ExpenseStatus.APPROVED,
          employeeId: { in: allowedEmpIds },
        },
        select: { employeeId: true, amount: true },
      }),
    ]);

    // Map collections by normalized invoice number for direct order linkage
    const collectedByInvoice = new Map<string, number>();
    const parsedCollections = rawCollections.map((c) => {
      const { paymentMode, linkedInvoiceNo } = parseCollectionRef(c.refNumber);
      const amt = round2(Number(c.amount || 0));
      if (linkedInvoiceNo) {
        collectedByInvoice.set(linkedInvoiceNo, round2((collectedByInvoice.get(linkedInvoiceNo) ?? 0) + amt));
      }
      const empInfo = empMap.get(c.employeeId);
      return {
        id: c.id,
        date: c.createdAt.toISOString(),
        dateShort: c.createdAt.toISOString().slice(0, 10),
        timeShort: c.createdAt.toISOString().slice(11, 16),
        employeeId: c.employeeId,
        mrName: `${c.employee.firstName} ${c.employee.lastName}`,
        territory: c.chemist?.territory?.name || empInfo?.primaryTerritory || "Unassigned",
        chemistId: c.chemistId,
        chemistName: c.chemist?.name || "Unknown Chemist",
        amount: amt,
        paymentMode,
        linkedInvoiceNo,
        refNumber: c.refNumber || "—",
      };
    });

    // Transform orders with exact line math & profitFor/costBasis
    const formattedOrders = rawOrders.map((o) => {
      const empId = o.employeeId || "";
      const empInfo = empMap.get(empId);
      let taxableSum = 0;
      let discountSum = 0;
      let gstSum = 0;
      let lineTotalSum = 0;
      let costSum = 0;
      let billedUnits = 0;
      let freeUnits = 0;
      let orderCostExact = true;

      const items = o.items.map((it) => {
        const qty = Number(it.quantity) || 0;
        const freeQty = Number(it.freeQty) || 0;
        const rate = round2(Number(it.price || 0));
        const discPct = round2(Number(it.discountPct || 0));
        const gstPct = round2(Number(it.gstPct || 0));
        const gross = round2(qty * rate);
        const discountAmt = round2((gross * discPct) / 100);
        const taxable = round2(gross - discountAmt);
        const gstAmt = round2((taxable * gstPct) / 100);
        const lineTotal = round2(taxable + gstAmt);

        const basis = costBasis(it.product);
        const lineCost = round2(basis.value * (qty + freeQty));
        const lineProfit = round2(taxable - lineCost);
        if (!basis.exact) orderCostExact = false;

        taxableSum += taxable;
        discountSum += discountAmt;
        gstSum += gstAmt;
        lineTotalSum += lineTotal;
        costSum += lineCost;
        billedUnits += qty;
        freeUnits += freeQty;

        return {
          id: it.id,
          productId: it.productId,
          productName: it.product?.name || "Unknown Product",
          sku: it.product?.sku || "—",
          hsnCode: it.hsnCode || it.product?.hsnCode || "—",
          batchNo: it.batchNo || "—",
          quantity: qty,
          freeQty,
          rate,
          discountPct: discPct,
          discountAmt,
          gstPct,
          taxable,
          gstAmt,
          lineTotal,
          unitCost: basis.value,
          costSource: basis.source,
          costExact: basis.exact,
          lineCost,
          profit: lineProfit,
          marginPct: taxable > 0 ? round2((lineProfit / taxable) * 100) : 0,
        };
      });

      const invNo = o.invoice?.invoiceNo?.toUpperCase() || null;
      const invoiceGrandTotal = o.invoice
        ? round2(Number(o.invoice.grandTotal ?? o.invoice.amount ?? lineTotalSum))
        : null;
      const invoiceRoundOff = o.invoice ? round2(Number(o.invoice.roundOff ?? 0)) : 0;
      const effectiveTotal = invoiceGrandTotal ?? round2(lineTotalSum);
      const linkedCollected = invNo ? collectedByInvoice.get(invNo) ?? 0 : 0;
      const balanceDue = o.invoice?.paid ? 0 : round2(Math.max(0, effectiveTotal - linkedCollected));
      const profit = round2(taxableSum - costSum);

      return {
        id: o.id,
        date: o.createdAt.toISOString(),
        dateShort: o.createdAt.toISOString().slice(0, 10),
        status: o.status,
        employeeId: empId,
        mrName: o.employee ? `${o.employee.firstName} ${o.employee.lastName}` : "Unassigned",
        territory: o.chemist?.territory?.name || o.doctor?.territory?.name || empInfo?.primaryTerritory || "Unassigned",
        chemistId: o.chemistId,
        partyName: o.chemist?.name || o.doctor?.fullName || "Direct Order",
        partyType: o.chemist ? "CHEMIST" : o.doctor ? "DOCTOR" : "DIRECT",
        partyGstNo: o.chemist?.gstNo || null,
        distributorName: o.distributor?.name || "—",
        hasInvoice: Boolean(o.invoice),
        invoiceNo: invNo,
        invoicePaid: Boolean(o.invoice?.paid),
        dueDate: o.invoice?.dueDate ? o.invoice.dueDate.toISOString().slice(0, 10) : null,
        billedUnits,
        freeUnits,
        taxableTotal: round2(taxableSum),
        discountTotal: round2(discountSum),
        gstTotal: round2(gstSum),
        roundOff: invoiceRoundOff,
        grandTotal: effectiveTotal,
        linkedCollected,
        balanceDue,
        costTotal: round2(costSum),
        costExact: orderCostExact,
        profit,
        marginPct: taxableSum > 0 ? round2((profit / taxableSum) * 100) : 0,
        items,
      };
    });

    // Optional text search filter (applied consistently to orders & collections)
    const orders = search
      ? formattedOrders.filter(
          (o) =>
            o.mrName.toLowerCase().includes(search) ||
            o.partyName.toLowerCase().includes(search) ||
            o.territory.toLowerCase().includes(search) ||
            (o.invoiceNo && o.invoiceNo.toLowerCase().includes(search)) ||
            o.distributorName.toLowerCase().includes(search) ||
            o.items.some(
              (it) =>
                it.productName.toLowerCase().includes(search) ||
                it.sku.toLowerCase().includes(search) ||
                it.batchNo.toLowerCase().includes(search)
            )
        )
      : formattedOrders;

    const collections = search
      ? parsedCollections.filter(
          (c) =>
            c.mrName.toLowerCase().includes(search) ||
            c.chemistName.toLowerCase().includes(search) ||
            c.territory.toLowerCase().includes(search) ||
            c.refNumber.toLowerCase().includes(search) ||
            c.paymentMode.toLowerCase().includes(search) ||
            (c.linkedInvoiceNo && c.linkedInvoiceNo.toLowerCase().includes(search))
        )
      : parsedCollections;

    // Expenses by employee
    const expenseByEmp = new Map<string, number>();
    for (const ex of rawExpenses) {
      expenseByEmp.set(ex.employeeId, round2((expenseByEmp.get(ex.employeeId) ?? 0) + Number(ex.amount || 0)));
    }

    // MR-by-MR Breakdown
    interface MrAgg {
      employeeId: string;
      mrName: string;
      role: string;
      email: string;
      phone: string;
      territory: string;
      ordersCount: number;
      pendingOrders: number;
      confirmedOrders: number;
      shippedOrders: number;
      deliveredOrders: number;
      invoicedCount: number;
      paidInvoicesCount: number;
      unpaidInvoicesCount: number;
      billedUnits: number;
      freeUnits: number;
      bookedTaxable: number;
      bookedGst: number;
      bookedTotal: number;
      invoicedTotal: number;
      deliveredTotal: number;
      collectionsCount: number;
      collectedTotal: number;
      modes: Record<PaymentModeKey, number>;
      costTotal: number;
      grossProfit: number;
      approvedExpenses: number;
      chemistIds: Set<string>;
      lastOrderDate: string | null;
      lastCollectionDate: string | null;
    }

    const mrAggMap = new Map<string, MrAgg>();
    const ensureMr = (empId: string) => {
      let existing = mrAggMap.get(empId);
      if (!existing) {
        const info = empMap.get(empId);
        existing = {
          employeeId: empId,
          mrName: info?.name || "Unknown",
          role: info?.role || "MR",
          email: info?.email || "",
          phone: info?.phone || "",
          territory: info?.primaryTerritory || "Unassigned",
          ordersCount: 0,
          pendingOrders: 0,
          confirmedOrders: 0,
          shippedOrders: 0,
          deliveredOrders: 0,
          invoicedCount: 0,
          paidInvoicesCount: 0,
          unpaidInvoicesCount: 0,
          billedUnits: 0,
          freeUnits: 0,
          bookedTaxable: 0,
          bookedGst: 0,
          bookedTotal: 0,
          invoicedTotal: 0,
          deliveredTotal: 0,
          collectionsCount: 0,
          collectedTotal: 0,
          modes: emptyModes(),
          costTotal: 0,
          grossProfit: 0,
          approvedExpenses: expenseByEmp.get(empId) ?? 0,
          chemistIds: new Set<string>(),
          lastOrderDate: null,
          lastCollectionDate: null,
        };
        mrAggMap.set(empId, existing);
      }
      return existing;
    };

    // Seed active MRs (plus anyone with orders/collections)
    for (const id of allowedEmpIds) {
      const info = empMap.get(id);
      if (info?.role === Role.MR || effectiveMrId === id) {
        ensureMr(id);
      }
    }

    for (const o of orders) {
      if (!o.employeeId) continue;
      const a = ensureMr(o.employeeId);
      a.ordersCount++;
      if (o.status === OrderStatus.PENDING) a.pendingOrders++;
      else if (o.status === OrderStatus.CONFIRMED) a.confirmedOrders++;
      else if (o.status === OrderStatus.SHIPPED) a.shippedOrders++;
      else if (o.status === OrderStatus.DELIVERED) {
        a.deliveredOrders++;
        a.deliveredTotal = round2(a.deliveredTotal + o.grandTotal);
      }
      if (o.hasInvoice) {
        a.invoicedCount++;
        a.invoicedTotal = round2(a.invoicedTotal + o.grandTotal);
        if (o.invoicePaid) a.paidInvoicesCount++;
        else a.unpaidInvoicesCount++;
      }
      a.billedUnits += o.billedUnits;
      a.freeUnits += o.freeUnits;
      a.bookedTaxable = round2(a.bookedTaxable + o.taxableTotal);
      a.bookedGst = round2(a.bookedGst + o.gstTotal);
      a.bookedTotal = round2(a.bookedTotal + o.grandTotal);
      a.costTotal = round2(a.costTotal + o.costTotal);
      a.grossProfit = round2(a.grossProfit + o.profit);
      if (o.chemistId) a.chemistIds.add(o.chemistId);
      if (!a.lastOrderDate || o.dateShort > a.lastOrderDate) a.lastOrderDate = o.dateShort;
    }

    for (const c of collections) {
      const a = ensureMr(c.employeeId);
      a.collectionsCount++;
      a.collectedTotal = round2(a.collectedTotal + c.amount);
      a.modes[c.paymentMode] = round2(a.modes[c.paymentMode] + c.amount);
      if (c.chemistId) a.chemistIds.add(c.chemistId);
      if (!a.lastCollectionDate || c.dateShort > a.lastCollectionDate) a.lastCollectionDate = c.dateShort;
    }

    const mrBreakdown = Array.from(mrAggMap.values())
      .map((a) => {
        const pendingAgainstInvoiced = round2(a.invoicedTotal - a.collectedTotal);
        const pendingAgainstBooked = round2(a.bookedTotal - a.collectedTotal);
        const netProfit = round2(a.grossProfit - a.approvedExpenses);
        return {
          employeeId: a.employeeId,
          mrName: a.mrName,
          role: a.role,
          email: a.email,
          phone: a.phone,
          territory: a.territory,
          ordersCount: a.ordersCount,
          pendingOrders: a.pendingOrders,
          confirmedOrders: a.confirmedOrders,
          shippedOrders: a.shippedOrders,
          deliveredOrders: a.deliveredOrders,
          invoicedCount: a.invoicedCount,
          paidInvoicesCount: a.paidInvoicesCount,
          unpaidInvoicesCount: a.unpaidInvoicesCount,
          uniqueChemists: a.chemistIds.size,
          billedUnits: a.billedUnits,
          freeUnits: a.freeUnits,
          bookedTaxable: a.bookedTaxable,
          bookedGst: a.bookedGst,
          bookedTotal: a.bookedTotal,
          invoicedTotal: a.invoicedTotal,
          deliveredTotal: a.deliveredTotal,
          collectionsCount: a.collectionsCount,
          collectedTotal: a.collectedTotal,
          modes: a.modes,
          pendingAgainstInvoiced,
          pendingAgainstBooked,
          collectionPctInvoiced: a.invoicedTotal > 0 ? round2((a.collectedTotal / a.invoicedTotal) * 100) : 0,
          collectionPctBooked: a.bookedTotal > 0 ? round2((a.collectedTotal / a.bookedTotal) * 100) : 0,
          costTotal: a.costTotal,
          grossProfit: a.grossProfit,
          grossMarginPct: a.bookedTaxable > 0 ? round2((a.grossProfit / a.bookedTaxable) * 100) : 0,
          approvedExpenses: a.approvedExpenses,
          netProfit,
          lastOrderDate: a.lastOrderDate,
          lastCollectionDate: a.lastCollectionDate,
        };
      })
      .sort((a, b) => b.bookedTotal - a.bookedTotal || b.collectedTotal - a.collectedTotal);

    // Chemist-wise Breakdown
    const chemMap = new Map<
      string,
      {
        chemistId: string;
        chemistName: string;
        territory: string;
        mrNames: Set<string>;
        ordersCount: number;
        invoicesCount: number;
        bookedTotal: number;
        invoicedTotal: number;
        collectedTotal: number;
        lastOrderDate: string | null;
        lastPaymentDate: string | null;
      }
    >();
    const ensureChem = (id: string, name: string, territory: string) => {
      let c = chemMap.get(id);
      if (!c) {
        c = {
          chemistId: id,
          chemistName: name,
          territory,
          mrNames: new Set<string>(),
          ordersCount: 0,
          invoicesCount: 0,
          bookedTotal: 0,
          invoicedTotal: 0,
          collectedTotal: 0,
          lastOrderDate: null,
          lastPaymentDate: null,
        };
        chemMap.set(id, c);
      }
      return c;
    };

    for (const o of orders) {
      if (!o.chemistId) continue;
      const c = ensureChem(o.chemistId, o.partyName, o.territory);
      c.mrNames.add(o.mrName);
      c.ordersCount++;
      c.bookedTotal = round2(c.bookedTotal + o.grandTotal);
      if (o.hasInvoice) {
        c.invoicesCount++;
        c.invoicedTotal = round2(c.invoicedTotal + o.grandTotal);
      }
      if (!c.lastOrderDate || o.dateShort > c.lastOrderDate) c.lastOrderDate = o.dateShort;
    }

    for (const col of collections) {
      const c = ensureChem(col.chemistId, col.chemistName, col.territory);
      c.mrNames.add(col.mrName);
      c.collectedTotal = round2(c.collectedTotal + col.amount);
      if (!c.lastPaymentDate || col.dateShort > c.lastPaymentDate) c.lastPaymentDate = col.dateShort;
    }

    const chemistBreakdown = Array.from(chemMap.values())
      .map((c) => ({
        chemistId: c.chemistId,
        chemistName: c.chemistName,
        territory: c.territory,
        mrNames: Array.from(c.mrNames).join(", "),
        ordersCount: c.ordersCount,
        invoicesCount: c.invoicesCount,
        bookedTotal: c.bookedTotal,
        invoicedTotal: c.invoicedTotal,
        collectedTotal: c.collectedTotal,
        pendingBalance: round2(c.invoicedTotal - c.collectedTotal),
        pendingAgainstBooked: round2(c.bookedTotal - c.collectedTotal),
        collectionPct: c.invoicedTotal > 0 ? round2((c.collectedTotal / c.invoicedTotal) * 100) : c.bookedTotal > 0 ? round2((c.collectedTotal / c.bookedTotal) * 100) : 0,
        lastOrderDate: c.lastOrderDate,
        lastPaymentDate: c.lastPaymentDate,
      }))
      .sort((a, b) => b.bookedTotal - a.bookedTotal || b.collectedTotal - a.collectedTotal);

    // Product / SKU Breakdown
    const prodMap = new Map<
      string,
      {
        productId: string;
        productName: string;
        sku: string;
        billedQty: number;
        freeQty: number;
        taxableRevenue: number;
        gstAmount: number;
        totalValue: number;
        costTotal: number;
        profit: number;
        costSources: Set<string>;
        orderIds: Set<string>;
        chemistIds: Set<string>;
      }
    >();

    for (const o of orders) {
      for (const it of o.items) {
        let p = prodMap.get(it.productId);
        if (!p) {
          p = {
            productId: it.productId,
            productName: it.productName,
            sku: it.sku,
            billedQty: 0,
            freeQty: 0,
            taxableRevenue: 0,
            gstAmount: 0,
            totalValue: 0,
            costTotal: 0,
            profit: 0,
            costSources: new Set<string>(),
            orderIds: new Set<string>(),
            chemistIds: new Set<string>(),
          };
          prodMap.set(it.productId, p);
        }
        p.billedQty += it.quantity;
        p.freeQty += it.freeQty;
        p.taxableRevenue = round2(p.taxableRevenue + it.taxable);
        p.gstAmount = round2(p.gstAmount + it.gstAmt);
        p.totalValue = round2(p.totalValue + it.lineTotal);
        p.costTotal = round2(p.costTotal + it.lineCost);
        p.profit = round2(p.profit + it.profit);
        p.costSources.add(it.costSource);
        p.orderIds.add(o.id);
        if (o.chemistId) p.chemistIds.add(o.chemistId);
      }
    }

    const productBreakdown = Array.from(prodMap.values())
      .map((p) => ({
        productId: p.productId,
        productName: p.productName,
        sku: p.sku,
        billedQty: p.billedQty,
        freeQty: p.freeQty,
        taxableRevenue: p.taxableRevenue,
        gstAmount: p.gstAmount,
        totalValue: p.totalValue,
        costTotal: p.costTotal,
        profit: p.profit,
        marginPct: p.taxableRevenue > 0 ? round2((p.profit / p.taxableRevenue) * 100) : 0,
        costSource: Array.from(p.costSources).join(", "),
        ordersCount: p.orderIds.size,
        chemistsCount: p.chemistIds.size,
      }))
      .sort((a, b) => b.totalValue - a.totalValue);

    // Monthly Trend
    const monthMap = new Map<
      string,
      { month: string; bookedTotal: number; invoicedTotal: number; collectedTotal: number; ordersCount: number; collectionsCount: number }
    >();
    const ensureMonth = (m: string) => {
      let row = monthMap.get(m);
      if (!row) {
        row = { month: m, bookedTotal: 0, invoicedTotal: 0, collectedTotal: 0, ordersCount: 0, collectionsCount: 0 };
        monthMap.set(m, row);
      }
      return row;
    };
    for (const o of orders) {
      const m = ensureMonth(o.dateShort.slice(0, 7));
      m.bookedTotal = round2(m.bookedTotal + o.grandTotal);
      if (o.hasInvoice) m.invoicedTotal = round2(m.invoicedTotal + o.grandTotal);
      m.ordersCount++;
    }
    for (const c of collections) {
      const m = ensureMonth(c.dateShort.slice(0, 7));
      m.collectedTotal = round2(m.collectedTotal + c.amount);
      m.collectionsCount++;
    }
    const monthlyTrend = Array.from(monthMap.values()).sort((a, b) => a.month.localeCompare(b.month));

    // Running cumulative total on collections (chronological, returned newest-first)
    const collChrono = [...collections].sort((a, b) => a.date.localeCompare(b.date));
    let running = 0;
    const runningMap = new Map<string, number>();
    for (const c of collChrono) {
      running = round2(running + c.amount);
      runningMap.set(c.id, running);
    }
    const collectionsWithRunning = collections.map((c) => ({
      ...c,
      runningTotal: runningMap.get(c.id) ?? c.amount,
    }));

    // Overall summary KPIs
    const modeBreakdown = emptyModes();
    for (const c of collections) {
      modeBreakdown[c.paymentMode] = round2(modeBreakdown[c.paymentMode] + c.amount);
    }
    const bookedTaxable = round2(orders.reduce((s, o) => s + o.taxableTotal, 0));
    const bookedDiscount = round2(orders.reduce((s, o) => s + o.discountTotal, 0));
    const bookedGst = round2(orders.reduce((s, o) => s + o.gstTotal, 0));
    const bookedTotal = round2(orders.reduce((s, o) => s + o.grandTotal, 0));
    const invoicedOrders = orders.filter((o) => o.hasInvoice);
    const invoicedTaxable = round2(invoicedOrders.reduce((s, o) => s + o.taxableTotal, 0));
    const invoicedGst = round2(invoicedOrders.reduce((s, o) => s + o.gstTotal, 0));
    const invoicedTotal = round2(invoicedOrders.reduce((s, o) => s + o.grandTotal, 0));
    const deliveredOrdersArr = orders.filter((o) => o.status === OrderStatus.DELIVERED);
    const deliveredTotal = round2(deliveredOrdersArr.reduce((s, o) => s + o.grandTotal, 0));
    const totalCollected = round2(collections.reduce((s, c) => s + c.amount, 0));
    const grossCost = round2(orders.reduce((s, o) => s + o.costTotal, 0));
    const grossProfit = round2(orders.reduce((s, o) => s + o.profit, 0));
    const approvedExpenses = round2(mrBreakdown.reduce((s, m) => s + m.approvedExpenses, 0));
    const uniqueChemists = new Set<string>([
      ...orders.filter((o) => o.chemistId).map((o) => o.chemistId as string),
      ...collections.map((c) => c.chemistId),
    ]);

    return ok({
      meta: {
        timeframe,
        label: range.label,
        startDate: range.startDate.toISOString().slice(0, 10),
        endDate: range.endDate ? range.endDate.toISOString().slice(0, 10) : new Date().toISOString().slice(0, 10),
        selectedMrId: effectiveMrId,
        selectedMrName: effectiveMrId ? empMap.get(effectiveMrId)?.name || null : null,
        orderStatusFilter,
        searchQuery: search,
        generatedAt: new Date().toISOString(),
        isMrScoped: req.user.role === Role.MR,
      },
      mrs: Array.from(empMap.values()),
      summary: {
        totalMrsShown: mrBreakdown.length,
        totalOrders: orders.length,
        pendingOrders: orders.filter((o) => o.status === OrderStatus.PENDING).length,
        confirmedOrders: orders.filter((o) => o.status === OrderStatus.CONFIRMED).length,
        shippedOrders: orders.filter((o) => o.status === OrderStatus.SHIPPED).length,
        deliveredOrders: deliveredOrdersArr.length,
        totalBilledUnits: orders.reduce((s, o) => s + o.billedUnits, 0),
        totalFreeUnits: orders.reduce((s, o) => s + o.freeUnits, 0),
        uniqueChemists: uniqueChemists.size,
        bookedTaxable,
        bookedDiscount,
        bookedGst,
        bookedTotal,
        invoicedCount: invoicedOrders.length,
        paidInvoicesCount: invoicedOrders.filter((o) => o.invoicePaid).length,
        unpaidInvoicesCount: invoicedOrders.filter((o) => !o.invoicePaid).length,
        invoicedTaxable,
        invoicedGst,
        invoicedTotal,
        deliveredCount: deliveredOrdersArr.length,
        deliveredTotal,
        collectionsCount: collections.length,
        totalCollected,
        modeBreakdown,
        pendingAgainstInvoiced: round2(invoicedTotal - totalCollected),
        pendingAgainstBooked: round2(bookedTotal - totalCollected),
        collectionPctInvoiced: invoicedTotal > 0 ? round2((totalCollected / invoicedTotal) * 100) : 0,
        collectionPctBooked: bookedTotal > 0 ? round2((totalCollected / bookedTotal) * 100) : 0,
        grossCost,
        grossProfit,
        grossMarginPct: bookedTaxable > 0 ? round2((grossProfit / bookedTaxable) * 100) : 0,
        approvedExpenses,
        netProfit: round2(grossProfit - approvedExpenses),
        costBasisExact: orders.every((o) => o.costExact),
      },
      mrBreakdown,
      orders,
      collections: collectionsWithRunning,
      chemistBreakdown,
      productBreakdown,
      monthlyTrend,
    });
  } catch (err) {
    console.error("mr-sales-collections report error:", err);
    return apiError("INTERNAL_ERROR", "Failed to generate MR Sales & Collections report", 500);
  }
}

export const GET = withAuth(handleGet);
