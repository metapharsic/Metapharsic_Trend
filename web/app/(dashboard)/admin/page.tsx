"use client";

import React, { useState } from "react";
import Link from "next/link";
import { BarChart3, KeyRound, Calculator, Zap, FileSpreadsheet, Scale } from "lucide-react";
import { ExecutiveKpiDashboard } from "@/components/executive-kpi-dashboard";
import { AdminUserPasswords } from "@/components/admin/admin-user-passwords";
import { AdminPtrCalculator } from "@/components/admin/admin-ptr-calculator";
import { ProfitTestingSheet } from "@/components/admin/profit-testing-sheet";

type AdminTab = "kpis" | "ptr-calculator" | "profit-testing" | "passwords";

export default function AdminDashboardPage() {
  const [activeTab, setActiveTab] = useState<AdminTab>("ptr-calculator");

  return (
    <div className="space-y-6 pb-12">
      {/* Top Admin Navigation Tabs */}
      <div className="bg-white rounded-2xl p-2 shadow-sm border border-slate-200 flex flex-wrap items-center gap-1.5">
        <button
          onClick={() => setActiveTab("kpis")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "kpis"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <BarChart3 size={15} />
          <span>Executive Overview</span>
        </button>

        <button
          onClick={() => setActiveTab("ptr-calculator")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "ptr-calculator"
              ? "bg-indigo-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <Calculator size={15} />
          <span>PTR Profit &amp; Commercial Strategy Calculator</span>
        </button>

        <button
          onClick={() => setActiveTab("profit-testing")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "profit-testing"
              ? "bg-emerald-600 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <FileSpreadsheet size={15} />
          <span>Profit Testing Sheet</span>
        </button>

        <button
          onClick={() => setActiveTab("passwords")}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "passwords"
              ? "bg-slate-900 text-white shadow-sm"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
          }`}
        >
          <KeyRound size={15} />
          <span>Staff &amp; Passwords</span>
        </button>

        <Link
          href="/pcd"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200"
        >
          <Scale size={15} />
          <span>PCD Franchise &amp; Stock</span>
        </Link>

        <Link
          href="/admin/whatsapp-intake"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all bg-emerald-700 hover:bg-emerald-800 text-white shadow-sm sm:ml-auto"
          title="Import or inspect WhatsApp Group box placements, meta* orders, samples, and cash collected"
        >
          <span>WA Group Intake</span>
        </Link>

        <Link
          href="/admin/system-config"
          className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold transition-all bg-gradient-to-r from-indigo-600 to-slate-800 hover:from-indigo-500 hover:to-slate-700 text-white shadow-sm"
          title="Open System Configuration & OTA Update Center"
        >
          <Zap size={14} className="fill-amber-300 text-amber-200" />
          <span>System Config &amp; OTA Sync</span>
        </Link>
      </div>

      {/* Tab Contents */}
      {activeTab === "kpis" && (
        <ExecutiveKpiDashboard
          title="Admin Executive Dashboard"
          subtitle="Enterprise workforce, field coverage, commercial order volume, and compliance KPIs."
        />
      )}

      {activeTab === "ptr-calculator" && <AdminPtrCalculator />}

      {activeTab === "profit-testing" && <ProfitTestingSheet />}

      {activeTab === "passwords" && <AdminUserPasswords />}
    </div>
  );
}
