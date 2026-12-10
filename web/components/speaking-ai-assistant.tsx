"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Mic,
  MicOff,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  Volume2,
  VolumeX,
  X,
  ArrowUpRight,
  Trash2,
  Search,
  Smartphone,
  Copy,
  Check,
  ChevronDown,
  ChevronUp,
  Zap,
  Layers,
  MessageSquarePlus,
  MessageSquare,
  Lightbulb,
  TrendingUp,
  BarChart3,
  Target,
  AlertTriangle,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";

interface SuggestedModule {
  code: string;
  label: string;
  href: string;
  category: string;
}

interface SearchMatchItem {
  kind: "CHEMIST" | "DOCTOR" | "PRODUCT" | "INVOICE" | "MODULE";
  title: string;
  subtitle: string;
  href: string;
  badge?: string;
  precisionSummary?: string;
}

interface InsightMetric {
  label: string;
  value: string;
  delta?: string;
  tone?: "default" | "good" | "warn" | "danger";
}

interface AiChartItem {
  label: string;
  value: number;
  displayValue: string;
  pct: number;
  tone?: "default" | "good" | "warn" | "danger";
}

interface AiChartSpec {
  title: string;
  subtitle?: string;
  kind: "BAR" | "STACKED_BAR";
  items: AiChartItem[];
}

interface StructuredTable {
  title: string;
  columns: string[];
  rows: string[][];
}

interface SuggestionItem {
  priority: "HIGH" | "MEDIUM" | "QUICK_WIN";
  title: string;
  detail: string;
  impactBadge?: string;
  actionLabel?: string;
  actionHref?: string;
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  speechText?: string;
  modelUsed?: string;
  engine?: "OLLAMA" | "INTERNAL_SEARCH_ENGINE" | "SCOPE_GUARD";
  mode?: "QUICK" | "DEEP";
  angle?: string;
  activeScreen?: { path: string; screenName: string; purpose: string } | null;
  blocked?: boolean;
  latencyMs?: number;
  reasoningSteps?: string[];
  analysisPoints?: string[];
  suggestions?: SuggestionItem[];
  metricsCards?: InsightMetric[];
  tables?: StructuredTable[];
  charts?: AiChartSpec[];
  followUpPrompts?: string[];
  searchMatches?: SearchMatchItem[];
  suggestedModules?: SuggestedModule[];
}

interface SavedThread {
  id: string;
  title: string;
  updatedAt: string;
  messages: ChatMessage[];
}

interface AiStatusResponse {
  configuredModel: string;
  activeCandidateModel: string | null;
  ollamaReachable: boolean;
  role: string;
  scopeLabel: string;
  starterPrompts: string[];
  runtimeModeNote: string;
  activeScreen?: {
    path: string;
    screenName: string;
    purpose: string;
    contextualPrompts: string[];
  } | null;
}

function useIsPhoneViewport(): boolean {
  const [isPhone, setIsPhone] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(max-width: 767px)");
    const sync = () => setIsPhone(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  return isPhone;
}

function splitSpeechChunks(text: string): string[] {
  const clean = text.trim();
  if (!clean) return [];
  const sentences = clean.match(/[^.!?]+[.!?]*/g) || [clean];
  const chunks: string[] = [];
  let buffer = "";

  for (const s of sentences) {
    const trimmed = s.trim();
    if (!trimmed) continue;
    if ((buffer + " " + trimmed).length > 180 && buffer) {
      chunks.push(buffer.trim());
      buffer = trimmed;
    } else {
      buffer = buffer ? `${buffer} ${trimmed}` : trimmed;
    }
  }
  if (buffer.trim()) chunks.push(buffer.trim());
  return chunks;
}

function selectPreferredVoice(voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
  if (!voices.length) return null;
  return (
    voices.find((v) => v.lang.toLowerCase() === "en-in") ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en-in")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en-gb")) ||
    voices.find((v) => v.lang.toLowerCase().startsWith("en")) ||
    voices[0]
  );
}

function renderInlineBold(text: string): React.ReactNode {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-bold text-slate-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedGeminiText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 text-[13px] leading-relaxed">
      {lines.map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;
        if (trimmed.startsWith("• ") || trimmed.startsWith("- ")) {
          return (
            <div key={i} className="flex items-start gap-2 pl-1">
              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
              <span className="flex-1">{renderInlineBold(trimmed.slice(2))}</span>
            </div>
          );
        }
        return <p key={i}>{renderInlineBold(trimmed)}</p>;
      })}
    </div>
  );
}

function toneClasses(tone?: "default" | "good" | "warn" | "danger"): string {
  switch (tone) {
    case "good":
      return "bg-emerald-50/90 border-emerald-200 text-emerald-950";
    case "warn":
      return "bg-amber-50/90 border-amber-200 text-amber-950";
    case "danger":
      return "bg-rose-50/90 border-rose-200 text-rose-950";
    default:
      return "bg-indigo-50/70 border-indigo-200 text-slate-900";
  }
}

function barFillClass(tone?: "default" | "good" | "warn" | "danger"): string {
  switch (tone) {
    case "good":
      return "bg-emerald-500";
    case "warn":
      return "bg-amber-500";
    case "danger":
      return "bg-rose-500";
    default:
      return "bg-indigo-500";
  }
}

const QUICK_ANALYTICAL_LENSES: Array<{
  label: string;
  prompt: string;
  icon: "forecast" | "compare" | "risk" | "strategy" | "scenario" | "diagnostic";
}> = [
  {
    label: "Forecast Pace",
    prompt: "Forecast month-end sales run rate and target gap with daily recovery plan",
    icon: "forecast",
  },
  {
    label: "MoM Compare",
    prompt: "Compare this month vs last month sales, collections, and field visit momentum",
    icon: "compare",
  },
  {
    label: "Risk & Aging",
    prompt: "Analyze overdue receivables aging risk buckets and top collection priorities",
    icon: "risk",
  },
  {
    label: "What-If Sim",
    prompt: "What if we recover 50% of overdue receivables or raise target pace to 100%?",
    icon: "scenario",
  },
  {
    label: "Root Cause",
    prompt: "Why is sales or collection pace at its current level? Show cross-module root causes",
    icon: "diagnostic",
  },
  {
    label: "Growth Playbook",
    prompt: "Suggest highest-impact strategy to boost target achievement and cash conversion",
    icon: "strategy",
  },
];

function AiChartCard({ chart }: { chart: AiChartSpec }) {
  const totalStacked =
    chart.kind === "STACKED_BAR"
      ? chart.items.reduce((acc, item) => acc + Math.max(0, item.value), 0)
      : 0;

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold text-slate-800 flex items-center gap-1.5">
            <BarChart3 size={12} className="text-indigo-600 shrink-0" />
            <span className="truncate">{chart.title}</span>
          </div>
          {chart.subtitle && (
            <p className="text-[10px] text-slate-500 truncate mt-0.5">{chart.subtitle}</p>
          )}
        </div>
        <span className="text-[9px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-500 shrink-0">
          {chart.kind === "STACKED_BAR" ? "Split" : "Rank"}
        </span>
      </div>

      {chart.kind === "STACKED_BAR" && totalStacked > 0 && (
        <div className="flex h-2.5 w-full rounded-full overflow-hidden bg-slate-200/80 gap-px">
          {chart.items.map((item, idx) => {
            const widthPct = Math.max(
              item.value > 0 ? 4 : 0,
              Math.round((Math.max(0, item.value) / totalStacked) * 100)
            );
            return (
              <div
                key={`${item.label}-seg-${idx}`}
                style={{ width: `${widthPct}%` }}
                className={`${barFillClass(item.tone)} transition-all`}
                title={`${item.label}: ${item.displayValue} (${item.pct}%)`}
              />
            );
          })}
        </div>
      )}

      <div className="space-y-1.5">
        {chart.items.map((item, idx) => (
          <div key={`${item.label}-${idx}`} className="space-y-0.5">
            <div className="flex items-center justify-between gap-2 text-[11px]">
              <span className="text-slate-700 font-medium truncate flex items-center gap-1.5">
                {chart.kind === "STACKED_BAR" && (
                  <span className={`w-2 h-2 rounded-full shrink-0 ${barFillClass(item.tone)}`} />
                )}
                <span className="truncate">{item.label}</span>
              </span>
              <span className="font-bold text-slate-900 shrink-0">
                {item.displayValue}
                <span className="text-[10px] font-normal text-slate-500 ml-1">({item.pct}%)</span>
              </span>
            </div>
            {chart.kind === "BAR" && (
              <div className="h-1.5 w-full rounded-full bg-slate-200/80 overflow-hidden">
                <div
                  style={{ width: `${Math.max(item.value > 0 ? 5 : 0, Math.min(100, item.pct))}%` }}
                  className={`h-full rounded-full ${barFillClass(item.tone)} transition-all`}
                />
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

interface SpeakingAiPanelProps {
  mode?: "drawer" | "page";
  onClose?: () => void;
  userRole?: string | null;
  triggerQuery?: string | null;
  onTriggerConsumed?: () => void;
}

export function SpeakingAiPanel({
  mode = "drawer",
  onClose,
  userRole,
  triggerQuery,
  onTriggerConsumed,
}: SpeakingAiPanelProps) {
  const isPhone = useIsPhoneViewport();
  const pathname = usePathname();
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [threads, setThreads] = useState<SavedThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string>("default");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [analysisMode, setAnalysisMode] = useState<"QUICK" | "DEEP">("QUICK");
  const [loading, setLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speechRate, setSpeechRate] = useState<number>(1.05);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [openReasoningIds, setOpenReasoningIds] = useState<Record<string, boolean>>({});

  const listEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const speakSessionRef = useRef(0);
  const lastConsumedTriggerRef = useRef<string | null>(null);

  const storageKey = `trendmr_gemini_threads_${status?.role || userRole || "USER"}`;

  // Load saved localStorage threads when in page mode
  useEffect(() => {
    if (isPhone || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as SavedThread[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          setThreads(parsed);
        }
      }
    } catch {}
  }, [isPhone, storageKey]);

  const persistThread = useCallback(
    (nextMessages: ChatMessage[], threadId: string) => {
      if (typeof window === "undefined" || nextMessages.length === 0) return;
      const firstUser = nextMessages.find((m) => m.role === "user")?.content || "New Search";
      const title = firstUser.length > 42 ? `${firstUser.slice(0, 42)}…` : firstUser;
      setThreads((prev) => {
        const idx = prev.findIndex((t) => t.id === threadId);
        const entry: SavedThread = {
          id: threadId,
          title,
          updatedAt: new Date().toISOString(),
          messages: nextMessages.slice(-24),
        };
        const updated =
          idx >= 0
            ? [entry, ...prev.filter((t) => t.id !== threadId)].slice(0, 12)
            : [entry, ...prev].slice(0, 12);
        try {
          localStorage.setItem(storageKey, JSON.stringify(updated));
        } catch {}
        return updated;
      });
    },
    [storageKey]
  );

  const stopSpeaking = useCallback(() => {
    speakSessionRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }, []);

  const speakText = useCallback(
    (msgId: string, textToSpeak: string) => {
      if (isPhone) return;
      if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
      const chunks = splitSpeechChunks(textToSpeak);
      if (chunks.length === 0) return;

      window.speechSynthesis.cancel();
      const sessionId = ++speakSessionRef.current;
      setSpeakingMessageId(msgId);

      const voices = window.speechSynthesis.getVoices();
      const chosenVoice = selectPreferredVoice(voices);

      const speakChunk = (idx: number) => {
        if (speakSessionRef.current !== sessionId) return;
        if (idx >= chunks.length) {
          setSpeakingMessageId(null);
          return;
        }
        const utter = new SpeechSynthesisUtterance(chunks[idx]);
        if (chosenVoice) {
          utter.voice = chosenVoice;
          utter.lang = chosenVoice.lang || "en-IN";
        } else {
          utter.lang = "en-IN";
        }
        utter.rate = speechRate;
        utter.pitch = 1;
        utter.onend = () => speakChunk(idx + 1);
        utter.onerror = () => {
          if (speakSessionRef.current === sessionId) {
            setSpeakingMessageId(null);
          }
        };
        window.speechSynthesis.speak(utter);
      };

      speakChunk(0);
    },
    [isPhone, speechRate]
  );

  useEffect(() => {
    if (isPhone) stopSpeaking();
  }, [isPhone, stopSpeaking]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSpeechSupported("speechSynthesis" in window);
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setMicSupported(Boolean(SpeechRec));
    if ("speechSynthesis" in window) window.speechSynthesis.getVoices();

    return () => {
      stopSpeaking();
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
    };
  }, [stopSpeaking]);

  useEffect(() => {
    if (isPhone) return;
    let active = true;
    const querySuffix = pathname ? `?path=${encodeURIComponent(pathname)}` : "";
    apiClient
      .get(`/api/ai/assistant${querySuffix}`)
      .then((res) => {
        if (active && res.data?.data) {
          setStatus(res.data.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [isPhone, pathname, userRole]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const startNewChat = () => {
    stopSpeaking();
    const newId = `t-${Date.now()}`;
    setActiveThreadId(newId);
    setMessages([]);
  };

  const selectSavedThread = (thread: SavedThread) => {
    stopSpeaking();
    setActiveThreadId(thread.id);
    setMessages(thread.messages);
  };

  const deleteSavedThread = (threadId: string) => {
    const filtered = threads.filter((t) => t.id !== threadId);
    setThreads(filtered);
    try {
      localStorage.setItem(storageKey, JSON.stringify(filtered));
    } catch {}
    if (activeThreadId === threadId) {
      startNewChat();
    }
  };

  const copyToClipboard = async (id: string, text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1800);
    } catch {}
  };

  const copyTableAsCsv = async (tableId: string, table: StructuredTable) => {
    const csvRows = [
      table.columns.join(","),
      ...table.rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")),
    ];
    await copyToClipboard(tableId, csvRows.join("\n"));
  };

  const sendPrompt = useCallback(
    async (promptText?: string, modeOverride?: "QUICK" | "DEEP") => {
      if (isPhone) return;
      const clean = (promptText ?? input).trim();
      if (!clean || loading) return;

      const effectiveMode = modeOverride ?? analysisMode;
      if (modeOverride && modeOverride !== analysisMode) {
        setAnalysisMode(modeOverride);
      }

      stopSpeaking();
      const targetThreadId = activeThreadId === "default" ? `t-${Date.now()}` : activeThreadId;
      if (activeThreadId === "default") setActiveThreadId(targetThreadId);

      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: clean,
      };

      const nextHistory = [...messages.slice(-6), userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const withUser = [...messages, userMsg];
      setMessages(withUser);
      if (!promptText) setInput("");
      setLoading(true);

      try {
        const res = await apiClient.post("/api/ai/assistant", {
          message: clean,
          currentPath: pathname,
          mode: effectiveMode,
          history: nextHistory,
        });
        const data = res.data?.data;
        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data?.reply || "Unable to formulate a response.",
          speechText: data?.speechText || data?.reply,
          modelUsed: data?.modelUsed,
          engine: data?.engine,
          mode: data?.mode || effectiveMode,
          angle: data?.angle,
          activeScreen: data?.activeScreen ?? null,
          blocked: Boolean(data?.blocked),
          latencyMs: data?.latencyMs,
          reasoningSteps: data?.reasoningSteps || [],
          analysisPoints: data?.analysisPoints || [],
          suggestions: data?.suggestions || [],
          metricsCards: data?.metricsCards || [],
          tables: data?.tables || [],
          charts: data?.charts || [],
          followUpPrompts: data?.followUpPrompts || [],
          searchMatches: data?.searchMatches || [],
          suggestedModules: data?.suggestedModules || [],
        };
        const updatedMsgs = [...withUser, aiMsg];
        setMessages(updatedMsgs);
        persistThread(updatedMsgs, targetThreadId);

        if (autoSpeak && speechSupported && aiMsg.speechText) {
          speakText(aiMsg.id, aiMsg.speechText);
        }
      } catch {
        const errMsg: ChatMessage = {
          id: `e-${Date.now()}`,
          role: "assistant",
          content:
            "Could not reach Trend MR Gemini AI service. Please verify your session and try again.",
          speechText:
            "Could not reach Trend MR Gemini AI service. Please verify your session and try again.",
        };
        setMessages((prev) => [...prev, errMsg]);
      } finally {
        setLoading(false);
      }
    },
    [
      activeThreadId,
      analysisMode,
      autoSpeak,
      input,
      isPhone,
      loading,
      messages,
      pathname,
      persistThread,
      speakText,
      speechSupported,
      stopSpeaking,
    ]
  );

  useEffect(() => {
    if (isPhone) return;
    const clean = triggerQuery?.trim();
    if (!clean || clean === lastConsumedTriggerRef.current) return;
    lastConsumedTriggerRef.current = clean;
    void sendPrompt(clean).finally(() => {
      onTriggerConsumed?.();
    });
  }, [isPhone, triggerQuery, onTriggerConsumed, sendPrompt]);

  const toggleVoiceInput = () => {
    if (isPhone || !micSupported || typeof window === "undefined") return;
    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) return;

    stopSpeaking();
    const rec = new SpeechRec();
    rec.lang = "en-IN";
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    recognitionRef.current = rec;

    let finalTranscript = "";
    rec.onstart = () => setIsListening(true);
    rec.onresult = (event: any) => {
      let interim = "";
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const piece = event.results[i][0]?.transcript || "";
        if (event.results[i].isFinal) {
          finalTranscript += piece + " ";
        } else {
          interim += piece;
        }
      }
      setInput((finalTranscript + interim).trim());
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => {
      setIsListening(false);
      const readyText = finalTranscript.trim();
      if (readyText) void sendPrompt(readyText);
    };
    rec.start();
  };

  if (isPhone) {
    return (
      <div
        aria-disabled="true"
        className="rounded-2xl border border-slate-200 bg-slate-100 p-6 text-center space-y-3 opacity-60 grayscale select-none pointer-events-none"
      >
        <div className="w-11 h-11 rounded-2xl bg-slate-200 text-slate-500 flex items-center justify-center mx-auto">
          <Smartphone size={20} />
        </div>
        <h3 className="text-sm font-bold text-slate-700">
          AI Search &amp; Voice-Over Disabled on Phone
        </h3>
        <p className="text-xs text-slate-500 max-w-sm mx-auto leading-relaxed">
          AI Search is intentionally grayed out when operating from a mobile phone so it never covers or interferes with visits, tour plans, orders, or field controls. Use a tablet or desktop screen to access it.
        </p>
      </div>
    );
  }

  const isDrawer = mode === "drawer";
  const lastAssistantId = [...messages].reverse().find((m) => m.role === "assistant")?.id;

  return (
    <div
      className={`flex bg-white border border-slate-200 overflow-hidden ${
        isDrawer
          ? "rounded-2xl shadow-2xl h-[80vh] max-h-[690px] w-full"
          : "rounded-3xl shadow-sm h-[calc(100vh-11rem)] min-h-[580px] w-full"
      }`}
    >
      {/* Left Recent Chats Rail in Full-Page Gemini Workspace */}
      {!isDrawer && (
        <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-slate-200 bg-slate-50/70 p-3 gap-3">
          <button
            type="button"
            onClick={startNewChat}
            className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-2xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold shadow-xs transition-colors cursor-pointer"
          >
            <MessageSquarePlus size={15} />
            <span>New Gemini Chat</span>
          </button>

          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 px-1 pt-1">
            Recent Sessions ({threads.length})
          </div>

          <div className="flex-1 overflow-y-auto space-y-1">
            {threads.length === 0 ? (
              <p className="text-[11px] text-slate-400 px-2 py-4 text-center">
                Your conversations stay saved locally for quick recall.
              </p>
            ) : (
              threads.map((t) => (
                <div
                  key={t.id}
                  className={`group flex items-center gap-2 px-2.5 py-2 rounded-xl text-xs transition-colors cursor-pointer ${
                    activeThreadId === t.id
                      ? "bg-indigo-100 text-indigo-950 font-semibold"
                      : "text-slate-600 hover:bg-slate-200/60"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => selectSavedThread(t)}
                    className="flex items-center gap-2 flex-1 min-w-0 text-left cursor-pointer"
                  >
                    <MessageSquare size={13} className="shrink-0 opacity-70" />
                    <span className="truncate">{t.title}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSavedThread(t.id)}
                    className="opacity-0 group-hover:opacity-100 p-1 rounded hover:text-rose-600 transition-opacity"
                    title="Delete thread"
                  >
                    <Trash2 size={12} />
                  </button>
                </div>
              ))
            )}
          </div>
        </aside>
      )}

      {/* Main Gemini Conversation Canvas */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Gemini Header */}
        <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-indigo-400 to-sky-400 p-0.5 shrink-0 shadow-md">
              <div className="w-full h-full rounded-[14px] bg-slate-950 flex items-center justify-center">
                <Sparkles size={17} className="text-sky-300" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm font-bold truncate">Trend MR Gemini AI</h3>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                  <ShieldCheck size={10} /> Internal Only • {status?.role || userRole || "USER"}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 truncate">
                {status?.runtimeModeNote || "Connecting to internal live AI workspace..."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {isDrawer && messages.length > 0 && (
              <button
                type="button"
                onClick={startNewChat}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                title="New Chat"
              >
                <MessageSquarePlus size={14} />
              </button>
            )}

            {speechSupported && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const next = !autoSpeak;
                    setAutoSpeak(next);
                    if (!next) stopSpeaking();
                  }}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-colors ${
                    autoSpeak
                      ? "bg-emerald-500/20 border-emerald-400/40 text-emerald-200"
                      : "bg-white/10 border-white/15 text-slate-300"
                  }`}
                  title={autoSpeak ? "Auto Voice-Over enabled" : "Voice-Over muted"}
                >
                  {autoSpeak ? <Volume2 size={13} /> : <VolumeX size={13} />}
                  <span className="hidden sm:inline">{autoSpeak ? "Voice-Over On" : "Muted"}</span>
                </button>

                <select
                  aria-label="Voice-Over Speed"
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="bg-white/10 border border-white/15 text-[11px] font-bold text-white rounded-lg px-1.5 py-1 focus:outline-none"
                  title="Voice-Over playback speed"
                >
                  <option value={0.95} className="text-slate-900">0.95x</option>
                  <option value={1.05} className="text-slate-900">1.05x</option>
                  <option value={1.2} className="text-slate-900">1.2x</option>
                </select>
              </>
            )}

            {speakingMessageId && (
              <button
                type="button"
                onClick={stopSpeaking}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold bg-rose-500/20 border border-rose-400/40 text-rose-200 hover:bg-rose-500/30"
                title="Stop Voice-Over"
              >
                <Square size={11} /> Stop
              </button>
            )}

            {onClose && (
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  onClose();
                }}
                className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-200 transition-colors"
                title="Close Gemini AI"
              >
                <X size={16} />
              </button>
            )}
          </div>
        </div>

        {/* Role & Active-Screen Scope Subbar */}
        <div className="px-4 py-2 bg-gradient-to-r from-indigo-50/80 via-sky-50/70 to-indigo-50/80 border-b border-indigo-100 flex items-center justify-between gap-2 text-[11px] text-indigo-950 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate font-medium">
              <strong>RBAC Scope:</strong> {status?.scopeLabel || "Authorized Trend MR records only."}
            </span>
            {status?.activeScreen && (
              <button
                type="button"
                onClick={() =>
                  void sendPrompt(
                    `Show step-by-step workflow and tips for ${status.activeScreen?.screenName}`,
                    "DEEP"
                  )
                }
                className="hidden sm:inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 hover:bg-sky-200 text-sky-900 border border-sky-300 shrink-0 cursor-pointer"
                title={status.activeScreen.purpose}
              >
                Screen: {status.activeScreen.screenName}
              </button>
            )}
          </div>
          <span className="shrink-0 font-mono text-[10px] bg-white px-2 py-0.5 rounded-full border border-indigo-200 text-indigo-700 font-bold">
            {status?.ollamaReachable && status.activeCandidateModel
              ? `Live DB + ${status.activeCandidateModel}`
              : "Precision Live DB"}
          </span>
        </div>

        {/* Transcript */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 bg-slate-50/50">
          {messages.length === 0 ? (
            <div className="max-w-2xl mx-auto space-y-5 py-4">
              <div className="space-y-1.5 text-center">
                <h2 className="text-xl sm:text-2xl font-display font-bold bg-gradient-to-r from-indigo-600 via-sky-600 to-indigo-800 bg-clip-text text-transparent">
                  Hello {status?.role || userRole || "Team"} — How can I help in Trend MR?
                </h2>
                <p className="text-xs text-slate-500 max-w-lg mx-auto">
                  Ask multi-turn questions about collections, dues, unpaid invoices, target achievement, visits, or stock. Answers include live tables, exact metrics, follow-ups, and spoken Voice-Over.
                </p>
              </div>

              {/* Quick Analytical Lenses */}
              <div className="space-y-2">
                <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 text-center">
                  Quick Analytical Lenses (Deep Mode)
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {QUICK_ANALYTICAL_LENSES.map((lens) => (
                    <button
                      key={lens.label}
                      type="button"
                      onClick={() => void sendPrompt(lens.prompt, "DEEP")}
                      className="flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-gradient-to-br from-indigo-50 to-sky-50 hover:from-indigo-100 hover:to-sky-100 border border-indigo-200/80 text-indigo-900 text-[11px] font-bold transition-all shadow-2xs cursor-pointer"
                    >
                      {lens.icon === "forecast" && <Target size={12} className="text-indigo-600 shrink-0" />}
                      {lens.icon === "compare" && <TrendingUp size={12} className="text-sky-600 shrink-0" />}
                      {lens.icon === "risk" && <AlertTriangle size={12} className="text-amber-600 shrink-0" />}
                      {lens.icon === "scenario" && <Sparkles size={12} className="text-violet-600 shrink-0" />}
                      {lens.icon === "diagnostic" && <Search size={12} className="text-rose-600 shrink-0" />}
                      {lens.icon === "strategy" && <Lightbulb size={12} className="text-emerald-600 shrink-0" />}
                      <span className="truncate">{lens.label}</span>
                    </button>
                  ))}
                </div>
              </div>

              {status?.starterPrompts && status.starterPrompts.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {status.starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      className="text-left text-xs font-medium text-slate-800 bg-white hover:bg-indigo-50/70 border border-slate-200 hover:border-indigo-300 rounded-2xl px-4 py-3 transition-all flex items-center justify-between gap-2 shadow-2xs cursor-pointer"
                    >
                      <span className="leading-snug">{prompt}</span>
                      <ArrowUpRight size={14} className="text-indigo-500 shrink-0" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            messages.map((m) => (
              <div
                key={m.id}
                className={`flex ${m.role === "user" ? "justify-end" : "justify-start"} animate-in fade-in duration-200`}
              >
                {m.role === "user" ? (
                  <div className="max-w-[82%] rounded-2xl rounded-br-sm bg-indigo-600 text-white px-4 py-2.5 text-[13px] leading-relaxed shadow-sm">
                    {m.content}
                  </div>
                ) : (
                  <div
                    className={`w-full max-w-[96%] rounded-2xl rounded-tl-sm px-4 py-3 shadow-2xs space-y-3 ${
                      m.blocked
                        ? "bg-amber-50 border border-amber-200 text-amber-950"
                        : "bg-white border border-slate-200 text-slate-800"
                    }`}
                  >
                    {/* Gemini Thinking Trace Accordion */}
                    {m.reasoningSteps && m.reasoningSteps.length > 0 && (
                      <div className="text-[11px]">
                        <button
                          type="button"
                          onClick={() =>
                            setOpenReasoningIds((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                          }
                          className="inline-flex items-center gap-1.5 text-slate-500 hover:text-indigo-700 font-semibold transition-colors cursor-pointer"
                        >
                          <Sparkles size={12} className="text-indigo-500" />
                          <span>
                            {m.mode === "DEEP" ? "Deep Analysis" : "Fast Answer"} trace
                            {m.latencyMs != null ? ` (${m.latencyMs} ms)` : ""}
                          </span>
                          {m.angle && (
                            <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold uppercase tracking-wide bg-indigo-50 text-indigo-700 border border-indigo-200/80">
                              {m.angle.replace(/_/g, " ")}
                            </span>
                          )}
                          {m.activeScreen && (
                            <span className="px-1.5 py-0.5 rounded-md text-[9px] font-bold bg-sky-50 text-sky-800 border border-sky-200/80 truncate max-w-[160px]">
                              {m.activeScreen.screenName}
                            </span>
                          )}
                          {openReasoningIds[m.id] ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                        {openReasoningIds[m.id] && (
                          <div className="mt-1.5 pl-3 border-l-2 border-indigo-200 space-y-0.5 text-[11px] text-slate-500">
                            {m.reasoningSteps.map((step, sIdx) => (
                              <div key={sIdx}>• {step}</div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Metric Highlight Chips */}
                    {m.metricsCards && m.metricsCards.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {m.metricsCards.map((card, cIdx) => (
                          <div
                            key={`${card.label}-${cIdx}`}
                            className={`rounded-xl border px-3 py-2 ${toneClasses(card.tone)}`}
                          >
                            <span className="block text-[10px] font-bold uppercase tracking-wider opacity-70 truncate">
                              {card.label}
                            </span>
                            <span className="block text-sm font-bold mt-0.5 truncate">
                              {card.value}
                            </span>
                            {card.delta && (
                              <span className="inline-block mt-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white/75 border border-slate-200/70 text-slate-700 truncate max-w-full">
                                {card.delta}
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Formatted Text Answer */}
                    <FormattedGeminiText text={m.content} />

                    {/* Visual Analytics Charts */}
                    {m.charts && m.charts.length > 0 && (
                      <div
                        className={`grid gap-2.5 ${
                          m.charts.length > 1 ? "grid-cols-1 md:grid-cols-2" : "grid-cols-1"
                        }`}
                      >
                        {m.charts.map((chart, chIdx) => (
                          <AiChartCard key={`${chart.title}-${chIdx}`} chart={chart} />
                        ))}
                      </div>
                    )}

                    {/* Gemini Analysis & Key Drivers */}
                    {m.analysisPoints && m.analysisPoints.length > 0 && (
                      <div className="rounded-xl bg-gradient-to-r from-indigo-50/80 to-sky-50/70 border border-indigo-200/80 px-3.5 py-2.5 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-indigo-800 flex items-center gap-1.5">
                          <TrendingUp size={12} className="text-indigo-600" />
                          <span>Gemini Analysis &amp; Key Drivers</span>
                        </div>
                        <ul className="space-y-1 text-[12px] text-slate-800 leading-snug">
                          {m.analysisPoints.map((pt, pIdx) => (
                            <li key={pIdx} className="flex items-start gap-2">
                              <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-indigo-500 shrink-0" />
                              <span>{pt}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Actionable Suggestions */}
                    {m.suggestions && m.suggestions.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
                          <Lightbulb size={12} className="text-amber-500" />
                          <span>Suggested Next Actions ({m.suggestions.length})</span>
                        </div>
                        <div className="grid grid-cols-1 gap-1.5">
                          {m.suggestions.map((sug, sIdx) => (
                            <div
                              key={`${sug.title}-${sIdx}`}
                              className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="min-w-0 space-y-0.5">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`text-[9px] font-bold px-1.5 py-0.5 rounded uppercase ${
                                      sug.priority === "HIGH"
                                        ? "bg-rose-100 text-rose-700"
                                        : sug.priority === "QUICK_WIN"
                                        ? "bg-emerald-100 text-emerald-700"
                                        : "bg-amber-100 text-amber-800"
                                    }`}
                                  >
                                    {sug.priority.replace("_", " ")}
                                  </span>
                                  {sug.impactBadge && (
                                    <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 border border-indigo-200">
                                      {sug.impactBadge}
                                    </span>
                                  )}
                                  <span className="text-xs font-bold text-slate-900">{sug.title}</span>
                                </div>
                                <p className="text-[11px] text-slate-600 leading-snug">{sug.detail}</p>
                              </div>
                              {sug.actionHref && sug.actionLabel && (
                                <Link
                                  href={sug.actionHref}
                                  className="shrink-0 inline-flex items-center gap-1 bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors self-start sm:self-center"
                                >
                                  <span>{sug.actionLabel}</span>
                                  <ArrowUpRight size={11} />
                                </Link>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Structured Live Data Tables */}
                    {m.tables && m.tables.length > 0 && (
                      <div className="space-y-2.5 pt-1">
                        {m.tables.map((tbl, tIdx) => {
                          const tableCopyId = `${m.id}-tbl-${tIdx}`;
                          return (
                            <div
                              key={tableCopyId}
                              className="rounded-xl border border-slate-200 overflow-hidden bg-white"
                            >
                              <div className="px-3 py-1.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2">
                                <span className="text-[11px] font-bold text-slate-700">
                                  {tbl.title}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => void copyTableAsCsv(tableCopyId, tbl)}
                                  className="inline-flex items-center gap-1 text-[10px] font-bold text-slate-600 hover:text-indigo-700 bg-white border border-slate-200 px-2 py-0.5 rounded-md cursor-pointer"
                                >
                                  {copiedId === tableCopyId ? (
                                    <>
                                      <Check size={10} className="text-emerald-600" /> CSV Copied
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={10} /> Copy CSV
                                    </>
                                  )}
                                </button>
                              </div>
                              <div className="overflow-x-auto">
                                <table className="w-full text-left text-[11px]">
                                  <thead className="bg-slate-50/70 text-slate-500 uppercase text-[10px]">
                                    <tr>
                                      {tbl.columns.map((col, colIdx) => (
                                        <th key={colIdx} className="px-3 py-1.5 font-bold whitespace-nowrap">
                                          {col}
                                        </th>
                                      ))}
                                    </tr>
                                  </thead>
                                  <tbody className="divide-y divide-slate-100">
                                    {tbl.rows.map((row, rIdx) => (
                                      <tr key={rIdx} className="hover:bg-indigo-50/30">
                                        {row.map((cell, cIdx) => (
                                          <td key={cIdx} className="px-3 py-1.5 text-slate-700 font-medium whitespace-nowrap">
                                            {cell}
                                          </td>
                                        ))}
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Search Match Entity Cards */}
                    {m.searchMatches && m.searchMatches.length > 0 && (
                      <div className="pt-1.5 border-t border-slate-100 space-y-1.5">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1">
                          <Search size={10} /> Matching Internal Records ({m.searchMatches.length})
                        </div>
                        <div className="grid grid-cols-1 gap-1.5">
                          {m.searchMatches.map((hit, idx) => (
                            <Link
                              key={`${hit.kind}-${hit.title}-${idx}`}
                              href={hit.href}
                              className="flex items-start justify-between gap-2 px-3 py-2 rounded-xl bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 transition-colors"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 uppercase shrink-0">
                                    {hit.kind}
                                  </span>
                                  <span className="font-bold text-slate-900 truncate">{hit.title}</span>
                                </div>
                                <div className="text-[10px] text-slate-500 truncate">{hit.subtitle}</div>
                                {hit.precisionSummary && (
                                  <div className="text-[10px] text-indigo-900 font-semibold mt-0.5">
                                    {hit.precisionSummary}
                                  </div>
                                )}
                              </div>
                              {hit.badge && (
                                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-700 shrink-0">
                                  {hit.badge}
                                </span>
                              )}
                            </Link>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Gemini Toolbar: Copy + Voice-Over + Suggested Modules */}
                    <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {m.modelUsed && (
                          <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-2 py-0.5 rounded-full">
                            {m.modelUsed}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => void copyToClipboard(m.id, m.content)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-50 hover:bg-slate-100 text-slate-600 border border-slate-200 cursor-pointer"
                        >
                          {copiedId === m.id ? (
                            <>
                              <Check size={10} className="text-emerald-600" /> Copied
                            </>
                          ) : (
                            <>
                              <Copy size={10} /> Copy
                            </>
                          )}
                        </button>
                      </div>

                      {speechSupported && (m.speechText || m.content) && (
                        <button
                          type="button"
                          onClick={() =>
                            speakingMessageId === m.id
                              ? stopSpeaking()
                              : speakText(m.id, m.speechText || m.content)
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md text-[10px] font-bold border transition-colors cursor-pointer ${
                            speakingMessageId === m.id
                              ? "bg-rose-50 text-rose-700 border-rose-200"
                              : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                          }`}
                        >
                          {speakingMessageId === m.id ? (
                            <>
                              <Square size={10} /> Stop Voice-Over
                            </>
                          ) : (
                            <>
                              <Volume2 size={11} /> Play Voice-Over
                            </>
                          )}
                        </button>
                      )}
                    </div>

                    {m.suggestedModules && m.suggestedModules.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {m.suggestedModules.map((mod) => (
                          <Link
                            key={mod.code + mod.href}
                            href={mod.href}
                            className="inline-flex items-center gap-1 text-[10px] font-bold bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 px-2 py-1 rounded-lg transition-colors"
                          >
                            <span>Open {mod.label}</span>
                            <ArrowUpRight size={11} />
                          </Link>
                        ))}
                      </div>
                    )}

                    {/* Follow-Up Prompt Chips on Latest Assistant Reply */}
                    {m.id === lastAssistantId && m.followUpPrompts && m.followUpPrompts.length > 0 && (
                      <div className="pt-1 flex flex-wrap gap-1.5">
                        {m.followUpPrompts.map((fp) => (
                          <button
                            key={fp}
                            type="button"
                            onClick={() => void sendPrompt(fp)}
                            className="inline-flex items-center gap-1 text-[11px] font-semibold bg-white hover:bg-indigo-50 text-indigo-700 border border-indigo-200 rounded-full px-3 py-1 transition-colors cursor-pointer"
                          >
                            <Sparkles size={10} className="text-indigo-500 shrink-0" />
                            <span>{fp}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            ))
          )}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200 rounded-2xl rounded-tl-sm px-4 py-3 text-xs text-slate-600 flex items-center gap-2.5 shadow-2xs">
                <Sparkles size={15} className="text-indigo-600 animate-spin" />
                <span>
                  {analysisMode === "DEEP"
                    ? "Running Gemini Deep Analysis across your permitted Trend MR tables..."
                    : "Fetching exact live numbers from Trend MR..."}
                </span>
              </div>
            </div>
          )}
          <div ref={listEndRef} />
        </div>

        {/* Gemini Prompt Composer Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt();
          }}
          className="p-3 bg-white border-t border-slate-200 space-y-2 shrink-0"
        >
          {messages.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 shrink-0">
                Pivot Lens:
              </span>
              {QUICK_ANALYTICAL_LENSES.map((lens) => (
                <button
                  key={`strip-${lens.label}`}
                  type="button"
                  disabled={loading}
                  onClick={() => void sendPrompt(lens.prompt, "DEEP")}
                  className="shrink-0 inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-50/80 hover:bg-indigo-100 text-indigo-800 border border-indigo-200/80 transition-colors cursor-pointer disabled:opacity-50"
                >
                  {lens.label}
                </button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-2">
            {micSupported && (
              <button
                type="button"
                onClick={toggleVoiceInput}
                className={`p-2.5 rounded-xl border transition-all shrink-0 ${
                  isListening
                    ? "bg-rose-600 text-white border-rose-700 animate-pulse shadow-sm"
                    : "bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200"
                }`}
                title={isListening ? "Stop voice input" : "Speak your question"}
              >
                {isListening ? <MicOff size={16} /> : <Mic size={16} />}
              </button>
            )}

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                isListening
                  ? "Listening... ask your Trend MR question"
                  : "Ask Trend MR Gemini AI anything inside your role scope..."
              }
              className="flex-1 bg-slate-50 border border-slate-200 rounded-2xl px-4 py-2.5 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
            />

            <button
              type="submit"
              disabled={loading || !input.trim()}
              className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2.5 rounded-2xl text-xs font-bold shadow-xs transition-colors shrink-0 cursor-pointer"
            >
              <Send size={14} />
              <span className="hidden sm:inline">Ask</span>
            </button>
          </div>

          <div className="flex items-center justify-between gap-2 px-1">
            <div className="inline-flex items-center gap-1 bg-slate-100 p-0.5 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setAnalysisMode("QUICK")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  analysisMode === "QUICK"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Zap size={11} /> Fast
              </button>
              <button
                type="button"
                onClick={() => setAnalysisMode("DEEP")}
                className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[10px] font-bold transition-colors cursor-pointer ${
                  analysisMode === "DEEP"
                    ? "bg-white text-indigo-700 shadow-2xs"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                <Layers size={11} /> Deep Analysis
              </button>
            </div>

            <span className="text-[10px] text-slate-400">
              Internal software only • Exact live numbers
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}

interface SpeakingAiFloatingWidgetProps {
  userRole?: string | null;
  triggerQuery?: string | null;
  onClearTriggerQuery?: () => void;
}

export function SpeakingAiFloatingWidget({
  userRole,
  triggerQuery,
  onClearTriggerQuery,
}: SpeakingAiFloatingWidgetProps) {
  const isPhone = useIsPhoneViewport();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (isPhone) {
      setOpen(false);
      return;
    }
    if (triggerQuery && triggerQuery.trim()) {
      setOpen(true);
    }
  }, [isPhone, triggerQuery]);

  if (isPhone) {
    return null;
  }

  return (
    <div className="hidden md:block">
      {open && (
        <div className="fixed bottom-20 right-6 z-50 w-[470px] max-w-[92vw]">
          <SpeakingAiPanel
            mode="drawer"
            onClose={() => setOpen(false)}
            userRole={userRole}
            triggerQuery={triggerQuery}
            onTriggerConsumed={onClearTriggerQuery}
          />
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 via-sky-600 to-slate-900 hover:from-indigo-700 hover:to-slate-950 text-white text-xs font-bold shadow-xl border border-indigo-400/30 transition-all cursor-pointer"
        title="Open Trend MR Gemini AI Search & Voice-Over"
      >
        <Sparkles size={15} className="text-sky-200 shrink-0" />
        <span>Gemini AI</span>
        <Volume2 size={14} className="text-emerald-300 shrink-0" />
      </button>
    </div>
  );
}
