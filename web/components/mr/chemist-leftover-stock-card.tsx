"use client";

import React, { useMemo, useState } from "react";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Package, RefreshCw } from "lucide-react";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import {
  evaluateLeftoverQuantityCheck,
  type InvoicedChemistStockContext,
} from "@/lib/chemist-stock";

interface ChemistLeftoverStockCardProps {
  context: InvoicedChemistStockContext | null;
  loading: boolean;
  loadError: string | null;
  countsByProduct: Record<string, string>;
  notesByProduct: Record<string, string>;
  showMissingHighlight: boolean;
  onChangeCount: (productId: string, rawValue: string) => void;
  onChangeNotes: (productId: string, notes: string) => void;
  onRetryLoad: () => void;
}

function fmtShortDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function isValidCountStr(val: string | undefined): boolean {
  if (val === undefined || val.trim() === "") return false;
  const n = Number(val);
  return Number.isInteger(n) && n >= 0 && n <= 100000;
}

export function ChemistLeftoverStockCard({
  context,
  loading,
  loadError,
  countsByProduct,
  notesByProduct,
  showMissingHighlight,
  onChangeCount,
  onChangeNotes,
  onRetryLoad,
}: ChemistLeftoverStockCardProps) {
  const [search, setSearch] = useState("");

  const items = context?.items ?? [];
  const countedCount = useMemo(
    () => items.filter((item) => isValidCountStr(countsByProduct[item.productId])).length,
    [items, countsByProduct]
  );

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (i) =>
        i.productName.toLowerCase().includes(q) ||
        i.sku.toLowerCase().includes(q) ||
        i.lastInvoiceNo.toLowerCase().includes(q)
    );
  }, [items, search]);

  if (loading) {
    return (
      <div className="pt-3 border-t border-slate-200/80">
        <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3.5 text-xs text-amber-800 flex items-center gap-2">
          <RefreshCw size={14} className="animate-spin text-amber-600" />
          <span>Checking invoice history for this chemist…</span>
        </div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="pt-3 border-t border-slate-200/80">
        <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs text-red-700 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5">
            <AlertTriangle size={14} /> {loadError}
          </span>
          <button
            type="button"
            onClick={onRetryLoad}
            className="px-2.5 py-1 rounded-lg bg-white border border-red-200 font-semibold text-red-700 hover:bg-red-100 cursor-pointer"
          >
            Retry
          </button>
        </div>
      </div>
    );
  }

  if (!context) return null;

  if (!context.requiresLeftoverCount) {
    return (
      <div className="pt-3 border-t border-slate-200/80">
        <div
          data-testid="uninvoiced-chemist-stock-notice"
          className="rounded-xl border border-slate-200 bg-slate-50/80 p-3 text-xs text-slate-600 flex items-center gap-2"
        >
          <Package size={14} className="text-slate-400 shrink-0" />
          <span>
            No invoiced orders on file for <strong>{context.chemistName || "this chemist"}</strong> — leftover medicine stock count is not required.
          </span>
        </div>
      </div>
    );
  }

  const allComplete = countedCount === items.length && items.length > 0;

  return (
    <div
      data-testid="chemist-leftover-stock-card"
      className="pt-3 border-t border-slate-200/80 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="text-xs font-bold text-slate-900 uppercase tracking-wider flex items-center gap-1.5">
          <ClipboardCheck size={14} className="text-amber-600" />
          <span>Leftover Medicine Exact Count</span>
          <span className="ml-1 rounded-full bg-red-100 text-red-700 px-2 py-0.5 text-[10px] font-bold normal-case">
            Compulsory ({context.invoiceCount} Invoice{context.invoiceCount === 1 ? "" : "s"})
          </span>
        </label>

        <span
          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
            allComplete
              ? "bg-emerald-100 text-emerald-800"
              : "bg-amber-100 text-amber-800"
          }`}
        >
          {allComplete && <CheckCircle2 size={12} />}
          {countedCount} / {items.length} counted
        </span>
      </div>

      <div className="rounded-xl border border-amber-200 bg-amber-50/40 p-3.5 space-y-3">
        <p className="text-[11px] text-amber-900 leading-relaxed">
          Enter the physical leftover strip/unit count sitting on this chemist&apos;s shelf for each medicine we have invoiced to them (enter <strong>0</strong> if completely sold out).
        </p>

        {items.length > 3 && (
          <ScrollSearchBar
            value={search}
            onChange={setSearch}
            placeholder="Filter invoiced medicines or SKU…"
            matchedCount={filteredItems.length}
            totalCount={items.length}
            accent="slate"
          />
        )}

        <div className="max-h-80 overflow-y-auto space-y-2.5 pr-0.5">
          {filteredItems.map((item) => {
            const rawVal = countsByProduct[item.productId] ?? "";
            const isValid = isValidCountStr(rawVal);
            const numericVal = isValid ? Number(rawVal) : null;
            const qtyCheck =
              numericVal !== null ? evaluateLeftoverQuantityCheck(item, numericVal) : null;
            const hasCeilingWarning = Boolean(
              qtyCheck && (qtyCheck.exceedsTotalInvoiced || qtyCheck.exceedsExpectedStep)
            );
            const noteText = (notesByProduct[item.productId] ?? "").trim();
            const needsNoteForDiscrepancy = hasCeilingWarning && !noteText;
            const showErr = showMissingHighlight && (!isValid || needsNoteForDiscrepancy);

            return (
              <div
                key={item.productId}
                className={`rounded-xl border bg-white p-3 transition ${
                  showErr
                    ? "border-red-400 ring-1 ring-red-400/40"
                    : hasCeilingWarning
                    ? "border-amber-400 ring-1 ring-amber-300/40"
                    : isValid
                    ? "border-emerald-300"
                    : "border-slate-200"
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2.5">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-bold text-slate-900">
                        {item.productName}
                      </span>
                      <span className="text-[10px] font-mono bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded">
                        {item.sku}
                      </span>
                      {item.packSize && (
                        <span className="text-[10px] text-slate-500">
                          Pack: {item.packSize}
                        </span>
                      )}
                    </div>

                    <div className="mt-1 text-[10.5px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5">
                      <span>
                        Last Inv: <strong>{item.lastInvoiceNo}</strong> ({fmtShortDate(item.lastInvoiceDate)})
                      </span>
                      <span>
                        Total Invoiced: <strong>{item.totalInvoicedUnits}</strong>{" "}
                        <span className="text-slate-400">
                          ({item.totalInvoicedBilledQty}+{item.totalInvoicedFreeQty} free)
                        </span>
                      </span>
                      {item.lastBatchNo && <span>Batch: {item.lastBatchNo}</span>}
                    </div>

                    {item.previousLeftoverQty !== null && (
                      <div className="mt-1 text-[10.5px] text-indigo-700 font-medium">
                        Prev Count: <strong>{item.previousLeftoverQty}</strong> on{" "}
                        {fmtShortDate(item.previousCountedAt)}
                        {item.invoicedSinceLastAudit > 0
                          ? ` · +${item.invoicedSinceLastAudit} new invoiced since`
                          : ""}
                      </div>
                    )}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="w-28">
                      <label className="sr-only" htmlFor={`leftover-${item.productId}`}>
                        Exact leftover count for {item.productName}
                      </label>
                      <input
                        id={`leftover-${item.productId}`}
                        type="number"
                        min={0}
                        max={100000}
                        step={1}
                        inputMode="numeric"
                        value={rawVal}
                        onChange={(e) => onChangeCount(item.productId, e.target.value)}
                        placeholder="Exact qty *"
                        className={`w-full rounded-lg border px-2.5 py-1.5 text-sm font-bold text-slate-900 tabular-nums focus:outline-none focus:ring-2 ${
                          showErr
                            ? "border-red-400 bg-red-50/40 focus:ring-red-300"
                            : "border-slate-300 focus:ring-amber-400/40 focus:border-amber-500"
                        }`}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => onChangeCount(item.productId, "0")}
                      title="Mark completely sold out (0 remaining)"
                      className={`px-2 py-1.5 rounded-lg border text-[10.5px] font-semibold cursor-pointer transition ${
                        rawVal === "0"
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      0 Left
                    </button>
                  </div>
                </div>

                {qtyCheck && (
                  <div
                    className={`mt-2 rounded-lg px-2.5 py-1.5 text-[11px] font-medium flex items-center gap-1.5 ${
                      hasCeilingWarning
                        ? "bg-purple-50 text-purple-900 border border-purple-200"
                        : numericVal === 0
                        ? "bg-amber-50 text-amber-900 border border-amber-200"
                        : "bg-emerald-50 text-emerald-800 border border-emerald-200"
                    }`}
                  >
                    {hasCeilingWarning ? (
                      <>
                        <AlertTriangle size={12} className="shrink-0 text-purple-600" />
                        <span>{qtyCheck.warningMessage}</span>
                      </>
                    ) : (
                      <>
                        <CheckCircle2 size={12} className="shrink-0 text-emerald-600" />
                        <span>
                          Quantity OK ·{" "}
                          {numericVal === 0
                            ? `0 remaining (${item.totalInvoicedUnits} moved — triggers Admin Reorder Alert)`
                            : qtyCheck.movedSinceLastAudit !== null
                            ? `${qtyCheck.movedSinceLastAudit} moved since prev count (${numericVal} left of ${qtyCheck.maxExpectedShelf})`
                            : `${qtyCheck.estimatedMovedTotal} of ${item.totalInvoicedUnits} moved (${numericVal} left)`}
                        </span>
                      </>
                    )}
                  </div>
                )}

                <div className="mt-2">
                  <input
                    type="text"
                    value={notesByProduct[item.productId] ?? ""}
                    onChange={(e) => onChangeNotes(item.productId, e.target.value)}
                    placeholder={
                      hasCeilingWarning
                        ? "Verification reason required (e.g. old batch / credit return) *"
                        : "Optional batch / expiry or shelf note (e.g. near-expiry strips)"
                    }
                    maxLength={200}
                    className={`w-full rounded-lg border px-2.5 py-1 text-[11px] text-slate-700 placeholder:text-slate-400 focus:outline-none ${
                      needsNoteForDiscrepancy
                        ? "border-purple-400 bg-purple-50/40 focus:border-purple-500"
                        : "border-slate-200 bg-slate-50/60 focus:border-slate-300"
                    }`}
                  />
                </div>
              </div>
            );
          })}
          {filteredItems.length === 0 && (
            <p className="text-xs text-slate-500 text-center py-4">
              No invoiced medicines match &ldquo;{search}&rdquo;.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
