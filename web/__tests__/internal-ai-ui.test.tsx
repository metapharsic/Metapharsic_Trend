/**
 * @jest-environment jsdom
 */
import React from "react";
import "@testing-library/jest-dom";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { SpeakingAiFloatingWidget, SpeakingAiPanel } from "../components/speaking-ai-assistant";
import { apiClient } from "../lib/api-client";

jest.mock("next/navigation", () => ({
  usePathname: () => "/ai-assistant",
}));

jest.mock("../lib/api-client", () => ({
  apiClient: {
    get: jest.fn().mockResolvedValue({
      data: {
        data: {
          configuredModel: "qwen:latest",
          activeCandidateModel: null,
          ollamaReachable: false,
          role: "MR",
          scopeLabel: "Personal field scope",
          starterPrompts: ["What is my overdue collection?"],
          runtimeModeNote: "Precision Live DB",
          activeScreen: {
            path: "/tour-plans/new",
            screenName: "Plan Field Tour & Collection Capture",
            purpose: "Schedule stops and capture promised chemist collections.",
            contextualPrompts: ["Which overdue chemists should I add to today's tour plan?"],
          },
        },
      },
    }),
    post: jest.fn().mockResolvedValue({
      data: {
        data: {
          reply: "**Live Summary**: Total Outstanding is ₹22,500 across 2 unpaid invoices.",
          speechText: "Live Summary: Total Outstanding is Rs 22,500 across 2 unpaid invoices.",
          modelUsed: "precision-gemini-engine",
          mode: "DEEP",
          angle: "RISK",
          activeScreen: {
            path: "/tour-plans/new",
            screenName: "Plan Field Tour & Collection Capture",
            purpose: "Schedule stops and capture promised chemist collections.",
          },
          latencyMs: 38,
          reasoningSteps: ["Enforced RBAC scope for MR", "Classified intents: COLLECTIONS"],
          analysisPoints: ["Care Pharmacy holds ₹22,500 overdue across 2 unpaid invoices."],
          suggestions: [
            {
              priority: "HIGH",
              title: "Prioritize collection from Care Pharmacy",
              detail: "Collect against oldest unpaid invoices and record payment on next tour stop.",
              impactBadge: "Unlocks ₹22,500",
              actionLabel: "Open Plan Field Tour",
              actionHref: "/tour-plans/new",
            },
          ],
          metricsCards: [
            { label: "Total Due", value: "₹22,500", delta: "2 open invoices", tone: "warn" },
            { label: "MTD Collection", value: "₹18,000", delta: "0% MoM", tone: "good" },
          ],
          charts: [
            {
              title: "Receivables Aging Split",
              subtitle: "Current vs aged exposure across permitted accounts",
              kind: "STACKED_BAR",
              items: [
                { label: "0-30 Days", value: 12500, displayValue: "₹12,500", pct: 56, tone: "good" },
                { label: "31-60 Days", value: 10000, displayValue: "₹10,000", pct: 44, tone: "warn" },
              ],
            },
          ],
          tables: [
            {
              title: "Priority Chemist Collections",
              columns: ["Chemist", "Due Amount", "Status"],
              rows: [["Care Pharmacy", "₹22,500", "WARNING"]],
            },
          ],
          followUpPrompts: ["Show open invoices for Care Pharmacy"],
          searchMatches: [
            {
              kind: "CHEMIST",
              title: "Care Pharmacy",
              subtitle: "Deccan",
              href: "/tour-plans/new",
              badge: "Due ₹22,500",
              precisionSummary: "Outstanding: ₹22,500 | 2 unpaid invoice(s)",
            },
          ],
          suggestedModules: [],
        },
      },
    }),
  },
}));

function mockMatchMedia(isPhone: boolean) {
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    value: jest.fn().mockImplementation((query: string) => ({
      matches: query.includes("max-width: 767px") ? isPhone : !isPhone,
      media: query,
      onchange: null,
      addListener: jest.fn(),
      removeListener: jest.fn(),
      addEventListener: jest.fn(),
      removeEventListener: jest.fn(),
      dispatchEvent: jest.fn(),
    })),
  });
}

describe("Trend MR Gemini AI Workspace & Phone Gray-Out", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    window.HTMLElement.prototype.scrollIntoView = jest.fn();
  });

  it("hides floating widget and grays out AI Search panel on phone screens (<768px)", () => {
    mockMatchMedia(true);

    const { container: floatContainer } = render(<SpeakingAiFloatingWidget userRole="MR" />);
    expect(floatContainer.firstChild).toBeNull();

    render(<SpeakingAiPanel mode="page" userRole="MR" />);
    const disabledBanner = screen.getByText(/AI Search & Voice-Over Disabled on Phone/i);
    expect(disabledBanner).toBeInTheDocument();
    const card = disabledBanner.closest("[aria-disabled='true']");
    expect(card).toHaveClass("grayscale");
    expect(card).toHaveClass("pointer-events-none");
  });

  it("renders Gemini Deep Analysis mode toggle, KPI cards, live tables, thinking trace, and follow-up chips on desktop", async () => {
    mockMatchMedia(false);

    render(<SpeakingAiFloatingWidget userRole="MR" />);
    const trigger = screen.getByTitle(/Open Trend MR Gemini AI Search & Voice-Over/i);
    expect(trigger).toBeInTheDocument();

    fireEvent.click(trigger);

    expect(
      await screen.findByRole("button", { name: /Screen: Plan Field Tour & Collection Capture/i })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /What-If Sim/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Root Cause/i })).toBeInTheDocument();

    const deepBtn = await screen.findByRole("button", { name: /Deep Analysis/i });
    fireEvent.click(deepBtn);

    const input = await screen.findByPlaceholderText(/Ask Trend MR Gemini AI anything/i);
    fireEvent.change(input, { target: { value: "Care Pharmacy due" } });
    fireEvent.submit(input.closest("form")!);

    expect(await screen.findByText(/Total Outstanding is ₹22,500/i)).toBeInTheDocument();
    expect(screen.getByText(/Gemini Analysis & Key Drivers/i)).toBeInTheDocument();
    expect(screen.getByText(/Receivables Aging Split/i)).toBeInTheDocument();
    expect(screen.getByText(/Unlocks ₹22,500/i)).toBeInTheDocument();
    expect(screen.getByText(/2 open invoices/i)).toBeInTheDocument();
    expect(screen.getByText(/Prioritize collection from Care Pharmacy/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Open Plan Field Tour/i })).toHaveAttribute("href", "/tour-plans/new");
    expect(screen.getByText("Priority Chemist Collections")).toBeInTheDocument();
    expect(screen.getByText(/Deep Analysis trace \(38 ms\)/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Show open invoices for Care Pharmacy/i })).toBeInTheDocument();
    expect(apiClient.post).toHaveBeenCalledWith(
      "/api/ai/assistant",
      expect.objectContaining({ mode: "DEEP" })
    );

    const forecastLens = screen.getByRole("button", { name: /Forecast Pace/i });
    fireEvent.click(forecastLens);
    await waitFor(() => expect(apiClient.post).toHaveBeenCalledTimes(2));
    expect(apiClient.post).toHaveBeenLastCalledWith(
      "/api/ai/assistant",
      expect.objectContaining({
        mode: "DEEP",
        message: expect.stringMatching(/Forecast month-end sales/i),
      })
    );
    await waitFor(() =>
      expect(screen.getAllByText(/Total Outstanding is ₹22,500/i).length).toBe(2)
    );
  });
});
