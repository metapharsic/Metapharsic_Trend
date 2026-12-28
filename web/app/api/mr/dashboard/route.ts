import { db } from "@/lib/db";
import { Role, TourPlanStatus, ExpenseStatus, OrderStatus } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, unauthorized, forbidden, notFound, apiError } from "@/lib/api-response";
import { startOfUtcDay, startOfUtcMonth, addUtcDays } from "@/lib/date";
import { evaluateGpsStatus, travelDistanceKm, coveragePercent } from "@/lib/field-tracking";
import { buildNotifications, monthElapsedFraction, RULE_THRESHOLDS } from "@/lib/notifications";
import { outstandingBalance, creditStatus, round2 } from "@/lib/credit";
import { mergeEmployeeTerritories } from "@/lib/team-scope";
import { computeLineTotals } from "@/lib/gst";


/**
 * Medical Representative daily overview.
 * Assembles the twelve dashboard tiles plus the derived notification feed.
 * Business rules live in lib/field-tracking.ts and lib/notifications.ts so they
 * stay testable independently of this query layer.
 */
async function getMrDashboard(req: AuthedRequest) {
  try {
    // Managers may inspect a specific rep's day via ?employeeId=; without it they
    // would otherwise see their own (empty) field activity, which is meaningless.
    const { searchParams } = new URL(req.url);
    const requestedEmployeeId = searchParams.get("employeeId");
    const isManager = ([
      Role.ADMIN,
      Role.MD,
      Role.NSM,
      Role.ZSM,
      Role.RM,
      Role.ASM,
    ] as Role[]).includes(req.user.role as Role);

    if (requestedEmployeeId && !isManager) {
      return forbidden("You may only view your own dashboard");
    }

    const employee = requestedEmployeeId
      ? await db.employee.findUnique({
          where: { id: requestedEmployeeId },
          include: {
            territories: { select: { id: true } },
            assignedTerritories: { select: { id: true } },
          },
        })
      : await db.employee.findUnique({
          where: { userId: req.user.sub },
          include: {
            territories: { select: { id: true } },
            assignedTerritories: { select: { id: true } },
          },
        });

    if (!employee) {
      return requestedEmployeeId
        ? notFound("Employee not found")
        : unauthorized("Employee record not found");
    }

    const territoryIds = mergeEmployeeTerritories(employee).map((t) => t.id);
    const today = startOfUtcDay();
    const tomorrow = addUtcDays(today, 1);
    const monthStart = startOfUtcMonth();
    const dow = today.getUTCDay();
    const weekStart = addUtcDays(today, -((dow + 6) % 7)); // Monday
    const now = new Date();

    const [
      plannedDays,
      visitsToday,
      ownOrderItemsAllTime,
      collectionsToday,
      collectionsWeek,
      collectionsMonth,
      collectionsAllTime,
      samplesToday,
      doctorsInTerritory,
      chemistsInTerritory,
      doctorsVisitedThisMonth,
      chemistsVisitedThisMonth,
      locationLogsToday,
      attendanceToday,
      expensesToday,
      pendingExpenses,
      rejectedExpenses,
      currentTourPlan,
      nextMonthTourPlan,
      lowStockInventory,
      territoryChemists,
      territoryOrderItems,
      territoryCollections,
      invoicesList,
      ownInvoicesAllTime,
      agedInvoicesCount,
    ] = await Promise.all([
      db.tourPlanDay.findMany({
        where: {
          date: { gte: today, lt: tomorrow },
          tourPlan: { employeeId: employee.id, status: TourPlanStatus.APPROVED },
        },
        include: { plannedDoctor: { select: { id: true, fullName: true, dpsTier: true } } },
        orderBy: { createdAt: "asc" },
      }),
      db.visit.findMany({
        where: { employeeId: employee.id, createdAt: { gte: today, lt: tomorrow } },
        select: {
          id: true,
          doctorId: true,
          chemistId: true,
          hospitalId: true,
          createdAt: true,
          doctor: { select: { fullName: true, subArea: true, beatName: true } },
          chemist: { select: { name: true, subArea: true, beatName: true } },
          hospital: { select: { name: true } },
        },
        orderBy: { createdAt: "desc" },
      }),
      db.orderItem.findMany({
        where: {
          order: {
            employeeId: employee.id,
            status: { not: OrderStatus.CANCELLED },
          },
        },
        select: {
          orderId: true,
          price: true,
          quantity: true,
          discountPct: true,
          gstPct: true,
          order: { select: { createdAt: true, status: true, invoice: { select: { grandTotal: true, amount: true } } } },
          product: { select: { inventoryScope: true } },
        },
      }),
      db.collection.aggregate({
        where: { employeeId: employee.id, createdAt: { gte: today, lt: tomorrow } },
        _sum: { amount: true },
      }),
      db.collection.aggregate({
        where: { employeeId: employee.id, createdAt: { gte: weekStart } },
        _sum: { amount: true },
      }),
      db.collection.aggregate({
        where: { employeeId: employee.id, createdAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      db.collection.aggregate({
        where: { employeeId: employee.id },
        _sum: { amount: true },
        _count: { id: true },
      }),
      db.sample.findMany({
        where: { visit: { employeeId: employee.id, createdAt: { gte: today, lt: tomorrow } } },
        select: { quantity: true },
      }),
      db.doctor.count({ where: { territoryId: { in: territoryIds } } }),
      db.chemist.count({ where: { territoryId: { in: territoryIds } } }),
      db.visit.findMany({
        where: {
          employeeId: employee.id,
          createdAt: { gte: monthStart },
          doctorId: { not: null },
        },
        distinct: ["doctorId"],
        select: { doctorId: true },
      }),
      db.visit.findMany({
        where: {
          employeeId: employee.id,
          createdAt: { gte: monthStart },
          chemistId: { not: null },
        },
        distinct: ["chemistId"],
        select: { chemistId: true },
      }),
      db.locationLog.findMany({
        where: { employeeId: employee.id, recordedAt: { gte: today, lt: tomorrow } },
        select: { latitude: true, longitude: true, isMocked: true, recordedAt: true },
        orderBy: { recordedAt: "asc" },
      }),
      db.attendance.findFirst({ where: { employeeId: employee.id, date: today }, orderBy: { checkIn: "desc" } }),
      db.expense.aggregate({
        where: { employeeId: employee.id, createdAt: { gte: today, lt: tomorrow } },
        _sum: { amount: true },
      }),
      db.expense.count({
        where: {
          employeeId: employee.id,
          status: {
            in: [ExpenseStatus.PENDING_ASM, ExpenseStatus.PENDING_RM, ExpenseStatus.PENDING_FINANCE],
          },
        },
      }),
      db.expense.count({
        where: { employeeId: employee.id, status: ExpenseStatus.REJECTED },
      }),
      db.tourPlan.findUnique({
        where: { employeeId_month: { employeeId: employee.id, month: monthStart } },
        select: { status: true },
      }),
      db.tourPlan.findUnique({
        where: {
          employeeId_month: {
            employeeId: employee.id,
            month: new Date(
              Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() + 1, 1)
            ),
          },
        },
        select: { status: true },
      }),
      db.sampleInventory.count({
        where: { employeeId: employee.id, quantity: { lte: RULE_THRESHOLDS.lowSampleStock } },
      }),
      db.chemist.findMany({
        where: { territoryId: { in: territoryIds } },
        select: { id: true, creditLimit: true },
      }),
      territoryIds.length > 0
        ? db.orderItem.findMany({
            where: {
              order: {
                chemist: { territoryId: { in: territoryIds } },
                status: { not: OrderStatus.CANCELLED },
              },
            },
            select: {
              price: true,
              quantity: true,
              discountPct: true,
              gstPct: true,
              order: { select: { chemistId: true } },
            },
          })
        : Promise.resolve([]),
      territoryIds.length > 0
        ? db.collection.findMany({
            where: { chemist: { territoryId: { in: territoryIds } } },
            select: { amount: true, chemistId: true },
          })
        : Promise.resolve([]),
      db.invoice.findMany({
        where: {
          order: {
            employeeId: employee.id,
            status: { not: OrderStatus.CANCELLED },
          },
        },
        select: {
          id: true,
          invoiceNo: true,
          amount: true,
          grandTotal: true,
          paid: true,
          createdAt: true,
          order: {
            select: {
              id: true,
              chemist: { select: { name: true } },
              doctor: { select: { fullName: true } },
              distributor: { select: { name: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
        take: 10,
      }),
      db.invoice.findMany({
        where: {
          order: {
            employeeId: employee.id,
            status: { not: OrderStatus.CANCELLED },
          },
        },
        select: { amount: true, grandTotal: true, paid: true },
      }),
      db.invoice.count({
        where: {
          order: {
            employeeId: employee.id,
            status: { not: OrderStatus.CANCELLED },
          },
          paid: false,
          createdAt: { lt: addUtcDays(startOfUtcDay(now), -RULE_THRESHOLDS.agedBillingDays) },
        },
      }),
    ]);

    // A planned call counts as completed when that specific Doctor or Chemist was visited today
    // or marked DONE directly in the N+1 tour plan.
    const visitedDoctorIdsToday = new Set(
      visitsToday.map((v) => v.doctorId).filter(Boolean) as string[]
    );
    const visitedChemistIdsToday = new Set(
      visitsToday.map((v) => v.chemistId).filter(Boolean) as string[]
    );

    const parsePlannedChemistMeta = (notes?: string | null): { id: string; name: string } | null => {
      if (!notes) return null;
      const m = notes.match(/<!--PLANNED_CHEMIST:(.*?)-->/);
      if (!m) return null;
      try {
        const parsed = JSON.parse(m[1]);
        return parsed?.id ? { id: parsed.id, name: parsed.name || "Retail Chemist" } : null;
      } catch {
        return null;
      }
    };

    const plannedStopItems = plannedDays
      .map((d) => {
        if (d.plannedDoctor) {
          const isVisited =
            d.isCompleted ||
            d.visitStatus === "DONE" ||
            visitedDoctorIdsToday.has(d.plannedDoctor.id);
          return {
            tourPlanDayId: d.id,
            type: "DOCTOR" as const,
            doctorId: d.plannedDoctor.id,
            chemistId: null as string | null,
            name: d.plannedDoctor.fullName,
            tier: d.plannedDoctor.dpsTier,
            completed: isVisited,
          };
        }
        const chemMeta = parsePlannedChemistMeta(d.completionNotes);
        if (chemMeta) {
          const isVisited =
            d.isCompleted ||
            d.visitStatus === "DONE" ||
            visitedChemistIdsToday.has(chemMeta.id);
          return {
            tourPlanDayId: d.id,
            type: "CHEMIST" as const,
            doctorId: null as string | null,
            chemistId: chemMeta.id,
            name: chemMeta.name,
            tier: "CHEMIST",
            completed: isVisited,
          };
        }
        return null;
      })
      .filter((x): x is NonNullable<typeof x> => x !== null);

    const plannedDoctorIds = plannedDays
      .map((d) => d.plannedDoctor?.id)
      .filter(Boolean) as string[];
    const completedPlanned = plannedStopItems.filter((item) => item.completed);
    const pendingPlanned = plannedStopItems.filter((item) => !item.completed);

    // Compute accurate GST-inclusive & discounted sales for Today, Month, and All Time, split by COMPANY vs PCD
    let salesToday = 0;
    let salesTodayCompany = 0;
    let salesTodayPcd = 0;
    let salesMonth = 0;
    let salesMonthCompany = 0;
    let salesMonthPcd = 0;
    let salesAllTime = 0;
    let salesAllTimeCompany = 0;
    let salesAllTimePcd = 0;
    const ordersTodayIds = new Set<string>();
    const ordersMonthIds = new Set<string>();
    const ordersAllIds = new Set<string>();

    for (const item of ownOrderItemsAllTime) {
      const line = computeLineTotals({
        quantity: item.quantity,
        price: Number(item.price),
        discountPct: Number(item.discountPct ?? 0),
        gstPct: Number(item.gstPct ?? 0),
      });
      const isPcd = item.product.inventoryScope === "PCD";
      const createdAt = item.order.createdAt;
      ordersAllIds.add(item.orderId);
      salesAllTime += line.amount;
      if (isPcd) salesAllTimePcd += line.amount;
      else salesAllTimeCompany += line.amount;

      if (createdAt >= monthStart) {
        ordersMonthIds.add(item.orderId);
        salesMonth += line.amount;
        if (isPcd) salesMonthPcd += line.amount;
        else salesMonthCompany += line.amount;
      }
      if (createdAt >= today && createdAt < tomorrow) {
        ordersTodayIds.add(item.orderId);
        salesToday += line.amount;
        if (isPcd) salesTodayPcd += line.amount;
        else salesTodayCompany += line.amount;
      }
    }

    salesToday = round2(salesToday);
    salesTodayCompany = round2(salesTodayCompany);
    salesTodayPcd = round2(salesTodayPcd);
    salesMonth = round2(salesMonth);
    salesMonthCompany = round2(salesMonthCompany);
    salesMonthPcd = round2(salesMonthPcd);
    salesAllTime = round2(salesAllTime);
    salesAllTimeCompany = round2(salesAllTimeCompany);
    salesAllTimePcd = round2(salesAllTimePcd);

    const ownInvoicedTotal = round2(
      ownInvoicesAllTime.reduce((sum, inv) => sum + Number(inv.grandTotal ?? inv.amount ?? 0), 0)
    );
    const ownCollectionsTotal = round2(Number(collectionsAllTime._sum.amount ?? 0));
    const ownOutstanding = round2(Math.max(0, salesAllTime - ownCollectionsTotal));
    const ownAdvanceCredit = round2(Math.max(0, ownCollectionsTotal - salesAllTime));

    const samplesDistributed = samplesToday.reduce((sum, s) => sum + s.quantity, 0);

    const gps = evaluateGpsStatus(locationLogsToday, now);
    const travelKm = travelDistanceKm(locationLogsToday);

    const doctorCoverage = coveragePercent(doctorsVisitedThisMonth.length, doctorsInTerritory);

    const orderedByChemist = new Map<string, number>();
    for (const item of territoryOrderItems) {
      const key = item.order.chemistId;
      if (!key) continue;
      const line = computeLineTotals({
        quantity: item.quantity,
        price: Number(item.price),
        discountPct: Number(item.discountPct ?? 0),
        gstPct: Number(item.gstPct ?? 0),
      });
      orderedByChemist.set(key, (orderedByChemist.get(key) ?? 0) + line.amount);
    }
    const collectedByChemist = new Map<string, number>();
    for (const c of territoryCollections) {
      collectedByChemist.set(c.chemistId, (collectedByChemist.get(c.chemistId) ?? 0) + Number(c.amount));
    }
    let breachedCreditChemists = 0;
    let warningCreditChemists = 0;
    let territoryOutstanding = 0;
    for (const chemist of territoryChemists) {
      const outstanding = outstandingBalance(orderedByChemist.get(chemist.id) ?? 0, collectedByChemist.get(chemist.id) ?? 0);
      territoryOutstanding += outstanding;
      const status = creditStatus({
        creditLimit: chemist.creditLimit !== null ? Number(chemist.creditLimit) : null,
        outstanding,
      });
      if (status === "BREACHED") breachedCreditChemists++;
      if (status === "WARNING") warningCreditChemists++;
    }
    territoryOutstanding = round2(territoryOutstanding);

    const notifications = buildNotifications({
      now,
      checkedIn: Boolean(attendanceToday) && !attendanceToday?.checkOut,
      gpsStatus: gps.status,
      pendingVisits: pendingPlanned.length,
      tourPlanStatus: (currentTourPlan?.status ?? "NONE") as
        | "NONE"
        | "DRAFT"
        | "PENDING_ASM"
        | "APPROVED"
        | "REJECTED",
      nextMonthTourPlanSubmitted: Boolean(nextMonthTourPlan),
      rejectedExpenseCount: rejectedExpenses,
      lowStockProducts: lowStockInventory,
      doctorCoveragePercent: doctorCoverage,
      monthElapsedFraction: monthElapsedFraction(now),
      breachedCreditChemists,
      warningCreditChemists,
      agedInvoices: agedInvoicesCount,
    });

    // Persist critical/error alerts so admins can see a cross-MR feed with read state.
    const persistWorthy = notifications.filter((n) => n.severity === "CRITICAL" || n.severity === "ERROR");
    if (persistWorthy.length > 0) {
      await Promise.all(
        persistWorthy.map((n) =>
          db.notification.upsert({
            where: { employeeId_code: { employeeId: employee.id, code: n.code } },
            create: { employeeId: employee.id, code: n.code, severity: n.severity, message: n.message, action: n.action },
            update: { severity: n.severity, message: n.message, action: n.action, read: false },
          })
        )
      );
    }

    return ok({
      todaysVisits: {
        planned: plannedStopItems.length,
        list: pendingPlanned.map((item) => ({
          tourPlanDayId: item.tourPlanDayId,
          type: item.type,
          doctorId: item.doctorId,
          chemistId: item.chemistId,
          name: item.name,
          tier: item.tier,
        })),
      },
      pendingVisits: { count: pendingPlanned.length },
      completedVisits: {
        total: visitsToday.length,
        planned: completedPlanned.length,
        unplanned: Math.max(0, visitsToday.length - completedPlanned.length),
        list: visitsToday.map((v) => ({
          id: v.id,
          name: v.doctor?.fullName ?? v.chemist?.name ?? v.hospital?.name ?? "Unknown",
          area: v.doctor?.subArea ?? v.chemist?.subArea ?? "General Area",
          subArea: v.doctor?.subArea ?? v.chemist?.subArea ?? null,
          beatName: v.doctor?.beatName ?? v.chemist?.beatName ?? null,
          createdAt: v.createdAt.toISOString(),
        })),
      },
      salesToday: {
        amount: salesToday,
        company: salesTodayCompany,
        pcd: salesTodayPcd,
        ordersCount: ordersTodayIds.size,
      },
      salesSummary: {
        month: salesMonth,
        monthCompany: salesMonthCompany,
        monthPcd: salesMonthPcd,
        monthOrders: ordersMonthIds.size,
        allTime: salesAllTime,
        allTimeCompany: salesAllTimeCompany,
        allTimePcd: salesAllTimePcd,
        allTimeOrders: ordersAllIds.size,
        invoicedAllTime: ownInvoicedTotal,
      },
      collection: {
        amount: Number(collectionsToday._sum.amount ?? 0),
        today: Number(collectionsToday._sum.amount ?? 0),
        week: Number(collectionsWeek._sum.amount ?? 0),
        month: Number(collectionsMonth._sum.amount ?? 0),
        allTime: ownCollectionsTotal,
        receiptsCount: collectionsAllTime._count.id,
        outstanding: ownOutstanding,
        overCollected: ownAdvanceCredit,
        territoryOutstanding,
      },
      samplesDistributed: { units: samplesDistributed },
      doctorCoverage: {
        visited: doctorsVisitedThisMonth.length,
        total: doctorsInTerritory,
        percent: doctorCoverage,
      },
      chemistCoverage: {
        visited: chemistsVisitedThisMonth.length,
        total: chemistsInTerritory,
        percent: coveragePercent(chemistsVisitedThisMonth.length, chemistsInTerritory),
      },
      travelDistance: { km: travelKm, fixes: locationLogsToday.length },
      gpsStatus: {
        status: gps.status,
        lastFixAt: gps.lastFixAt,
        minutesSinceLastFix: gps.minutesSinceLastFix,
        critical: gps.critical,
      },
      expenses: {
        today: Number(expensesToday._sum.amount ?? 0),
        pending: pendingExpenses,
        rejected: rejectedExpenses,
      },
      notifications,
      attendance: {
        checkedIn: Boolean(attendanceToday) && !attendanceToday?.checkOut,
        checkInTime: attendanceToday?.checkIn ?? null,
        checkedOut: Boolean(attendanceToday?.checkOut),
      },
      employee: {
        id: employee.id,
        name: `${employee.firstName} ${employee.lastName}`,
        isSelf: !requestedEmployeeId,
      },
      invoices: invoicesList.map((inv) => ({
        id: inv.id,
        invoiceNo: inv.invoiceNo,
        amount: round2(Number(inv.grandTotal ?? inv.amount ?? 0)),
        paid: inv.paid,
        createdAt: inv.createdAt.toISOString(),
        orderId: inv.order.id,
        chemistName: inv.order.chemist?.name || inv.order.doctor?.fullName || "Direct Order",
        distributorName: inv.order.distributor?.name || "Unknown Distributor",
      })),
    });
  } catch (err) {
    console.error("[GET /api/mr/dashboard]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to load MR dashboard", 500);
  }
}

export const GET = withAuth(getMrDashboard, [
  Role.MR,
  Role.ASM,
  Role.RM,
  Role.ZSM,
  Role.NSM,
  Role.MD,
  Role.ADMIN,
]);
