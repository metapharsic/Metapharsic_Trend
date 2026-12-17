"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  Eye,
  FileSpreadsheet,
  FileText,
  Landmark,
  Layers,
  PackagePlus,
  Plus,
  Printer,
  Receipt,
  RefreshCw,
  Scale,
  Search,
  ShieldCheck,
  Trash2,
  Truck,
  Upload,
  Wallet,
  X,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { numberToWords, round2 } from "@/lib/gst";
import {
  computePurchaseInvoiceSummary,
  type PurchaseLineInput,
} from "@/lib/purchase-invoice";
import {
  downloadPurchaseCsv,
  downloadPurchaseExcel,
  downloadPurchaseHtml,
  downloadPurchaseImportTemplateXlsx,
  downloadPurchaseJson,
  printPurchasePdf,
  type ExportablePurchaseInvoice,
} from "@/lib/purchase-export";
import { DownloadFormatDropdown } from "@/components/ui/download-format-dropdown";

interface SupplierDto {
  id: string;
  name: string;
  tagline: string | null;
  address: string;
  phone: string | null;
  email: string | null;
  gstin: string | null;
  stateCode: string | null;
  dlNo20B: string | null;
  dlNo21B: string | null;
  bankName: string | null;
  bankBranch: string | null;
  accountNo: string | null;
  ifscCode: string | null;
  creditDays: number;
  lateInterestPct: number;
  jurisdictionCity: string | null;
  territorialRestrictionNote: string | null;
  defaultTerms: string | null;
  invoiceCount?: number;
  totalBilled?: number;
  totalPaid?: number;
  outstandingBalance?: number;
  overdueBalance?: number;
  overdueCount?: number;
  accruedLateInterest?: number;
}

interface PurchaseItemDto {
  id: string;
  lineNo: number;
  productId: string;
  productSku: string | null;
  productNameSnapshot: string;
  hsnCode: string | null;
  packSize: string | null;
  qty: number;
  freeQty: number;
  batchId: string | null;
  batchNo: string;
  manufacturerName: string | null;
  expDate: string | null;
  expLabelRaw: string | null;
  oldMrp: number | null;
  mrp: number;
  rate: number;
  discountPct: number;
  schemeAmount: number;
  gstPct: number;
  taxAmount: number;
  taxableAmount: number;
  lineTotal: number;
  effectiveUnitCost: number;
}

interface PurchaseInvoiceDto {
  id: string;
  supplierId: string;
  supplier: SupplierDto | null;
  invoiceNo: string;
  invoiceType: string;
  paymentTermsType: string;
  invoiceDate: string;
  dueDate: string | null;
  orderNo: string | null;
  orderDate: string | null;
  lrNo: string | null;
  lrDate: string | null;
  cases: number;
  transport: string | null;
  weight: string | null;
  eWayBillNo: string | null;
  deliveryAt: string | null;
  specialNote: string | null;
  ackNo: string | null;
  ackDate: string | null;
  irnNo: string | null;
  targetInventoryScope: "COMPANY" | "PCD";
  taxSplit: string;
  totalItems: number;
  totalQty: number;
  totalFreeQty: number;
  taxableTotal: number;
  schemeTotal: number;
  discountTotal: number;
  totalGst: number;
  cgstTotal: number;
  sgstTotal: number;
  igstTotal: number;
  crDrNoteAmount: number;
  roundOff: number;
  grandTotal: number;
  paidAmount: number;
  balanceDue: number;
  status: string;
  isOverdue: boolean;
  daysOverdue: number;
  accruedInterestEstimate: number;
  slabSummaryJson: any;
  sourceFileUrl: string | null;
  dmsDocumentId: string | null;
  items: PurchaseItemDto[];
  payments: Array<{
    id: string;
    amount: number;
    mode: string;
    referenceNo: string | null;
    paidAt: string;
    notes: string | null;
  }>;
}

interface ProductBatchDto {
  id: string;
  productId: string;
  productName: string;
  productSku: string;
  inventoryScope: "COMPANY" | "PCD";
  batchNo: string;
  manufacturerName: string | null;
  expDate: string | null;
  expLabelRaw: string | null;
  hsnCode: string | null;
  packSize: string | null;
  qtyReceived: number;
  freeQtyReceived: number;
  qtyRemaining: number;
  purchaseRate: number;
  oldMrp: number | null;
  mrp: number;
  mrpRevised: boolean;
  mrpRevisionNote: string | null;
  isExpired: boolean;
  isExpiringSoon: boolean;
  invoiceNo: string | null;
  invoiceDate: string | null;
  supplierName: string | null;
}

interface CatalogProductLite {
  id: string;
  name: string;
  sku: string;
  inventoryScope: "COMPANY" | "PCD";
  hsnCode: string | null;
  packSize: string | null;
  manufacturer: string | null;
  mrp: number;
  oldMrp: number | null;
  ptr: number | null;
  price: number;
  purchaseRate: number | null;
  gstPct: number;
  stockQty: number;
  pcdRate: number | null;
}

interface OverviewPayload {
  kpis: {
    totalInvoices: number;
    totalPurchasedValue: number;
    totalPayableOutstanding: number;
    totalPaid: number;
    totalInputGst: number;
    overdueInvoicesCount: number;
    accruedLateInterestTotal: number;
    activeBatchesCount: number;
    expiringSoonBatchesCount: number;
    mrpRevisedBatchesCount: number;
  };
  suppliers: SupplierDto[];
  invoices: PurchaseInvoiceDto[];
  batches: ProductBatchDto[];
  products: CatalogProductLite[];
  company: {
    name?: string;
    address?: string;
    phone?: string;
    email?: string;
    gstin?: string;
    dlNo1?: string;
    dlNo2?: string;
    bankName?: string;
  } | null;
}

type EditableGridRow = {
  key: string;
  productId: string | null;
  productName: string;
  sku: string;
  hsnCode: string;
  packSize: string;
  qty: string;
  freeQty: string;
  batchNo: string;
  manufacturerName: string;
  expRaw: string;
  oldMrp: string;
  mrp: string;
  rate: string;
  discountPct: string;
  schemeAmount: string;
  gstPct: string;
  sellingPtrOverride: string;
  pcdRateOverride: string;
};

function makeEmptyRow(idx: number): EditableGridRow {
  return {
    key: `row-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    productId: null,
    productName: "",
    sku: "",
    hsnCode: "30049099",
    packSize: "10*10",
    qty: "12",
    freeQty: "0",
    batchNo: "",
    manufacturerName: "",
    expRaw: "",
    oldMrp: "",
    mrp: "",
    rate: "",
    discountPct: "0",
    schemeAmount: "0",
    gstPct: "5",
    sellingPtrOverride: "",
    pcdRateOverride: "",
  };
}

function currency(n: number): string {
  return `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function mapDtoToExportable(inv: PurchaseInvoiceDto): ExportablePurchaseInvoice {
  return {
    id: inv.id,
    invoiceNo: inv.invoiceNo,
    invoiceType: inv.invoiceType,
    paymentTermsType: inv.paymentTermsType,
    invoiceDate: inv.invoiceDate,
    dueDate: inv.dueDate,
    lrNo: inv.lrNo,
    lrDate: inv.lrDate,
    cases: inv.cases,
    transport: inv.transport,
    weight: inv.weight,
    eWayBillNo: inv.eWayBillNo,
    deliveryAt: inv.deliveryAt,
    irnNo: inv.irnNo,
    ackNo: inv.ackNo,
    targetInventoryScope: inv.targetInventoryScope,
    taxSplit: inv.taxSplit,
    totalItems: inv.totalItems,
    totalQty: inv.totalQty,
    totalFreeQty: inv.totalFreeQty,
    taxableTotal: inv.taxableTotal,
    totalGst: inv.totalGst,
    crDrNoteAmount: inv.crDrNoteAmount,
    roundOff: inv.roundOff,
    grandTotal: inv.grandTotal,
    paidAmount: inv.paidAmount,
    status: inv.status,
    supplier: {
      name: inv.supplier?.name || "Unknown Supplier",
      gstin: inv.supplier?.gstin || null,
      dlNo20B: inv.supplier?.dlNo20B || null,
      dlNo21B: inv.supplier?.dlNo21B || null,
      bankName: inv.supplier?.bankName || null,
      accountNo: inv.supplier?.accountNo || null,
      ifscCode: inv.supplier?.ifscCode || null,
      jurisdictionCity: inv.supplier?.jurisdictionCity || null,
      lateInterestPct: inv.supplier?.lateInterestPct ?? 24,
    },
    items: inv.items.map((it) => ({
      lineNo: it.lineNo,
      productNameSnapshot: it.productNameSnapshot,
      hsnCode: it.hsnCode,
      packSize: it.packSize,
      qty: it.qty,
      freeQty: it.freeQty,
      batchNo: it.batchNo,
      manufacturerName: it.manufacturerName,
      expLabelRaw: it.expLabelRaw,
      expDate: it.expDate,
      oldMrp: it.oldMrp,
      mrp: it.mrp,
      rate: it.rate,
      discountPct: it.discountPct,
      gstPct: it.gstPct,
      taxAmount: it.taxAmount,
      taxableAmount: it.taxableAmount,
      lineTotal: it.lineTotal,
    })),
  };
}

export function PurchaseInvoiceLoader({
  initialScopeParam,
}: {
  initialScopeParam?: string | null;
}) {
  const [userRole, setUserRole] = useState<string | null>(null);
  const [userLabel, setUserLabel] = useState("Admin");
  const isAdmin = userRole === "ADMIN";
  const canPay = userRole === "ADMIN" || userRole === "FINANCE";

  const [activeTab, setActiveTab] = useState<"REGISTER" | "LOADER" | "BATCHES" | "SUPPLIERS">("REGISTER");
  const [scopeFilter, setScopeFilter] = useState<"ALL" | "COMPANY" | "PCD">("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Loader State
  const [targetScope, setTargetScope] = useState<"COMPANY" | "PCD">("COMPANY");

  useEffect(() => {
    const token = typeof window !== "undefined" ? localStorage.getItem("accessToken") : null;
    if (!token) return;
    try {
      const payload = JSON.parse(atob(token.split(".")[1]));
      const decodedRole = String(payload?.role || "");
      setUserRole(decodedRole || null);
      setUserLabel(payload?.email || decodedRole || "User");
      if (initialScopeParam?.toUpperCase() === "PCD" && decodedRole === "ADMIN") {
        setScopeFilter("PCD");
        setTargetScope("PCD");
        setActiveTab("LOADER");
      }
    } catch {
      // ignore invalid token
    }
  }, [initialScopeParam]);
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [invoiceType, setInvoiceType] = useState("GST INVOICE");
  const [paymentTermsType, setPaymentTermsType] = useState("CREDIT");
  const [invoiceDate, setInvoiceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState("");
  const [orderNo, setOrderNo] = useState("");
  const [orderDate, setOrderDate] = useState("");
  const [lrNo, setLrNo] = useState("");
  const [lrDate, setLrDate] = useState("");
  const [cases, setCases] = useState("0");
  const [transport, setTransport] = useState("");
  const [weight, setWeight] = useState("");
  const [eWayBillNo, setEWayBillNo] = useState("");
  const [deliveryAt, setDeliveryAt] = useState("");
  const [specialNote, setSpecialNote] = useState(
    "MRP revised as per reduced GST slab-ensure benefit transfer to patients."
  );
  const [ackNo, setAckNo] = useState("");
  const [ackDate, setAckDate] = useState("");
  const [irnNo, setIrnNo] = useState("");
  const [crDrNoteAmount, setCrDrNoteAmount] = useState("0");
  const [explicitRoundOff, setExplicitRoundOff] = useState("");
  const [archiveToDms, setArchiveToDms] = useState(true);
  const [markPaidImmediately, setMarkPaidImmediately] = useState(false);
  const [initialPaymentMode, setInitialPaymentMode] = useState("NEFT");
  const [initialPaymentRef, setInitialPaymentRef] = useState("");
  const [gridRows, setGridRows] = useState<EditableGridRow[]>(() => [makeEmptyRow(1)]);

  // Attached file preview / importer
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [sourcePreviewUrl, setSourcePreviewUrl] = useState<string | null>(null);
  const [previewZoom, setPreviewZoom] = useState(1);
  const [parseBusy, setParseBusy] = useState(false);
  const [parseNotes, setParseNotes] = useState<string[]>([]);
  const [scanResultMeta, setScanResultMeta] = useState<{
    engine: string;
    confidence: number;
    supplier: any;
    buyer: any;
    footer: any;
    reconciliation: any;
  } | null>(null);
  const [showRawScanBox, setShowRawScanBox] = useState(false);
  const [rawScanText, setRawScanText] = useState("");
  const [submitBusy, setSubmitBusy] = useState(false);

  // Modals
  const [supplierModal, setSupplierModal] = useState<{ open: boolean; editing: SupplierDto | null }>({
    open: false,
    editing: null,
  });
  const [viewInvoiceModal, setViewInvoiceModal] = useState<PurchaseInvoiceDto | null>(null);
  const [payModal, setPayModal] = useState<PurchaseInvoiceDto | null>(null);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setErrorMsg("");
    try {
      const qs =
        scopeFilter !== "ALL" && isAdmin
          ? `?scope=${scopeFilter}`
          : !isAdmin
          ? "?scope=COMPANY"
          : "";
      const res = await apiClient.get(`/api/purchase-invoices${qs}`);
      const payload = res.data?.data as OverviewPayload;
      setData(payload);
      if (payload?.suppliers?.length && !supplierId) {
        setSupplierId(payload.suppliers[0].id);
      }
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error?.message || "Could not load purchase invoice register."
      );
    } finally {
      setLoading(false);
    }
  }, [scopeFilter, isAdmin, supplierId]);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    return () => {
      if (sourcePreviewUrl && sourcePreviewUrl.startsWith("blob:")) {
        URL.revokeObjectURL(sourcePreviewUrl);
      }
    };
  }, [sourcePreviewUrl]);

  // Auto-calculate due date when supplier or invoiceDate changes (if blank)
  const selectedSupplier = useMemo(
    () => (data?.suppliers || []).find((s) => s.id === supplierId) || null,
    [data?.suppliers, supplierId]
  );

  useEffect(() => {
    if (!invoiceDate) return;
    const creditDays = paymentTermsType === "CASH" ? 0 : selectedSupplier?.creditDays ?? 30;
    const d = new Date(invoiceDate + "T00:00:00.000Z");
    if (!Number.isNaN(d.getTime())) {
      d.setUTCDate(d.getUTCDate() + creditDays);
      setDueDate(d.toISOString().slice(0, 10));
    }
  }, [invoiceDate, selectedSupplier, paymentTermsType]);

  // Filter catalog products strictly by selected target pool so zero cross-pool clash happens in UI dropdown
  const targetPoolProducts = useMemo(() => {
    return (data?.products || []).filter((p) => p.inventoryScope === targetScope);
  }, [data?.products, targetScope]);

  const oppositePoolProductsByName = useMemo(() => {
    const map = new Map<string, CatalogProductLite>();
    for (const p of data?.products || []) {
      if (p.inventoryScope !== targetScope) {
        map.set(p.name.trim().toLowerCase(), p);
        map.set(p.sku.trim().toLowerCase(), p);
      }
    }
    return map;
  }, [data?.products, targetScope]);

  // Live invoice summary from grid rows
  const liveLineInputs: PurchaseLineInput[] = useMemo(() => {
    return gridRows
      .filter((r) => r.productName.trim().length > 0)
      .map((r, idx) => ({
        lineNo: idx + 1,
        productId: r.productId,
        productName: r.productName.trim(),
        sku: r.sku.trim() || null,
        hsnCode: r.hsnCode.trim() || null,
        packSize: r.packSize.trim() || null,
        qty: Math.max(0, Number(r.qty) || 0),
        freeQty: Math.max(0, Number(r.freeQty) || 0),
        batchNo: r.batchNo.trim() || "BATCH-1",
        manufacturerName: r.manufacturerName.trim() || null,
        expRaw: r.expRaw.trim(),
        oldMrp: r.oldMrp.trim() ? Number(r.oldMrp) || null : null,
        mrp: Math.max(0, Number(r.mrp) || 0),
        rate: Math.max(0, Number(r.rate) || 0),
        discountPct: Math.max(0, Number(r.discountPct) || 0),
        schemeAmount: Math.max(0, Number(r.schemeAmount) || 0),
        gstPct: Math.max(0, Number(r.gstPct) || 0),
        sellingPtrOverride: r.sellingPtrOverride.trim() ? Number(r.sellingPtrOverride) || null : null,
        pcdRateOverride: r.pcdRateOverride.trim() ? Number(r.pcdRateOverride) || null : null,
      }));
  }, [gridRows]);

  const liveSummary = useMemo(() => {
    return computePurchaseInvoiceSummary(liveLineInputs, {
      supplierGstin: selectedSupplier?.gstin ?? null,
      companyGstin: data?.company?.gstin ?? null,
      crDrNoteAmount: Number(crDrNoteAmount) || 0,
      explicitRoundOff: explicitRoundOff.trim() === "" ? null : Number(explicitRoundOff) || 0,
    });
  }, [liveLineInputs, selectedSupplier?.gstin, data?.company?.gstin, crDrNoteAmount, explicitRoundOff]);

  const filteredInvoices = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.invoices || []).filter((inv) => {
      if (!q) return true;
      return (
        inv.invoiceNo.toLowerCase().includes(q) ||
        (inv.supplier?.name || "").toLowerCase().includes(q) ||
        (inv.supplier?.gstin || "").toLowerCase().includes(q) ||
        (inv.lrNo || "").toLowerCase().includes(q) ||
        (inv.irnNo || "").toLowerCase().includes(q) ||
        inv.items.some(
          (it) =>
            it.productNameSnapshot.toLowerCase().includes(q) ||
            it.batchNo.toLowerCase().includes(q) ||
            (it.manufacturerName || "").toLowerCase().includes(q)
        )
      );
    });
  }, [data?.invoices, searchQuery]);

  const filteredBatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (data?.batches || []).filter((b) => {
      if (!q) return true;
      return (
        b.productName.toLowerCase().includes(q) ||
        b.productSku.toLowerCase().includes(q) ||
        b.batchNo.toLowerCase().includes(q) ||
        (b.manufacturerName || "").toLowerCase().includes(q) ||
        (b.supplierName || "").toLowerCase().includes(q) ||
        (b.invoiceNo || "").toLowerCase().includes(q)
      );
    });
  }, [data?.batches, searchQuery]);

  const handleRowChange = (key: string, field: keyof EditableGridRow, val: string) => {
    setGridRows((prev) =>
      prev.map((row) => {
        if (row.key !== key) return row;
        const next: EditableGridRow = { ...row, [field]: val };
        if (field === "productName") {
          const matched = targetPoolProducts.find(
            (p) => p.name.toLowerCase() === val.trim().toLowerCase()
          );
          if (matched) {
            next.productId = matched.id;
            next.sku = matched.sku;
            if (!row.hsnCode || row.hsnCode === "30049099") next.hsnCode = matched.hsnCode || next.hsnCode;
            if (!row.packSize || row.packSize === "10*10") next.packSize = matched.packSize || next.packSize;
            if (!row.manufacturerName && matched.manufacturer) next.manufacturerName = matched.manufacturer;
            if (!row.mrp && matched.mrp > 0) next.mrp = String(matched.mrp);
            if (!row.rate && matched.purchaseRate) next.rate = String(matched.purchaseRate);
            next.gstPct = String(matched.gstPct ?? 5);
          } else {
            next.productId = null;
          }
        }
        return next;
      })
    );
  };

  const applyParsedInvoicePayload = (parsed: any, sourceLabel: string) => {
    if (parsed?.warnings?.length) setParseNotes(parsed.warnings);

    // Populate Header, Logistics, E-Way, IRN & Totals when returned by OCR/PDF/Text Scanner
    if (parsed?.header) {
      const h = parsed.header;
      if (h.invoiceNo) setInvoiceNo(h.invoiceNo);
      if (h.invoiceType) setInvoiceType(h.invoiceType);
      if (h.paymentTermsType === "CASH" || h.paymentTermsType === "CREDIT") setPaymentTermsType(h.paymentTermsType);
      if (h.invoiceDate) setInvoiceDate(h.invoiceDate);
      if (h.dueDate) setDueDate(h.dueDate);
      if (h.orderNo) setOrderNo(h.orderNo);
      if (h.orderDate) setOrderDate(h.orderDate);
      if (h.lrNo) setLrNo(h.lrNo);
      if (h.lrDate) setLrDate(h.lrDate);
      if (h.cases != null) setCases(String(h.cases));
      if (h.transport) setTransport(h.transport);
      if (h.weight) setWeight(h.weight);
      if (h.eWayBillNo) setEWayBillNo(h.eWayBillNo);
      if (h.deliveryAt) setDeliveryAt(h.deliveryAt);
      if (h.specialNote) setSpecialNote(h.specialNote);
      if (h.ackNo) setAckNo(h.ackNo);
      if (h.ackDate) setAckDate(h.ackDate);
      if (h.irnNo) setIrnNo(h.irnNo);
    }

    if (parsed?.footer) {
      if (parsed.footer.printedCrDrNote != null) setCrDrNoteAmount(String(parsed.footer.printedCrDrNote));
      if (parsed.footer.printedRoundOff != null) setExplicitRoundOff(String(parsed.footer.printedRoundOff));
    }

    // Auto-match existing supplier by GSTIN or Legal Name
    if (parsed?.supplier) {
      const supList = data?.suppliers || [];
      const gst = String(parsed.supplier.gstin || "").trim().toUpperCase();
      const sName = String(parsed.supplier.name || "").trim().toLowerCase();
      const matchedSup = supList.find(
        (s) =>
          (gst && s.gstin && s.gstin.toUpperCase() === gst) ||
          (sName && s.name.toLowerCase() === sName)
      );
      if (matchedSup) setSupplierId(matchedSup.id);

      setScanResultMeta({
        engine: parsed.engine || parsed.mode || "SCAN",
        confidence: Number(parsed.confidence ?? 0),
        supplier: parsed.supplier,
        buyer: parsed.buyer || null,
        footer: parsed.footer || null,
        reconciliation: parsed.reconciliation || null,
      });
    } else {
      setScanResultMeta(null);
    }

    if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
      const importedRows: EditableGridRow[] = parsed.items.map((it: PurchaseLineInput, idx: number) => {
        const matched = targetPoolProducts.find(
          (p) =>
            (it.sku && p.sku.toLowerCase() === it.sku.toLowerCase()) ||
            p.name.toLowerCase() === it.productName.toLowerCase()
        );
        return {
          key: `imp-${Date.now()}-${idx}`,
          productId: matched?.id || null,
          productName: it.productName || "",
          sku: it.sku || matched?.sku || "",
          hsnCode: it.hsnCode || "30049099",
          packSize: it.packSize || "10*10",
          qty: String(it.qty ?? 0),
          freeQty: String(it.freeQty ?? 0),
          batchNo: it.batchNo || "",
          manufacturerName: it.manufacturerName || "",
          expRaw: it.expRaw || "",
          oldMrp: it.oldMrp != null ? String(it.oldMrp) : "",
          mrp: String(it.mrp ?? ""),
          rate: String(it.rate ?? ""),
          discountPct: String(it.discountPct ?? 0),
          schemeAmount: String(it.schemeAmount ?? 0),
          gstPct: String(it.gstPct ?? 5),
          sellingPtrOverride: "",
          pcdRateOverride: "",
        };
      });
      setGridRows(importedRows);
      setSuccessMsg(
        `Scanned "${sourceLabel}" (${parsed?.engine || "OCR"} · ${parsed?.confidence ?? 100}% conf): populated ` +
          `${importedRows.length} medicine line(s), header logistics, and supplier terms.`
      );
    }
  };

  const handleScanRawText = async () => {
    if (!rawScanText.trim()) return;
    setErrorMsg("");
    setParseNotes([]);
    setParseBusy(true);
    try {
      const res = await apiClient.post("/api/purchase-invoices/parse", { rawText: rawScanText });
      applyParsedInvoicePayload(res.data?.data, "Pasted Invoice Text");
      setShowRawScanBox(false);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || "Could not parse invoice text.");
    } finally {
      setParseBusy(false);
    }
  };

  const handleQuickSaveScannedSupplier = async () => {
    if (!scanResultMeta?.supplier?.name) return;
    setErrorMsg("");
    try {
      const s = scanResultMeta.supplier;
      const res = await apiClient.post("/api/suppliers", {
        name: s.name,
        tagline: s.tagline || null,
        address: s.address || "",
        phone: s.phone || null,
        email: s.email || null,
        gstin: s.gstin || null,
        stateCode: s.stateCode || null,
        dlNo20B: s.dlNo20B || null,
        dlNo21B: s.dlNo21B || null,
        bankName: s.bankName || null,
        bankBranch: s.bankBranch || null,
        accountNo: s.accountNo || null,
        ifscCode: s.ifscCode || null,
        creditDays: s.creditDays ?? 30,
        lateInterestPct: s.lateInterestPct ?? 24,
        jurisdictionCity: s.jurisdictionCity || null,
        territorialRestrictionNote: s.territorialRestrictionNote || null,
        defaultTerms: s.defaultTerms || null,
      });
      const savedSup = res.data?.data?.supplier;
      if (savedSup?.id) {
        await fetchOverview();
        setSupplierId(savedSup.id);
        setSuccessMsg(`Saved scanned supplier "${savedSup.name}" with GSTIN/DL/Bank profile and selected it.`);
      }
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || "Could not save scanned supplier.");
    }
  };

  const handleFileUpload = async (file: File | null) => {
    if (!file) return;
    setErrorMsg("");
    setParseNotes([]);
    setScanResultMeta(null);
    setSourceFile(file);

    const lower = file.name.toLowerCase();
    const isVisual =
      lower.endsWith(".png") ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg") ||
      lower.endsWith(".webp") ||
      lower.endsWith(".pdf");

    if (sourcePreviewUrl && sourcePreviewUrl.startsWith("blob:")) {
      URL.revokeObjectURL(sourcePreviewUrl);
    }
    if (isVisual) {
      setSourcePreviewUrl(URL.createObjectURL(file));
      setPreviewZoom(1);
    } else {
      setSourcePreviewUrl(null);
    }

    setParseBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post("/api/purchase-invoices/parse", fd);
      applyParsedInvoicePayload(res.data?.data, file.name);
    } catch (err: any) {
      setErrorMsg(err?.response?.data?.error?.message || "Failed to process uploaded file.");
    } finally {
      setParseBusy(false);
    }
  };

  const handleSubmitInvoice = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");
    setSuccessMsg("");

    if (!supplierId) {
      setErrorMsg("Select a Supplier (or click + New Supplier first).");
      return;
    }
    if (!invoiceNo.trim()) {
      setErrorMsg("Enter Supplier Invoice Number.");
      return;
    }
    if (liveLineInputs.length === 0) {
      setErrorMsg("Add at least one medicine line item with Qty > 0.");
      return;
    }
    for (let i = 0; i < liveLineInputs.length; i++) {
      if (!liveLineInputs[i].batchNo.trim()) {
        setErrorMsg(`Row ${i + 1} (${liveLineInputs[i].productName}): Batch No is required.`);
        return;
      }
      const oppositeConflict = oppositePoolProductsByName.get(liveLineInputs[i].productName.toLowerCase());
      if (oppositeConflict) {
        setErrorMsg(
          `Scope Guard: "${liveLineInputs[i].productName}" belongs to ${oppositeConflict.inventoryScope} inventory and cannot be inwarded into ${targetScope} stock.`
        );
        return;
      }
    }

    const payload = {
      supplierId,
      invoiceNo: invoiceNo.trim(),
      invoiceType,
      paymentTermsType,
      invoiceDate,
      dueDate: dueDate || null,
      orderNo: orderNo.trim() || null,
      orderDate: orderDate || null,
      lrNo: lrNo.trim() || null,
      lrDate: lrDate || null,
      cases: Number(cases) || 0,
      transport: transport.trim() || null,
      weight: weight.trim() || null,
      eWayBillNo: eWayBillNo.trim() || null,
      deliveryAt: deliveryAt.trim() || null,
      specialNote: specialNote.trim() || null,
      ackNo: ackNo.trim() || null,
      ackDate: ackDate || null,
      irnNo: irnNo.trim() || null,
      targetInventoryScope: targetScope,
      crDrNoteAmount: Number(crDrNoteAmount) || 0,
      roundOff: explicitRoundOff.trim() === "" ? null : Number(explicitRoundOff) || 0,
      items: liveLineInputs,
      archiveToDms: Boolean(sourceFile && archiveToDms),
      markPaidImmediately,
      initialPaymentMode: markPaidImmediately ? initialPaymentMode : null,
      initialPaymentReferenceNo: markPaidImmediately ? initialPaymentRef.trim() || null : null,
    };

    setSubmitBusy(true);
    try {
      let res;
      if (sourceFile) {
        const fd = new FormData();
        fd.append("payload", JSON.stringify(payload));
        fd.append("file", sourceFile);
        res = await apiClient.post("/api/purchase-invoices", fd);
      } else {
        res = await apiClient.post("/api/purchase-invoices", payload);
      }
      const created = res.data?.data;
      setSuccessMsg(
        `Posted Purchase Invoice ${created?.invoiceNo || invoiceNo} into ${targetScope} Stock (` +
          `${liveSummary.totalItems} SKUs, ${liveSummary.totalQty} Qty, Grand Total ${currency(liveSummary.grandTotal)}).` +
          (created?.dmsDocumentId ? ` Archived to DMS (${created.dmsDocumentId}).` : "")
      );
      setInvoiceNo("");
      setOrderNo("");
      setLrNo("");
      setEWayBillNo("");
      setAckNo("");
      setIrnNo("");
      setExplicitRoundOff("");
      setCrDrNoteAmount("0");
      setMarkPaidImmediately(false);
      setSourceFile(null);
      setSourcePreviewUrl(null);
      setGridRows([makeEmptyRow(1)]);
      setActiveTab("REGISTER");
      await fetchOverview();
    } catch (err: any) {
      setErrorMsg(
        err?.response?.data?.error?.message || "Failed to post supplier purchase invoice."
      );
    } finally {
      setSubmitBusy(false);
    }
  };

  const kpis = data?.kpis;
  const exportableInvoices = useMemo(
    () => filteredInvoices.map(mapDtoToExportable),
    [filteredInvoices]
  );

  return (
    <div className="space-y-6 pb-10">
      {/* Top Hero Header */}
      <div className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 rounded-2xl p-6 shadow-lg border border-slate-800 text-white space-y-4">
        <div className="flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
          <div className="flex items-start gap-3.5">
            <div className="bg-indigo-600 p-3 rounded-xl text-white shadow-lg shadow-indigo-600/30 shrink-0">
              <Receipt size={22} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-display font-bold tracking-tight">
                  Supplier Purchase Bills &amp; Inward GRN
                </h1>
                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-indigo-500/20 text-indigo-200 border border-indigo-400/30">
                  Multi-Batch · GST Slabs · GL Auto-Post
                </span>
              </div>
              <p className="text-xs text-slate-300 mt-1">
                Load full inward pharma vendor GST bills (IGST/CGST+SGST slabs, LR/Transport/E-Way Bill/IRN, Mfg maker, MM/YY expiry, Old→New MRP revisions) directly into isolated Company PTR or PCD Exclusive Stock.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:justify-end">
            <button
              type="button"
              onClick={fetchOverview}
              className="px-3 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-100 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <RefreshCw size={14} className={loading ? "animate-spin" : ""} /> Refresh
            </button>
            <button
              type="button"
              onClick={() => setSupplierModal({ open: true, editing: null })}
              className="px-3.5 py-2.5 bg-slate-800 hover:bg-slate-700 border border-slate-700 text-emerald-300 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Building2 size={14} /> + New Supplier
            </button>
            {exportableInvoices.length > 0 && (
              <DownloadFormatDropdown
                buttonLabel="Download Register"
                scopeNote={`${exportableInvoices.length} supplier bill${exportableInvoices.length === 1 ? "" : "s"}`}
                onExcel={() => downloadPurchaseExcel(exportableInvoices, userLabel)}
                onCsv={() => downloadPurchaseCsv(exportableInvoices)}
                onHtml={() => downloadPurchaseHtml(exportableInvoices, userLabel)}
                onPdf={() => printPurchasePdf(exportableInvoices, userLabel)}
                onJson={() => downloadPurchaseJson(exportableInvoices, userLabel)}
              />
            )}
            <button
              type="button"
              onClick={() => setActiveTab("LOADER")}
              className="px-4 py-2.5 bg-indigo-600 hover:bg-indigo-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-indigo-600/30 transition-colors cursor-pointer"
            >
              <PackagePlus size={15} /> Load Supplier Invoice
            </button>
          </div>
        </div>

        {/* Linked Modules Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-800 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            {isAdmin ? (
              <>
                <span className="text-slate-400 font-semibold mr-1">Pool Filter:</span>
                {(["ALL", "COMPANY", "PCD"] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setScopeFilter(p)}
                    className={`px-2.5 py-1 rounded-lg font-bold transition-colors cursor-pointer ${
                      scopeFilter === p
                        ? p === "PCD"
                          ? "bg-emerald-600 text-white"
                          : "bg-indigo-600 text-white"
                        : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                    }`}
                  >
                    {p === "ALL" ? "All Pools" : p === "COMPANY" ? "Company PTR Stock" : "PCD Exclusive Stock"}
                  </button>
                ))}
              </>
            ) : (
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 border border-slate-700 text-indigo-300 font-semibold">
                Scope: Company PTR Warehouse Stock Only
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/inventory"
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold"
            >
              Company Inventory
            </Link>
            {isAdmin && (
              <Link
                href="/pcd"
                className="px-2.5 py-1 rounded-lg bg-emerald-900/50 hover:bg-emerald-800/70 text-emerald-200 border border-emerald-700/50 font-semibold"
              >
                PCD Franchise Hub
              </Link>
            )}
            <Link
              href="/finance/journal"
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold"
            >
              GL Journal Ledger
            </Link>
            <Link
              href="/dms"
              className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold"
            >
              DMS Bill Vault
            </Link>
          </div>
        </div>
      </div>

      {/* Feedback banners */}
      {errorMsg && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-800 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-rose-600 shrink-0" />
            {errorMsg}
          </span>
          <button type="button" onClick={() => setErrorMsg("")} className="text-rose-500 hover:text-rose-700">
            <X size={16} />
          </button>
        </div>
      )}
      {successMsg && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-900 flex items-center justify-between">
          <span className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
            {successMsg}
          </span>
          <button type="button" onClick={() => setSuccessMsg("")} className="text-emerald-600 hover:text-emerald-800">
            <X size={16} />
          </button>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Total Purchased Value
          </div>
          <div className="text-xl font-black text-slate-900 mt-1 tabular-nums">
            {currency(kpis?.totalPurchasedValue ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {kpis?.totalInvoices ?? 0} inward bills posted
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-slate-200 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Vendor Payables Due
          </div>
          <div className="text-xl font-black text-rose-700 mt-1 tabular-nums">
            {currency(kpis?.totalPayableOutstanding ?? 0)}
          </div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            Paid: {currency(kpis?.totalPaid ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-amber-200 bg-amber-50/30 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-amber-700">
            Overdue &amp; 24% Interest
          </div>
          <div className="text-xl font-black text-amber-800 mt-1 tabular-nums">
            {kpis?.overdueInvoicesCount ?? 0} Bills
          </div>
          <div className="text-[11px] text-amber-700 mt-0.5">
            Est. interest: {currency(kpis?.accruedLateInterestTotal ?? 0)}
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-indigo-200 bg-indigo-50/20 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-indigo-700">
            Input Tax Credit (ITC)
          </div>
          <div className="text-xl font-black text-indigo-900 mt-1 tabular-nums">
            {currency(kpis?.totalInputGst ?? 0)}
          </div>
          <div className="text-[11px] text-indigo-600 mt-0.5">
            Posted to GL 1301/1302/1303
          </div>
        </div>

        <div className="bg-white rounded-2xl p-4 border border-emerald-200 bg-emerald-50/20 shadow-sm">
          <div className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
            Multi-Batch &amp; MRP Track
          </div>
          <div className="text-xl font-black text-emerald-900 mt-1 tabular-nums">
            {kpis?.activeBatchesCount ?? 0} Lots
          </div>
          <div className="text-[11px] text-emerald-700 mt-0.5">
            {kpis?.mrpRevisedBatchesCount ?? 0} MRP revised · {kpis?.expiringSoonBatchesCount ?? 0} exp alert
          </div>
        </div>
      </div>

      {/* Navigation Tabs + Search */}
      <div className="bg-white rounded-2xl p-3 border border-slate-200 shadow-sm flex flex-col md:flex-row justify-between items-stretch md:items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "REGISTER", label: `1. Inward Bills (${filteredInvoices.length})`, icon: Receipt },
            { id: "LOADER", label: "2. Load Invoice / GRN", icon: PackagePlus },
            { id: "BATCHES", label: `3. Batch & MRP Alerts (${filteredBatches.length})`, icon: Layers },
            { id: "SUPPLIERS", label: `4. Suppliers (${data?.suppliers.length ?? 0})`, icon: Building2 },
          ].map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id as any)}
                className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer ${
                  active
                    ? "bg-indigo-600 text-white shadow-sm"
                    : "text-slate-600 hover:bg-slate-100"
                }`}
              >
                <Icon size={14} /> {tab.label}
              </button>
            );
          })}
        </div>

        {activeTab !== "LOADER" && (
          <div className="relative min-w-[260px]">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search bill no, supplier, batch, mfg..."
              className="w-full pl-9 pr-3 py-2 text-xs bg-slate-50 border border-slate-200 rounded-xl focus:outline-none focus:border-indigo-500"
            />
          </div>
        )}
      </div>

      {/* TAB 1: PURCHASE INVOICE REGISTER */}
      {activeTab === "REGISTER" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[10px]">
                    Invoice &amp; Terms
                  </th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[10px]">
                    Supplier &amp; Compliance
                  </th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[10px]">
                    Stock Pool
                  </th>
                  <th className="px-4 py-3 text-left font-bold uppercase tracking-wider text-[10px]">
                    Logistics / LR / IRN
                  </th>
                  <th className="px-4 py-3 text-right font-bold uppercase tracking-wider text-[10px]">
                    Qty &amp; Taxes
                  </th>
                  <th className="px-4 py-3 text-right font-bold uppercase tracking-wider text-[10px]">
                    Grand Total &amp; AP
                  </th>
                  <th className="px-4 py-3 text-right font-bold uppercase tracking-wider text-[10px]">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {loading ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                      Loading purchase bills...
                    </td>
                  </tr>
                ) : filteredInvoices.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center space-y-2">
                      <p className="text-sm font-semibold text-slate-600">
                        No inward supplier invoices recorded yet.
                      </p>
                      <p className="text-xs text-slate-400">
                        Click &ldquo;Load Supplier Invoice&rdquo; to upload an .xlsx/.csv sheet or enter any supplier GST bill manually.
                      </p>
                    </td>
                  </tr>
                ) : (
                  filteredInvoices.map((inv) => (
                    <tr key={inv.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3 align-top">
                        <div className="font-bold text-slate-900">{inv.invoiceNo}</div>
                        <div className="flex flex-wrap gap-1 mt-1">
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold text-[10px]">
                            {inv.invoiceType}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                            {inv.paymentTermsType}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 mt-1">
                          Date: {inv.invoiceDate}
                          {inv.dueDate && <> · Due: {inv.dueDate}</>}
                        </div>
                        {inv.isOverdue && (
                          <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                            <AlertTriangle size={10} />
                            Overdue {inv.daysOverdue}d ({currency(inv.accruedInterestEstimate)} int @{" "}
                            {inv.supplier?.lateInterestPct ?? 24}%)
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <div className="font-bold text-slate-900">
                          {inv.supplier?.name || "Supplier"}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          GSTIN: {inv.supplier?.gstin || "N/A"}
                        </div>
                        {(inv.supplier?.dlNo20B || inv.supplier?.dlNo21B) && (
                          <div className="text-[10px] text-slate-400">
                            DL: {[inv.supplier?.dlNo20B, inv.supplier?.dlNo21B].filter(Boolean).join(" / ")}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top">
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            inv.targetInventoryScope === "PCD"
                              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
                              : "bg-indigo-50 text-indigo-800 border-indigo-200"
                          }`}
                        >
                          {inv.targetInventoryScope === "PCD" ? (
                            <>
                              <Scale size={10} /> PCD EXCLUSIVE
                            </>
                          ) : (
                            "COMPANY PTR"
                          )}
                        </span>
                      </td>

                      <td className="px-4 py-3 align-top text-[11px] text-slate-600 space-y-0.5">
                        {inv.lrNo ? (
                          <div>
                            LR: <span className="font-semibold">{inv.lrNo}</span>{" "}
                            {inv.lrDate && <span className="text-slate-400">({inv.lrDate})</span>}
                          </div>
                        ) : (
                          <div className="text-slate-400">No LR entered</div>
                        )}
                        <div>
                          Cases: <span className="font-semibold">{inv.cases}</span>
                          {inv.transport && <> · {inv.transport}</>}
                          {inv.weight && <> · Wt: {inv.weight}</>}
                        </div>
                        {inv.eWayBillNo && (
                          <div className="font-mono text-[10px] text-indigo-700">EWB: {inv.eWayBillNo}</div>
                        )}
                        {inv.irnNo && (
                          <div className="font-mono text-[10px] text-emerald-700 truncate max-w-[170px]" title={inv.irnNo}>
                            IRN: {inv.irnNo}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-right tabular-nums">
                        <div className="font-bold text-slate-900">
                          {inv.totalItems} SKUs · {inv.totalQty} Qty
                          {inv.totalFreeQty > 0 && (
                            <span className="text-emerald-700"> (+{inv.totalFreeQty} Free)</span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Taxable: {currency(inv.taxableTotal)}
                        </div>
                        <div className="text-[11px] text-indigo-700 font-semibold">
                          {inv.taxSplit === "IGST" ? "IGST" : "CGST+SGST"}: {currency(inv.totalGst)}
                        </div>
                      </td>

                      <td className="px-4 py-3 align-top text-right tabular-nums">
                        <div className="text-sm font-black text-slate-900">
                          {currency(inv.grandTotal)}
                        </div>
                        <div className="mt-1">
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                              inv.status === "PAID"
                                ? "bg-emerald-50 text-emerald-700"
                                : inv.status === "PARTIAL"
                                ? "bg-amber-50 text-amber-700"
                                : "bg-rose-50 text-rose-700"
                            }`}
                          >
                            {inv.status}
                          </span>
                        </div>
                        {inv.balanceDue > 0 && (
                          <div className="text-[11px] text-rose-600 font-semibold mt-0.5">
                            Due: {currency(inv.balanceDue)}
                          </div>
                        )}
                      </td>

                      <td className="px-4 py-3 align-top text-right">
                        <div className="inline-flex flex-wrap justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setViewInvoiceModal(inv)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Eye size={12} /> Bill Slip
                          </button>
                          {canPay && inv.balanceDue > 0 && (
                            <button
                              type="button"
                              onClick={() => setPayModal(inv)}
                              className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                            >
                              <Wallet size={12} /> Pay
                            </button>
                          )}
                          {inv.sourceFileUrl && (
                            <a
                              href={inv.sourceFileUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="px-2 py-1.5 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 hover:bg-indigo-100 text-[11px] font-semibold inline-flex items-center gap-1"
                              title="Open uploaded vendor bill file"
                            >
                              <FileText size={12} />
                            </a>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 2: SPLIT-SCREEN PURCHASE INVOICE / GRN LOADER */}
      {activeTab === "LOADER" && (
        <form onSubmit={handleSubmitInvoice} className="space-y-5">
          {/* Top Scope & Upload Toolbar */}
          <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-col lg:flex-row justify-between gap-4 border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  1. Target Inventory Pool &amp; Source Bill Import
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Choose whether inward batches credit Own Company PTR Stock or Exclusive PCD Stock, and upload a spreadsheet or bill scan.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRawScanBox((v) => !v)}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold cursor-pointer"
                >
                  Paste Text to Scan
                </button>
                <button
                  type="button"
                  onClick={() => downloadPurchaseImportTemplateXlsx()}
                  className="px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-slate-700 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  <FileSpreadsheet size={14} className="text-emerald-600" /> Download .XLSX Template
                </button>
                <label className="px-3.5 py-2 rounded-xl bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                  <Upload size={14} /> {parseBusy ? "Scanning Bill OCR/PDF..." : "Scan Bill (Img/PDF/.xlsx/.csv)"}
                  <input
                    type="file"
                    accept=".xlsx,.xls,.csv,.txt,.png,.jpg,.jpeg,.webp,.pdf"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0] || null;
                      e.currentTarget.value = "";
                      handleFileUpload(f);
                    }}
                  />
                </label>
              </div>
            </div>

            {showRawScanBox && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-3 space-y-2 text-xs">
                <div className="font-bold text-indigo-900">
                  Paste Raw Pharma Invoice Text (from PDF copy or email) to auto-extract every field:
                </div>
                <textarea
                  rows={4}
                  value={rawScanText}
                  onChange={(e) => setRawScanText(e.target.value)}
                  placeholder="Paste full invoice text including Supplier GSTIN, DL 20B/21B, Bank, Item lines & Totals..."
                  className="w-full rounded-xl border border-indigo-200 bg-white p-2.5 font-mono text-[11px]"
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRawScanBox(false)}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white text-slate-600 font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleScanRawText}
                    disabled={parseBusy}
                    className="px-4 py-1.5 rounded-lg bg-indigo-600 text-white font-bold cursor-pointer"
                  >
                    {parseBusy ? "Scanning..." : "Scan & Extract All Fields"}
                  </button>
                </div>
              </div>
            )}

            {scanResultMeta && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 text-xs space-y-2">
                <div className="flex flex-wrap justify-between items-center gap-2">
                  <div className="font-bold text-emerald-950 flex flex-wrap items-center gap-2">
                    <CheckCircle2 size={15} className="text-emerald-600" />
                    <span>
                      Invoice Scan Result ({scanResultMeta.engine} · Confidence {scanResultMeta.confidence}%)
                    </span>
                    {scanResultMeta.reconciliation && (
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                          scanResultMeta.reconciliation.grandTotalMatch
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {scanResultMeta.reconciliation.grandTotalMatch
                          ? "Grand Total Cross-Verified"
                          : `Verify OCR Diff: Computed ${currency(scanResultMeta.reconciliation.computedGrandTotal)}`}
                      </span>
                    )}
                  </div>
                  {!selectedSupplier && scanResultMeta.supplier?.name && (
                    <button
                      type="button"
                      onClick={handleQuickSaveScannedSupplier}
                      className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px] cursor-pointer"
                    >
                      + Auto-Save Scanned Supplier ({scanResultMeta.supplier.name})
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2 text-[11px] text-slate-700">
                  <div>
                    <span className="font-bold text-slate-500">Supplier: </span>
                    {scanResultMeta.supplier?.name} ({scanResultMeta.supplier?.gstin || "No GSTIN"})
                  </div>
                  <div>
                    <span className="font-bold text-slate-500">DL &amp; Bank: </span>
                    {scanResultMeta.supplier?.dlNo20B || "—"} · {scanResultMeta.supplier?.ifscCode || "—"}
                  </div>
                  <div>
                    <span className="font-bold text-slate-500">Printed Totals: </span>
                    Items {scanResultMeta.footer?.printedTotalItems ?? scanResultMeta.reconciliation?.computedItems} · Qty{" "}
                    {scanResultMeta.footer?.printedTotalQty ?? scanResultMeta.reconciliation?.computedQty} · Total{" "}
                    {scanResultMeta.footer?.printedGrandTotal
                      ? currency(scanResultMeta.footer.printedGrandTotal)
                      : currency(scanResultMeta.reconciliation?.computedGrandTotal || 0)}
                  </div>
                </div>
              </div>
            )}

            {parseNotes.length > 0 && (
              <div className="rounded-xl bg-indigo-50 border border-indigo-200 px-3.5 py-2 text-xs text-indigo-900 space-y-1">
                {parseNotes.map((n, i) => (
                  <div key={i}>• {n}</div>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center">
              {/* Target Pool Isolation Toggle */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 block">
                  Target Inventory Pool (Strict Separation)
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTargetScope("COMPANY")}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                      targetScope === "COMPANY"
                        ? "bg-indigo-600 text-white border-indigo-600"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    Company PTR Stock
                  </button>
                  {isAdmin ? (
                    <button
                      type="button"
                      onClick={() => setTargetScope("PCD")}
                      className={`px-3 py-2 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
                        targetScope === "PCD"
                          ? "bg-emerald-600 text-white border-emerald-600"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      PCD Exclusive Stock
                    </button>
                  ) : (
                    <div className="px-3 py-2 rounded-xl text-[11px] bg-slate-100 text-slate-400 border border-slate-200 text-center">
                      PCD (Admin Only)
                    </div>
                  )}
                </div>
              </div>

              {/* Supplier Dropdown + Quick Add */}
              <div className="md:col-span-2 space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-slate-700">
                    Supplier / Consignor (With GSTIN, DL 20B/21B &amp; Bank)
                  </label>
                  <button
                    type="button"
                    onClick={() => setSupplierModal({ open: true, editing: null })}
                    className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                  >
                    + Add Supplier
                  </button>
                </div>
                <div className="flex gap-2">
                  <select
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="flex-1 bg-white border border-slate-300 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 focus:outline-none focus:border-indigo-500"
                  >
                    <option value="">-- Select Supplier --</option>
                    {(data?.suppliers || []).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.gstin ? `(${s.gstin})` : ""} · {s.creditDays}d Cr / {s.lateInterestPct}% Int
                      </option>
                    ))}
                  </select>
                  {selectedSupplier && (
                    <button
                      type="button"
                      onClick={() => setSupplierModal({ open: true, editing: selectedSupplier })}
                      className="px-3 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                    >
                      Edit
                    </button>
                  )}
                </div>
              </div>
            </div>

            {selectedSupplier && (
              <div className="grid grid-cols-1 md:grid-cols-4 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3 text-[11px] text-slate-700">
                <div>
                  <span className="font-bold text-slate-500 block">GSTIN &amp; Tax Regime</span>
                  <span className="font-mono font-bold text-slate-900">{selectedSupplier.gstin || "Not Set"}</span>
                  <span
                    className={`ml-1.5 px-1.5 py-0.5 rounded font-bold text-[10px] ${
                      liveSummary.taxSplit === "IGST"
                        ? "bg-amber-100 text-amber-800"
                        : "bg-emerald-100 text-emerald-800"
                    }`}
                  >
                    {liveSummary.taxSplit === "IGST" ? "Inter-State IGST" : "Intra-State CGST+SGST"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-500 block">Drug Licenses (20B / 21B)</span>
                  <span>{[selectedSupplier.dlNo20B, selectedSupplier.dlNo21B].filter(Boolean).join(" · ") || "Not Set"}</span>
                </div>
                <div>
                  <span className="font-bold text-slate-500 block">Supplier Bank / IFSC</span>
                  <span>
                    {selectedSupplier.bankName
                      ? `${selectedSupplier.bankName} · A/C ${selectedSupplier.accountNo || "-"} · ${selectedSupplier.ifscCode || ""}`
                      : "Not Set"}
                  </span>
                </div>
                <div>
                  <span className="font-bold text-slate-500 block">Jurisdiction &amp; Penalty</span>
                  <span>
                    {selectedSupplier.jurisdictionCity || "Standard"} · {selectedSupplier.lateInterestPct}% p.a. overdue
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Optional Split-Screen Visual Bill Preview + Header Fields */}
          <div className={`grid grid-cols-1 ${sourcePreviewUrl ? "xl:grid-cols-12" : ""} gap-5 items-start`}>
            {sourcePreviewUrl && (
              <div className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden sticky top-4">
                <div className="px-4 py-2.5 bg-slate-900 text-white flex justify-between items-center text-xs">
                  <span className="font-bold truncate">
                    Bill Reference: {sourceFile?.name}
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => Math.max(0.6, round2(z - 0.2)))}
                      className="p-1 hover:bg-slate-700 rounded"
                      title="Zoom Out"
                    >
                      <ZoomOut size={14} />
                    </button>
                    <span className="font-mono text-[11px]">{Math.round(previewZoom * 100)}%</span>
                    <button
                      type="button"
                      onClick={() => setPreviewZoom((z) => Math.min(2.6, round2(z + 0.2)))}
                      className="p-1 hover:bg-slate-700 rounded"
                      title="Zoom In"
                    >
                      <ZoomIn size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setSourceFile(null);
                        setSourcePreviewUrl(null);
                      }}
                      className="p-1 hover:bg-rose-700 rounded"
                      title="Remove preview"
                    >
                      <X size={14} />
                    </button>
                  </div>
                </div>
                <div className="max-h-[540px] overflow-auto bg-slate-100 p-3 flex justify-center">
                  {sourceFile?.name.toLowerCase().endsWith(".pdf") ? (
                    <iframe
                      src={sourcePreviewUrl}
                      className="w-full h-[500px] rounded border border-slate-300 bg-white"
                      title="Uploaded Supplier PDF Invoice"
                    />
                  ) : (
                    <img
                      src={sourcePreviewUrl}
                      alt="Supplier GST Invoice"
                      style={{ transform: `scale(${previewZoom})`, transformOrigin: "top center" }}
                      className="max-w-full rounded shadow transition-transform"
                    />
                  )}
                </div>
              </div>
            )}

            <div className={`${sourcePreviewUrl ? "xl:col-span-7" : ""} space-y-5`}>
              {/* 2. Invoice Header & Logistics */}
              <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
                <div className="flex items-center gap-2 border-b border-slate-100 pb-2">
                  <Truck size={15} className="text-indigo-600" />
                  <h2 className="text-sm font-bold text-slate-900">
                    2. Invoice Header, Dispatch Logistics, E-Way Bill &amp; E-Invoice IRN
                  </h2>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Invoice No *</label>
                    <input
                      type="text"
                      required
                      value={invoiceNo}
                      onChange={(e) => setInvoiceNo(e.target.value)}
                      placeholder="e.g. M26-27/03862"
                      className="w-full border border-slate-300 rounded-xl px-2.5 py-2 font-bold"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Invoice Type</label>
                    <select
                      value={invoiceType}
                      onChange={(e) => setInvoiceType(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 bg-white"
                    >
                      <option value="GST INVOICE">GST INVOICE</option>
                      <option value="CREDIT NOTE">CREDIT NOTE</option>
                      <option value="DEBIT NOTE">DEBIT NOTE</option>
                      <option value="STOCK TRANSFER">STOCK TRANSFER</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Payment Mode</label>
                    <select
                      value={paymentTermsType}
                      onChange={(e) => setPaymentTermsType(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 bg-white"
                    >
                      <option value="CREDIT">CREDIT</option>
                      <option value="CASH">CASH</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="font-bold text-slate-700">Invoice Date *</label>
                    <input
                      type="date"
                      required
                      value={invoiceDate}
                      onChange={(e) => setInvoiceDate(e.target.value)}
                      className="w-full border border-slate-300 rounded-xl px-2.5 py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Due Date</label>
                    <input
                      type="date"
                      value={dueDate}
                      onChange={(e) => setDueDate(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Order No</label>
                    <input
                      type="text"
                      value={orderNo}
                      onChange={(e) => setOrderNo(e.target.value)}
                      placeholder="PO No."
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Order Date</label>
                    <input
                      type="date"
                      value={orderDate}
                      onChange={(e) => setOrderDate(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Cases / Cartons</label>
                    <input
                      type="number"
                      min={0}
                      value={cases}
                      onChange={(e) => setCases(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">L.R. No</label>
                    <input
                      type="text"
                      value={lrNo}
                      onChange={(e) => setLrNo(e.target.value)}
                      placeholder="LR / docket"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">L.R. Date</label>
                    <input
                      type="date"
                      value={lrDate}
                      onChange={(e) => setLrDate(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Transport</label>
                    <input
                      type="text"
                      value={transport}
                      onChange={(e) => setTransport(e.target.value)}
                      placeholder="Courier / Carrier"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Weight</label>
                    <input
                      type="text"
                      value={weight}
                      onChange={(e) => setWeight(e.target.value)}
                      placeholder="e.g. 14.5 kg"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">E-Way Bill No</label>
                    <input
                      type="text"
                      value={eWayBillNo}
                      onChange={(e) => setEWayBillNo(e.target.value)}
                      placeholder="12-digit EWB"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">Delivery At</label>
                    <input
                      type="text"
                      value={deliveryAt}
                      onChange={(e) => setDeliveryAt(e.target.value)}
                      placeholder="Destination"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">NIC ACK No / Date</label>
                    <div className="flex gap-1">
                      <input
                        type="text"
                        value={ackNo}
                        onChange={(e) => setAckNo(e.target.value)}
                        placeholder="ACK No"
                        className="w-1/2 border border-slate-200 rounded-xl px-2 py-2"
                      />
                      <input
                        type="date"
                        value={ackDate}
                        onChange={(e) => setAckDate(e.target.value)}
                        className="w-1/2 border border-slate-200 rounded-xl px-1.5 py-2"
                      />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <label className="font-semibold text-slate-600">E-Invoice IRN No</label>
                    <input
                      type="text"
                      value={irnNo}
                      onChange={(e) => setIrnNo(e.target.value)}
                      placeholder="64-char hash"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 font-mono"
                    />
                  </div>
                </div>

                <div className="space-y-1 text-xs">
                  <label className="font-semibold text-slate-600">
                    Statutory Note / MRP Revision Remark
                  </label>
                  <input
                    type="text"
                    value={specialNote}
                    onChange={(e) => setSpecialNote(e.target.value)}
                    placeholder="e.g. MRP revised as per reduced GST slab-ensure benefit transfer to patients."
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* 3. Interactive Line Items Grid */}
          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap justify-between items-center gap-3">
              <div>
                <h2 className="text-sm font-bold text-slate-900">
                  3. Multi-Batch Line Items Grid ({liveSummary.totalItems} Valid Line
                  {liveSummary.totalItems === 1 ? "" : "s"} · {liveSummary.totalQty} Qty
                  {liveSummary.totalFreeQty > 0 ? ` + ${liveSummary.totalFreeQty} Free` : ""})
                </h2>
                <p className="text-[11px] text-slate-500">
                  Matches existing {targetScope} catalog SKUs automatically or auto-provisions missing SKUs inside {targetScope} only. Enter Exp in MM/YY (e.g. 2/28).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setGridRows((prev) => [...prev, makeEmptyRow(prev.length + 1)])}
                className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Plus size={14} /> Add Medicine Row
              </button>
            </div>

            <div className="overflow-x-auto">
              <datalist id="target-pool-skus">
                {targetPoolProducts.map((p) => (
                  <option key={p.id} value={p.name}>
                    {p.sku} · Stock: {p.stockQty} · MRP ₹{p.mrp}
                  </option>
                ))}
              </datalist>
              <table className="w-full text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 border-b border-slate-200">
                    <th className="px-2 py-2.5 text-center font-bold">#</th>
                    <th className="px-2 py-2.5 text-left font-bold min-w-[85px]">HSN</th>
                    <th className="px-2 py-2.5 text-left font-bold min-w-[180px]">Product Name *</th>
                    <th className="px-2 py-2.5 text-left font-bold min-w-[75px]">Pack</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[55px]">Qty *</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[50px]">Free</th>
                    <th className="px-2 py-2.5 text-left font-bold min-w-[100px]">Batch *</th>
                    <th className="px-2 py-2.5 text-left font-bold min-w-[85px]">Mfg (Maker)</th>
                    <th className="px-2 py-2.5 text-left font-bold min-w-[68px]">Exp MM/YY</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[72px]">Old MRP</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[72px]">New MRP</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[72px]">Rate</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[52px]">Dis%</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[55px]">GST%</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[68px]">GST Amt</th>
                    <th className="px-2 py-2.5 text-right font-bold min-w-[78px]">Taxable</th>
                    <th className="px-2 py-2.5 text-center font-bold">Del</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {gridRows.map((row, idx) => {
                    const comp = liveLineInputs.find((_, li) => li === idx);
                    const matchedComputed = comp ? liveSummary.lines[idx] : null;
                    const oldM = Number(row.oldMrp || 0);
                    const newM = Number(row.mrp || 0);
                    const hasMrpRevision = oldM > 0 && newM > 0 && Math.abs(oldM - newM) > 0.005;
                    const conflictProd = row.productName.trim()
                      ? oppositePoolProductsByName.get(row.productName.trim().toLowerCase())
                      : undefined;

                    return (
                      <tr key={row.key} className={conflictProd ? "bg-rose-50/70" : "hover:bg-slate-50/60"}>
                        <td className="px-2 py-2 text-center font-bold text-slate-400">{idx + 1}</td>
                        <td className="px-1.5 py-2">
                          <input
                            type="text"
                            value={row.hsnCode}
                            onChange={(e) => handleRowChange(row.key, "hsnCode", e.target.value)}
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1 font-mono"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="text"
                            list="target-pool-skus"
                            value={row.productName}
                            onChange={(e) => handleRowChange(row.key, "productName", e.target.value)}
                            placeholder="Medicine name"
                            className="w-full border border-slate-300 rounded-lg px-2 py-1 font-bold text-slate-900"
                          />
                          {conflictProd ? (
                            <span className="text-[10px] text-rose-700 font-bold block mt-0.5">
                              Blocked: SKU belongs to {conflictProd.inventoryScope} pool!
                            </span>
                          ) : row.productId ? (
                            <span className="text-[10px] text-emerald-700 font-semibold block mt-0.5">
                              Matched {targetScope} SKU ({row.sku})
                            </span>
                          ) : row.productName.trim() ? (
                            <span className="text-[10px] text-indigo-600 font-semibold block mt-0.5">
                              Auto-create new in {targetScope}
                            </span>
                          ) : null}
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="text"
                            value={row.packSize}
                            onChange={(e) => handleRowChange(row.key, "packSize", e.target.value)}
                            placeholder="10*10"
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            min={0}
                            value={row.qty}
                            onChange={(e) => handleRowChange(row.key, "qty", e.target.value)}
                            className="w-full border border-slate-300 rounded-lg px-1.5 py-1 text-right font-bold"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            min={0}
                            value={row.freeQty}
                            onChange={(e) => handleRowChange(row.key, "freeQty", e.target.value)}
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1 text-right"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="text"
                            value={row.batchNo}
                            onChange={(e) => handleRowChange(row.key, "batchNo", e.target.value)}
                            placeholder="Batch"
                            className="w-full border border-slate-300 rounded-lg px-1.5 py-1 font-mono"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="text"
                            value={row.manufacturerName}
                            onChange={(e) => handleRowChange(row.key, "manufacturerName", e.target.value)}
                            placeholder="Maker"
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="text"
                            value={row.expRaw}
                            onChange={(e) => handleRowChange(row.key, "expRaw", e.target.value)}
                            placeholder="2/28"
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1 font-mono text-center"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={row.oldMrp}
                            onChange={(e) => handleRowChange(row.key, "oldMrp", e.target.value)}
                            placeholder="0.00"
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1 text-right"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={row.mrp}
                            onChange={(e) => handleRowChange(row.key, "mrp", e.target.value)}
                            placeholder="0.00"
                            className={`w-full border rounded-lg px-1.5 py-1 text-right font-semibold ${
                              hasMrpRevision
                                ? "border-amber-400 bg-amber-50 text-amber-900"
                                : "border-slate-200"
                            }`}
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={row.rate}
                            onChange={(e) => handleRowChange(row.key, "rate", e.target.value)}
                            placeholder="0.00"
                            className="w-full border border-slate-300 rounded-lg px-1.5 py-1 text-right font-bold"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            max={100}
                            value={row.discountPct}
                            onChange={(e) => handleRowChange(row.key, "discountPct", e.target.value)}
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1 text-right"
                          />
                        </td>
                        <td className="px-1.5 py-2">
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            value={row.gstPct}
                            onChange={(e) => handleRowChange(row.key, "gstPct", e.target.value)}
                            className="w-full border border-slate-200 rounded-lg px-1.5 py-1 text-right"
                          />
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-indigo-700">
                          {matchedComputed ? matchedComputed.taxAmount.toFixed(2) : "0.00"}
                        </td>
                        <td className="px-2 py-2 text-right font-mono font-bold text-slate-900">
                          {matchedComputed ? matchedComputed.taxableAmount.toFixed(2) : "0.00"}
                        </td>
                        <td className="px-1.5 py-2 text-center">
                          <button
                            type="button"
                            onClick={() =>
                              setGridRows((prev) =>
                                prev.length > 1 ? prev.filter((r) => r.key !== row.key) : [makeEmptyRow(1)]
                              )
                            }
                            className="p-1 text-slate-400 hover:text-rose-600 rounded cursor-pointer"
                            title="Remove row"
                          >
                            <Trash2 size={13} />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* 4. GST Class Summary & Totals Reconciliation */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* GST Slab Summary Card */}
            <div className="lg:col-span-7 bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-sm font-bold text-slate-900">
                  GST Class Summary ({liveSummary.taxSplit === "IGST" ? "IGST 5%/12%/18%/28%" : "CGST + SGST Split"})
                </h3>
                <span className="text-xs font-semibold text-indigo-700 bg-indigo-50 px-2.5 py-1 rounded-lg">
                  {liveSummary.amountInWords}
                </span>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-xl">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                      <th className="px-3 py-2 text-left font-bold">CLASS</th>
                      <th className="px-3 py-2 text-right font-bold">TAXABLE</th>
                      <th className="px-3 py-2 text-right font-bold">SCHEME</th>
                      <th className="px-3 py-2 text-right font-bold">DISCOUNT</th>
                      {liveSummary.taxSplit === "IGST" ? (
                        <th className="px-3 py-2 text-right font-bold">IGST</th>
                      ) : (
                        <>
                          <th className="px-3 py-2 text-right font-bold">CGST</th>
                          <th className="px-3 py-2 text-right font-bold">SGST</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 tabular-nums">
                    {liveSummary.slabSummary.map((slab) => (
                      <tr key={slab.gstPct}>
                        <td className="px-3 py-2 font-bold text-slate-700">
                          {liveSummary.taxSplit === "IGST" ? `IGST ${slab.gstPct.toFixed(2)}%` : `GST ${slab.gstPct.toFixed(2)}%`}
                        </td>
                        <td className="px-3 py-2 text-right">{slab.taxableTotal.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right">{slab.schemeTotal.toFixed(2)}</td>
                        <td className="px-3 py-2 text-right">{slab.discountTotal.toFixed(2)}</td>
                        {liveSummary.taxSplit === "IGST" ? (
                          <td className="px-3 py-2 text-right font-semibold text-indigo-700">
                            {slab.igstTotal.toFixed(2)}
                          </td>
                        ) : (
                          <>
                            <td className="px-3 py-2 text-right">{slab.cgstTotal.toFixed(2)}</td>
                            <td className="px-3 py-2 text-right">{slab.sgstTotal.toFixed(2)}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 text-xs">
                {sourceFile && (
                  <label className="flex items-center gap-2 p-2.5 rounded-xl border border-slate-200 bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={archiveToDms}
                      onChange={(e) => setArchiveToDms(e.target.checked)}
                    />
                    <span className="font-semibold text-slate-700">
                      Archive bill attachment to DMS Vault
                    </span>
                  </label>
                )}

                <div className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 space-y-2">
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={markPaidImmediately}
                      onChange={(e) => setMarkPaidImmediately(e.target.checked)}
                    />
                    <span className="font-semibold text-slate-700">
                      Mark Paid Immediately (Settles AP 2001)
                    </span>
                  </label>
                  {markPaidImmediately && (
                    <div className="flex gap-2">
                      <select
                        value={initialPaymentMode}
                        onChange={(e) => setInitialPaymentMode(e.target.value)}
                        className="border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white"
                      >
                        <option value="NEFT">NEFT/RTGS</option>
                        <option value="UPI">UPI</option>
                        <option value="CHEQUE">Cheque</option>
                        <option value="CASH">Cash</option>
                      </select>
                      <input
                        type="text"
                        value={initialPaymentRef}
                        onChange={(e) => setInitialPaymentRef(e.target.value)}
                        placeholder="UTR / Ref No"
                        className="flex-1 border border-slate-300 rounded-lg px-2 py-1 text-xs bg-white"
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Grand Total & Accounting Post Card */}
            <div className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-5 shadow-lg space-y-3 text-xs">
              <h3 className="text-sm font-bold text-slate-100 border-b border-slate-800 pb-2">
                Reconciliation &amp; Accounting Voucher
              </h3>

              <div className="space-y-2 tabular-nums">
                <div className="flex justify-between text-slate-300">
                  <span>Taxable Subtotal ({liveSummary.totalItems} items · {liveSummary.totalQty} qty)</span>
                  <span className="font-bold text-white">{currency(liveSummary.taxableTotal)}</span>
                </div>
                <div className="flex justify-between text-slate-300">
                  <span>{liveSummary.taxSplit === "IGST" ? "IGST Payable (Input Credit)" : "CGST + SGST (Input Credit)"}</span>
                  <span className="font-bold text-indigo-300">{currency(liveSummary.totalGst)}</span>
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span>CR/DR NOTE (+/-)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={crDrNoteAmount}
                    onChange={(e) => setCrDrNoteAmount(e.target.value)}
                    className="w-28 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-right text-white font-mono"
                  />
                </div>
                <div className="flex justify-between items-center text-slate-300">
                  <span>Round Off (Auto: {liveSummary.roundOff.toFixed(2)})</span>
                  <input
                    type="number"
                    step="0.01"
                    value={explicitRoundOff}
                    onChange={(e) => setExplicitRoundOff(e.target.value)}
                    placeholder={liveSummary.roundOff.toFixed(2)}
                    className="w-28 bg-slate-800 border border-slate-700 rounded-lg px-2 py-1 text-right text-white font-mono"
                  />
                </div>

                <div className="border-t border-slate-700 pt-2.5 flex justify-between items-baseline">
                  <span className="text-sm font-bold text-emerald-300">Grand Total</span>
                  <span className="text-2xl font-black text-white">
                    {currency(liveSummary.grandTotal)}
                  </span>
                </div>
                <div className="text-[11px] text-slate-300 text-right italic">
                  {liveSummary.amountInWords}
                </div>
              </div>

              <div className="rounded-xl bg-slate-800/80 border border-slate-700 p-3 text-[11px] text-slate-300 space-y-1">
                <div className="font-bold text-slate-200 flex items-center gap-1.5">
                  <ShieldCheck size={13} className="text-emerald-400" /> Auto Double-Entry Voucher
                </div>
                <div>• Dr 1200 Commercial Inventory: {currency(liveSummary.taxableTotal)}</div>
                <div>
                  • Dr {liveSummary.taxSplit === "IGST" ? "1303 Input IGST" : "1301/1302 Input CGST+SGST"}:{" "}
                  {currency(liveSummary.totalGst)}
                </div>
                <div>• Cr 2001 Accounts Payable: {currency(liveSummary.grandTotal)}</div>
                <div className="text-emerald-300 font-semibold">
                  • Credits ONLY {targetScope} Stock Pool ({liveSummary.mrpRevisedCount} MRP revisions detected)
                </div>
              </div>

              <button
                type="submit"
                disabled={submitBusy}
                className="w-full py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 text-white font-bold text-sm shadow-lg shadow-indigo-600/30 transition-colors cursor-pointer"
              >
                {submitBusy
                  ? "Posting GRN & Ledger Voucher..."
                  : `Post Purchase GRN into ${targetScope} Stock`}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* TAB 3: MULTI-BATCH & MRP REVISION TRACKER */}
      {activeTab === "BATCHES" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="bg-slate-50 text-slate-500 border-b border-slate-200">
                  <th className="px-4 py-3 text-left font-bold uppercase text-[10px]">Medicine &amp; Pool</th>
                  <th className="px-4 py-3 text-left font-bold uppercase text-[10px]">Batch &amp; Maker (Mfg)</th>
                  <th className="px-4 py-3 text-left font-bold uppercase text-[10px]">Expiry (MM/YY)</th>
                  <th className="px-4 py-3 text-right font-bold uppercase text-[10px]">Qty Received</th>
                  <th className="px-4 py-3 text-right font-bold uppercase text-[10px]">Effective Cost</th>
                  <th className="px-4 py-3 text-right font-bold uppercase text-[10px]">Old → New MRP</th>
                  <th className="px-4 py-3 text-left font-bold uppercase text-[10px]">Source Purchase Bill</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBatches.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="px-4 py-12 text-center text-slate-400">
                      No inward product batch lots recorded yet.
                    </td>
                  </tr>
                ) : (
                  filteredBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-3">
                        <div className="font-bold text-slate-900">{b.productName}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          <span className="font-mono text-[10px] text-slate-500">{b.productSku}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                              b.inventoryScope === "PCD"
                                ? "bg-emerald-50 text-emerald-700"
                                : "bg-indigo-50 text-indigo-700"
                            }`}
                          >
                            {b.inventoryScope}
                          </span>
                          {b.packSize && (
                            <span className="text-[10px] text-slate-400">{b.packSize}</span>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-bold text-slate-800">{b.batchNo}</div>
                        <div className="text-[11px] text-slate-500">
                          Mfg: {b.manufacturerName || "—"} {b.hsnCode ? `· HSN ${b.hsnCode}` : ""}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <div className="font-mono font-semibold text-slate-800">
                          {b.expLabelRaw || b.expDate || "—"}
                        </div>
                        {b.isExpired ? (
                          <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                            EXPIRED
                          </span>
                        ) : b.isExpiringSoon ? (
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                            EXPIRING &le; 90d
                          </span>
                        ) : (
                          <span className="text-[10px] text-emerald-700 font-semibold">Valid Shelf</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <div className="font-bold text-slate-900">
                          {b.qtyReceived}
                          {b.freeQtyReceived > 0 && (
                            <span className="text-emerald-700"> (+{b.freeQtyReceived} Free)</span>
                          )}
                        </div>
                        <div className="text-[10px] text-slate-500">
                          Batch Stock: {b.qtyRemaining}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums font-bold text-slate-800">
                        {currency(b.purchaseRate)}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">
                        <div className="font-bold text-slate-900">₹{b.mrp.toFixed(2)}</div>
                        {b.mrpRevised && b.oldMrp !== null ? (
                          <span className="inline-block px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 text-[10px] font-bold">
                            Old ₹{b.oldMrp.toFixed(2)} → New ₹{b.mrp.toFixed(2)}
                          </span>
                        ) : (
                          <span className="text-[10px] text-slate-400">No MRP change</span>
                        )}
                      </td>
                      <td className="px-4 py-3 text-[11px] text-slate-600">
                        <div className="font-semibold text-slate-900">{b.invoiceNo || "Direct"}</div>
                        <div className="text-slate-500">
                          {b.supplierName || "—"} {b.invoiceDate ? `· ${b.invoiceDate}` : ""}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: SUPPLIER MASTER & AP LEDGER */}
      {activeTab === "SUPPLIERS" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {(data?.suppliers || []).length === 0 ? (
            <div className="md:col-span-2 bg-white rounded-2xl p-10 border border-slate-200 text-center space-y-2">
              <Building2 size={28} className="mx-auto text-slate-300" />
              <p className="text-sm font-bold text-slate-700">No Suppliers Configured</p>
              <p className="text-xs text-slate-500">
                Add pharma consignor details (DL 20B/21B, GSTIN, Bank A/C, IFSC, Jurisdiction &amp; 24% interest terms).
              </p>
              <button
                type="button"
                onClick={() => setSupplierModal({ open: true, editing: null })}
                className="mt-2 px-4 py-2 rounded-xl bg-indigo-600 text-white text-xs font-bold cursor-pointer"
              >
                + Add First Supplier
              </button>
            </div>
          ) : (
            (data?.suppliers || []).map((s) => (
              <div
                key={s.id}
                className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-3"
              >
                <div className="flex justify-between items-start gap-2">
                  <div>
                    <h3 className="text-base font-bold text-slate-900">{s.name}</h3>
                    {s.tagline && <p className="text-xs text-indigo-600 font-semibold">{s.tagline}</p>}
                    <p className="text-xs text-slate-500 mt-1">{s.address || "Address not set"}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSupplierModal({ open: true, editing: s })}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    Edit
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-2 rounded-xl bg-slate-50 p-3 text-xs">
                  <div>
                    <span className="text-slate-400 font-bold block text-[10px]">GSTIN / STATE</span>
                    <span className="font-mono font-bold text-slate-800">{s.gstin || "—"}</span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block text-[10px]">DL 20B / 21B</span>
                    <span className="text-slate-700">
                      {[s.dlNo20B, s.dlNo21B].filter(Boolean).join(", ") || "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block text-[10px]">BANK &amp; IFSC</span>
                    <span className="text-slate-700">
                      {s.bankName ? `${s.bankName} (${s.bankBranch || ""}) · ${s.accountNo || ""} · ${s.ifscCode || ""}` : "—"}
                    </span>
                  </div>
                  <div>
                    <span className="text-slate-400 font-bold block text-[10px]">TERMS &amp; JURISDICTION</span>
                    <span className="text-slate-700">
                      {s.creditDays}d Cr · {s.lateInterestPct}% Int · {s.jurisdictionCity || "Standard"}
                    </span>
                  </div>
                </div>

                {s.territorialRestrictionNote && (
                  <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                    Territorial Clause: {s.territorialRestrictionNote}
                  </div>
                )}

                <div className="flex justify-between items-center border-t border-slate-100 pt-2.5 text-xs">
                  <div>
                    <span className="text-slate-400">Billed ({s.invoiceCount ?? 0} bills): </span>
                    <span className="font-bold text-slate-900">{currency(s.totalBilled ?? 0)}</span>
                  </div>
                  <div>
                    <span className="text-slate-400">Balance Due: </span>
                    <span className={`font-black ${(s.outstandingBalance ?? 0) > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                      {currency(s.outstandingBalance ?? 0)}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* MODAL: SUPPLIER MASTER CREATE / EDIT */}
      {supplierModal.open && (
        <SupplierFormModal
          initial={supplierModal.editing}
          onClose={() => setSupplierModal({ open: false, editing: null })}
          onSaved={(saved) => {
            setSupplierModal({ open: false, editing: null });
            setSupplierId(saved.id);
            setSuccessMsg(`Saved supplier "${saved.name}" with GSTIN, DL 20B/21B & Bank profile.`);
            fetchOverview();
          }}
        />
      )}

      {/* MODAL: RECORD SUPPLIER PAYMENT */}
      {payModal && (
        <RecordPaymentModal
          invoice={payModal}
          onClose={() => setPayModal(null)}
          onSaved={(msg) => {
            setPayModal(null);
            setSuccessMsg(msg);
            fetchOverview();
          }}
        />
      )}

      {/* MODAL: COMPLETE INVOICE SLIP PREVIEW (MATCHES UPLOADED PHARMA BILL) */}
      {viewInvoiceModal && (
        <PurchaseBillSlipModal
          invoice={viewInvoiceModal}
          company={data?.company || null}
          onClose={() => setViewInvoiceModal(null)}
        />
      )}
    </div>
  );
}

function SupplierFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: SupplierDto | null;
  onClose: () => void;
  onSaved: (supplier: SupplierDto) => void;
}) {
  const [form, setForm] = useState({
    name: initial?.name || "",
    tagline: initial?.tagline || "",
    address: initial?.address || "",
    phone: initial?.phone || "",
    email: initial?.email || "",
    gstin: initial?.gstin || "",
    stateCode: initial?.stateCode || "",
    dlNo20B: initial?.dlNo20B || "",
    dlNo21B: initial?.dlNo21B || "",
    bankName: initial?.bankName || "",
    bankBranch: initial?.bankBranch || "",
    accountNo: initial?.accountNo || "",
    ifscCode: initial?.ifscCode || "",
    creditDays: String(initial?.creditDays ?? 30),
    lateInterestPct: String(initial?.lateInterestPct ?? 24),
    jurisdictionCity: initial?.jurisdictionCity || "",
    territorialRestrictionNote:
      initial?.territorialRestrictionNote ||
      "Above goods can be sold within the district territory of the billing address or as per written agreement.",
    defaultTerms:
      initial?.defaultTerms ||
      "1. Goods once sold will not be taken back or exchanged.\n2. Bills not paid on due date will attract 24% interest.",
  });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const payload = {
        ...(initial?.id ? { id: initial.id } : {}),
        ...form,
        creditDays: Number(form.creditDays) || 0,
        lateInterestPct: Number(form.lateInterestPct) || 24,
      };
      const res = initial?.id
        ? await apiClient.put("/api/suppliers", payload)
        : await apiClient.post("/api/suppliers", payload);
      onSaved(res.data?.data?.supplier);
    } catch (error: any) {
      setErr(error?.response?.data?.error?.message || "Failed to save supplier.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
          <div className="flex items-center gap-2">
            <Building2 size={18} className="text-indigo-600" />
            <h3 className="text-sm font-bold text-slate-900">
              {initial ? `Edit Supplier — ${initial.name}` : "Add New Supplier / Pharma Consignor"}
            </h3>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500">
            <X size={16} />
          </button>
        </div>

        <form onSubmit={submit} className="p-5 overflow-y-auto space-y-3 text-xs">
          {err && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {err}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-bold text-slate-700">Legal Supplier Name *</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. MEDIQUEST INC."
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Tagline / Subtitle</label>
              <input
                type="text"
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder="e.g. (An Ethical Company)"
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="sm:col-span-2 space-y-1">
              <label className="font-semibold text-slate-600">Registered Address</label>
              <input
                type="text"
                value={form.address}
                onChange={(e) => setForm({ ...form, address: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Phone</label>
              <input
                type="text"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Email</label>
              <input
                type="email"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-bold text-slate-700">GSTIN (15-char)</label>
              <input
                type="text"
                value={form.gstin}
                onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
                placeholder="e.g. 06ABBFM9923E1ZB"
                className="w-full border border-slate-300 rounded-xl px-3 py-2 font-mono uppercase"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">State Code (Auto if blank)</label>
              <input
                type="text"
                value={form.stateCode}
                onChange={(e) => setForm({ ...form, stateCode: e.target.value })}
                placeholder="06"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Drug License 20B</label>
              <input
                type="text"
                value={form.dlNo20B}
                onChange={(e) => setForm({ ...form, dlNo20B: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Drug License 21B</label>
              <input
                type="text"
                value={form.dlNo21B}
                onChange={(e) => setForm({ ...form, dlNo21B: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
          </div>

          <div className="p-3 rounded-xl bg-indigo-50/50 border border-indigo-100 grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2 font-bold text-indigo-900 flex items-center gap-1.5">
              <Landmark size={13} /> Supplier Bank &amp; Statutory Terms
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Bank Name</label>
              <input
                type="text"
                value={form.bankName}
                onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                placeholder="e.g. HDFC BANK CC"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Branch</label>
              <input
                type="text"
                value={form.bankBranch}
                onChange={(e) => setForm({ ...form, bankBranch: e.target.value })}
                placeholder="e.g. MANIMAJRA, CHANDIGARH"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Account Number</label>
              <input
                type="text"
                value={form.accountNo}
                onChange={(e) => setForm({ ...form, accountNo: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white font-mono"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">IFSC Code</label>
              <input
                type="text"
                value={form.ifscCode}
                onChange={(e) => setForm({ ...form, ifscCode: e.target.value.toUpperCase() })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white font-mono uppercase"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Default Credit Days</label>
              <input
                type="number"
                min={0}
                value={form.creditDays}
                onChange={(e) => setForm({ ...form, creditDays: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Overdue Interest % p.a.</label>
              <input
                type="number"
                step="0.5"
                min={0}
                value={form.lateInterestPct}
                onChange={(e) => setForm({ ...form, lateInterestPct: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Dispute Jurisdiction City</label>
              <input
                type="text"
                value={form.jurisdictionCity}
                onChange={(e) => setForm({ ...form, jurisdictionCity: e.target.value })}
                placeholder="e.g. PANCHKULA"
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              />
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Territorial Sale Clause</label>
              <input
                type="text"
                value={form.territorialRestrictionNote}
                onChange={(e) => setForm({ ...form, territorialRestrictionNote: e.target.value })}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-slate-200 font-semibold text-slate-600 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-bold cursor-pointer"
            >
              {busy ? "Saving..." : initial ? "Update Supplier" : "Save Supplier"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function RecordPaymentModal({
  invoice,
  onClose,
  onSaved,
}: {
  invoice: PurchaseInvoiceDto;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [amount, setAmount] = useState(String(invoice.balanceDue.toFixed(2)));
  const [mode, setMode] = useState("NEFT");
  const [referenceNo, setReferenceNo] = useState("");
  const [paidAt, setPaidAt] = useState(() => new Date().toISOString().slice(0, 10));
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      await apiClient.post(`/api/purchase-invoices/${invoice.id}/payments`, {
        amount: Number(amount),
        mode,
        referenceNo: referenceNo.trim() || null,
        paidAt,
        notes: notes.trim() || null,
      });
      onSaved(
        `Recorded supplier payment of ${currency(Number(amount))} against ${invoice.invoiceNo} (Posted Dr 2001 / Cr Bank-Cash).`
      );
    } catch (error: any) {
      setErr(error?.response?.data?.error?.message || "Failed to record supplier payment.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-md overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 bg-slate-50 flex justify-between items-center">
          <div>
            <h3 className="text-sm font-bold text-slate-900">Record Supplier Payment</h3>
            <p className="text-[11px] text-slate-500">
              {invoice.supplier?.name} · {invoice.invoiceNo} (Due: {currency(invoice.balanceDue)})
            </p>
          </div>
          <button type="button" onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-200 text-slate-500">
            <X size={16} />
          </button>
        </div>
        <form onSubmit={submit} className="p-5 space-y-3 text-xs">
          {err && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 font-semibold">
              {err}
            </div>
          )}
          <div className="space-y-1">
            <label className="font-bold text-slate-700">Payment Amount (₹)</label>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max={invoice.balanceDue + 0.01}
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              className="w-full border border-slate-300 rounded-xl px-3 py-2 font-bold text-slate-900"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Mode</label>
              <select
                value={mode}
                onChange={(e) => setMode(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 bg-white"
              >
                <option value="NEFT">NEFT / RTGS</option>
                <option value="UPI">UPI</option>
                <option value="CHEQUE">Cheque</option>
                <option value="CASH">Cash</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="font-semibold text-slate-600">Payment Date</label>
              <input
                type="date"
                value={paidAt}
                onChange={(e) => setPaidAt(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2"
              />
            </div>
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-600">UTR / Cheque Reference</label>
            <input
              type="text"
              value={referenceNo}
              onChange={(e) => setReferenceNo(e.target.value)}
              placeholder="e.g. HDFC26121490012"
              className="w-full border border-slate-200 rounded-xl px-3 py-2 font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="font-semibold text-slate-600">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl border border-slate-200 font-semibold">
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
            >
              {busy ? "Posting..." : "Confirm Payment"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

function PurchaseBillSlipModal({
  invoice,
  company,
  onClose,
}: {
  invoice: PurchaseInvoiceDto;
  company: OverviewPayload["company"];
  onClose: () => void;
}) {
  const slabs: Array<{
    gstPct: number;
    taxableTotal: number;
    schemeTotal: number;
    discountTotal: number;
    igstTotal?: number;
    cgstTotal?: number;
    sgstTotal?: number;
  }> = Array.isArray(invoice.slabSummaryJson) ? invoice.slabSummaryJson : [];

  return (
    <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3 bg-slate-900 text-white flex justify-between items-center print:hidden">
          <div className="text-xs font-bold">
            Inward Vendor GST Invoice Slip — {invoice.invoiceNo} ({invoice.targetInventoryScope} Stock)
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => printPurchasePdf([mapDtoToExportable(invoice)], "Viewer")}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
            >
              <Printer size={13} /> Print / PDF
            </button>
            <button type="button" onClick={onClose} className="p-1.5 hover:bg-slate-700 rounded-lg">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="p-6 overflow-y-auto bg-white text-[11px] text-slate-900 space-y-4">
          {/* Header Box matching uploaded bill */}
          <div className="grid grid-cols-12 border border-slate-400">
            <div className="col-span-4 p-3 border-r border-slate-400 space-y-1">
              <div className="text-sm font-black text-indigo-900">{invoice.supplier?.name}</div>
              {invoice.supplier?.tagline && (
                <div className="text-[10px] text-indigo-700">{invoice.supplier.tagline}</div>
              )}
              <div className="text-[10px] text-slate-700 whitespace-pre-line">{invoice.supplier?.address}</div>
              {invoice.supplier?.phone && <div>Phone: {invoice.supplier.phone}</div>}
              <div>
                D.L NO.: {[invoice.supplier?.dlNo20B, invoice.supplier?.dlNo21B].filter(Boolean).join(", ") || "—"}
              </div>
              <div className="font-mono font-bold">GSTIN: {invoice.supplier?.gstin || "—"}</div>
              {invoice.supplier?.email && <div>E-Mail: {invoice.supplier.email}</div>}
            </div>

            <div className="col-span-4 border-r border-slate-400 flex flex-col">
              <div className="text-center font-black text-sm text-indigo-950 py-1.5 border-b border-slate-400">
                {invoice.invoiceType} · {invoice.paymentTermsType}
              </div>
              <div className="grid grid-cols-2 border-b border-slate-300 text-[10px]">
                <div className="p-1.5 border-r border-slate-300">
                  Invoice No: <b>{invoice.invoiceNo}</b>
                </div>
                <div className="p-1.5">L.R. No: {invoice.lrNo || "—"}</div>
              </div>
              <div className="grid grid-cols-2 border-b border-slate-300 text-[10px]">
                <div className="p-1.5 border-r border-slate-300">Date: {invoice.invoiceDate}</div>
                <div className="p-1.5">L.R. Date: {invoice.lrDate || "—"}</div>
              </div>
              <div className="grid grid-cols-2 border-b border-slate-300 text-[10px]">
                <div className="p-1.5 border-r border-slate-300">Order No: {invoice.orderNo || "—"}</div>
                <div className="p-1.5">Cases: {invoice.cases}</div>
              </div>
              <div className="grid grid-cols-2 border-b border-slate-300 text-[10px]">
                <div className="p-1.5 border-r border-slate-300">Order Date: {invoice.orderDate || "—"}</div>
                <div className="p-1.5">Due Date: {invoice.dueDate || "—"}</div>
              </div>
              <div className="p-2 text-[10px] space-y-0.5">
                <div>Transport: {invoice.transport || "—"}</div>
                <div>WEIGHT: {invoice.weight || "—"} · E-WAY BILL NO.: {invoice.eWayBillNo || "—"}</div>
                {invoice.specialNote && (
                  <div className="font-bold text-slate-900 pt-1">NOTE: {invoice.specialNote}</div>
                )}
              </div>
            </div>

            <div className="col-span-4 p-3 space-y-1">
              <div className="text-[10px] underline font-semibold text-slate-500">Party Name (Buyer):</div>
              <div className="text-xs font-black">{company?.name || "METAPHARSIC LIFESCIENCES"}</div>
              <div className="text-[10px] text-slate-700">{company?.address || ""}</div>
              {company?.phone && <div>PHONE: {company.phone}</div>}
              <div className="font-mono font-bold">GSTIN: {company?.gstin || "—"}</div>
              <div>Licence No.: {[company?.dlNo1, company?.dlNo2].filter(Boolean).join(", ") || "—"}</div>
              <div className="italic pt-1">Delivery At: {invoice.deliveryAt || "Registered Warehouse"}</div>
            </div>
          </div>

          {/* 16-column line items table */}
          <table className="w-full border border-slate-400 text-[10px]">
            <thead>
              <tr className="bg-slate-200 border-b border-slate-400">
                <th className="p-1.5 text-center border-r border-slate-300">S.N</th>
                <th className="p-1.5 text-left border-r border-slate-300">HSN</th>
                <th className="p-1.5 text-left border-r border-slate-300">Product Name</th>
                <th className="p-1.5 text-left border-r border-slate-300">Pack</th>
                <th className="p-1.5 text-right border-r border-slate-300">Qty</th>
                <th className="p-1.5 text-right border-r border-slate-300">Free</th>
                <th className="p-1.5 text-left border-r border-slate-300">Batch</th>
                <th className="p-1.5 text-left border-r border-slate-300">Mfg</th>
                <th className="p-1.5 text-center border-r border-slate-300">Exp</th>
                <th className="p-1.5 text-right border-r border-slate-300">OLD MRP</th>
                <th className="p-1.5 text-right border-r border-slate-300">NEW MRP</th>
                <th className="p-1.5 text-right border-r border-slate-300">Rate</th>
                <th className="p-1.5 text-right border-r border-slate-300">Dis%</th>
                <th className="p-1.5 text-right border-r border-slate-300">GST%</th>
                <th className="p-1.5 text-right border-r border-slate-300">Tax Val</th>
                <th className="p-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 tabular-nums">
              {invoice.items.map((it) => (
                <tr key={it.id}>
                  <td className="p-1.5 text-center border-r border-slate-200">{it.lineNo}</td>
                  <td className="p-1.5 font-mono border-r border-slate-200">{it.hsnCode || "—"}</td>
                  <td className="p-1.5 font-bold border-r border-slate-200">{it.productNameSnapshot}</td>
                  <td className="p-1.5 border-r border-slate-200">{it.packSize || "—"}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{it.qty}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{it.freeQty || "-"}</td>
                  <td className="p-1.5 font-mono border-r border-slate-200">{it.batchNo}</td>
                  <td className="p-1.5 border-r border-slate-200">{it.manufacturerName || "—"}</td>
                  <td className="p-1.5 text-center font-mono border-r border-slate-200">{it.expLabelRaw || it.expDate || "—"}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{(it.oldMrp ?? 0).toFixed(2)}</td>
                  <td className="p-1.5 text-right font-semibold border-r border-slate-200">{it.mrp.toFixed(2)}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{it.rate.toFixed(2)}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{it.discountPct.toFixed(2)}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{it.gstPct.toFixed(2)}</td>
                  <td className="p-1.5 text-right border-r border-slate-200">{it.taxAmount.toFixed(2)}</td>
                  <td className="p-1.5 text-right font-bold">{it.taxableAmount.toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* Footer GST Slabs, Bank Details, Terms, IRN & Grand Total */}
          <div className="grid grid-cols-12 border border-slate-400">
            <div className="col-span-8 border-r border-slate-400 p-3 space-y-2">
              {slabs.length > 0 && (
                <table className="w-full border border-slate-300 text-[10px] tabular-nums">
                  <thead>
                    <tr className="bg-slate-200 border-b border-slate-300">
                      <th className="p-1 text-left">CLASS</th>
                      <th className="p-1 text-right">TOTAL</th>
                      <th className="p-1 text-right">SCHEME</th>
                      <th className="p-1 text-right">DISCOUNT</th>
                      <th className="p-1 text-right">{invoice.taxSplit === "IGST" ? "IGST" : "CGST+SGST"}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {slabs.map((s) => (
                      <tr key={s.gstPct} className="border-b border-slate-200">
                        <td className="p-1 font-bold">{invoice.taxSplit} {s.gstPct.toFixed(2)}%</td>
                        <td className="p-1 text-right">{Number(s.taxableTotal).toFixed(2)}</td>
                        <td className="p-1 text-right">{Number(s.schemeTotal).toFixed(2)}</td>
                        <td className="p-1 text-right">{Number(s.discountTotal).toFixed(2)}</td>
                        <td className="p-1 text-right font-semibold">
                          {Number(invoice.taxSplit === "IGST" ? s.igstTotal : (s.cgstTotal || 0) + (s.sgstTotal || 0)).toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              <div className="font-bold text-slate-900">
                Total Items: {invoice.totalItems} · Total Qty: {invoice.totalQty} · {numberToWords(invoice.grandTotal, "RS")}
              </div>

              <div className="border-t border-slate-300 pt-2 text-[10px] space-y-0.5">
                <div className="font-bold underline">OUR BANK DETAILS:</div>
                <div className="font-bold">
                  {invoice.supplier?.bankName
                    ? `${invoice.supplier.bankName} A/C:${invoice.supplier.accountNo || ""}, IFSC-${invoice.supplier.ifscCode || ""}, ${invoice.supplier.bankBranch || ""}`
                    : "Not specified"}
                </div>
                {invoice.supplier?.defaultTerms && (
                  <div className="whitespace-pre-line text-slate-600 pt-1">{invoice.supplier.defaultTerms}</div>
                )}
                {invoice.supplier?.jurisdictionCity && (
                  <div className="font-semibold">Subject to {invoice.supplier.jurisdictionCity} Jurisdiction.</div>
                )}
                <div>ACK NO.: {invoice.ackNo || "—"} · ACK DATE: {invoice.ackDate || "—"}</div>
                <div className="font-mono">IRN NO.: {invoice.irnNo || "—"}</div>
              </div>
            </div>

            <div className="col-span-4 flex flex-col justify-between p-3 tabular-nums">
              <div className="space-y-1">
                <div className="flex justify-between font-bold border-b border-slate-300 pb-1">
                  <span>TOTAL TAXABLE</span>
                  <span>{invoice.taxableTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>DIS AMT.</span>
                  <span>{invoice.discountTotal.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>{invoice.taxSplit === "IGST" ? "IGST PAYABLE" : "CGST + SGST"}</span>
                  <span>{invoice.totalGst.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>Round off</span>
                  <span>{invoice.roundOff.toFixed(2)}</span>
                </div>
                <div className="flex justify-between">
                  <span>CR/DR NOTE</span>
                  <span>{invoice.crDrNoteAmount.toFixed(2)}</span>
                </div>
              </div>

              <div className="bg-slate-200 p-3 rounded-lg text-center mt-4">
                <div className="text-xs font-bold text-slate-700">Grand Total</div>
                <div className="text-xl font-black text-slate-900 mt-0.5">
                  {invoice.grandTotal.toFixed(2)}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
