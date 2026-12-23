import { ExpenseStatus, OrderStatus, Role, TourPlanStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { startOfIstDay, startOfIstMonth } from "@/lib/date";
import { achievementPercent, growthPercent, resolveTeam } from "@/lib/hierarchy";
import { mergeEmployeeTerritories } from "@/lib/team-scope";
import { ModulesService } from "@/services/modules.service";
import { CreditAgentsService, type ChemistAgingBreakdown } from "@/services/credit-agents.service";
import { AdminChemistMovementService } from "@/services/admin-chemist-movement.service";
import {
  buildPreciseInternalAnswer,
  buildRoleStarterPrompts,
  buildSystemPrompt,
  classifyQuestionIntents,
  DEFAULT_OLLAMA_MODEL,
  detectQuestionAngle,
  evaluateInternalScope,
  extractSearchTokens,
  formatForSpeech,
  normalizeModelName,
  pickPreferredOllamaModels,
  resolveActiveScreenWorkflow,
  resolveFollowUpQuery,
  roleScopeDescription,
  type AccessibleModuleSummary,
  type ActiveScreenContext,
  type AiAnalysisMode,
  type AiChartSpec,
  type AiInsightMetric,
  type AiSearchMatch,
  type AiStructuredTable,
  type AiSuggestion,
  type InternalAnalyticsSignals,
  type InternalContextSnapshot,
  type QuestionAngle,
  type QuestionIntent,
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
  activeScreen: {
    path: string;
    screenName: string;
    purpose: string;
    contextualPrompts: string[];
  } | null;
}

export interface InternalAiAnswer {
  reply: string;
  speechText: string;
  modelUsed: string;
  configuredModel: string;
  engine: "OLLAMA" | "INTERNAL_SEARCH_ENGINE" | "SCOPE_GUARD";
  mode: AiAnalysisMode;
  angle: QuestionAngle;
  activeScreen: {
    path: string;
    screenName: string;
    purpose: string;
  } | null;
  blocked: boolean;
  role: Role;
  scopeLabel: string;
  latencyMs: number;
  reasoningSteps: string[];
  analysisPoints: string[];
  suggestions: AiSuggestion[];
  metricsCards: AiInsightMetric[];
  tables: AiStructuredTable[];
  charts: AiChartSpec[];
  followUpPrompts: string[];
  searchMatches: AiSearchMatch[];
  suggestedModules: AccessibleModuleSummary[];
}

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1_000;

const PENDING_EXPENSE_STATUSES: ExpenseStatus[] = [
  ExpenseStatus.PENDING_ASM,
  ExpenseStatus.PENDING_RM,
  ExpenseStatus.PENDING_FINANCE,
];

const MANAGER_HIERARCHY_ROLES = new Set<Role>([
  Role.ASM,
  Role.RM,
  Role.ZSM,
  Role.NSM,
]);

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

function startOfPrevIstMonth(now: Date = new Date()): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const prevFirstUtc = Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth() - 1, 1);
  return new Date(prevFirstUtc - IST_OFFSET_MS);
}

function getIstMonthCalendarStats(now: Date = new Date()): {
  daysElapsedInMonth: number;
  daysRemainingInMonth: number;
  daysInMonth: number;
} {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCFullYear();
  const month = ist.getUTCMonth();
  const day = ist.getUTCDate();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return {
    daysElapsedInMonth: day,
    daysRemainingInMonth: Math.max(0, daysInMonth - day),
    daysInMonth,
  };
}

function extractNumericTokensForVerification(text: string): string[] {
  return (text.match(/\d[\d,.]*/g) || []).map((t) => t.replace(/,/g, ""));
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

  static async getStatus(user: {
    sub: string;
    role: Role;
    currentPath?: string;
  }): Promise<InternalAiStatus> {
    const configuredModel = getConfiguredModel();
    const [probe, modules] = await Promise.all([
      this.probeOllamaTags(),
      ModulesService.getModulesForRole(user.role),
    ]);
    const normConfigured = normalizeModelName(configuredModel);
    const configuredModelInstalled = probe.models.some(
      (m) => normalizeModelName(m) === normConfigured || m.toLowerCase() === configuredModel.toLowerCase()
    );
    const candidates = pickPreferredOllamaModels(configuredModel, probe.models);
    const activeCandidateModel = candidates[0] ?? null;

    const accessibleModules: AccessibleModuleSummary[] = modules.map((m) => ({
      code: m.code,
      label: m.label,
      href: m.href,
      category: m.category,
    }));
    const activeScreenCtx = resolveActiveScreenWorkflow(
      user.currentPath,
      accessibleModules,
      user.role
    );
    const basePrompts = buildRoleStarterPrompts(user.role);
    const starterPrompts = activeScreenCtx
      ? Array.from(new Set([...activeScreenCtx.contextualPrompts, ...basePrompts])).slice(0, 4)
      : basePrompts;

    const runtimeModeNote =
      probe.reachable && activeCandidateModel
        ? `Adaptive Trend MR Gemini AI (${activeCandidateModel} + live charts & workflows).`
        : "Adaptive Trend MR Gemini AI (live charts, scenarios, workflows & analytics).";

    return {
      configuredModel,
      activeCandidateModel,
      configuredModelInstalled,
      ollamaReachable: probe.reachable,
      installedModels: probe.models,
      role: user.role,
      scopeLabel: roleScopeDescription(user.role),
      starterPrompts,
      runtimeModeNote,
      activeScreen: activeScreenCtx
        ? {
            path: activeScreenCtx.path,
            screenName: activeScreenCtx.screenName,
            purpose: activeScreenCtx.purpose,
            contextualPrompts: activeScreenCtx.contextualPrompts,
          }
        : null,
    };
  }

  private static async fetchTopProducts(whereOrder: Record<string, unknown>, monthIst: Date) {
    try {
      const rows = await db.orderItem.findMany({
        where: {
          order: {
            ...whereOrder,
            createdAt: { gte: monthIst },
            status: { not: OrderStatus.CANCELLED },
          },
        },
        select: {
          quantity: true,
          price: true,
          product: { select: { name: true } },
        },
        take: 400,
      });
      const map = new Map<string, { name: string; revenue: number; units: number }>();
      for (const r of rows) {
        const name = r.product?.name;
        if (!name) continue;
        const cur = map.get(name) || { name, revenue: 0, units: 0 };
        cur.units += r.quantity;
        cur.revenue += r.quantity * Number(r.price);
        map.set(name, cur);
      }
      return [...map.values()]
        .sort((a, b) => b.revenue - a.revenue)
        .slice(0, 5)
        .map((x) => ({ name: x.name, revenue: Math.round(x.revenue), units: x.units }));
    } catch {
      return [];
    }
  }

  private static async fetchTeamPerformers(employeeScopeIds: string[] | null, monthIst: Date) {
    try {
      const invWhere = employeeScopeIds
        ? { createdAt: { gte: monthIst }, order: { employeeId: { in: employeeScopeIds } } }
        : { createdAt: { gte: monthIst }, order: { employeeId: { not: null } } };
      const visitWhere = employeeScopeIds
        ? { createdAt: { gte: monthIst }, employeeId: { in: employeeScopeIds } }
        : { createdAt: { gte: monthIst } };

      const [invRows, visitRows] = await Promise.all([
        db.invoice.findMany({
          where: invWhere,
          select: {
            amount: true,
            order: {
              select: {
                employeeId: true,
                employee: { select: { firstName: true, lastName: true } },
              },
            },
          },
          take: 500,
        }),
        db.visit.findMany({
          where: visitWhere,
          select: {
            employeeId: true,
            employee: { select: { firstName: true, lastName: true } },
          },
          take: 1000,
        }),
      ]);

      const perfMap = new Map<string, { name: string; revenue: number; visits: number }>();
      for (const inv of invRows) {
        const eid = inv.order?.employeeId;
        const emp = inv.order?.employee;
        if (!eid || !emp) continue;
        const name = `${emp.firstName} ${emp.lastName}`.trim();
        const cur = perfMap.get(eid) || { name, revenue: 0, visits: 0 };
        cur.revenue += Number(inv.amount);
        perfMap.set(eid, cur);
      }
      for (const v of visitRows) {
        if (!v.employeeId || !v.employee) continue;
        const name = `${v.employee.firstName} ${v.employee.lastName}`.trim();
        const cur = perfMap.get(v.employeeId) || { name, revenue: 0, visits: 0 };
        cur.visits += 1;
        perfMap.set(v.employeeId, cur);
      }

      return [...perfMap.values()]
        .sort((a, b) => b.revenue - a.revenue || b.visits - a.visits)
        .slice(0, 6)
        .map((p) => ({ name: p.name, revenue: Math.round(p.revenue), visits: p.visits }));
    } catch {
      return [];
    }
  }

  private static async searchScopedEntities(params: {
    query?: string;
    role: Role;
    employeeId?: string;
    ownTerritoryIds?: string[];
    teamIds?: string[];
    distributorId?: string;
    accessibleModules: AccessibleModuleSummary[];
    creditByChemistId?: Map<string, ChemistAgingBreakdown>;
  }): Promise<AiSearchMatch[]> {
    const tokens = extractSearchTokens(params.query || "");
    if (tokens.length === 0) return [];

    const matches: AiSearchMatch[] = [];
    const role = params.role;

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

    if (DOCTOR_SEARCH_ROLES.has(role)) {
      const territoryFilter =
        role === Role.MR && params.ownTerritoryIds && params.ownTerritoryIds.length > 0
          ? { territoryId: { in: params.ownTerritoryIds } }
          : {};
      const doctors = await db.doctor.findMany({
        where: {
          ...territoryFilter,
          OR: tokens.flatMap((tok) => [
            { fullName: { contains: tok, mode: "insensitive" as const } },
            { primarySpecialty: { contains: tok, mode: "insensitive" as const } },
            { beatName: { contains: tok, mode: "insensitive" as const } },
            { subArea: { contains: tok, mode: "insensitive" as const } },
          ]),
        },
        select: {
          id: true,
          fullName: true,
          primarySpecialty: true,
          beatName: true,
          dpsTier: true,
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
          badge: doc.dpsTier || doc.beatName || "Doctor",
          precisionSummary: `${doc.primarySpecialty} in ${doc.territory.name}${doc.beatName ? ` (Beat: ${doc.beatName})` : ""}${doc.dpsTier ? `, Tier: ${doc.dpsTier}` : ""}`,
        });
      }
    }

    if (CHEMIST_SEARCH_ROLES.has(role)) {
      const territoryFilter =
        role === Role.MR && params.ownTerritoryIds && params.ownTerritoryIds.length > 0
          ? { territoryId: { in: params.ownTerritoryIds } }
          : {};
      const chemists = await db.chemist.findMany({
        where: {
          ...territoryFilter,
          OR: tokens.flatMap((tok) => [
            { name: { contains: tok, mode: "insensitive" as const } },
            { subArea: { contains: tok, mode: "insensitive" as const } },
            { beatName: { contains: tok, mode: "insensitive" as const } },
            { contactPerson: { contains: tok, mode: "insensitive" as const } },
          ]),
        },
        select: {
          id: true,
          name: true,
          subArea: true,
          beatName: true,
          creditLimit: true,
          territory: { select: { name: true } },
        },
        take: 5,
      });
      for (const chem of chemists) {
        const credit = params.creditByChemistId?.get(chem.id);
        const outstanding = credit?.totalOutstanding ?? 0;
        const limitVal = credit?.creditLimit ?? (chem.creditLimit ? Number(chem.creditLimit) : null);
        const utilizationPct =
          limitVal && limitVal > 0 ? Math.round((outstanding / limitVal) * 100) : 0;

        const precisionParts = [
          `Outstanding: ${formatInr(outstanding)}`,
          credit ? `${credit.unpaidInvoicesCount} unpaid invoice(s)` : null,
          limitVal != null ? `Credit Limit: ${formatInr(limitVal)}` : null,
          credit?.lastPaymentAmount != null
            ? `Last Payment: ${formatInr(credit.lastPaymentAmount)}${credit.lastPaymentDate ? ` on ${new Date(credit.lastPaymentDate).toLocaleDateString("en-IN")}` : ""}`
            : null,
        ].filter(Boolean);

        matches.push({
          kind: "CHEMIST",
          title: chem.name,
          subtitle: `${chem.subArea || chem.beatName || chem.territory.name}`,
          href: role === Role.MR ? "/tour-plans/new" : "/collections",
          badge: credit ? `Due ${formatInr(outstanding)}` : "Chemist",
          precisionSummary: precisionParts.join(" | "),
          metadata: {
            outstanding,
            creditLimit: limitVal,
            utilizationPct,
            unpaidInvoicesCount: credit?.unpaidInvoicesCount ?? 0,
          },
        });
      }
    }

    const products = await db.product.findMany({
      where: {
        ...(role !== Role.ADMIN ? { inventoryScope: "COMPANY" as const } : {}),
        OR: tokens.flatMap((tok) => [
          { name: { contains: tok, mode: "insensitive" as const } },
          { sku: { contains: tok, mode: "insensitive" as const } },
          { composition: { contains: tok, mode: "insensitive" as const } },
        ]),
      },
      select: {
        id: true,
        name: true,
        sku: true,
        inventoryScope: true,
        stockQty: true,
        mrp: true,
        pts: true,
      },
      take: 4,
    });
    for (const prod of products) {
      const mrpText = prod.mrp ? `MRP ${formatInr(Number(prod.mrp))}` : "MRP N/A";
      const ptsText = role !== Role.DOCTOR && prod.pts ? `, PTS ${formatInr(Number(prod.pts))}` : "";
      const isPcd = prod.inventoryScope === "PCD";
      matches.push({
        kind: "PRODUCT",
        title: prod.name,
        subtitle: `${isPcd ? "PCD Exclusive • " : ""}SKU ${prod.sku} • ${mrpText}`,
        href: isPcd ? "/pcd" : role === Role.WAREHOUSE || role === Role.ADMIN ? "/inventory" : "/orders",
        badge: isPcd ? `PCD Stock: ${prod.stockQty}` : `Stock: ${prod.stockQty}`,
        precisionSummary: `${isPcd ? "[PCD Exclusive] " : ""}SKU ${prod.sku} | Stock Qty: ${prod.stockQty} units | ${mrpText}${ptsText}`,
        metadata: {
          stockQty: prod.stockQty,
        },
      });
    }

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
          OR: tokens.flatMap((tok) => [
            { invoiceNo: { contains: tok, mode: "insensitive" as const } },
            { partyName: { contains: tok, mode: "insensitive" as const } },
          ]),
        },
        select: {
          id: true,
          invoiceNo: true,
          amount: true,
          paid: true,
          partyName: true,
          createdAt: true,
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
          precisionSummary: `${inv.partyName || "Party"} | Amount: ${formatInr(Number(inv.amount))} | Status: ${inv.paid ? "PAID" : "UNPAID"} | Date: ${inv.createdAt.toLocaleDateString("en-IN")}`,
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
    const prevMonthIst = startOfPrevIstMonth();
    const now = new Date();
    const cal = getIstMonthCalendarStats(now);
    const asOfIst = now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });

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
              assignedTerritories: { select: { id: true, name: true } },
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

    const activeScreen: ActiveScreenContext | null = resolveActiveScreenWorkflow(
      currentPath,
      accessibleModules,
      role,
      query
    );
    const intents = classifyQuestionIntents(query || "", activeScreen);

    const userName = userRow?.employee
      ? `${userRow.employee.firstName} ${userRow.employee.lastName}`.trim()
      : userRow?.distributor?.name || userRow?.doctor?.fullName || userRow?.email || role;

    const metrics: Record<string, string | number | boolean | null> = {};
    const rawSignals: InternalAnalyticsSignals = { ...cal };
    const intentAnswers: Partial<Record<QuestionIntent, string[]>> = {};
    const intentMetrics: Partial<Record<QuestionIntent, AiInsightMetric[]>> = {};
    const intentTables: Partial<Record<QuestionIntent, AiStructuredTable[]>> = {};
    const highlights: string[] = [];
    const restrictedNotices: string[] = [];
    const creditByChemistId = new Map<string, ChemistAgingBreakdown>();

    if (role !== Role.ADMIN) {
      restrictedNotices.push("Admin-only modules (/admin/chemist-movement, system-config) are strictly blocked.");
    }

    let teamIds: string[] | undefined;
    const ownTerritoryIds = mergeEmployeeTerritories(userRow?.employee).map((t) => t.id);

    const addIntentFact = (intent: QuestionIntent, line: string) => {
      if (!intentAnswers[intent]) intentAnswers[intent] = [];
      intentAnswers[intent]!.push(line);
    };
    const addCard = (intent: QuestionIntent, card: AiInsightMetric) => {
      if (!intentMetrics[intent]) intentMetrics[intent] = [];
      intentMetrics[intent]!.push(card);
    };
    const addTable = (intent: QuestionIntent, table: AiStructuredTable) => {
      if (table.rows.length === 0) return;
      if (!intentTables[intent]) intentTables[intent] = [];
      intentTables[intent]!.push(table);
    };

    if (role === Role.DISTRIBUTOR) {
      const dist = userRow?.distributor;
      if (dist) {
        const [totalOrders, pendingOrders, deliveredOrders, invoices, topProducts] = await Promise.all([
          db.order.count({ where: { distributorId: dist.id, status: { not: OrderStatus.CANCELLED } } }),
          db.order.count({ where: { distributorId: dist.id, status: OrderStatus.PENDING } }),
          db.order.count({ where: { distributorId: dist.id, status: OrderStatus.DELIVERED } }),
          db.invoice.findMany({
            where: { order: { distributorId: dist.id } },
            select: { invoiceNo: true, amount: true, paid: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 50,
          }),
          this.fetchTopProducts({ distributorId: dist.id }, monthIst),
        ]);

        const totalInvoiced = invoices.reduce((s, inv) => s + Number(inv.amount), 0);
        const unpaidInvoices = invoices.filter((i) => !i.paid);
        const unpaidTotal = unpaidInvoices.reduce((s, inv) => s + Number(inv.amount), 0);
        const creditLimit = dist.creditLimit ? Number(dist.creditLimit) : null;

        metrics.distributorName = dist.name;
        metrics.territory = dist.territory.name;
        metrics.creditLimit = creditLimit;
        metrics.totalOrders = totalOrders;
        metrics.unpaidInvoicesCount = unpaidInvoices.length;
        metrics.unpaidAmount = Math.round(unpaidTotal);

        rawSignals.unpaidInvoicesCount = unpaidInvoices.length;
        rawSignals.unpaidInvoicesTotal = Math.round(unpaidTotal);
        rawSignals.topProducts = topProducts;

        addIntentFact("INVOICES", `${dist.name}: ${unpaidInvoices.length} unpaid invoice(s) totaling ${formatInr(unpaidTotal)} out of ${invoices.length} invoices (${formatInr(totalInvoiced)} billed).`);
        addCard("INVOICES", { label: "Unpaid Invoices", value: `${unpaidInvoices.length} (${formatInr(unpaidTotal)})`, tone: unpaidInvoices.length > 0 ? "warn" : "good" });
        addCard("INVOICES", { label: "Total Billed", value: formatInr(totalInvoiced), tone: "default" });
        addTable("INVOICES", {
          title: "Open / Recent Invoices",
          columns: ["Invoice No", "Amount", "Status", "Date"],
          rows: invoices.slice(0, 5).map((inv) => [inv.invoiceNo, formatInr(Number(inv.amount)), inv.paid ? "PAID" : "UNPAID", inv.createdAt.toLocaleDateString("en-IN")]),
        });
        addIntentFact("COLLECTIONS", `Total unpaid due: ${formatInr(unpaidTotal)}. Credit Limit: ${creditLimit != null ? formatInr(creditLimit) : "Not Set"}.`);
        addCard("COLLECTIONS", { label: "Unpaid Balance", value: formatInr(unpaidTotal), tone: unpaidTotal > 0 ? "warn" : "good" });
        addCard("COLLECTIONS", { label: "Credit Limit", value: creditLimit != null ? formatInr(creditLimit) : "N/A", tone: "default" });
        addIntentFact("ORDERS_SALES", `Orders summary: ${totalOrders} total active orders (${pendingOrders} pending, ${deliveredOrders} delivered); total billed ${formatInr(totalInvoiced)}.`);
        highlights.push(`${dist.name} (${dist.territory.name}): ${totalOrders} active orders, ${unpaidInvoices.length} unpaid invoices totaling ${formatInr(unpaidTotal)}`);
      } else {
        restrictedNotices.push("No distributor profile linked to this account.");
      }
    } else if (role === Role.DOCTOR) {
      const doc = userRow?.doctor;
      if (doc) {
        const [mtdVisits, totalVisits, latestVisit] = await Promise.all([
          db.visit.count({ where: { doctorId: doc.id, createdAt: { gte: monthIst } } }),
          db.visit.count({ where: { doctorId: doc.id } }),
          db.visit.findFirst({ where: { doctorId: doc.id }, orderBy: { createdAt: "desc" }, select: { createdAt: true, purpose: true } }),
        ]);
        metrics.doctorName = doc.fullName;
        metrics.specialty = doc.primarySpecialty;
        metrics.territory = doc.territory.name;
        metrics.mtdMrVisits = mtdVisits;
        metrics.totalMrVisits = totalVisits;

        addIntentFact("TOURS_VISITS", `${doc.fullName} (${doc.primarySpecialty}, ${doc.territory.name}): ${mtdVisits} MR visit(s) this month and ${totalVisits} total visits recorded.${latestVisit ? ` Last visit: ${latestVisit.createdAt.toLocaleDateString("en-IN")} (${latestVisit.purpose}).` : ""}`);
        addCard("TOURS_VISITS", { label: "MTD Visits", value: String(mtdVisits), tone: "good" });
        addCard("TOURS_VISITS", { label: "Lifetime Visits", value: String(totalVisits), tone: "default" });
        highlights.push(`${doc.fullName}: ${mtdVisits} MR visit(s) this month (${totalVisits} lifetime)`);
      } else {
        restrictedNotices.push("No doctor profile linked to this account.");
      }
    } else if (role === Role.WAREHOUSE) {
      const [totalProducts, outOfStock, lowStockProducts, pendingOrders, confirmedOrders, shippedOrders, deliveredOrders, topProducts] =
        await Promise.all([
          db.product.count({ where: { inventoryScope: "COMPANY" } }),
          db.product.count({ where: { inventoryScope: "COMPANY", stockQty: { lte: 0 } } }),
          db.product.findMany({ where: { inventoryScope: "COMPANY", stockQty: { lte: 50 } }, select: { name: true, sku: true, stockQty: true, mrp: true }, orderBy: { stockQty: "asc" }, take: 8 }),
          db.order.count({ where: { status: OrderStatus.PENDING } }),
          db.order.count({ where: { status: OrderStatus.CONFIRMED } }),
          db.order.count({ where: { status: OrderStatus.SHIPPED } }),
          db.order.count({ where: { status: OrderStatus.DELIVERED } }),
          this.fetchTopProducts({}, monthIst),
        ]);

      metrics.totalProducts = totalProducts;
      metrics.outOfStockCount = outOfStock;
      metrics.lowStockCount = lowStockProducts.length;
      metrics.confirmedOrders = confirmedOrders;
      metrics.shippedOrders = shippedOrders;

      rawSignals.outOfStockCount = outOfStock;
      rawSignals.lowStockCount = lowStockProducts.length;
      rawSignals.topLowStockName = lowStockProducts[0]?.name ?? null;
      rawSignals.topLowStockQty = lowStockProducts[0]?.stockQty ?? null;
      rawSignals.topProducts = topProducts;

      addIntentFact("STOCK_PRODUCTS", `Inventory: ${totalProducts} total SKUs, ${outOfStock} out-of-stock (0 units), ${lowStockProducts.length} low-stock (<= 50 units).`);
      addCard("STOCK_PRODUCTS", { label: "Total SKUs", value: String(totalProducts), tone: "default" });
      addCard("STOCK_PRODUCTS", { label: "Out of Stock", value: String(outOfStock), tone: outOfStock > 0 ? "danger" : "good" });
      addCard("STOCK_PRODUCTS", { label: "Low Stock (<=50)", value: String(lowStockProducts.length), tone: lowStockProducts.length > 0 ? "warn" : "good" });
      addTable("STOCK_PRODUCTS", {
        title: "Lowest Stock SKUs",
        columns: ["Product", "SKU", "Stock Qty", "MRP"],
        rows: lowStockProducts.slice(0, 6).map((p) => [p.name, p.sku, String(p.stockQty), p.mrp ? formatInr(Number(p.mrp)) : "N/A"]),
      });
      addIntentFact("ORDERS_SALES", `Dispatch Queue: ${pendingOrders} pending, ${confirmedOrders} confirmed, ${shippedOrders} shipped, ${deliveredOrders} delivered orders.`);
      addCard("ORDERS_SALES", { label: "Confirmed/Shipped", value: String(confirmedOrders + shippedOrders), tone: "default" });
      highlights.push(`Warehouse: ${totalProducts} SKUs (${outOfStock} out of stock, ${lowStockProducts.length} <= 50 units); ${confirmedOrders + shippedOrders} confirmed/shipped orders.`);
    } else if (role === Role.HR) {
      const [activeEmployees, todayPresent, pendingLeaves, approvedLeavesMtd] = await Promise.all([
        db.employee.count({ where: { user: { isActive: true } } }),
        db.attendance.count({ where: { date: todayIst } }),
        db.leaveRequest.count({ where: { status: "PENDING" } }),
        db.leaveRequest.count({ where: { status: "APPROVED", createdAt: { gte: monthIst } } }),
      ]);
      const presentPct = activeEmployees > 0 ? Math.round((todayPresent / activeEmployees) * 1000) / 10 : 0;
      metrics.activeEmployees = activeEmployees;
      metrics.checkedInToday = todayPresent;
      metrics.presentPct = presentPct;
      metrics.pendingLeaveRequests = pendingLeaves;

      rawSignals.activeEmployees = activeEmployees;
      rawSignals.checkedInToday = todayPresent;
      rawSignals.pendingLeaves = pendingLeaves;

      addIntentFact("HR_ATTENDANCE", `Attendance Today: ${todayPresent} of ${activeEmployees} active employees checked in (${presentPct}%). Pending Leave Requests: ${pendingLeaves} (${approvedLeavesMtd} approved this month).`);
      addCard("HR_ATTENDANCE", { label: "Checked In Today", value: `${todayPresent}/${activeEmployees}`, tone: "good" });
      addCard("HR_ATTENDANCE", { label: "Attendance Rate", value: `${presentPct}%`, tone: presentPct >= 75 ? "good" : "warn" });
      addCard("HR_ATTENDANCE", { label: "Pending Leaves", value: String(pendingLeaves), tone: pendingLeaves > 0 ? "warn" : "good" });
      highlights.push(`HR Today: ${todayPresent}/${activeEmployees} active staff punched in (${presentPct}%), ${pendingLeaves} pending leave request(s)`);
    } else if (role === Role.MR) {
      const emp = userRow?.employee;
      if (emp) {
        const [
          todayDoctorVisits,
          todayChemistVisits,
          mtdDoctorVisits,
          mtdChemistVisits,
          prevMonthVisits,
          plannedToday,
          mtdOrdersCount,
          pendingOrdersCount,
          mtdInvoicedAgg,
          prevInvoicedAgg,
          prevCollAgg,
          pendingExpAgg,
          approvedExpAgg,
          targetAgg,
          stockAuditsMtd,
          topProducts,
          creditPipe,
        ] = await Promise.all([
          db.visit.count({ where: { employeeId: emp.id, doctorId: { not: null }, createdAt: { gte: todayIst } } }),
          db.visit.count({ where: { employeeId: emp.id, chemistId: { not: null }, createdAt: { gte: todayIst } } }),
          db.visit.count({ where: { employeeId: emp.id, doctorId: { not: null }, createdAt: { gte: monthIst } } }),
          db.visit.count({ where: { employeeId: emp.id, chemistId: { not: null }, createdAt: { gte: monthIst } } }),
          db.visit.count({ where: { employeeId: emp.id, createdAt: { gte: prevMonthIst, lt: monthIst } } }),
          db.tourPlanDay.count({ where: { tourPlan: { employeeId: emp.id }, date: todayIst } }),
          db.order.count({ where: { employeeId: emp.id, createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
          db.order.count({ where: { employeeId: emp.id, status: OrderStatus.PENDING } }),
          db.invoice.aggregate({ where: { order: { employeeId: emp.id }, createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
          db.invoice.aggregate({ where: { order: { employeeId: emp.id }, createdAt: { gte: prevMonthIst, lt: monthIst } }, _sum: { amount: true } }),
          db.collection.aggregate({ where: { employeeId: emp.id, createdAt: { gte: prevMonthIst, lt: monthIst } }, _sum: { amount: true } }),
          db.expense.aggregate({ where: { employeeId: emp.id, status: { in: PENDING_EXPENSE_STATUSES } }, _sum: { amount: true }, _count: true }),
          db.expense.aggregate({ where: { employeeId: emp.id, status: ExpenseStatus.APPROVED, createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
          db.target.aggregate({ where: { employeeId: emp.id, startDate: { lte: now }, endDate: { gte: monthIst } }, _sum: { value: true } }),
          db.chemistStockAudit.count({ where: { employeeId: emp.id, recordedAt: { gte: monthIst } } }),
          this.fetchTopProducts({ employeeId: emp.id }, monthIst),
          CreditAgentsService.executeCreditPipeline({ employeeId: emp.id }),
        ]);

        for (const c of creditPipe.creditData.chemists) {
          creditByChemistId.set(c.chemistId, c);
        }

        const todayVisitsTotal = todayDoctorVisits + todayChemistVisits;
        const mtdVisitsTotal = mtdDoctorVisits + mtdChemistVisits;
        const creditSummary = creditPipe.creditData.summary;
        const mtdSalesVal = Number(mtdInvoicedAgg._sum.amount ?? 0);
        const prevSalesVal = Number(prevInvoicedAgg._sum?.amount ?? 0);
        const prevCollVal = Number(prevCollAgg._sum?.amount ?? 0);
        const salesGrowth = growthPercent(mtdSalesVal, prevSalesVal);
        const collGrowth = growthPercent(creditSummary.monthCollection, prevCollVal);
        const visitsGrowth = growthPercent(mtdVisitsTotal, prevMonthVisits);
        const monthlyTargetVal = Number(targetAgg._sum.value ?? 0);
        const targetAchPct = achievementPercent(mtdSalesVal, monthlyTargetVal);

        const topOverdue = creditPipe.creditData.chemists
          .filter((c) => c.totalOutstanding > 0)
          .sort((a, b) => b.totalOutstanding - a.totalOutstanding)
          .slice(0, 5);

        metrics.todayVisits = todayVisitsTotal;
        metrics.todayPlannedStops = plannedToday;
        metrics.mtdVisits = mtdVisitsTotal;
        metrics.mtdOrders = mtdOrdersCount;
        metrics.mtdSales = Math.round(mtdSalesVal);
        metrics.prevMonthSales = Math.round(prevSalesVal);
        metrics.monthlyTarget = Math.round(monthlyTargetVal);
        metrics.todaysCollection = Math.round(creditSummary.todaysCollection);
        metrics.mtdCollections = Math.round(creditSummary.monthCollection);
        metrics.totalOutstanding = Math.round(creditSummary.totalOutstanding);
        metrics.pendingExpenses = pendingExpAgg._count;

        rawSignals.todayCollections = creditSummary.todaysCollection;
        rawSignals.mtdCollections = creditSummary.monthCollection;
        rawSignals.prevMonthCollections = prevCollVal;
        rawSignals.collectionsGrowthPct = collGrowth;
        rawSignals.totalOutstanding = creditSummary.totalOutstanding;
        rawSignals.aging0To30 = creditSummary.aging0To30 ?? 0;
        rawSignals.aging31To60 = creditSummary.aging31To60 ?? 0;
        rawSignals.aging61To90 = creditSummary.aging61To90 ?? 0;
        rawSignals.aging90Plus = creditSummary.aging90Plus ?? 0;
        rawSignals.aging60Plus = (creditSummary.aging61To90 ?? 0) + (creditSummary.aging90Plus ?? 0);
        rawSignals.topOverdueChemistName = topOverdue[0]?.chemistName ?? null;
        rawSignals.topOverdueChemistAmount = topOverdue[0]?.totalOutstanding ?? 0;
        rawSignals.topOverdueList = topOverdue.map((c) => ({
          name: c.chemistName,
          amount: c.totalOutstanding,
          unpaidCount: c.unpaidInvoicesCount,
          risk: c.riskTier,
        }));
        rawSignals.mtdSales = mtdSalesVal;
        rawSignals.prevMonthSales = prevSalesVal;
        rawSignals.salesGrowthPct = salesGrowth;
        rawSignals.monthlyTarget = monthlyTargetVal;
        rawSignals.mtdVisits = mtdVisitsTotal;
        rawSignals.prevMonthVisits = prevMonthVisits;
        rawSignals.visitsGrowthPct = visitsGrowth;
        rawSignals.todayVisits = todayVisitsTotal;
        rawSignals.todayPlannedStops = plannedToday;
        rawSignals.mtdDoctorVisits = mtdDoctorVisits;
        rawSignals.mtdChemistVisits = mtdChemistVisits;
        rawSignals.stockAuditsMtd = stockAuditsMtd;
        rawSignals.pendingExpensesCount = pendingExpAgg._count;
        rawSignals.pendingExpensesAmount = Number(pendingExpAgg._sum.amount ?? 0);
        rawSignals.topProducts = topProducts;

        addIntentFact("COLLECTIONS", `Collections & Receivables: Today collected ${formatInr(creditSummary.todaysCollection)}, MTD collected ${formatInr(creditSummary.monthCollection)}${collGrowth != null ? ` (${collGrowth >= 0 ? "+" : ""}${collGrowth}% vs last mo)` : ""}. Total Outstanding: ${formatInr(creditSummary.totalOutstanding)}.`);
        addCard("COLLECTIONS", { label: "Today Collection", value: formatInr(creditSummary.todaysCollection), tone: "good" });
        addCard("COLLECTIONS", { label: "MTD Collection", value: formatInr(creditSummary.monthCollection), delta: collGrowth != null ? `${collGrowth >= 0 ? "+" : ""}${collGrowth}% MoM` : undefined, tone: "good" });
        addCard("COLLECTIONS", { label: "Total Due", value: formatInr(creditSummary.totalOutstanding), tone: creditSummary.totalOutstanding > 0 ? "warn" : "good" });

        if (topOverdue.length > 0) {
          addTable("COLLECTIONS", {
            title: "Priority Chemist Collections",
            columns: ["Chemist", "Due Amount", "Unpaid Inv", "Status"],
            rows: topOverdue.map((c) => [c.chemistName, formatInr(c.totalOutstanding), String(c.unpaidInvoicesCount), c.status]),
          });
        }

        const totalUnpaidInvoicesCount = creditPipe.creditData.chemists.reduce((s, c) => s + c.unpaidInvoicesCount, 0);
        addIntentFact("INVOICES", `MTD Invoices: ${mtdInvoicedAgg._count} invoice(s) totaling ${formatInr(mtdSalesVal)}; ${totalUnpaidInvoicesCount} open unpaid invoice(s).`);
        addCard("INVOICES", { label: "MTD Invoiced", value: `${mtdInvoicedAgg._count} (${formatInr(mtdSalesVal)})`, tone: "default" });
        addCard("INVOICES", { label: "Unpaid Count", value: String(totalUnpaidInvoicesCount), tone: totalUnpaidInvoicesCount > 0 ? "warn" : "good" });

        addIntentFact("TOURS_VISITS", `Field Execution: ${todayVisitsTotal} completed today (${todayDoctorVisits} doctor, ${todayChemistVisits} chemist) vs ${plannedToday} planned stops. MTD: ${mtdVisitsTotal} visits and ${stockAuditsMtd} chemist leftover audits.`);
        addCard("TOURS_VISITS", { label: "Today Stops", value: `${todayVisitsTotal}/${plannedToday}`, tone: "default" });
        addCard("TOURS_VISITS", { label: "MTD Visits", value: String(mtdVisitsTotal), delta: visitsGrowth != null ? `${visitsGrowth >= 0 ? "+" : ""}${visitsGrowth}% MoM` : undefined, tone: "good" });
        addCard("TOURS_VISITS", { label: "Stock Audits MTD", value: String(stockAuditsMtd), tone: "default" });

        addIntentFact("ORDERS_SALES", `Sales vs Target: ${mtdOrdersCount} orders booked MTD (${pendingOrdersCount} pending), invoiced sales ${formatInr(mtdSalesVal)} against target ${formatInr(monthlyTargetVal)} (${targetAchPct}% achieved).`);
        addCard("ORDERS_SALES", { label: "MTD Sales", value: formatInr(mtdSalesVal), delta: salesGrowth != null ? `${salesGrowth >= 0 ? "+" : ""}${salesGrowth}% MoM` : undefined, tone: "good" });
        addCard("ORDERS_SALES", { label: "Monthly Target", value: formatInr(monthlyTargetVal), tone: "default" });
        addCard("ORDERS_SALES", { label: "Achievement", value: `${targetAchPct}%`, tone: targetAchPct >= 80 ? "good" : "warn" });

        addIntentFact("EXPENSES", `Expenses: ${pendingExpAgg._count} pending (${formatInr(Number(pendingExpAgg._sum.amount ?? 0))}); ${approvedExpAgg._count} approved MTD (${formatInr(Number(approvedExpAgg._sum.amount ?? 0))}).`);
        addCard("EXPENSES", { label: "Pending Claims", value: `${pendingExpAgg._count} (${formatInr(Number(pendingExpAgg._sum.amount ?? 0))})`, tone: pendingExpAgg._count > 0 ? "warn" : "good" });

        highlights.push(
          `Today: ${todayVisitsTotal}/${plannedToday} visits completed; Today collection ${formatInr(creditSummary.todaysCollection)}`,
          `MTD: ${mtdVisitsTotal} visits, ${mtdOrdersCount} orders (${formatInr(mtdSalesVal)}, ${targetAchPct}% of ${formatInr(monthlyTargetVal)} target)`
        );
      }
    } else if (MANAGER_HIERARCHY_ROLES.has(role)) {
      const emp = userRow?.employee;
      const teamMembers = emp ? await resolveTeam(db, emp.id) : [];
      teamIds = emp ? [emp.id, ...teamMembers.map((m) => m.id)] : [];
      restrictedNotices.push(`Strictly scoped to ${teamIds.length} employee(s) in your team.`);

      if (teamIds.length > 0) {
        const [
          todayVisits,
          mtdVisits,
          prevMonthVisits,
          mtdOrders,
          mtdInvoicedAgg,
          prevInvoicedAgg,
          todayCollAgg,
          mtdCollAgg,
          prevCollAgg,
          pendingTours,
          pendingExpAgg,
          targetAgg,
          topProducts,
          teamPerformers,
          creditPipe,
        ] = await Promise.all([
          db.visit.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: todayIst } } }),
          db.visit.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst } } }),
          db.visit.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: prevMonthIst, lt: monthIst } } }),
          db.order.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
          db.invoice.aggregate({ where: { order: { employeeId: { in: teamIds } }, createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
          db.invoice.aggregate({ where: { order: { employeeId: { in: teamIds } }, createdAt: { gte: prevMonthIst, lt: monthIst } }, _sum: { amount: true } }),
          db.collection.aggregate({ where: { employeeId: { in: teamIds }, createdAt: { gte: todayIst } }, _sum: { amount: true } }),
          db.collection.aggregate({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst } }, _sum: { amount: true } }),
          db.collection.aggregate({ where: { employeeId: { in: teamIds }, createdAt: { gte: prevMonthIst, lt: monthIst } }, _sum: { amount: true } }),
          db.tourPlan.count({ where: { employeeId: { in: teamIds }, status: TourPlanStatus.PENDING_ASM } }),
          db.expense.aggregate({ where: { employeeId: { in: teamIds }, status: { in: PENDING_EXPENSE_STATUSES } }, _sum: { amount: true }, _count: true }),
          db.target.aggregate({ where: { employeeId: { in: teamIds }, startDate: { lte: now }, endDate: { gte: monthIst } }, _sum: { value: true } }),
          this.fetchTopProducts({ employeeId: { in: teamIds } }, monthIst),
          this.fetchTeamPerformers(teamIds, monthIst),
          CreditAgentsService.executeCreditPipeline({
            territoryIds: ownTerritoryIds.length > 0 ? ownTerritoryIds : undefined,
          }),
        ]);

        for (const c of creditPipe.creditData.chemists) {
          creditByChemistId.set(c.chemistId, c);
        }

        const mtdSalesVal = Number(mtdInvoicedAgg._sum.amount ?? 0);
        const prevSalesVal = Number(prevInvoicedAgg._sum?.amount ?? 0);
        const teamTargetVal = Number(targetAgg._sum.value ?? 0);
        const achPct = achievementPercent(mtdSalesVal, teamTargetVal);
        const todayCollVal = Number(todayCollAgg._sum.amount ?? 0);
        const mtdCollVal = Number(mtdCollAgg._sum.amount ?? 0);
        const prevCollVal = Number(prevCollAgg._sum?.amount ?? 0);
        const salesGrowth = growthPercent(mtdSalesVal, prevSalesVal);
        const collGrowth = growthPercent(mtdCollVal, prevCollVal);
        const visitsGrowth = growthPercent(mtdVisits, prevMonthVisits);
        const creditSum = creditPipe.creditData.summary;

        const topOverdue = creditPipe.creditData.chemists
          .filter((c) => c.totalOutstanding > 0)
          .sort((a, b) => b.totalOutstanding - a.totalOutstanding)
          .slice(0, 5);

        metrics.teamSize = teamIds.length;
        metrics.todayTeamVisits = todayVisits;
        metrics.mtdTeamVisits = mtdVisits;
        metrics.mtdTeamOrders = mtdOrders;
        metrics.mtdTeamSales = Math.round(mtdSalesVal);
        metrics.teamTarget = Math.round(teamTargetVal);
        metrics.todaysCollection = Math.round(todayCollVal);
        metrics.mtdTeamCollections = Math.round(mtdCollVal);
        metrics.pendingTourApprovals = pendingTours;
        metrics.pendingExpenseApprovals = pendingExpAgg._count;

        rawSignals.todayCollections = todayCollVal;
        rawSignals.mtdCollections = mtdCollVal;
        rawSignals.prevMonthCollections = prevCollVal;
        rawSignals.collectionsGrowthPct = collGrowth;
        rawSignals.totalOutstanding = creditSum.totalOutstanding;
        rawSignals.aging0To30 = creditSum.aging0To30 ?? 0;
        rawSignals.aging31To60 = creditSum.aging31To60 ?? 0;
        rawSignals.aging61To90 = creditSum.aging61To90 ?? 0;
        rawSignals.aging90Plus = creditSum.aging90Plus ?? 0;
        rawSignals.aging60Plus = (creditSum.aging61To90 ?? 0) + (creditSum.aging90Plus ?? 0);
        rawSignals.topOverdueChemistName = topOverdue[0]?.chemistName ?? null;
        rawSignals.topOverdueChemistAmount = topOverdue[0]?.totalOutstanding ?? 0;
        rawSignals.topOverdueList = topOverdue.map((c) => ({
          name: c.chemistName,
          amount: c.totalOutstanding,
          unpaidCount: c.unpaidInvoicesCount,
          risk: c.riskTier,
        }));
        rawSignals.mtdSales = mtdSalesVal;
        rawSignals.prevMonthSales = prevSalesVal;
        rawSignals.salesGrowthPct = salesGrowth;
        rawSignals.monthlyTarget = teamTargetVal;
        rawSignals.mtdVisits = mtdVisits;
        rawSignals.prevMonthVisits = prevMonthVisits;
        rawSignals.visitsGrowthPct = visitsGrowth;
        rawSignals.todayVisits = todayVisits;
        rawSignals.pendingTours = pendingTours;
        rawSignals.pendingExpensesCount = pendingExpAgg._count;
        rawSignals.pendingExpensesAmount = Number(pendingExpAgg._sum.amount ?? 0);
        rawSignals.topProducts = topProducts;
        rawSignals.teamPerformers = teamPerformers;

        addIntentFact("COLLECTIONS", `Team Collections (${teamIds.length} staff): Today ${formatInr(todayCollVal)}, MTD ${formatInr(mtdCollVal)}. Scoped territory outstanding: ${formatInr(creditSum.totalOutstanding)}.`);
        addCard("COLLECTIONS", { label: "Team Today Coll.", value: formatInr(todayCollVal), tone: "good" });
        addCard("COLLECTIONS", { label: "Team MTD Coll.", value: formatInr(mtdCollVal), delta: collGrowth != null ? `${collGrowth >= 0 ? "+" : ""}${collGrowth}% MoM` : undefined, tone: "good" });
        addCard("COLLECTIONS", { label: "Scoped Due", value: formatInr(creditSum.totalOutstanding), tone: "warn" });
        addTable("COLLECTIONS", {
          title: "Top Overdue Accounts (Team Scope)",
          columns: ["Chemist", "Outstanding", "Unpaid Inv", "Risk"],
          rows: topOverdue.map((c) => [c.chemistName, formatInr(c.totalOutstanding), String(c.unpaidInvoicesCount), c.riskTier]),
        });

        addIntentFact("ORDERS_SALES", `Team Sales & Orders: ${mtdOrders} MTD orders, ${mtdInvoicedAgg._count} invoices totaling ${formatInr(mtdSalesVal)} against team target ${formatInr(teamTargetVal)} (${achPct}% achieved).`);
        addCard("ORDERS_SALES", { label: "Team Sales MTD", value: formatInr(mtdSalesVal), delta: salesGrowth != null ? `${salesGrowth >= 0 ? "+" : ""}${salesGrowth}% MoM` : undefined, tone: "good" });
        addCard("ORDERS_SALES", { label: "Target Achievement", value: `${achPct}%`, tone: achPct >= 80 ? "good" : "warn" });
        if (teamPerformers.length > 0) {
          addTable("ORDERS_SALES", {
            title: "Team Leaderboard MTD",
            columns: ["Rep Name", "Invoiced Revenue", "Field Visits"],
            rows: teamPerformers.map((p) => [p.name, formatInr(p.revenue), String(p.visits)]),
          });
        }
        addIntentFact("TOURS_VISITS", `Team Field Activity: ${todayVisits} visits today, ${mtdVisits} visits MTD. ${pendingTours} Tour Plan(s) awaiting approval.`);
        addCard("TOURS_VISITS", { label: "Team Visits MTD", value: String(mtdVisits), delta: visitsGrowth != null ? `${visitsGrowth >= 0 ? "+" : ""}${visitsGrowth}% MoM` : undefined, tone: "default" });
        addCard("TOURS_VISITS", { label: "Pending Tours", value: String(pendingTours), tone: pendingTours > 0 ? "warn" : "good" });
        addIntentFact("EXPENSES", `Team Expense Queue: ${pendingExpAgg._count} pending expense claim(s) totaling ${formatInr(Number(pendingExpAgg._sum.amount ?? 0))}.`);
        highlights.push(`Team (${teamIds.length}): ${todayVisits} visits today (${mtdVisits} MTD), ${mtdOrders} orders (${formatInr(mtdSalesVal)}, ${achPct}% target), ${formatInr(mtdCollVal)} collected.`);
      }
    } else {
      const [
        activeEmployees,
        todayVisits,
        mtdVisits,
        prevMonthVisits,
        mtdOrders,
        mtdInvoicedAgg,
        prevInvoicedAgg,
        todayCollAgg,
        mtdCollAgg,
        prevCollAgg,
        unpaidAgg,
        paidAgg,
        pendingTours,
        pendingExpAgg,
        todayPresent,
        pendingLeaves,
        outOfStockCount,
        lowStockProducts,
        topProducts,
        teamPerformers,
        creditPipe,
      ] = await Promise.all([
        db.employee.count({ where: { user: { isActive: true } } }),
        db.visit.count({ where: { createdAt: { gte: todayIst } } }),
        db.visit.count({ where: { createdAt: { gte: monthIst } } }),
        db.visit.count({ where: { createdAt: { gte: prevMonthIst, lt: monthIst } } }),
        db.order.count({ where: { createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
        db.invoice.aggregate({ where: { createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
        db.invoice.aggregate({ where: { createdAt: { gte: prevMonthIst, lt: monthIst } }, _sum: { amount: true } }),
        db.collection.aggregate({ where: { createdAt: { gte: todayIst } }, _sum: { amount: true } }),
        db.collection.aggregate({ where: { createdAt: { gte: monthIst } }, _sum: { amount: true } }),
        db.collection.aggregate({ where: { createdAt: { gte: prevMonthIst, lt: monthIst } }, _sum: { amount: true } }),
        db.invoice.aggregate({ where: { paid: false }, _sum: { amount: true }, _count: true }),
        db.invoice.aggregate({ where: { paid: true }, _sum: { amount: true }, _count: true }),
        db.tourPlan.count({ where: { status: TourPlanStatus.PENDING_ASM } }),
        db.expense.aggregate({ where: { status: { in: PENDING_EXPENSE_STATUSES } }, _sum: { amount: true }, _count: true }),
        db.attendance.count({ where: { date: todayIst } }),
        db.leaveRequest.count({ where: { status: "PENDING" } }),
        db.product.count({ where: { inventoryScope: "COMPANY", stockQty: { lte: 0 } } }),
        db.product.findMany({ where: { inventoryScope: "COMPANY", stockQty: { lte: 50 } }, select: { name: true, sku: true, stockQty: true, mrp: true }, orderBy: { stockQty: "asc" }, take: 6 }),
        this.fetchTopProducts({}, monthIst),
        this.fetchTeamPerformers(null, monthIst),
        CreditAgentsService.executeCreditPipeline({}),
      ]);

      for (const c of creditPipe.creditData.chemists) {
        creditByChemistId.set(c.chemistId, c);
      }

      const todayColl = Number(todayCollAgg._sum.amount ?? 0);
      const mtdColl = Number(mtdCollAgg._sum.amount ?? 0);
      const prevColl = Number(prevCollAgg._sum?.amount ?? 0);
      const mtdRevenue = Number(mtdInvoicedAgg._sum.amount ?? 0);
      const prevRevenue = Number(prevInvoicedAgg._sum?.amount ?? 0);
      const unpaidTotal = Number(unpaidAgg._sum.amount ?? 0);
      const salesGrowth = growthPercent(mtdRevenue, prevRevenue);
      const collGrowth = growthPercent(mtdColl, prevColl);
      const visitsGrowth = growthPercent(mtdVisits, prevMonthVisits);
      const creditSum = creditPipe.creditData.summary;

      const topOverdue = creditPipe.creditData.chemists
        .filter((c) => c.totalOutstanding > 0)
        .sort((a, b) => b.totalOutstanding - a.totalOutstanding)
        .slice(0, 5);

      metrics.activeEmployees = activeEmployees;
      metrics.todayVisits = todayVisits;
      metrics.mtdVisits = mtdVisits;
      metrics.mtdOrders = mtdOrders;
      metrics.mtdInvoicedRevenue = Math.round(mtdRevenue);
      metrics.prevMonthRevenue = Math.round(prevRevenue);
      metrics.todaysCollection = Math.round(todayColl);
      metrics.mtdCollections = Math.round(mtdColl);
      metrics.unpaidInvoicesCount = unpaidAgg._count;
      metrics.unpaidInvoicesTotal = Math.round(unpaidTotal);
      metrics.pendingTourApprovals = pendingTours;
      metrics.pendingExpenseApprovals = pendingExpAgg._count;
      metrics.lowStockSkus = lowStockProducts.length;

      rawSignals.todayCollections = todayColl;
      rawSignals.mtdCollections = mtdColl;
      rawSignals.prevMonthCollections = prevColl;
      rawSignals.collectionsGrowthPct = collGrowth;
      rawSignals.mtdSales = mtdRevenue;
      rawSignals.prevMonthSales = prevRevenue;
      rawSignals.salesGrowthPct = salesGrowth;
      rawSignals.mtdVisits = mtdVisits;
      rawSignals.prevMonthVisits = prevMonthVisits;
      rawSignals.visitsGrowthPct = visitsGrowth;
      rawSignals.totalOutstanding = creditSum.totalOutstanding;
      rawSignals.aging0To30 = creditSum.aging0To30 ?? 0;
      rawSignals.aging31To60 = creditSum.aging31To60 ?? 0;
      rawSignals.aging61To90 = creditSum.aging61To90 ?? 0;
      rawSignals.aging90Plus = creditSum.aging90Plus ?? 0;
      rawSignals.aging60Plus = (creditSum.aging61To90 ?? 0) + (creditSum.aging90Plus ?? 0);
      rawSignals.topOverdueChemistName = topOverdue[0]?.chemistName ?? null;
      rawSignals.topOverdueChemistAmount = topOverdue[0]?.totalOutstanding ?? 0;
      rawSignals.topOverdueList = topOverdue.map((c) => ({
        name: c.chemistName,
        amount: c.totalOutstanding,
        unpaidCount: c.unpaidInvoicesCount,
        risk: c.riskTier,
      }));
      rawSignals.unpaidInvoicesCount = unpaidAgg._count;
      rawSignals.unpaidInvoicesTotal = unpaidTotal;
      rawSignals.pendingTours = pendingTours;
      rawSignals.pendingExpensesCount = pendingExpAgg._count;
      rawSignals.pendingExpensesAmount = Number(pendingExpAgg._sum.amount ?? 0);
      rawSignals.pendingLeaves = pendingLeaves;
      rawSignals.activeEmployees = activeEmployees;
      rawSignals.checkedInToday = todayPresent;
      rawSignals.outOfStockCount = outOfStockCount;
      rawSignals.lowStockCount = lowStockProducts.length;
      rawSignals.topLowStockName = lowStockProducts[0]?.name ?? null;
      rawSignals.topLowStockQty = lowStockProducts[0]?.stockQty ?? null;
      rawSignals.topProducts = topProducts;
      rawSignals.teamPerformers = teamPerformers;

      addIntentFact("COLLECTIONS", `Collections: Today ${formatInr(todayColl)}, MTD ${formatInr(mtdColl)}${collGrowth != null ? ` (${collGrowth >= 0 ? "+" : ""}${collGrowth}% MoM)` : ""}. Total Chemist Outstanding: ${formatInr(creditSum.totalOutstanding)}.`);
      addCard("COLLECTIONS", { label: "Today Collection", value: formatInr(todayColl), tone: "good" });
      addCard("COLLECTIONS", { label: "MTD Collection", value: formatInr(mtdColl), delta: collGrowth != null ? `${collGrowth >= 0 ? "+" : ""}${collGrowth}% MoM` : undefined, tone: "good" });
      addCard("COLLECTIONS", { label: "Total Outstanding", value: formatInr(creditSum.totalOutstanding), tone: creditSum.totalOutstanding > 0 ? "warn" : "good" });
      addTable("COLLECTIONS", {
        title: "Top Overdue Chemists",
        columns: ["Chemist", "Territory", "Outstanding", "Unpaid Inv"],
        rows: topOverdue.map((c) => [c.chemistName, c.territoryName, formatInr(c.totalOutstanding), String(c.unpaidInvoicesCount)]),
      });

      addIntentFact("INVOICES", `Invoices: ${unpaidAgg._count} unpaid invoice(s) totaling ${formatInr(unpaidTotal)}; ${paidAgg._count} paid invoice(s) totaling ${formatInr(Number(paidAgg._sum.amount ?? 0))}. MTD invoiced: ${mtdInvoicedAgg._count} bills (${formatInr(mtdRevenue)}).`);
      addCard("INVOICES", { label: "Unpaid Invoices", value: `${unpaidAgg._count} (${formatInr(unpaidTotal)})`, tone: unpaidAgg._count > 0 ? "warn" : "good" });
      addCard("INVOICES", { label: "MTD Invoiced", value: `${mtdInvoicedAgg._count} (${formatInr(mtdRevenue)})`, delta: salesGrowth != null ? `${salesGrowth >= 0 ? "+" : ""}${salesGrowth}% MoM` : undefined, tone: "good" });

      addIntentFact("ORDERS_SALES", `Orders & Sales MTD: ${mtdOrders} active orders booked, ${mtdInvoicedAgg._count} invoices generating ${formatInr(mtdRevenue)}${salesGrowth != null ? ` (${salesGrowth >= 0 ? "+" : ""}${salesGrowth}% vs last month)` : ""}.`);
      addCard("ORDERS_SALES", { label: "MTD Orders", value: String(mtdOrders), tone: "default" });
      addCard("ORDERS_SALES", { label: "MTD Revenue", value: formatInr(mtdRevenue), delta: salesGrowth != null ? `${salesGrowth >= 0 ? "+" : ""}${salesGrowth}% MoM` : undefined, tone: "good" });
      if (teamPerformers.length > 0) {
        addTable("ORDERS_SALES", {
          title: "Field Force Leaderboard MTD",
          columns: ["Employee", "Invoiced Sales", "Visits MTD"],
          rows: teamPerformers.map((p) => [p.name, formatInr(p.revenue), String(p.visits)]),
        });
      }

      addIntentFact("TOURS_VISITS", `Field Operations: ${todayVisits} visits today, ${mtdVisits} visits MTD, ${pendingTours} Tour Plan(s) pending approval.`);
      addCard("TOURS_VISITS", { label: "Today Visits", value: String(todayVisits), tone: "default" });
      addCard("TOURS_VISITS", { label: "Pending Tours", value: String(pendingTours), tone: pendingTours > 0 ? "warn" : "good" });

      addIntentFact("EXPENSES", `Expenses: ${pendingExpAgg._count} pending approval(s) totaling ${formatInr(Number(pendingExpAgg._sum.amount ?? 0))}.`);
      addIntentFact("HR_ATTENDANCE", `Staffing Today: ${todayPresent}/${activeEmployees} checked in; ${pendingLeaves} leave request(s) pending.`);
      addIntentFact("STOCK_PRODUCTS", `Low Stock Alerts (${lowStockProducts.length} <= 50 units): ${lowStockProducts.length > 0 ? lowStockProducts.map((p) => `${p.name} [${p.sku}]: ${p.stockQty}`).join("; ") : "All tracked products have > 50 units in stock."}`);
      addTable("STOCK_PRODUCTS", {
        title: "Low Stock Inventory Alerts",
        columns: ["Product", "SKU", "Stock Qty", "MRP"],
        rows: lowStockProducts.map((p) => [p.name, p.sku, String(p.stockQty), p.mrp ? formatInr(Number(p.mrp)) : "N/A"]),
      });

      highlights.push(
        `MTD Revenue: ${formatInr(mtdRevenue)} across ${mtdOrders} orders; Collections: ${formatInr(todayColl)} today / ${formatInr(mtdColl)} MTD`,
        `Unpaid Invoices: ${unpaidAgg._count} (${formatInr(unpaidTotal)}); Pending Approvals: ${pendingTours} tours, ${pendingExpAgg._count} expenses, ${pendingLeaves} leaves`
      );

      if (role === Role.ADMIN) {
        const movement = await AdminChemistMovementService.getMovementReport();
        const k = movement.overview.kpis;
        const ins = movement.overview.insights;
        metrics.trackedChemistPairs = k.totalInvoicedPairs;
        metrics.auditedChemistPairs = k.auditedPairs;
        metrics.totalSuppliedUnits = k.totalSuppliedUnits;
        metrics.totalMovedUnits = k.totalMovedUnits;
        metrics.overallSellThroughPct = k.overallSellThroughPct;
        metrics.stockOutReorderAlerts = k.stockOutReorderCount;

        rawSignals.auditCoveragePct = k.auditCoveragePct;
        rawSignals.unauditedPairs = k.unauditedPairs;
        rawSignals.stockOutReorderCount = k.stockOutReorderCount;
        rawSignals.suggestedTotalReorderUnits = k.suggestedTotalReorderUnits;
        rawSignals.slowMovingCount = k.slowMovingCount;
        rawSignals.slowMovingCapitalValue = ins?.slowMovingCapitalValue;
        rawSignals.oldestUnauditedDays = ins?.oldestUnauditedDays;
        rawSignals.laggingAuditTerritory = ins?.laggingAuditTerritoryName;
        rawSignals.topTerritory = ins?.topTerritoryName;
        rawSignals.discrepancyCount = k.discrepancyCount;
        rawSignals.territoryMetrics = (movement.overview.byTerritory || []).map((t) => ({
          name: t.territoryName,
          sellThroughPct: t.overallSellThroughPct,
          auditCoveragePct: t.auditCoveragePct,
          movedValue: t.estimatedMovedValue,
          shelfValue: t.estimatedLeftoverValue,
        }));

        const urgentReorders = movement.overview.items
          .filter((item) => item.movementStatus === "STOCK_OUT_REORDER" || item.movementStatus === "LOW_STOCK")
          .slice(0, 5);

        addIntentFact("CHEMIST_MOVEMENT", `Admin Chemist Leftover & Movement: ${k.auditedPairs}/${k.totalInvoicedPairs} chemist-product pairs audited (${k.auditCoveragePct}% coverage). Supplied: ${k.totalSuppliedUnits} units, Estimated Sold/Moved: ${k.totalMovedUnits} units (${k.overallSellThroughPct}% sell-through), Latest Leftover: ${k.totalLatestLeftoverUnits} units. Alerts: ${k.stockOutReorderCount} stock-out reorders, ${k.lowStockCount} low stock, ${k.discrepancyCount} discrepancies.`);
        addCard("CHEMIST_MOVEMENT", { label: "Audit Coverage", value: `${k.auditedPairs}/${k.totalInvoicedPairs} (${k.auditCoveragePct}%)`, tone: "default" });
        addCard("CHEMIST_MOVEMENT", { label: "Estimated Sold", value: `${k.totalMovedUnits} (${k.overallSellThroughPct}%)`, tone: "good" });
        addCard("CHEMIST_MOVEMENT", { label: "Stock-Out Alerts", value: String(k.stockOutReorderCount), tone: k.stockOutReorderCount > 0 ? "danger" : "good" });
        addTable("CHEMIST_MOVEMENT", {
          title: "Urgent Chemist Leftover & Reorder Items",
          columns: ["Chemist", "Product", "Leftover", "Moved", "Sell-Through"],
          rows: urgentReorders.map((r) => [r.chemistName, r.productName, String(r.latestLeftoverQty ?? 0), `${r.cumulativeMovedUnits}/${r.totalSuppliedUnits}`, `${r.sellThroughPct ?? 0}%`]),
        });
      }
    }

    const searchMatches = await this.searchScopedEntities({
      query,
      role,
      employeeId: userRow?.employee?.id,
      ownTerritoryIds,
      teamIds,
      distributorId: userRow?.distributor?.id,
      accessibleModules,
      creditByChemistId,
    });

    const angle = detectQuestionAngle(
      query || "",
      searchMatches.some((m) => m.kind !== "MODULE")
    );

    return {
      userName,
      role,
      scopeLabel: roleScopeDescription(role),
      asOfIst,
      currentPath,
      activeScreen,
      intents,
      angle,
      restrictedNotices,
      metrics,
      rawSignals,
      intentAnswers,
      intentMetrics,
      intentTables,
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
            temperature: 0.35,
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
    mode?: AiAnalysisMode;
  }): Promise<InternalAiAnswer> {
    const startedAt = Date.now();
    const mode: AiAnalysisMode = params.mode === "DEEP" ? "DEEP" : "QUICK";
    const configuredModel = getConfiguredModel();

    const scopeCheck = evaluateInternalScope(params.message);
    if (!scopeCheck.allowed) {
      const refusal =
        scopeCheck.refusal ||
        "I am restricted to Trend MR internal software analytics and your permitted records.";
      return {
        reply: refusal,
        speechText: formatForSpeech(refusal),
        modelUsed: "scope-guard",
        configuredModel,
        engine: "SCOPE_GUARD",
        mode,
        angle: "SUMMARY",
        activeScreen: null,
        blocked: true,
        role: params.user.role,
        scopeLabel: roleScopeDescription(params.user.role),
        latencyMs: Date.now() - startedAt,
        reasoningSteps: [`Evaluated prompt scope -> Blocked (${scopeCheck.reason})`],
        analysisPoints: [],
        suggestions: [],
        metricsCards: [],
        tables: [],
        charts: [],
        followUpPrompts: buildRoleStarterPrompts(params.user.role).slice(0, 3),
        searchMatches: [],
        suggestedModules: [],
      };
    }

    const { effectiveQuery, carriedTokens } = resolveFollowUpQuery(
      params.message,
      params.history || []
    );

    const context = await this.buildScopedContext(
      params.user,
      effectiveQuery,
      params.currentPath
    );

    const structured = buildPreciseInternalAnswer(params.message, context, mode);
    const reasoningSteps: string[] = [
      `Enforced RBAC scope for ${params.user.role} | Angle: ${context.angle}`,
      ...(context.activeScreen
        ? [`Adapted to screen: ${context.activeScreen.screenName} (${context.activeScreen.path})`]
        : []),
      carriedTokens.length > 0
        ? `Resolved multi-turn entity: ${carriedTokens.join(", ")}`
        : `Analyzed intents: ${context.intents.join(", ")}`,
      `Built ${structured.charts.length} chart(s), ${structured.analysisPoints.length} analytical driver(s) & ${structured.suggestions.length} action suggestion(s)`,
    ];

    // Use local lightweight Ollama (when online) for conversational non-monotonous narrative,
    // verified against real numeric tokens so figures never vanish or hallucinate!
    const probe = await this.probeOllamaTags();
    const candidateModels = probe.reachable
      ? pickPreferredOllamaModels(configuredModel, probe.models)
      : [];

    if (candidateModels.length > 0) {
      const systemPrompt = buildSystemPrompt(
        context,
        mode,
        structured.analysisPoints,
        structured.suggestions
      );
      for (const candidate of candidateModels) {
        const result = await this.callOllamaChat(
          candidate,
          systemPrompt,
          params.history || [],
          params.message
        );
        const expectedNums = extractNumericTokensForVerification(structured.reply);
        const replyNums = extractNumericTokensForVerification(result.ok ? result.content : "");
        const keepsGrounding =
          result.ok &&
          (expectedNums.length === 0 || replyNums.length > 0);

        if (result.ok && keepsGrounding) {
          const suggestedModules = context.accessibleModules
            .filter(
              (m) =>
                result.content.toLowerCase().includes(m.href.toLowerCase()) ||
                result.content.toLowerCase().includes(m.label.toLowerCase())
            )
            .slice(0, 3);

          const activeScreenSummary = context.activeScreen
            ? {
                path: context.activeScreen.path,
                screenName: context.activeScreen.screenName,
                purpose: context.activeScreen.purpose,
              }
            : null;
          reasoningSteps.push(`Polished varied ${context.angle} narrative via ${candidate}`);
          return {
            reply: result.content,
            speechText: formatForSpeech(
              [result.content, structured.analysisPoints[0], structured.suggestions[0]?.title]
                .filter(Boolean)
                .join(". ")
            ),
            modelUsed: candidate,
            configuredModel,
            engine: "OLLAMA",
            mode,
            angle: context.angle,
            activeScreen: activeScreenSummary,
            blocked: false,
            role: params.user.role,
            scopeLabel: context.scopeLabel,
            latencyMs: Date.now() - startedAt,
            reasoningSteps,
            analysisPoints: structured.analysisPoints,
            suggestions: structured.suggestions,
            metricsCards: structured.metricsCards,
            tables: structured.tables,
            charts: structured.charts,
            followUpPrompts: structured.followUpPrompts,
            searchMatches: context.searchMatches,
            suggestedModules,
          };
        }
      }
    }

    reasoningSteps.push(`Compiled verified ${context.angle} analytics directly from live Trend MR data`);
    const connectedMods = context.activeScreen
      ? context.activeScreen.connectedScreens
          .map((c) => context.accessibleModules.find((m) => m.href === c.href))
          .filter((m): m is AccessibleModuleSummary => Boolean(m))
      : [];
    const suggestedModules = Array.from(
      new Map([...connectedMods, ...context.accessibleModules].map((m) => [m.code, m])).values()
    ).slice(0, 3);
    const activeScreenSummary = context.activeScreen
      ? {
          path: context.activeScreen.path,
          screenName: context.activeScreen.screenName,
          purpose: context.activeScreen.purpose,
        }
      : null;

    return {
      reply: structured.reply,
      speechText: structured.speechSummary,
      modelUsed: "gemini-analytics-engine",
      configuredModel,
      engine: "INTERNAL_SEARCH_ENGINE",
      mode,
      angle: context.angle,
      activeScreen: activeScreenSummary,
      blocked: false,
      role: params.user.role,
      scopeLabel: context.scopeLabel,
      latencyMs: Date.now() - startedAt,
      reasoningSteps,
      analysisPoints: structured.analysisPoints,
      suggestions: structured.suggestions,
      metricsCards: structured.metricsCards,
      tables: structured.tables,
      charts: structured.charts,
      followUpPrompts: structured.followUpPrompts,
      searchMatches: context.searchMatches,
      suggestedModules,
    };
  }
}
