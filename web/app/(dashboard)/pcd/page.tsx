"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  BarChart3,
  Building2,
  MapPin,
  Package,
  Plus,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
} from "lucide-react";
import { PcdInventoryTab, type PcdOverviewResponse } from "@/components/inventory/pcd-inventory-tab";
import { ProductFormModal, type EditableProductData } from "@/components/inventory/product-form-modal";
import { DownloadFormatDropdown } from "@/components/ui/download-format-dropdown";
import {
  downloadPcdCsv,
  downloadPcdExcel,
  downloadPcdHtml,
  downloadPcdJson,
  printPcdPdf,
} from "@/lib/pcd-export";
import type { PcdProductSummary } from "@/lib/pcd-model";

function currency(v: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v);
}

export default function PcdFranchisePage() {
  const [role, setRole] = useState<string | null>(null);
  const [initialSubView, setInitialSubView] = useState<"RATE_CARD" | "AGREEMENTS" | "DISPATCH">("RATE_CARD");
  const [pcdOverview, setPcdOverview] = useState<PcdOverviewResponse | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [bannerMsg, setBannerMsg] = useState("");
  const [productModal, setProductModal] = useState<{
    open: boolean;
    mode: "ADD" | "EDIT";
    product: EditableProductData | null;
  }>({ open: false, mode: "ADD", product: null });

  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    if (token) {
      try {
        setRole(JSON.parse(atob(token.split(".")[1])).role);
      } catch {
        setRole("UNKNOWN");
      }
    }
    if (typeof window !== "undefined") {
      const sub = new URLSearchParams(window.location.search).get("sub")?.toUpperCase();
      if (sub === "AGREEMENTS" || sub === "DISPATCH" || sub === "RATE_CARD") {
        setInitialSubView(sub);
      }
    }
  }, []);

  if (role && role !== "ADMIN") {
    return (
      <div className="min-h-[60vh] flex flex-col items-center justify-center p-8 text-center bg-white rounded-2xl border border-slate-200 shadow-sm space-y-3">
        <ShieldAlert size={36} className="text-rose-500" />
        <h1 className="text-lg font-bold text-slate-900">Restricted to System Administrators</h1>
        <p className="text-xs text-slate-500 max-w-md">
          PCD Franchise commercials, monopoly agreements, purchase cost margins, and statutory DMS files are exclusively managed by Admin.
        </p>
        <Link
          href="/inventory"
          className="px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold hover:bg-indigo-500"
        >
          Open Standard Catalog Inventory
        </Link>
      </div>
    );
  }

  const handleEditPcd = (p: PcdProductSummary) => {
    setProductModal({
      open: true,
      mode: "EDIT",
      product: {
        id: p.id,
        name: p.name,
        sku: p.sku,
        inventoryScope: "PCD",
        packSize: p.packSize,
        therapySegment: p.therapySegment,
        hsnCode: p.hsnCode,
        gstPct: p.gstPct,
        mrp: p.mrp,
        ptr: p.ptr,
        purchaseRate: p.purchaseRate,
        stockQty: p.stockQty,
        currentBatchNo: p.currentBatchNo,
        currentExpDate: p.currentExpDate,
      },
    });
  };

  return (
    <div className="space-y-6">
      {/* Dedicated Exclusive PCD Hero Banner */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 text-slate-900 space-y-4">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex items-start gap-3.5">
            <div className="bg-gradient-to-br from-primary-600 to-emerald-700 p-3 rounded-xl text-white shadow-md shrink-0">
              <Scale size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-display font-bold tracking-tight text-slate-900">PCD Franchise Model &amp; Exclusive Stock</h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 text-emerald-700 border border-emerald-200">
                  Exclusive PCD Pool · DMS Legal
                </span>
              </div>
              <p className="text-xs text-slate-600 mt-1">
                Strictly isolated PCD catalog stock, franchise net billing rates, monopoly district locks, GST dispatches &amp; 6-point statutory DMS vault.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end">
            <button
              type="button"
              onClick={() => setRefreshKey((k) => k + 1)}
              className="px-3 py-2.5 bg-slate-50 hover:bg-slate-100 border border-slate-300 text-slate-700 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw size={14} /> Refresh
            </button>
            <DownloadFormatDropdown
              buttonLabel="Download PCD Report"
              scopeNote={`Exclusive PCD Report · ${pcdOverview?.products.length ?? 0} PCD SKUs (Own Company Stock Excluded)`}
              onExcel={() =>
                downloadPcdExcel({
                  products: pcdOverview?.products ?? [],
                  agreements: pcdOverview?.agreements ?? [],
                  dispatches: pcdOverview?.dispatches ?? [],
                })
              }
              onCsv={() =>
                downloadPcdCsv({
                  products: pcdOverview?.products ?? [],
                  agreements: pcdOverview?.agreements ?? [],
                  dispatches: pcdOverview?.dispatches ?? [],
                })
              }
              onHtml={() =>
                downloadPcdHtml({
                  products: pcdOverview?.products ?? [],
                  agreements: pcdOverview?.agreements ?? [],
                  dispatches: pcdOverview?.dispatches ?? [],
                })
              }
              onPdf={() =>
                printPcdPdf({
                  products: pcdOverview?.products ?? [],
                  agreements: pcdOverview?.agreements ?? [],
                  dispatches: pcdOverview?.dispatches ?? [],
                })
              }
              onJson={() =>
                downloadPcdJson({
                  products: pcdOverview?.products ?? [],
                  agreements: pcdOverview?.agreements ?? [],
                  dispatches: pcdOverview?.dispatches ?? [],
                })
              }
            />
            <button
              type="button"
              onClick={() => setProductModal({ open: true, mode: "ADD", product: null })}
              className="bg-emerald-600 hover:bg-emerald-500 text-white px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors shadow-lg shadow-emerald-600/25"
            >
              <Plus size={16} /> Add PCD Product
            </button>
            <Link
              href="/purchases?scope=PCD"
              className="bg-indigo-600 hover:bg-indigo-500 text-white px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors shadow-lg shadow-indigo-600/25"
            >
              Load PCD Purchase Bill
            </Link>
          </div>
        </div>

        {/* Live PCD-Only KPI Pills + Associated Module Links */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-200 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-semibold">
              {pcdOverview?.kpis.totalSkus ?? 0} Exclusive PCD SKUs
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-slate-800 font-semibold">
              {(pcdOverview?.kpis.totalPcdStockUnits ?? 0).toLocaleString("en-IN")} PCD Strips ({(pcdOverview?.kpis.totalPcdStockBoxes ?? 0).toLocaleString("en-IN")} Boxes)
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold">
              Monopoly Zones: {pcdOverview?.kpis.activeMonopolyAgreements ?? 0}
            </span>
            <span className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-700 font-bold">
              Potential PCD Margin: {currency(pcdOverview?.kpis.totalPcdPotentialProfit ?? 0)}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <Link
              href="/reports?category=PCD+Franchise"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold"
            >
              <BarChart3 size={12} /> PCD BI Reports
            </Link>
            <Link
              href="/dms?legalOnly=true"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold"
            >
              <ShieldCheck size={12} /> DMS Legal Vault
            </Link>
            <Link
              href="/entities?tab=DISTRIBUTOR"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold"
            >
              <Building2 size={12} /> Distributors
            </Link>
            <Link
              href="/territories"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-slate-100 border border-slate-200 text-slate-700 font-semibold"
            >
              <MapPin size={12} /> Territories
            </Link>
            <Link
              href="/inventory"
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-semibold border border-indigo-200"
            >
              <Package size={12} /> Own Company Stock
            </Link>
          </div>
        </div>
      </div>

      {bannerMsg && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl text-xs">
          {bannerMsg}
        </div>
      )}

      <PcdInventoryTab
        onOverviewLoaded={setPcdOverview}
        onAddProduct={() => setProductModal({ open: true, mode: "ADD", product: null })}
        onEditProduct={handleEditPcd}
        refreshKey={refreshKey}
        initialSubView={initialSubView}
      />

      <ProductFormModal
        open={productModal.open}
        mode={productModal.mode}
        scope="PCD"
        isAdmin
        initialProduct={productModal.product}
        onClose={() => setProductModal((prev) => ({ ...prev, open: false }))}
        onSaved={(msg) => {
          setBannerMsg(msg);
          setRefreshKey((k) => k + 1);
        }}
      />
    </div>
  );
}
