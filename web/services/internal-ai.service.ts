import { ExpenseStatus, OrderStatus, Role, TourPlanStatus } from "@prisma/client";
import { db } from "@/lib/db";
import { startOfIstDay, startOfIstMonth } from "@/lib/date";
import { achievementPercent, resolveTeam } from "@/lib/hierarchy";
import { ModulesService } from "@/services/modules.service";
import { CreditAgentsService, type ChemistAgingBreakdown } from "@/services/credit-agents.service";
import { AdminChemistMovementService } from "@/services/admin-chemist-movement.service";
import {
  buildPreciseInternalAnswer,
  buildRoleStarterPrompts,
  buildSystemPrompt,
  classifyQuestionIntents,
  DEFAULT_OLLAMA_MODEL,
  evaluateInternalScope,
  extractSearchTokens,
  formatForSpeech,
  normalizeModelName,
  pickPreferredOllamaModels,
  resolveFollowUpQuery,
  roleScopeDescription,
  type AccessibleModuleSummary,
  type AiAnalysisMode,
  type AiInsightMetric,
  type AiSearchMatch,
  type AiStructuredTable,
  type AiSuggestion,
  type InternalAnalyticsSignals,
  type InternalContextSnapshot,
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
}

export interface InternalAiAnswer {
  reply: string;
  speechText: string;
  modelUsed: string;
  configuredModel: string;
  engine: "OLLAMA" | "INTERNAL_SEARCH_ENGINE" | "SCOPE_GUARD";
  mode: AiAnalysisMode;
  blocked: boolean;
  role: Role;
  scopeLabel: string;
  latencyMs: number;
  reasoningSteps: string[];
  analysisPoints: string[];
  suggestions: AiSuggestion[];
  metricsCards: AiInsightMetric[];
  tables: AiStructuredTable[];
  followUpPrompts: string[];
  searchMatches: AiSearchMatch[];
  suggestedModules: AccessibleModuleSummary[];
}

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

function hasAnyNumericToken(text: string): boolean {
  return /\d/.test(text);
}

function getIstMonthCalendarStats(now: Date = new Date()): {
  daysElapsedInMonth: number;
  daysRemainingInMonth: number;
  daysInMonth: number;
} {
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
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
        ? `Gemini-style Trend MR AI active (${activeCandidateModel} + live DB analysis).`
        : "Gemini-style Trend MR AI active (live DB search, risk analysis & suggestions).";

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
        stockQty: true,
        mrp: true,
        pts: true,
      },
      take: 4,
    });
    for (const prod of products) {
      const mrpText = prod.mrp ? `MRP ${formatInr(Number(prod.mrp))}` : "MRP N/A";
      const ptsText = role !== Role.DOCTOR && prod.pts ? `, PTS ${formatInr(Number(prod.pts))}` : "";
      matches.push({
        kind: "PRODUCT",
        title: prod.name,
        subtitle: `SKU ${prod.sku} • ${mrpText}`,
        href: role === Role.WAREHOUSE || role === Role.ADMIN ? "/inventory" : "/orders",
        badge: `Stock: ${prod.stockQty}`,
        precisionSummary: `SKU ${prod.sku} | Stock Qty: ${prod.stockQty} units | ${mrpText}${ptsText}`,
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
    const now = new Date();
    const cal = getIstMonthCalendarStats(now);
    const asOfIst = now.toLocaleString("en-IN", { timeZone: "Asia/Kolkata" });
    const intents = classifyQuestionIntents(query || "");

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
    const rawSignals: InternalAnalyticsSignals = {
      ...cal,
    };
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
    const ownTerritoryIds = userRow?.employee?.territories.map((t) => t.id) || [];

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
        const [totalOrders, pendingOrders, deliveredOrders, invoices] = await Promise.all([
          db.order.count({ where: { distributorId: dist.id, status: { not: OrderStatus.CANCELLED } } }),
          db.order.count({ where: { distributorId: dist.id, status: OrderStatus.PENDING } }),
          db.order.count({ where: { distributorId: dist.id, status: OrderStatus.DELIVERED } }),
          db.invoice.findMany({
            where: { order: { distributorId: dist.id } },
            select: { invoiceNo: true, amount: true, paid: true, createdAt: true },
            orderBy: { createdAt: "desc" },
            take: 50,
          }),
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

        addIntentFact(
          "INVOICES",
          `${dist.name}: ${unpaidInvoices.length} unpaid invoice(s) totaling ${formatInr(unpaidTotal)} out of ${invoices.length} invoices (${formatInr(totalInvoiced)} billed).`
        );
        addCard("INVOICES", { label: "Unpaid Invoices", value: `${unpaidInvoices.length} (${formatInr(unpaidTotal)})`, tone: unpaidInvoices.length > 0 ? "warn" : "good" });
        addCard("INVOICES", { label: "Total Billed", value: formatInr(totalInvoiced), tone: "default" });
        addTable("INVOICES", {
          title: "Open / Recent Invoices",
          columns: ["Invoice No", "Amount", "Status", "Date"],
          rows: invoices.slice(0, 5).map((inv) => [
            inv.invoiceNo,
            formatInr(Number(inv.amount)),
            inv.paid ? "PAID" : "UNPAID",
            inv.createdAt.toLocaleDateString("en-IN"),
          ]),
        });

        addIntentFact(
          "COLLECTIONS",
          `Total unpaid due: ${formatInr(unpaidTotal)}. Configured Credit Limit: ${creditLimit != null ? formatInr(creditLimit) : "Not Set"}.`
        );
        addCard("COLLECTIONS", { label: "Unpaid Balance", value: formatInr(unpaidTotal), tone: unpaidTotal > 0 ? "warn" : "good" });
        addCard("COLLECTIONS", { label: "Credit Limit", value: creditLimit != null ? formatInr(creditLimit) : "N/A", tone: "default" });
        addIntentFact(
          "ORDERS_SALES",
          `Orders summary: ${totalOrders} total active orders (${pendingOrders} pending, ${deliveredOrders} delivered); total billed ${formatInr(totalInvoiced)}.`
        );
        highlights.push(
          `${dist.name} (${dist.territory.name}): ${totalOrders} active orders, ${unpaidInvoices.length} unpaid invoices totaling ${formatInr(unpaidTotal)}`
        );
      } else {
        restrictedNotices.push("No distributor profile linked to this account.");
      }
    } else if (role === Role.DOCTOR) {
      const doc = userRow?.doctor;
      if (doc) {
        const [mtdVisits, totalVisits, latestVisit] = await Promise.all([
          db.visit.count({ where: { doctorId: doc.id, createdAt: { gte: monthIst } } }),
          db.visit.count({ where: { doctorId: doc.id } }),
          db.visit.findFirst({
            where: { doctorId: doc.id },
            orderBy: { createdAt: "desc" },
            select: { createdAt: true, purpose: true },
          }),
        ]);

        metrics.doctorName = doc.fullName;
        metrics.specialty = doc.primarySpecialty;
        metrics.territory = doc.territory.name;
        metrics.mtdMrVisits = mtdVisits;
        metrics.totalMrVisits = totalVisits;

        addIntentFact(
          "TOURS_VISITS",
          `${doc.fullName} (${doc.primarySpecialty}, ${doc.territory.name}): ${mtdVisits} MR visit(s) this month and ${totalVisits} total visits recorded.${latestVisit ? ` Last visit: ${latestVisit.createdAt.toLocaleDateString("en-IN")} (${latestVisit.purpose}).` : ""}`
        );
        addCard("TOURS_VISITS", { label: "MTD Visits", value: String(mtdVisits), tone: "good" });
        addCard("TOURS_VISITS", { label: "Lifetime Visits", value: String(totalVisits), tone: "default" });
        highlights.push(`${doc.fullName}: ${mtdVisits} MR visit(s) this month (${totalVisits} lifetime)`);
      } else {
        restrictedNotices.push("No doctor profile linked to this account.");
      }
    } else if (role === Role.WAREHOUSE) {
      const [totalProducts, outOfStock, lowStockProducts, pendingOrders, confirmedOrders, shippedOrders, deliveredOrders] =
        await Promise.all([
          db.product.count(),
          db.product.count({ where: { stockQty: { lte: 0 } } }),
          db.product.findMany({
            where: { stockQty: { lte: 50 } },
            select: { name: true, sku: true, stockQty: true, mrp: true },
            orderBy: { stockQty: "asc" },
            take: 8,
          }),
          db.order.count({ where: { status: OrderStatus.PENDING } }),
          db.order.count({ where: { status: OrderStatus.CONFIRMED } }),
          db.order.count({ where: { status: OrderStatus.SHIPPED } }),
          db.order.count({ where: { status: OrderStatus.DELIVERED } }),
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

      addIntentFact(
        "STOCK_PRODUCTS",
        `Inventory: ${totalProducts} total SKUs, ${outOfStock} out-of-stock (0 units), ${lowStockProducts.length} low-stock (<= 50 units).`
      );
      addCard("STOCK_PRODUCTS", { label: "Total SKUs", value: String(totalProducts), tone: "default" });
      addCard("STOCK_PRODUCTS", { label: "Out of Stock", value: String(outOfStock), tone: outOfStock > 0 ? "danger" : "good" });
      addCard("STOCK_PRODUCTS", { label: "Low Stock (<=50)", value: String(lowStockProducts.length), tone: lowStockProducts.length > 0 ? "warn" : "good" });
      addTable("STOCK_PRODUCTS", {
        title: "Lowest Stock SKUs",
        columns: ["Product", "SKU", "Stock Qty", "MRP"],
        rows: lowStockProducts.slice(0, 6).map((p) => [
          p.name,
          p.sku,
          String(p.stockQty),
          p.mrp ? formatInr(Number(p.mrp)) : "N/A",
        ]),
      });
      addIntentFact(
        "ORDERS_SALES",
        `Dispatch Queue: ${pendingOrders} pending, ${confirmedOrders} confirmed, ${shippedOrders} shipped, ${deliveredOrders} delivered orders.`
      );
      addCard("ORDERS_SALES", { label: "Confirmed/Shipped", value: String(confirmedOrders + shippedOrders), tone: "default" });
      highlights.push(
        `Warehouse: ${totalProducts} SKUs (${outOfStock} out of stock, ${lowStockProducts.length} <= 50 units); ${confirmedOrders + shippedOrders} confirmed/shipped orders.`
      );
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

      addIntentFact(
        "HR_ATTENDANCE",
        `Attendance Today: ${todayPresent} of ${activeEmployees} active employees checked in (${presentPct}%). Pending Leave Requests: ${pendingLeaves} (${approvedLeavesMtd} approved this month).`
      );
      addCard("HR_ATTENDANCE", { label: "Checked In Today", value: `${todayPresent}/${activeEmployees}`, tone: "good" });
      addCard("HR_ATTENDANCE", { label: "Attendance Rate", value: `${presentPct}%`, tone: presentPct >= 75 ? "good" : "warn" });
      addCard("HR_ATTENDANCE", { label: "Pending Leaves", value: String(pendingLeaves), tone: pendingLeaves > 0 ? "warn" : "good" });
      highlights.push(
        `HR Today: ${todayPresent}/${activeEmployees} active staff punched in (${presentPct}%), ${pendingLeaves} pending leave request(s)`
      );
    } else if (role === Role.MR) {
      const emp = userRow?.employee;
      if (emp) {
        const [
          todayDoctorVisits,
          todayChemistVisits,
          mtdDoctorVisits,
          mtdChemistVisits,
          plannedToday,
          mtdOrdersCount,
          pendingOrdersCount,
          mtdInvoicedAgg,
          pendingExpAgg,
          approvedExpAgg,
          targetAgg,
          stockAuditsMtd,
          creditPipe,
        ] = await Promise.all([
          db.visit.count({ where: { employeeId: emp.id, doctorId: { not: null }, createdAt: { gte: todayIst } } }),
          db.visit.count({ where: { employeeId: emp.id, chemistId: { not: null }, createdAt: { gte: todayIst } } }),
          db.visit.count({ where: { employeeId: emp.id, doctorId: { not: null }, createdAt: { gte: monthIst } } }),
          db.visit.count({ where: { employeeId: emp.id, chemistId: { not: null }, createdAt: { gte: monthIst } } }),
          db.tourPlanDay.count({ where: { tourPlan: { employeeId: emp.id }, date: todayIst } }),
          db.order.count({ where: { employeeId: emp.id, createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
          db.order.count({ where: { employeeId: emp.id, status: OrderStatus.PENDING } }),
          db.invoice.aggregate({ where: { order: { employeeId: emp.id }, createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
          db.expense.aggregate({ where: { employeeId: emp.id, status: { in: PENDING_EXPENSE_STATUSES } }, _sum: { amount: true }, _count: true }),
          db.expense.aggregate({ where: { employeeId: emp.id, status: ExpenseStatus.APPROVED, createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
          db.target.aggregate({ where: { employeeId: emp.id, startDate: { lte: now }, endDate: { gte: monthIst } }, _sum: { value: true } }),
          db.chemistStockAudit.count({ where: { employeeId: emp.id, recordedAt: { gte: monthIst } } }),
          CreditAgentsService.executeCreditPipeline({ employeeId: emp.id }),
        ]);

        for (const c of creditPipe.creditData.chemists) {
          creditByChemistId.set(c.chemistId, c);
        }

        const todayVisitsTotal = todayDoctorVisits + todayChemistVisits;
        const mtdVisitsTotal = mtdDoctorVisits + mtdChemistVisits;
        const creditSummary = creditPipe.creditData.summary;
        const mtdSalesVal = Number(mtdInvoicedAgg._sum.amount ?? 0);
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
        metrics.monthlyTarget = Math.round(monthlyTargetVal);
        metrics.todaysCollection = Math.round(creditSummary.todaysCollection);
        metrics.mtdCollections = Math.round(creditSummary.monthCollection);
        metrics.totalOutstanding = Math.round(creditSummary.totalOutstanding);
        metrics.pendingExpenses = pendingExpAgg._count;

        rawSignals.todayCollections = creditSummary.todaysCollection;
        rawSignals.mtdCollections = creditSummary.monthCollection;
        rawSignals.totalOutstanding = creditSummary.totalOutstanding;
        rawSignals.aging60Plus = (creditSummary.aging61To90 ?? 0) + (creditSummary.aging90Plus ?? 0);
        rawSignals.topOverdueChemistName = topOverdue[0]?.chemistName ?? null;
        rawSignals.topOverdueChemistAmount = topOverdue[0]?.totalOutstanding ?? 0;
        rawSignals.mtdSales = mtdSalesVal;
        rawSignals.monthlyTarget = monthlyTargetVal;
        rawSignals.todayVisits = todayVisitsTotal;
        rawSignals.todayPlannedStops = plannedToday;
        rawSignals.mtdDoctorVisits = mtdDoctorVisits;
        rawSignals.mtdChemistVisits = mtdChemistVisits;
        rawSignals.stockAuditsMtd = stockAuditsMtd;
        rawSignals.pendingExpensesCount = pendingExpAgg._count;
        rawSignals.pendingExpensesAmount = Number(pendingExpAgg._sum.amount ?? 0);

        addIntentFact(
          "COLLECTIONS",
          `Collections & Receivables: Today collected ${formatInr(creditSummary.todaysCollection)}, MTD collected ${formatInr(creditSummary.monthCollection)}. Total Outstanding: ${formatInr(creditSummary.totalOutstanding)} (0-30d: ${formatInr(creditSummary.aging0To30)}, 31-60d: ${formatInr(creditSummary.aging31To60)}, 61-90d: ${formatInr(creditSummary.aging61To90)}, 90+d: ${formatInr(creditSummary.aging90Plus)}).`
        );
        addCard("COLLECTIONS", { label: "Today Collection", value: formatInr(creditSummary.todaysCollection), tone: "good" });
        addCard("COLLECTIONS", { label: "MTD Collection", value: formatInr(creditSummary.monthCollection), tone: "good" });
        addCard("COLLECTIONS", { label: "Total Due", value: formatInr(creditSummary.totalOutstanding), tone: creditSummary.totalOutstanding > 0 ? "warn" : "good" });

        if (topOverdue.length > 0) {
          addIntentFact(
            "COLLECTIONS",
            `Top overdue chemists: ${topOverdue
              .slice(0, 3)
              .map((c) => `${c.chemistName}: ${formatInr(c.totalOutstanding)} (${c.unpaidInvoicesCount} unpaid inv)`)
              .join("; ")}.`
          );
          addTable("COLLECTIONS", {
            title: "Priority Chemist Collections",
            columns: ["Chemist", "Due Amount", "Unpaid Inv", "Status"],
            rows: topOverdue.map((c) => [
              c.chemistName,
              formatInr(c.totalOutstanding),
              String(c.unpaidInvoicesCount),
              c.status,
            ]),
          });
        }

        const totalUnpaidInvoicesCount = creditPipe.creditData.chemists.reduce((s, c) => s + c.unpaidInvoicesCount, 0);
        addIntentFact(
          "INVOICES",
          `MTD Invoices: ${mtdInvoicedAgg._count} invoice(s) totaling ${formatInr(mtdSalesVal)}; ${totalUnpaidInvoicesCount} open unpaid invoice(s) in your scope.`
        );
        addCard("INVOICES", { label: "MTD Invoiced", value: `${mtdInvoicedAgg._count} (${formatInr(mtdSalesVal)})`, tone: "default" });
        addCard("INVOICES", { label: "Unpaid Count", value: String(totalUnpaidInvoicesCount), tone: totalUnpaidInvoicesCount > 0 ? "warn" : "good" });

        addIntentFact(
          "TOURS_VISITS",
          `Visits & Tours: Today ${todayVisitsTotal} completed (${todayDoctorVisits} doctor, ${todayChemistVisits} chemist) vs ${plannedToday} planned stops. MTD total: ${mtdVisitsTotal} visits (${mtdDoctorVisits} doctor, ${mtdChemistVisits} chemist) and ${stockAuditsMtd} chemist leftover audits.`
        );
        addCard("TOURS_VISITS", { label: "Today Stops", value: `${todayVisitsTotal}/${plannedToday}`, tone: "default" });
        addCard("TOURS_VISITS", { label: "MTD Visits", value: String(mtdVisitsTotal), tone: "good" });
        addCard("TOURS_VISITS", { label: "Stock Audits MTD", value: String(stockAuditsMtd), tone: "default" });

        addIntentFact(
          "ORDERS_SALES",
          `Orders & Target: ${mtdOrdersCount} orders booked MTD (${pendingOrdersCount} pending), invoiced sales ${formatInr(mtdSalesVal)} against active target ${formatInr(monthlyTargetVal)} (${targetAchPct}% achievement).`
        );
        addCard("ORDERS_SALES", { label: "MTD Sales", value: formatInr(mtdSalesVal), tone: "good" });
        addCard("ORDERS_SALES", { label: "Monthly Target", value: formatInr(monthlyTargetVal), tone: "default" });
        addCard("ORDERS_SALES", { label: "Achievement", value: `${targetAchPct}%`, tone: targetAchPct >= 80 ? "good" : "warn" });

        addIntentFact(
          "EXPENSES",
          `Expenses: ${pendingExpAgg._count} pending claim(s) totaling ${formatInr(Number(pendingExpAgg._sum.amount ?? 0))}; ${approvedExpAgg._count} approved MTD totaling ${formatInr(Number(approvedExpAgg._sum.amount ?? 0))}.`
        );
        addCard("EXPENSES", { label: "Pending Claims", value: `${pendingExpAgg._count} (${formatInr(Number(pendingExpAgg._sum.amount ?? 0))})`, tone: pendingExpAgg._count > 0 ? "warn" : "good" });

        highlights.push(
          `Today: ${todayVisitsTotal}/${plannedToday} visits completed; Today collection ${formatInr(creditSummary.todaysCollection)}`,
          `MTD: ${mtdVisitsTotal} visits, ${mtdOrdersCount} orders (${formatInr(mtdSalesVal)}, ${targetAchPct}% of ${formatInr(monthlyTargetVal)} target), ${formatInr(creditSummary.monthCollection)} collected, ${formatInr(creditSummary.totalOutstanding)} due`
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
          mtdOrders,
          mtdInvoicedAgg,
          todayCollAgg,
          mtdCollAgg,
          pendingTours,
          pendingExpAgg,
          targetAgg,
          creditPipe,
        ] = await Promise.all([
          db.visit.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: todayIst } } }),
          db.visit.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst } } }),
          db.order.count({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
          db.invoice.aggregate({ where: { order: { employeeId: { in: teamIds } }, createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
          db.collection.aggregate({ where: { employeeId: { in: teamIds }, createdAt: { gte: todayIst } }, _sum: { amount: true } }),
          db.collection.aggregate({ where: { employeeId: { in: teamIds }, createdAt: { gte: monthIst } }, _sum: { amount: true } }),
          db.tourPlan.count({ where: { employeeId: { in: teamIds }, status: TourPlanStatus.PENDING_ASM } }),
          db.expense.aggregate({ where: { employeeId: { in: teamIds }, status: { in: PENDING_EXPENSE_STATUSES } }, _sum: { amount: true }, _count: true }),
          db.target.aggregate({ where: { employeeId: { in: teamIds }, startDate: { lte: now }, endDate: { gte: monthIst } }, _sum: { value: true } }),
          CreditAgentsService.executeCreditPipeline({
            territoryIds: ownTerritoryIds.length > 0 ? ownTerritoryIds : undefined,
          }),
        ]);

        for (const c of creditPipe.creditData.chemists) {
          creditByChemistId.set(c.chemistId, c);
        }

        const mtdSalesVal = Number(mtdInvoicedAgg._sum.amount ?? 0);
        const teamTargetVal = Number(targetAgg._sum.value ?? 0);
        const achPct = achievementPercent(mtdSalesVal, teamTargetVal);
        const todayCollVal = Number(todayCollAgg._sum.amount ?? 0);
        const mtdCollVal = Number(mtdCollAgg._sum.amount ?? 0);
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
        rawSignals.totalOutstanding = creditSum.totalOutstanding;
        rawSignals.aging60Plus = (creditSum.aging61To90 ?? 0) + (creditSum.aging90Plus ?? 0);
        rawSignals.topOverdueChemistName = topOverdue[0]?.chemistName ?? null;
        rawSignals.topOverdueChemistAmount = topOverdue[0]?.totalOutstanding ?? 0;
        rawSignals.mtdSales = mtdSalesVal;
        rawSignals.monthlyTarget = teamTargetVal;
        rawSignals.todayVisits = todayVisits;
        rawSignals.pendingTours = pendingTours;
        rawSignals.pendingExpensesCount = pendingExpAgg._count;
        rawSignals.pendingExpensesAmount = Number(pendingExpAgg._sum.amount ?? 0);

        addIntentFact(
          "COLLECTIONS",
          `Team Collections (${teamIds.length} staff): Today ${formatInr(todayCollVal)}, MTD ${formatInr(mtdCollVal)}. Scoped territory outstanding: ${formatInr(creditSum.totalOutstanding)}.`
        );
        addCard("COLLECTIONS", { label: "Team Today Coll.", value: formatInr(todayCollVal), tone: "good" });
        addCard("COLLECTIONS", { label: "Team MTD Coll.", value: formatInr(mtdCollVal), tone: "good" });
        addCard("COLLECTIONS", { label: "Scoped Due", value: formatInr(creditSum.totalOutstanding), tone: "warn" });
        addTable("COLLECTIONS", {
          title: "Top Overdue Accounts (Team Scope)",
          columns: ["Chemist", "Outstanding", "Unpaid Inv", "Risk"],
          rows: topOverdue.map((c) => [c.chemistName, formatInr(c.totalOutstanding), String(c.unpaidInvoicesCount), c.riskTier]),
        });

        addIntentFact(
          "ORDERS_SALES",
          `Team Sales & Orders: ${mtdOrders} MTD orders, ${mtdInvoicedAgg._count} invoices totaling ${formatInr(mtdSalesVal)} against team target ${formatInr(teamTargetVal)} (${achPct}% achieved).`
        );
        addCard("ORDERS_SALES", { label: "Team Sales MTD", value: formatInr(mtdSalesVal), tone: "good" });
        addCard("ORDERS_SALES", { label: "Target Achievement", value: `${achPct}%`, tone: achPct >= 80 ? "good" : "warn" });
        addIntentFact(
          "TOURS_VISITS",
          `Team Field Activity: ${todayVisits} visits today, ${mtdVisits} visits MTD. ${pendingTours} Tour Plan(s) awaiting approval.`
        );
        addCard("TOURS_VISITS", { label: "Team Visits MTD", value: String(mtdVisits), tone: "default" });
        addCard("TOURS_VISITS", { label: "Pending Tours", value: String(pendingTours), tone: pendingTours > 0 ? "warn" : "good" });
        addIntentFact(
          "EXPENSES",
          `Team Expense Queue: ${pendingExpAgg._count} pending expense claim(s) totaling ${formatInr(Number(pendingExpAgg._sum.amount ?? 0))}.`
        );
        highlights.push(
          `Team (${teamIds.length}): ${todayVisits} visits today (${mtdVisits} MTD), ${mtdOrders} orders (${formatInr(mtdSalesVal)}, ${achPct}% target), ${formatInr(mtdCollVal)} collected.`
        );
      }
    } else {
      const [
        activeEmployees,
        todayVisits,
        mtdVisits,
        mtdOrders,
        mtdInvoicedAgg,
        todayCollAgg,
        mtdCollAgg,
        unpaidAgg,
        paidAgg,
        pendingTours,
        pendingExpAgg,
        todayPresent,
        pendingLeaves,
        outOfStockCount,
        lowStockProducts,
        creditPipe,
      ] = await Promise.all([
        db.employee.count({ where: { user: { isActive: true } } }),
        db.visit.count({ where: { createdAt: { gte: todayIst } } }),
        db.visit.count({ where: { createdAt: { gte: monthIst } } }),
        db.order.count({ where: { createdAt: { gte: monthIst }, status: { not: OrderStatus.CANCELLED } } }),
        db.invoice.aggregate({ where: { createdAt: { gte: monthIst } }, _sum: { amount: true }, _count: true }),
        db.collection.aggregate({ where: { createdAt: { gte: todayIst } }, _sum: { amount: true } }),
        db.collection.aggregate({ where: { createdAt: { gte: monthIst } }, _sum: { amount: true } }),
        db.invoice.aggregate({ where: { paid: false }, _sum: { amount: true }, _count: true }),
        db.invoice.aggregate({ where: { paid: true }, _sum: { amount: true }, _count: true }),
        db.tourPlan.count({ where: { status: TourPlanStatus.PENDING_ASM } }),
        db.expense.aggregate({ where: { status: { in: PENDING_EXPENSE_STATUSES } }, _sum: { amount: true }, _count: true }),
        db.attendance.count({ where: { date: todayIst } }),
        db.leaveRequest.count({ where: { status: "PENDING" } }),
        db.product.count({ where: { stockQty: { lte: 0 } } }),
        db.product.findMany({
          where: { stockQty: { lte: 50 } },
          select: { name: true, sku: true, stockQty: true, mrp: true },
          orderBy: { stockQty: "asc" },
          take: 6,
        }),
        CreditAgentsService.executeCreditPipeline({}),
      ]);

      for (const c of creditPipe.creditData.chemists) {
        creditByChemistId.set(c.chemistId, c);
      }

      const todayColl = Number(todayCollAgg._sum.amount ?? 0);
      const mtdColl = Number(mtdCollAgg._sum.amount ?? 0);
      const mtdRevenue = Number(mtdInvoicedAgg._sum.amount ?? 0);
      const unpaidTotal = Number(unpaidAgg._sum.amount ?? 0);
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
      metrics.todaysCollection = Math.round(todayColl);
      metrics.mtdCollections = Math.round(mtdColl);
      metrics.unpaidInvoicesCount = unpaidAgg._count;
      metrics.unpaidInvoicesTotal = Math.round(unpaidTotal);
      metrics.pendingTourApprovals = pendingTours;
      metrics.pendingExpenseApprovals = pendingExpAgg._count;
      metrics.lowStockSkus = lowStockProducts.length;

      rawSignals.todayCollections = todayColl;
      rawSignals.mtdCollections = mtdColl;
      rawSignals.totalOutstanding = creditSum.totalOutstanding;
      rawSignals.aging60Plus = (creditSum.aging61To90 ?? 0) + (creditSum.aging90Plus ?? 0);
      rawSignals.topOverdueChemistName = topOverdue[0]?.chemistName ?? null;
      rawSignals.topOverdueChemistAmount = topOverdue[0]?.totalOutstanding ?? 0;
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

      addIntentFact(
        "COLLECTIONS",
        `Collections: Today ${formatInr(todayColl)}, MTD ${formatInr(mtdColl)}. Total Chemist Outstanding: ${formatInr(creditSum.totalOutstanding)} (0-30d: ${formatInr(creditSum.aging0To30)}, 31-60d: ${formatInr(creditSum.aging31To60)}, 61-90d: ${formatInr(creditSum.aging61To90)}, 90+d: ${formatInr(creditSum.aging90Plus)}).`
      );
      addCard("COLLECTIONS", { label: "Today Collection", value: formatInr(todayColl), tone: "good" });
      addCard("COLLECTIONS", { label: "MTD Collection", value: formatInr(mtdColl), tone: "good" });
      addCard("COLLECTIONS", { label: "Total Outstanding", value: formatInr(creditSum.totalOutstanding), tone: creditSum.totalOutstanding > 0 ? "warn" : "good" });
      addTable("COLLECTIONS", {
        title: "Top Overdue Chemists",
        columns: ["Chemist", "Territory", "Outstanding", "Unpaid Inv"],
        rows: topOverdue.map((c) => [c.chemistName, c.territoryName, formatInr(c.totalOutstanding), String(c.unpaidInvoicesCount)]),
      });

      addIntentFact(
        "INVOICES",
        `Invoices: ${unpaidAgg._count} unpaid invoice(s) totaling ${formatInr(unpaidTotal)}; ${paidAgg._count} paid invoice(s) totaling ${formatInr(Number(paidAgg._sum.amount ?? 0))}. MTD invoiced: ${mtdInvoicedAgg._count} bills (${formatInr(mtdRevenue)}).`
      );
      addCard("INVOICES", { label: "Unpaid Invoices", value: `${unpaidAgg._count} (${formatInr(unpaidTotal)})`, tone: unpaidAgg._count > 0 ? "warn" : "good" });
      addCard("INVOICES", { label: "MTD Invoiced", value: `${mtdInvoicedAgg._count} (${formatInr(mtdRevenue)})`, tone: "good" });

      addIntentFact(
        "ORDERS_SALES",
        `Orders & Sales MTD: ${mtdOrders} active orders booked, ${mtdInvoicedAgg._count} invoices generating ${formatInr(mtdRevenue)}.`
      );
      addCard("ORDERS_SALES", { label: "MTD Orders", value: String(mtdOrders), tone: "default" });
      addCard("ORDERS_SALES", { label: "MTD Revenue", value: formatInr(mtdRevenue), tone: "good" });

      addIntentFact(
        "TOURS_VISITS",
        `Field Operations: ${todayVisits} visits today, ${mtdVisits} visits MTD, ${pendingTours} Tour Plan(s) pending approval.`
      );
      addCard("TOURS_VISITS", { label: "Today Visits", value: String(todayVisits), tone: "default" });
      addCard("TOURS_VISITS", { label: "Pending Tours", value: String(pendingTours), tone: pendingTours > 0 ? "warn" : "good" });

      addIntentFact(
        "EXPENSES",
        `Expenses: ${pendingExpAgg._count} pending approval(s) totaling ${formatInr(Number(pendingExpAgg._sum.amount ?? 0))}.`
      );
      addIntentFact(
        "HR_ATTENDANCE",
        `Staffing Today: ${todayPresent}/${activeEmployees} checked in; ${pendingLeaves} leave request(s) pending.`
      );
      addIntentFact(
        "STOCK_PRODUCTS",
        `Low Stock Alerts (${lowStockProducts.length} <= 50 units): ${
          lowStockProducts.length > 0
            ? lowStockProducts.map((p) => `${p.name} [${p.sku}]: ${p.stockQty}`).join("; ")
            : "All tracked products have > 50 units in stock."
        }`
      );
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

        const urgentReorders = movement.overview.items
          .filter((item) => item.movementStatus === "STOCK_OUT_REORDER" || item.movementStatus === "LOW_STOCK")
          .slice(0, 5);

        addIntentFact(
          "CHEMIST_MOVEMENT",
          `Admin Chemist Leftover & Movement: ${k.auditedPairs}/${k.totalInvoicedPairs} chemist-product pairs audited (${k.auditCoveragePct}% coverage). Supplied: ${k.totalSuppliedUnits} units, Estimated Sold/Moved: ${k.totalMovedUnits} units (${k.overallSellThroughPct}% sell-through), Latest Leftover: ${k.totalLatestLeftoverUnits} units. Alerts: ${k.stockOutReorderCount} stock-out reorders, ${k.lowStockCount} low stock, ${k.discrepancyCount} discrepancies.`
        );
        addCard("CHEMIST_MOVEMENT", { label: "Audit Coverage", value: `${k.auditedPairs}/${k.totalInvoicedPairs} (${k.auditCoveragePct}%)`, tone: "default" });
        addCard("CHEMIST_MOVEMENT", { label: "Estimated Sold", value: `${k.totalMovedUnits} (${k.overallSellThroughPct}%)`, tone: "good" });
        addCard("CHEMIST_MOVEMENT", { label: "Stock-Out Alerts", value: String(k.stockOutReorderCount), tone: k.stockOutReorderCount > 0 ? "danger" : "good" });
        addTable("CHEMIST_MOVEMENT", {
          title: "Urgent Chemist Leftover & Reorder Items",
          columns: ["Chemist", "Product", "Leftover", "Moved", "Sell-Through"],
          rows: urgentReorders.map((r) => [
            r.chemistName,
            r.productName,
            String(r.latestLeftoverQty ?? 0),
            `${r.cumulativeMovedUnits}/${r.totalSuppliedUnits}`,
            `${r.sellThroughPct ?? 0}%`,
          ]),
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

    return {
      userName,
      role,
      scopeLabel: roleScopeDescription(role),
      asOfIst,
      currentPath,
      intents,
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
            temperature: 0.1,
            num_predict: 500,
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
        "I am restricted to Trend MR internal software search and your permitted records.";
      return {
        reply: refusal,
        speechText: formatForSpeech(refusal),
        modelUsed: "scope-guard",
        configuredModel,
        engine: "SCOPE_GUARD",
        mode,
        blocked: true,
        role: params.user.role,
        scopeLabel: roleScopeDescription(params.user.role),
        latencyMs: Date.now() - startedAt,
        reasoningSteps: [`Evaluated prompt scope -> Blocked (${scopeCheck.reason})`],
        analysisPoints: [],
        suggestions: [],
        metricsCards: [],
        tables: [],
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
    const hasSpecificFacts =
      context.searchMatches.some((m) => m.kind !== "MODULE") ||
      context.intents.some((i) => i !== "OVERVIEW" && (context.intentAnswers[i]?.length ?? 0) > 0);

    const reasoningSteps: string[] = [
      `Enforced RBAC scope for ${params.user.role}`,
      carriedTokens.length > 0
        ? `Resolved multi-turn follow-up entity: ${carriedTokens.join(", ")}`
        : `Classified intents: ${context.intents.join(", ")}`,
      `Computed ${structured.analysisPoints.length} analytical insight(s) & ${structured.suggestions.length} action recommendation(s)`,
    ];

    const probe = await this.probeOllamaTags();
    const candidateModels = probe.reachable
      ? pickPreferredOllamaModels(configuredModel, probe.models)
      : [];

    if (!hasSpecificFacts && candidateModels.length > 0) {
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
        if (result.ok && (hasAnyNumericToken(result.content) || !hasAnyNumericToken(structured.reply))) {
          const suggestedModules = context.accessibleModules
            .filter(
              (m) =>
                result.content.toLowerCase().includes(m.href.toLowerCase()) ||
                result.content.toLowerCase().includes(m.label.toLowerCase())
            )
            .slice(0, 3);

          reasoningSteps.push(`Synthesized ${mode} answer via ${candidate}`);
          return {
            reply: result.content,
            speechText: formatForSpeech(result.content),
            modelUsed: candidate,
            configuredModel,
            engine: "OLLAMA",
            mode,
            blocked: false,
            role: params.user.role,
            scopeLabel: context.scopeLabel,
            latencyMs: Date.now() - startedAt,
            reasoningSteps,
            analysisPoints: structured.analysisPoints,
            suggestions: structured.suggestions,
            metricsCards: structured.metricsCards,
            tables: structured.tables,
            followUpPrompts: structured.followUpPrompts,
            searchMatches: context.searchMatches,
            suggestedModules,
          };
        }
      }
    }

    reasoningSteps.push(`Compiled verified ${mode} answer directly from live Trend MR data`);
    const suggestedModules = context.accessibleModules.slice(0, 3);
    return {
      reply: structured.reply,
      speechText: structured.speechSummary,
      modelUsed: "precision-gemini-engine",
      configuredModel,
      engine: "INTERNAL_SEARCH_ENGINE",
      mode,
      blocked: false,
      role: params.user.role,
      scopeLabel: context.scopeLabel,
      latencyMs: Date.now() - startedAt,
      reasoningSteps,
      analysisPoints: structured.analysisPoints,
      suggestions: structured.suggestions,
      metricsCards: structured.metricsCards,
      tables: structured.tables,
      followUpPrompts: structured.followUpPrompts,
      searchMatches: context.searchMatches,
      suggestedModules,
    };
  }
}
