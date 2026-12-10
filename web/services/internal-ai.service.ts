import { ExpenseStatus, OrderStatus, Role, TourPlanStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { startOfIstDay, startOfIstMonth } from "@/lib/date";
import { resolveTeam } from "@/lib/hierarchy";
import { ModulesService } from "@/services/modules.service";
import { CreditAgentsService } from "@/services/credit-agents.service";
import { AdminChemistMovementService } from "@/services/admin-chemist-movement.service";
import {
  buildGroundedFallbackAnswer,
  buildRoleStarterPrompts,
  buildSystemPrompt,
  DEFAULT_OLLAMA_MODEL,
  evaluateInternalScope,
  extractSearchTokens,
  formatForSpeech,
  normalizeModelName,
  pickPreferredOllamaModels,
  roleScopeDescription,
  type AccessibleModuleSummary,
  type AiSearchMatch,
  type InternalContextSnapshot,
} from "@/lib/internal-ai";

export interface AiChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface InternalAiStatus {
  configuredModel: string;
  activeCandidateModel: string | null;
  configuredModelInstalled: boolean;
  ollamaReachable: boolean;
  installedModels: string[];
  role: Role;
  scopeLabel: string;
  starterPrompts: string[];
  runtimeModeNote: string;
}

export interface InternalAiAnswer {
  reply: string;
  speechText: string;
  modelUsed: string;
  configuredModel: string;
  engine: "OLLAMA" | "INTERNAL_SEARCH_ENGINE" | "SCOPE_GUARD";
  blocked: boolean;
  role: Role;
  scopeLabel: string;
  searchMatches: AiSearchMatch[];
  suggestedModules: AccessibleModuleSummary[];
}

const PENDING_EXPENSE_STATUSES: ExpenseStatus[] = [
  ExpenseStatus.PENDING_ASM,
  ExpenseStatus.PENDING_RM,
  ExpenseStatus.PENDING_FINANCE,
];

const DOCTOR_SEARCH_ROLES = new Set<Role>([
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.MARKETING,
]);

const CHEMIST_SEARCH_ROLES = new Set<Role>([
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.FINANCE,
]);

const INVOICE_SEARCH_ROLES = new Set<Role>([
  Role.ADMIN,
  Role.MD,
  Role.FINANCE,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.DISTRIBUTOR,
]);

const MANAGER_HIERARCHY_ROLES = new Set<Role>([
  Role.ASM,
  Role.RM,
  Role.ZSM,
  Role.NSM,
]);

function getOllamaBaseUrl(): string {
  return (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
}

function getConfiguredModel(): string {
  return (process.env.OLLAMA_MODEL || DEFAULT_OLLAMA_MODEL).trim();
}

function cleanModelReply(raw: string): string {
  return raw.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString("en-IN")}`;
}

export class InternalAiService {
  private static async probeOllamaTags(): Promise<{
    reachable: boolean;
    models: string[];
  }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    try {
      const res = await fetch(`${getOllamaBaseUrl()}/api/tags`, {
        method: "GET",
        signal: controller.signal,
      });
      if (!res.ok) return { reachable: false, models: [] };
      const data = (await res.json()) as { models?: Array<{ name?: string; model?: string }> };
      const models = (data.models || [])
        .map((m) => m.name || m.model || "")
        .filter(Boolean);
      return { reachable: true, models };
    } catch {
      return { reachable: false, models: [] };
    } finally {
      clearTimeout(timer);
    }
  }

  static async getStatus(user: { sub: string; role: Role }): Promise<InternalAiStatus> {
    const configuredModel = getConfiguredModel();
    const probe = await this.probeOllamaTags();
    const normConfigured = normalizeModelName(configuredModel);
    const configuredModelInstalled = probe.models.some(
      (m) => normalizeModelName(m) === normConfigured || m.toLowerCase() === configuredModel.toLowerCase()
    );
    const candidates = pickPreferredOllamaModels(configuredModel, probe.models);
    const activeCandidateModel = candidates[0] ?? null;

    const runtimeModeNote =
      probe.reachable && activeCandidateModel
        ? `Internal AI Search + Voice-Over active (${activeCandidateModel} + live DB search).`
        : "Internal AI Search + Voice-Over active (live role-scoped PostgreSQL search).";

    return {
      configuredModel,
      activeCandidateModel,
      configuredModelInstalled,
      ollamaReachable: probe.reachable,
      installedModels: probe.models,
      role: user.role,
      scopeLabel: roleScopeDescription(user.role),
      starterPrompts: buildRoleStarterPrompts(user.role),
      runtimeModeNote,
    };
  }

  private static async searchScopedEntities(params: {
    query?: string;
    role: Role;
    employeeId?: string;
    ownTerritoryIds?: string[];
    teamIds?: string[];
    distributorId?: string;
    doctorId?: string;
    accessibleModules: AccessibleModuleSummary[];
  }): Promise<AiSearchMatch[]> {
    const tokens = extractSearchTokens(params.query || "");
    if (tokens.length === 0) return [];

    const matches: AiSearchMatch[] = [];
    const role = params.role;

    // 1. Permitted Sidebar Modules matching query tokens
    for (const mod of params.accessibleModules) {
      const hay = `${mod.label} ${mod.category} ${mod.href}`.toLowerCase();
      if (tokens.some((t) => hay.includes(t))) {
        matches.push({
          kind: "MODULE",
          title: mod.label,
          subtitle: mod.category,
          href: mod.href,
          badge: "Page",
        });
      }
      if (matches.length >= 4) break;
    }

    const primaryToken = tokens[0];

    // 2. Role-scoped Doctors
    if (DOCTOR_SEARCH_ROLES.has(role)) {
      const territoryFilter =
        role === Role.MR && params.ownTerritoryIds && params.ownTerritoryIds.length > 0
          ? { territoryId: { in: params.ownTerritoryIds } }
          : {};
      const doctors = await db.doctor.findMany({
        where: {
          ...territoryFilter,
          OR: [
            { fullName: { contains: primaryToken, mode: "insensitive" } },
            { primarySpecialty: { contains: primaryToken, mode: "insensitive" } },
            { beatName: { contains: primaryToken, mode: "insensitive" } },
            { subArea: { contains: primaryToken, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          fullName: true,
          primarySpecialty: true,
          beatName: true,
          territory: { select: { name: true } },
        },
        take: 4,
      });
      for (const doc of doctors) {
        matches.push({
          kind: "DOCTOR",
          title: doc.fullName,
          subtitle: `${doc.primarySpecialty} • ${doc.territory.name}`,
          href: "/doctors",
          badge: doc.beatName || "Doctor",
        });
      }
    }

    // 3. Role-scoped Chemists
    if (CHEMIST_SEARCH_ROLES.has(role)) {
      const territoryFilter =
        role === Role.MR && params.ownTerritoryIds && params.ownTerritoryIds.length > 0
          ? { territoryId: { in: params.ownTerritoryIds } }
          : {};
      const chemists = await db.chemist.findMany({
        where: {
          ...territoryFilter,
          OR: [
            { name: { contains: primaryToken, mode: "insensitive" } },
            { subArea: { contains: primaryToken, mode: "insensitive" } },
            { beatName: { contains: primaryToken, mode: "insensitive" } },
            { contactPerson: { contains: primaryToken, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          name: true,
          subArea: true,
          beatName: true,
          territory: { select: { name: true } },
        },
        take: 4,
      });
      for (const chem of chemists) {
        matches.push({
          kind: "CHEMIST",
          title: chem.name,
          subtitle: `${chem.subArea || chem.beatName || chem.territory.name}`,
          href: role === Role.MR ? "/tour-plans/new" : "/collections",
          badge: "Chemist",
        });
      }
    }

    // 4. Products (All active internal roles except HR-only noise check — harmless read)
    const products = await db.product.findMany({
      where: {
        OR: [
          { name: { contains: primaryToken, mode: "insensitive" } },
          { sku: { contains: primaryToken, mode: "insensitive" } },
          { composition: { contains: primaryToken, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        name: true,
        sku: true,
        stockQty: true,
        mrp: true,
      },
      take: 4,
    });
    for (const prod of products) {
      matches.push({
        kind: "PRODUCT",
        title: prod.name,
        subtitle: `SKU ${prod.sku} • MRP ${prod.mrp ? formatInr(Number(prod.mrp)) : "N/A"}`,
        href: role === Role.WAREHOUSE || role === Role.ADMIN ? "/inventory" : "/orders",
        badge: `Stock: ${prod.stockQty}`,
      });
    }

    // 5. Role-scoped Invoices
    if (INVOICE_SEARCH_ROLES.has(role)) {
      const invoiceScope =
        role === Role.DISTRIBUTOR && params.distributorId
          ? { order: { distributorId: params.distributorId } }
          : role === Role.MR && params.employeeId
          ? { order: { employeeId: params.employeeId } }
          : MANAGER_HIERARCHY_ROLES.has(role) && params.teamIds
          ? { order: { employeeId: { in: params.teamIds } } }
          : {};

      const invoices = await db.invoice.findMany({
        where: {
          ...invoiceScope,
          OR: [
            { invoiceNo: { contains: primaryToken, mode: "insensitive" } },
            { partyName: { contains: primaryToken, mode: "insensitive" } },
          ],
        },
        select: {
          id: true,
          invoiceNo: true,
          amount: true,
          paid: true,
          partyName: true,
        },
        orderBy: { createdAt: "desc" },
        take: 4,
      });

      for (const inv of invoices) {
        matches.push({
          kind: "INVOICE",
          title: inv.invoiceNo,
          subtitle: `${inv.partyName || "Retail Party"} • ${formatInr(Number(inv.amount))}`,
          href: role === Role.DISTRIBUTOR ? "/distributor" : "/collections",
          badge: inv.paid ? "PAID" : "UNPAID",
        });
      }
    }

    return matches.slice(0, 10);
  }

  static async buildScopedContext(
    user: { sub: string; role: Role },
    query?: string,
    currentPath?: string
  ): Promise<InternalContextSnapshot> {
    const role = user.role;
    const todayIst = startOfIstDay();
    const monthIst = startOfIstMonth();
    const asOfIst = new Date().toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

    const [userRow, modules] = await Promise.all([
      db.user.findUnique({
        where: { id: user.sub },
        select: {
          email: true,
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              manager: { select: { firstName: true, lastName: true } },
              territories: { select: { id: true, name: true } },
            },
          },
          distributor: {
            select: {
              id: true,
              name: true,
              creditLimit: true,
              territory: { select: { name: true } },
            },
          },
          doctor: {
            select: {
              id: true,
              fullName: true,
              primarySpecialty: true,
              clinicAddress: true,
              territory: { select: { name: true } },
            },
          },
        },
      }),
      ModulesService.getModulesForRole(role),
    ]);

    const accessibleModules: AccessibleModuleSummary[] = modules.map((m) => ({
      code: m.code,
      label: m.label,
      href: m.href,
      category: m.category,
    }));

    const userName = userRow?.employee
      ? `${userRow.employee.firstName} ${userRow.employee.lastName}`.trim()
      : userRow?.distributor?.name || userRow?.doctor?.fullName || userRow?.email || role;

    const metrics: Record<string, string | number | boolean | null> = {};
    const highlights: string[] = [];
    const restrictedNotices: string[] = [];

    if (role !== Role.ADMIN) {
      restrictedNotices.push("Admin-only modules (/admin/chemist-movement, system-config) are strictly blocked.");
    }

    let teamIds: string[] | undefined;
    const ownTerritoryIds = userRow?.employee?.territories.map((t) => t.id) || [];

    if (role === Role.DISTRIBUTOR) {
      const dist = userRow?.distributor;
      if (dist) {
        const [ordersCount, invoices] = await Promise.all([
          db.order.count({ where: { distributorId: dist.id, status: { not: OrderStatus.CANCELLED } } }),
          db.invoice.findMany({
            where: { order: { distributorId: dist.id } },
            select: { amount: true, paid: true },
            orderBy: { createdAt: "desc" },
            take: 30,
          }),
        ]);
        const totalInvoiced = invoices.reduce((s, inv) => s + Number(inv.amount), 0);
        const unpaidInvoices = invoices.filter((i) => !i.paid);
        const unpaidTotal = unpaidInvoices.reduce((s, inv) => s + Number(inv.amount), 0);

        metrics.distributorName = dist.name;
        metrics.territory = dist.territory.name;
        metrics.creditLimit = dist.creditLimit ? Number(dist.creditLimit) : null;
        metrics.totalOrders = ordersCount;
        metrics.unpaidInvoicesCount = unpaidInvoices.length;
        metrics.unpaidAmount = Math.round(unpaidTotal);

        highlights.push(
          `${dist.name} (${dist.territory.name}) has ${ordersCount} orders, ${unpaidInvoices.length} unpaid invoices totaling ${formatInr(unpaidTotal)} out of ${formatInr(totalInvoiced)} billed`
        );
      } else {
        restrictedNotices.push("No distributor profile linked to this account.");
      }
    } else if (role === Role.DOCTOR) {
      const doc = userRow?.doctor;
      if (doc) {
        const recentVisits = await db.visit.count({
          where: { doctorId: doc.id, createdAt: { gte: monthIst } },
        });
        metrics.doctorName = doc.fullName;
        metrics.specialty = doc.primarySpecialty;
        metrics.territory = doc.territory.name;
        metrics.mtdMrVisits = recentVisits;
        highlights.push(
          `${doc.fullName} (${doc.primarySpecialty}, ${doc.territory.name}) logged ${recentVisits} field engagement visit(s) this month`
        );
      } else {
        restrictedNotices.push("No doctor profile linked to this account.");
      }
    } else if (role === Role.WAREHOUSE) {
      const [totalProducts, lowStockProducts, dispatchOrders] = await Promise.all([
        db.product.count(),
        db.product.findMany({
          where: { stockQty: { lte: 50 } },
          select: { name: true, stockQty: true },
          orderBy: { stockQty: "asc" },
          take: 6,
        }),
        db.order.count({
          where: { status: { in: [OrderStatus.CONFIRMED, OrderStatus.SHIPPED] } },
        }),
      ]);
      metrics.totalProducts = totalProducts;
      metrics.lowStockCount = lowStockProducts.length;
      metrics.ordersInDispatchQueue = dispatchOrders;
      highlights.push(
        `Warehouse tracks ${totalProducts} SKUs; ${lowStockProducts.length} products have <= 50 units in stock; ${dispatchOrders} confirmed/shipped orders active`
      );
      if (lowStockProducts.length > 0) {
        highlights.push(
          `Lowest stock SKUs: ${lowStockProducts.slice(0, 4).map((p) => `${p.name} (${p.stockQty})`).join(", ")}`
        );
      }
    } else if (role === Role.HR) {
      const [activeEmployees, todayPresent, pendingLeaves] = await Promise.all([
        db.employee.count({ where: { user: { isActive: true } } }),
        db.attendance.count({ where: { date: todayIst } }),
        db.leaveRequest.count({ where: { status: "PENDING" } }),
      ]);
      metrics.activeEmployees = activeEmployees;
      metrics.checkedInToday = todayPresent;
      metrics.pendingLeaveRequests = pendingLeaves;
      highlights.push(
        `${todayPresent} of ${activeEmployees} active employees checked in today; ${pendingLeaves} leave request(s) pending review`
      );
    } else if (role === Role.FINANCE) {
      const [unpaidAgg, mtdCollectionAgg, pendingExpenses] = await Promise.all([
        db.invoice.aggregate({ where: { paid: false }, _sum: { amount: true }, _count: true }),
        db.collection.aggregate({ where: { createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
        db.expense.count({ where: { status: { in: PENDING_EXPENSE_STATUSES } } }),
      ]);
      metrics.unpaidInvoicesCount = unpaidAgg._count;
      metrics.unpaidReceivables = Number(unpaidAgg._sum.amount ?? 0);
      metrics.mtdCollections = Number(mtdCollectionAgg._sum.amount ?? 0);
      metrics.pendingExpenses = pendingExpenses;
      highlights.push(
        `${unpaidAgg._count} unpaid invoices totaling ${formatInr(Number(unpaidAgg._sum.amount ?? 0))}, MTD collections ${formatInr(Number(mtdCollectionAgg._sum.amount ?? 0))}, ${pendingExpenses} expenses pending review`
      );
    } else if (role === Role.MARKETING) {
      const [productsCount, doctorsCount, mtdVisits] = await Promise.all([
        db.product.count(),
        db.doctor.count(),
        db.visit.count({ where: { doctorId: { not: null }, createdAt: { gte: monthIst } } }),
      ]);
      metrics.activeProducts = productsCount;
      metrics.registeredDoctors = doctorsCount;
      metrics.mtdDoctorVisits = mtdVisits;
      highlights.push(
        `Portfolio covers ${productsCount} SKUs across ${doctorsCount} registered doctors with ${mtdVisits} doctor calls this month`
      );
    } else if (role === Role.MR) {
      const emp = userRow?.employee;
      if (emp) {
        const [mtdVisits, todayVisits, mtdOrders, pendingExpenses, plannedToday, stockAuditsMtd, creditPipe] =
          await Promise.all([
            db.visit.count({ where: { employeeId: emp.id, createdAt: { gte: monthIst } } }),
            db.visit.count({ where: { employeeId: emp.id, createdAt: { gte: todayIst } } }),
            db.order.count({
              where: { employeeId: emp.id, createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } },
            }),
            db.expense.count({ where: { employeeId: emp.id, status: { in: PENDING_EXPENSE_STATUSES } } }),
            db.tourPlanDay.count({ where: { tourPlan: { employeeId: emp.id }, date: todayIst } }),
            db.chemistStockAudit.count({ where: { employeeId: emp.id, recordedAt: { gte: monthIst } } }),
            CreditAgentsService.executeCreditPipeline({ employeeId: emp.id }),
          ]);

        const topOverdue = creditPipe.creditData.chemists
          .filter((c) => c.totalOutstanding > 0)
          .sort((a, b) => b.totalOutstanding - a.totalOutstanding)
          .slice(0, 4);

        metrics.territories = emp.territories.map((t) => t.name).join(", ") || "Unassigned";
        metrics.todayPlannedStops = plannedToday;
        metrics.todayCompletedVisits = todayVisits;
        metrics.mtdVisits = mtdVisits;
        metrics.mtdOrders = mtdOrders;
        metrics.pendingExpenses = pendingExpenses;
        metrics.mtdLeftoverStockAudits = stockAuditsMtd;
        metrics.outstandingReceivables = creditPipe.creditData.summary.totalOutstanding;
        metrics.mtdCollections = creditPipe.creditData.summary.monthCollection;

        highlights.push(
          `Today: ${todayVisits} completed visits against ${plannedToday} planned tour stops`,
          `Month-to-date: ${mtdVisits} visits, ${mtdOrders} orders, ${stockAuditsMtd} leftover audits, ${formatInr(creditPipe.creditData.summary.monthCollection)} collected`,
          `Outstanding credit across your chemists: ${formatInr(creditPipe.creditData.summary.totalOutstanding)}`
        );
        if (topOverdue.length > 0) {
          highlights.push(
            `Top overdue chemists: ${topOverdue
              .map((c) => `${c.chemistName} (${formatInr(c.totalOutstanding)})`)
              .join(", ")}`
          );
        }
      }
    } else if (MANAGER_HIERARCHY_ROLES.has(role)) {
      const emp = userRow?.employee;
      const teamMembers = emp ? await resolveTeam(db, emp.id) : [];
      teamIds = emp ? [emp.id, ...teamMembers.map((m) => m.id)] : [];
      restrictedNotices.push(`Data strictly scoped to ${teamIds.length} member(s) in your reporting tree.`);

      if (teamIds.length > 0) {
        const [mtdVisits, mtdOrders, mtdCollectionAgg, pendingPlans, pendingExpenses] = await Promise.all([
          db.visit.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst } } }),
          db.order.count({
            where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } },
          }),
          db.collection.aggregate({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst } }, _sum: { amount: true } }),
          db.tourPlan.count({ where: { employeeId: { in: teamIds }, status: TourPlanStatus.PENDING_ASM } }),
          db.expense.count({ where: { employeeId: { in: teamIds }, status: { in: PENDING_EXPENSE_STATUSES } } }),
        ]);

        metrics.teamSize = teamIds.length;
        metrics.mtdTeamVisits = mtdVisits;
        metrics.mtdTeamOrders = mtdOrders;
        metrics.mtdTeamCollections = Number(mtdCollectionAgg._sum.amount ?? 0);
        metrics.pendingTourApprovals = pendingPlans;
        metrics.pendingExpenseApprovals = pendingExpenses;
        highlights.push(
          `Team (${teamIds.length} members) MTD: ${mtdVisits} visits, ${mtdOrders} orders, ${formatInr(Number(mtdCollectionAgg._sum.amount ?? 0))} collections`,
          `Pending approvals in your team: ${pendingPlans} tour plans, ${pendingExpenses} expense claims`
        );
      }
    } else {
      const [activeEmployees, mtdOrders, mtdVisits, mtdCollectionAgg, unpaidAgg, pendingTours, pendingExpenses, lowStock] =
        await Promise.all([
          db.employee.count({ where: { user: { isActive: true } } }),
          db.order.count({ where: { createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
          db.visit.count({ where: { createdAt: { gte: monthIst } } }),
          db.collection.aggregate({ where: { createdAt: { gte: monthIst } }, _sum: { amount: true } }),
          db.invoice.aggregate({ where: { paid: false }, _sum: { amount: true }, _count: true }),
          db.tourPlan.count({ where: { status: TourPlanStatus.PENDING_ASM } }),
          db.expense.count({ where: { status: { in: PENDING_EXPENSE_STATUSES } } }),
          db.product.count({ where: { stockQty: { lte: 50 } } }),
        ]);

      metrics.activeEmployees = activeEmployees;
      metrics.mtdOrders = mtdOrders;
      metrics.mtdVisits = mtdVisits;
      metrics.mtdCollections = Number(mtdCollectionAgg._sum.amount ?? 0);
      metrics.unpaidInvoicesCount = unpaidAgg._count;
      metrics.unpaidInvoicesTotal = Number(unpaidAgg._sum.amount ?? 0);
      metrics.pendingTourApprovals = pendingTours;
      metrics.pendingExpenseApprovals = pendingExpenses;
      metrics.lowStockSkus = lowStock;

      highlights.push(
        `Company MTD: ${mtdOrders} active orders, ${mtdVisits} field visits, ${formatInr(Number(mtdCollectionAgg._sum.amount ?? 0))} collected`,
        `Open approvals: ${pendingTours} tour plans, ${pendingExpenses} expenses; ${unpaidAgg._count} unpaid invoices (${formatInr(Number(unpaidAgg._sum.amount ?? 0))})`,
        `${lowStock} products at <= 50 stock units`
      );

      if (role === Role.ADMIN) {
        const movement = await AdminChemistMovementService.getMovementReport();
        const k = movement.overview.kpis;
        metrics.trackedChemistPairs = k.totalInvoicedPairs;
        metrics.auditedChemistPairs = k.auditedPairs;
        metrics.totalInvoicedChemistUnits = k.totalSuppliedUnits;
        metrics.estimatedChemistSoldUnits = k.totalMovedUnits;
        metrics.stockOutReorderAlerts = k.stockOutReorderCount;
        highlights.push(
          `Admin Chemist Leftover Movement Tracker: ${k.auditedPairs}/${k.totalInvoicedPairs} chemist-product pairs audited, ${k.totalMovedUnits} units moved out of ${k.totalSuppliedUnits} supplied (${k.overallSellThroughPct}% sell-through), ${k.stockOutReorderCount} stock-out reorder alerts`
        );
      }
    }

    const searchMatches = await this.searchScopedEntities({
      query,
      role,
      employeeId: userRow?.employee?.id,
      ownTerritoryIds,
      teamIds,
      distributorId: userRow?.distributor?.id,
      doctorId: userRow?.doctor?.id,
      accessibleModules,
    });

    return {
      userName,
      role,
      scopeLabel: roleScopeDescription(role),
      asOfIst,
      currentPath,
      restrictedNotices,
      metrics,
      highlights,
      searchMatches,
      accessibleModules,
    };
  }

  private static async callOllamaChat(
    model: string,
    systemPrompt: string,
    history: AiChatHistoryMessage[],
    question: string
  ): Promise<{ ok: true; content: string } | { ok: false; reason: string }> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 30000);
    try {
      const messages = [
        { role: "system", content: systemPrompt },
        ...history.slice(-6).map((h) => ({ role: h.role, content: h.content.slice(0, 800) })),
        { role: "user", content: question },
      ];

      const res = await fetch(`${getOllamaBaseUrl()}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          messages,
          options: {
            temperature: 0.2,
            num_predict: 450,
            num_ctx: 4096,
          },
        }),
      });

      if (!res.ok) {
        const errBody = await res.text().catch(() => "");
        return { ok: false, reason: `HTTP ${res.status}: ${errBody.slice(0, 180)}` };
      }

      const data = (await res.json()) as {
        message?: { content?: string };
        error?: string;
      };
      if (data.error) return { ok: false, reason: data.error };
      const cleaned = cleanModelReply(data.message?.content || "");
      if (!cleaned) return { ok: false, reason: "Empty completion from Ollama model" };
      return { ok: true, content: cleaned };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Ollama request failed";
      return { ok: false, reason: msg };
    } finally {
      clearTimeout(timer);
    }
  }

  static async ask(params: {
    user: { sub: string; role: Role };
    message: string;
    history?: AiChatHistoryMessage[];
    currentPath?: string;
  }): Promise<InternalAiAnswer> {
    const configuredModel = getConfiguredModel();
    const scopeCheck = evaluateInternalScope(params.message);
    if (!scopeCheck.allowed) {
      const refusal =
        scopeCheck.refusal ||
        "I am restricted to Trend MR internal software search and your permitted records.";
      return {
        reply: refusal,
        speechText: formatForSpeech(refusal),
        modelUsed: "scope-guard",
        configuredModel,
        engine: "SCOPE_GUARD",
        blocked: true,
        role: params.user.role,
        scopeLabel: roleScopeDescription(params.user.role),
        searchMatches: [],
        suggestedModules: [],
      };
    }

    const context = await this.buildScopedContext(params.user, params.message, params.currentPath);
    const probe = await this.probeOllamaTags();
    const candidateModels = probe.reachable
      ? pickPreferredOllamaModels(configuredModel, probe.models)
      : [];

    const systemPrompt = buildSystemPrompt(context);

    for (const candidate of candidateModels) {
      const result = await this.callOllamaChat(
        candidate,
        systemPrompt,
        params.history || [],
        params.message
      );
      if (result.ok) {
        const suggestedModules = context.accessibleModules
          .filter(
            (m) =>
              result.content.toLowerCase().includes(m.href.toLowerCase()) ||
              result.content.toLowerCase().includes(m.label.toLowerCase())
          )
          .slice(0, 3);

        return {
          reply: result.content,
          speechText: formatForSpeech(result.content),
          modelUsed: candidate,
          configuredModel,
          engine: "OLLAMA",
          blocked: false,
          role: params.user.role,
          scopeLabel: context.scopeLabel,
          searchMatches: context.searchMatches,
          suggestedModules,
        };
      }
    }

    const reply = buildGroundedFallbackAnswer(params.message, context);
    const suggestedModules = context.accessibleModules.slice(0, 3);

    return {
      reply,
      speechText: formatForSpeech(reply),
      modelUsed: "internal-search-engine",
      configuredModel,
      engine: "INTERNAL_SEARCH_ENGINE",
      blocked: false,
      role: params.user.role,
      scopeLabel: context.scopeLabel,
      searchMatches: context.searchMatches,
      suggestedModules,
    };
  }
}
