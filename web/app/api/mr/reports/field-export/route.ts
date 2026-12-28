import { NextResponse } from "next/server";
import ExcelJS from "exceljs";
import { db } from "@/lib/db";
import { Role, OrderStatus, InventoryScope } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, forbidden, apiError } from "@/lib/api-response";
import { startOfUtcDay, startOfUtcMonth, addUtcDays } from "@/lib/date";
import { computeLineTotals, round2 } from "@/lib/gst";
import { mergeEmployeeTerritories, territoryMembershipFilter } from "@/lib/team-scope";

const ALLOWED_ROLES: Role[] = [
  Role.MR,
  Role.ASM,
  Role.RM,
  Role.ZSM,
  Role.NSM,
  Role.MD,
  Role.ADMIN,
  Role.FINANCE,
];
const UNSCOPED_ROLES = new Set<Role>([Role.ADMIN, Role.MD, Role.NSM, Role.FINANCE]);

type ProductScopeParam = "COMPANY" | "PCD" | "ALL";
type ReportTypeParam = "SALES" | "COMPLETE";
type PaymentModeKey = "CASH" | "UPI" | "BANK" | "CHEQUE" | "UNSPECIFIED";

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
  const m = raw.match(/INV-(?:INV-)?([A-Z0-9]+-[A-Z0-9]+)/i);
  return { paymentMode, linkedInvoiceNo: m ? `INV-${m[1].toUpperCase()}` : null };
}

function getDateRange(tf: string, customStart?: string | null, customEnd?: string | null) {
  const now = new Date();
  const today = startOfUtcDay(now);
  if (tf === "custom" && customStart) {
    const s = new Date(`${customStart}T00:00:00.000Z`);
    const e = customEnd ? new Date(`${customEnd}T23:59:59.999Z`) : undefined;
    return {
      startDate: isNaN(s.getTime()) ? new Date("2020-01-01T00:00:00.000Z") : s,
      endDate: e && !isNaN(e.getTime()) ? e : undefined,
      isInclusiveEnd: true,
      label: `${customStart}${customEnd ? ` to ${customEnd}` : " onwards"}`,
    };
  }
  switch (tf) {
    case "today":
      return { startDate: today, endDate: addUtcDays(today, 1), isInclusiveEnd: false, label: "Today" };
    case "7d":
      return { startDate: addUtcDays(today, -6), endDate: undefined, isInclusiveEnd: false, label: "Last 7 Days" };
    case "this_month":
      return { startDate: startOfUtcMonth(now), endDate: undefined, isInclusiveEnd: false, label: "This Month" };
    case "last_month": {
      const s = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const e = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { startDate: s, endDate: e, isInclusiveEnd: false, label: "Last Month" };
    }
    case "qtd": {
      const q = Math.floor(now.getUTCMonth() / 3);
      return { startDate: new Date(Date.UTC(now.getUTCFullYear(), q * 3, 1)), endDate: undefined, isInclusiveEnd: false, label: "Quarter (QTD)" };
    }
    case "ytd": {
      const fy = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      return { startDate: new Date(Date.UTC(fy, 3, 1)), endDate: undefined, isInclusiveEnd: false, label: "Fiscal Year (YTD)" };
    }
    case "all":
    default:
      return { startDate: new Date("2020-01-01T00:00:00.000Z"), endDate: undefined, isInclusiveEnd: false, label: "All Time" };
  }
}

function scopeLabel(scope: ProductScopeParam): string {
  if (scope === "COMPANY") return "Our Medicines Only";
  if (scope === "PCD") return "PCD Exclusive Only";
  return "Both (Our Medicines + PCD)";
}

function styleHeader(row: ExcelJS.Row, bgHex = "065F46") {
  row.eachCell((cell) => {
    cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bgHex } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "CBD5E1" } },
      bottom: { style: "medium", color: { argb: "0F172A" } },
      left: { style: "thin", color: { argb: "CBD5E1" } },
      right: { style: "thin", color: { argb: "CBD5E1" } },
    };
  });
  row.height = 24;
}

function autoFit(ws: ExcelJS.Worksheet) {
  ws.columns.forEach((col) => {
    let maxLen = 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const s = cell.value == null ? "" : String(cell.value);
      if (s.length > maxLen) maxLen = s.length;
    });
    col.width = Math.min(46, Math.max(12, maxLen + 4));
  });
}

/**
 * MR-Safe Field Sales & Complete Activity Export.
 * STRICT GUARANTEE: NEVER queries or emits purchaseRate, pts, marginStructure,
 * cost, COGS, profit, margin, or inward purchase records.
 */
async function handleExport(req: AuthedRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const rawScope = (sp.get("productScope") || "ALL").toUpperCase();
    const productScope: ProductScopeParam =
      rawScope === "COMPANY" || rawScope === "PCD" ? rawScope : "ALL";
    const rawType = (sp.get("reportType") || "SALES").toUpperCase();
    const reportType: ReportTypeParam = rawType === "COMPLETE" ? "COMPLETE" : "SALES";
    const timeframe = sp.get("timeframe") || "all";
    const format = (sp.get("format") || "xlsx").toLowerCase();
    const requestedEmployeeId = (sp.get("employeeId") || "").trim() || null;
    const requestedIdsParam = (sp.get("employeeIds") || "").trim();
    const requestedIds = requestedIdsParam
      ? requestedIdsParam.split(",").map((s) => s.trim()).filter(Boolean)
      : requestedEmployeeId
      ? [requestedEmployeeId]
      : [];

    const range = getDateRange(timeframe, sp.get("startDate"), sp.get("endDate"));
    const dateCond = {
      gte: range.startDate,
      ...(range.endDate
        ? range.isInclusiveEnd
          ? { lte: range.endDate }
          : { lt: range.endDate }
        : {}),
    };

    const isMr = req.user.role === Role.MR;
    let targetEmployeeIds: string[] = [];

    if (isMr) {
      const me = await db.employee.findUnique({ where: { userId: req.user.sub }, select: { id: true } });
      if (!me) return forbidden("Employee record not found");
      if (requestedIds.length > 0 && requestedIds.some((id) => id !== me.id)) {
        return forbidden("You may only export your own report");
      }
      targetEmployeeIds = [me.id];
    } else if (UNSCOPED_ROLES.has(req.user.role as Role)) {
      const emps = await db.employee.findMany({
        where: {
          user: { isActive: true, ...(requestedIds.length === 0 ? { role: Role.MR } : {}) },
          ...(requestedIds.length > 0 ? { id: { in: requestedIds } } : {}),
        },
        select: { id: true },
      });
      targetEmployeeIds = emps.map((e) => e.id);
    } else {
      const me = await db.employee.findUnique({
        where: { userId: req.user.sub },
        include: {
          territories: { select: { id: true } },
          assignedTerritories: { select: { id: true } },
        },
      });
      if (!me) return forbidden("Employee record not found");
      const terrIds = mergeEmployeeTerritories(me).map((t) => t.id);
      const emps = await db.employee.findMany({
        where: {
          user: { isActive: true, ...(requestedIds.length === 0 ? { role: Role.MR } : {}) },
          ...territoryMembershipFilter(terrIds),
          ...(requestedIds.length > 0 ? { id: { in: requestedIds } } : {}),
        },
        select: { id: true },
      });
      targetEmployeeIds = emps.map((e) => e.id);
    }

    const employees = await db.employee.findMany({
      where: { id: { in: targetEmployeeIds } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        user: { select: { role: true } },
        territories: { select: { id: true, name: true } },
        assignedTerritories: { select: { id: true, name: true } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });

    const empInfoMap = new Map(
      employees.map((e) => [
        e.id,
        {
          id: e.id,
          name: `${e.firstName} ${e.lastName}`.trim(),
          role: e.user.role,
          phone: e.phone,
          territory: mergeEmployeeTerritories(e).map((t) => t.name).join(", ") || "Unassigned",
        },
      ])
    );

    const itemScopeFilter =
      productScope === "ALL" ? undefined : { product: { inventoryScope: productScope as InventoryScope } };

    // Query strictly sales/activity fields — NO purchaseRate, pts, marginStructure, cost, or profit
    const [rawOrders, rawCollections, rawVisits, rawAttendance, rawSamples, rawTourPlanDays] = await Promise.all([
      db.order.findMany({
        where: {
          employeeId: { in: targetEmployeeIds },
          createdAt: dateCond,
          status: { not: OrderStatus.CANCELLED },
          ...(itemScopeFilter ? { items: { some: itemScopeFilter } } : {}),
        },
        select: {
          id: true,
          status: true,
          createdAt: true,
          employeeId: true,
          chemistId: true,
          chemist: { select: { name: true, territory: { select: { name: true } } } },
          doctor: { select: { fullName: true, territory: { select: { name: true } } } },
          distributor: { select: { name: true } },
          invoice: {
            select: {
              invoiceNo: true,
              paid: true,
              roundOff: true,
              grandTotal: true,
              amount: true,
              dueDate: true,
            },
          },
          items: {
            where: itemScopeFilter,
            select: {
              quantity: true,
              freeQty: true,
              price: true,
              discountPct: true,
              gstPct: true,
              hsnCode: true,
              batchNo: true,
              product: {
                select: {
                  name: true,
                  sku: true,
                  hsnCode: true,
                  packSize: true,
                  mrp: true,
                  inventoryScope: true,
                },
              },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.collection.findMany({
        where: {
          employeeId: { in: targetEmployeeIds },
          createdAt: dateCond,
        },
        select: {
          id: true,
          createdAt: true,
          employeeId: true,
          chemistId: true,
          amount: true,
          refNumber: true,
          chemist: { select: { name: true, territory: { select: { name: true } } } },
        },
        orderBy: { createdAt: "desc" },
      }),
      reportType === "COMPLETE"
        ? db.visit.findMany({
            where: { employeeId: { in: targetEmployeeIds }, createdAt: dateCond },
            select: {
              createdAt: true,
              employeeId: true,
              purpose: true,
              feedback: true,
              receptiveness: true,
              durationMinutes: true,
              boxesPlaced: true,
              cqsScore: true,
              doctor: { select: { fullName: true, subArea: true, beatName: true } },
              chemist: { select: { name: true, subArea: true, beatName: true } },
              hospital: { select: { name: true } },
            },
            orderBy: { createdAt: "desc" },
          })
        : Promise.resolve([]),
      reportType === "COMPLETE"
        ? db.attendance.findMany({
            where: { employeeId: { in: targetEmployeeIds }, date: dateCond },
            select: { employeeId: true, date: true, status: true, checkIn: true, checkOut: true },
            orderBy: { date: "desc" },
          })
        : Promise.resolve([]),
      reportType === "COMPLETE"
        ? db.sample.findMany({
            where: {
              visit: { employeeId: { in: targetEmployeeIds }, createdAt: dateCond },
              ...(productScope === "ALL" ? {} : { product: { inventoryScope: productScope as InventoryScope } }),
            },
            select: {
              quantity: true,
              product: { select: { name: true, sku: true, inventoryScope: true } },
              visit: {
                select: {
                  createdAt: true,
                  employeeId: true,
                  doctor: { select: { fullName: true } },
                  chemist: { select: { name: true } },
                  hospital: { select: { name: true } },
                },
              },
            },
          })
        : Promise.resolve([]),
      reportType === "COMPLETE"
        ? db.tourPlanDay.findMany({
            where: {
              date: dateCond,
              tourPlan: { employeeId: { in: targetEmployeeIds } },
            },
            select: {
              date: true,
              isCompleted: true,
              visitStatus: true,
              tourPlan: { select: { employeeId: true } },
            },
          })
        : Promise.resolve([]),
    ]);

    // Build normalized order and item lists (ZERO profit/cost/purchase data!)
    const orders = rawOrders.map((o) => {
      let taxableSum = 0;
      let discountSum = 0;
      let gstSum = 0;
      let totalSum = 0;
      let companyValue = 0;
      let pcdValue = 0;
      let billedQty = 0;
      let freeQty = 0;

      const items = o.items.map((it) => {
        const line = computeLineTotals({
          quantity: it.quantity,
          price: Number(it.price),
          discountPct: Number(it.discountPct ?? 0),
          gstPct: Number(it.gstPct ?? 0),
        });
        taxableSum += line.taxableValue;
        discountSum += line.discountAmount;
        gstSum += line.gstAmount;
        totalSum += line.amount;
        billedQty += it.quantity;
        freeQty += it.freeQty;
        if (it.product.inventoryScope === "PCD") pcdValue += line.amount;
        else companyValue += line.amount;

        return {
          date: o.createdAt.toISOString().slice(0, 10),
          mrName: empInfoMap.get(o.employeeId ?? "")?.name || "Unknown",
          invoiceNo: o.invoice?.invoiceNo || "—",
          partyName: o.chemist?.name || o.doctor?.fullName || "Direct Order",
          medicineType: it.product.inventoryScope === "PCD" ? "PCD" : "OUR",
          productName: it.product.name,
          sku: it.product.sku,
          packSize: it.product.packSize || "—",
          hsnCode: it.hsnCode || it.product.hsnCode || "—",
          batchNo: it.batchNo || "—",
          mrp: it.product.mrp ? Number(it.product.mrp) : 0,
          qty: it.quantity,
          freeQty: it.freeQty,
          rate: round2(Number(it.price)),
          discountPct: Number(it.discountPct ?? 0),
          taxableValue: line.taxableValue,
          gstPct: Number(it.gstPct ?? 0),
          gstAmount: line.gstAmount,
          lineTotal: line.amount,
        };
      });

      const orderScope =
        companyValue > 0 && pcdValue > 0 ? "MIXED" : pcdValue > 0 ? "PCD" : "OUR";
      // When filtering to a single scope (COMPANY or PCD), always use the scoped line total
      // rather than the full mixed-invoice grand total.
      const grandTotal =
        productScope === "ALL" && o.invoice
          ? round2(Number(o.invoice.grandTotal ?? o.invoice.amount ?? totalSum))
          : round2(totalSum);

      return {
        orderId: o.id,
        date: o.createdAt.toISOString().slice(0, 10),
        employeeId: o.employeeId ?? "",
        mrName: empInfoMap.get(o.employeeId ?? "")?.name || "Unknown",
        territory: o.chemist?.territory?.name || o.doctor?.territory?.name || empInfoMap.get(o.employeeId ?? "")?.territory || "Unassigned",
        status: o.status,
        orderScope,
        invoiceNo: o.invoice?.invoiceNo || "Not Invoiced",
        paymentStatus: o.invoice ? (o.invoice.paid ? "PAID" : "UNPAID") : "—",
        dueDate: o.invoice?.dueDate ? o.invoice.dueDate.toISOString().slice(0, 10) : "—",
        chemistId: o.chemistId,
        partyName: o.chemist?.name || o.doctor?.fullName || "Direct Order",
        distributorName: o.distributor?.name || "—",
        billedQty,
        freeQty,
        taxableTotal: round2(taxableSum),
        discountTotal: round2(discountSum),
        gstTotal: round2(gstSum),
        roundOff: productScope === "ALL" && o.invoice ? round2(Number(o.invoice.roundOff ?? 0)) : 0,
        companyValue: round2(companyValue),
        pcdValue: round2(pcdValue),
        grandTotal,
        items,
      };
    });

    // Collections with running total
    const chronoCols = [...rawCollections].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    let runSum = 0;
    const runningMap = new Map<string, number>();
    for (const c of chronoCols) {
      runSum = round2(runSum + Number(c.amount));
      runningMap.set(c.id, runSum);
    }

    const collections = rawCollections.map((c) => {
      const parsed = parseCollectionRef(c.refNumber);
      return {
        date: c.createdAt.toISOString().slice(0, 10),
        time: c.createdAt.toISOString().slice(11, 16),
        employeeId: c.employeeId,
        mrName: empInfoMap.get(c.employeeId)?.name || "Unknown",
        territory: c.chemist?.territory?.name || empInfoMap.get(c.employeeId)?.territory || "Unassigned",
        chemistId: c.chemistId,
        chemistName: c.chemist?.name || "Unknown Chemist",
        paymentMode: parsed.paymentMode,
        linkedInvoiceNo: parsed.linkedInvoiceNo || "—",
        referenceNote: c.refNumber || "—",
        amount: round2(Number(c.amount)),
        runningTotal: runningMap.get(c.id) ?? round2(Number(c.amount)),
      };
    });

    // MR Summary Scorecard (NO profit/margin/cost/purchase!)
    const mrSummary = employees.map((e) => {
      const eOrders = orders.filter((o) => o.employeeId === e.id);
      const eCols = collections.filter((c) => c.employeeId === e.id);
      const billedQty = eOrders.reduce((s, o) => s + o.billedQty, 0);
      const freeQty = eOrders.reduce((s, o) => s + o.freeQty, 0);
      const taxableSales = round2(eOrders.reduce((s, o) => s + o.taxableTotal, 0));
      const gstTotal = round2(eOrders.reduce((s, o) => s + o.gstTotal, 0));
      const ourSales = round2(eOrders.reduce((s, o) => s + o.companyValue, 0));
      const pcdSales = round2(eOrders.reduce((s, o) => s + o.pcdValue, 0));
      const totalSales = round2(eOrders.reduce((s, o) => s + o.grandTotal, 0));
      const invoicedSales = round2(eOrders.filter((o) => o.invoiceNo !== "Not Invoiced").reduce((s, o) => s + o.grandTotal, 0));
      const deliveredSales = round2(eOrders.filter((o) => o.status === OrderStatus.DELIVERED).reduce((s, o) => s + o.grandTotal, 0));
      const collectedTotal = round2(eCols.reduce((s, c) => s + c.amount, 0));
      const pendingBalance = round2(Math.max(0, totalSales - collectedTotal));
      const chemists = new Set([...eOrders.map((o) => o.chemistId).filter(Boolean), ...eCols.map((c) => c.chemistId)]);
      const info = empInfoMap.get(e.id)!;
      return {
        mrName: info.name,
        role: info.role,
        territory: info.territory,
        ordersCount: eOrders.length,
        uniqueChemists: chemists.size,
        billedQty,
        freeQty,
        taxableSales,
        gstTotal,
        ourSales,
        pcdSales,
        totalSales,
        invoicedSales,
        deliveredSales,
        receiptsCount: eCols.length,
        collectedTotal,
        pendingBalance,
      };
    });

    // Chemist Balance Summary
    const chemMap = new Map<string, { name: string; territory: string; mrs: Set<string>; orders: number; sales: number; collected: number }>();
    for (const o of orders) {
      if (!o.chemistId) continue;
      if (!chemMap.has(o.chemistId)) {
        chemMap.set(o.chemistId, { name: o.partyName, territory: o.territory, mrs: new Set(), orders: 0, sales: 0, collected: 0 });
      }
      const b = chemMap.get(o.chemistId)!;
      b.mrs.add(o.mrName);
      b.orders++;
      b.sales = round2(b.sales + o.grandTotal);
    }
    for (const c of collections) {
      if (!chemMap.has(c.chemistId)) {
        chemMap.set(c.chemistId, { name: c.chemistName, territory: c.territory, mrs: new Set(), orders: 0, sales: 0, collected: 0 });
      }
      const b = chemMap.get(c.chemistId)!;
      b.mrs.add(c.mrName);
      b.collected = round2(b.collected + c.amount);
    }
    const chemistSummary = [...chemMap.values()]
      .map((b) => ({
        chemistName: b.name,
        territory: b.territory,
        mrs: [...b.mrs].join(", "),
        ordersCount: b.orders,
        totalSales: b.sales,
        collectedTotal: b.collected,
        pendingBalance: round2(b.sales - b.collected),
      }))
      .sort((a, b) => b.totalSales - a.totalSales);

    const itemizedSales = orders.flatMap((o) => o.items);

    const visits = rawVisits.map((v) => ({
      date: v.createdAt.toISOString().slice(0, 10),
      time: v.createdAt.toISOString().slice(11, 16),
      mrName: empInfoMap.get(v.employeeId)?.name || "Unknown",
      entityType: v.doctor ? "DOCTOR" : v.chemist ? "CHEMIST" : v.hospital ? "HOSPITAL" : "OTHER",
      entityName: v.doctor?.fullName || v.chemist?.name || v.hospital?.name || "Unknown",
      areaBeat: v.doctor?.beatName || v.chemist?.beatName || v.doctor?.subArea || v.chemist?.subArea || "—",
      purpose: v.purpose,
      feedback: v.feedback || "—",
      durationMinutes: v.durationMinutes ?? 0,
      boxesPlaced: v.boxesPlaced ?? 0,
      cqsScore: v.cqsScore ?? null,
    }));

    const tpMap = new Map<string, { planned: number; done: number }>();
    for (const d of rawTourPlanDays) {
      const k = `${d.tourPlan.employeeId}::${d.date.toISOString().slice(0, 10)}`;
      if (!tpMap.has(k)) tpMap.set(k, { planned: 0, done: 0 });
      const b = tpMap.get(k)!;
      b.planned++;
      if (d.isCompleted || d.visitStatus === "DONE") b.done++;
    }

    const attendance = rawAttendance.map((a) => {
      const ymd = a.date.toISOString().slice(0, 10);
      const tp = tpMap.get(`${a.employeeId}::${ymd}`);
      return {
        date: ymd,
        mrName: empInfoMap.get(a.employeeId)?.name || "Unknown",
        status: a.status,
        checkIn: a.checkIn.toISOString().slice(11, 16),
        checkOut: a.checkOut ? a.checkOut.toISOString().slice(11, 16) : "—",
        plannedStops: tp?.planned ?? 0,
        completedStops: tp?.done ?? 0,
      };
    });

    const samples = rawSamples.map((s) => ({
      date: s.visit.createdAt.toISOString().slice(0, 10),
      mrName: empInfoMap.get(s.visit.employeeId)?.name || "Unknown",
      entityName: s.visit.doctor?.fullName || s.visit.chemist?.name || s.visit.hospital?.name || "Unknown",
      medicineType: s.product.inventoryScope === "PCD" ? "PCD" : "OUR",
      productName: s.product.name,
      sku: s.product.sku,
      quantity: s.quantity,
    }));

    if (format === "json") {
      return ok({
        meta: {
          reportType,
          productScope,
          scopeLabel: scopeLabel(productScope),
          periodLabel: range.label,
          employeesCount: employees.length,
          includesCollectionsNote:
            productScope === "ALL" ? "All collections" : "All MR collections (receipts are not tagged by medicine scope)",
        },
        mrSummary,
        orders: orders.map(({ items, ...rest }) => rest),
        itemizedSales,
        collections,
        chemistSummary,
        ...(reportType === "COMPLETE" ? { visits, attendance, samples } : {}),
      });
    }

    // Build crisp Excel (.xlsx) workbook with ZERO profit/cost/purchase data
    const wb = new ExcelJS.Workbook();
    wb.creator = "Metapharsic Lifesciences — Trend MR";
    wb.created = new Date();
    const CURR = '"₹"#,##0.00';

    const titleText = `Metapharsic — ${reportType === "COMPLETE" ? "Complete Field Report" : "MR Sales & Collections"} (${scopeLabel(productScope)})`;
    const whoText =
      employees.length === 1
        ? employees[0].firstName + " " + employees[0].lastName
        : `${employees.length} Active Rep(s)`;

    // Sheet 1: Summary
    const s1 = wb.addWorksheet("Summary", { views: [{ state: "frozen", ySplit: 4 }] });
    s1.mergeCells("A1:P1");
    s1.getCell("A1").value = titleText;
    s1.getCell("A1").font = { name: "Segoe UI", size: 15, bold: true, color: { argb: "FFFFFF" } };
    s1.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "065F46" } };
    s1.getRow(1).height = 28;
    s1.mergeCells("A2:P2");
    s1.getCell("A2").value = `Rep: ${whoText}  |  Period: ${range.label}  |  Medicine Scope: ${scopeLabel(productScope)}  |  Generated: ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
    s1.getCell("A2").font = { name: "Segoe UI", size: 10, italic: true, color: { argb: "334155" } };
    s1.addRow([]);
    styleHeader(s1.addRow([
      "MR Name", "Role", "Territory", "Orders", "Unique Chemists", "Billed Qty", "Free Qty",
      "Taxable Sales (₹)", "GST (₹)", "Our Medicines (₹)", "PCD Exclusive (₹)", "Total Sales Incl. GST (₹)",
      "Invoiced (₹)", "Delivered (₹)", "Receipts", "Collected (₹)", "Pending Balance (₹)",
    ]));
    for (const m of mrSummary) {
      const r = s1.addRow([
        m.mrName, m.role, m.territory, m.ordersCount, m.uniqueChemists, m.billedQty, m.freeQty,
        m.taxableSales, m.gstTotal, m.ourSales, m.pcdSales, m.totalSales,
        m.invoicedSales, m.deliveredSales, m.receiptsCount, m.collectedTotal, m.pendingBalance,
      ]);
      [8, 9, 10, 11, 12, 13, 14, 16, 17].forEach((c) => (r.getCell(c).numFmt = CURR));
    }
    const totRow = s1.addRow([
      "TOTAL", "", "",
      mrSummary.reduce((s, m) => s + m.ordersCount, 0),
      new Set([...orders.map((o) => o.chemistId).filter(Boolean), ...collections.map((c) => c.chemistId)]).size,
      mrSummary.reduce((s, m) => s + m.billedQty, 0),
      mrSummary.reduce((s, m) => s + m.freeQty, 0),
      round2(mrSummary.reduce((s, m) => s + m.taxableSales, 0)),
      round2(mrSummary.reduce((s, m) => s + m.gstTotal, 0)),
      round2(mrSummary.reduce((s, m) => s + m.ourSales, 0)),
      round2(mrSummary.reduce((s, m) => s + m.pcdSales, 0)),
      round2(mrSummary.reduce((s, m) => s + m.totalSales, 0)),
      round2(mrSummary.reduce((s, m) => s + m.invoicedSales, 0)),
      round2(mrSummary.reduce((s, m) => s + m.deliveredSales, 0)),
      mrSummary.reduce((s, m) => s + m.receiptsCount, 0),
      round2(mrSummary.reduce((s, m) => s + m.collectedTotal, 0)),
      round2(mrSummary.reduce((s, m) => s + m.pendingBalance, 0)),
    ]);
    totRow.font = { bold: true };
    [8, 9, 10, 11, 12, 13, 14, 16, 17].forEach((c) => (totRow.getCell(c).numFmt = CURR));
    autoFit(s1);

    // Sheet 2: Orders & Invoices
    const s2 = wb.addWorksheet("Orders & Invoices", { views: [{ state: "frozen", ySplit: 1 }] });
    styleHeader(s2.addRow([
      "Date", "MR Name", "Territory", "Status", "Medicine Type", "Invoice No", "Paid Status", "Due Date",
      "Party Name", "Distributor", "Billed Qty", "Free Qty", "Taxable (₹)", "Discount (₹)", "GST (₹)",
      "Round Off (₹)", "Our Meds (₹)", "PCD Meds (₹)", "Total Sales (₹)",
    ]));
    for (const o of orders) {
      const r = s2.addRow([
        o.date, o.mrName, o.territory, o.status, o.orderScope, o.invoiceNo, o.paymentStatus, o.dueDate,
        o.partyName, o.distributorName, o.billedQty, o.freeQty, o.taxableTotal, o.discountTotal, o.gstTotal,
        o.roundOff, o.companyValue, o.pcdValue, o.grandTotal,
      ]);
      [13, 14, 15, 16, 17, 18, 19].forEach((c) => (r.getCell(c).numFmt = CURR));
    }
    autoFit(s2);

    // Sheet 3: Itemized Sales
    const s3 = wb.addWorksheet("Itemized Sales", { views: [{ state: "frozen", ySplit: 1 }] });
    styleHeader(s3.addRow([
      "Date", "MR Name", "Invoice No", "Party Name", "Type", "Product", "SKU", "Pack Size",
      "HSN", "Batch", "MRP (₹)", "Qty", "Free Qty", "Rate (₹)", "Disc %", "Taxable (₹)", "GST %", "GST (₹)", "Line Total (₹)",
    ]));
    for (const it of itemizedSales) {
      const r = s3.addRow([
        it.date, it.mrName, it.invoiceNo, it.partyName, it.medicineType, it.productName, it.sku, it.packSize,
        it.hsnCode, it.batchNo, it.mrp, it.qty, it.freeQty, it.rate, it.discountPct, it.taxableValue, it.gstPct, it.gstAmount, it.lineTotal,
      ]);
      [11, 14, 16, 18, 19].forEach((c) => (r.getCell(c).numFmt = CURR));
    }
    autoFit(s3);

    // Sheet 4: Collections
    const s4 = wb.addWorksheet("Collections", { views: [{ state: "frozen", ySplit: 1 }] });
    styleHeader(s4.addRow([
      "Date", "Time", "MR Name", "Territory", "Chemist", "Payment Mode", "Linked Invoice", "Reference", "Amount (₹)", "Running Total (₹)",
    ]));
    for (const c of collections) {
      const r = s4.addRow([c.date, c.time, c.mrName, c.territory, c.chemistName, c.paymentMode, c.linkedInvoiceNo, c.referenceNote, c.amount, c.runningTotal]);
      r.getCell(9).numFmt = CURR;
      r.getCell(10).numFmt = CURR;
    }
    autoFit(s4);

    // Sheet 5: Chemist Summary
    const s5 = wb.addWorksheet("Chemist Summary", { views: [{ state: "frozen", ySplit: 1 }] });
    styleHeader(s5.addRow(["Chemist", "Territory", "MR(s)", "Orders", "Total Sales (₹)", "Collected (₹)", "Pending Balance (₹)"]));
    for (const ch of chemistSummary) {
      const r = s5.addRow([ch.chemistName, ch.territory, ch.mrs, ch.ordersCount, ch.totalSales, ch.collectedTotal, ch.pendingBalance]);
      [5, 6, 7].forEach((c) => (r.getCell(c).numFmt = CURR));
    }
    autoFit(s5);

    if (reportType === "COMPLETE") {
      // Sheet 6: Field Calls
      const s6 = wb.addWorksheet("Field Calls (DCR)", { views: [{ state: "frozen", ySplit: 1 }] });
      styleHeader(s6.addRow(["Date", "Time", "MR Name", "Type", "Entity Name", "Area / Beat", "Purpose", "Feedback", "Duration (min)", "Boxes Placed", "CQS"]));
      for (const v of visits) {
        s6.addRow([v.date, v.time, v.mrName, v.entityType, v.entityName, v.areaBeat, v.purpose, v.feedback, v.durationMinutes, v.boxesPlaced, v.cqsScore ?? "—"]);
      }
      autoFit(s6);

      // Sheet 7: Attendance & Tour Plan
      const s7 = wb.addWorksheet("Attendance & Tour Plan", { views: [{ state: "frozen", ySplit: 1 }] });
      styleHeader(s7.addRow(["Date", "MR Name", "Status", "Check-In", "Check-Out", "Planned Stops", "Completed Stops"]));
      for (const a of attendance) {
        s7.addRow([a.date, a.mrName, a.status, a.checkIn, a.checkOut, a.plannedStops, a.completedStops]);
      }
      autoFit(s7);

      // Sheet 8: Samples Given
      const s8 = wb.addWorksheet("Samples Given", { views: [{ state: "frozen", ySplit: 1 }] });
      styleHeader(s8.addRow(["Date", "MR Name", "Entity Name", "Type", "Product", "SKU", "Quantity"]));
      for (const sm of samples) {
        s8.addRow([sm.date, sm.mrName, sm.entityName, sm.medicineType, sm.productName, sm.sku, sm.quantity]);
      }
      autoFit(s8);
    }

    const buf = await wb.xlsx.writeBuffer();
    const whoSlug =
      employees.length === 1
        ? `${employees[0].firstName}_${employees[0].lastName}`.replace(/[^a-zA-Z0-9]+/g, "_")
        : "All_Active_MRs";
    const filename = `MR_${reportType === "COMPLETE" ? "Complete" : "Sales"}_${productScope}_${whoSlug}_${timeframe}.xlsx`;

    return new NextResponse(Buffer.from(buf), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${filename}"`,
      },
    });
  } catch (err) {
    console.error("[GET /api/mr/reports/field-export]", err);
    return apiError("INTERNAL_ERROR", "Failed to generate MR report export", 500);
  }
}

export const GET = withAuth(handleExport, ALLOWED_ROLES);
