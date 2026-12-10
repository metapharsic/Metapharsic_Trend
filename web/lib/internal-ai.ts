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
  /\b(their|them|its|it|that|this|those|these|same|above|previous|more details|break down|breakdown|show invoices|open invoices)\b/i;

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
]);

export function extractSearchTokens(query: string): string[] {
  const cleaned = (query || "")
    .toLowerCase()
    .replace(/[^a-z0-9\-_. ]+/g, " ")
    .split(/\s+/)
    .map((w) => w.trim())
    .filter((w) => w.length >= 2 && !SEARCH_STOP_WORDS.has(w));
  return Array.from(new Set(cleaned)).slice(0, 5);
}

/**
 * Gemini-style multi-turn coreference resolution: if user asks a follow-up like
 * "show their open invoices" or "break that down", carry forward entity tokens
 * from prior turns without overriding an explicit new entity in the current turn.
 */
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

  // Scan recent user messages (and assistant entity lines) backwards for entity tokens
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
        "What is my exact overdue balance, unpaid invoices, and MTD collection?",
        "Break down my visits today vs planned tour stops and monthly target achievement",
        "Which overdue chemists should I prioritize when creating today's tour?",
        "How do I update entity collection details while planning a tour?",
      ];
    case Role.ASM:
    case Role.RM:
    case Role.ZSM:
    case Role.NSM:
      return [
        "Analyze my team's MTD orders, sales vs target %, and collections",
        "How many tour plans and expense claims are pending my approval?",
        "Show top overdue chemists across my territory scope",
        "Where do I download selective Team Field Command reports?",
      ];
    case Role.ADMIN:
      return [
        "Give an executive breakdown of MTD revenue, collections, and unpaid invoices",
        "Analyze Chemist Leftover & Item Movement alerts with exact unit counts",
        "Show lowest stock SKUs in warehouse inventory with quantities",
        "How many pending tour plans, expense claims, and leaves need review?",
      ];
    case Role.DISTRIBUTOR:
      return [
        "Show my exact unpaid invoices table, total due, and credit limit",
        "Break down my active orders and total billed invoice value",
        "Where can I download my watermarked GST invoices?",
      ];
    case Role.DOCTOR:
      return [
        "How many MR engagement visits were logged at my clinic this month?",
        "Which Trend MR modules can I open in my portal?",
      ];
    case Role.FINANCE:
      return [
        "Analyze unpaid invoices, aging buckets (0-90+ days), and MTD collections",
        "Show expense claims pending approval with exact rupee totals",
      ];
    case Role.WAREHOUSE:
      return [
        "Show low stock products table with exact remaining quantities",
        "How many orders are pending, confirmed, shipped, and delivered?",
      ];
    case Role.HR:
      return [
        "Analyze today's attendance punch-ins vs total employees and pending leaves",
        "What percentage of staff checked in today?",
      ];
    default:
      return [
        "Summarize my permitted Trend MR metrics with exact numbers",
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
  intentAnswers: Partial<Record<QuestionIntent, string[]>>;
  intentMetrics: Partial<Record<QuestionIntent, AiInsightMetric[]>>;
  intentTables: Partial<Record<QuestionIntent, AiStructuredTable[]>>;
  highlights: string[];
  searchMatches: AiSearchMatch[];
  accessibleModules: AccessibleModuleSummary[];
}

export function buildSystemPrompt(context: InternalContextSnapshot, mode: AiAnalysisMode): string {
  const modulesText = context.accessibleModules
    .slice(0, 18)
    .map((m) => `- ${m.label} (${m.href})`)
    .join("\n");

  const searchText =
    context.searchMatches.length > 0
      ? context.searchMatches
          .slice(0, 8)
          .map(
            (m) =>
              `[${m.kind}] ${m.title} — ${m.subtitle}${m.badge ? ` (${m.badge})` : ""}${m.precisionSummary ? ` | ${m.precisionSummary}` : ""}`
          )
          .join("\n")
      : "None";

  return [
    "You are Trend MR Gemini AI Assistant, an internal intelligence partner strictly for Trend MR pharmaceutical CRM/ERP software.",
    `RESPONSE MODE: ${mode === "DEEP" ? "Deep Analysis (structured sections + actionable insights + exact figures)" : "Fast Precise Answer (concise, number-first summary)"}`,
    "STRICT RULES:",
    "1. ALWAYS answer the exact question using exact ₹ amounts, counts, percentages, and record names from [LIVE_METRICS], [PRECISE_FACTS], and [SEARCH_MATCHES].",
    "2. INTERNAL SOFTWARE ONLY & RBAC ISOLATION: Never answer general trivia/public topics or expose restricted role data.",
    context.role !== Role.ADMIN
      ? "3. ADMIN-ONLY ISOLATION: Chemist Leftover & Item Movement tracker (/admin/chemist-movement) is STRICTLY ADMIN ONLY."
      : "3. ADMIN ACCESS: Current user is ADMIN.",
    "4. ZERO HALLUCINATION: Never invent numbers.",
    "",
    `User: ${context.userName} (${context.role}) | IST: ${context.asOfIst}`,
    `[LIVE_METRICS]: ${JSON.stringify(context.metrics)}`,
    `[PRECISE_FACTS]: ${JSON.stringify(context.intentAnswers)}`,
    `[HIGHLIGHTS]: ${JSON.stringify(context.highlights)}`,
    `[SEARCH_MATCHES]:\n${searchText}`,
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
    suggestions.push(`Show open invoices and aging for ${entityHit.title}`);
    if (context.role === Role.MR || context.role === Role.ADMIN) {
      suggestions.push(`How do I update collection info for ${entityHit.title} while planning a tour?`);
    }
  } else if (entityHit?.kind === "PRODUCT") {
    suggestions.push(`Check stock levels across low inventory SKUs`);
  }

  for (const intent of context.intents) {
    if (intent === "COLLECTIONS") {
      suggestions.push("Show unpaid invoices breakdown and overdue risk accounts");
    } else if (intent === "ORDERS_SALES") {
      suggestions.push("Compare today's collections against outstanding receivables");
    } else if (intent === "TOURS_VISITS") {
      suggestions.push("What are my pending collections to follow up on tour?");
    } else if (intent === "CHEMIST_MOVEMENT" && context.role === Role.ADMIN) {
      suggestions.push("Which chemists have stock-out reorder alerts right now?");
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
  metricsCards: AiInsightMetric[];
  tables: AiStructuredTable[];
  followUpPrompts: string[];
} {
  const q = question.toLowerCase();

  if (SHORT_GREETING_PATTERN.test(question.trim())) {
    const reply = `Hello ${context.userName}. I am Trend MR Gemini AI, scoped strictly to your ${context.role} permissions. Ask about collections, dues, invoices, visits, orders, targets, or stock quantities for live numbers, tables, and Voice-Over answers.`;
    return {
      reply,
      metricsCards: [],
      tables: [],
      followUpPrompts: buildRoleStarterPrompts(context.role).slice(0, 3),
    };
  }

  if (context.role !== Role.ADMIN && context.intents.includes("CHEMIST_MOVEMENT")) {
    return {
      reply:
        "Access restricted: Chemist Leftover & Item Movement tracking (/admin/chemist-movement) is available strictly to ADMIN accounts only. Field MRs can submit leftover medicine counts during chemist visits.",
      metricsCards: [],
      tables: [],
      followUpPrompts: buildRoleStarterPrompts(context.role).slice(0, 3),
    };
  }

  const sections: string[] = [];
  const metricsCards: AiInsightMetric[] = [];
  const tables: AiStructuredTable[] = [];

  // 1. Named entity matches text first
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

  // 2. Targeted question-intent metrics, facts, and primary domain tables FIRST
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
        if (!metricsCards.some((x) => x.label === c.label)) {
          metricsCards.push(c);
        }
      }
    }
    const tbls = context.intentTables[intent];
    if (tbls) {
      for (const t of tbls) {
        if (!tables.some((x) => x.title === t.title)) {
          tables.push(t);
        }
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

  // 3. Overview highlights & fallback cards if needed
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

  // 4. Permitted Navigation / Next Step Guidance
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
      "**Recommended Action**: Open **Plan Field Tour** (/tour-plans/new), pick Chemists to view live due badges, record any payment collected (`POST /api/mr/collections`), and save Expected ₹ / Status / Promised Date / Contact updates on the stop."
    );
  } else if (mode === "DEEP" && !sections.some((s) => s.includes("**Recommended"))) {
    const deepTips: string[] = [];
    if (context.intents.includes("COLLECTIONS") || context.intents.includes("INVOICES")) {
      deepTips.push("Prioritize 60+ and 90+ day aging chemists first and record payments immediately to keep FIFO invoices reconciled.");
    }
    if (context.intents.includes("TOURS_VISITS")) {
      deepTips.push("Sync today's planned Doctor & Chemist stops in Tour Plans and capture compulsory leftover stock counts on invoiced chemists.");
    }
    if (context.intents.includes("STOCK_PRODUCTS")) {
      deepTips.push("Monitor SKUs with <= 50 units to prevent fulfillment delays.");
    }
    if (deepTips.length > 0) {
      sections.push(`**Recommended Next Steps**\n${deepTips.map((t) => `• ${t}`).join("\n")}`);
    }
  }

  return {
    reply: sections.join("\n\n"),
    metricsCards: metricsCards.slice(0, 4),
    tables: tables.slice(0, mode === "DEEP" ? 3 : 2),
    followUpPrompts: buildFollowUpSuggestions(question, context),
  };
}
