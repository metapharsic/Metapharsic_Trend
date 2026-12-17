"use client";

import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Package,
  Scale,
  ShieldAlert,
  Sparkles,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ProductPricingAgentsService } from "@/services/product-pricing-agents.service";

export interface EditableProductData {
  id: string;
  name: string;
  sku: string;
  inventoryScope?: "COMPANY" | "PCD";
  composition?: string | null;
  strength?: string | null;
  packSize?: string | null;
  oldMrp?: number | null;
  mrp?: number | null;
  mrpRevisionNote?: string | null;
  ptr?: number | null;
  purchaseRate?: number | null;
  marginStructure?: string | null;
  marginSettings?: {
    chemistMarginPct: number;
    stockistMarginPct: number;
    companyMarginPct: number;
    purchaseRate: number;
    autoCalculate: boolean;
  } | null;
  hsnCode?: string | null;
  manufacturer?: string | null;
  gstPct?: number | null;
  stockQty: number;
  therapySegment?: string | null;
  currentBatchNo?: string | null;
  currentMfgDate?: string | null;
  currentExpDate?: string | null;
}

interface ProductFormModalProps {
  open: boolean;
  mode: "ADD" | "EDIT";
  scope: "COMPANY" | "PCD";
  isAdmin: boolean;
  initialProduct?: EditableProductData | null;
  onClose: () => void;
  onSaved: (message: string, savedScope: "COMPANY" | "PCD") => void;
}

function round2(n: number) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

export function ProductFormModal({
  open,
  mode,
  scope,
  isAdmin,
  initialProduct,
  onClose,
  onSaved,
}: ProductFormModalProps) {
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState("");
  const [formData, setFormData] = useState({
    name: "",
    sku: "",
    composition: "",
    strength: "",
    packSize: "",
    oldMrp: "",
    mrp: "97.22",
    mrpRevisionNote: "",
    ptr: "77.78",
    purchaseRate: "50",
    chemistMarginPct: 20,
    companyMarginPct: 40,
    autoCalculate: true,
    anchorMode: "PURCHASE_RATE" as "PURCHASE_RATE" | "MRP",
    boxRate: "",
    packUnits: "10",
    hsnCode: "30049099",
    manufacturer: "",
    gstPct: "5",
    stockQty: "0",
    therapySegment: "",
    currentBatchNo: "",
    currentMfgDate: "",
    currentExpDate: "",
    pcdRate: "65",
    moqUnits: "100",
    defaultSchemeText: "10+1",
    cashDiscountPct: "0",
    promoSupportPct: "0",
    isMonopolyEligible: true,
    promotionalKitItems: "Visual Aid, LBL, Order Book, Strip Catch Cover",
  });

  useEffect(() => {
    if (!open) return;
    setFormError("");
    if (mode === "EDIT" && initialProduct) {
      const mrp = Number(initialProduct.mrp || 0);
      const ptr = Number(initialProduct.ptr || 0);
      let chemistMarginPct = 20;
      let companyMarginPct = 40;
      let purchaseRate = Number(initialProduct.purchaseRate || 0);
      let autoCalculate = true;
      let anchorMode: "PURCHASE_RATE" | "MRP" = "PURCHASE_RATE";

      if (initialProduct.marginSettings) {
        chemistMarginPct = initialProduct.marginSettings.chemistMarginPct;
        companyMarginPct = initialProduct.marginSettings.companyMarginPct;
        purchaseRate = initialProduct.marginSettings.purchaseRate || purchaseRate;
        autoCalculate = initialProduct.marginSettings.autoCalculate !== false;
        anchorMode = (initialProduct.marginSettings as any).anchorMode || "PURCHASE_RATE";
      } else if (initialProduct.marginStructure) {
        try {
          const ms = JSON.parse(initialProduct.marginStructure);
          chemistMarginPct = Number(ms.chemistMarginPct) || 20;
          companyMarginPct = Number(ms.companyMarginPct) || 40;
          purchaseRate = Number(ms.purchaseRate) || purchaseRate;
          autoCalculate = ms.autoCalculate !== false;
          anchorMode = ms.anchorMode || "PURCHASE_RATE";
        } catch {
          // ignore
        }
      }

      if (!purchaseRate && ptr > 0) purchaseRate = round2(ptr / (1 + companyMarginPct / 100));
      if (purchaseRate > 0 && ptr > 0) companyMarginPct = round2(((ptr - purchaseRate) / purchaseRate) * 100);
      if (mrp > 0 && ptr > 0) chemistMarginPct = round2(((mrp - ptr) / mrp) * 100);

      setFormData({
        name: initialProduct.name,
        sku: initialProduct.sku,
        composition: initialProduct.composition || "",
        strength: initialProduct.strength || "",
        packSize: initialProduct.packSize || "",
        oldMrp: initialProduct.oldMrp !== null && initialProduct.oldMrp !== undefined ? String(initialProduct.oldMrp) : "",
        mrp: String(mrp),
        mrpRevisionNote: initialProduct.mrpRevisionNote || "",
        ptr: String(ptr),
        purchaseRate: String(purchaseRate),
        chemistMarginPct,
        companyMarginPct,
        autoCalculate,
        anchorMode,
        boxRate: "",
        packUnits: "10",
        hsnCode: initialProduct.hsnCode || "",
        manufacturer: initialProduct.manufacturer || "",
        gstPct:
          initialProduct.gstPct !== null && initialProduct.gstPct !== undefined ? String(initialProduct.gstPct) : "5",
        stockQty: String(initialProduct.stockQty ?? 0),
        therapySegment: initialProduct.therapySegment || "",
        currentBatchNo: initialProduct.currentBatchNo || "",
        currentMfgDate: initialProduct.currentMfgDate ? initialProduct.currentMfgDate.slice(0, 10) : "",
        currentExpDate: initialProduct.currentExpDate ? initialProduct.currentExpDate.slice(0, 10) : "",
        pcdRate: String(round2(purchaseRate > 0 ? purchaseRate * 1.35 : ptr > 0 ? ptr * 0.72 : 65)),
        moqUnits: "100",
        defaultSchemeText: "10+1",
        cashDiscountPct: "0",
        promoSupportPct: "0",
        isMonopolyEligible: true,
        promotionalKitItems: "Visual Aid, LBL, Order Book, Strip Catch Cover",
      });
    } else {
      setFormData({
        name: "",
        sku: "",
        composition: "",
        strength: "",
        packSize: "",
        oldMrp: "",
        mrp: "97.22",
        mrpRevisionNote: "",
        ptr: "77.78",
        purchaseRate: "50",
        chemistMarginPct: 20,
        companyMarginPct: 40,
        autoCalculate: true,
        anchorMode: "PURCHASE_RATE",
        boxRate: "",
        packUnits: "10",
        hsnCode: "30049099",
        manufacturer: "",
        gstPct: "5",
        stockQty: "0",
        therapySegment: "",
        currentBatchNo: "",
        currentMfgDate: "",
        currentExpDate: "",
        pcdRate: "65",
        moqUnits: "100",
        defaultSchemeText: "10+1",
        cashDiscountPct: "0",
        promoSupportPct: "0",
        isMonopolyEligible: true,
        promotionalKitItems: "Visual Aid, LBL, Order Book, Strip Catch Cover",
      });
    }
  }, [open, mode, initialProduct]);

  if (!open) return null;

  const isPcdScope = scope === "PCD";
  const isAdding = mode === "ADD";

  const handleApplyChemistPreset = (pct: number) => {
    setFormData((prev) => {
      const mrpNum = Number(prev.mrp) || 0;
      const ptr = mrpNum > 0 ? String(round2(mrpNum * (1 - pct / 100))) : prev.ptr;
      return { ...prev, chemistMarginPct: pct, ptr };
    });
  };

  const handleApplyBoxRate = () => {
    const boxVal = Number(formData.boxRate);
    const units = Number(formData.packUnits) || 10;
    if (boxVal > 0 && units > 0) {
      setFormData((prev) => ({ ...prev, purchaseRate: String(round2(boxVal / units)) }));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError("");

    const trimmedName = formData.name.trim();
    const trimmedSku = formData.sku.trim();
    if (!trimmedName) return setFormError("Product Name is required.");
    if (!trimmedSku) return setFormError("SKU Code is required.");

    const mrpVal = formData.mrp.trim() === "" ? NaN : Number(formData.mrp);
    const ptrVal = formData.ptr.trim() === "" ? NaN : Number(formData.ptr);
    const purchaseVal = formData.purchaseRate.trim() === "" ? NaN : Number(formData.purchaseRate);
    if (!Number.isFinite(mrpVal) || mrpVal < 0) return setFormError("MRP must be 0 or greater.");
    if (!Number.isFinite(ptrVal) || ptrVal < 0) return setFormError("PTR must be 0 or greater.");
    if (!Number.isFinite(purchaseVal) || purchaseVal < 0) return setFormError("Purchase Cost must be 0 or greater.");

    const rawStock = formData.stockQty.trim() === "" ? 0 : Number(formData.stockQty);
    if (!Number.isFinite(rawStock) || rawStock < 0 || !Number.isInteger(rawStock)) {
      return setFormError("Stock Qty (Warehouse) must be a whole number (0 or greater).");
    }

    const gstTrimmed = formData.gstPct.trim();
    const gstVal = gstTrimmed === "" ? null : Number(gstTrimmed);
    if (gstVal !== null && (!Number.isFinite(gstVal) || gstVal < 0 || gstVal > 100)) {
      return setFormError("GST Rate (%) must be between 0 and 100.");
    }

    let pcdPayload:
      | {
          pcdRate: number;
          moqUnits: number;
          defaultSchemeText: string | null;
          cashDiscountPct: number;
          promoSupportPct: number;
          isMonopolyEligible: boolean;
          isActiveForPcd: boolean;
          promotionalKitItems: string | null;
        }
      | undefined;

    if (isAdding && isPcdScope && isAdmin) {
      const pcdRateVal = Number(formData.pcdRate);
      if (!Number.isFinite(pcdRateVal) || pcdRateVal <= 0) {
        return setFormError("PCD Base Rate must be greater than ₹0.");
      }
      const moqVal = formData.moqUnits.trim() === "" ? 100 : Number(formData.moqUnits);
      if (!Number.isInteger(moqVal) || moqVal < 1) {
        return setFormError("PCD MOQ Units must be at least 1.");
      }
      const cdVal = formData.cashDiscountPct.trim() === "" ? 0 : Number(formData.cashDiscountPct);
      const promoVal = formData.promoSupportPct.trim() === "" ? 0 : Number(formData.promoSupportPct);
      if (!Number.isFinite(cdVal) || cdVal < 0 || cdVal > 50 || !Number.isFinite(promoVal) || promoVal < 0 || promoVal > 50) {
        return setFormError("Cash Discount % and Promo Support % must be between 0 and 50.");
      }
      pcdPayload = {
        pcdRate: pcdRateVal,
        moqUnits: moqVal,
        defaultSchemeText: formData.defaultSchemeText.trim() || null,
        cashDiscountPct: cdVal,
        promoSupportPct: promoVal,
        isMonopolyEligible: formData.isMonopolyEligible,
        isActiveForPcd: true,
        promotionalKitItems: formData.promotionalKitItems.trim() || null,
      };
    }

    setSubmitting(true);
    try {
      const marginStructure = JSON.stringify({
        anchorMode: formData.anchorMode,
        purchaseRate: purchaseVal,
        companyMarginPct: Number(formData.companyMarginPct) || 40,
        stockistMarginPct: 0,
        chemistMarginPct: Number(formData.chemistMarginPct) || 20,
        autoCalculate: formData.autoCalculate,
        calculationMode: formData.autoCalculate ? "PERCENTAGE" : "MANUAL",
      });

      const basePayload = {
        name: trimmedName,
        sku: trimmedSku,
        price: ptrVal || mrpVal || 0,
        composition: formData.composition.trim() || null,
        strength: formData.strength.trim() || null,
        packSize: formData.packSize.trim() || null,
        oldMrp: formData.oldMrp.trim() === "" ? null : Number(formData.oldMrp) || 0,
        mrp: mrpVal,
        mrpRevisionNote: formData.mrpRevisionNote.trim() || null,
        ptr: ptrVal,
        pts: ptrVal,
        purchaseRate: purchaseVal,
        marginStructure,
        hsnCode: formData.hsnCode.trim() || null,
        manufacturer: formData.manufacturer.trim() || null,
        gstPct: gstVal,
        stockQty: rawStock,
        therapySegment: formData.therapySegment.trim() || null,
        currentBatchNo: formData.currentBatchNo.trim() || null,
        currentMfgDate: formData.currentMfgDate || null,
        currentExpDate: formData.currentExpDate || null,
      };

      if (isAdding) {
        await apiClient.post("/api/products", {
          ...basePayload,
          inventoryScope: scope,
          ...(pcdPayload ? { pcdTerm: pcdPayload } : {}),
        });
        onSaved(
          isPcdScope
            ? `Exclusive PCD Product "${trimmedName}" created on PCD Rate Card (isolated from Company Catalog).`
            : `Product "${trimmedName}" added to Company Catalog & PTR Stock.`,
          scope
        );
      } else if (initialProduct) {
        await apiClient.put(`/api/products/${initialProduct.id}`, basePayload);
        onSaved(
          isPcdScope
            ? `PCD Product "${trimmedName}" stock & catalog details saved.`
            : `Product "${trimmedName}" catalog pricing and stock saved.`,
          scope
        );
      }
      onClose();
    } catch (err: any) {
      console.error(err);
      setFormError(
        err?.response?.data?.error?.message ||
          err?.response?.data?.message ||
          err?.message ||
          "Failed to save product details."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const mrpNum = Number(formData.mrp) || 0;
  const ptrNum = Number(formData.ptr) || 0;
  const purchaseNum = Number(formData.purchaseRate) || 0;
  const stockNum = Number(formData.stockQty) || 0;
  const agentReport = ProductPricingAgentsService.calculatePricing({
    mrp: mrpNum,
    ptr: ptrNum,
    purchaseRate: purchaseNum,
    chemistMarginPct: formData.chemistMarginPct,
    autoCalculate: false,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAdding ? (isPcdScope ? "Add Exclusive PCD Product" : "Add New Product") : "Edit Product Catalog"}
      className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-center justify-center p-4"
      onClick={() => {
        if (!submitting) onClose();
      }}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`px-5 py-4 border-b flex justify-between items-center shrink-0 ${
            isPcdScope ? "bg-emerald-950 text-white border-emerald-900" : "bg-slate-50 border-slate-100 text-slate-900"
          }`}
        >
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold">
                {isAdding
                  ? isPcdScope
                    ? "Add Exclusive PCD Product"
                    : "Add Company Catalog Product"
                  : `Edit ${isPcdScope ? "PCD " : ""}Product — ${initialProduct?.name}`}
              </h2>
              <span
                className={`text-[9px] font-bold uppercase px-2 py-0.5 rounded-full ${
                  isPcdScope
                    ? "bg-emerald-500/20 text-emerald-200 border border-emerald-400/30"
                    : "bg-indigo-100 text-indigo-800"
                }`}
              >
                {isPcdScope ? "Exclusive PCD Pool" : "Company PTR Pool"}
              </span>
            </div>
            <p className={`text-[11px] mt-0.5 ${isPcdScope ? "text-emerald-200/80" : "text-slate-500"}`}>
              {isPcdScope
                ? "Strictly isolated in PCD Franchise Model, Monopoly Dispatches & PCD Reports — will not appear in Own PTR Catalog or MR Samples."
                : "Appears in Central Company Catalog, Chemist Orders, MR Calls & Company Reports — isolated from PCD Model."}
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className={`p-1.5 rounded-xl disabled:opacity-50 ${
              isPcdScope ? "text-emerald-200 hover:bg-emerald-900 hover:text-white" : "text-slate-400 hover:text-slate-700 hover:bg-slate-200/70"
            }`}
            aria-label="Close product dialog"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 text-xs overflow-y-auto flex-1">
          {formError && (
            <div
              role="alert"
              className="bg-rose-50 border border-rose-200 text-rose-700 px-3.5 py-2.5 rounded-xl flex items-center gap-2 font-semibold"
            >
              <ShieldAlert size={15} className="shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          <div className="space-y-1">
            <label className="font-semibold text-slate-700">Product Name *</label>
            <input
              type="text"
              required
              autoFocus
              value={formData.name}
              onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              placeholder="e.g. Pancloc-40"
              className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700">SKU Code *</label>
              <input
                type="text"
                required
                disabled={!isAdding}
                value={formData.sku}
                onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                placeholder="e.g. PAN-40MG-10"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500 disabled:bg-slate-50 disabled:text-slate-400"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Pack Size</label>
              <input
                type="text"
                value={formData.packSize}
                onChange={(e) => setFormData({ ...formData, packSize: e.target.value })}
                placeholder="e.g. 10x10 tablets"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Molecule / Composition</label>
              <input
                type="text"
                value={formData.composition}
                onChange={(e) => setFormData({ ...formData, composition: e.target.value })}
                placeholder="e.g. Pantoprazole"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Therapy Segment</label>
              <input
                type="text"
                value={formData.therapySegment}
                onChange={(e) => setFormData({ ...formData, therapySegment: e.target.value })}
                placeholder="e.g. Gastroenterology"
                className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
              />
            </div>
          </div>

          {/* Pricing Inputs */}
          <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded-lg bg-indigo-100 text-indigo-700">
                  <Calculator size={14} />
                </div>
                <div>
                  <span className="font-bold text-slate-800 text-xs block">Medicine Pricing Structure</span>
                  <span className="text-[10px] text-slate-500">Set MRP, PTR &amp; Purchase Cost manually</span>
                </div>
              </div>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                Manual Entry
              </span>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[10px]">
                <span className="font-semibold text-slate-600">Chemist / Retailer Margin Preset:</span>
                <span className="font-bold text-indigo-600">
                  {mrpNum > 0 ? round2(((mrpNum - ptrNum) / mrpNum) * 100) : 0}% off MRP
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                {[15, 20, 25, 30].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => handleApplyChemistPreset(pct)}
                    className={`flex-1 py-1 px-1 text-[10px] font-bold rounded-lg transition-all cursor-pointer border ${
                      formData.chemistMarginPct === pct
                        ? "bg-indigo-600 text-white border-indigo-600 shadow-sm"
                        : "bg-white text-slate-600 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    {pct}% {pct === 20 && "(Std)"}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 pt-1">
              <div className="space-y-1 bg-white p-2 rounded-xl border border-indigo-200 shadow-xs">
                <label className="font-bold text-indigo-950 text-[10px] block">MRP (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={formData.mrp}
                  onChange={(e) => setFormData({ ...formData, mrp: e.target.value })}
                  placeholder="0.00"
                  className="w-full bg-indigo-50/50 border border-indigo-300 rounded-lg px-2 py-1 text-right font-black text-xs text-indigo-900 focus:outline-none focus:border-indigo-500"
                />
                <span className="text-[8px] text-slate-400 block text-right">Max Retail</span>
              </div>

              <div className="space-y-1 bg-white p-2 rounded-xl border border-slate-200 shadow-xs">
                <label className="font-bold text-slate-800 text-[10px] block">PTR (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={formData.ptr}
                  onChange={(e) => setFormData({ ...formData, ptr: e.target.value })}
                  placeholder="0.00"
                  className="w-full bg-slate-50 border border-slate-300 rounded-lg px-2 py-1 text-right font-black text-xs text-slate-900 focus:outline-none focus:border-indigo-500"
                />
                <span className="text-[8px] text-slate-400 block text-right">To Retailer</span>
              </div>

              <div className="space-y-1 bg-white p-2 rounded-xl border border-emerald-200 shadow-xs">
                <label className="font-bold text-emerald-950 text-[10px] block">Cost Basis (₹) *</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  required
                  value={formData.purchaseRate}
                  onChange={(e) => setFormData({ ...formData, purchaseRate: e.target.value })}
                  placeholder="0.00"
                  className="w-full bg-emerald-50/50 border border-emerald-300 rounded-lg px-2 py-1 text-right font-black text-xs text-emerald-900 focus:outline-none focus:border-emerald-600"
                />
                <span className="text-[8px] text-emerald-600 font-medium block text-right">Purchase Rate</span>
              </div>
            </div>

            <div className="bg-white p-2 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-1 text-[10px]">
              <span className="text-slate-600 font-medium">Box/Pack Rate:</span>
              <div className="flex items-center gap-1">
                <span className="text-slate-400">₹</span>
                <input
                  type="number"
                  step="0.01"
                  placeholder="Box ₹"
                  value={formData.boxRate}
                  onChange={(e) => setFormData({ ...formData, boxRate: e.target.value })}
                  className="w-16 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-right font-medium text-[10px]"
                />
                <span className="text-slate-400">÷</span>
                <input
                  type="number"
                  placeholder="Units"
                  value={formData.packUnits}
                  onChange={(e) => setFormData({ ...formData, packUnits: e.target.value })}
                  className="w-12 bg-slate-50 border border-slate-200 rounded px-1.5 py-0.5 text-center font-medium text-[10px]"
                />
                <button
                  type="button"
                  onClick={handleApplyBoxRate}
                  className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded text-[9px] cursor-pointer"
                >
                  Set Cost
                </button>
              </div>
            </div>
          </div>

          {/* Inventory Stock & Batch Details */}
          <div className="p-3.5 bg-slate-50 rounded-2xl border border-slate-200/80 space-y-3">
            <div className="flex items-center justify-between border-b border-slate-200/80 pb-2">
              <div className="flex items-center gap-1.5">
                <div className="p-1 rounded-lg bg-emerald-100 text-emerald-700">
                  <Package size={14} />
                </div>
                <span className="font-bold text-slate-800 text-xs">
                  {isPcdScope ? "PCD Exclusive Warehouse Stock & Batch" : "Medicine Inventory & Batch Setup"}
                </span>
              </div>
              <span className="text-[9px] font-bold text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-200">
                Stock &amp; Batches
              </span>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Stock Qty (Warehouse)</label>
                <input
                  type="number"
                  min={0}
                  step={1}
                  value={formData.stockQty}
                  onChange={(e) => setFormData({ ...formData, stockQty: e.target.value })}
                  placeholder="0"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-900 font-bold focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-700">Batch Number</label>
                <input
                  type="text"
                  value={formData.currentBatchNo}
                  onChange={(e) => setFormData({ ...formData, currentBatchNo: e.target.value })}
                  placeholder="e.g. B-2026-09"
                  className="w-full bg-white border border-slate-300 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600">Manufacturing Date</label>
                <input
                  type="date"
                  value={formData.currentMfgDate}
                  onChange={(e) => setFormData({ ...formData, currentMfgDate: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-600">Expiry Date</label>
                <input
                  type="date"
                  value={formData.currentExpDate}
                  onChange={(e) => setFormData({ ...formData, currentExpDate: e.target.value })}
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600">HSN Code</label>
                <input
                  type="text"
                  value={formData.hsnCode}
                  onChange={(e) => setFormData({ ...formData, hsnCode: e.target.value })}
                  placeholder="e.g. 30049099"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-600">GST Rate (%)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={formData.gstPct}
                  onChange={(e) => setFormData({ ...formData, gstPct: e.target.value })}
                  placeholder="e.g. 5"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="font-semibold text-slate-600">Manufacturer / Maker (Mfg)</label>
                <input
                  type="text"
                  value={formData.manufacturer}
                  onChange={(e) => setFormData({ ...formData, manufacturer: e.target.value })}
                  placeholder="e.g. LAKRA / MERION / BIOSOPH"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
              <div className="space-y-1">
                <label className="font-semibold text-slate-600">Old MRP (GST Revision Ref)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  value={formData.oldMrp}
                  onChange={(e) => setFormData({ ...formData, oldMrp: e.target.value })}
                  placeholder="0.00"
                  className="w-full bg-white border border-slate-200 rounded-xl px-3 py-2 text-slate-800 focus:outline-none focus:border-indigo-500"
                />
              </div>
            </div>
          </div>

          {/* Mandatory Exclusive PCD Franchise Rate Card (when creating PCD Product) */}
          {isAdding && isPcdScope && isAdmin && (
            <div className="p-3.5 rounded-2xl border border-emerald-200 bg-emerald-50/60 space-y-3">
              <div className="flex items-center gap-2 border-b border-emerald-200/80 pb-2">
                <Scale size={15} className="text-emerald-700 shrink-0" />
                <div>
                  <span className="font-bold text-emerald-950 block">PCD Franchise Commercial Terms</span>
                  <span className="text-[10px] text-emerald-800/80">
                    Sets net PCD franchise billing rate, MOQ, scheme &amp; promotional kit for monopoly partners
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="space-y-1">
                  <label className="font-bold text-emerald-950 text-[10px] block">PCD Base Rate (₹) *</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    required
                    value={formData.pcdRate}
                    onChange={(e) => setFormData({ ...formData, pcdRate: e.target.value })}
                    placeholder="e.g. 65"
                    className="w-full bg-white border border-emerald-300 rounded-xl px-2.5 py-1.5 text-slate-900 font-bold focus:outline-none focus:border-emerald-600"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 text-[10px] block">MOQ Units</label>
                  <input
                    type="number"
                    min={1}
                    value={formData.moqUnits}
                    onChange={(e) => setFormData({ ...formData, moqUnits: e.target.value })}
                    placeholder="100"
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 text-[10px] block">Default Scheme</label>
                  <input
                    type="text"
                    value={formData.defaultSchemeText}
                    onChange={(e) => setFormData({ ...formData, defaultSchemeText: e.target.value })}
                    placeholder="e.g. 10+1"
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-900"
                  />
                </div>
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 text-[10px] block">Cash Disc %</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={formData.cashDiscountPct}
                    onChange={(e) => setFormData({ ...formData, cashDiscountPct: e.target.value })}
                    placeholder="0"
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-900"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 items-center">
                <div className="space-y-1">
                  <label className="font-bold text-slate-700 text-[10px] block">Promo Support %</label>
                  <input
                    type="number"
                    step="0.1"
                    min={0}
                    max={50}
                    value={formData.promoSupportPct}
                    onChange={(e) => setFormData({ ...formData, promoSupportPct: e.target.value })}
                    placeholder="0"
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-900"
                  />
                </div>
                <div className="sm:col-span-2 space-y-1">
                  <label className="font-bold text-slate-700 text-[10px] block">Promotional Kit Items</label>
                  <input
                    type="text"
                    value={formData.promotionalKitItems}
                    onChange={(e) => setFormData({ ...formData, promotionalKitItems: e.target.value })}
                    placeholder="Visual Aid, LBL, Order Book..."
                    className="w-full bg-white border border-slate-200 rounded-xl px-2.5 py-1.5 text-slate-800"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 font-semibold text-emerald-900 pt-4 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formData.isMonopolyEligible}
                    onChange={(e) => setFormData({ ...formData, isMonopolyEligible: e.target.checked })}
                    className="accent-emerald-600"
                  />
                  Monopoly Eligible
                </label>
              </div>
            </div>
          )}

          {/* Multi-Agent Telemetry Grid */}
          <div className="p-3 bg-gradient-to-br from-slate-900 via-slate-850 to-indigo-950 text-white rounded-2xl space-y-2.5 shadow-md">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <div className="flex items-center gap-1.5">
                <Sparkles size={14} className="text-amber-400 animate-pulse" />
                <span className="font-bold text-xs">Multi-Agent Status Telemetry</span>
              </div>
              <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                4 Agents Active
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
              {agentReport.agents.map((ag) => (
                <div key={ag.id} className="p-2 rounded-xl bg-white/10 border border-white/10 space-y-1 backdrop-blur-xs">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-bold text-white text-[10px] truncate">{ag.name}</span>
                    <span
                      className={`text-[8px] font-black px-1.5 py-0.2 rounded-full shrink-0 ${
                        ag.status === "ONLINE" || ag.status === "SYNCED" || ag.status === "AUDITED"
                          ? "bg-emerald-500/30 text-emerald-300 border border-emerald-400/40"
                          : "bg-rose-500/30 text-rose-300 border border-rose-400/40"
                      }`}
                    >
                      {ag.status}
                    </span>
                  </div>
                  <p className="text-[8.5px] text-slate-300 leading-tight line-clamp-2">{ag.summary}</p>
                </div>
              ))}
            </div>

            <div className="pt-2 border-t border-white/10 flex items-center justify-between text-[10px]">
              <div className="flex items-center gap-1">
                {agentReport.hierarchyValid ? (
                  <span className="text-emerald-400 font-bold flex items-center gap-1">
                    <CheckCircle2 size={12} /> Hierarchy Valid: Cost &lt; PTR &lt; MRP
                  </span>
                ) : (
                  <span className="text-rose-400 font-bold flex items-center gap-1">
                    <AlertTriangle size={12} /> Inverted Price Hazard
                  </span>
                )}
              </div>
              <span className="text-slate-300 font-medium">
                Valuation: <strong className="text-amber-300">₹{(stockNum * purchaseNum).toLocaleString("en-IN")}</strong>
              </span>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-slate-100">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="px-4 py-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className={`px-5 py-2.5 text-white font-semibold rounded-xl cursor-pointer transition-colors shadow-md disabled:opacity-50 ${
                isPcdScope ? "bg-emerald-600 hover:bg-emerald-500" : "bg-indigo-600 hover:bg-indigo-500"
              }`}
            >
              {submitting
                ? isAdding
                  ? "Creating Product..."
                  : "Saving Changes..."
                : isAdding
                ? isPcdScope
                  ? "Create Exclusive PCD Product"
                  : "Create Company Product"
                : "Save Changes"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
