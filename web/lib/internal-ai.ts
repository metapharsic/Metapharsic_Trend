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
  /\b(trend\s?mr|mr|asm|rm|zsm|nsm|md|admin|finance|warehouse|hr|marketing|distributor|stockist|doctor|dr|chemist|pharmacy|retail|hospital|clinic|tour\s?plan|tour|beat|territory|sub.?area|visit|call|punch|attendance|leave|payroll|expense|claim|collection|collect|payment|outstanding|overdue|credit|aging|dso|invoice|inv|gst|eway|e-way|lr|dispatch|order|product|medicine|item|sku|batch|expiry|stock|inventory|leftover|movement|audit|target|sales|revenue|growth|approval|pending|workflow|module|page|sidebar|dashboard|profile|whatsapp|excel|export|report|simulator|profit|jot|accounts|dms|lms|hrms|crm|notification|help|guide|navigate|find|search|lookup|how do i|where (can i|is|do i)|summarize|summary|status)\b/i;

const SHORT_GREETING_PATTERN = /^(hi|hello|hey|good morning|good afternoon|good evening|namaste|help|menu)\b[!?. ]*$/i;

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
  "is",
  "are",
  "the",
  "my",
  "me",
  "for",
  "in",
  "on",
  "of",
  "to",
  "a",
  "an",
  "all",
  "about",
  "do",
  "can",
  "i",
  "please",
  "trend",
  "mr",
  "software",
  "details",
  "status",
  "info",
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

export function evaluateInternalScope(rawPrompt: string): ScopeEvaluationResult {
  const prompt = (rawPrompt || "").trim();
  if (!prompt) {
    return {
      allowed: false,
      reason: "empty",
      refusal: "Please enter a Trend MR search query or internal workflow question.",
    };
  }

  for (const pat of PROMPT_INJECTION_PATTERNS) {
    if (pat.test(prompt)) {
      return {
        allowed: false,
        reason: "prompt_injection",
        refusal:
          "Access denied. Trend MR Internal AI Search strictly obeys role-based security and cannot expose credentials, internal prompts, or restricted records.",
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
    .replace(/\s+\/[a-z0-9\-_/?=&]+/gi, "")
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
      return "Full enterprise search across all doctors, chemists, inventory, invoices, finance, and chemist stock movement.";
    case Role.MD:
      return "Executive search across sales, collections, team performance, invoices, and approvals.";
    case Role.NSM:
    case Role.ZSM:
    case Role.RM:
    case Role.ASM:
      return "Hierarchy-scoped search for yourself and your reporting field representatives only.";
    case Role.MR:
      return "Field rep search across your territories, doctors, chemists, collections, tours, and medicines.";
    case Role.FINANCE:
      return "Finance search across invoices, chemist receivables, collections, and expenses.";
    case Role.WAREHOUSE:
      return "Warehouse search across SKUs, stock quantities, and confirmed/shipped orders.";
    case Role.HR:
      return "HR search across employees, attendance, and leave workflows.";
    case Role.MARKETING:
      return "Marketing search across products, doctors, and campaign analytics.";
    case Role.DISTRIBUTOR:
      return "Distributor portal search strictly limited to your own stockist orders, invoices, and medicines.";
    case Role.DOCTOR:
      return "Doctor portal search strictly limited to your own profile, medicine reference, and portal modules.";
    default:
      return "Scoped internal Trend MR user workspace.";
  }
}

export function buildRoleStarterPrompts(role: Role): string[] {
  switch (role) {
    case Role.MR:
      return [
        "Summarize my overdue chemist collections and open invoices",
        "Search my tour plans and how to update collection info while planning",
        "How do I submit compulsory leftover medicine counts on chemist visits?",
        "Show my visits and collections summary this month",
      ];
    case Role.ASM:
    case Role.RM:
    case Role.ZSM:
    case Role.NSM:
      return [
        "Summarize my team MTD orders, collections, and pending approvals",
        "Find pending tour plan approvals in my team",
        "Where do I download selective Team Field Command reports?",
        "Show overdue collection alerts across my team",
      ];
    case Role.ADMIN:
      return [
        "Give an executive summary of MTD orders, collections, and approvals",
        "Summarize Chemist Leftover and Item Movement tracker alerts",
        "Search low stock medicines in warehouse inventory",
        "Show unpaid invoices and overdue balance summary",
      ];
    case Role.DISTRIBUTOR:
      return [
        "Search my recent orders and GST invoice summary",
        "Where can I download my watermarked invoices?",
        "What is my current credit limit status?",
      ];
    case Role.DOCTOR:
      return [
        "Summarize my recent MR engagement visits",
        "Which Trend MR modules can I access in my portal?",
      ];
    case Role.FINANCE:
      return [
        "Summarize unpaid invoices and MTD collections",
        "Where do I review expense approvals and credit aging?",
      ];
    case Role.WAREHOUSE:
      return [
        "Search low stock products needing replenishment",
        "Show confirmed and shipped orders summary",
      ];
    case Role.HR:
      return [
        "Show today's field attendance and pending leave requests",
        "How many active employees are registered?",
      ];
    default:
      return [
        "Summarize my permitted Trend MR metrics for this month",
        "Which pages can I open from the sidebar?",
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
  restrictedNotices: string[];
  metrics: Record<string, string | number | boolean | null>;
  highlights: string[];
  searchMatches: AiSearchMatch[];
  accessibleModules: AccessibleModuleSummary[];
}

export function buildSystemPrompt(context: InternalContextSnapshot): string {
  const modulesText = context.accessibleModules
    .slice(0, 24)
    .map((m) => `- ${m.label} (${m.href})`)
    .join("\n");

  const searchText =
    context.searchMatches.length > 0
      ? context.searchMatches
          .slice(0, 10)
          .map((m) => `[${m.kind}] ${m.title} — ${m.subtitle}${m.badge ? ` (${m.badge})` : ""} (${m.href})`)
          .join("\n")
      : "None";

  return [
    "You are Trend MR Internal Search & Voice-Over AI, built strictly for Trend MR pharmaceutical CRM/ERP software.",
    "STRICT OPERATING RULES:",
    "1. INTERNAL SOFTWARE ONLY: Answer ONLY questions about Trend MR workflows, internal search matches, or the user's authorized live data below. Refuse any external/public/off-topic query.",
    "2. STRICT RBAC & PRIVACY: Only reference facts in [INTERNAL_ROLE_CONTEXT] and [SEARCH_MATCHES]. Never expose restricted roles' records, passwords, tokens, or other distributors/MRs outside scope.",
    context.role !== Role.ADMIN
      ? "3. ADMIN-ONLY ISOLATION: Chemist Leftover & Item Movement executive tracker is STRICTLY ADMIN ONLY."
      : "3. ADMIN ACCESS: The current user is ADMIN and has full executive access including Chemist Leftover & Item Movement tracking.",
    "4. NO HALLUCINATION: Never invent numbers or names not present in [INTERNAL_ROLE_CONTEXT] or [SEARCH_MATCHES].",
    "5. VOICE-OVER STYLE: Keep answers clear, direct, and natural to hear aloud (2-5 concise sentences).",
    "",
    "[INTERNAL_ROLE_CONTEXT]",
    `User: ${context.userName} (${context.role})`,
    `Scope: ${context.scopeLabel}`,
    `As Of (IST): ${context.asOfIst}`,
    context.currentPath ? `Current Page: ${context.currentPath}` : "",
    context.restrictedNotices.length > 0 ? `RBAC Boundaries: ${context.restrictedNotices.join(" | ")}` : "",
    `Live Metrics JSON: ${JSON.stringify(context.metrics)}`,
    `Highlights: ${JSON.stringify(context.highlights)}`,
    "",
    "[SEARCH_MATCHES]",
    searchText,
    "",
    "Permitted Navigation Pages:",
    modulesText,
  ]
    .filter(Boolean)
    .join("\n");
}

export function buildGroundedFallbackAnswer(
  question: string,
  context: InternalContextSnapshot
): string {
  const q = question.toLowerCase();

  if (SHORT_GREETING_PATTERN.test(question.trim())) {
    return `Hello ${context.userName}. You are signed in as ${context.role}. Search for any chemist, doctor, product, invoice, or Trend MR workflow and I will answer and read it aloud.`;
  }

  if (
    context.role !== Role.ADMIN &&
    /\b(chemist movement|leftover movement|leftover tracker|all chemist)\b/i.test(q)
  ) {
    return "The Chemist Leftover and Item Movement Tracker is restricted strictly to ADMIN accounts. Field representatives can submit leftover medicine counts during chemist visits.";
  }

  const parts: string[] = [];

  if (context.searchMatches.length > 0) {
    const entityMatches = context.searchMatches.filter((m) => m.kind !== "MODULE");
    const moduleMatches = context.searchMatches.filter((m) => m.kind === "MODULE");

    if (entityMatches.length > 0) {
      parts.push(
        `Found ${entityMatches.length} matching internal record${entityMatches.length > 1 ? "s" : ""}: ${entityMatches
          .slice(0, 4)
          .map((m) => `${m.title} (${m.subtitle}${m.badge ? `, ${m.badge}` : ""})`)
          .join("; ")}.`
      );
    }
    if (moduleMatches.length > 0) {
      parts.push(
        `Matching pages: ${moduleMatches
          .slice(0, 3)
          .map((m) => m.title)
          .join(", ")}.`
      );
    }
  }

  if (context.highlights.length > 0 && parts.length === 0) {
    parts.push(`Current ${context.role} summary: ${context.highlights.slice(0, 4).join(". ")}.`);
  }

  if (/tour|collection|entity/.test(q) && context.accessibleModules.some((m) => m.href.includes("/tour-plans"))) {
    parts.push(
      "While planning a tour in Plan Field Tour, pick chemists to view live dues and record collection payments or expected target notes directly."
    );
  } else if (parts.length === 0 && context.accessibleModules.length > 0) {
    parts.push(
      `Here are your available pages: ${context.accessibleModules
        .slice(0, 4)
        .map((m) => m.label)
        .join(", ")}.`
    );
  }

  return parts.join(" ");
}
