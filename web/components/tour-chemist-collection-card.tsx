"use client";

import React, { useState } from "react";
import {
  IndianRupee,
  Wallet,
  Calendar,
  Phone,
  User,
  CheckCircle2,
  AlertCircle,
  ChevronDown,
  ChevronUp,
  RefreshCw,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import type {
  TourCollectionStatus,
  TourEntityCollectionPlan,
} from "@/lib/tour-collection";

export interface ChemistCreditSnapshot {
  chemistId: string;
  name: string;
  creditLimit: number | null;
  outstanding: number;
  status: string;
  riskTier?: string;
  unpaidInvoicesCount?: number;
  openInvoices?: Array<{
    id: string;
    invoiceNo: string;
    date: string;
    unpaidBalance: number;
    ageDays: number;
  }>;
  lastPaymentDate?: string | null;
  lastPaymentAmount?: number | null;
}

interface TourChemistCollectionCardProps {
  chemist: {
    id: string;
    name: string;
    beatName?: string;
    subArea?: string;
    contactPerson?: string;
    mobile?: string;
  };
  credit?: ChemistCreditSnapshot | null;
  collectionPlan: TourEntityCollectionPlan;
  onChangePlan: (next: TourEntityCollectionPlan) => void;
  onRefreshCredit: () => Promise<void>;
}

function formatInr(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "₹0";
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));
}

export function TourChemistCollectionCard({
  chemist,
  credit,
  collectionPlan,
  onChangePlan,
  onRefreshCredit,
}: TourChemistCollectionCardProps) {
  const [expanded, setExpanded] = useState<boolean>(
    Boolean((credit?.outstanding ?? 0) > 0 || collectionPlan.expectedAmount || collectionPlan.recordedAmount)
  );
  const [showPayForm, setShowPayForm] = useState(false);
  const [payAmount, setPayAmount] = useState(
    credit?.outstanding && credit.outstanding > 0 ? String(Math.round(credit.outstanding)) : ""
  );
  const [payRef, setPayRef] = useState("");
  const [selectedInvoiceId, setSelectedInvoiceId] = useState("");
  const [paying, setPaying] = useState(false);
  const [payMsg, setPayMsg] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  const outstanding = credit?.outstanding ?? 0;
  const status = collectionPlan.collectionStatus || (outstanding > 0 ? "FOLLOW_UP" : "NONE");
  const isOverdue = outstanding > 0 && (credit?.status === "BREACHED" || credit?.riskTier === "CRITICAL" || credit?.status === "WARNING");

  const handleRecordPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericAmount = Number(payAmount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      setPayMsg({ type: "err", text: "Enter a valid positive collection amount." });
      return;
    }
    setPaying(true);
    setPayMsg(null);
    try {
      await apiClient.post("/api/mr/collections", {
        chemistId: chemist.id,
        amount: numericAmount,
        refNumber: payRef.trim() || undefined,
        invoiceId: selectedInvoiceId || undefined,
      });

      const recordedLabel = payRef.trim() || "Tour Plan Quick Entry";
      onChangePlan({
        ...collectionPlan,
        collectionStatus: "COLLECTED",
        recordedAmount: (collectionPlan.recordedAmount ?? 0) + numericAmount,
        recordedRef: recordedLabel,
        remark:
          collectionPlan.remark ||
          `Collected ${formatInr(numericAmount)}${payRef.trim() ? ` (${payRef.trim()})` : ""}`,
      });
      setPayMsg({
        type: "ok",
        text: `Recorded ${formatInr(numericAmount)} payment into ledger & FIFO invoices.`,
      });
      setPayAmount("");
      setPayRef("");
      setSelectedInvoiceId("");
      setShowPayForm(false);
      await onRefreshCredit();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to log payment. Check chemist assignment/territory.";
      setPayMsg({ type: "err", text: msg });
    } finally {
      setPaying(false);
    }
  };

  return (
    <div className="bg-white border border-purple-200 rounded-xl p-3 space-y-2.5 shadow-2xs">
      {/* Header strip */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex items-center gap-2 flex-wrap">
          <span className="font-bold text-xs text-purple-950 truncate">{chemist.name}</span>
          {(chemist.beatName || chemist.subArea) && (
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">
              {chemist.beatName?.split(":")[0] || chemist.subArea}
            </span>
          )}
          <span
            className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${
              isOverdue
                ? "bg-rose-50 text-rose-700 border-rose-200"
                : outstanding > 0
                ? "bg-amber-50 text-amber-800 border-amber-200"
                : "bg-emerald-50 text-emerald-700 border-emerald-200"
            }`}
          >
            <IndianRupee size={10} />
            {outstanding > 0 ? `Due: ${formatInr(outstanding)}` : "No Pending Due"}
          </span>
          {credit?.unpaidInvoicesCount ? (
            <span className="text-[10px] text-slate-600 font-medium">
              ({credit.unpaidInvoicesCount} open inv{credit.unpaidInvoicesCount > 1 ? "s" : ""})
            </span>
          ) : null}
          {collectionPlan.recordedAmount ? (
            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
              <CheckCircle2 size={10} /> Logged: {formatInr(collectionPlan.recordedAmount)}
            </span>
          ) : null}
        </div>

        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 hover:text-purple-900 bg-purple-50 hover:bg-purple-100 px-2.5 py-1 rounded-lg transition-colors"
        >
          <Wallet size={12} />
          <span>{expanded ? "Hide Collection Info" : "Update Collection Info"}</span>
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
        </button>
      </div>

      {payMsg && (
        <div
          className={`flex items-center gap-1.5 text-[11px] font-semibold px-2.5 py-1.5 rounded-lg border ${
            payMsg.type === "ok"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-700 border-rose-200"
          }`}
        >
          {payMsg.type === "ok" ? <CheckCircle2 size={12} /> : <AlertCircle size={12} />}
          <span>{payMsg.text}</span>
        </div>
      )}

      {expanded && (
        <div className="pt-2 border-t border-slate-100 space-y-3">
          {/* Credit Telemetry & Last Payment Strip */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] bg-slate-50 p-2.5 rounded-lg border border-slate-200/80">
            <div>
              <span className="text-slate-400 block uppercase font-bold text-[9px]">Outstanding</span>
              <span className="font-bold text-slate-900">{formatInr(outstanding)}</span>
            </div>
            <div>
              <span className="text-slate-400 block uppercase font-bold text-[9px]">Credit Limit</span>
              <span className="font-bold text-slate-900">
                {credit?.creditLimit != null ? formatInr(credit.creditLimit) : "No Limit"}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block uppercase font-bold text-[9px]">Last Payment</span>
              <span className="font-bold text-slate-900">
                {credit?.lastPaymentAmount != null ? formatInr(credit.lastPaymentAmount) : "—"}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block uppercase font-bold text-[9px]">Last Paid Date</span>
              <span className="font-semibold text-slate-700">
                {credit?.lastPaymentDate
                  ? new Date(credit.lastPaymentDate).toLocaleDateString("en-IN")
                  : "—"}
              </span>
            </div>
          </div>

          {/* Tour Stop Collection Update Fields */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Collection Plan Status
              </label>
              <select
                value={status}
                onChange={(e) =>
                  onChangePlan({
                    ...collectionPlan,
                    collectionStatus: e.target.value as TourCollectionStatus,
                  })
                }
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-purple-500"
              >
                <option value="FOLLOW_UP">Collection Follow-Up</option>
                <option value="PROMISED">Payment Promised</option>
                <option value="COLLECTED">Collected</option>
                <option value="DISPUTED">Disputed / Hold</option>
                <option value="NONE">No Collection Due</option>
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Expected Amount (₹)
              </label>
              <input
                type="number"
                min={0}
                step="1"
                placeholder="e.g. 15000"
                value={collectionPlan.expectedAmount ?? ""}
                onChange={(e) =>
                  onChangePlan({
                    ...collectionPlan,
                    expectedAmount: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
                <Calendar size={10} /> Promised / Follow-Up Date
              </label>
              <input
                type="date"
                value={collectionPlan.promisedDate ?? ""}
                onChange={(e) =>
                  onChangePlan({
                    ...collectionPlan,
                    promisedDate: e.target.value || null,
                  })
                }
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
                <User size={10} /> Contact Person
              </label>
              <input
                type="text"
                placeholder={chemist.contactPerson || "Owner / Accountant"}
                value={collectionPlan.contactPerson ?? ""}
                onChange={(e) =>
                  onChangePlan({
                    ...collectionPlan,
                    contactPerson: e.target.value,
                  })
                }
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
                <Phone size={10} /> Entity Mobile
              </label>
              <input
                type="text"
                placeholder={chemist.mobile || "Phone number"}
                value={collectionPlan.mobile ?? ""}
                onChange={(e) =>
                  onChangePlan({
                    ...collectionPlan,
                    mobile: e.target.value,
                  })
                }
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <label className="block text-[10px] font-bold uppercase text-slate-500 mb-1">
                Collection Note / Cheque / Discussion Update
              </label>
              <input
                type="text"
                maxLength={280}
                placeholder="e.g. Chemist promised NEFT for INV-1042 on Saturday..."
                value={collectionPlan.remark ?? ""}
                onChange={(e) =>
                  onChangePlan({
                    ...collectionPlan,
                    remark: e.target.value,
                  })
                }
                className="w-full text-xs bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none focus:border-purple-500"
              />
            </div>
          </div>

          {/* Toggle Quick Ledger Collection Payment */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={() => setShowPayForm((v) => !v)}
              className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-700 hover:text-emerald-800 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
            >
              <IndianRupee size={12} />
              <span>{showPayForm ? "Cancel Payment Entry" : "Record Actual Collection Payment Now"}</span>
            </button>
          </div>

          {showPayForm && (
            <form
              onSubmit={handleRecordPayment}
              className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-3 grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-end"
            >
              <div>
                <label className="block text-[10px] font-bold uppercase text-emerald-900 mb-1">
                  Collected Amount (₹) *
                </label>
                <input
                  type="number"
                  min={1}
                  step="0.01"
                  required
                  value={payAmount}
                  onChange={(e) => setPayAmount(e.target.value)}
                  className="w-full text-xs bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-emerald-900 mb-1">
                  Against Invoice (Optional)
                </label>
                <select
                  value={selectedInvoiceId}
                  onChange={(e) => setSelectedInvoiceId(e.target.value)}
                  className="w-full text-xs bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none"
                >
                  <option value="">Auto FIFO Reconciliation</option>
                  {(credit?.openInvoices || []).map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNo} ({formatInr(inv.unpaidBalance)} due)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase text-emerald-900 mb-1">
                  Mode / Ref # (UPI, Cash, Chq)
                </label>
                <input
                  type="text"
                  placeholder="UPI / Chq No / Cash"
                  value={payRef}
                  onChange={(e) => setPayRef(e.target.value)}
                  className="w-full text-xs bg-white border border-emerald-300 rounded-lg px-2.5 py-1.5 text-slate-900 focus:outline-none"
                />
              </div>

              <button
                type="submit"
                disabled={paying}
                className="inline-flex items-center justify-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-bold px-3 py-1.5 rounded-lg shadow-xs transition-colors cursor-pointer"
              >
                {paying ? (
                  <>
                    <RefreshCw size={12} className="animate-spin" /> Saving...
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={12} /> Post Collection
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
