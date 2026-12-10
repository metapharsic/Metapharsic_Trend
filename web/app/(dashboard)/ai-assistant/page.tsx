"use client";

import React from "react";
import { SpeakingAiPanel } from "@/components/speaking-ai-assistant";

export default function InternalAiAssistantPage() {
  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h1 className="text-xl font-display font-bold text-slate-900">
            Trend MR Internal AI Search &amp; Voice-Over
          </h1>
          <p className="text-xs text-slate-500">
            Search internal Trend MR records, workflows, and permitted dashboards with instant Voice-Over readout for your role.
          </p>
        </div>
      </div>

      <SpeakingAiPanel mode="page" />
    </div>
  );
}
