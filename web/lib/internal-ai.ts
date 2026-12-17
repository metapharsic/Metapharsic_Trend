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

export type QuestionAngle =
  | "COMPARE"
  | "FORECAST"
  | "RISK"
  | "STRATEGY"
  | "SCENARIO"
  | "DIAGNOSTIC"
  | "WORKFLOW_GUIDE"
  | "ENTITY_DRILLDOWN"
  | "SUMMARY";

export interface ActiveScreenContext {
  path: string;
  screenName: string;
  purpose: string;
  primaryIntents: QuestionIntent[];
  stepByStepWorkflow: string[];
  keyControls: string[];
  connectedScreens: Array<{ label: string; href: string; reason: string }>;
  contextualPrompts: string[];
}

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
  delta?: string;
  tone?: "default" | "good" | "warn" | "danger";
}

export interface AiStructuredTable {
  title: string;
  columns: string[];
  rows: string[][];
}

export interface AiChartSpec {
  title: string;
  subtitle?: string;
  kind: "BAR" | "STACKED_BAR";
  items: Array<{
    label: string;
    value: number;
    displayValue: string;
    pct: number;
    tone?: "default" | "good" | "warn" | "danger";
  }>;
}

export interface AiSuggestion {
  priority: "HIGH" | "MEDIUM" | "QUICK_WIN";
  title: string;
  detail: string;
  impactBadge?: string;
  actionLabel?: string;
  actionHref?: string;
}

export interface InternalAnalyticsSignals {
  daysElapsedInMonth?: number;
  daysRemainingInMonth?: number;
  daysInMonth?: number;
  todayCollections?: number;
  mtdCollections?: number;
  prevMonthCollections?: number;
  collectionsGrowthPct?: number | null;
  totalOutstanding?: number;
  aging0To30?: number;
  aging31To60?: number;
  aging61To90?: number;
  aging90Plus?: number;
  aging60Plus?: number;
  topOverdueChemistName?: string | null;
  topOverdueChemistAmount?: number;
  topOverdueList?: Array<{ name: string; amount: number; unpaidCount: number; risk: string }>;
  mtdSales?: number;
  prevMonthSales?: number;
  salesGrowthPct?: number | null;
  monthlyTarget?: number;
  mtdVisits?: number;
  prevMonthVisits?: number;
  visitsGrowthPct?: number | null;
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
  lowStockItems?: Array<{ name: string; sku: string; qty: number }>;
  activeEmployees?: number;
  checkedInToday?: number;
  pendingLeaves?: number;
  topProducts?: Array<{ name: string; revenue: number; units: number }>;
  teamPerformers?: Array<{ name: string; revenue: number; visits: number }>;
  auditCoveragePct?: number;
  unauditedPairs?: number;
  oldestUnauditedDays?: number;
  laggingAuditTerritory?: string | null;
  topTerritory?: string | null;
  territoryMetrics?: Array<{
    name: string;
    sellThroughPct: number;
    auditCoveragePct: number;
    movedValue: number;
    shelfValue: number;
  }>;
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
  /\b(trend\s?mr|mr|asm|rm|zsm|nsm|md|admin|finance|warehouse|hr|marketing|distributor|stockist|doctor|dr|chemist|pharmacy|retail|hospital|clinic|tour\s?plan|tour|beat|territory|sub.?area|visit|call|punch|attendance|leave|payroll|expense|claim|collection|collect|payment|outstanding|overdue|due|credit|aging|dso|invoice|inv|gst|eway|e-way|lr|dispatch|order|product|medicine|item|sku|batch|expiry|stock|inventory|leftover|movement|audit|target|sales|revenue|growth|approval|pending|workflow|module|page|screen|tab|button|form|checklist|step|steps|simulate|simulation|scenario|what.?if|recover|recovery|bottleneck|diagnos|council|jotter|ptr|pts|sidebar|dashboard|profile|whatsapp|excel|export|report|simulator|profit|jot|accounts|dms|lms|hrms|crm|notification|help|guide|navigate|performance|compare|mom)\b/i;

const SHORT_GREETING_PATTERN =
  /^(hi|hello|hey|good morning|good afternoon|good evening|namaste|help|menu)\b[!?. ]*$/i;

const COREFERENCE_PATTERN =
  /\b(their|them|its|it|that|this|those|these|same|above|previous|more details|break down|breakdown|show invoices|open invoices|analyze|suggest|recommendation|why|how do i fix|simulate|checklist|steps)\b/i;

const SEARCH_STOP_WORDS = new Set([
  "find", "search", "show", "list", "get", "give", "tell", "open", "where", "what",
  "which", "who", "how", "when", "much", "many", "is", "are", "was", "were", "the",
  "my", "our", "me", "for", "in", "on", "of", "to", "from", "with", "a", "an", "all",
  "about", "do", "does", "did", "can", "i", "please", "trend", "mr", "software",
  "details", "status", "info", "total", "count", "number", "numbers", "today", "month",
  "this", "last", "due", "pending", "overdue", "outstanding", "collection", "collections",
  "invoice", "invoices", "order", "orders", "visit", "visits", "tour", "tours", "stock",
  "leftover", "movement", "expense", "expenses", "their", "them", "that", "same", "more",
  "break", "down", "breakdown", "analyze", "analysis", "suggest", "suggestion", "suggestions",
  "advice", "recommend", "compare", "trend", "trends", "forecast", "pace", "grow", "growth",
  "improve", "improve", "risk", "risks", "why", "playbook", "pulse", "priority", "priorities",
]);

function inrText(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}

function inrCompact(n: number): string {
  const val = Math.round(Number(n) || 0);
  if (val >= 10000000) return `₹${(val / 10000000).toFixed(2).replace(/\.00$/, "")}Cr`;
  if (val >= 100000) return `₹${(val / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (val >= 1000) return `₹${(val / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return `₹${val.toLocaleString("en-IN")}`;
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
  const recentUsers = history.filter((h) => h.role === "user").slice(-3).reverse();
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

export function classifyQuestionIntents(
  query: string,
  activeScreen?: ActiveScreenContext | null
): QuestionIntent[] {
  const q = (query || "").toLowerCase();
  const intents: QuestionIntent[] = [];

  if (/\b(collection|collect|due|dues|overdue|outstanding|aging|credit|dso|receivable|payment|cash|recover|recovery)\b/.test(q)) {
    intents.push("COLLECTIONS");
  }
  if (/\b(invoice|invoices|inv-|unpaid|paid|bill|billing|gst|whatsapp)\b/.test(q)) {
    intents.push("INVOICES");
  }
  if (/\b(tour|tours|visit|visits|call|calls|schedule|stop|stops|beat)\b/.test(q)) {
    intents.push("TOURS_VISITS");
  }
  if (/\b(order|orders|sales|revenue|target|achievement|booked|dispatch|shipped|forecast|growth|pace|simulate|scenario|uplift)\b/.test(q)) {
    intents.push("ORDERS_SALES");
  }
  if (/\b(stock|inventory|product|products|medicine|medicines|sku|skus|qty|quantity|batch|mrp|pts|ptr|simulator|profit)\b/.test(q)) {
    intents.push("STOCK_PRODUCTS");
  }
  if (/\b(expense|expenses|claim|claims|allowance|reimbursement)\b/.test(q)) {
    intents.push("EXPENSES");
  }
  if (/\b(attendance|punch|check.?in|present|absent|leave|leaves|employee|employees|staff|team|rep|leaderboard)\b/.test(q)) {
    intents.push("HR_ATTENDANCE");
  }
  if (/\b(leftover|movement|sell.?through|reorder|stock.?out|discrepancy)\b/.test(q)) {
    intents.push("CHEMIST_MOVEMENT");
  }
  if (/\b(where|navigate|open page|which page|module|sidebar|how do i|how to|workflow|steps|checklist|this screen|this page)\b/.test(q)) {
    intents.push("NAVIGATION");
  }

  // If query is anchored to current screen ("this page", "here", "what should i do"), merge screen intents
  if (
    activeScreen &&
    (intents.length === 0 ||
      (intents.length === 1 && intents[0] === "NAVIGATION") ||
      /\b(this page|this screen|here|current page|current screen|on this)\b/.test(q))
  ) {
    for (const si of activeScreen.primaryIntents) {
      if (!intents.includes(si)) intents.push(si);
    }
  }

  if (intents.length === 0) {
    intents.push("OVERVIEW");
  }
  return intents;
}

export function detectQuestionAngle(
  query: string,
  hasEntityMatch = false
): QuestionAngle {
  const q = (query || "").toLowerCase();
  if (/\b(what if|what happens if|suppose|simulate|simulation|scenario|needed to reach|needed to hit)\b/.test(q)) {
    return "SCENARIO";
  }
  if (/\b(how do i|how to|how does|this screen|this page|current screen|current page|workflow|step.?by.?step|steps to|guide me|what should i do here|what can i do here|checklist)\b/.test(q)) {
    return "WORKFLOW_GUIDE";
  }
  if (/\b(why is|why are|why did|root cause|diagnos|reason behind|holding back|dragging|explain why)\b/.test(q)) {
    return "DIAGNOSTIC";
  }
  if (/\b(compare|month.?over.?month|mom|last month|previous month|prev month)\b/.test(q)) {
    return "COMPARE";
  }
  if (/\b(forecast|project|projection|pace|run.?rate|achieve|target|end of month|will i hit|on track)\b/.test(q)) {
    return "FORECAST";
  }
  if (/\b(vs|versus|growth|trend|change|better|worse)\b/.test(q)) {
    return "COMPARE";
  }
  if (/\b(risk|aging|overdue|stuck|dead|blind.?spot|discrepanc|breach|audit|danger|problem|bottleneck)\b/.test(q)) {
    return "RISK";
  }
  if (/\b(suggest|playbook|grow|increase|boost|improve|what should i do|priority|prioritize|action|strategy|how can|optimize)\b/.test(q)) {
    return "STRATEGY";
  }
  if (hasEntityMatch) {
    return "ENTITY_DRILLDOWN";
  }
  return "SUMMARY";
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
          "I am restricted to Trend MR internal software analytics and your authorized business records only. I cannot answer external or general-knowledge questions.",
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
        "I can only search and analyze within Trend MR internal records (doctors, chemists, medicines, invoices, tours, collections, and software pages).",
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
      return "Enterprise intelligence across sales, MoM trends, receivables aging, team output, inventory, and chemist stock movement.";
    case Role.MD:
      return "Executive analytics across company sales trajectory, collections efficiency, team rankings, and approvals.";
    case Role.NSM:
    case Role.ZSM:
    case Role.RM:
    case Role.ASM:
      return "Hierarchy analytics strictly scoped to yourself and your reporting field representatives.";
    case Role.MR:
      return "Personal field performance cockpit: sales pace, overdue recovery, tour adherence, and chemist audits.";
    case Role.FINANCE:
      return "Finance intelligence across receivables aging, collection efficiency, invoices, and expense payouts.";
    case Role.WAREHOUSE:
      return "Warehouse analytics across SKU stock cover, out-of-stock risk, and dispatch pipeline.";
    case Role.HR:
      return "HR analytics across active staff attendance trends and leave backlog.";
    case Role.MARKETING:
      return "Marketing analytics across product demand velocity, doctor coverage, and segment traction.";
    case Role.DISTRIBUTOR:
      return "Distributor analytics strictly scoped to your stockist orders, invoices, and credit limit.";
    case Role.DOCTOR:
      return "Doctor portal summary strictly limited to your clinic engagements and product catalog.";
    default:
      return "Scoped internal Trend MR analytics workspace.";
  }
}

export function buildRoleStarterPrompts(role: Role): string[] {
  switch (role) {
    case Role.MR:
      return [
        "Forecast my monthly target pace and tell me what sales/day I need",
        "Analyze my aging risk & overdue chemists and suggest recovery priority",
        "Compare my sales and collections this month vs last month",
        "What should I focus on during today's tour stops?",
      ];
    case Role.ASM:
    case Role.RM:
    case Role.ZSM:
    case Role.NSM:
      return [
        "Compare my team's MTD sales, collections, and visits vs last month",
        "Analyze team target forecast and rank top performers",
        "Audit overdue chemist aging risk across my territory scope",
        "Review pending tour and expense approvals blocking field flow",
      ];
    case Role.ADMIN:
      return [
        "Executive Pulse: compare MTD revenue, collections & visits vs last month",
        "Risk Audit: analyze receivables aging & slow-moving chemist capital",
        "Analyze Chemist Leftover Movement & Territory Sell-Through",
        "Growth Playbook: suggest top high-ROI admin actions right now",
      ];
    case Role.DISTRIBUTOR:
      return [
        "Analyze my unpaid invoices, credit utilization, and order trend",
        "Compare my recent billing vs active credit limit",
      ];
    case Role.FINANCE:
      return [
        "Risk Audit: analyze 60+ day aging share and collection efficiency",
        "Compare MTD collections vs last month and pending expense load",
      ];
    case Role.WAREHOUSE:
      return [
        "Audit low-stock and out-of-stock SKUs with replenishment suggestions",
        "Analyze dispatch fulfillment across pending and shipped orders",
      ];
    case Role.HR:
      return [
        "Analyze today's attendance rate and pending leave backlog",
        "Suggest priority HR actions for today",
      ];
    default:
      return [
        "Executive summary of my permitted Trend MR analytics & suggestions",
        "Which Trend MR modules can I access?",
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
  activeScreen?: ActiveScreenContext | null;
  intents: QuestionIntent[];
  angle: QuestionAngle;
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

interface ScreenWorkflowEntry {
  pathPrefix: string;
  screenName: string;
  purpose: string;
  primaryIntents: QuestionIntent[];
  stepByStepWorkflow: string[];
  keyControls: string[];
  connectedHrefs: Array<{ href: string; reason: string }>;
  contextualPrompts: string[];
  keywords: RegExp;
  adminOnly?: boolean;
}

const SCREEN_WORKFLOW_CATALOG: ScreenWorkflowEntry[] = [
  {
    pathPrefix: "/tour-plans/new",
    screenName: "Plan Field Tour & Collection Capture",
    purpose: "Build beat-wise monthly/daily Doctor & Chemist routes while capturing chemist overdue collection commitments on every tour stop.",
    primaryIntents: ["TOURS_VISITS", "COLLECTIONS"],
    stepByStepWorkflow: [
      "Select Territory, date range, and add Doctor & Chemist stops onto the route.",
      "Review the live Chemist Collection Card on each chemist stop showing unpaid invoices & overdue ₹ balance.",
      "Record Expected Collection ₹, Payment Status, Promised Date, or immediate collection receipt before submitting for ASM approval.",
    ],
    keyControls: ["Territory Selector", "Chemist Collection Update Card", "Submit for Manager Approval"],
    connectedHrefs: [
      { href: "/tour-plans", reason: "Track approval status of submitted tour plans" },
      { href: "/mr/calls/new", reason: "Execute visits and log leftover medicine counts on approved stops" },
      { href: "/collections", reason: "View full aging breakdown across chemists" },
    ],
    contextualPrompts: [
      "Which overdue chemists should I add to today's tour plan?",
      "Walk me through updating chemist collection info while planning a tour",
      "Forecast my monthly target pace before planning stops",
    ],
    keywords: /\b(plan.*tour|tour.*collection|tour.?plan.?builder|chemist collection card)\b/i,
  },
  {
    pathPrefix: "/tour-plans",
    screenName: "Tour Plans & Approval Tracker",
    purpose: "Track monthly beat coverage, manager approvals (ASM/RM), and planned vs completed field visits.",
    primaryIntents: ["TOURS_VISITS"],
    stepByStepWorkflow: [
      "Verify approved tour dates and daily stop count against monthly visit quota.",
      "Review pending manager approvals or click Plan Field Tour to add missing beats.",
      "Cross-check visited stops against daily check-ins in Call Reports.",
    ],
    keyControls: ["Month Filter", "Approve/Reject (Managers)", "New Tour Plan"],
    connectedHrefs: [
      { href: "/tour-plans/new", reason: "Create new tour stops with collection updates" },
      { href: "/mr/calls/new", reason: "Check in on planned doctor and chemist visits" },
    ],
    contextualPrompts: [
      "How is my planned vs completed visit adherence this month?",
      "Explain the tour plan approval workflow",
    ],
    keywords: /\b(tour.?plan|approved tours|beat calendar)\b/i,
  },
  {
    pathPrefix: "/mr/calls/new",
    screenName: "Log Doctor / Chemist Call & Compulsory Leftover Audit",
    purpose: "Check in on Doctor or Chemist calls with mandatory leftover medicine shelf count submission for invoiced chemists.",
    primaryIntents: ["TOURS_VISITS", "STOCK_PRODUCTS", "COLLECTIONS"],
    stepByStepWorkflow: [
      "Choose Doctor or Chemist visit and capture detailing / product discussion notes.",
      "For any chemist with prior invoiced Trend MR medicines, enter exact leftover box/strip count per invoiced SKU (compulsory before submit).",
      "For non-invoiced chemists, log normal call feedback and submit; leftover audits feed Admin sell-through analytics automatically.",
    ],
    keyControls: ["Entity Picker", "Compulsory Leftover Medicine Inputs", "Call Submit"],
    connectedHrefs: [
      { href: "/mr/calls", reason: "Review submitted call logs" },
      { href: "/orders", reason: "Book repeat replenishment order when chemist stock runs low" },
    ],
    contextualPrompts: [
      "How does compulsory chemist leftover medicine update work during a visit?",
      "Show my MTD doctor vs chemist visit split and audits",
    ],
    keywords: /\b(leftover medicine|chemist.*audit|log.*call|visit.*leftover|stock count during visit)\b/i,
  },
  {
    pathPrefix: "/admin/chemist-movement",
    screenName: "Admin Chemist Leftover & Item Movement Progress",
    purpose: "Admin-only analytics cockpit tracking chemist sell-through %, slow-moving shelf capital, stock-out reorder opportunities, discrepancies, and territory blind spots.",
    primaryIntents: ["CHEMIST_MOVEMENT", "STOCK_PRODUCTS"],
    stepByStepWorkflow: [
      "Inspect Audit Coverage %, Overall Sell-Through %, Stock-Out Reorders, and Working Capital Tied in Slow Stock.",
      "Filter triage views (Reorder Ready, Discrepancy, Slow-Moving, Unaudited Blind Spots) or inspect by Territory.",
      "Export selective HTML Executive Brief, Excel (.xlsx), or CSV reports for leadership review.",
    ],
    keyControls: ["Triage Filter Chips", "Territory Performance Matrix", "Selective Excel/HTML/CSV Export"],
    connectedHrefs: [
      { href: "/orders", reason: "Convert stocked-out pairs into immediate refill orders" },
      { href: "/inventory", reason: "Check central warehouse SKU availability before reorders" },
    ],
    contextualPrompts: [
      "Analyze territory sell-through bottlenecks and stocked-out refill opportunities",
      "Which unaudited chemist pairs are oldest right now?",
      "Simulate clearing 50% of slow-moving shelf capital",
    ],
    keywords: /\b(chemist.*leftover|item movement|sell.?through|blind spot|slow.?moving)\b/i,
    adminOnly: true,
  },
  {
    pathPrefix: "/collections",
    screenName: "Collections & Credit Aging Control",
    purpose: "Monitor cash recovery efficiency, 0-30 / 31-60 / 61-90 / 90+ aging exposure, and high-risk party balances.",
    primaryIntents: ["COLLECTIONS", "INVOICES"],
    stepByStepWorkflow: [
      "Sort overdue accounts by aging bucket (60+ / 90+ days critical first) and credit limit utilization.",
      "Record incoming NEFT/Cheque/Cash receipts against open invoices to unlock blocked billing limits.",
      "Flag chronic overdue parties on MR Tour Plans so follow-ups happen before fresh dispatches.",
    ],
    keyControls: ["Aging Risk Filters", "Record Payment Modal", "Chemist Credit Utilization"],
    connectedHrefs: [
      { href: "/orders", reason: "Release refill orders once dues clear below cap" },
      { href: "/tour-plans/new", reason: "Assign collection targets into upcoming field tours" },
    ],
    contextualPrompts: [
      "What if we recover 50% of 60+ day overdue receivables?",
      "Analyze why receivables are aging and rank top 5 parties to collect first",
    ],
    keywords: /\b(collections page|aging buckets|credit limit recovery)\b/i,
  },
  {
    pathPrefix: "/orders",
    screenName: "Sales Orders, Invoicing & Dispatch Pipeline",
    purpose: "Book primary and secondary pharma orders, validate warehouse stock & credit limits, generate watermarked GST invoices, and share on WhatsApp.",
    primaryIntents: ["ORDERS_SALES", "INVOICES", "STOCK_PRODUCTS"],
    stepByStepWorkflow: [
      "Select Chemist or Stockist, add SKUs with quantities, and verify stock cover & credit headroom.",
      "Confirm order for dispatch and generate official watermarked GST invoice PDF.",
      "Use WhatsApp invoice share on the invoice screen to send instant bill & due alerts.",
    ],
    keyControls: ["Order Builder", "Status Confirmation", "Invoice PDF & WhatsApp Dispatch"],
    connectedHrefs: [
      { href: "/inventory", reason: "Verify central SKU stock before order confirmation" },
      { href: "/collections", reason: "Check unpaid balance before releasing credit orders" },
    ],
    contextualPrompts: [
      "Forecast month-end sales vs target and compute required daily booking",
      "Which top products are driving MTD revenue, and what is at low stock?",
    ],
    keywords: /\b(book.*order|order.*invoice|whatsapp invoice|watermarked)\b/i,
  },
  {
    pathPrefix: "/inventory",
    screenName: "Warehouse Inventory & SKU Replenishment",
    purpose: "Track Own Company PTR stock batch quantities, zero-stock outages, <= 50 unit low-stock warnings, and MRP/PTR pricing (strictly isolated from PCD).",
    primaryIntents: ["STOCK_PRODUCTS", "ORDERS_SALES"],
    stepByStepWorkflow: [
      "Monitor Company SKUs at 0 units (Out of Stock) and <= 50 units (Low Cover) daily.",
      "Prioritize inward restocking for high-velocity products before open orders stall.",
      "Switch to PCD Franchise Hub (/pcd) for exclusive PCD stock, monopoly agreements, and legal vault checks.",
    ],
    keyControls: ["Low-Stock Filter", "Stock Adjustment / Inward", "SKU Search"],
    connectedHrefs: [
      { href: "/pcd", reason: "Open exclusive PCD Franchise Model & Stock Hub" },
      { href: "/orders", reason: "View confirmed orders awaiting dispatch allocation" },
      { href: "/warehouse", reason: "Manage dispatch execution queue" },
    ],
    contextualPrompts: [
      "Audit out-of-stock and low-stock SKUs vs top revenue products",
      "Explain why order fulfillment could stall based on current stock",
    ],
    keywords: /\b(inventory|warehouse stock|low stock replenish)\b/i,
  },
  {
    pathPrefix: "/purchases",
    screenName: "Supplier Purchase Bills & Inward GRN",
    purpose: "Load full inward vendor GST invoices (IGST/CGST+SGST slabs, LR/Transport/E-Way Bill/IRN, Mfg maker, MM/YY expiry, Old->New MRP revisions) with strict Company vs PCD stock separation and automatic Accounts Payable GL posting.",
    primaryIntents: ["STOCK_PRODUCTS", "INVOICES"],
    stepByStepWorkflow: [
      "Select Target Pool (Company PTR Stock vs PCD Exclusive Stock for Admin) and Supplier profile (DL 20B/21B, GSTIN, Bank/IFSC, 24% penalty terms).",
      "Upload .xlsx/.csv line sheet OR pin an image/PDF invoice side-by-side in Split-Screen mode and fill all batch/MRP/tax fields.",
      "Post GRN to create ProductBatch lots, update stock quantities atomically, archive bill to DMS, and post Debit 1200 Inventory / Debit 1301-1303 Input GST / Credit 2001 Accounts Payable.",
    ],
    keyControls: ["Split-Screen Bill Loader", "Multi-Batch & Old/New MRP Tracker", "Supplier Payment Settlement (AP 2001)", "5-Format Purchase Register Export"],
    connectedHrefs: [
      { href: "/inventory", reason: "Inspect Company PTR stock & multi-batch lots" },
      { href: "/pcd", reason: "Manage exclusive PCD stock and franchise dispatches" },
      { href: "/finance/journal", reason: "Verify auto-posted Input GST and Accounts Payable journal entries" },
      { href: "/dms", reason: "Inspect archived inward vendor invoice copies" },
    ],
    contextualPrompts: [
      "Summarize vendor payables due and overdue invoices with 24% interest exposure",
      "Check incoming batches with MRP revisions or upcoming expiry within 90 days",
    ],
    keywords: /\b(purchase|grn|supplier|vendor|inward|batch|old mrp|new mrp|igst|accounts payable)\b/i,
    adminOnly: true,
  },
  {
    pathPrefix: "/pcd",
    screenName: "PCD Franchise Model & Exclusive Stock Hub",
    purpose: "Admin-only exclusive PCD catalog stock, franchise net billing rates, monopoly district allocations, 6-point DMS legal gate, and PCD-only reporting.",
    primaryIntents: ["STOCK_PRODUCTS", "ORDERS_SALES"],
    stepByStepWorkflow: [
      "Add exclusive PCD products (`inventoryScope: PCD`) with PCD net base rate, MOQ, scheme (e.g. 10+1), and promo kit without clashing with Company PTR stocks.",
      "Lock district monopoly agreements and verify all 6 mandatory statutory DMS legal documents (20B/21B DL, GST, PAN, Signed Agreement, Security Cheque).",
      "Execute GST-ready PCD primary dispatches and extract 5-format PCD-only Excel/CSV/HTML/PDF/JSON reports.",
    ],
    keyControls: ["Exclusive PCD Rate Card", "Monopoly Territory Locks", "6-Point DMS Legal Gate", "5-Format PCD Reports"],
    connectedHrefs: [
      { href: "/dms?legalOnly=true", reason: "Inspect and verify all PCD statutory legal files in DMS Vault" },
      { href: "/reports?category=PCD+Franchise", reason: "Extract PCD-exclusive BI reports without company stock" },
      { href: "/entities?tab=DISTRIBUTOR", reason: "Manage Distributor / Franchisee master entities" },
      { href: "/territories", reason: "Check HQ & District territory alignments" },
    ],
    contextualPrompts: [
      "List PCD monopoly agreements pending legal verification",
      "Summarize exclusive PCD stock value and recent dispatches",
    ],
    keywords: /\b(pcd|monopoly|franchise|drug license 20b|21b)\b/i,
    adminOnly: true,
  },
  {
    pathPrefix: "/asm",
    screenName: "ASM Area Command & Team Field Operations",
    purpose: "Track subordinated MR sales vs target, team field visit velocity, pending approvals, and downloadable selective Team Field Command reports.",
    primaryIntents: ["ORDERS_SALES", "HR_ATTENDANCE", "COLLECTIONS"],
    stepByStepWorkflow: [
      "Review scoped team leaderboard MTD sales and visit spread across MRs.",
      "Clear pending MR Tour Plans and Stage-1 Expense Claims quickly so field momentum never stalls.",
      "Select specific report modules in Team Field Command to download customized management briefs.",
    ],
    keyControls: ["Team Leaderboard", "Approval Queues", "Selective Field Command Download"],
    connectedHrefs: [
      { href: "/tour-plans", reason: "Review & approve MR tour routes" },
      { href: "/expenses", reason: "Process pending MR expense claims" },
    ],
    contextualPrompts: [
      "Compare my team's sales and visits MTD vs last month and spot coaching gaps",
      "Why is team target pace behind or ahead right now?",
    ],
    keywords: /\b(team field command|asm dashboard|manager approval)\b/i,
  },
  {
    pathPrefix: "/admin/ptr-calculator",
    screenName: "PTR / PTS & Margin Calculator",
    purpose: "Calculate pharma MRP -> PTR -> PTS margin structure across GST rates and stockist discounts.",
    primaryIntents: ["STOCK_PRODUCTS", "ORDERS_SALES"],
    stepByStepWorkflow: [
      "Enter MRP, GST %, retailer margin %, and stockist margin % to verify exact PTR/PTS.",
      "Cross-check net realization against catalog PTS before publishing trade schemes.",
    ],
    keyControls: ["MRP/GST Inputs", "Margin Breakup", "Scheme Comparison"],
    connectedHrefs: [
      { href: "/simulator", reason: "Run full scheme volume & ROI simulation" },
      { href: "/admin/profit-testing", reason: "Verify medicine net profitability matrix" },
    ],
    contextualPrompts: [
      "Compare our top revenue products MTD and active pricing margin focus",
      "How does PTR/PTS pricing connect to Simulator and Orders?",
    ],
    keywords: /\b(ptr calculator|pts margin|retailer margin)\b/i,
  },
  {
    pathPrefix: "/finance",
    screenName: "Finance, Journal & Accounting Reports",
    purpose: "Oversee cash conversion efficiency, receivables aging, double-entry journals, Trial Balance, P&L, Balance Sheet, and expense approvals.",
    primaryIntents: ["COLLECTIONS", "INVOICES", "EXPENSES"],
    stepByStepWorkflow: [
      "Monitor MTD Cash Conversion (Collections / Invoiced Sales) and 60+ day aging exposure.",
      "Audit Accounts Jotter entries, Trial Balance, P&L, and Balance Sheet exports.",
      "Finalize Stage-3 Finance approval on employee expense claims.",
    ],
    keyControls: ["Financial Statements", "Receivables Aging", "Expense Final Sign-off"],
    connectedHrefs: [
      { href: "/collections", reason: "Drill down into party-wise overdue aging" },
      { href: "/expenses", reason: "Clear Stage-3 finance expense queue" },
    ],
    contextualPrompts: [
      "What if we collect 50% of chronic 60+ day overdue balances?",
      "Analyze cash conversion ratio vs sales and pending expense load",
    ],
    keywords: /\b(finance reports|balance sheet|trial balance|accounts jotter)\b/i,
  },
];

export function resolveActiveScreenWorkflow(
  currentPath: string | undefined,
  accessibleModules: AccessibleModuleSummary[],
  role: Role,
  queryForFallbackMatch?: string
): ActiveScreenContext | null {
  const path = (currentPath || "").trim();
  const findConnected = (hrefs: Array<{ href: string; reason: string }>) =>
    hrefs
      .map((item) => {
        const mod = accessibleModules.find(
          (m) => m.href === item.href || m.href.startsWith(`${item.href}/`)
        );
        return mod ? { label: mod.label, href: mod.href, reason: item.reason } : null;
      })
      .filter((x): x is { label: string; href: string; reason: string } => Boolean(x));

  const sortedCatalog = [...SCREEN_WORKFLOW_CATALOG].sort(
    (a, b) => b.pathPrefix.length - a.pathPrefix.length
  );

  // 1. Direct currentPath match (ignoring /ai-assistant standalone hub unless query names another module)
  if (path && !path.startsWith("/ai-assistant")) {
    const matched = sortedCatalog.find(
      (entry) => path === entry.pathPrefix || path.startsWith(`${entry.pathPrefix}/`) || path.startsWith(entry.pathPrefix)
    );
    if (matched) {
      if (matched.adminOnly && role !== Role.ADMIN) return null;
      const isPermitted =
        role === Role.ADMIN ||
        accessibleModules.some(
          (m) =>
            path.startsWith(m.href) ||
            m.href.startsWith(matched.pathPrefix) ||
            path.startsWith(`/${role.toLowerCase()}`)
        );
      if (isPermitted) {
        return {
          path,
          screenName: matched.screenName,
          purpose: matched.purpose,
          primaryIntents: matched.primaryIntents,
          stepByStepWorkflow: matched.stepByStepWorkflow,
          keyControls: matched.keyControls,
          connectedScreens: findConnected(matched.connectedHrefs),
          contextualPrompts: matched.contextualPrompts,
        };
      }
    }

    // Dynamic fallback for newly added DB AppModule routes not hardcoded in catalog
    const dynamicMod = accessibleModules
      .filter((m) => m.href && m.href !== "/" && path.startsWith(m.href))
      .sort((a, b) => b.href.length - a.href.length)[0];
    if (dynamicMod) {
      return {
        path,
        screenName: dynamicMod.label,
        purpose: `Active Trend MR ${dynamicMod.category} workspace (${dynamicMod.label}).`,
        primaryIntents: ["OVERVIEW"],
        stepByStepWorkflow: [
          `Review live ${dynamicMod.label} data records scoped to your ${role} role.`,
          "Use Trend MR Gemini AI anytime via Ask to forecast, compare MoM trends, or audit risks related to this module.",
        ],
        keyControls: [dynamicMod.label],
        connectedScreens: [],
        contextualPrompts: [
          `Give me an executive summary and suggestions relevant to ${dynamicMod.label}`,
          "Compare this month vs last month performance",
        ],
      };
    }
  }

  // 2. Query-based workflow discovery when user asks how a workflow works from /ai-assistant
  if (queryForFallbackMatch) {
    const qMatched = sortedCatalog.find((entry) => {
      if (entry.adminOnly && role !== Role.ADMIN) return false;
      return entry.keywords.test(queryForFallbackMatch);
    });
    if (qMatched) {
      const hasAccess =
        role === Role.ADMIN ||
        accessibleModules.some((m) => m.href.startsWith(qMatched.pathPrefix) || qMatched.pathPrefix.startsWith(m.href));
      if (hasAccess) {
        return {
          path: qMatched.pathPrefix,
          screenName: qMatched.screenName,
          purpose: qMatched.purpose,
          primaryIntents: qMatched.primaryIntents,
          stepByStepWorkflow: qMatched.stepByStepWorkflow,
          keyControls: qMatched.keyControls,
          connectedScreens: findConnected(qMatched.connectedHrefs),
          contextualPrompts: qMatched.contextualPrompts,
        };
      }
    }
  }

  return null;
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

export function buildVisualCharts(
  _question: string,
  angle: QuestionAngle,
  context: InternalContextSnapshot,
  mode: AiAnalysisMode
): AiChartSpec[] {
  const s = context.rawSignals || {};
  const charts: AiChartSpec[] = [];
  const intents = context.intents;

  // 1. Aging Risk Waterfall Chart (collections / risk / finance / MR / managers / admin)
  const agingBuckets = [
    { label: "0-30 Days (Current)", val: s.aging0To30 ?? 0, tone: "good" as const },
    { label: "31-60 Days", val: s.aging31To60 ?? 0, tone: "warn" as const },
    { label: "61-90 Days", val: s.aging61To90 ?? 0, tone: "danger" as const },
    { label: "90+ Days Critical", val: s.aging90Plus ?? 0, tone: "danger" as const },
  ];
  const agingTotal = agingBuckets.reduce((sum, b) => sum + b.val, 0);
  if (
    agingTotal > 0 &&
    (intents.includes("COLLECTIONS") || intents.includes("INVOICES") || angle === "RISK" || mode === "DEEP")
  ) {
    charts.push({
      title: "Receivables Aging Risk Distribution",
      subtitle: `Total Exposure: ${inrText(agingTotal)}`,
      kind: "STACKED_BAR",
      items: agingBuckets.map((b) => ({
        label: b.label,
        value: b.val,
        displayValue: inrCompact(b.val),
        pct: Math.round((b.val / agingTotal) * 1000) / 10,
        tone: b.tone,
      })),
    });
  }

  // 2. Top Overdue Accounts Bar Chart
  if (
    s.topOverdueList &&
    s.topOverdueList.length > 0 &&
    (intents.includes("COLLECTIONS") || angle === "RISK" || angle === "STRATEGY")
  ) {
    const maxAmt = Math.max(...s.topOverdueList.map((c) => c.amount), 1);
    charts.push({
      title: "Top Overdue Chemist Exposure",
      subtitle: "Ranked by rupee balance pending",
      kind: "BAR",
      items: s.topOverdueList.slice(0, 5).map((c) => ({
        label: `${c.name} (${c.unpaidCount} inv)`,
        value: c.amount,
        displayValue: inrText(c.amount),
        pct: Math.max(8, Math.round((c.amount / maxAmt) * 100)),
        tone: c.risk === "CRITICAL" || c.risk === "HIGH" ? "danger" : "warn",
      })),
    });
  }

  // 3. MoM Trajectory Bar Chart (when comparing or forecasting)
  if (
    (s.mtdSales !== undefined || s.mtdCollections !== undefined) &&
    (angle === "COMPARE" || angle === "FORECAST" || intents.includes("ORDERS_SALES") || intents.includes("OVERVIEW"))
  ) {
    const compItems: AiChartSpec["items"] = [];
    if ((s.mtdSales ?? 0) > 0 || (s.prevMonthSales ?? 0) > 0) {
      const m = Math.max(s.mtdSales ?? 0, s.prevMonthSales ?? 0, 1);
      compItems.push(
        { label: "Sales MTD", value: s.mtdSales ?? 0, displayValue: inrCompact(s.mtdSales ?? 0), pct: Math.round(((s.mtdSales ?? 0) / m) * 100), tone: "good" },
        { label: "Sales Last Month", value: s.prevMonthSales ?? 0, displayValue: inrCompact(s.prevMonthSales ?? 0), pct: Math.round(((s.prevMonthSales ?? 0) / m) * 100), tone: "default" }
      );
    }
    if ((s.mtdCollections ?? 0) > 0 || (s.prevMonthCollections ?? 0) > 0) {
      const cMax = Math.max(s.mtdCollections ?? 0, s.prevMonthCollections ?? 0, 1);
      compItems.push(
        { label: "Collected MTD", value: s.mtdCollections ?? 0, displayValue: inrCompact(s.mtdCollections ?? 0), pct: Math.round(((s.mtdCollections ?? 0) / cMax) * 100), tone: "good" },
        { label: "Collected Last Mo", value: s.prevMonthCollections ?? 0, displayValue: inrCompact(s.prevMonthCollections ?? 0), pct: Math.round(((s.prevMonthCollections ?? 0) / cMax) * 100), tone: "default" }
      );
    }
    if (compItems.length > 0 && charts.length < 2) {
      charts.push({
        title: "Current Month vs Last Month Velocity",
        subtitle: `Day ${s.daysElapsedInMonth ?? 1} of ${s.daysInMonth ?? 30}`,
        kind: "BAR",
        items: compItems,
      });
    }
  }

  // 4. Territory Sell-Through Bar Chart (ADMIN movement)
  if (
    context.role === Role.ADMIN &&
    s.territoryMetrics &&
    s.territoryMetrics.length > 0 &&
    (intents.includes("CHEMIST_MOVEMENT") || angle === "COMPARE")
  ) {
    charts.push({
      title: "Territory Sell-Through Velocity",
      subtitle: "% of audited chemist supplies sold through",
      kind: "BAR",
      items: s.territoryMetrics.slice(0, 5).map((t) => ({
        label: `${t.name} (Cov ${t.auditCoveragePct}%)`,
        value: t.sellThroughPct,
        displayValue: `${t.sellThroughPct}% · ${inrCompact(t.movedValue)}`,
        pct: Math.max(6, Math.round(t.sellThroughPct)),
        tone: t.sellThroughPct >= 65 ? "good" : t.sellThroughPct >= 35 ? "warn" : "danger",
      })),
    });
  }

  // 5. Team Performers Leaderboard Chart (ASM..NSM / ADMIN / MD)
  if (
    s.teamPerformers &&
    s.teamPerformers.length > 1 &&
    (intents.includes("HR_ATTENDANCE") || intents.includes("ORDERS_SALES") || angle === "COMPARE") &&
    charts.length < 2
  ) {
    const maxRev = Math.max(...s.teamPerformers.map((p) => p.revenue), 1);
    charts.push({
      title: "Scoped Team Sales Ranking (MTD)",
      subtitle: "Invoiced revenue & visit activity",
      kind: "BAR",
      items: s.teamPerformers.slice(0, 5).map((p, idx) => ({
        label: `${p.name} (${p.visits}v)`,
        value: p.revenue,
        displayValue: inrCompact(p.revenue),
        pct: Math.max(8, Math.round((p.revenue / maxRev) * 100)),
        tone: idx === 0 ? "good" : "default",
      })),
    });
  }

  // 6. Top Products Revenue Chart
  if (
    s.topProducts &&
    s.topProducts.length > 0 &&
    (intents.includes("STOCK_PRODUCTS") || angle === "STRATEGY") &&
    charts.length < 2
  ) {
    const maxP = Math.max(...s.topProducts.map((p) => p.revenue), 1);
    charts.push({
      title: "Top Revenue Products MTD",
      subtitle: "Units billed & invoiced value",
      kind: "BAR",
      items: s.topProducts.slice(0, 5).map((p) => ({
        label: `${p.name} (${p.units}u)`,
        value: p.revenue,
        displayValue: inrCompact(p.revenue),
        pct: Math.max(8, Math.round((p.revenue / maxP) * 100)),
        tone: "good",
      })),
    });
  }

  return charts.slice(0, 2);
}

export interface ScenarioSimulationResult {
  summaryLine: string;
  analysisBullet: string;
  suggestion?: AiSuggestion;
  chart?: AiChartSpec;
  metricsCards?: AiInsightMetric[];
}

function parseScenarioValue(question: string): { pct?: number; amount?: number } {
  const pctMatch = question.match(/(\d+(?:\.\d+)?)\s*%/);
  const pct = pctMatch ? Number(pctMatch[1]) : undefined;

  const lakhMatch = question.match(/(\d+(?:\.\d+)?)\s*(?:l|lac|lakh|lakhs)\b/i);
  const kMatch = question.match(/(\d+(?:\.\d+)?)\s*k\b/i);
  const rsMatch = question.match(/(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d+)?)/i);

  let amount: number | undefined;
  if (lakhMatch) amount = Math.round(Number(lakhMatch[1]) * 100000);
  else if (kMatch) amount = Math.round(Number(kMatch[1]) * 1000);
  else if (rsMatch) amount = Math.round(Number(rsMatch[1].replace(/,/g, "")));

  return { pct, amount };
}

export function runScenarioSimulation(
  question: string,
  context: InternalContextSnapshot
): ScenarioSimulationResult | null {
  const s = context.rawSignals || {};
  const q = question.toLowerCase();
  const parsed = parseScenarioValue(question);

  // Slow-moving chemist shelf capital scenario (ADMIN only)
  if (
    context.role === Role.ADMIN &&
    /\b(slow|shelf|leftover|movement|capital)\b/i.test(q) &&
    (s.slowMovingCapitalValue ?? 0) > 0
  ) {
    const cap = s.slowMovingCapitalValue!;
    const pctVal = Math.min(100, Math.max(5, parsed.pct ?? 50));
    const freed = Math.round(cap * (pctVal / 100));
    const rem = Math.max(0, cap - freed);

    return {
      summaryLine: `What-If Shelf Liquidation (${pctVal}% Scenario): Converting **${pctVal}%** of slow-moving retail shelf stock frees **${inrText(freed)}** in tied working capital, bringing blocked capital down from ${inrText(cap)} to **${inrText(rem)}**.`,
      analysisBullet: `Scenario Impact: Clearing ${pctVal}% of ${s.slowMovingCount ?? 0} stalled lines unlocks ${inrText(freed)} liquidity and lifts repeat stock rotation.`,
      suggestion: {
        priority: "HIGH",
        title: `Run redistribution drive to free ${inrCompact(freed)} shelf capital`,
        detail: `Target the ${s.slowMovingCount ?? 0} slow-moving chemist lines (>14d, <20% sell-through) via Doctor detailing focus or stockist rotation.`,
        impactBadge: `Scenario +${inrCompact(freed)}`,
        ...permittedAction(context.accessibleModules, "/admin/chemist-movement", "Movement Tracker"),
      },
      chart: {
        title: `What-If Shelf Capital Scenario (${pctVal}%)`,
        subtitle: "Current tied capital vs simulated release",
        kind: "BAR",
        items: [
          { label: "Current Tied Capital", value: cap, displayValue: inrCompact(cap), pct: 100, tone: "warn" },
          { label: "Simulated Freed Cash", value: freed, displayValue: inrCompact(freed), pct: Math.max(8, Math.round((freed / cap) * 100)), tone: "good" },
          { label: "Remaining Tied", value: rem, displayValue: inrCompact(rem), pct: Math.max(4, Math.round((rem / cap) * 100)), tone: "default" },
        ],
      },
    };
  }

  // Overdue recovery / collections What-If scenario
  if (
    /\b(collect|recover|dues|overdue|aging|clear|payment|cash|credit)\b/i.test(q) &&
    (s.totalOutstanding ?? 0) > 0
  ) {
    const totalDue = s.totalOutstanding!;
    const mtdColl = s.mtdCollections ?? 0;
    const mtdSales = s.mtdSales ?? 0;
    const basePool = /\b(60\+|aging|chronic)\b/i.test(q) && (s.aging60Plus ?? 0) > 0
      ? s.aging60Plus!
      : totalDue;
    const recovered = parsed.amount
      ? Math.min(totalDue, parsed.amount)
      : Math.round(basePool * ((Math.min(100, Math.max(5, parsed.pct ?? 50))) / 100));
    const afterDue = Math.max(0, totalDue - recovered);
    const projectedColl = mtdColl + recovered;
    const convBefore = mtdSales > 0 ? Math.round((mtdColl / mtdSales) * 100) : 0;
    const convAfter = mtdSales > 0 ? Math.round((projectedColl / mtdSales) * 100) : 0;
    const maxChart = Math.max(totalDue, projectedColl, 1);

    return {
      summaryLine: `What-If Collection Simulation: Recovering **${inrText(recovered)}** drops open overdue from ${inrText(totalDue)} down to **${inrText(afterDue)}**, lifting MTD cash collected to **${inrText(projectedColl)}**${
        mtdSales > 0 ? ` (cash conversion improves from ${convBefore}% to **${convAfter}%**)` : ""
      }.`,
      analysisBullet: `Collection Simulation: +${inrText(recovered)} inflow reduces receivables by ${Math.round((recovered / totalDue) * 100)}% and restores chemist order headroom.`,
      suggestion: {
        priority: "HIGH",
        title: `Execute ${inrCompact(recovered)} recovery simulation plan`,
        detail: `${s.topOverdueChemistName ? `Start with ${s.topOverdueChemistName} (${inrText(s.topOverdueChemistAmount ?? 0)}) and next highest 60+ day accounts.` : "Target top aging invoices first via Tour Collection updates."}`,
        impactBadge: `Cash ${convBefore}%→${convAfter}%`,
        ...permittedAction(
          context.accessibleModules,
          context.role === Role.MR ? "/tour-plans/new" : "/collections",
          context.role === Role.MR ? "Plan Field Tour" : "Collections"
        ),
      },
      chart: {
        title: "What-If Receivables & Cash Simulation",
        subtitle: `Simulated inflow of ${inrCompact(recovered)}`,
        kind: "BAR",
        items: [
          { label: "Current Open Due", value: totalDue, displayValue: inrCompact(totalDue), pct: Math.round((totalDue / maxChart) * 100), tone: "danger" },
          { label: "Simulated Open Due", value: afterDue, displayValue: inrCompact(afterDue), pct: Math.max(4, Math.round((afterDue / maxChart) * 100)), tone: "warn" },
          { label: "MTD Cash Before", value: mtdColl, displayValue: inrCompact(mtdColl), pct: Math.max(4, Math.round((mtdColl / maxChart) * 100)), tone: "default" },
          { label: "MTD Cash After", value: projectedColl, displayValue: inrCompact(projectedColl), pct: Math.round((projectedColl / maxChart) * 100), tone: "good" },
        ],
      },
      metricsCards: [
        { label: "Simulated Recovery", value: inrText(recovered), delta: `${Math.round((recovered / totalDue) * 100)}% of due`, tone: "good" },
        { label: "Post-Sim Due", value: inrText(afterDue), tone: afterDue > 0 ? "warn" : "good" },
        { label: "Projected Cash MTD", value: inrText(projectedColl), delta: mtdSales > 0 ? `${convAfter}% conv` : undefined, tone: "good" },
        { label: "Current Daily Pace", value: inrText(Math.round((s.mtdSales ?? 0) / Math.max(1, s.daysElapsedInMonth ?? 1))), tone: "default" },
      ],
    };
  }

  // Sales / Target acceleration What-If scenario
  if ((s.monthlyTarget ?? 0) > 0 || (s.mtdSales ?? 0) > 0) {
    const mtdSales = s.mtdSales ?? 0;
    const target = s.monthlyTarget ?? 0;
    const elapsed = Math.max(1, s.daysElapsedInMonth ?? 1);
    const remaining = Math.max(1, s.daysRemainingInMonth ?? 1);
    const totalDays = Math.max(elapsed + remaining, s.daysInMonth ?? 30);
    const curDaily = Math.round(mtdSales / elapsed);
    const baselineProjected = Math.round((mtdSales / elapsed) * totalDays);

    let simulatedMonthEnd = target > 0 ? target : Math.round(baselineProjected * 1.2);
    if (parsed.pct !== undefined && /\b(reach|hit|achieve|target)\b/i.test(q) && target > 0) {
      simulatedMonthEnd = Math.round(target * (parsed.pct / 100));
    } else if (parsed.pct !== undefined) {
      simulatedMonthEnd = Math.round(baselineProjected * (1 + parsed.pct / 100));
    } else if (parsed.amount !== undefined) {
      simulatedMonthEnd = Math.round(baselineProjected + parsed.amount);
    }

    const neededRemaining = Math.max(0, simulatedMonthEnd - mtdSales);
    const reqDaily = Math.round(neededRemaining / remaining);
    const liftPerDay = Math.max(0, reqDaily - curDaily);
    const simAchPct = target > 0 ? Math.round((simulatedMonthEnd / target) * 1000) / 10 : 100;
    const maxVal = Math.max(target, simulatedMonthEnd, baselineProjected, 1);

    return {
      summaryLine: `What-If Target Simulation: Reaching **${inrText(simulatedMonthEnd)}** (${target > 0 ? `${simAchPct}% of target` : "simulated goal"}) requires **${inrText(reqDaily)}/day** across the remaining ${remaining} day(s) — an uplift of **+${inrText(liftPerDay)}/day** over your current ${inrText(curDaily)}/day run rate.`,
      analysisBullet: `Run-Rate Scenario: Baseline pace projects ${inrText(baselineProjected)}; bridging the ${inrText(neededRemaining)} gap calls for ${inrText(reqDaily)}/day.`,
      suggestion: {
        priority: reqDaily > curDaily * 1.25 ? "HIGH" : "MEDIUM",
        title: `Add +${inrCompact(liftPerDay)}/day booking velocity over ${remaining} days`,
        detail: "Convert Tier-1 doctor prescriptions and repeat chemist refill orders daily while keeping collection holds clear.",
        impactBadge: `Target ${simAchPct}%`,
        ...permittedAction(context.accessibleModules, "/orders", "Orders"),
      },
      chart: {
        title: "What-If Month-End Sales Trajectory",
        subtitle: `Baseline vs simulated goal (${remaining}d left)`,
        kind: "BAR",
        items: [
          { label: "Baseline Run Rate", value: baselineProjected, displayValue: inrCompact(baselineProjected), pct: Math.max(6, Math.round((baselineProjected / maxVal) * 100)), tone: "warn" },
          { label: "Simulated Goal", value: simulatedMonthEnd, displayValue: inrCompact(simulatedMonthEnd), pct: Math.max(6, Math.round((simulatedMonthEnd / maxVal) * 100)), tone: "good" },
          ...(target > 0
            ? [{ label: "Monthly Target", value: target, displayValue: inrCompact(target), pct: Math.max(6, Math.round((target / maxVal) * 100)), tone: "default" as const }]
            : []),
        ],
      },
    };
  }

  return null;
}

export function detectCausalDiagnostics(context: InternalContextSnapshot): string[] {
  const s = context.rawSignals || {};
  const causes: string[] = [];
  const elapsed = Math.max(1, s.daysElapsedInMonth ?? 1);
  const totalDays = Math.max(elapsed + (s.daysRemainingInMonth ?? 0), s.daysInMonth ?? 30);
  const expectedRatio = elapsed / totalDays;
  const mtdSales = s.mtdSales ?? 0;
  const target = s.monthlyTarget ?? 0;
  const totalDue = s.totalOutstanding ?? 0;
  const aging60Plus = s.aging60Plus ?? 0;
  const mtdColl = s.mtdCollections ?? 0;
  const cashConv = mtdSales > 0 ? Math.round((mtdColl / mtdSales) * 100) : 100;

  if (target > 0 && mtdSales < target * expectedRatio * 0.95 && totalDue > 0 && (cashConv < 65 || aging60Plus > 0)) {
    causes.push(
      `Root Cause — Credit-Stalled Reorders: Sales pace is trailing elapsed-month parity while ${inrText(totalDue)} stays overdue (${cashConv}% cash conversion, ${inrText(aging60Plus)} aged 60+d). Clearing blocked party caps accelerates fresh order booking.`
    );
  } else if (totalDue > 0 && cashConv < 60 && mtdSales > 0) {
    causes.push(
      `Root Cause — Cash Collection Lag: Cash realization sits at ${cashConv}% of MTD billing (${inrText(mtdColl)} of ${inrText(mtdSales)}), leaving ${inrText(totalDue)} tied in receivables${
        s.topOverdueChemistName ? ` led by ${s.topOverdueChemistName}` : ""
      }.`
    );
  }

  if ((s.outOfStockCount ?? 0) + (s.lowStockCount ?? 0) > 0 && s.topProducts && s.topProducts.length > 0) {
    causes.push(
      `Root Cause — Supply vs Demand Tension: ${s.outOfStockCount ?? 0} SKU(s) hit 0 warehouse stock (${s.topLowStockName || "key line"}: ${s.topLowStockQty ?? 0} units) while ${s.topProducts[0].name} drives ${inrText(s.topProducts[0].revenue)} MTD — risking bill short-supply.`
    );
  }

  if (
    ((s.visitsGrowthPct ?? 0) < -5 || (s.pendingTours ?? 0) > 0 || (s.pendingLeaves ?? 0) > 0) &&
    ((s.mtdVisits ?? 0) > 0 || (s.activeEmployees ?? 0) > 0)
  ) {
    causes.push(
      `Root Cause — Coverage & Approval Drag: ${
        (s.visitsGrowthPct ?? 0) < 0 ? `Visits trended ${s.visitsGrowthPct}% MoM` : "Field cadence requires review"
      }${s.pendingTours ? `, with ${s.pendingTours} tour approval(s) pending` : ""}${
        s.pendingLeaves ? ` and ${s.pendingLeaves} leave request(s) open` : ""
      }.`
    );
  }

  if (context.role === Role.ADMIN && ((s.unauditedPairs ?? 0) > 0 || (s.slowMovingCapitalValue ?? 0) > 0)) {
    causes.push(
      `Root Cause — Shelf Visibility & Slow Rotation: ${s.unauditedPairs ?? 0} chemist-product pairs lack recent leftover audits${
        s.laggingAuditTerritory ? ` (lagging in ${s.laggingAuditTerritory})` : ""
      }, while ${inrText(s.slowMovingCapitalValue ?? 0)} remains slow-moving on retail shelves.`
    );
  }

  if (causes.length === 0 && (s.salesGrowthPct ?? 0) >= 0 && cashConv >= 65) {
    causes.push(
      `Healthy Operational Flywheel: Billing (${s.salesGrowthPct != null ? `${s.salesGrowthPct >= 0 ? "+" : ""}${s.salesGrowthPct}% MoM` : inrText(mtdSales)}) and ${cashConv}% cash conversion stay synchronized without critical bottlenecks.`
    );
  }

  return causes;
}

/**
 * Generates deep, non-repetitive mathematical insights and impact-ranked suggestions
 * tailored to the user's question angle, role, and live data signals.
 */
export function generateAnalysisAndSuggestions(
  _question: string,
  angle: QuestionAngle,
  context: InternalContextSnapshot,
  mode: AiAnalysisMode = "QUICK"
): { analysisPoints: string[]; suggestions: AiSuggestion[] } {
  const s = context.rawSignals || {};
  const analysisPoints: string[] = [];
  const suggestions: AiSuggestion[] = [];
  const intents = context.intents;
  const maxItems = mode === "DEEP" ? 5 : 3;

  // Entity-specific insights
  const matchedChemist = context.searchMatches.find((m) => m.kind === "CHEMIST");
  if (matchedChemist?.metadata) {
    const due = matchedChemist.metadata.outstanding ?? 0;
    const util = matchedChemist.metadata.utilizationPct ?? 0;
    const unpaid = matchedChemist.metadata.unpaidInvoicesCount ?? 0;
    if (due > 0) {
      analysisPoints.push(
        `${matchedChemist.title} has ${inrText(due)} overdue across ${unpaid} unpaid invoice(s)${
          util > 0 ? ` (${util}% of credit limit used — ${util >= 85 ? "near credit block" : "within cap"})` : ""
        }.`
      );
      suggestions.push({
        priority: util >= 80 || due >= 25000 ? "HIGH" : "MEDIUM",
        title: `Recover ${matchedChemist.title} oldest dues`,
        detail: `Prioritize clearing their ${unpaid} open invoice(s) on your next visit and log promised date / receipt via Tour Planner.`,
        impactBadge: `Unlocks ${inrCompact(due)}`,
        ...permittedAction(
          context.accessibleModules,
          context.role === Role.MR ? "/tour-plans/new" : "/collections",
          context.role === Role.MR ? "Plan Field Tour" : "Collections"
        ),
      });
    } else {
      analysisPoints.push(`${matchedChemist.title} carries zero overdue balance — strong candidate for order upsell.`);
      suggestions.push({
        priority: "QUICK_WIN",
        title: `Expand order basket with ${matchedChemist.title}`,
        detail: "Zero overdue risk lets you pitch high-margin core SKUs without credit holds.",
        impactBadge: "Clean Credit",
        ...permittedAction(context.accessibleModules, "/orders", "Orders"),
      });
    }
  }

  const matchedProduct = context.searchMatches.find((m) => m.kind === "PRODUCT");
  if (matchedProduct?.metadata && matchedProduct.metadata.stockQty !== undefined) {
    const qty = matchedProduct.metadata.stockQty;
    if (qty <= 50) {
      analysisPoints.push(`${matchedProduct.title} warehouse stock stands at ${qty} units (${qty === 0 ? "stock-out risk" : "low cover"}).`);
      if (context.role === Role.ADMIN || context.role === Role.WAREHOUSE) {
        suggestions.push({
          priority: qty === 0 ? "HIGH" : "MEDIUM",
          title: `Replenish ${matchedProduct.title} stock`,
          detail: `Only ${qty} units left centrally; trigger batch inward before incoming chemist orders stall.`,
          impactBadge: qty === 0 ? "0 Left" : `${qty} units left`,
          ...permittedAction(context.accessibleModules, "/inventory", "Inventory"),
        });
      }
    }
  }

  // Month-end projection + Target pace analytics
  const mtdSales = s.mtdSales ?? 0;
  const target = s.monthlyTarget ?? 0;
  const elapsed = Math.max(1, s.daysElapsedInMonth ?? 1);
  const remaining = Math.max(0, s.daysRemainingInMonth ?? 0);
  const totalDays = Math.max(elapsed + remaining, s.daysInMonth ?? 30);
  const currentDailyRate = mtdSales / elapsed;
  const projectedMonthEnd = Math.round(currentDailyRate * totalDays);

  if (mtdSales > 0 || target > 0) {
    if (target > 0) {
      const achPct = Math.round((mtdSales / target) * 1000) / 10;
      const expectedPacePct = Math.round((elapsed / totalDays) * 1000) / 10;
      const shortfall = Math.max(0, target - mtdSales);
      const reqDailyRate = remaining > 0 ? Math.round(shortfall / remaining) : Math.round(shortfall);
      const paceGapMultiplier = currentDailyRate > 0 ? Math.round((reqDailyRate / currentDailyRate) * 10) / 10 : 0;

      if (angle === "FORECAST" || angle === "COMPARE" || intents.includes("ORDERS_SALES") || intents.includes("OVERVIEW")) {
        analysisPoints.push(
          `Target Pacing: At ${inrText(currentDailyRate)}/day (${achPct}% vs ${expectedPacePct}% month elapsed), month-end run rate projects to ${inrText(projectedMonthEnd)} against target ${inrText(target)}.`
        );
        if (shortfall > 0 && remaining > 0) {
          suggestions.push({
            priority: reqDailyRate > currentDailyRate * 1.25 ? "HIGH" : "MEDIUM",
            title: `Step up billing to ${inrText(reqDailyRate)}/day over ${remaining} remaining day(s)`,
            detail: `Closing the ${inrText(shortfall)} gap requires ${paceGapMultiplier > 0 ? `${paceGapMultiplier}x current daily pace` : "consistent daily booking"}. Target high-moving repeat chemists and Tier-1 doctor prescriptions.`,
            impactBadge: `Gap ${inrCompact(shortfall)}`,
            ...permittedAction(context.accessibleModules, "/orders", "Orders"),
          });
        }
      }
    }

    // MoM Growth signal
    if (s.salesGrowthPct !== undefined && s.salesGrowthPct !== null) {
      const dir = s.salesGrowthPct >= 0 ? "up" : "down";
      analysisPoints.push(
        `Sales Momentum: ${dir} ${Math.abs(s.salesGrowthPct)}% vs last month's ${inrText(s.prevMonthSales ?? 0)}.`
      );
    }
  }

  // Cash Conversion Efficiency (MTD Collections / MTD Sales)
  const mtdCollections = s.mtdCollections ?? 0;
  if (mtdSales > 0 && (intents.includes("COLLECTIONS") || intents.includes("ORDERS_SALES") || angle === "FORECAST" || angle === "COMPARE")) {
    const convPct = Math.round((mtdCollections / mtdSales) * 100);
    analysisPoints.push(
      `Cash Conversion Ratio: ${convPct}% of MTD sales collected (${inrText(mtdCollections)} collected vs ${inrText(mtdSales)} billed).`
    );
    if (convPct < 60 && (s.totalOutstanding ?? 0) > 0) {
      suggestions.push({
        priority: "HIGH",
        title: `Raise collection conversion above 65%`,
        detail: `Only ${convPct}% of this month's billed revenue is realized in cash; tie every refill order to partial due settlement.`,
        impactBadge: `${convPct}% cash conv`,
        ...permittedAction(
          context.accessibleModules,
          context.role === Role.MR ? "/tour-plans/new" : "/collections",
          context.role === Role.MR ? "Tour Collections" : "Collections"
        ),
      });
    }
  }

  // Receivables Aging & Concentration Risk
  const totalOutstanding = s.totalOutstanding ?? 0;
  const aging60Plus = s.aging60Plus ?? 0;
  if (totalOutstanding > 0 && (intents.includes("COLLECTIONS") || intents.includes("INVOICES") || angle === "RISK" || angle === "STRATEGY" || intents.includes("OVERVIEW"))) {
    const highAgeShare = Math.round((aging60Plus / totalOutstanding) * 1000) / 10;
    if (aging60Plus > 0) {
      analysisPoints.push(
        `Chronic Overdue Share: ${highAgeShare}% of total dues (${inrText(aging60Plus)}) has aged past 60 days.`
      );
    }
    if (s.topOverdueChemistName && (s.topOverdueChemistAmount ?? 0) > 0) {
      const concPct = Math.round(((s.topOverdueChemistAmount ?? 0) / totalOutstanding) * 100);
      analysisPoints.push(
        `Single-Party Exposure: ${s.topOverdueChemistName} represents ${concPct}% (${inrText(s.topOverdueChemistAmount!)}) of receivables.`
      );
      if (!matchedChemist) {
        suggestions.push({
          priority: highAgeShare >= 25 || concPct >= 30 ? "HIGH" : "MEDIUM",
          title: `Prioritize ${s.topOverdueChemistName} recovery`,
          detail: `Clearing their open bills removes ${concPct}% of your portfolio risk and frees credit room for fresh orders.`,
          impactBadge: `Unlocks ${inrCompact(s.topOverdueChemistAmount!)}`,
          ...permittedAction(
            context.accessibleModules,
            context.role === Role.MR ? "/tour-plans/new" : "/collections",
            context.role === Role.MR ? "Schedule Collection" : "Collections"
          ),
        });
      }
    }
  }

  // Team Leaderboard gap (ASM..NSM / ADMIN / MD)
  if (s.teamPerformers && s.teamPerformers.length >= 2) {
    const top = s.teamPerformers[0];
    const bottom = s.teamPerformers[s.teamPerformers.length - 1];
    analysisPoints.push(
      `Team Spread: ${top.name} leads at ${inrText(top.revenue)} (${top.visits} visits) vs ${bottom.name} at ${inrText(bottom.revenue)} (${bottom.visits} visits).`
    );
    if (bottom.revenue < top.revenue * 0.4) {
      suggestions.push({
        priority: "MEDIUM",
        title: `Coach ${bottom.name} on call conversion & beat coverage`,
        detail: `${bottom.name} trails top rep ${top.name} by ${inrText(top.revenue - bottom.revenue)} MTD — review their tour plan doctor mix and chemist follow-ups.`,
        impactBadge: `Gap ${inrCompact(top.revenue - bottom.revenue)}`,
        ...permittedAction(context.accessibleModules, "/tour-plans", "Team Plans"),
      });
    }
  }

  // MR Tour & Visit Execution
  if (context.role === Role.MR && (intents.includes("TOURS_VISITS") || angle === "STRATEGY" || intents.includes("OVERVIEW"))) {
    const planned = s.todayPlannedStops ?? 0;
    const completed = s.todayVisits ?? 0;
    if (planned === 0) {
      suggestions.push({
        priority: "HIGH",
        title: "Lock in today's Doctor & Chemist tour route",
        detail: "Select chemists carrying dues while building the tour so collection follow-ups and leftover audits happen together.",
        impactBadge: "Today Action",
        ...permittedAction(context.accessibleModules, "/tour-plans/new", "Plan Field Tour"),
      });
    } else if (completed < planned) {
      suggestions.push({
        priority: "QUICK_WIN",
        title: `Finish ${planned - completed} remaining planned stop(s)`,
        detail: `${completed}/${planned} stops checked in today — complete remaining chemists to update leftover shelf counts cleanly.`,
        impactBadge: `${planned - completed} stops left`,
        ...permittedAction(context.accessibleModules, "/tour-plans", "Daily Schedule"),
      });
    }
  }

  // Approvals & Admin Movement & Stock
  if (context.role === Role.ADMIN && (s.stockOutReorderCount ?? 0) + (s.slowMovingCount ?? 0) + (s.unauditedPairs ?? 0) > 0) {
    const adminMovementSugs: AiSuggestion[] = [];
    if ((s.slowMovingCapitalValue ?? 0) > 0) {
      const slowPt = `Chemist Shelf Bottleneck: ${s.slowMovingCount ?? 0} slow-moving lines tie up ${inrText(s.slowMovingCapitalValue!)} on retail shelves (>14d, <20% sell-through).`;
      if (intents.includes("CHEMIST_MOVEMENT")) {
        analysisPoints.unshift(slowPt);
      } else {
        analysisPoints.push(slowPt);
      }
    }
    if ((s.stockOutReorderCount ?? 0) > 0) {
      adminMovementSugs.push({
        priority: "HIGH",
        title: `Reorder ${s.stockOutReorderCount} stocked-out chemist line(s) (~${s.suggestedTotalReorderUnits ?? 0} units)`,
        detail: `Chemist shelf stock hit 0 units on active SKUs — capture repeat refill orders before competitors fill the shelf.`,
        impactBadge: `+${s.suggestedTotalReorderUnits ?? 0} units`,
        ...permittedAction(context.accessibleModules, "/admin/chemist-movement", "Movement Tracker"),
      });
    }
    if ((s.unauditedPairs ?? 0) > 0) {
      adminMovementSugs.push({
        priority: (s.oldestUnauditedDays ?? 0) >= 14 ? "HIGH" : "MEDIUM",
        title: `Resolve ${s.unauditedPairs} unaudited chemist blind spots`,
        detail: `${s.laggingAuditTerritory ? `Audit coverage lags in ${s.laggingAuditTerritory} — ` : ""}oldest invoiced batch is ${s.oldestUnauditedDays ?? 0}d without MR count verification.`,
        impactBadge: `${s.unauditedPairs} blind spots`,
        ...permittedAction(context.accessibleModules, "/admin/chemist-movement", "Blind Spots"),
      });
    }
    if (intents.includes("CHEMIST_MOVEMENT")) {
      suggestions.unshift(...adminMovementSugs);
    } else {
      suggestions.push(...adminMovementSugs);
    }
  }

  if ((s.lowStockCount ?? 0) > 0 && (context.role === Role.ADMIN || context.role === Role.WAREHOUSE)) {
    suggestions.push({
      priority: (s.outOfStockCount ?? 0) > 0 ? "HIGH" : "MEDIUM",
      title: `Replenish ${s.lowStockCount} low warehouse SKU(s)`,
      detail: `${s.outOfStockCount ?? 0} SKU(s) are at 0 units${s.topLowStockName ? ` (${s.topLowStockName}: ${s.topLowStockQty ?? 0})` : ""}. Restock to avoid invoice short-supply.`,
      impactBadge: `${s.lowStockCount} low SKUs`,
      ...permittedAction(context.accessibleModules, "/inventory", "Inventory"),
    });
  }

  if (context.role === Role.HR && (s.pendingLeaves ?? 0) > 0) {
    suggestions.push({
      priority: "MEDIUM",
      title: `Review ${s.pendingLeaves} pending leave request(s)`,
      detail: `Staff attendance today is ${s.checkedInToday ?? 0}/${s.activeEmployees ?? 0}. Clearing leave approvals keeps beat planning accurate.`,
      impactBadge: `${s.pendingLeaves} pending`,
      ...permittedAction(context.accessibleModules, "/hrms", "HRMS"),
    });
  }

  if (context.role === Role.DISTRIBUTOR && (s.unpaidInvoicesTotal ?? 0) > 0) {
    suggestions.push({
      priority: "MEDIUM",
      title: `Reconcile ${s.unpaidInvoicesCount ?? 0} open GST invoice(s)`,
      detail: `Settling ${inrText(s.unpaidInvoicesTotal!)} preserves full distributor dispatch credit headroom.`,
      impactBadge: inrCompact(s.unpaidInvoicesTotal!),
      ...permittedAction(context.accessibleModules, "/distributor", "Distributor Portal"),
    });
  }

  if (angle === "DIAGNOSTIC" || mode === "DEEP") {
    const causes = detectCausalDiagnostics(context);
    if (angle === "DIAGNOSTIC") {
      analysisPoints.unshift(...causes);
    } else {
      for (const cause of causes) {
        analysisPoints.push(cause);
      }
    }
  }

  if (angle === "WORKFLOW_GUIDE" && context.activeScreen) {
    analysisPoints.unshift(
      `Active Module (${context.activeScreen.screenName}): ${context.activeScreen.purpose}`
    );
    for (const conn of context.activeScreen.connectedScreens.slice(0, 2)) {
      suggestions.push({
        priority: "QUICK_WIN",
        title: `Continue workflow in ${conn.label}`,
        detail: conn.reason,
        impactBadge: "Next Step",
        actionLabel: `Open ${conn.label}`,
        actionHref: conn.href,
      });
    }
  }

  return {
    analysisPoints: Array.from(new Set(analysisPoints)).slice(0, maxItems),
    suggestions: suggestions.slice(0, maxItems),
  };
}

/**
 * Angle-aware natural narrative composer so chat replies never repeat the exact same boilerplate phrasing.
 */
function composeAdaptiveHeadline(
  question: string,
  angle: QuestionAngle,
  context: InternalContextSnapshot,
  scenario?: ScenarioSimulationResult | null
): string {
  const s = context.rawSignals || {};
  const entityHits = context.searchMatches.filter((m) => m.kind !== "MODULE");

  if (angle === "SCENARIO" && scenario) {
    return scenario.summaryLine;
  }

  if (angle === "WORKFLOW_GUIDE" && context.activeScreen) {
    const scr = context.activeScreen;
    return `Software Guide — **${scr.screenName}** (${scr.path}): ${scr.purpose} Follow the structured execution checklist below to complete this workflow cleanly.`;
  }

  if (angle === "DIAGNOSTIC") {
    const causes = detectCausalDiagnostics(context);
    if (causes.length > 0) {
      return `Diagnostic Synthesis for **${context.userName}**: ${causes[0]}`;
    }
  }

  if (entityHits.length > 0 && angle === "ENTITY_DRILLDOWN") {
    const primary = entityHits[0];
    return `Here is the live profile and standing for **${primary.title}** (${primary.kind}): ${primary.precisionSummary || primary.subtitle}.`;
  }

  if (angle === "COMPARE" && (s.mtdSales !== undefined || s.mtdCollections !== undefined)) {
    const salesDir =
      s.salesGrowthPct != null
        ? `${s.salesGrowthPct >= 0 ? "+" : ""}${s.salesGrowthPct}%`
        : "n/a";
    const collDir =
      s.collectionsGrowthPct != null
        ? `${s.collectionsGrowthPct >= 0 ? "+" : ""}${s.collectionsGrowthPct}%`
        : "n/a";
    return `Month-over-Month Pulse for **${context.userName}**: MTD sales stand at **${inrText(s.mtdSales ?? 0)}** (${salesDir} vs last month's ${inrText(s.prevMonthSales ?? 0)}) while cash collections total **${inrText(s.mtdCollections ?? 0)}** (${collDir} vs last month).`;
  }

  if (angle === "FORECAST" && (s.monthlyTarget ?? 0) > 0) {
    const elapsed = Math.max(1, s.daysElapsedInMonth ?? 1);
    const totalDays = Math.max(elapsed + (s.daysRemainingInMonth ?? 0), s.daysInMonth ?? 30);
    const projected = Math.round(((s.mtdSales ?? 0) / elapsed) * totalDays);
    return `Month-End Trajectory (**Day ${elapsed}/${totalDays}**): At your current pace of **${inrText((s.mtdSales ?? 0) / elapsed)}/day**, you are tracking toward **${inrText(projected)}** against a monthly target of **${inrText(s.monthlyTarget ?? 0)}**.`;
  }

  if (angle === "RISK" && ((s.totalOutstanding ?? 0) > 0 || (s.lowStockCount ?? 0) > 0 || (s.discrepancyCount ?? 0) > 0)) {
    if ((s.totalOutstanding ?? 0) > 0) {
      const highShare = Math.round(((s.aging60Plus ?? 0) / s.totalOutstanding!) * 100);
      return `Portfolio Risk Audit: Total chemist receivables stand at **${inrText(s.totalOutstanding!)}**, with **${inrText(s.aging60Plus ?? 0)} (${highShare}%)** aged 60+ days${
        s.topOverdueChemistName ? ` — led by **${s.topOverdueChemistName}** (${inrText(s.topOverdueChemistAmount ?? 0)})` : ""
      }.`;
    }
  }

  if (angle === "STRATEGY") {
    return `Strategic Action Plan based on live **${context.role}** telemetry as of Day ${s.daysElapsedInMonth ?? 1} of the month${
      context.activeScreen ? ` while operating **${context.activeScreen.screenName}**` : ""
    } — ranked below by highest financial and operational impact for *"${question.trim()}"*.`;
  }

  return "";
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

  const screenBlock = context.activeScreen
    ? [
        `[ACTIVE_SCREEN]: ${context.activeScreen.screenName} (${context.activeScreen.path})`,
        `[SCREEN_PURPOSE]: ${context.activeScreen.purpose}`,
        `[WORKFLOW_STEPS]: ${JSON.stringify(context.activeScreen.stepByStepWorkflow)}`,
      ].join("\n")
    : "[ACTIVE_SCREEN]: General / AI Hub";

  return [
    "You are Trend MR Gemini AI, a highly software-adaptable, executive-grade copilot strictly for Trend MR pharma CRM/ERP.",
    `MODE: ${mode === "DEEP" ? "Deep Multi-Module Analytics" : "Crisp Precision Insights"} | ANGLE: ${context.angle}`,
    "INSTRUCTIONS:",
    "1. Adapt tone & framing dynamically to the active screen and exact angle (Scenario / Workflow Guide / Diagnostic Root-Cause / Forecast / Compare / Risk / Strategy / Entity Lookup) — never sound repetitive.",
    "2. Ground every number, rupee figure, %, and entity name strictly in [LIVE_METRICS], [PRECISE_FACTS], and [ANALYSIS_SIGNALS].",
    "3. Explain cross-module causal links (e.g., how aging impacts fresh billing, or how leftover shelf audits drive reorder velocity).",
    "4. INTERNAL SOFTWARE ONLY & RBAC: Never fabricate metrics or reference modules outside Permitted Pages.",
    "",
    `User: ${context.userName} (${context.role}) | IST: ${context.asOfIst}`,
    screenBlock,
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
      suggestions.push(`How do I update collection info for ${entityHit.title} on my tour?`);
    }
  } else if (entityHit?.kind === "PRODUCT") {
    suggestions.push("Analyze low stock SKUs and suggest replenishment");
  }

  if (context.activeScreen && context.angle !== "WORKFLOW_GUIDE") {
    suggestions.push(`Step-by-step workflow checklist for ${context.activeScreen.screenName}`);
  }
  if (context.angle !== "SCENARIO" && ((context.rawSignals.totalOutstanding ?? 0) > 0 || (context.rawSignals.monthlyTarget ?? 0) > 0)) {
    suggestions.push(
      (context.rawSignals.totalOutstanding ?? 0) > 0
        ? "What if we recover 50% of overdue receivables right now?"
        : "Simulate hitting 100% of monthly sales target"
    );
  }
  if (context.angle !== "DIAGNOSTIC") {
    suggestions.push("Why is my sales/collection pace at this level? Show root cause");
  }
  if (context.angle !== "FORECAST" && (context.rawSignals.monthlyTarget ?? 0) > 0) {
    suggestions.push("Forecast my monthly target run rate vs required daily sales");
  }
  if (context.angle !== "COMPARE") {
    suggestions.push("Compare MTD sales and collections vs last month");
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
  charts: AiChartSpec[];
  followUpPrompts: string[];
  speechSummary: string;
} {
  const q = question.toLowerCase();

  if (SHORT_GREETING_PATTERN.test(question.trim())) {
    const reply = `Hello ${context.userName}. I am Trend MR Gemini AI (${context.role}). Ask me to forecast targets, compare month-over-month sales, audit aging risk, inspect a chemist or SKU, or build today's priority playbook.`;
    return {
      reply,
      analysisPoints: [],
      suggestions: [],
      metricsCards: [],
      tables: [],
      charts: [],
      followUpPrompts: buildRoleStarterPrompts(context.role).slice(0, 3),
      speechSummary: formatForSpeech(reply),
    };
  }

  const mrCallLeftoverHowTo =
    context.role === Role.MR &&
    context.angle === "WORKFLOW_GUIDE" &&
    /\b(visit|call|update|enter|submit)\b/.test(q) &&
    !/\b(progress|tracking|admin|sell.?through|analytics|alerts|report)\b/.test(q);

  if (context.role !== Role.ADMIN && context.intents.includes("CHEMIST_MOVEMENT") && !mrCallLeftoverHowTo) {
    const blockedText =
      "Access restricted: Chemist Leftover & Item Movement tracking (/admin/chemist-movement) is available strictly to ADMIN accounts only. Field MRs can submit leftover medicine counts during chemist visits.";
    return {
      reply: blockedText,
      analysisPoints: [],
      suggestions: [],
      metricsCards: [],
      tables: [],
      charts: [],
      followUpPrompts: buildRoleStarterPrompts(context.role).slice(0, 3),
      speechSummary: formatForSpeech(blockedText),
    };
  }

  const scenarioResult =
    context.angle === "SCENARIO" ? runScenarioSimulation(question, context) : null;

  const sections: string[] = [];
  const metricsCards: AiInsightMetric[] = [];
  const tables: AiStructuredTable[] = [];

  const adaptiveOpening = composeAdaptiveHeadline(question, context.angle, context, scenarioResult);
  if (adaptiveOpening) {
    sections.push(adaptiveOpening);
  }

  if (context.activeScreen && (context.angle === "WORKFLOW_GUIDE" || context.intents.includes("NAVIGATION"))) {
    const scr = context.activeScreen;
    tables.unshift({
      title: `${scr.screenName} — Execution Workflow`,
      columns: ["Step", "Workflow Action"],
      rows: scr.stepByStepWorkflow.map((step, i) => [`Step ${i + 1}`, step]),
    });
    if (scr.keyControls.length > 0) {
      sections.push(`**Key Screen Controls**: ${scr.keyControls.join(" • ")}`);
    }
  }

  const entityHits = context.searchMatches.filter((m) => m.kind !== "MODULE");
  if (entityHits.length > 0 && context.angle !== "ENTITY_DRILLDOWN") {
    const detailedHits = entityHits.slice(0, 5).map((hit) =>
      hit.precisionSummary
        ? `• **${hit.kind} — ${hit.title}**: ${hit.precisionSummary}`
        : `• **${hit.kind} — ${hit.title}** (${hit.subtitle}${hit.badge ? `, ${hit.badge}` : ""})`
    );
    sections.push(`**Matching Records (${entityHits.length})**\n${detailedHits.join("\n")}`);
  } else if (entityHits.length > 1) {
    const detailedHits = entityHits.slice(1, 5).map((hit) =>
      hit.precisionSummary
        ? `• **${hit.kind} — ${hit.title}**: ${hit.precisionSummary}`
        : `• **${hit.kind} — ${hit.title}** (${hit.subtitle})`
    );
    sections.push(`**Additional Matches**\n${detailedHits.join("\n")}`);
  }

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

  if (intentFacts.length > 0 && (mode === "DEEP" || !adaptiveOpening || context.angle !== "STRATEGY")) {
    sections.push(
      mode === "DEEP"
        ? `**Supporting Metrics**\n${intentFacts.map((l) => `• ${l}`).join("\n")}`
        : intentFacts.slice(0, 3).join("\n")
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

  if (metricsCards.length === 0 || (context.intents.includes("OVERVIEW") && metricsCards.length < 4)) {
    const preferredOrder: QuestionIntent[] =
      context.angle === "RISK"
        ? ["COLLECTIONS", "INVOICES", "CHEMIST_MOVEMENT", "STOCK_PRODUCTS", "ORDERS_SALES", "EXPENSES"]
        : ["ORDERS_SALES", "COLLECTIONS", "TOURS_VISITS", "CHEMIST_MOVEMENT", "STOCK_PRODUCTS", "INVOICES", "HR_ATTENDANCE", "EXPENSES"];

    const candidateCards: AiInsightMetric[] = [];
    for (const intent of preferredOrder) {
      const list = context.intentMetrics[intent];
      if (!list) continue;
      for (const card of list) {
        if (!metricsCards.some((x) => x.label === card.label) && !candidateCards.some((x) => x.label === card.label)) {
          candidateCards.push(card);
        }
      }
    }

    // Prefer cards carrying MoM delta / key lead metrics first
    candidateCards.sort((a, b) => Number(Boolean(b.delta)) - Number(Boolean(a.delta)));
    for (const card of candidateCards) {
      if (metricsCards.length >= 4) break;
      metricsCards.push(card);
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

  const { analysisPoints, suggestions } = generateAnalysisAndSuggestions(
    question,
    context.angle,
    context,
    mode
  );
  if (scenarioResult) {
    if (scenarioResult.analysisBullet && !analysisPoints.includes(scenarioResult.analysisBullet)) {
      analysisPoints.unshift(scenarioResult.analysisBullet);
    }
    if (scenarioResult.suggestion) {
      suggestions.unshift(scenarioResult.suggestion);
    }
    if (scenarioResult.metricsCards && scenarioResult.metricsCards.length > 0 && metricsCards.length < 2) {
      metricsCards.splice(0, metricsCards.length, ...scenarioResult.metricsCards);
    }
  }

  const charts = buildVisualCharts(question, context.angle, context, mode);
  if (scenarioResult?.chart) {
    charts.unshift(scenarioResult.chart);
  }

  const moduleHits = context.searchMatches.filter((m) => m.kind === "MODULE");
  if (
    moduleHits.length > 0 &&
    (context.intents.includes("NAVIGATION") || mode === "DEEP")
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
      "**Tour Collection Workflow**: Open **Plan Field Tour** (/tour-plans/new), select Territory and Chemists to see live due badges, record any payment collected (`POST /api/mr/collections`), or save Expected ₹ / Status / Promised Date / Contact updates on the stop."
    );
  }

  const reply = sections.join("\n\n");

  const speechBits = [formatForSpeech(adaptiveOpening || reply)];
  if (analysisPoints[0]) speechBits.push(`Key analysis: ${formatForSpeech(analysisPoints[0])}`);
  if (suggestions[0]) {
    speechBits.push(
      `Top suggestion: ${formatForSpeech(suggestions[0].title)}. ${formatForSpeech(suggestions[0].detail)}`
    );
  }

  return {
    reply,
    analysisPoints: analysisPoints.slice(0, mode === "DEEP" ? 5 : 3),
    suggestions: suggestions.slice(0, mode === "DEEP" ? 5 : 3),
    metricsCards: metricsCards.slice(0, 4),
    tables: tables.slice(0, mode === "DEEP" ? 3 : 2),
    charts: charts.slice(0, 2),
    followUpPrompts: buildFollowUpSuggestions(question, context),
    speechSummary: formatForSpeech(speechBits.join(" ")),
  };
}
