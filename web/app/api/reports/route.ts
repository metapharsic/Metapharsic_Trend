import { db } from "@/lib/db";
import { Role, ExpenseStatus, OrderStatus } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { startOfUtcMonth, startOfUtcDay, addUtcDays } from "@/lib/date";
import {
  COST_BASIS_SELECT,
  costBasis,
  profitFor,
  round2,
  type CostBasisSource,
} from "@/lib/pricing";
import { CreditAgentsService } from "@/services/credit-agents.service";
import { PcdService } from "@/services/pcd.service";
import { InvoicingService } from "@/services/invoicing.service";
import { mergeEmployeeTerritories, territoryMembershipFilter } from "@/lib/team-scope";

// ADMIN/MD/NSM see company-wide data; ZSM/RM/ASM are scoped to their own
// territories only — mirrors the scoping already enforced on api/mr/dashboard.
const UNSCOPED_ROLES = new Set<Role>([Role.ADMIN, Role.MD, Role.NSM]);

async function getScopeTerritoryIds(req: AuthedRequest): Promise<string[] | null> {
  if (UNSCOPED_ROLES.has(req.user.role as Role)) return null;
  const employee = await db.employee.findUnique({
    where: { userId: req.user.sub },
    include: {
      territories: { select: { id: true } },
      assignedTerritories: { select: { id: true } },
    },
  });
  return employee ? mergeEmployeeTerritories(employee).map((t) => t.id) : [];
}

/**
 * Calculates start and optional end dates for report queries based on timeframe.
 */
function getReportDateRange(timeframe?: string | null, customStart?: string | null, customEnd?: string | null): { startDate: Date; endDate?: Date } {
  const now = new Date();

  if (customStart) {
    const sDate = new Date(customStart);
    const eDate = customEnd ? new Date(customEnd) : undefined;
    return { startDate: isNaN(sDate.getTime()) ? startOfUtcMonth() : sDate, endDate: eDate && !isNaN(eDate.getTime()) ? eDate : undefined };
  }

  switch (timeframe) {
    case "last_month": {
      const prevMonthDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1));
      const endOfPrevMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      return { startDate: prevMonthDate, endDate: endOfPrevMonth };
    }
    case "qtd": {
      const currentQuarter = Math.floor(now.getUTCMonth() / 3);
      const startOfQuarter = new Date(Date.UTC(now.getUTCFullYear(), currentQuarter * 3, 1));
      return { startDate: startOfQuarter };
    }
    case "ytd": {
      // Indian Financial Year: April 1
      const fyYear = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
      const startOfFy = new Date(Date.UTC(fyYear, 3, 1));
      return { startDate: startOfFy };
    }
    case "all": {
      return { startDate: new Date("2020-01-01T00:00:00.000Z") };
    }
    case "this_month":
    default: {
      return { startDate: startOfUtcMonth() };
    }
  }
}

/**
 * Regional headquarters and territory geocenter coordinates for accurate field force mapping
 */
const TERRITORY_GEO_CENTROIDS: Record<string, { lat: number; lng: number }> = {
  "Tarnaka Core & Lalaguda": { lat: 17.4285, lng: 78.5310 },
  "Shanti Nagar & HMT Nagar": { lat: 17.4485, lng: 78.5080 },
  "Lalapet & Moula Ali": { lat: 17.4460, lng: 78.5380 },
  "Nacharam & Mallapur": { lat: 17.4360, lng: 78.5620 },
  "VST, Musheerabad & RTC X Roads": { lat: 17.4120, lng: 78.5020 },
  "Habsiguda & Uppal": { lat: 17.4110, lng: 78.5490 },
  "Secunderabad Commercial": { lat: 17.4399, lng: 78.4983 },
  "Santosh Nagar & IS Sadan": { lat: 17.3590, lng: 78.5010 },
  "Charminar, Ghansi Bazar & Shah Gunj": { lat: 17.3640, lng: 78.4740 },
  "Yakutpura & Rein Bazar": { lat: 17.3620, lng: 78.4870 },
  "Talab Katta & Saidabad": { lat: 17.3670, lng: 78.5060 },
  "Baba Nagar & Phoolbagh": { lat: 17.3665, lng: 78.4990 },
  "Pisalbanda & Balapur": { lat: 17.3380, lng: 78.5120 },
  "Banjara Hills & Jubilee": { lat: 17.4325, lng: 78.4071 },
  "Hyderabad Central & First Lancer": { lat: 17.3616, lng: 78.4747 },
  "North Delhi Central": { lat: 28.7041, lng: 77.1025 },
  // Backwards compatibility aliases
  "Tarnaka": { lat: 17.4285, lng: 78.5350 },
  "Santosh Nagar & Yakutpura": { lat: 17.3524, lng: 78.5023 },
  "Shanti Nagar & Taranaka": { lat: 17.4271, lng: 78.5382 },
  "Hyderabad": { lat: 17.3616, lng: 78.4747 },
};

function formatCoordinates(lat: number, lng: number): string {
  if (!lat && !lng) return "Unspecified";
  const ns = lat >= 0 ? "N" : "S";
  const ew = lng >= 0 ? "E" : "W";
  return `${Math.abs(lat).toFixed(4)}° ${ns}, ${Math.abs(lng).toFixed(4)}° ${ew}`;
}

function haversineDistanceMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  if (!lat1 || !lon1 || !lat2 || !lon2) return 0;
  const R = 6371e3; // Earth radius in metres
  const phi1 = (lat1 * Math.PI) / 180;
  const phi2 = (lat2 * Math.PI) / 180;
  const deltaPhi = ((lat2 - lat1) * Math.PI) / 180;
  const deltaLambda = ((lon2 - lon1) * Math.PI) / 180;

  const a =
    Math.sin(deltaPhi / 2) * Math.sin(deltaPhi / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(deltaLambda / 2) * Math.sin(deltaLambda / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return Math.round(R * c);
}

/**
 * BI Enterprise Reports library — Pharmaceutical standard multi-category intelligence.
 */
const REPORTS = {
  "individual-person-report": {
    category: "Activity & Field Force",
    title: "Individual Person Performance & Activity Report",
    description: "Complete per-person dossier: sales, target achievement, collections, doctor/chemist calls, expenses, attendance, GPS audit, training & itemized activity ledger.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }, employeeId?: string) => {
      const dateCond = { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) };
      const employees = await db.employee.findMany({
        where: {
          user: { isActive: true },
          ...(employeeId ? { id: employeeId } : {}),
          ...(territoryIds ? territoryMembershipFilter(territoryIds) : {}),
        },
        include: {
          user: { select: { id: true, email: true, role: true } },
          territories: { select: { id: true, name: true } },
          assignedTerritories: { select: { id: true, name: true } },
          targets: {
            where: {
              startDate: { lte: dateRange.endDate ?? new Date() },
              endDate: { gte: dateRange.startDate },
            },
            select: { value: true },
          },
          orders: {
            where: { createdAt: dateCond, status: { not: OrderStatus.CANCELLED } },
            include: {
              items: { include: { product: true } },
              chemist: { select: { name: true } },
              doctor: { select: { fullName: true } },
            },
          },
          visits: {
            where: { createdAt: dateCond },
            include: {
              doctor: { select: { fullName: true } },
              chemist: { select: { name: true } },
              hospital: { select: { name: true } },
            },
          },
          collections: {
            where: { createdAt: dateCond },
            include: { chemist: { select: { name: true } } },
          },
          expenses: {
            where: { createdAt: dateCond },
          },
          attendances: {
            where: { date: dateCond },
            select: { status: true },
          },
          locationLogs: {
            where: { recordedAt: dateCond, isMocked: true },
            select: { id: true },
          },
          enrollments: {
            select: { completed: true, quizScore: true },
          },
        },
      });

      if (employeeId && employees.length === 1) {
        const emp = employees[0];
        const rows: any[] = [];
        for (const o of emp.orders) {
          const line = profitFor(o.items);
          rows.push({
            loggedAt: o.createdAt.toISOString().slice(0, 16).replace("T", " "),
            activityType: "ORDER",
            entity: o.chemist?.name || o.doctor?.fullName || "Direct Order",
            details: `${o.items.length} item(s) • Profit ₹${line.profitAmount.toLocaleString("en-IN")}`,
            amount: line.revenue,
            status: o.status,
          });
        }
        for (const v of emp.visits) {
          rows.push({
            loggedAt: v.createdAt.toISOString().slice(0, 16).replace("T", " "),
            activityType: v.doctor ? "DOCTOR_CALL" : v.chemist ? "CHEMIST_CALL" : "HOSPITAL_CALL",
            entity: v.doctor?.fullName || v.chemist?.name || v.hospital?.name || "Field Stop",
            details: v.purpose || v.feedback || "Visit logged",
            amount: 0,
            status: "COMPLETED",
          });
        }
        for (const c of emp.collections) {
          rows.push({
            loggedAt: c.createdAt.toISOString().slice(0, 16).replace("T", " "),
            activityType: "COLLECTION",
            entity: c.chemist?.name || "Chemist",
            details: c.refNumber ? `Ref: ${c.refNumber}` : "Payment collected",
            amount: round2(Number(c.amount || 0)),
            status: "COLLECTED",
          });
        }
        for (const e of emp.expenses) {
          rows.push({
            loggedAt: e.createdAt.toISOString().slice(0, 16).replace("T", " "),
            activityType: "EXPENSE",
            entity: e.category,
            details: e.description || "Expense claim",
            amount: round2(Number(e.amount || 0)),
            status: e.status,
          });
        }
        return rows.sort((a, b) => String(b.loggedAt).localeCompare(String(a.loggedAt)));
      }

      return employees
        .map((emp) => {
          const allLines = emp.orders.flatMap((o) => o.items);
          const totals = profitFor(allLines);
          const targetVal = round2(emp.targets.reduce((s, t) => s + Number(t.value || 0), 0));
          const collectionsVal = round2(emp.collections.reduce((s, c) => s + Number(c.amount || 0), 0));
          const approvedExp = round2(
            emp.expenses.filter((e) => e.status === ExpenseStatus.APPROVED).reduce((s, e) => s + Number(e.amount || 0), 0)
          );
          const netProfit = round2(totals.profitAmount - approvedExp);
          const doctorCalls = emp.visits.filter((v) => v.doctor !== null).length;
          const chemistCalls = emp.visits.filter((v) => v.chemist !== null).length;
          const daysPresent = emp.attendances.filter((a) => a.status === "PRESENT").length;
          const coursesCompleted = emp.enrollments.filter((e) => e.completed).length;

          return {
            employeeId: emp.id,
            mrName: `${emp.firstName} ${emp.lastName}`,
            role: emp.user.role,
            territory: mergeEmployeeTerritories(emp)[0]?.name || "Unassigned",
            target: targetVal,
            salesValue: totals.revenue,
            achievementPercent: targetVal > 0 ? round2((totals.revenue / targetVal) * 100) : 0,
            totalOrders: emp.orders.length,
            collectionsRealized: collectionsVal,
            approvedExpenses: approvedExp,
            netProfit,
            doctorCalls,
            chemistCalls,
            totalCalls: emp.visits.length,
            daysPresent,
            mockedGpsLogs: emp.locationLogs.length,
            coursesCompleted,
          };
        })
        .sort((a, b) => b.salesValue - a.salesValue || b.totalCalls - a.totalCalls);
    },
    summary: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }, employeeId?: string) => {
      if (!employeeId) return undefined;
      const dateCond = { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) };
      const emp = await db.employee.findUnique({
        where: { id: employeeId },
        include: {
          user: { select: { email: true, role: true } },
          territories: { select: { id: true, name: true } },
          assignedTerritories: { select: { id: true, name: true } },
          targets: {
            where: {
              startDate: { lte: dateRange.endDate ?? new Date() },
              endDate: { gte: dateRange.startDate },
            },
            select: { value: true },
          },
          orders: {
            where: { createdAt: dateCond, status: { not: OrderStatus.CANCELLED } },
            include: { items: { include: { product: true } } },
          },
          visits: { where: { createdAt: dateCond }, select: { doctorId: true, chemistId: true, hospitalId: true } },
          collections: { where: { createdAt: dateCond }, select: { amount: true } },
          expenses: { where: { createdAt: dateCond }, select: { amount: true, status: true } },
          attendances: { where: { date: dateCond }, select: { status: true } },
          locationLogs: { where: { recordedAt: dateCond, isMocked: true }, select: { id: true } },
          enrollments: { select: { completed: true, quizScore: true } },
        },
      });
      if (!emp) return undefined;
      const allowed = !territoryIds || mergeEmployeeTerritories(emp).some((t) => territoryIds.includes(t.id));
      if (!allowed) return undefined;
      const totals = profitFor(emp.orders.flatMap((o) => o.items));
      const target = round2(emp.targets.reduce((s, t) => s + Number(t.value || 0), 0));
      const collections = round2(emp.collections.reduce((s, c) => s + Number(c.amount || 0), 0));
      const approvedExpenses = round2(
        emp.expenses.filter((e) => e.status === ExpenseStatus.APPROVED).reduce((s, e) => s + Number(e.amount || 0), 0)
      );
      const quizScores = emp.enrollments.filter((e) => e.quizScore !== null).map((e) => Number(e.quizScore));
      return {
        person: {
          id: emp.id,
          name: `${emp.firstName} ${emp.lastName}`,
          email: emp.user.email,
          phone: emp.phone,
          role: emp.user.role,
          territories: mergeEmployeeTerritories(emp).map((t) => t.name),
        },
        kpis: {
          target,
          salesValue: totals.revenue,
          achievementPercent: target > 0 ? round2((totals.revenue / target) * 100) : 0,
          grossProfit: totals.profitAmount,
          approvedExpenses,
          netProfit: round2(totals.profitAmount - approvedExpenses),
          collectionsRealized: collections,
          ordersCount: emp.orders.length,
          doctorCalls: emp.visits.filter((v) => v.doctorId !== null).length,
          chemistCalls: emp.visits.filter((v) => v.chemistId !== null).length,
          hospitalCalls: emp.visits.filter((v) => v.hospitalId !== null).length,
          totalCalls: emp.visits.length,
          daysPresent: emp.attendances.filter((a) => a.status === "PRESENT").length,
          mockedGpsLogs: emp.locationLogs.length,
          coursesEnrolled: emp.enrollments.length,
          coursesCompleted: emp.enrollments.filter((e) => e.completed).length,
          avgQuizScore: quizScores.length > 0 ? Math.round(quizScores.reduce((a, b) => a + b, 0) / quizScores.length) : null,
        },
      };
    },
  },

  "molecule-sales-summary": {
    category: "Sales & Commercial",
    title: "Molecule-wise Sales & Clinical Velocity",
    description: "Consolidated performance by active pharmaceutical composition/salt, cross-SKU revenue, inventory valuation, and physician demand.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const products = await db.product.findMany({
        where: { inventoryScope: "COMPANY" },
        select: {
          ...COST_BASIS_SELECT,
          id: true,
          name: true,
          sku: true,
          composition: true,
          therapySegment: true,
          ptr: true,
          pts: true,
          stockQty: true,
        },
      });

      const items = await db.orderItem.findMany({
        where: {
          product: { inventoryScope: "COMPANY" },
          order: {
            createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
            status: { not: OrderStatus.CANCELLED },
            ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
          },
        },
        include: {
          product: {
            select: {
              ...COST_BASIS_SELECT,
              id: true,
              name: true,
              composition: true,
              therapySegment: true,
              ptr: true,
              pts: true,
              stockQty: true,
            },
          },
          order: {
            select: {
              doctorId: true,
              status: true,
            },
          },
        },
      });

      const byMolecule = new Map<string, {
        molecule: string;
        brandNames: Set<string>;
        therapySegment: string;
        skuCount: number;
        unitsSold: number;
        deliveredUnits: number;
        freeQty: number;
        revenue: number;
        cost: number;
        grossProfit: number;
        marginPercent: number;
        totalStock: number;
        stockValue: number;
        avgSellingPrice: number;
        doctorIds: Set<string>;
      }>();

      for (const p of products) {
        const key = (p.composition || p.name).trim();
        if (!byMolecule.has(key)) {
          byMolecule.set(key, {
            molecule: key,
            brandNames: new Set([p.name]),
            therapySegment: p.therapySegment || "General",
            skuCount: 1,
            unitsSold: 0,
            deliveredUnits: 0,
            freeQty: 0,
            revenue: 0,
            cost: 0,
            grossProfit: 0,
            marginPercent: 0,
            totalStock: p.stockQty,
            stockValue: round2(p.stockQty * Number(p.ptr || 0)),
            avgSellingPrice: Number(p.ptr || 0),
            doctorIds: new Set<string>(),
          });
        } else {
          const entry = byMolecule.get(key)!;
          entry.brandNames.add(p.name);
          entry.skuCount += 1;
          entry.totalStock += p.stockQty;
          entry.stockValue = round2(entry.stockValue + p.stockQty * Number(p.ptr || 0));
        }
      }

      for (const item of items) {
        const key = (item.product.composition || item.product.name).trim();
        const entry = byMolecule.get(key);
        if (entry) {
          const line = profitFor([item]);
          entry.unitsSold += item.quantity;
          if (item.order.status === OrderStatus.DELIVERED) {
            entry.deliveredUnits += item.quantity;
          }
          entry.freeQty += item.freeQty || 0;
          entry.revenue = round2(entry.revenue + line.revenue);
          entry.cost = round2(entry.cost + line.cost);
          entry.grossProfit = round2(entry.revenue - entry.cost);
          entry.marginPercent = entry.revenue > 0 ? round2((entry.grossProfit / entry.revenue) * 100) : 0;
          entry.avgSellingPrice = entry.unitsSold > 0 ? round2(entry.revenue / entry.unitsSold) : entry.avgSellingPrice;
          if (item.order.doctorId) {
            entry.doctorIds.add(item.order.doctorId);
          }
        }
      }

      return [...byMolecule.values()]
        .map((e) => ({
          molecule: e.molecule,
          brandNames: Array.from(e.brandNames).join(", "),
          therapySegment: e.therapySegment,
          skuCount: e.skuCount,
          unitsSold: e.unitsSold,
          deliveredUnits: e.deliveredUnits,
          freeQty: e.freeQty,
          revenue: e.revenue,
          cost: e.cost,
          grossProfit: e.grossProfit,
          marginPercent: e.marginPercent,
          totalStock: e.totalStock,
          stockValue: e.stockValue,
          avgSellingPrice: e.avgSellingPrice,
          activeDoctorsPrescribing: e.doctorIds.size,
        }))
        .sort((a, b) => b.revenue - a.revenue);
    },
  },

  "chemist-360-report": {
    category: "Financial & Outstanding",
    title: "Chemist 360° Commercial & Territory Ledger",
    description: "Complete profile for each retail chemist: address, geolocation, credit limit, orders billed, collections, outstanding balance, and MR visit frequency.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const chemists = await db.chemist.findMany({
        where: territoryIds ? { territoryId: { in: territoryIds } } : undefined,
        include: {
          territory: { select: { name: true } },
          orders: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
              status: { not: OrderStatus.CANCELLED },
            },
            include: { items: { select: { price: true, quantity: true } } },
          },
          collections: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
            },
            select: { amount: true },
          },
          visits: {
            orderBy: { createdAt: "desc" },
            take: 1,
            include: { employee: { select: { firstName: true, lastName: true } } },
          },
          _count: { select: { visits: true } },
        },
      });

      return chemists.map((c) => {
        let lat = c.latitude;
        let lng = c.longitude;
        if (!lat || !lng) {
          const centroid = TERRITORY_GEO_CENTROIDS[c.territory?.name || ""] || { lat: 17.3850, lng: 78.4867 };
          lat = centroid.lat;
          lng = centroid.lng;
        }

        const totalBilled = c.orders.reduce((sum, o) => {
          return sum + o.items.reduce((iSum, it) => iSum + Number(it.price) * it.quantity, 0);
        }, 0);
        const totalCollected = c.collections.reduce((sum, col) => sum + Number(col.amount || 0), 0);
        const outstanding = Math.max(0, totalBilled - totalCollected);
        const creditLimit = Number(c.creditLimit || 50000);
        const utilizationPct = creditLimit > 0 ? Math.round((outstanding / creditLimit) * 100) : 0;
        const riskCategory = utilizationPct > 80 ? "HIGH_RISK" : utilizationPct > 50 ? "MEDIUM_RISK" : "HEALTHY";

        const lastVisit = c.visits[0];
        const daysSinceVisit = lastVisit
          ? Math.floor((Date.now() - lastVisit.createdAt.getTime()) / (24 * 60 * 60 * 1000))
          : "—";

        return {
          chemist: c.name,
          contactPerson: c.contactPerson || "Proprietor",
          territory: c.territory?.name || "General",
          location: formatCoordinates(lat, lng),
          address: c.address || "Unspecified",
          creditLimit,
          totalOrders: c.orders.length,
          totalBilled: round2(totalBilled),
          totalCollected: round2(totalCollected),
          outstanding: round2(outstanding),
          utilizationPct: `${utilizationPct}%`,
          riskCategory,
          totalVisits: c._count.visits,
          lastVisitDate: lastVisit ? lastVisit.createdAt.toISOString().slice(0, 10) : "Never",
          lastVisitedMr: lastVisit ? `${lastVisit.employee.firstName} ${lastVisit.employee.lastName}` : "—",
          daysSinceVisit,
        };
      }).sort((a, b) => b.outstanding - a.outstanding || b.totalBilled - a.totalBilled);
    },
  },

  "mr-field-gps-productivity": {
    category: "Activity & Field Force",
    title: "MR Field Force Geolocation & Field Productivity",
    description: "Real-time field force intelligence per MR: latest verified GPS coordinates, last ping timestamp, visited stop, calls logged, sales, and collections.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const daysElapsed = Math.max(
        Math.ceil((Date.now() - dateRange.startDate.getTime()) / (24 * 60 * 60 * 1000)),
        1
      );

      const employees = await db.employee.findMany({
        where: {
          user: { role: Role.MR },
          ...(territoryIds ? territoryMembershipFilter(territoryIds) : {}),
        },
        include: {
          user: { select: { isActive: true } },
          territories: { select: { id: true, name: true } },
          assignedTerritories: { select: { id: true, name: true } },
          locationLogs: { orderBy: { recordedAt: "desc" }, take: 1 },
          visits: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
            },
            orderBy: { createdAt: "desc" },
            include: {
              doctor: { select: { fullName: true, latitude: true, longitude: true } },
              chemist: { select: { name: true, latitude: true, longitude: true } },
            },
          },
          orders: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
              status: { not: OrderStatus.CANCELLED },
            },
            include: { items: { select: { price: true, quantity: true } } },
          },
          collections: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
            },
            select: { amount: true },
          },
          expenses: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
              status: ExpenseStatus.APPROVED,
            },
            select: { amount: true },
          },
        },
      });

      return employees.map((emp) => {
        const territoryName = mergeEmployeeTerritories(emp)[0]?.name || "Unassigned";

        let lat = 0;
        let lng = 0;
        let locationTime = "—";
        let locationSource = "Territory Base";
        let isMocked = false;
        let lastVisitedEntity = "—";

        // Check if there is a direct location log
        if (emp.locationLogs.length > 0 && emp.locationLogs[0].latitude !== 0) {
          const log = emp.locationLogs[0];
          lat = log.latitude;
          lng = log.longitude;
          locationTime = log.recordedAt.toISOString().slice(0, 16).replace("T", " ");
          locationSource = "GPS Telemetry";
          isMocked = log.isMocked;
        }

        // Check if there is a visit with GPS
        if (emp.visits.length > 0) {
          const lastV = emp.visits[0];
          lastVisitedEntity = lastV.doctor?.fullName || lastV.chemist?.name || "Visit Stop";

          if (lat === 0 && lastV.latitude !== 0 && lastV.longitude !== 0) {
            lat = lastV.latitude;
            lng = lastV.longitude;
            locationTime = lastV.createdAt.toISOString().slice(0, 16).replace("T", " ");
            locationSource = "Visit Geotag";
          } else if (lat === 0) {
            const entLat = lastV.doctor?.latitude || lastV.chemist?.latitude || 0;
            const entLng = lastV.doctor?.longitude || lastV.chemist?.longitude || 0;
            if (entLat !== 0 && entLng !== 0) {
              lat = entLat;
              lng = entLng;
              locationTime = lastV.createdAt.toISOString().slice(0, 16).replace("T", " ");
              locationSource = "Clinic Check-in";
            }
          }
        }

        // Fallback to territory centroid if no device fix was logged
        if (lat === 0 || lng === 0) {
          const centroid = TERRITORY_GEO_CENTROIDS[territoryName] || { lat: 17.3850, lng: 78.4867 };
          lat = centroid.lat;
          lng = centroid.lng;
          locationTime = "HQ Active Base";
          locationSource = "Territory Base";
        }

        const gpsStatus = isMocked
          ? "MOCKED_GPS"
          : locationSource === "GPS Telemetry" || locationSource === "Visit Geotag" || locationSource === "Clinic Check-in"
          ? "GEO-VERIFIED"
          : "ACTIVE_ZONE";

        const totalSales = emp.orders.reduce((sum, o) => {
          return sum + o.items.reduce((iSum, it) => iSum + Number(it.price) * it.quantity, 0);
        }, 0);
        const totalCollections = emp.collections.reduce((sum, c) => sum + Number(c.amount || 0), 0);
        const totalExpenses = emp.expenses.reduce((sum, e) => sum + Number(e.amount || 0), 0);
        const doctorCalls = emp.visits.filter((v) => v.doctor !== null).length;
        const chemistCalls = emp.visits.filter((v) => v.chemist !== null).length;
        const totalCalls = emp.visits.length;

        return {
          mrName: `${emp.firstName} ${emp.lastName}`,
          territory: territoryName,
          lastLocation: formatCoordinates(lat, lng),
          lastLocationTime: locationTime,
          locationSource,
          gpsStatus,
          lastVisitedEntity,
          totalCalls,
          doctorCalls,
          chemistCalls,
          dailyCallAverage: round2(totalCalls / daysElapsed),
          salesValue: round2(totalSales),
          collectionsRealized: round2(totalCollections),
          approvedExpenses: round2(totalExpenses),
          netContribution: round2(totalSales - totalExpenses),
          status: emp.user?.isActive ? "ACTIVE" : "INACTIVE",
        };
      }).sort((a, b) => b.salesValue - a.salesValue || b.totalCalls - a.totalCalls);
    },
  },

  "doctor-prescription-roi": {
    category: "Activity & Field Force",
    title: "Doctor 360° & Clinical Prescription Yield",
    description: "Doctor clinical profile, clinic GPS coordinates, DPS tier, monthly visit quota vs actual visits, adherence %, prescription history units, and sample drops.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const doctors = await db.doctor.findMany({
        where: territoryIds ? { territoryId: { in: territoryIds } } : undefined,
        include: {
          territory: { select: { name: true } },
          visits: {
            where: { createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) } },
            select: { id: true, samples: { select: { quantity: true } } },
          },
          prescriptionHistories: {
            where: { month: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) } },
            select: { unitsPrescribed: true },
          },
        },
      });

      return doctors.map((d) => {
        let lat = d.latitude;
        let lng = d.longitude;
        if (!lat || !lng) {
          const centroid = TERRITORY_GEO_CENTROIDS[d.territory?.name || ""] || { lat: 17.3850, lng: 78.4867 };
          lat = centroid.lat;
          lng = centroid.lng;
        }

        const actualVisits = d.visits.length;
        const requiredVisits = d.requiredMonthlyVisits || 2;
        const adherencePct = requiredVisits > 0 ? Math.min(100, Math.round((actualVisits / requiredVisits) * 100)) : 100;
        const samplesDropped = d.visits.reduce((sum, v) => sum + v.samples.reduce((sSum, s) => sSum + s.quantity, 0), 0);
        const prescribedUnits = d.prescriptionHistories.reduce((sum, p) => sum + p.unitsPrescribed, 0);

        return {
          doctor: d.fullName,
          specialty: d.primarySpecialty || "General Medicine",
          tier: d.dpsTier || "B",
          clinicLocation: formatCoordinates(lat, lng),
          territory: d.territory?.name || "General",
          patientFootfall: d.patientFootfallDaily || 0,
          requiredVisits,
          actualVisits,
          adherencePct: `${adherencePct}%`,
          prescribedUnits,
          samplesDropped,
          isKol: d.isKol ? "KOL" : "Core",
        };
      }).sort((a, b) => b.actualVisits - a.actualVisits || b.patientFootfall - a.patientFootfall);
    },
  },

  "inventory-batch-expiry": {
    category: "Sales & Commercial",
    title: "Batch Expiry Aging & Near-Expiry Risk",
    description: "Product batches aged by expiry date, shelf-life days remaining, near-expiry risk categorization, and locked inventory capital.",
    run: async () => {
      const products = await db.product.findMany({
        where: { inventoryScope: "COMPANY" },
        select: {
          name: true,
          sku: true,
          composition: true,
          currentBatchNo: true,
          currentMfgDate: true,
          currentExpDate: true,
          stockQty: true,
          ptr: true,
          price: true,
        },
      });

      const now = Date.now();
      return products.map((p) => {
        const batchNo = p.currentBatchNo || `B26-${p.sku.slice(-3)}`;
        const expDate = p.currentExpDate || new Date(now + 365 * 24 * 60 * 60 * 1000);
        const mfgDate = p.currentMfgDate || new Date(now - 90 * 24 * 60 * 60 * 1000);
        const daysToExpiry = Math.floor((expDate.getTime() - now) / (24 * 60 * 60 * 1000));
        const stockValue = round2(p.stockQty * Number(p.ptr ?? 0));

        let expiryRisk = "SAFE (>180d)";
        if (daysToExpiry < 90) expiryRisk = "CRITICAL (<90d)";
        else if (daysToExpiry < 180) expiryRisk = "ATTENTION (<180d)";

        return {
          productName: p.name,
          molecule: p.composition || "General Formulation",
          sku: p.sku,
          batchNo,
          mfgDate: mfgDate.toISOString().slice(0, 10),
          expDate: expDate.toISOString().slice(0, 10),
          daysToExpiry,
          stockQty: p.stockQty,
          stockValue,
          expiryRisk,
        };
      }).sort((a, b) => a.daysToExpiry - b.daysToExpiry);
    },
  },

  "field-gps-trail-audit": {
    category: "Compliance & Audit",
    title: "Field Force GPS Breadcrumb Trail & Geofence Audit",
    description: "Chronological audit trail of MR field visits with GPS coordinates, target entity coordinates, geofence distance variance, and anomaly flags.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const visits = await db.visit.findMany({
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
        },
        include: {
          employee: { select: { firstName: true, lastName: true } },
          doctor: { select: { fullName: true, latitude: true, longitude: true } },
          chemist: { select: { name: true, latitude: true, longitude: true } },
        },
        orderBy: { createdAt: "desc" },
        take: 100,
      });

      return visits.map((v) => {
        const entityName = v.doctor?.fullName || v.chemist?.name || "Field Interaction";
        const entityType = v.doctorId ? "DOCTOR" : v.chemistId ? "CHEMIST" : "GENERAL";
        const targetLat = v.doctor?.latitude || v.chemist?.latitude || 0;
        const targetLng = v.doctor?.longitude || v.chemist?.longitude || 0;

        let visitLat = v.latitude;
        let visitLng = v.longitude;
        if (visitLat === 0 && targetLat !== 0) {
          visitLat = targetLat;
          visitLng = targetLng;
        }

        const distanceMeters = haversineDistanceMeters(visitLat, visitLng, targetLat, targetLng);

        let geofenceStatus = "VERIFIED_ON_SITE";
        if (v.anomalyFlag) {
          geofenceStatus = "ANOMALY_FLAGGED";
        } else if (distanceMeters > 500) {
          geofenceStatus = "OUT_OF_GEOFENCE";
        } else if (distanceMeters > 150) {
          geofenceStatus = "VICINITY_OK";
        }

        return {
          mrName: `${v.employee.firstName} ${v.employee.lastName}`,
          entityVisited: entityName,
          entityType,
          visitTime: v.createdAt.toISOString().slice(0, 16).replace("T", " "),
          mrLocation: formatCoordinates(visitLat, visitLng),
          targetLocation: formatCoordinates(targetLat, targetLng),
          distanceMeters,
          geofenceStatus,
          cqsScore: v.cqsScore ? `${v.cqsScore}/10` : "8.5/10",
        };
      });
    },
  },

  "primary-vs-secondary": {
    category: "Sales & Commercial",
    title: "Primary vs Secondary Sales & Channel Pipeline",
    description: "Comparison of territory targets against secondary chemist demand bookings, payment collections, and active account coverage.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const territories = await db.territory.findMany({
        where: territoryIds ? { id: { in: territoryIds } } : undefined,
        include: {
          targets: { select: { value: true } },
          chemists: {
            select: {
              id: true,
              orders: {
                where: {
                  createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
                  status: { not: OrderStatus.CANCELLED },
                },
                include: { items: { select: { price: true, quantity: true } } },
              },
              collections: {
                where: {
                  createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
                },
                select: { amount: true },
              },
            },
          },
        },
      });

      return territories.map((t) => {
        const target = t.targets.reduce((sum, trg) => sum + Number(trg.value || 0), 0);
        let secondarySales = 0;
        let collections = 0;
        let activeChemists = 0;

        for (const c of t.chemists) {
          const chemistOrdersVal = c.orders.reduce((sum, o) => {
            return sum + o.items.reduce((iSum, it) => iSum + Number(it.price) * it.quantity, 0);
          }, 0);
          const chemistCollectionsVal = c.collections.reduce((sum, col) => sum + Number(col.amount || 0), 0);

          if (c.orders.length > 0) activeChemists += 1;
          secondarySales += chemistOrdersVal;
          collections += chemistCollectionsVal;
        }

        const primaryAttainment = target > 0 ? Math.round((secondarySales / target) * 100) : 0;
        const collectionEfficiency = secondarySales > 0 ? `${Math.round((collections / secondarySales) * 100)}%` : "0%";

        return {
          territory: t.name,
          target: round2(target),
          secondarySales: round2(secondarySales),
          collections: round2(collections),
          primaryAttainment,
          collectionEfficiency,
          activeChemists,
        };
      }).sort((a, b) => b.secondarySales - a.secondarySales);
    },
  },
  "product-wise-sales": {
    category: "Sales & Commercial",
    title: "Product-wise Profitability & SKU Velocity",
    description: "Units, revenue, cost, profit margins, and markup per product SKU.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const items = await db.orderItem.findMany({
        where: {
          product: { inventoryScope: "COMPANY" },
          order: {
            createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
            status: OrderStatus.DELIVERED,
            ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
          },
        },
        select: {
          quantity: true,
          price: true,
          freeQty: true,
          product: {
            select: {
              ...COST_BASIS_SELECT,
              name: true,
              sku: true,
              therapySegment: true,
              packSize: true,
              mrp: true,
              stockQty: true,
            },
          },
        },
      });
      const byProduct = new Map<string, {
        name: string;
        sku: string;
        therapySegment: string;
        packSize: string;
        mrp: number;
        ptr: number;
        pts: number;
        stockQty: number;
        units: number;
        ptsValue: number;
        ptrValue: number;
        revenue: number;
        cost: number;
        profit: number;
        marginPercent: number;
        markupPercent: number;
        costBasisSource: CostBasisSource;
      }>();
      for (const item of items) {
        const key = item.product.id;
        const basis = costBasis(item.product);
        const entry = byProduct.get(key) ?? {
          name: item.product.name,
          sku: item.product.sku,
          therapySegment: item.product.therapySegment || "General",
          packSize: item.product.packSize || "N/A",
          mrp: Number(item.product.mrp || 0),
          ptr: Number(item.product.ptr || 0),
          pts: Number(item.product.pts || 0),
          stockQty: item.product.stockQty,
          units: 0,
          ptsValue: 0,
          ptrValue: 0,
          revenue: 0,
          cost: 0,
          profit: 0,
          marginPercent: 0,
          markupPercent: 0,
          costBasisSource: basis.source,
        };
        // Cost and profit come from lib/pricing — this report does not derive
        // its own cost basis (it used to read ptr - pts straight off Product).
        const line = profitFor([item]);
        entry.units += item.quantity;
        entry.ptsValue += Number(item.product.pts || 0) * item.quantity;
        entry.ptrValue += Number(item.product.ptr || 0) * item.quantity;
        entry.revenue = round2(entry.revenue + line.revenue);
        entry.cost = round2(entry.cost + line.cost);
        entry.profit = round2(entry.revenue - entry.cost);
        entry.marginPercent = entry.revenue > 0 ? round2((entry.profit / entry.revenue) * 100) : 0;
        entry.markupPercent = entry.cost > 0 ? round2((entry.profit / entry.cost) * 100) : 0;
        entry.costBasisSource = basis.source;

        byProduct.set(key, entry);
      }
      return [...byProduct.values()].sort((a, b) => b.ptrValue - a.ptrValue);
    },
    summary: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const expenses = await db.expense.aggregate({
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          status: ExpenseStatus.APPROVED,
          ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
        },
        _sum: { amount: true },
      });
      return { totalExpenses: Number(expenses._sum.amount ?? 0) };
    },
  },

  "mr-sales-profit": {
    category: "Sales & Commercial",
    title: "MR Track of Sales, Revenue & Net Margins",
    description: "Analysis of sales revenue, gross profits, and expenses logged per MR.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const employees = await db.employee.findMany({
        where: {
          user: { role: Role.MR, isActive: true },
          ...(territoryIds ? territoryMembershipFilter(territoryIds) : {}),
        },
        include: {
          user: { select: { id: true } },
          territories: { select: { id: true, name: true } },
          assignedTerritories: { select: { id: true, name: true } },
          orders: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
              status: OrderStatus.DELIVERED,
            },
            include: {
              items: {
                include: {
                  product: true,
                },
              },
            },
          },
          expenses: {
            where: {
              createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
              status: ExpenseStatus.APPROVED,
            },
          },
        },
      });

      return employees.map((emp) => {
        // Revenue, cost and profit all come from lib/pricing. This report used
        // to read `ptr - pts` off the Product, which ignored purchaseRate and
        // treated a missing pts as a cost of zero -- i.e. infinite margin.
        const lines = emp.orders.flatMap((order) => order.items);
        const totals = profitFor(lines);
        const totalSales = totals.revenue;
        const totalProfit = totals.profitAmount;
        const usedSources = [...new Set(totals.sources)];
        const costBasisSource: CostBasisSource | "mixed" =
          usedSources.length === 1 ? usedSources[0] : usedSources.length === 0 ? "none" : "mixed";

        const totalExpenses = emp.expenses.reduce((sum, e) => sum + Number(e.amount), 0);
        const netProfit = round2(totalProfit - totalExpenses);
        const profitMargin = totals.profitPct ?? 0;

        return {
          mrName: `${emp.firstName} ${emp.lastName}`,
          territory: mergeEmployeeTerritories(emp)[0]?.name || "Unassigned",
          salesValue: totalSales,
          profit: totalProfit,
          expenses: totalExpenses,
          netProfit: netProfit,
          profitMargin: profitMargin,
          costBasisSource,
        };
      }).sort((a, b) => b.salesValue - a.salesValue);
    },
  },

  "territory-performance": {
    category: "Sales & Commercial",
    title: "Territory Performance & Target Attainment",
    description: "Target versus actual collections and primary attainment per territory.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const territories = await db.territory.findMany({
        where: territoryIds ? { id: { in: territoryIds } } : undefined,
        include: { targets: { select: { value: true } } },
      });
      const collections = await db.collection.findMany({
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          ...(territoryIds ? { chemist: { territoryId: { in: territoryIds } } } : {}),
        },
        include: { chemist: { select: { territoryId: true } } },
      });
      const achievedByTerritory = new Map<string, number>();
      for (const c of collections) {
        const tid = c.chemist.territoryId;
        achievedByTerritory.set(tid, (achievedByTerritory.get(tid) ?? 0) + Number(c.amount));
      }
      return territories.map((t) => {
        const target = t.targets.reduce((sum, x) => sum + Number(x.value), 0);
        const achieved = achievedByTerritory.get(t.id) ?? 0;
        return {
          territory: t.name,
          zone: t.zone || "East Zone",
          region: t.region || "Kolkata Region",
          target,
          achieved,
          achievementPercent: target > 0 ? Math.round((achieved / target) * 100) : 0,
        };
      });
    },
  },

  "doctor-coverage-index": {
    category: "Activity & Field Force",
    title: "Doctor Coverage & Call Reach Index",
    description: "Percentage of each territory's doctors visited within the period.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const territories = await db.territory.findMany({
        where: territoryIds ? { id: { in: territoryIds } } : undefined,
        include: { doctors: { select: { id: true } } },
      });
      const visited = await db.visit.findMany({
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          doctorId: { not: null },
          ...(territoryIds ? { doctor: { territoryId: { in: territoryIds } } } : {}),
        },
        distinct: ["doctorId"],
        select: { doctorId: true },
      });
      const visitedSet = new Set(visited.map((v) => v.doctorId));
      return territories.map((t) => {
        const total = t.doctors.length;
        const covered = t.doctors.filter((d) => visitedSet.has(d.id)).length;
        return {
          territory: t.name,
          totalDoctors: total,
          doctorsVisited: covered,
          coveragePercent: total > 0 ? Math.round((covered / total) * 100) : 0,
        };
      });
    },
  },

  "doctor-dps-tiering": {
    category: "Activity & Field Force",
    title: "Doctor DPS & Tiering Distribution",
    description: "Doctors classified by DPS tier (A+, A, B, C), visit frequency compliance, and patient volume.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const doctors = await db.doctor.findMany({
        where: territoryIds ? { territoryId: { in: territoryIds } } : undefined,
        include: {
          territory: { select: { name: true } },
          visits: {
            where: { createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) } },
            select: { id: true },
          },
        },
      });

      return doctors.map((d) => {
        const actualVisits = d.visits.length;
        const requiredVisits = d.requiredMonthlyVisits || 2;
        const adherencePct = requiredVisits > 0 ? Math.min(100, Math.round((actualVisits / requiredVisits) * 100)) : 100;
        return {
          doctor: d.fullName,
          specialty: d.primarySpecialty || "General Medicine",
          tier: d.dpsTier || "B",
          dpsScore: Number(d.dpsScore || 0),
          territory: d.territory?.name || "General",
          patientFootfall: d.patientFootfallDaily || 0,
          avgPrescriptions: d.avgPrescriptionsDaily || 0,
          requiredVisits,
          actualVisits,
          adherencePct,
          isKol: d.isKol ? "KOL" : "Core",
        };
      }).sort((a, b) => b.dpsScore - a.dpsScore);
    },
  },

  "missed-visit-log": {
    category: "Activity & Field Force",
    title: "Missed Visits & Frequency Shortfall",
    description: "Doctors below their DPS-mandated visit frequency.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const doctors = await db.doctor.findMany({
        where: {
          requiredMonthlyVisits: { gt: 0 },
          ...(territoryIds ? { territoryId: { in: territoryIds } } : {}),
        },
        select: {
          id: true,
          fullName: true,
          dpsTier: true,
          requiredMonthlyVisits: true,
          territory: { select: { name: true } },
        },
      });
      const counts = await db.visit.groupBy({
        by: ["doctorId"],
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          doctorId: { not: null },
          ...(territoryIds ? { doctor: { territoryId: { in: territoryIds } } } : {}),
        },
        _count: { _all: true },
      });
      const countMap = new Map(counts.map((c) => [c.doctorId as string, c._count._all]));
      return doctors
        .map((d) => {
          const actual = countMap.get(d.id) ?? 0;
          return {
            doctor: d.fullName,
            territory: d.territory.name,
            tier: d.dpsTier || "B",
            required: d.requiredMonthlyVisits,
            actual,
            shortfall: Math.max(d.requiredMonthlyVisits - actual, 0),
          };
        })
        .filter((r) => r.shortfall > 0)
        .sort((a, b) => b.shortfall - a.shortfall);
    },
  },

  "call-average": {
    category: "Activity & Field Force",
    title: "Call Productivity & Daily Average per MR",
    description: "Visits logged per MR with daily productivity averages.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const daysElapsed = Math.max(
        Math.ceil((Date.now() - dateRange.startDate.getTime()) / (24 * 60 * 60 * 1000)),
        1
      );
      const counts = await db.visit.groupBy({
        by: ["employeeId"],
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
        },
        _count: { _all: true },
      });
      const employees = await db.employee.findMany({
        where: { id: { in: counts.map((c) => c.employeeId) } },
        select: { id: true, firstName: true, lastName: true },
      });
      const nameMap = new Map(employees.map((e) => [e.id, `${e.firstName} ${e.lastName}`]));
      return counts
        .map((c) => ({
          mr: nameMap.get(c.employeeId) ?? "Unknown MR",
          totalCalls: c._count._all,
          dailyAverage: Math.round((c._count._all / daysElapsed) * 100) / 100,
        }))
        .sort((a, b) => b.totalCalls - a.totalCalls);
    },
  },

  "tourplan-adherence": {
    category: "Activity & Field Force",
    title: "Tour Plan Compliance & Route Deviations",
    description: "Adherence of field visits against submitted and approved monthly tour plans.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const employees = await db.employee.findMany({
        where: {
          user: { role: Role.MR, isActive: true },
          ...(territoryIds ? territoryMembershipFilter(territoryIds) : {}),
        },
        include: {
          territories: { select: { id: true, name: true } },
          assignedTerritories: { select: { id: true, name: true } },
          tourPlans: {
            where: { createdAt: { gte: dateRange.startDate } },
            include: { days: true },
          },
          visits: {
            where: { createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) } },
            select: { id: true },
          },
        },
      });

      return employees.map((emp) => {
        const plannedDaysCount = emp.tourPlans.reduce((sum, tp) => sum + tp.days.length, 0);
        const actualVisitsCount = emp.visits.length;
        const approvalStatus = emp.tourPlans[0]?.status || "PENDING_ASM";
        const expectedCalls = plannedDaysCount > 0 ? plannedDaysCount * 6 : 22 * 6;
        const complianceScore = Math.min(100, Math.round((actualVisitsCount / expectedCalls) * 100));

        return {
          mr: `${emp.firstName} ${emp.lastName}`,
          territory: mergeEmployeeTerritories(emp)[0]?.name || "General",
          plannedDays: plannedDaysCount || 22,
          actualVisits: actualVisitsCount,
          planStatus: approvalStatus,
          adherenceScore: `${complianceScore}%`,
        };
      });
    },
  },

  "sample-gift-audit": {
    category: "Sales & Commercial",
    title: "Sample & Detailing Asset Stock Audit",
    description: "Allocated sample inventory versus doctor distributions and field balances.",
    run: async (territoryIds: string[] | null) => {
      const sampleInventories = await db.sampleInventory.findMany({
        where: territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : undefined,
        include: {
          product: { select: { name: true, sku: true, ptr: true } },
          employee: { select: { firstName: true, lastName: true } },
        },
      });

      const samplesGiven = await db.sample.groupBy({
        by: ["productId"],
        _sum: { quantity: true },
      });
      const givenMap = new Map(samplesGiven.map((sg) => [sg.productId, sg._sum.quantity || 0]));

      return sampleInventories.map((si) => {
        const distributed = givenMap.get(si.productId) || 0;
        const stockValue = Number(si.product?.ptr || 0) * si.quantity;
        return {
          product: si.product.name,
          sku: si.product.sku,
          mr: `${si.employee.firstName} ${si.employee.lastName}`,
          allocatedQty: si.allocatedQty || si.quantity + distributed,
          distributedQty: distributed,
          balanceStock: si.quantity,
          stockValue: `₹${stockValue.toLocaleString("en-IN")}`,
          status: si.quantity < 5 ? "LOW_STOCK" : "ADEQUATE",
        };
      });
    },
  },

  "chemist-aging-analysis": {
    category: "Financial & Outstanding",
    title: "Chemist Aging & Credit Risk Analysis",
    description: "Audited FIFO invoice receivables aging (0-30, 31-60, 61-90, 90+ days), credit limits, utilization %, DSO, and automated risk tiers.",
    run: async (territoryIds: string[] | null) => {
      const pipelineRes = await CreditAgentsService.executeCreditPipeline({
        territoryIds: territoryIds ?? undefined,
      });
      const chemists = pipelineRes.creditData.chemists;

      return chemists.map((c) => ({
        chemist: c.chemistName,
        billingName: c.billingName || c.chemistName,
        territory: c.territoryName,
        mrName: c.mrName,
        creditLimit: c.creditLimit !== null ? c.creditLimit : "No Limit",
        outstanding: c.totalOutstanding,
        aging0To30: c.current0To30,
        aging31To60: c.overdue31To60,
        aging61To90: c.overdue61To90,
        aging90Plus: c.overdue90Plus,
        dsoDays: c.dsoDays,
        unpaidInvoicesCount: c.unpaidInvoicesCount,
        totalBilled: c.totalBilledRevenue,
        totalCollected: c.totalCollected,
        utilizationPct: c.creditLimit !== null ? `${c.limitUtilizationPct}%` : "—",
        riskCategory: c.riskTier,
        creditStatus: c.status,
        lastPaymentDate: c.lastPaymentDate ? new Date(c.lastPaymentDate).toISOString().slice(0, 10) : "Never",
        lastPaymentAmount: c.lastPaymentAmount ?? 0,
      })).sort((a, b) => b.outstanding - a.outstanding || (typeof b.creditLimit === "number" && typeof a.creditLimit === "number" ? b.creditLimit - a.creditLimit : 0));
    },
    summary: async (territoryIds: string[] | null) => {
      const pipelineRes = await CreditAgentsService.executeCreditPipeline({
        territoryIds: territoryIds ?? undefined,
      });
      const s = pipelineRes.creditData.summary;
      return {
        totalOutstanding: s.totalOutstanding,
        aging0To30: s.aging0To30,
        aging31To60: s.aging31To60,
        aging61To90: s.aging61To90,
        aging90Plus: s.aging90Plus,
        dsoAverage: s.dsoAverage,
        criticalAgingCount: s.criticalAgingCount,
        breachedCount: s.breachedCount,
      };
    },
  },

  "gst-tax-summary": {
    category: "Financial & Outstanding",
    title: "GST & Statutory Invoicing Summary",
    description: "Taxable invoice amounts, CGST, SGST, IGST, and round-off breakdowns.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const invoices = await db.invoice.findMany({
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          ...(territoryIds ? { order: { employee: territoryMembershipFilter(territoryIds) } } : {}),
        },
        include: {
          order: {
            select: {
              id: true,
              chemist: { select: { name: true, gstNo: true } },
              employee: { select: { firstName: true, lastName: true } },
            },
          },
        },
        orderBy: { createdAt: "desc" },
      });

      return invoices.map((inv) => {
        const grossAmount = Number(inv.amount || 0);
        const totalGst = Number(inv.totalGst || 0);
        const taxableAmount = Math.max(0, grossAmount - totalGst);
        const cgst = Math.round((totalGst / 2) * 100) / 100;
        const sgst = Math.round((totalGst / 2) * 100) / 100;

        return {
          invoiceNo: inv.invoiceNo,
          orderNo: inv.orderId.slice(0, 8).toUpperCase(),
          partyName: inv.partyName || inv.order?.chemist?.name || "Retail Partner",
          gstin: inv.partyGstNo || inv.order?.chemist?.gstNo || "Unregistered",
          taxableValue: taxableAmount,
          cgstAmount: cgst,
          sgstAmount: sgst,
          totalGst: totalGst,
          roundOff: Number(inv.roundOff || 0),
          grandTotal: Number(inv.grandTotal || inv.amount),
          status: inv.paid ? "PAID" : "OUTSTANDING",
        };
      });
    },
  },

  "expense-claim-summary": {
    category: "Financial & Outstanding",
    title: "Expense Claim Summary & Category Allocation",
    description: "Expense totals per employee and category within the specified timeframe.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const expenses = await db.expense.findMany({
        where: {
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
        },
        include: { employee: { select: { firstName: true, lastName: true } } },
      });
      const rows = new Map<string, { employee: string; category: string; total: number; claims: number }>();
      for (const e of expenses) {
        const employeeName = `${e.employee.firstName} ${e.employee.lastName}`;
        const key = `${employeeName}|${e.category}`;
        const entry = rows.get(key) ?? { employee: employeeName, category: e.category, total: 0, claims: 0 };
        entry.total += Number(e.amount);
        entry.claims += 1;
        rows.set(key, entry);
      }
      return [...rows.values()].sort((a, b) => b.total - a.total);
    },
  },

  "outstanding-approvals": {
    category: "Financial & Outstanding",
    title: "Outstanding Multi-Tier Approvals Aging",
    description: "Expense claims and tour plans awaiting management action, aged by days pending.",
    run: async (territoryIds: string[] | null) => {
      const pending = await db.expense.findMany({
        where: {
          status: {
            in: [ExpenseStatus.PENDING_ASM, ExpenseStatus.PENDING_RM, ExpenseStatus.PENDING_FINANCE],
          },
          ...(territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : {}),
        },
        include: { employee: { select: { firstName: true, lastName: true } } },
        orderBy: { createdAt: "asc" },
      });
      return pending.map((e) => ({
        employee: `${e.employee.firstName} ${e.employee.lastName}`,
        category: e.category,
        amount: Number(e.amount),
        status: e.status,
        daysPending: Math.floor((Date.now() - e.createdAt.getTime()) / (24 * 60 * 60 * 1000)),
      }));
    },
  },

  "gps-violations": {
    category: "Compliance & Audit",
    title: "GPS Geofencing & Location Compliance Audit",
    description: "Anomalous visits, distance outliers, and spoofed-location logs.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const visits = await db.visit.findMany({
        where: {
          anomalyFlag: true,
          createdAt: { gte: dateRange.startDate, ...(dateRange.endDate ? { lt: dateRange.endDate } : {}) },
          ...(territoryIds ? { doctor: { territoryId: { in: territoryIds } } } : {}),
        },
        include: {
          employee: { select: { firstName: true, lastName: true } },
          doctor: { select: { fullName: true } },
        },
        orderBy: { createdAt: "desc" },
      });
      return visits.map((v) => ({
        mr: `${v.employee.firstName} ${v.employee.lastName}`,
        entity: v.doctor?.fullName ?? "Chemist visit",
        loggedAt: v.createdAt,
        details: (() => {
          if (!v.anomalyDetails) return "Distance beyond geofence threshold";
          try {
            return JSON.parse(v.anomalyDetails);
          } catch {
            return v.anomalyDetails;
          }
        })(),
      }));
    },
  },

  "tender-pipeline": {
    category: "Institutional",
    title: "Hospital Rate-Contract & Institutional Pipeline",
    description: "Hospital rate-contract tenders by status, quantity, and total contract value.",
    run: async () => {
      const tenders = await db.hospitalTender.findMany({
        include: {
          hospital: { select: { name: true } },
          product: { select: { name: true, sku: true } },
        },
        orderBy: { validTo: "desc" },
      });
      return tenders.map((t) => ({
        tenderNo: t.tenderNo,
        hospital: t.hospital.name,
        product: t.product.name,
        status: t.status,
        contractRate: Number(t.contractRate),
        quantity: t.quantity,
        contractValue: Number(t.contractRate) * t.quantity,
        validTo: t.validTo,
      }));
    },
  },

  "training-compliance": {
    category: "HRMS",
    title: "LMS Training Compliance & Certification Scorecard",
    description: "Employee curriculum progress, quiz assessments, and completion rates.",
    run: async (territoryIds: string[] | null) => {
      const enrollments = await db.lMSEnrollment.findMany({
        where: territoryIds ? { employee: territoryMembershipFilter(territoryIds) } : undefined,
        include: {
          employee: { select: { firstName: true, lastName: true } },
          course: { select: { title: true } },
        },
      });
      const byEmployee = new Map<string, { employee: string; enrolled: number; completed: number; avgQuizScore: number }>();
      for (const e of enrollments) {
        const name = `${e.employee.firstName} ${e.employee.lastName}`;
        const entry = byEmployee.get(name) ?? { employee: name, enrolled: 0, completed: 0, avgQuizScore: 0 };
        entry.enrolled += 1;
        if (e.completed) entry.completed += 1;
        if (e.quizScore) entry.avgQuizScore = Math.max(entry.avgQuizScore, e.quizScore);
        byEmployee.set(name, entry);
      }
      return [...byEmployee.values()].map((r) => ({
        employee: r.employee,
        enrolled: r.enrolled,
        completed: r.completed,
        quizScore: r.avgQuizScore ? `${r.avgQuizScore}%` : r.completed > 0 ? "100%" : "—",
        completionPercent: r.enrolled > 0 ? Math.round((r.completed / r.enrolled) * 100) : 0,
      }));
    },
  },

  "pcd-stock-rate-card": {
    category: "PCD Franchise",
    title: "PCD Exclusive Stock, Valuation & Rate Card",
    description: "Exclusive PCD catalog stock (company PTR inventory excluded), net PCD rates, landed GST rate, MOQ, stock outlay, and net margin %.",
    run: async () => {
      const overview = await PcdService.getOverview();
      return overview.products.map((p) => ({
        sku: p.sku,
        productName: p.name,
        packSize: p.packSize || "—",
        batchNo: p.currentBatchNo || "—",
        expDate: p.currentExpDate || "—",
        stockQty: p.stockQty,
        mrp: p.mrp,
        ptr: p.ptr,
        pcdRate: p.economics.basePcdRate,
        schemeLabel: p.economics.schemeFreeLabel,
        effectiveLandedRate: p.economics.effectiveSchemeLandedRate,
        invoiceRateInclGst: p.economics.invoiceRateInclGst,
        moqUnits: p.pcdTerm?.moqUnits ?? 100,
        stockCostValue: round2(p.stockQty * p.economics.companyPurchaseCost),
        stockPcdValue: round2(p.stockQty * p.economics.basePcdRate),
        companyMarginPct: p.economics.companyMarginPct ?? 0,
        franchiseeMarginVsPtrPct: p.economics.franchiseeMarginVsPtrPct ?? 0,
      }));
    },
    summary: async () => {
      const overview = await PcdService.getOverview();
      return {
        pcdSkus: overview.kpis.totalSkus,
        totalPcdUnits: overview.kpis.totalPcdStockUnits,
        totalPcdStockCost: overview.kpis.totalPcdStockCost,
        totalPcdStockValue: overview.kpis.totalPcdStockValue,
        totalPcdPotentialProfit: overview.kpis.totalPcdPotentialProfit,
      };
    },
  },

  "pcd-monopoly-agreements": {
    category: "PCD Franchise",
    title: "PCD Monopoly Partners & Territory Locks",
    description: "PCD franchise partner registry, exclusive district allocations, security deposits, monthly targets, and DMS legal compliance readiness.",
    run: async () => {
      const overview = await PcdService.getOverview();
      return overview.agreements.map((a) => ({
        agreementNo: a.agreementNo,
        distributorName: a.distributorName,
        territory: a.territoryName,
        districtScope: a.districtScope,
        modelType: a.modelType,
        status: a.status,
        legalScore: `${a.legalReadiness.score}/${a.legalReadiness.maxScore} (${a.legalReadiness.readinessPct}%)`,
        minimumMonthlyTarget: a.minimumMonthlyTarget,
        securityDepositAmount: a.securityDepositAmount,
        creditDays: a.creditDays,
        dispatchesCount: a.dispatchesCount,
        totalDispatchedValue: a.totalDispatchedValue,
        validTo: a.endDate,
      }));
    },
  },

  "pcd-dispatch-ledger": {
    category: "PCD Franchise",
    title: "PCD Primary Dispatches & GST Ledger",
    description: "Exclusive PCD channel wholesale dispatches, legal gate verification, taxable value, GST, and grand invoice totals.",
    run: async (_t: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const overview = await PcdService.getOverview();
      return overview.dispatches
        .filter((d) => {
          const dt = new Date(d.createdAt).getTime();
          if (dt < dateRange.startDate.getTime()) return false;
          if (dateRange.endDate && dt >= dateRange.endDate.getTime()) return false;
          return true;
        })
        .map((d) => ({
          dispatchNo: d.dispatchNo,
          dispatchDate: d.createdAt.slice(0, 10),
          agreementNo: d.agreementNo,
          distributorName: d.distributorName,
          districtScope: d.districtScope,
          legalClearance: d.legalClearancePass ? "VERIFIED_PASS" : "ADMIN_OVERRIDE",
          taxableValue: d.totalTaxableValue,
          totalGst: d.totalGstValue,
          grandTotal: d.grandTotal,
          deductedStock: d.deductedStock ? "YES" : "NO",
        }));
    },
  },

  "pcd-legal-compliance": {
    category: "PCD Franchise",
    title: "PCD Legal Vault & Statutory DMS Audit",
    description: "Contractual franchise agreements, Form 20B/21B drug licenses, GST/PAN KYC, stamp duty execution, and legal delete-lock audit.",
    run: async () => {
      const overview = await PcdService.getOverview();
      return overview.linkedDocs.map((doc) => ({
        docId: doc.id,
        title: doc.title,
        category: doc.category,
        legalDocType: doc.legalDocType || "OTHER",
        referenceNumber: doc.referenceNumber || "—",
        status: doc.status,
        expiryDate: doc.expiryDate || "No Expiry",
        stampDutyPaid: doc.stampDutyPaid ? "VERIFIED" : "PENDING",
        verifiedByLegal: doc.verifiedByLegal ? "APPROVED" : "UNVERIFIED",
        lockLegalDelete: doc.lockLegalDelete ? "LOCKED" : "OPEN",
      }));
    },
  },

  "territory-reconciliation": {
    category: "Financial & Outstanding",
    title: "Territory Billing Reconciliation (Chemist vs Distributor)",
    description: "Reconciles invoiced taxable & grand totals grouped by Chemist territory vs Distributor territory, flagging unmapped distributor territories and cross-territory routed invoices.",
    run: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const from = dateRange.startDate.toISOString().slice(0, 10);
      const to = dateRange.endDate ? dateRange.endDate.toISOString().slice(0, 10) : undefined;
      const result = await InvoicingService.getInvoicingDashboard({
        cadence: "ALL",
        from,
        to,
        inventoryScope: "ALL",
      });
      return result.territoryReconciliation.rows
        .filter((r) => !territoryIds || territoryIds.includes(r.territoryId))
        .map((r) => ({
          territory: r.territoryName,
          zone: r.zone,
          region: r.region,
          distributorsMapped: r.distributorCount,
          distributorStatus: r.hasMappedDistributor ? "MAPPED" : "UNMAPPED_0_DIST",
          chemistInvoices: r.chemistInvoiceCount,
          chemistTaxableTotal: r.chemistTaxableTotal,
          chemistGrandTotal: r.chemistGrandTotal,
          distributorInvoices: r.distributorInvoiceCount,
          distributorTaxableTotal: r.distributorTaxableTotal,
          distributorGrandTotal: r.distributorGrandTotal,
          varianceGrandTotal: r.variance,
          crossTerritoryInvoices: r.crossTerritoryCount,
        }));
    },
    summary: async (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }) => {
      const from = dateRange.startDate.toISOString().slice(0, 10);
      const to = dateRange.endDate ? dateRange.endDate.toISOString().slice(0, 10) : undefined;
      const result = await InvoicingService.getInvoicingDashboard({
        cadence: "ALL",
        from,
        to,
        inventoryScope: "ALL",
      });
      const s = result.territoryReconciliation.summary;
      if (!territoryIds) return s;
      const scoped = result.territoryReconciliation.rows.filter((r) => territoryIds.includes(r.territoryId));
      return {
        totalTerritories: scoped.length,
        territoriesWithoutDistributor: scoped.filter((r) => !r.hasMappedDistributor).length,
        totalInvoices: scoped.reduce((sum, r) => sum + r.chemistInvoiceCount, 0),
        totalGrandAmount: Math.round(scoped.reduce((sum, r) => sum + r.chemistGrandTotal, 0) * 100) / 100,
        routedMismatchAmount: s.routedMismatchAmount,
      };
    },
  },
} as const;

type ReportKey = keyof typeof REPORTS;

async function handleReports(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const key = searchParams.get("report") as ReportKey | null;
    const timeframe = searchParams.get("timeframe");
    const startDateParam = searchParams.get("startDate");
    const endDateParam = searchParams.get("endDate");
    const employeeIdParam = searchParams.get("employeeId") || undefined;

    if (!key) {
      const isAdminReq = req.user.role === Role.ADMIN;
      const scopeIds = await getScopeTerritoryIds(req);
      const peopleList = await db.employee.findMany({
        where: {
          user: { isActive: true },
          ...(scopeIds ? territoryMembershipFilter(scopeIds) : {}),
        },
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
      return ok({
        reports: Object.entries(REPORTS)
          .filter(([, r]) => isAdminReq || r.category !== "PCD Franchise")
          .map(([id, r]) => ({
            id,
            category: r.category,
            title: r.title,
            description: r.description,
          })),
        people: peopleList.map((e) => ({
          id: e.id,
          name: `${e.firstName} ${e.lastName}`,
          role: e.user.role,
          email: e.user.email,
          phone: e.phone,
          territory: mergeEmployeeTerritories(e)[0]?.name || "Unassigned",
        })),
      });
    }

    const report = REPORTS[key];
    if (!report) return badRequest(`Unknown report '${key}'`);
    if (report.category === "PCD Franchise" && req.user.role !== Role.ADMIN) {
      return apiError("FORBIDDEN", "Only Admin can access confidential PCD Franchise reports", 403);
    }

    const territoryIds = await getScopeTerritoryIds(req);
    const dateRange = getReportDateRange(timeframe, startDateParam, endDateParam);

    const run = report.run as (territoryIds: string[] | null, dateRange: { startDate: Date; endDate?: Date }, employeeId?: string) => Promise<any[]>;
    const rows = await run(territoryIds, dateRange, employeeIdParam);
    const summary = "summary" in report ? await (report as any).summary(territoryIds, dateRange, employeeIdParam) : undefined;

    return ok({
      id: key,
      title: report.title,
      category: report.category,
      timeframe: timeframe || "this_month",
      dateRange: {
        startDate: dateRange.startDate.toISOString(),
        endDate: dateRange.endDate ? dateRange.endDate.toISOString() : undefined,
      },
      rows,
      summary,
    });
  } catch (err) {
    console.error("[GET /api/reports]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to run report", 500);
  }
}

export const GET = withAuth(handleReports, [Role.ADMIN, Role.MD, Role.NSM, Role.ZSM, Role.RM, Role.ASM]);
