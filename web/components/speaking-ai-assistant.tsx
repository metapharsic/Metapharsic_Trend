"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bot,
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
}

interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  speechText?: string;
  modelUsed?: string;
  engine?: "OLLAMA" | "INTERNAL_SEARCH_ENGINE" | "SCOPE_GUARD";
  blocked?: boolean;
  searchMatches?: SearchMatchItem[];
  suggestedModules?: SuggestedModule[];
}

interface AiStatusResponse {
  configuredModel: string;
  activeCandidateModel: string | null;
  ollamaReachable: boolean;
  role: string;
  scopeLabel: string;
  starterPrompts: string[];
  runtimeModeNote: string;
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
  const pathname = usePathname();
  const [status, setStatus] = useState<AiStatusResponse | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speechSupported, setSpeechSupported] = useState(false);
  const [micSupported, setMicSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
  const [speechRate, setSpeechRate] = useState<number>(1.05);

  const listEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);
  const speakSessionRef = useRef(0);
  const lastConsumedTriggerRef = useRef<string | null>(null);

  const stopSpeaking = useCallback(() => {
    speakSessionRef.current += 1;
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingMessageId(null);
  }, []);

  const speakText = useCallback(
    (msgId: string, textToSpeak: string) => {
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
    [speechRate]
  );

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSpeechSupported("speechSynthesis" in window);
    const SpeechRec =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    setMicSupported(Boolean(SpeechRec));

    if ("speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
    }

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
    let active = true;
    apiClient
      .get("/api/ai/assistant")
      .then((res) => {
        if (active && res.data?.data) {
          setStatus(res.data.data);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [userRole]);

  useEffect(() => {
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, loading]);

  const sendPrompt = useCallback(
    async (promptText?: string) => {
      const clean = (promptText ?? input).trim();
      if (!clean || loading) return;

      stopSpeaking();
      const userMsg: ChatMessage = {
        id: `u-${Date.now()}`,
        role: "user",
        content: clean,
      };

      const nextHistory = [...messages.slice(-6), userMsg].map((m) => ({
        role: m.role,
        content: m.content,
      }));

      setMessages((prev) => [...prev, userMsg]);
      if (!promptText) setInput("");
      setLoading(true);

      try {
        const res = await apiClient.post("/api/ai/assistant", {
          message: clean,
          currentPath: pathname,
          history: nextHistory,
        });
        const data = res.data?.data;
        const aiMsg: ChatMessage = {
          id: `a-${Date.now()}`,
          role: "assistant",
          content: data?.reply || "Unable to formulate a search result.",
          speechText: data?.speechText || data?.reply,
          modelUsed: data?.modelUsed,
          engine: data?.engine,
          blocked: Boolean(data?.blocked),
          searchMatches: data?.searchMatches || [],
          suggestedModules: data?.suggestedModules || [],
        };
        setMessages((prev) => [...prev, aiMsg]);
        if (autoSpeak && speechSupported && aiMsg.speechText) {
          speakText(aiMsg.id, aiMsg.speechText);
        }
      } catch {
        const errMsg: ChatMessage = {
          id: `e-${Date.now()}`,
          role: "assistant",
          content:
            "Could not reach Trend MR Internal AI Search service. Please verify your session and try again.",
          speechText:
            "Could not reach Trend MR Internal AI Search service. Please verify your session and try again.",
        };
        setMessages((prev) => [...prev, errMsg]);
      } finally {
        setLoading(false);
      }
    },
    [autoSpeak, input, loading, messages, pathname, speakText, speechSupported, stopSpeaking]
  );

  useEffect(() => {
    const clean = triggerQuery?.trim();
    if (!clean || clean === lastConsumedTriggerRef.current) return;
    lastConsumedTriggerRef.current = clean;
    void sendPrompt(clean).finally(() => {
      onTriggerConsumed?.();
    });
  }, [triggerQuery, onTriggerConsumed, sendPrompt]);

  const toggleVoiceInput = () => {
    if (!micSupported || typeof window === "undefined") return;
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
    rec.onerror = () => {
      setIsListening(false);
    };
    rec.onend = () => {
      setIsListening(false);
      const readyText = finalTranscript.trim();
      if (readyText) {
        void sendPrompt(readyText);
      }
    };
    rec.start();
  };

  const isDrawer = mode === "drawer";

  return (
    <div
      className={`flex flex-col bg-white border border-slate-200 overflow-hidden ${
        isDrawer
          ? "rounded-2xl shadow-2xl h-[78vh] max-h-[650px] w-full"
          : "rounded-2xl shadow-sm h-[calc(100vh-11rem)] min-h-[540px] w-full"
      }`}
    >
      {/* Header */}
      <div className="px-4 py-3 bg-gradient-to-r from-slate-900 via-indigo-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-indigo-500/20 border border-indigo-400/40 flex items-center justify-center shrink-0">
            <Bot size={18} className="text-indigo-200" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold truncate">Trend MR AI Search &amp; Voice-Over</h3>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/20 text-emerald-200 border border-emerald-400/30">
                <ShieldCheck size={10} /> Internal Only • {status?.role || userRole || "USER"}
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate">
              {status?.runtimeModeNote || "Connecting to internal AI search..."}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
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

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setMessages([]);
              }}
              className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 transition-colors"
              title="Clear search history"
            >
              <Trash2 size={14} />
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
              title="Close AI Search"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Role Scope Banner */}
      <div className="px-4 py-2 bg-indigo-50/70 border-b border-indigo-100 flex items-center justify-between gap-2 text-[11px] text-indigo-900 shrink-0">
        <span className="truncate font-medium">
          <strong>RBAC Scope:</strong> {status?.scopeLabel || "Only authorized Trend MR internal search."}
        </span>
        <span className="shrink-0 font-mono text-[10px] bg-white px-2 py-0.5 rounded border border-indigo-200 text-indigo-700 font-bold">
          {status?.ollamaReachable && status.activeCandidateModel
            ? `AI: ${status.activeCandidateModel}`
            : "Live Internal Search"}
        </span>
      </div>

      {/* Chat & Search Results */}
      <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/60">
        {messages.length === 0 ? (
          <div className="space-y-4 py-2">
            <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs space-y-2">
              <div className="flex items-center gap-2 text-indigo-700 font-bold text-xs">
                <Sparkles size={15} />
                <span>Search Inside Trend MR with Instant Voice-Over</span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">
                Search chemists, doctors, medicines, invoices, or ask workflow questions within your{" "}
                <strong>{status?.role || userRole || "account"}</strong> permissions. Results are spoken aloud automatically via Voice-Over.
              </p>
            </div>

            {status?.starterPrompts && status.starterPrompts.length > 0 && (
              <div className="space-y-2">
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 px-1">
                  Quick Searches for {status.role}
                </p>
                <div className="grid grid-cols-1 gap-2">
                  {status.starterPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendPrompt(prompt)}
                      className="text-left text-xs font-medium text-slate-800 bg-white hover:bg-indigo-50/70 border border-slate-200 hover:border-indigo-300 rounded-xl px-3.5 py-2.5 transition-colors flex items-center justify-between gap-2 shadow-2xs cursor-pointer"
                    >
                      <span>{prompt}</span>
                      <ArrowUpRight size={14} className="text-indigo-500 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          messages.map((m) => (
            <div
              key={m.id}
              className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
            >
              <div
                className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs leading-relaxed shadow-2xs space-y-2 ${
                  m.role === "user"
                    ? "bg-indigo-600 text-white rounded-br-sm"
                    : m.blocked
                    ? "bg-amber-50 border border-amber-200 text-amber-950 rounded-bl-sm"
                    : "bg-white border border-slate-200 text-slate-800 rounded-bl-sm"
                }`}
              >
                <div className="whitespace-pre-wrap">{m.content}</div>

                {/* Structured Search Matches */}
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
                          className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-slate-50 hover:bg-indigo-50 border border-slate-200 hover:border-indigo-200 transition-colors"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] font-bold px-1.5 py-0.2 rounded bg-indigo-100 text-indigo-800 uppercase shrink-0">
                                {hit.kind}
                              </span>
                              <span className="font-bold text-slate-900 truncate">{hit.title}</span>
                            </div>
                            <div className="text-[10px] text-slate-500 truncate">{hit.subtitle}</div>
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

                {m.role === "assistant" && (
                  <div className="pt-1.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                    {m.modelUsed && (
                      <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                        {m.modelUsed}
                      </span>
                    )}

                    {speechSupported && (m.speechText || m.content) && (
                      <button
                        type="button"
                        onClick={() =>
                          speakingMessageId === m.id
                            ? stopSpeaking()
                            : speakText(m.id, m.speechText || m.content)
                        }
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-bold border transition-colors ${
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
                )}

                {m.suggestedModules && m.suggestedModules.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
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
              </div>
            </div>
          ))
        )}

        {loading && (
          <div className="flex justify-start">
            <div className="bg-white border border-slate-200 rounded-2xl rounded-bl-sm px-3.5 py-2.5 text-xs text-slate-500 flex items-center gap-2 shadow-2xs">
              <span className="w-2 h-2 rounded-full bg-indigo-500 animate-ping" />
              <span>Searching Trend MR records...</span>
            </div>
          </div>
        )}
        <div ref={listEndRef} />
      </div>

      {/* Input Bar */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendPrompt();
        }}
        className="p-3 bg-white border-t border-slate-200 flex items-center gap-2 shrink-0"
      >
        {micSupported && (
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`p-2.5 rounded-xl border transition-all shrink-0 ${
              isListening
                ? "bg-rose-600 text-white border-rose-700 animate-pulse shadow-sm"
                : "bg-slate-50 hover:bg-indigo-50 text-slate-700 border-slate-200"
            }`}
            title={isListening ? "Stop voice search" : "Speak to search Trend MR"}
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
              ? "Listening... speak your search query"
              : "Search chemists, doctors, medicines, invoices, or ask AI..."
          }
          className="flex-1 bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
        />

        <button
          type="submit"
          disabled={loading || !input.trim()}
          className="inline-flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-xs transition-colors shrink-0 cursor-pointer"
        >
          <Send size={14} />
          <span className="hidden sm:inline">Search</span>
        </button>
      </form>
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
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (triggerQuery && triggerQuery.trim()) {
      setOpen(true);
    }
  }, [triggerQuery]);

  return (
    <>
      {open && (
        <div className="fixed bottom-20 right-4 sm:right-6 z-50 w-[calc(100vw-2rem)] sm:w-[440px] max-w-[460px]">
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
        className="fixed bottom-5 right-5 z-40 inline-flex items-center gap-2 px-4 py-3 rounded-full bg-gradient-to-r from-indigo-600 to-slate-900 hover:from-indigo-700 hover:to-slate-950 text-white text-xs font-bold shadow-xl border border-indigo-400/30 transition-all cursor-pointer"
        title="Open Trend MR Internal AI Search & Voice-Over"
      >
        <Search size={15} className="text-indigo-200 shrink-0" />
        <span>AI Search</span>
        <Volume2 size={14} className="text-emerald-300 shrink-0" />
      </button>
    </>
  );
}
