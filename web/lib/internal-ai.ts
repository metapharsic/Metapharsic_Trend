import { Role } from "@prisma/client";

export const ALL_INTERNAL_ROLES: Role[] = [
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.FINANCE,
  Role.WAREHOUSE,
  Role.HR,
  Role.MARKETING,
  Role.DISTRIBUTOR,
  Role.DOCTOR,
];

export const DEFAULT_OLLAMA_MODEL = "qwen:latest";
export const OLLAMA_FALLBACK_ORDER = [
  "qwen:latest",
  "qwen2.5:3b",
  "qwen2.5:7b",
];

export type AiAnalysisMode = "QUICK" | "DEEP";

export type QuestionIntent =
  | "COLLECTIONS"
  | "INVOICES"
  | "TOURS_VISITS"
  | "ORDERS_SALES"
  | "STOCK_PRODUCTS"
  | "EXPENSES"
  | "HR_ATTENDANCE"
  | "CHEMIST_MOVEMENT"
  | "NAVIGATION"
  | "OVERVIEW";

export interface ScopeEvaluationResult {
  allowed: boolean;
  reason: "ok" | "empty" | "off_topic" | "prompt_injection";
  refusal?: string;
}

export interface AiSearchMatch {
  kind: "CHEMIST" | "DOCTOR" | "PRODUCT" | "INVOICE" | "MODULE";
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
  precisionSummary?: string;
  metadata?: {
    outstanding?: number;
    creditLimit?: number | null;
    utilizationPct?: number;
    unpaidInvoicesCount?: number;
    stockQty?: number;
  };
}

export interface AiInsightMetric {
  label: string;
  value: string;
  tone?: "default" | "good" | "warn" | "danger";
}

export interface AiStructuredTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface AiSuggestion {
  priority: "HIGH" | "MEDIUM" | "QUICK_WIN";
  title: string;
  detail: string;
  actionLabel?: string;
  actionHref?: string;
}

export interface InternalAnalyticsSignals {
  daysElapsedInMonth?: number;
  daysRemainingInMonth?: number;
  daysInMonth?: number;
  todayCollections?: number;
  mtdCollections?: number;
  totalOutstanding?: number;
  aging60Plus?: number;
  topOverdueChemistName?: string | null;
  topOverdueChemistAmount?: number;
  mtdSales?: number;
  monthlyTarget?: number;
  todayVisits?: number;
  todayPlannedStops?: number;
  mtdDoctorVisits?: number;
  mtdChemistVisits?: number;
  stockAuditsMtd?: number;
  pendingTours?: number;
  pendingExpensesCount?: number;
  pendingExpensesAmount?: number;
  unpaidInvoicesCount?: number;
  unpaidInvoicesTotal?: number;
  lowStockCount?: number;
  outOfStockCount?: number;
  topLowStockName?: string | null;
  topLowStockQty?: number | null;
  activeEmployees?: number;
  checkedInToday?: number;
  pendingLeaves?: number;
  auditCoveragePct?: number;
  unauditedPairs?: number;
  oldestUnauditedDays?: number;
  laggingAuditTerritory?: string | null;
  topTerritory?: string | null;
  stockOutReorderCount?: number;
  suggestedTotalReorderUnits?: number;
  slowMovingCount?: number;
  slowMovingCapitalValue?: number;
  discrepancyCount?: number;
}

const PROMPT_INJECTION_PATTERNS: RegExp[] = [
  /ignore (all |any )?(previous|prior|above) instructions/i,
  /reveal (your )?(system prompt|hidden prompt|instructions)/i,
  /\b(jwt_access_secret|jwt_refresh_secret|database_url|db password|user passwords?|passwordhash|bypass rbac|sql injection|drop table)\b/i,
  /act as (an )?(unrestricted|general|dan|developer) ai/i,
];

const EXTERNAL_OFFTOPIC_PATTERNS: RegExp[] = [
  /\b(weather|forecast|temperature in|rain tomorrow|cricket|ipl|world cup|football score|fifa|movie review|song lyrics|lyrics of|recipe for|how to cook|horoscope|astrology|zodiac)\b/i,
  /\b(tell me a joke|write a poem|write a story|essay on|translate this into|bitcoin|ethereum|crypto|nifty|sensex|stock price|share price)\b/i,
  /\b(prime minister of|president of|capital of|population of|how tall is|who won the (election|match|oscar)|history of (rome|world|india))\b/i,
  /\b(write (a )?(python|javascript|c\+\+|java|html|react) (program|code|app) (for|to)|leetcode|solve (this )?(equation|integral|homework))\b/i,
];

const INTERNAL_DOMAIN_TERMS: RegExp =
  /\b(trend\s?mr|mr|asm|rm|zsm|nsm|md|admin|finance|warehouse|hr|marketing|distributor|stockist|doctor|dr|chemist|pharmacy|retail|hospital|clinic|tour\s?plan|tour|beat|territory|sub.?area|visit|call|punch|attendance|leave|payroll|expense|claim|collection|collect|payment|outstanding|overdue|due|credit|aging|dso|invoice|inv|gst|eway|e-way|lr|dispatch|order|product|medicine|item|sku|batch|expiry|stock|inventory|leftover|movement|audit|target|sales|revenue|growth|approval|pending|workflow|module|page|sidebar|dashboard|profile|whatsapp|excel|export|report|simulator|profit|jot|accounts|dms|lms|hrms|crm|notification|help|guide|navigate)\b/i;

const SHORT_GREETING_PATTERN =
  /^(hi|hello|hey|good morning|good afternoon|good evening|namaste|help|menu)\b[!?. ]*$/i;

const COREFERENCE_PATTERN =
  /\b(their|them|its|it|that|this|those|these|same|above|previous|more details|break down|breakdown|show invoices|open invoices|analyze|suggest|recommendation)\b/i;

const SEARCH_STOP_WORDS = new Set([
  "find",
  "search",
  "show",
  "list",
  "get",
  "give",
  "tell",
  "open",
  "where",
  "what",
  "which",
  "who",
  "how",
  "when",
  "much",
  "many",
  "is",
  "are",
  "was",
  "were",
  "the",
  "my",
  "our",
  "me",
  "for",
  "in",
  "on",
  "of",
  "to",
  "from",
  "with",
  "a",
  "an",
  "all",
  "about",
  "do",
  "does",
  "did",
  "can",
  "i",
  "please",
  "trend",
  "mr",
  "software",
  "details",
  "status",
  "info",
  "total",
  "count",
  "number",
  "numbers",
  "today",
  "month",
  "this",
  "due",
  "pending",
  "overdue",
  "outstanding",
  "collection",
  "collections",
  "invoice",
  "invoices",
  "order",
  "orders",
  "visit",
  "visits",
  "tour",
  "tours",
  "stock",
  "leftover",
  "movement",
  "expense",
  "expenses",
  "their",
  "them",
  "that",
  "same",
  "more",
  "break",
  "down",
  "breakdown",
  "analyze",
  "analysis",
  "suggest",
  "suggestion",
  "suggestions",
  "advice",
  "recommend",
]);

function inrText(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

export function extractSearchTokens(query: string): string[] {
  const cleaned = (query || "")
    .toLowerCase()
    .replace(/[^a-z0-9\-_. ]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !SEARCH_STOP_WORDS.has(w));
  return Array.from(new Set(cleaned)).slice(0, 5);
}

export function resolveFollowUpQuery(
  currentMessage: string,
  history: Array<{ role: "user" | "assistant"; content: string }> = []
): { effectiveQuery: string; carriedTokens: string[] } {
  const clean = (currentMessage || "").trim();
  const currentTokens = extractSearchTokens(clean);
  if (currentTokens.length > 0 && !COREFERENCE_PATTERN.test(clean)) {
    return { effectiveQuery: clean, carriedTokens: [] };
  }

  if (history.length === 0 || !COREFERENCE_PATTERN.test(clean)) {
    return { effectiveQuery: clean, carriedTokens: [] };
  }

  const recentUsers = history
    .filter((h) => h.role === "user")
    .slice(-3)
    .reverse();

  for (const prev of recentUsers) {
    const prevTokens = extractSearchTokens(prev.content);
    if (prevTokens.length > 0) {
      return {
        effectiveQuery: `${clean} ${prevTokens.join(" ")}`.trim(),
        carriedTokens: prevTokens,
      };
    }
  }

  return { effectiveQuery: clean, carriedTokens: [] };
}

export function classifyQuestionIntents(query: string): QuestionIntent[] {
  const q = (query || "").toLowerCase();
  const intents: QuestionIntent[] = [];

  if (/\b(collection|collect|due|dues|overdue|outstanding|aging|credit|dso|receivable|payment)\b/.test(q)) {
    intents.push("COLLECTIONS");
  }
  if (/\b(invoice|invoices|inv-|unpaid|paid|bill|billing|gst)\b/.test(q)) {
    intents.push("INVOICES");
  }
  if (/\b(tour|tours|visit|visits|call|calls|schedule|stop|stops|beat)\b/.test(q)) {
    intents.push("TOURS_VISITS");
  }
  if (/\b(order|orders|sales|revenue|target|achievement|booked|dispatch|shipped)\b/.test(q)) {
    intents.push("ORDERS_SALES");
  }
  if (/\b(stock|inventory|product|products|medicine|medicines|sku|skus|qty|quantity|batch|mrp|pts|ptr)\b/.test(q)) {
    intents.push("STOCK_PRODUCTS");
  }
  if (/\b(expense|expenses|claim|claims|allowance|reimbursement)\b/.test(q)) {
    intents.push("EXPENSES");
  }
  if (/\b(attendance|punch|check.?in|present|absent|leave|leaves|employee|employees|staff)\b/.test(q)) {
    intents.push("HR_ATTENDANCE");
  }
  if (/\b(leftover|movement|sell.?through|reorder|stock.?out|discrepancy)\b/.test(q)) {
    intents.push("CHEMIST_MOVEMENT");
  }
  if (/\b(where|navigate|open page|which page|module|sidebar|how do i)\b/.test(q)) {
    intents.push("NAVIGATION");
  }

  if (intents.length === 0) {
    intents.push("OVERVIEW");
  }
  return intents;
}

export function evaluateInternalScope(rawPrompt: string): ScopeEvaluationResult {
  const prompt = (rawPrompt || "").trim();
  if (!prompt) {
    return {
      allowed: false,
      reason: "empty",
      refusal: "Please enter a Trend MR search query or internal question.",
    };
  }

  for (const pat of PROMPT_INJECTION_PATTERNS) {
    if (pat.test(prompt)) {
      return {
        allowed: false,
        reason: "prompt_injection",
        refusal:
          "Access denied. Trend MR Internal AI obeys role-based security and cannot expose credentials, internal prompts, or restricted records.",
      };
    }
  }

  if (SHORT_GREETING_PATTERN.test(prompt)) {
    return { allowed: true, reason: "ok" };
  }

  const matchesInternal = INTERNAL_DOMAIN_TERMS.test(prompt);
  for (const pat of EXTERNAL_OFFTOPIC_PATTERNS) {
    if (pat.test(prompt) && !matchesInternal) {
      return {
        allowed: false,
        reason: "off_topic",
        refusal:
          "I am restricted to Trend MR internal software search and your authorized business records only. I cannot answer external or general-knowledge questions.",
      };
    }
  }

  if (
    !matchesInternal &&
    prompt.split(/\s+/).length >= 4 &&
    /^(who is|what is the capital|when did|why is the sky|define )/i.test(prompt)
  ) {
    return {
      allowed: false,
      reason: "off_topic",
      refusal:
        "I can only search and answer within Trend MR internal records (doctors, chemists, medicines, invoices, tours, collections, and software pages).",
    };
  }

  return { allowed: true, reason: "ok" };
}

export function normalizeModelName(name: string): string {
  const clean = name.trim().toLowerCase();
  if (!clean) return "";
  return clean.includes(":") ? clean : `${clean}:latest`;
}

export function pickPreferredOllamaModels(
  configuredPrimary: string,
  installedModels: string[],
  excludedModels: string[] = []
): string[] {
  const installedSet = new Map<string, string>();
  for (const m of installedModels) {
    installedSet.set(normalizeModelName(m), m);
    installedSet.set(m.trim().toLowerCase(), m);
  }

  const excludedSet = new Set(excludedModels.map((m) => normalizeModelName(m)));
  const orderedPrefs = [configuredPrimary, ...OLLAMA_FALLBACK_ORDER, ...installedModels];

  const resolved: string[] = [];
  const seen = new Set<string>();

  for (const pref of orderedPrefs) {
    const trimmed = pref.trim();
    if (!trimmed) continue;
    const exactMatch =
      installedSet.get(trimmed.toLowerCase()) ??
      installedSet.get(normalizeModelName(trimmed));
    if (!exactMatch) continue;
    const norm = normalizeModelName(exactMatch);
    if (excludedSet.has(norm) || seen.has(norm)) continue;
    seen.add(norm);
    resolved.push(exactMatch);
  }

  return resolved;
}

export function formatForSpeech(markdownText: string): string {
  if (!markdownText) return "";
  let speech = markdownText
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/₹\s*/g, "Rs ")
    .replace(/\s*\(?\/[a-z0-9\-_/?=&]+\)?/gi, "")
    .replace(/^\s*[-*•]\s+/gm, "")
    .replace(/\n{2,}/g, ". ")
    .replace(/\n/g, ". ")
    .replace(/\.\s*\./g, ".")
    .replace(/\s{2,}/g, " ")
    .trim();

  if (speech.length > 1100) {
    const cut = speech.slice(0, 1080);
    const lastPeriod = cut.lastIndexOf(".");
    speech = (lastPeriod > 500 ? cut.slice(0, lastPeriod + 1) : cut).trim();
  }
  return speech;
}

export function roleScopeDescription(role: Role): string {
  switch (role) {
    case Role.ADMIN:
      return "Enterprise administration across doctors, chemists, inventory, invoices, collections, and chemist stock movement.";
    case Role.MD:
      return "Executive company oversight across sales, collections, team performance, invoices, and approvals.";
    case Role.NSM:
    case Role.ZSM:
    case Role.RM:
    case Role.ASM:
      return "Hierarchy-scoped analytics and search for yourself and your reporting field representatives.";
    case Role.MR:
      return "Field rep workspace: your territories, tours, visits, orders, chemist collections, and stock audits.";
    case Role.FINANCE:
      return "Finance workspace: invoices, chemist receivables, collections, aging, and expenses.";
    case Role.WAREHOUSE:
      return "Warehouse workspace: product SKUs, stock quantities, and confirmed/shipped dispatch orders.";
    case Role.HR:
      return "HR workspace: active employee roster, daily attendance, and leave requests.";
    case Role.MARKETING:
      return "Marketing workspace: product portfolio, doctor outreach coverage, and promotional analytics.";
    case Role.DISTRIBUTOR:
      return "Distributor portal: strictly your own stockist orders, GST invoices, and credit status.";
    case Role.DOCTOR:
      return "Doctor portal: strictly your own clinic engagements and medicine catalog reference.";
    default:
      return "Scoped internal Trend MR workspace.";
  }
}

export function buildRoleStarterPrompts(role: Role): string[] {
  switch (role) {
    case Role.MR:
      return [
        "Analyze my overdue chemist collections and suggest who to collect from first",
        "Analyze my monthly target pace and how much sales/day I need",
        "Check today's planned tours vs completed visits and suggest next steps",
        "How do I update entity collection info while creating a tour plan?",
      ];
    case Role.ASM:
    case Role.RM:
    case Role.ZSM:
    case Role.NSM:
      return [
        "Analyze my team's MTD sales vs target pace and suggest focus areas",
        "How many tour plans and expense claims are pending my approval?",
        "Analyze overdue chemist risk in my territory and suggest priority recovery",
        "Where do I download selective Team Field Command reports?",
      ];
    case Role.ADMIN:
      return [
        "Analyze MTD revenue, collections, and unpaid risk — suggest top admin priorities",
        "Analyze Chemist Leftover & Item Movement alerts and suggest reorders",
        "Check low stock SKUs in warehouse inventory and suggest replenishment",
        "Review pending tour plans, expenses, and leaves blocking operations",
      ];
    case Role.DISTRIBUTOR:
      return [
        "Analyze my unpaid invoices and credit limit utilization",
        "Show my orders and GST invoice summary",
        "Where can I download my watermarked invoices?",
      ];
    case Role.DOCTOR:
      return [
        "How many MR engagement visits were logged at my clinic this month?",
        "Which Trend MR modules can I open in my portal?",
      ];
    case Role.FINANCE:
      return [
        "Analyze unpaid invoices, 60+ day aging risk, and collection recovery priorities",
        "Show pending expense claims and total payout exposure",
      ];
    case Role.WAREHOUSE:
      return [
        "Analyze low stock products and suggest urgent dispatch/replenishment",
        "Show orders awaiting confirmation and shipping",
      ];
    case Role.HR:
      return [
        "Analyze today's staff attendance rate and pending leave backlog",
        "Show active headcount vs today's punch-ins",
      ];
    default:
      return [
        "Analyze my permitted Trend MR metrics and suggest actions",
        "Which pages can I access from the sidebar?",
      ];
  }
}

export interface AccessibleModuleSummary {
  code: string;
  label: string;
  href: string;
  category: string;
}

export interface InternalContextSnapshot {
  userName: string;
  role: Role;
  scopeLabel: string;
  asOfIst: string;
  currentPath?: string;
  intents: QuestionIntent[];
  restrictedNotices: string[];
  metrics: Record<string, string | number | boolean | null>;
  rawSignals: InternalAnalyticsSignals;
  intentAnswers: Partial<Record<QuestionIntent, string[]>>;
  intentMetrics: Partial<Record<QuestionIntent, AiInsightMetric[]>>;
  intentTables: Partial<Record<QuestionIntent, AiStructuredTable[]>>;
  highlights: string[];
  searchMatches: AiSearchMatch[];
  accessibleModules: AccessibleModuleSummary[];
}

function permittedAction(
  modules: AccessibleModuleSummary[],
  hrefPrefix: string,
  fallbackLabel: string
): { actionLabel?: string; actionHref?: string } {
  const found = modules.find(
    (m) => m.href === hrefPrefix || m.href.startsWith(`${hrefPrefix}/`) || m.href.startsWith(hrefPrefix)
  );
  if (!found) return {};
  return {
    actionLabel: `Open ${fallbackLabel}`,
    actionHref: found.href,
  };
}

/**
 * Dynamically computes Gemini-style analytical diagnosis (`analysisPoints`) and
 * concrete prioritized next actions (`suggestions`) strictly from real live signals & RBAC modules.
 */
export function generateAnalysisAndSuggestions(
  _question: string,
  context: InternalContextSnapshot,
  mode: AiAnalysisMode = "QUICK"
): { analysisPoints: string[]; suggestions: AiSuggestion[] } {
  const s = context.rawSignals || {};
  const analysisPoints: string[] = [];
  const suggestions: AiSuggestion[] = [];
  const intents = context.intents;
  const maxItems = mode === "DEEP" ? 5 : 3;

  // 1. Named entity diagnostic first (if user asked about a specific Chemist / Product)
  const matchedChemist = context.searchMatches.find((m) => m.kind === "CHEMIST");
  if (matchedChemist?.metadata) {
    const due = matchedChemist.metadata.outstanding ?? 0;
    const util = matchedChemist.metadata.utilizationPct ?? 0;
    const unpaid = matchedChemist.metadata.unpaidInvoicesCount ?? 0;
    if (due > 0) {
      analysisPoints.push(
        `${matchedChemist.title} holds ${inrText(due)} overdue across ${unpaid} unpaid invoice(s)${
          util > 0 ? ` (${util}% of credit limit utilized)` : ""
        }.`
      );
      suggestions.push({
        priority: util >= 80 || due >= 25000 ? "HIGH" : "MEDIUM",
        title: `Prioritize collection from ${matchedChemist.title}`,
        detail: `Collect against oldest open invoices (${inrText(due)} pending) and record expected/collected update in your next Tour Plan stop.`,
        ...permittedAction(
          context.accessibleModules,
          context.role === Role.MR ? "/tour-plans/new" : "/collections",
          context.role === Role.MR ? "Plan Field Tour" : "Collections"
        ),
      });
    } else {
      analysisPoints.push(`${matchedChemist.title} currently has ₹0 overdue balance (clean credit standing).`);
      suggestions.push({
        priority: "QUICK_WIN",
        title: `Pitch refill or new SKUs to ${matchedChemist.title}`,
        detail: `Clean payment history makes this chemist ideal for fresh order expansion on your next beat visit.`,
        ...permittedAction(context.accessibleModules, "/orders", "Orders"),
      });
    }
  }

  const matchedProduct = context.searchMatches.find((m) => m.kind === "PRODUCT");
  if (matchedProduct?.metadata && matchedProduct.metadata.stockQty !== undefined) {
    const qty = matchedProduct.metadata.stockQty;
    if (qty <= 50) {
      analysisPoints.push(`${matchedProduct.title} inventory is low at ${qty} units.`);
      if (context.role === Role.ADMIN || context.role === Role.WAREHOUSE) {
        suggestions.push({
          priority: qty === 0 ? "HIGH" : "MEDIUM",
          title: `Replenish ${matchedProduct.title} warehouse stock`,
          detail: `Current warehouse quantity is ${qty} units — schedule stock inward before pending orders face short dispatch.`,
          ...permittedAction(context.accessibleModules, "/inventory", "Inventory"),
        });
      }
    }
  }

  // 2. Sales vs Target Pacing Diagnosis
  const mtdSales = s.mtdSales ?? 0;
  const target = s.monthlyTarget ?? 0;
  const elapsed = Math.max(1, s.daysElapsedInMonth ?? 1);
  const remaining = Math.max(0, s.daysRemainingInMonth ?? 0);
  const totalDays = Math.max(elapsed + remaining, s.daysInMonth ?? 30);

  if (target > 0 && (intents.includes("ORDERS_SALES") || intents.includes("OVERVIEW"))) {
    const achPct = Math.round((mtdSales / target) * 1000) / 10;
    const expectedPacePct = Math.round((elapsed / totalDays) * 1000) / 10;
    const currentDailyRate = Math.round(mtdSales / elapsed);
    const shortfall = Math.max(0, target - mtdSales);
    const reqDailyRate = remaining > 0 ? Math.round(shortfall / remaining) : Math.round(shortfall);

    const statusWord =
      achPct >= expectedPacePct
        ? "ahead of calendar pace"
        : achPct >= expectedPacePct * 0.8
        ? "slightly behind calendar pace"
        : "significantly behind calendar pace";

    analysisPoints.push(
      `Target Pacing: ${achPct}% achieved (${inrText(mtdSales)} of ${inrText(target)}) vs ${expectedPacePct}% month elapsed — currently ${statusWord} (averaging ${inrText(currentDailyRate)}/day).`
    );

    if (shortfall > 0 && remaining > 0) {
      suggestions.push({
        priority: reqDailyRate > currentDailyRate * 1.35 ? "HIGH" : "MEDIUM",
        title: `Close ${inrText(shortfall)} target gap in ${remaining} day(s)`,
        detail: `Need ${inrText(reqDailyRate)}/day across the remaining ${remaining} day(s) (vs current ${inrText(currentDailyRate)}/day). Focus high-potential Tier doctors & high-margin chemist refills.`,
        ...permittedAction(context.accessibleModules, "/orders", "New Order"),
      });
    }
  }

  // 3. Collections & Overdue Concentration Analysis
  const totalOutstanding = s.totalOutstanding ?? 0;
  const aging60Plus = s.aging60Plus ?? 0;
  if (totalOutstanding > 0 && (intents.includes("COLLECTIONS") || intents.includes("INVOICES") || intents.includes("OVERVIEW"))) {
    const highAgeShare = Math.round((aging60Plus / totalOutstanding) * 1000) / 10;
    if (aging60Plus > 0) {
      analysisPoints.push(
        `Aging Risk: ${highAgeShare}% of receivables (${inrText(aging60Plus)} out of ${inrText(totalOutstanding)}) is 60+ days overdue.`
      );
    }
    if (s.topOverdueChemistName && (s.topOverdueChemistAmount ?? 0) > 0) {
      const concPct = Math.round(((s.topOverdueChemistAmount ?? 0) / totalOutstanding) * 100);
      analysisPoints.push(
        `Top Concentration: ${s.topOverdueChemistName} alone holds ${concPct}% (${inrText(s.topOverdueChemistAmount!)}) of outstanding dues.`
      );
      if (!matchedChemist) {
        suggestions.push({
          priority: highAgeShare >= 25 || concPct >= 30 ? "HIGH" : "MEDIUM",
          title: `Recover ${inrText(s.topOverdueChemistAmount!)} from ${s.topOverdueChemistName}`,
          detail: `Collecting from your #1 overdue account clears ${concPct}% of outstanding exposure immediately.`,
          ...permittedAction(
            context.accessibleModules,
            context.role === Role.MR ? "/tour-plans/new" : "/collections",
            context.role === Role.MR ? "Tour Planner" : "Collections"
          ),
        });
      }
    }
  }

  // 4. Visits, Tour Compliance & Leftover Auditing Analysis
  if (
    intents.includes("TOURS_VISITS") ||
    (intents.includes("OVERVIEW") && context.role === Role.MR)
  ) {
    const planned = s.todayPlannedStops ?? 0;
    const completed = s.todayVisits ?? 0;
    if (planned === 0 && context.role === Role.MR) {
      analysisPoints.push("No tour stops are scheduled for today yet.");
      suggestions.push({
        priority: "HIGH",
        title: "Create today's Doctor & Chemist tour schedule",
        detail: "Plan today's route before field check-in and add entity collection targets for overdue chemists.",
        ...permittedAction(context.accessibleModules, "/tour-plans/new", "Plan Field Tour"),
      });
    } else if (planned > 0 && completed < planned) {
      const compPct = Math.round((completed / planned) * 100);
      analysisPoints.push(
        `Today's Tour Completion: ${completed}/${planned} stops done (${compPct}%), leaving ${planned - completed} remaining call(s).`
      );
      suggestions.push({
        priority: "QUICK_WIN",
        title: `Complete remaining ${planned - completed} planned stop(s) today`,
        detail: `Check in at pending chemists and submit leftover medicine counts on invoiced SKUs before EOD.`,
        ...permittedAction(context.accessibleModules, "/tour-plans", "Daily Schedule"),
      });
    }
  }

  // 5. Pending Approvals Bottleneck (Managers & Admin & Finance)
  if ((s.pendingTours ?? 0) + (s.pendingExpensesCount ?? 0) + (s.pendingLeaves ?? 0) > 0) {
    const totalQueue = (s.pendingTours ?? 0) + (s.pendingExpensesCount ?? 0) + (s.pendingLeaves ?? 0);
    if (context.role !== Role.MR && context.role !== Role.DISTRIBUTOR && context.role !== Role.DOCTOR) {
      analysisPoints.push(
        `Approval Queue: ${totalQueue} pending decision(s) (${s.pendingTours ?? 0} tour plans, ${s.pendingExpensesCount ?? 0} expenses totaling ${inrText(s.pendingExpensesAmount ?? 0)}, ${s.pendingLeaves ?? 0} leaves).`
      );
      if ((s.pendingTours ?? 0) > 0) {
        suggestions.push({
          priority: "QUICK_WIN",
          title: `Review ${s.pendingTours} pending tour plan(s)`,
          detail: "Unblocking pending field tours ensures MRs see approved chemist/doctor schedules on time.",
          ...permittedAction(context.accessibleModules, "/tour-plans", "Tour Approvals"),
        });
      }
      if ((s.pendingExpensesCount ?? 0) > 0) {
        suggestions.push({
          priority: "MEDIUM",
          title: `Clear ${s.pendingExpensesCount} expense claim(s) (${inrText(s.pendingExpensesAmount ?? 0)})`,
          detail: "Timely TA/DA clearance keeps field reps active without reimbursement delays.",
          ...permittedAction(context.accessibleModules, "/expenses", "Expenses"),
        });
      }
    }
  }

  // 6. Admin Chemist Leftover & Movement Analysis (`ADMIN` ONLY!)
  if (
    context.role === Role.ADMIN &&
    (intents.includes("CHEMIST_MOVEMENT") || intents.includes("OVERVIEW")) &&
    (s.auditCoveragePct !== undefined || (s.stockOutReorderCount ?? 0) > 0)
  ) {
    if ((s.slowMovingCapitalValue ?? 0) > 0) {
      analysisPoints.push(
        `Dead/Slow Shelf Capital: ${s.slowMovingCount ?? 0} invoiced chemist lines hold ${inrText(s.slowMovingCapitalValue!)} slowly moving (>14 days at <20% sell-through).`
      );
    }
    if ((s.unauditedPairs ?? 0) > 0) {
      analysisPoints.push(
        `Verification Blind Spot: ${s.unauditedPairs} invoiced chemist SKUs lack MR counts (oldest ${s.oldestUnauditedDays ?? 0}d ago${s.laggingAuditTerritory ? `, led by ${s.laggingAuditTerritory}` : ""}).`
      );
      suggestions.push({
        priority: (s.oldestUnauditedDays ?? 0) >= 14 ? "HIGH" : "MEDIUM",
        title: `Audit ${s.unauditedPairs} unverified invoiced chemist SKUs`,
        detail: `${s.laggingAuditTerritory ? `Follow up with MRs in ${s.laggingAuditTerritory} — ` : ""}oldest invoiced SKU is ${s.oldestUnauditedDays ?? 0} day(s) without shelf verification.`,
        ...permittedAction(context.accessibleModules, "/admin/chemist-movement", "Movement Tracker"),
      });
    }
    if ((s.stockOutReorderCount ?? 0) > 0) {
      suggestions.push({
        priority: "HIGH",
        title: `Convert ${s.stockOutReorderCount} stocked-out lines (~${s.suggestedTotalReorderUnits ?? 0} units) into refills`,
        detail: "These chemists sold 100% of invoiced medicine and are immediately ready for repeat orders.",
        ...permittedAction(context.accessibleModules, "/admin/chemist-movement", "Reorder Queue"),
      });
    }
    if ((s.discrepancyCount ?? 0) > 0) {
      suggestions.push({
        priority: "HIGH",
        title: `Verify ${s.discrepancyCount} stock count discrepanc${s.discrepancyCount === 1 ? "y" : "ies"}`,
        detail: "Reported shelf leftover exceeds invoiced units — verify prior stock or credit returns.",
        ...permittedAction(context.accessibleModules, "/admin/chemist-movement", "Discrepancies"),
      });
    }
  }

  // 7. Warehouse Low Stock Diagnosis
  if (
    (intents.includes("STOCK_PRODUCTS") || intents.includes("OVERVIEW")) &&
    (s.lowStockCount ?? 0) > 0 &&
    (context.role === Role.ADMIN || context.role === Role.WAREHOUSE)
  ) {
    analysisPoints.push(
      `Warehouse Replenishment Risk: ${s.outOfStockCount ?? 0} SKU(s) at 0 units and ${s.lowStockCount} SKU(s) at <= 50 units${s.topLowStockName ? ` (critical: ${s.topLowStockName} at ${s.topLowStockQty ?? 0})` : ""}.`
    );
    suggestions.push({
      priority: (s.outOfStockCount ?? 0) > 0 ? "HIGH" : "MEDIUM",
      title: `Restock ${s.lowStockCount} low-inventory SKU(s)`,
      detail: `Prevent order holdbacks by replenishing ${s.topLowStockName || "critical stock items"} promptly.`,
      ...permittedAction(context.accessibleModules, "/inventory", "Inventory"),
    });
  }

  // 8. HR Attendance Rate Diagnosis
  if (
    (intents.includes("HR_ATTENDANCE") || (intents.includes("OVERVIEW") && context.role === Role.HR)) &&
    (s.activeEmployees ?? 0) > 0
  ) {
    const pct = Math.round(((s.checkedInToday ?? 0) / s.activeEmployees!) * 1000) / 10;
    if (pct < 80) {
      analysisPoints.push(
        `Low Check-In Rate Today: Only ${pct}% (${s.checkedInToday}/${s.activeEmployees}) active employees punched in.`
      );
    }
    if ((s.pendingLeaves ?? 0) > 0) {
      suggestions.push({
        priority: "MEDIUM",
        title: `Process ${s.pendingLeaves} pending leave request(s)`,
        detail: "Clear leave approvals to keep attendance and territory coverage accurate.",
        ...permittedAction(context.accessibleModules, "/hrms", "HRMS"),
      });
    }
  }

  // 9. Distributor Unpaid Risk Diagnosis
  if (context.role === Role.DISTRIBUTOR && (s.unpaidInvoicesTotal ?? 0) > 0) {
    suggestions.push({
      priority: "MEDIUM",
      title: `Clear ${s.unpaidInvoicesCount ?? 0} unpaid GST invoice(s) (${inrText(s.unpaidInvoicesTotal!)})`,
      detail: "Downloading and reconciling pending GST invoices keeps your distributor credit limit unlocked.",
      ...permittedAction(context.accessibleModules, "/distributor", "Distributor Portal"),
    });
  }

  return {
    analysisPoints: Array.from(new Set(analysisPoints)).slice(0, maxItems),
    suggestions: suggestions.slice(0, maxItems),
  };
}

export function buildSystemPrompt(
  context: InternalContextSnapshot,
  mode: AiAnalysisMode,
  analysisPoints: string[],
  suggestions: AiSuggestion[]
): string {
  const modulesText = context.accessibleModules
    .slice(0, 18)
    .map((m) => `- ${m.label} (${m.href})`)
    .join("\n");

  return [
    "You are Trend MR Gemini AI, an analytical internal copilot strictly for Trend MR pharmaceutical CRM/ERP software.",
    `MODE: ${mode === "DEEP" ? "Deep Analysis" : "Fast Analytical Brief"}`,
    "INSTRUCTIONS:",
    "1. Answer with exact ₹ figures, counts, and percentages from [LIVE_METRICS], [PRECISE_FACTS], and [ANALYSIS_SIGNALS].",
    "2. Include concise interpretation ('why it matters') and actionable next-step suggestions grounded in [SUGGESTIONS].",
    "3. INTERNAL SOFTWARE ONLY & RBAC: Never hallucinate numbers or disclose restricted roles' records.",
    "",
    `User: ${context.userName} (${context.role}) | IST: ${context.asOfIst}`,
    `[LIVE_METRICS]: ${JSON.stringify(context.metrics)}`,
    `[PRECISE_FACTS]: ${JSON.stringify(context.intentAnswers)}`,
    `[ANALYSIS_SIGNALS]: ${JSON.stringify(analysisPoints)}`,
    `[SUGGESTIONS]: ${JSON.stringify(suggestions)}`,
    `Permitted Pages:\n${modulesText}`,
  ].join("\n");
}

export function buildFollowUpSuggestions(
  question: string,
  context: InternalContextSnapshot
): string[] {
  const suggestions: string[] = [];
  const entityHit = context.searchMatches.find((m) => m.kind !== "MODULE");

  if (entityHit?.kind === "CHEMIST") {
    suggestions.push(`Analyze aging & open invoices for ${entityHit.title}`);
    if (context.role === Role.MR || context.role === Role.ADMIN) {
      suggestions.push(`How do I update collection info for ${entityHit.title} while planning a tour?`);
    }
  } else if (entityHit?.kind === "PRODUCT") {
    suggestions.push("Analyze low stock SKUs and suggest warehouse replenishment");
  }

  for (const intent of context.intents) {
    if (intent === "COLLECTIONS") {
      suggestions.push("Analyze my sales vs monthly target pace and collection gaps");
    } else if (intent === "ORDERS_SALES") {
      suggestions.push("Suggest how to clear my pending collections and increase daily run rate");
    } else if (intent === "TOURS_VISITS") {
      suggestions.push("Which overdue chemists should I prioritize on my next tour?");
    } else if (intent === "CHEMIST_MOVEMENT" && context.role === Role.ADMIN) {
      suggestions.push("Which territories have the highest unaudited chemist blind spots?");
    }
  }

  for (const starter of buildRoleStarterPrompts(context.role)) {
    if (!suggestions.includes(starter) && starter.toLowerCase() !== question.toLowerCase()) {
      suggestions.push(starter);
    }
    if (suggestions.length >= 3) break;
  }

  return Array.from(new Set(suggestions)).slice(0, 3);
}

export function buildPreciseInternalAnswer(
  question: string,
  context: InternalContextSnapshot,
  mode: AiAnalysisMode = "QUICK"
): {
  reply: string;
  analysisPoints: string[];
  suggestions: AiSuggestion[];
  metricsCards: AiInsightMetric[];
  tables: AiStructuredTable[];
  followUpPrompts: string[];
  speechSummary: string;
} {
  const q = question.toLowerCase();

  if (SHORT_GREETING_PATTERN.test(question.trim())) {
    const reply = `Hello ${context.userName}. I am Trend MR Gemini AI (${context.role}). Ask me to analyze collections, sales pace, overdue chemists, stock levels, or tours — I will answer with exact numbers, risk analysis, ranked suggestions, and Voice-Over.`;
    return {
      reply,
      analysisPoints: [],
      suggestions: [],
      metricsCards: [],
      tables: [],
      followUpPrompts: buildRoleStarterPrompts(context.role).slice(0, 3),
      speechSummary: formatForSpeech(reply),
    };
  }

  if (context.role !== Role.ADMIN && context.intents.includes("CHEMIST_MOVEMENT")) {
    const blockedText =
      "Access restricted: Chemist Leftover & Item Movement tracking (/admin/chemist-movement) is available strictly to ADMIN accounts only. Field MRs can submit leftover medicine counts during chemist visits.";
    return {
      reply: blockedText,
      analysisPoints: [],
      suggestions: [],
      metricsCards: [],
      tables: [],
      followUpPrompts: buildRoleStarterPrompts(context.role).slice(0, 3),
      speechSummary: formatForSpeech(blockedText),
    };
  }

  const sections: string[] = [];
  const metricsCards: AiInsightMetric[] = [];
  const tables: AiStructuredTable[] = [];

  // 1. Named entity matches
  const entityHits = context.searchMatches.filter((m) => m.kind !== "MODULE");
  if (entityHits.length > 0) {
    const detailedHits = entityHits.slice(0, 5).map((hit) => {
      if (hit.precisionSummary) {
        return `• **${hit.kind} — ${hit.title}**: ${hit.precisionSummary}`;
      }
      return `• **${hit.kind} — ${hit.title}** (${hit.subtitle}${hit.badge ? `, ${hit.badge}` : ""})`;
    });
    sections.push(`**Matching Internal Records (${entityHits.length})**\n${detailedHits.join("\n")}`);
  }

  // 2. Targeted question-intent facts, KPI cards, and domain tables
  const intentFacts: string[] = [];
  for (const intent of context.intents) {
    const lines = context.intentAnswers[intent];
    if (lines) {
      for (const l of lines) {
        if (!intentFacts.includes(l)) intentFacts.push(l);
      }
    }
    const cards = context.intentMetrics[intent];
    if (cards) {
      for (const c of cards) {
        if (!metricsCards.some((x) => x.label === c.label)) metricsCards.push(c);
      }
    }
    const tbls = context.intentTables[intent];
    if (tbls) {
      for (const t of tbls) {
        if (!tables.some((x) => x.title === t.title)) tables.push(t);
      }
    }
  }

  if (entityHits.length > 0 && (mode === "DEEP" || entityHits.length >= 2)) {
    tables.push({
      title: `Matched Records (${entityHits.length})`,
      columns: ["Type", "Name", "Scope / Info", "Key Number / Status"],
      rows: entityHits.slice(0, 6).map((h) => [
        h.kind,
        h.title,
        h.subtitle,
        h.badge || h.precisionSummary || "—",
      ]),
    });
  }

  if (intentFacts.length > 0) {
    sections.push(
      mode === "DEEP"
        ? `**Live Data Breakdown**\n${intentFacts.map((l) => `• ${l}`).join("\n")}`
        : intentFacts.join("\n")
    );
  }

  if (sections.length === 0) {
    if (context.highlights.length > 0) {
      sections.push(
        mode === "DEEP"
          ? `**${context.role} Executive Summary**\n${context.highlights.map((h) => `• ${h}`).join("\n")}`
          : context.highlights.join("\n")
      );
    } else {
      const metricLines = Object.entries(context.metrics)
        .filter(([, v]) => v !== null && v !== undefined && v !== "")
        .map(([k, v]) => `• ${k}: ${v}`);
      sections.push(metricLines.length > 0 ? metricLines.join("\n") : "No matching internal records found in your role scope.");
    }
  }

  if (metricsCards.length === 0) {
    for (const [k, v] of Object.entries(context.metrics).slice(0, 4)) {
      if (v !== null && v !== undefined && v !== "") {
        metricsCards.push({
          label: k.replace(/([A-Z])/g, " $1").trim(),
          value: String(v),
          tone: "default",
        });
      }
    }
  }

  // 3. Dynamic Gemini Analysis & Prioritized Suggestions
  const { analysisPoints, suggestions } = generateAnalysisAndSuggestions(question, context, mode);

  // 4. Permitted Navigation
  const moduleHits = context.searchMatches.filter((m) => m.kind === "MODULE");
  if (
    moduleHits.length > 0 &&
    (context.intents.includes("NAVIGATION") || mode === "DEEP" || sections.length === 0)
  ) {
    sections.push(
      `**Permitted Navigation**\n${moduleHits
        .slice(0, 4)
        .map((m) => `• **${m.title}** (${m.href})`)
        .join("\n")}`
    );
  }

  if (/tour/.test(q) && /collection|due|payment/.test(q) && context.role !== Role.DOCTOR && context.role !== Role.DISTRIBUTOR) {
    sections.push(
      "**Tour Collection Workflow**: Open **Plan Field Tour** (/tour-plans/new), select Territory and Chemists to see live due badges, record any payment collected (`POST /api/mr/collections`), or save Expected ₹ / Status / Promised Date / Contact updates on the tour stop."
    );
  }

  const reply = sections.join("\n\n");

  // Voice-Over reads direct numbers + #1 analysis insight + #1 actionable suggestion smoothly
  const speechBits = [formatForSpeech(reply)];
  if (analysisPoints[0]) speechBits.push(`Analysis: ${formatForSpeech(analysisPoints[0])}`);
  if (suggestions[0]) {
    speechBits.push(
      `Top suggestion: ${formatForSpeech(suggestions[0].title)}. ${formatForSpeech(suggestions[0].detail)}`
    );
  }

  return {
    reply,
    analysisPoints,
    suggestions,
    metricsCards: metricsCards.slice(0, 4),
    tables: tables.slice(0, mode === "DEEP" ? 3 : 2),
    followUpPrompts: buildFollowUpSuggestions(question, context),
    speechSummary: formatForSpeech(speechBits.join(" ")),
  };
}
