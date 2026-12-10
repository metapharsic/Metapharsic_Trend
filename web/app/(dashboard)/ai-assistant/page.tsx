"use client";

import React from "react";
import { SpeakingAiPanel } from "@/components/speaking-ai-assistant";

export default function InternalAiAssistantPage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900">
            Trend MR Gemini AI Workspace
          </h1>
          <p className="text-xs text-slate-500">
            Conversational internal AI search, multi-turn follow-ups, live metric tables, and spoken Voice-Over tailored to your role.
          </p>
        </div>
      </div>

      <SpeakingAiPanel mode="page" />
    </div>
  );
}
