"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  ClipboardCheck,
  Download,
  Edit2,
  ExternalLink,
  Eye,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Layers,
  Lock,
  Plus,
  Printer,
  RefreshCw,
  Scale,
  ShieldAlert,
  ShieldCheck,
  Truck,
  Upload,
  X,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { ScrollSearchBar } from "@/components/ui/scroll-search-bar";
import { DownloadFormatDropdown } from "@/components/ui/download-format-dropdown";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { parseStripsPerPack } from "@/lib/purchase-invoice";
import {
  downloadPcdCsv,
  downloadPcdExcel,
  downloadPcdHtml,
  downloadPcdJson,
  downloadSinglePcdCsv,
  downloadSinglePcdExcel,
  downloadSinglePcdHtml,
  downloadSinglePcdJson,
  printPcdPdf,
  printSinglePcdPdf,
} from "@/lib/pcd-export";
import {
  PCD_LEGAL_DOC_LABELS,
  type LinkedDmsLegalDoc,
  type PcdAgreementStatusType,
  type PcdAgreementSummary,
  type PcdDispatchSummary,
  type PcdLegalDocTypeValue,
  type PcdModelTypeValue,
  type PcdProductSummary,
} from "@/lib/pcd-model";

interface DistributorOption {
  id: string;
  name: string;
  address: string;
  gstNo: string | null;
  licenseNo: string | null;
  territoryId: string;
  territoryName: string;
}

interface TerritoryOption {
  id: string;
  name: string;
  region: string;
  zone: string;
}

interface PcdDispatchRecord {
  id: string;
  dispatchNo: string;
  agreementId: string;
  agreementNo: string;
  districtScope: string;
  distributorId: string;
  distributorName: string;
  totalTaxableValue: number;
  totalGstValue: number;
  grandTotal: number;
  deductedStock: boolean;
  legalClearancePass: boolean;
  legalSnapshotJson?: {
    score?: number;
    maxScore?: number;
    isCompliant?: boolean;
    overrideReason?: string | null;
  };
  itemsJson?: Array<{ name: string; sku: string; quantity: number; freeQty: number; lineTotal: number }>;
  createdAt: string;
}

export interface PcdOverviewResponse {
  kpis: {
    totalSkus: number;
    configuredSkus: number;
    totalPcdStockUnits?: number;
    totalPcdStockBoxes?: number;
    totalPcdStockCost?: number;
    totalPcdStockValue?: number;
    totalPcdPotentialProfit?: number;
    activeMonopolyAgreements: number;
    totalAgreements: number;
    compliantAgreements: number;
    holdOrPendingAgreements: number;
    totalSecurityDeposits: number;
    totalMonthlyCommitments: number;
    dispatchesCount: number;
    totalDispatchedValue: number;
  };
  products: PcdProductSummary[];
  agreements: PcdAgreementSummary[];
  dispatches: PcdDispatchSummary[];
  linkedDocs: LinkedDmsLegalDoc[];
  distributors: DistributorOption[];
  territories: TerritoryOption[];
}

function currency(v: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(v);
}

function currencyExact(v: number) {
  return new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function PcdInventoryTab({
  onStockChanged,
  onAddProduct,
  onEditProduct,
  onOverviewLoaded,
  refreshKey = 0,
  initialSubView,
}: {
  onStockChanged?: () => void;
  onAddProduct?: () => void;
  onEditProduct?: (product: PcdProductSummary) => void;
  onOverviewLoaded?: (overview: PcdOverviewResponse) => void;
  refreshKey?: number;
  initialSubView?: "RATE_CARD" | "AGREEMENTS" | "DISPATCH";
}) {
  const [subView, setSubView] = useState<"RATE_CARD" | "AGREEMENTS" | "DISPATCH">(initialSubView || "RATE_CARD");
  const [overview, setOverview] = useState<PcdOverviewResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState(false);

  // Edit Product PCD Terms Modal
  const [editingProd, setEditingProd] = useState<PcdProductSummary | null>(null);
  const [termForm, setTermForm] = useState({
    pcdRate: "",
    moqUnits: "100",
    defaultSchemeText: "",
    cashDiscountPct: "0",
    promoSupportPct: "0",
    isMonopolyEligible: true,
    isActiveForPcd: true,
    promotionalKitItems: "Visual Aid, LBL, Order Book, Strip Catch Cover",
    notes: "",
  });
  const [boxRateHelper, setBoxRateHelper] = useState("");
  const [savingTerm, setSavingTerm] = useState(false);
  const [normalizingStrips, setNormalizingStrips] = useState(false);

  // Create / Edit Agreement Modal
  const [showAgModal, setShowAgModal] = useState(false);
  const [editingAgId, setEditingAgId] = useState<string | null>(null);
  const [agForm, setAgForm] = useState<{
    distributorId: string;
    territoryId: string;
    districtScope: string;
    modelType: PcdModelTypeValue;
    status: PcdAgreementStatusType;
    minimumMonthlyTarget: string;
    securityDepositAmount: string;
    securityDepositRef: string;
    creditDays: string;
    startDate: string;
    endDate: string;
    jurisdictionCity: string;
    arbitrationClause: boolean;
    lockMonopolyConflict: boolean;
  }>({
    distributorId: "",
    territoryId: "",
    districtScope: "",
    modelType: "MONOPOLY_DISTRICT",
    status: "PENDING_LEGAL",
    minimumMonthlyTarget: "100000",
    securityDepositAmount: "50000",
    securityDepositRef: "",
    creditDays: "15",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
    jurisdictionCity: "Hyderabad",
    arbitrationClause: true,
    lockMonopolyConflict: true,
  });
  const [savingAg, setSavingAg] = useState(false);

  // Legal DMS Drawer for Agreement
  const [legalAgreement, setLegalAgreement] = useState<PcdAgreementSummary | null>(null);
  const [uploadDocType, setUploadDocType] = useState<PcdLegalDocTypeValue>("FRANCHISE_AGREEMENT");
  const [uploadTitle, setUploadTitle] = useState("");
  const [uploadRefNo, setUploadRefNo] = useState("");
  const [uploadExpiry, setUploadExpiry] = useState("");
  const [uploadStampPaid, setUploadStampPaid] = useState(true);
  const [uploadVerified, setUploadVerified] = useState(true);
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploadingLegal, setUploadingLegal] = useState(false);

  // Agreement Draft Preview Modal
  const [draftHtml, setDraftHtml] = useState<string | null>(null);
  const [draftTitle, setDraftTitle] = useState("");

  // Dispatch Form (Complete Pharma GST Invoice Provisioning + Scan-to-PCD)
  const [dispatchAgreementId, setDispatchAgreementId] = useState("");
  const [dispatchDeductStock, setDispatchDeductStock] = useState(true);
  const [dispatchOverrideReason, setDispatchOverrideReason] = useState("");
  const [dispatchNotes, setDispatchNotes] = useState("");
  const [dispatchHeader, setDispatchHeader] = useState({
    invoiceType: "GST INVOICE",
    paymentTermsType: "CREDIT",
    invoiceDate: new Date().toISOString().slice(0, 10),
    dueDate: "",
    orderNo: "",
    orderDate: "",
    lrNo: "",
    lrDate: "",
    cases: "0",
    transport: "",
    weight: "",
    eWayBillNo: "",
    deliveryAt: "",
    specialNote: "MRP revised as per reduced GST slab-ensure benefit transfer to patients.",
    ackNo: "",
    ackDate: "",
    irnNo: "",
    crDrNoteAmount: "0",
    explicitRoundOff: "",
  });
  const [dispatchLines, setDispatchLines] = useState<
    Array<{
      productId: string;
      quantity: number;
      freeQty: number;
      pcdRateOverride: string;
      hsnCode: string;
      packSize: string;
      batchNo: string;
      manufacturerName: string;
      expRaw: string;
      oldMrp: string;
      mrp: string;
      discountPct: string;
      gstPct: string;
    }>
  >([
    {
      productId: "",
      quantity: 100,
      freeQty: 10,
      pcdRateOverride: "",
      hsnCode: "",
      packSize: "",
      batchNo: "",
      manufacturerName: "",
      expRaw: "",
      oldMrp: "",
      mrp: "",
      discountPct: "0",
      gstPct: "",
    },
  ]);
  const [dispatching, setDispatching] = useState(false);

  // PCD Invoice Scanner state (PNG/JPG/PDF/Excel/Paste Text)
  const [pcdScanBusy, setPcdScanBusy] = useState(false);
  const [pcdScanResult, setPcdScanResult] = useState<any | null>(null);
  const [pcdScanPreviewUrl, setPcdScanPreviewUrl] = useState<string | null>(null);
  const [showPcdPasteScan, setShowPcdPasteScan] = useState(false);
  const [pcdScanRawText, setPcdScanRawText] = useState("");
  const [pcdGrnImporting, setPcdGrnImporting] = useState(false);

  // Full PCD Tax Invoice Slip Print Preview
  const [dispatchSlipHtml, setDispatchSlipHtml] = useState<string | null>(null);
  const [dispatchSlipTitle, setDispatchSlipTitle] = useState("");

  const loadPcd = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiClient.get("/api/inventory/pcd");
      const data = res.data?.data as PcdOverviewResponse;
      setOverview(data);
      onOverviewLoaded?.(data);
      setLegalAgreement((prev) => (prev ? data.agreements.find((a) => a.id === prev.id) ?? null : null));
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to load PCD Franchise Model.");
    } finally {
      setLoading(false);
    }
  }, [onOverviewLoaded]);

  useEffect(() => {
    if (initialSubView) setSubView(initialSubView);
  }, [initialSubView]);

  useEffect(() => {
    loadPcd();
  }, [loadPcd, refreshKey]);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 6000);
  };

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = overview?.products ?? [];
    if (!q) return list;
    return list.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.therapySegment || "").toLowerCase().includes(q) ||
        (p.pcdTerm?.promotionalKitItems || "").toLowerCase().includes(q)
    );
  }, [overview, search]);

  const filteredAgreements = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = overview?.agreements ?? [];
    if (!q) return list;
    return list.filter(
      (a) =>
        a.agreementNo.toLowerCase().includes(q) ||
        a.distributorName.toLowerCase().includes(q) ||
        a.territoryName.toLowerCase().includes(q) ||
        a.districtScope.toLowerCase().includes(q)
    );
  }, [overview, search]);

  const openEditTerm = (p: PcdProductSummary) => {
    setEditingProd(p);
    setBoxRateHelper("");
    setTermForm({
      pcdRate: String(p.pcdTerm?.pcdRate ?? p.economics.basePcdRate),
      moqUnits: String(p.pcdTerm?.moqUnits ?? 100),
      defaultSchemeText: p.pcdTerm?.defaultSchemeText || "10+1",
      cashDiscountPct: String(p.pcdTerm?.cashDiscountPct ?? 0),
      promoSupportPct: String(p.pcdTerm?.promoSupportPct ?? 2),
      isMonopolyEligible: p.pcdTerm ? p.pcdTerm.isMonopolyEligible : true,
      isActiveForPcd: p.pcdTerm ? p.pcdTerm.isActiveForPcd : true,
      promotionalKitItems: p.pcdTerm?.promotionalKitItems || "Visual Aid, LBL, Order Book, Strip Catch Cover",
      notes: p.pcdTerm?.notes || "",
    });
  };

  const saveProductTerm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingProd) return;
    setSavingTerm(true);
    setError(null);
    try {
      await apiClient.post("/api/inventory/pcd", {
        action: "UPSERT_PRODUCT_TERM",
        productId: editingProd.id,
        pcdRate: Number(termForm.pcdRate),
        moqUnits: Number(termForm.moqUnits) || 100,
        defaultSchemeText: termForm.defaultSchemeText.trim() || null,
        cashDiscountPct: Number(termForm.cashDiscountPct) || 0,
        promoSupportPct: Number(termForm.promoSupportPct) || 0,
        isMonopolyEligible: termForm.isMonopolyEligible,
        isActiveForPcd: termForm.isActiveForPcd,
        promotionalKitItems: termForm.promotionalKitItems.trim() || null,
        notes: termForm.notes.trim() || null,
      });
      setEditingProd(null);
      showToast(`Saved PCD commercial terms for ${editingProd.name}.`);
      loadPcd();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to save PCD rate.");
    } finally {
      setSavingTerm(false);
    }
  };

  const normalizeExistingToStrips = async () => {
    setNormalizingStrips(true);
    setError(null);
    try {
      const res = await apiClient.post("/api/inventory/pcd", { action: "NORMALIZE_PCD_STRIP_WISE" });
      showToast(res.data?.data?.message || "Converted multi-strip PCD medicines to strip-wise quantities & rates.");
      await loadPcd();
      onStockChanged?.();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to normalize PCD list strip-wise.");
    } finally {
      setNormalizingStrips(false);
    }
  };

  const openNewAgreement = () => {
    const firstDist = overview?.distributors[0];
    setEditingAgId(null);
    setAgForm({
      distributorId: firstDist?.id || "",
      territoryId: firstDist?.territoryId || overview?.territories[0]?.id || "",
      districtScope: firstDist?.territoryName || "",
      modelType: "MONOPOLY_DISTRICT",
      status: "PENDING_LEGAL",
      minimumMonthlyTarget: "100000",
      securityDepositAmount: "50000",
      securityDepositRef: "",
      creditDays: "15",
      startDate: new Date().toISOString().slice(0, 10),
      endDate: new Date(Date.now() + 365 * 86400000).toISOString().slice(0, 10),
      jurisdictionCity: "Hyderabad",
      arbitrationClause: true,
      lockMonopolyConflict: true,
    });
    setShowAgModal(true);
  };

  const openEditAgreement = (a: PcdAgreementSummary) => {
    setEditingAgId(a.id);
    setAgForm({
      distributorId: a.distributorId,
      territoryId: a.territoryId,
      districtScope: a.districtScope,
      modelType: a.modelType,
      status: a.status,
      minimumMonthlyTarget: String(a.minimumMonthlyTarget),
      securityDepositAmount: String(a.securityDepositAmount),
      securityDepositRef: a.securityDepositRef || "",
      creditDays: String(a.creditDays),
      startDate: String(a.startDate).slice(0, 10),
      endDate: String(a.endDate).slice(0, 10),
      jurisdictionCity: a.jurisdictionCity || "Hyderabad",
      arbitrationClause: a.arbitrationClause,
      lockMonopolyConflict: a.lockMonopolyConflict,
    });
    setShowAgModal(true);
  };

  const saveAgreement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAg(true);
    setError(null);
    try {
      await apiClient.post("/api/inventory/pcd", {
        action: editingAgId ? "UPDATE_AGREEMENT" : "CREATE_AGREEMENT",
        ...(editingAgId ? { id: editingAgId } : {}),
        distributorId: agForm.distributorId,
        territoryId: agForm.territoryId,
        districtScope: agForm.districtScope,
        modelType: agForm.modelType,
        status: agForm.status,
        minimumMonthlyTarget: Number(agForm.minimumMonthlyTarget) || 0,
        securityDepositAmount: Number(agForm.securityDepositAmount) || 0,
        securityDepositRef: agForm.securityDepositRef.trim() || null,
        creditDays: Number(agForm.creditDays) || 15,
        startDate: agForm.startDate,
        endDate: agForm.endDate,
        jurisdictionCity: agForm.jurisdictionCity.trim() || "Hyderabad",
        arbitrationClause: agForm.arbitrationClause,
        lockMonopolyConflict: agForm.lockMonopolyConflict,
      });
      setShowAgModal(false);
      showToast(editingAgId ? "PCD Franchise Agreement updated." : "PCD Franchise Agreement created.");
      loadPcd();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to save PCD agreement.");
    } finally {
      setSavingAg(false);
    }
  };

  const uploadLegalDocToDms = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!legalAgreement || !uploadFile) return;
    setUploadingLegal(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", uploadFile);
      fd.append(
        "title",
        uploadTitle.trim() || `${PCD_LEGAL_DOC_LABELS[uploadDocType]} — ${legalAgreement.distributorName}`
      );
      fd.append(
        "category",
        uploadDocType === "FRANCHISE_AGREEMENT" || uploadDocType === "MONOPOLY_LETTER"
          ? "Agreement"
          : uploadDocType === "DRUG_LICENSE_20B" || uploadDocType === "DRUG_LICENSE_21B"
          ? "License"
          : uploadDocType === "GST_CERTIFICATE" || uploadDocType === "PAN_KYC"
          ? "Tax_KYC"
          : "Legal"
      );
      fd.append("status", "Active");
      fd.append("distributorId", legalAgreement.distributorId);
      fd.append("pcdAgreementId", legalAgreement.id);
      fd.append("legalDocType", uploadDocType);
      if (uploadRefNo.trim()) fd.append("referenceNumber", uploadRefNo.trim());
      if (uploadExpiry) fd.append("expiryDate", uploadExpiry);
      fd.append("jurisdictionCity", legalAgreement.jurisdictionCity || "Hyderabad");
      fd.append("stampDutyPaid", String(uploadStampPaid));
      fd.append("verifiedByLegal", String(uploadVerified));
      fd.append("lockLegalDelete", "true");

      await apiClient.post("/api/dms", fd);
      setUploadFile(null);
      setUploadTitle("");
      setUploadRefNo("");
      setUploadExpiry("");
      showToast(`Uploaded ${PCD_LEGAL_DOC_LABELS[uploadDocType]} to DMS Legal Vault.`);
      await loadPcd();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to upload legal document to DMS.");
    } finally {
      setUploadingLegal(false);
    }
  };

  const toggleLegalDocVerified = async (docId: string, currentlyVerified: boolean) => {
    try {
      await apiClient.put(`/api/dms/${docId}`, {
        verifiedByLegal: !currentlyVerified,
        status: !currentlyVerified ? "Active" : "Pending",
        lockLegalDelete: !currentlyVerified,
      });
      showToast(!currentlyVerified ? "Document verified in DMS Legal Vault." : "Legal verification revoked.");
      loadPcd();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to update verification.");
    }
  };

  const openDraftAgreement = async (ag: PcdAgreementSummary) => {
    try {
      const res = await apiClient.get("/api/inventory/pcd", {
        params: { agreementDraftId: ag.id },
        responseType: "text",
      });
      setDraftTitle(`PCD Franchise Agreement — ${ag.agreementNo}`);
      setDraftHtml(typeof res.data === "string" ? res.data : String(res.data));
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to generate draft agreement.");
    }
  };

  const handleExport = async (format: "XLSX" | "CSV") => {
    setExporting(true);
    try {
      const res = await apiClient.get("/api/inventory/pcd", {
        params: { format },
        responseType: "blob",
      });
      const dateSlug = new Date().toISOString().slice(0, 10);
      triggerBlobDownload(res.data as Blob, `PCD_Franchise_Model_${dateSlug}.${format.toLowerCase()}`);
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to export PCD report.");
    } finally {
      setExporting(false);
    }
  };

  const selectedDispatchAgreement = useMemo(
    () => overview?.agreements.find((a) => a.id === dispatchAgreementId) ?? null,
    [overview, dispatchAgreementId]
  );

  const submitDispatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!dispatchAgreementId) return;
    const validLines = dispatchLines
      .filter((l) => l.productId && l.quantity > 0)
      .map((l) => ({
        productId: l.productId,
        quantity: l.quantity,
        freeQty: l.freeQty,
        ...(l.pcdRateOverride.trim() && Number(l.pcdRateOverride) > 0 ? { pcdRateOverride: Number(l.pcdRateOverride) } : {}),
        hsnCode: l.hsnCode.trim() || null,
        packSize: l.packSize.trim() || null,
        batchNo: l.batchNo.trim() || null,
        manufacturerName: l.manufacturerName.trim() || null,
        expRaw: l.expRaw.trim() || null,
        oldMrp: l.oldMrp.trim() ? Number(l.oldMrp) || null : null,
        mrp: l.mrp.trim() ? Number(l.mrp) || null : null,
        discountPct: l.discountPct.trim() ? Number(l.discountPct) || 0 : 0,
        gstPct: l.gstPct.trim() ? Number(l.gstPct) || null : null,
      }));
    if (validLines.length === 0) {
      setError("Select at least one SKU and quantity.");
      return;
    }
    setDispatching(true);
    setError(null);
    try {
      const res = await apiClient.post("/api/inventory/pcd", {
        action: "CREATE_DISPATCH",
        agreementId: dispatchAgreementId,
        invoiceType: dispatchHeader.invoiceType,
        paymentTermsType: dispatchHeader.paymentTermsType,
        invoiceDate: dispatchHeader.invoiceDate || null,
        dueDate: dispatchHeader.dueDate || null,
        orderNo: dispatchHeader.orderNo.trim() || null,
        orderDate: dispatchHeader.orderDate || null,
        lrNo: dispatchHeader.lrNo.trim() || null,
        lrDate: dispatchHeader.lrDate || null,
        cases: Number(dispatchHeader.cases) || 0,
        transport: dispatchHeader.transport.trim() || null,
        weight: dispatchHeader.weight.trim() || null,
        eWayBillNo: dispatchHeader.eWayBillNo.trim() || null,
        deliveryAt: dispatchHeader.deliveryAt.trim() || null,
        specialNote: dispatchHeader.specialNote.trim() || null,
        ackNo: dispatchHeader.ackNo.trim() || null,
        ackDate: dispatchHeader.ackDate || null,
        irnNo: dispatchHeader.irnNo.trim() || null,
        crDrNoteAmount: Number(dispatchHeader.crDrNoteAmount) || 0,
        explicitRoundOff: dispatchHeader.explicitRoundOff.trim() === "" ? null : Number(dispatchHeader.explicitRoundOff) || 0,
        sourceScanRawText: pcdScanResult?.rawText || null,
        deductWarehouseStock: dispatchDeductStock,
        legalOverrideReason: dispatchOverrideReason.trim() || null,
        notes: dispatchNotes.trim() || null,
        items: validLines,
      });
      showToast(res.data?.data?.message || "PCD Dispatch created.");
      setDispatchOverrideReason("");
      setDispatchNotes("");
      await loadPcd();
      onStockChanged?.();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to create PCD dispatch.");
    } finally {
      setDispatching(false);
    }
  };

  const applyScanToPcdDispatchForm = (scanned: any) => {
    const h = scanned?.header || {};
    const f = scanned?.footer || {};
    setDispatchHeader((prev) => ({
      ...prev,
      invoiceType: h.invoiceType || prev.invoiceType,
      paymentTermsType: h.paymentTermsType || prev.paymentTermsType,
      invoiceDate: h.invoiceDate || prev.invoiceDate,
      dueDate: h.dueDate || prev.dueDate,
      orderNo: h.orderNo || h.invoiceNo || prev.orderNo,
      orderDate: h.orderDate || prev.orderDate,
      lrNo: h.lrNo || prev.lrNo,
      lrDate: h.lrDate || prev.lrDate,
      cases: h.cases != null ? String(h.cases) : prev.cases,
      transport: h.transport || prev.transport,
      weight: h.weight || prev.weight,
      eWayBillNo: h.eWayBillNo || prev.eWayBillNo,
      deliveryAt: h.deliveryAt || prev.deliveryAt,
      specialNote: h.specialNote || prev.specialNote,
      ackNo: h.ackNo || prev.ackNo,
      ackDate: h.ackDate || prev.ackDate,
      irnNo: h.irnNo || prev.irnNo,
      crDrNoteAmount: f.printedCrDrNote != null ? String(f.printedCrDrNote) : prev.crDrNoteAmount,
      explicitRoundOff: f.printedRoundOff != null ? String(f.printedRoundOff) : prev.explicitRoundOff,
    }));

    const items = Array.isArray(scanned?.items) ? scanned.items : [];
    const pcdProds = overview?.products ?? [];
    if (items.length > 0) {
      const mapped = items.map((it: any) => {
        const match = pcdProds.find(
          (p) =>
            (it.sku && p.sku.toLowerCase() === String(it.sku).toLowerCase()) ||
            p.name.toLowerCase() === String(it.productName || "").toLowerCase()
        );
        return {
          productId: match?.id || "",
          quantity: Number(it.qty || 0),
          freeQty: Number(it.freeQty || 0),
          pcdRateOverride: it.rate != null && Number(it.rate) > 0 ? String(it.rate) : "",
          hsnCode: it.hsnCode || match?.hsnCode || "",
          packSize: it.packSize || match?.packSize || "",
          batchNo: it.batchNo || match?.currentBatchNo || "",
          manufacturerName: it.manufacturerName || "",
          expRaw: it.expRaw || "",
          oldMrp: it.oldMrp != null ? String(it.oldMrp) : "",
          mrp: it.mrp != null ? String(it.mrp) : "",
          discountPct: it.discountPct != null ? String(it.discountPct) : "0",
          gstPct: it.gstPct != null ? String(it.gstPct) : "",
        };
      });
      setDispatchLines(mapped);
      const unmatchedCount = mapped.filter((m: any) => !m.productId).length;
      if (unmatchedCount > 0) {
        showToast(
          `Applied ${mapped.length} scanned rows to Dispatch form (${unmatchedCount} new SKU(s) need "Provision Missing PCD SKUs & Stock" or manual SKU match).`
        );
      } else {
        showToast(`Matched & filled all ${mapped.length} scanned PCD items + header/logistics into Dispatch Invoice form.`);
      }
    }
  };

  const handleScanPcdFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setPcdScanBusy(true);
    const lower = file.name.toLowerCase();
    if (pcdScanPreviewUrl && pcdScanPreviewUrl.startsWith("blob:")) URL.revokeObjectURL(pcdScanPreviewUrl);
    if (lower.endsWith(".png") || lower.endsWith(".jpg") || lower.endsWith(".jpeg") || lower.endsWith(".webp") || lower.endsWith(".pdf")) {
      setPcdScanPreviewUrl(URL.createObjectURL(file));
    } else {
      setPcdScanPreviewUrl(null);
    }

    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await apiClient.post("/api/purchase-invoices/parse", fd);
      const parsed = res.data?.data;
      setPcdScanResult({ fileName: file.name, ...parsed });
      applyScanToPcdDispatchForm(parsed);
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to scan uploaded PCD invoice.");
    } finally {
      setPcdScanBusy(false);
    }
  };

  const handleScanPcdRawText = async () => {
    if (!pcdScanRawText.trim()) return;
    setError(null);
    setPcdScanBusy(true);
    try {
      const res = await apiClient.post("/api/purchase-invoices/parse", { rawText: pcdScanRawText });
      const parsed = res.data?.data;
      setPcdScanResult({ fileName: "pasted-pcd-invoice.txt", ...parsed });
      applyScanToPcdDispatchForm(parsed);
      setShowPcdPasteScan(false);
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to scan pasted invoice text.");
    } finally {
      setPcdScanBusy(false);
    }
  };

  const handleProvisionScannedIntoPcdStock = async () => {
    if (!pcdScanResult || !Array.isArray(pcdScanResult.items) || pcdScanResult.items.length === 0) return;
    setPcdGrnImporting(true);
    setError(null);
    try {
      const h = pcdScanResult.header || {};
      const f = pcdScanResult.footer || {};
      const s = pcdScanResult.supplier || { name: "Scanned PCD Supplier" };
      const res = await apiClient.post("/api/inventory/pcd", {
        action: "IMPORT_SCANNED_PCD_GRN",
        supplier: s,
        invoiceNo: h.invoiceNo || `PCD-SCAN-${Date.now().toString().slice(-6)}`,
        invoiceType: h.invoiceType || "GST INVOICE",
        paymentTermsType: h.paymentTermsType || "CREDIT",
        invoiceDate: h.invoiceDate || new Date().toISOString().slice(0, 10),
        dueDate: h.dueDate || null,
        orderNo: h.orderNo || null,
        orderDate: h.orderDate || null,
        lrNo: h.lrNo || null,
        lrDate: h.lrDate || null,
        cases: Number(h.cases || 0),
        transport: h.transport || null,
        weight: h.weight || null,
        eWayBillNo: h.eWayBillNo || null,
        deliveryAt: h.deliveryAt || null,
        specialNote: h.specialNote || null,
        ackNo: h.ackNo || null,
        ackDate: h.ackDate || null,
        irnNo: h.irnNo || null,
        crDrNoteAmount: Number(f.printedCrDrNote || 0),
        roundOff: f.printedRoundOff != null ? Number(f.printedRoundOff) : null,
        items: pcdScanResult.items,
      });
      showToast(res.data?.data?.message || "Provisioned scanned bill into exclusive PCD stock!");
      await loadPcd();
      onStockChanged?.();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to provision scanned invoice into PCD stock.");
    } finally {
      setPcdGrnImporting(false);
    }
  };

  const openDispatchInvoiceSlip = async (d: PcdDispatchSummary) => {
    try {
      const res = await apiClient.get("/api/inventory/pcd", {
        params: { dispatchSlipId: d.id },
        responseType: "text",
      });
      setDispatchSlipTitle(`PCD GST Invoice Slip — ${d.dispatchNo}`);
      setDispatchSlipHtml(typeof res.data === "string" ? res.data : String(res.data));
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to render PCD invoice slip.");
    }
  };

  if (loading && !overview) {
    return (
      <div className="py-20 text-center text-slate-400">
        <div className="animate-spin rounded-full h-7 w-7 border-b-2 border-indigo-600 mx-auto mb-2" />
        Loading PCD Franchise Model &amp; DMS Legal Compliance...
      </div>
    );
  }

  const kpis = overview?.kpis;

  return (
    <div className="space-y-5" data-testid="pcd-inventory-tab">
      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-700 px-4 py-3 rounded-xl flex items-center justify-between text-xs font-semibold">
          <div className="flex items-center gap-2">
            <ShieldAlert size={16} className="shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => setError(null)} className="text-rose-500 hover:text-rose-800">
            <X size={14} />
          </button>
        </div>
      )}

      {toast && (
        <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center gap-2 text-xs font-semibold">
          <CheckCircle2 size={16} className="shrink-0 text-emerald-600" />
          <span>{toast}</span>
        </div>
      )}

      {/* Always-Visible PCD Invoice Scanner Bar (Visible across Rate Card, Agreements & Dispatch) */}
      <div className="bg-gradient-to-r from-white via-emerald-50/50 to-indigo-50/60 rounded-2xl p-4 text-slate-900 border border-emerald-200 space-y-3 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold flex items-center gap-2 text-slate-900">
              <Upload size={16} className="text-emerald-600" /> Scan Pharma Invoice for PCD (Image OCR / PDF / Excel / Text)
            </h3>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Upload any GST supplier invoice photo/PDF or Excel to extract Supplier DL 20B/21B/GSTIN/Bank, LR/E-Way/IRN, all 16 line columns (Mfg, MM/YY Exp, Old→New MRP) and provision straight into Exclusive PCD Stock or PCD Dispatch.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowPcdPasteScan((v) => !v)}
              className="px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-xs font-semibold cursor-pointer"
            >
              Paste Text to Scan
            </button>
            <label
              data-testid="pcd-scan-upload-label"
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-sm"
            >
              <Upload size={14} /> {pcdScanBusy ? "Scanning OCR / PDF..." : "Scan PCD Invoice (Img / PDF / .xlsx)"}
              <input
                data-testid="pcd-scan-file-input"
                type="file"
                accept=".png,.jpg,.jpeg,.webp,.pdf,.xlsx,.xls,.csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] || null;
                  e.currentTarget.value = "";
                  handleScanPcdFile(f);
                }}
              />
            </label>
          </div>
        </div>

        {showPcdPasteScan && (
          <div className="rounded-xl bg-white border border-slate-300 p-3 space-y-2 text-xs">
            <textarea
              rows={4}
              value={pcdScanRawText}
              onChange={(e) => setPcdScanRawText(e.target.value)}
              placeholder="Paste pharma GST invoice text to extract Supplier, Header, Logistics & all 16 item columns..."
              className="w-full rounded-lg bg-slate-50 border border-slate-300 p-2 text-slate-900 font-mono text-[11px]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowPcdPasteScan(false)}
                className="px-3 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-300 font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleScanPcdRawText}
                disabled={pcdScanBusy}
                className="px-4 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold cursor-pointer"
              >
                {pcdScanBusy ? "Extracting..." : "Scan & Extract Every Field"}
              </button>
            </div>
          </div>
        )}

        {pcdScanResult && (
          <div className="rounded-xl bg-white text-slate-900 p-4 text-xs space-y-3 border border-emerald-300 shadow-inner">
            <div className="flex flex-wrap justify-between items-center gap-2 border-b border-slate-200 pb-2.5">
              <div className="font-bold flex flex-wrap items-center gap-2">
                <CheckCircle2 size={15} className="text-emerald-600" />
                <span>
                  Scanned {pcdScanResult.fileName} ({pcdScanResult.engine} · {pcdScanResult.confidence ?? 100}% conf · {pcdScanResult.items?.length ?? 0} lines)
                </span>
                {pcdScanResult.reconciliation && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      pcdScanResult.reconciliation.grandTotalMatch
                        ? "bg-emerald-100 text-emerald-800"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    Computed Total: ₹{Number(pcdScanResult.reconciliation.computedGrandTotal || 0).toFixed(2)}
                    {pcdScanResult.footer?.printedGrandTotal
                      ? ` / Printed: ₹${Number(pcdScanResult.footer.printedGrandTotal).toFixed(2)}`
                      : ""}
                  </span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    applyScanToPcdDispatchForm(pcdScanResult);
                    setSubView("DISPATCH");
                  }}
                  className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold cursor-pointer"
                >
                  Apply &amp; Open PCD Dispatch Invoice
                </button>
                <button
                  type="button"
                  disabled={pcdGrnImporting}
                  onClick={handleProvisionScannedIntoPcdStock}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                >
                  {pcdGrnImporting
                    ? "Provisioning PCD Stock..."
                    : "Provision All Lines into Exclusive PCD Stock"}
                </button>
                <button
                  type="button"
                  onClick={() => setPcdScanResult(null)}
                  className="p-1 rounded-lg hover:bg-slate-100 text-slate-500"
                  title="Close scan review"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className={`grid grid-cols-1 ${pcdScanPreviewUrl ? "lg:grid-cols-12" : ""} gap-4 items-start`}>
              {pcdScanPreviewUrl && (
                <div className="lg:col-span-4 border border-slate-200 rounded-xl overflow-hidden bg-slate-100 max-h-[340px] overflow-y-auto">
                  {String(pcdScanResult.fileName || "").toLowerCase().endsWith(".pdf") ? (
                    <iframe src={pcdScanPreviewUrl} className="w-full h-[320px] bg-white" title="Scanned PDF Invoice" />
                  ) : (
                    <img src={pcdScanPreviewUrl} alt="Scanned PCD Invoice" className="w-full object-contain" />
                  )}
                </div>
              )}

              <div className={`${pcdScanPreviewUrl ? "lg:col-span-8" : ""} space-y-2.5`}>
                {/* Editable Supplier & Invoice Header Verification Strip */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px]">
                  <input
                    type="text"
                    value={pcdScanResult.supplier?.name || ""}
                    onChange={(e) =>
                      setPcdScanResult((prev: any) => ({
                        ...prev,
                        supplier: { ...(prev.supplier || {}), name: e.target.value },
                      }))
                    }
                    placeholder="Supplier Legal Name"
                    className="border border-slate-300 rounded-lg px-2 py-1 font-bold"
                  />
                  <input
                    type="text"
                    value={pcdScanResult.supplier?.gstin || ""}
                    onChange={(e) =>
                      setPcdScanResult((prev: any) => ({
                        ...prev,
                        supplier: { ...(prev.supplier || {}), gstin: e.target.value.toUpperCase() },
                      }))
                    }
                    placeholder="Supplier GSTIN"
                    className="border border-slate-300 rounded-lg px-2 py-1 font-mono"
                  />
                  <input
                    type="text"
                    value={pcdScanResult.header?.invoiceNo || ""}
                    onChange={(e) =>
                      setPcdScanResult((prev: any) => ({
                        ...prev,
                        header: { ...(prev.header || {}), invoiceNo: e.target.value },
                      }))
                    }
                    placeholder="Invoice No"
                    className="border border-slate-300 rounded-lg px-2 py-1 font-bold"
                  />
                  <input
                    type="date"
                    value={pcdScanResult.header?.invoiceDate || ""}
                    onChange={(e) =>
                      setPcdScanResult((prev: any) => ({
                        ...prev,
                        header: { ...(prev.header || {}), invoiceDate: e.target.value },
                      }))
                    }
                    className="border border-slate-300 rounded-lg px-2 py-1"
                  />
                </div>

                {Array.isArray(pcdScanResult.items) && pcdScanResult.items.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[10px] text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5 font-medium">
                      Supplier invoice total stays in Boxes (GST ledger untouched). Provisioning automatically multiplies Box Qty × Strips/Box and divides Box Cost/MRP by Strips/Box for strip-wise PCD warehouse billing.
                    </div>
                    <div className="overflow-x-auto max-h-[240px] border border-slate-200 rounded-xl">
                      <table className="w-full text-[10px]">
                        <thead className="bg-slate-100 text-slate-600 sticky top-0">
                          <tr>
                            <th className="p-1.5 text-center">#</th>
                            <th className="p-1.5 text-left">HSN</th>
                            <th className="p-1.5 text-left">Medicine</th>
                            <th className="p-1.5 text-left">Pack / Strips</th>
                            <th className="p-1.5 text-right">Box Qty (+Strips)</th>
                            <th className="p-1.5 text-right">Free</th>
                            <th className="p-1.5 text-left">Batch</th>
                            <th className="p-1.5 text-left">Mfg</th>
                            <th className="p-1.5 text-center">Exp</th>
                            <th className="p-1.5 text-right">Old MRP</th>
                            <th className="p-1.5 text-right">New MRP (Strip)</th>
                            <th className="p-1.5 text-right">Box Rate (Cost/Strip)</th>
                            <th className="p-1.5 text-right">GST%</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 tabular-nums">
                          {pcdScanResult.items.map((it: any, i: number) => {
                            const strips = parseStripsPerPack(it.packSize);
                            const totalAddedStrips = (Number(it.qty || 0) + Number(it.freeQty || 0)) * strips;
                            return (
                              <tr key={i} className="hover:bg-slate-50">
                                <td className="p-1.5 text-center text-slate-400">{it.lineNo ?? i + 1}</td>
                                <td className="p-1.5 font-mono">{it.hsnCode || "—"}</td>
                                <td className="p-1.5 font-bold text-slate-900">{it.productName}</td>
                                <td className="p-1.5">
                                  <span>{it.packSize || "—"}</span>
                                  {strips > 1 && (
                                    <span className="ml-1 px-1 py-0.5 rounded bg-indigo-50 text-indigo-700 font-bold">
                                      ×{strips}
                                    </span>
                                  )}
                                </td>
                                <td className="p-1.5 text-right">
                                  <div className="font-bold">{it.qty}</div>
                                  {strips > 1 && (
                                    <div className="text-[9px] text-emerald-700 font-semibold">+{totalAddedStrips} strips</div>
                                  )}
                                </td>
                                <td className="p-1.5 text-right">{it.freeQty || 0}</td>
                                <td className="p-1.5 font-mono">{it.batchNo}</td>
                                <td className="p-1.5">{it.manufacturerName || "—"}</td>
                                <td className="p-1.5 text-center font-mono">{it.expRaw || "—"}</td>
                                <td className="p-1.5 text-right">{it.oldMrp ?? 0}</td>
                                <td className="p-1.5 text-right">
                                  <div className="font-semibold">{it.mrp}</div>
                                  {strips > 1 && (
                                    <div className="text-[9px] text-slate-500">₹{(Number(it.mrp || 0) / strips).toFixed(2)}/st</div>
                                  )}
                                </td>
                                <td className="p-1.5 text-right">
                                  <div className="font-bold">{it.rate}</div>
                                  {strips > 1 && (
                                    <div className="text-[9px] text-emerald-700 font-semibold">₹{(Number(it.rate || 0) / strips).toFixed(2)}/st</div>
                                  )}
                                </td>
                                <td className="p-1.5 text-right">{it.gstPct}%</td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 6-Card PCD KPI Strip */}
      {kpis && (
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">PCD Catalog SKUs</span>
            <p className="text-xl font-black text-slate-900 mt-1 tabular-nums">
              {kpis.configuredSkus} <span className="text-xs font-semibold text-slate-400">/ {kpis.totalSkus}</span>
            </p>
            <span className="text-[11px] text-slate-500">Explicit PCD rates set</span>
          </div>
          <div className="bg-white rounded-2xl border border-indigo-200 p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-600 block">Monopoly Zones</span>
            <p className="text-xl font-black text-indigo-950 mt-1 tabular-nums">{kpis.activeMonopolyAgreements}</p>
            <span className="text-[11px] text-slate-500">{kpis.totalAgreements} total agreements</span>
          </div>
          <div className="bg-white rounded-2xl border border-emerald-200 p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 block">Legal Compliant</span>
            <p className="text-xl font-black text-emerald-700 mt-1 tabular-nums">{kpis.compliantAgreements}</p>
            <span className="text-[11px] text-slate-500">6/6 DMS docs verified</span>
          </div>
          <div className="bg-white rounded-2xl border border-amber-200 p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-amber-700 block">Compliance Hold</span>
            <p className="text-xl font-black text-amber-700 mt-1 tabular-nums">{kpis.holdOrPendingAgreements}</p>
            <span className="text-[11px] text-slate-500">Pending / expired DMS</span>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400 block">Security Deposits</span>
            <p className="text-xl font-black text-slate-900 mt-1 tabular-nums">{currency(kpis.totalSecurityDeposits)}</p>
            <span className="text-[11px] text-slate-500">Target: {currency(kpis.totalMonthlyCommitments)}/mo</span>
          </div>
          <div className="bg-indigo-50 text-slate-900 rounded-2xl border border-indigo-200 p-3.5 shadow-2xs">
            <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-700 block">PCD Dispatches</span>
            <p className="text-xl font-black text-emerald-700 mt-1 tabular-nums">{currency(kpis.totalDispatchedValue)}</p>
            <span className="text-[11px] text-slate-600">{kpis.dispatchesCount} indents billed</span>
          </div>
        </div>
      )}

      {/* Sub-Tabs & Export Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-3.5 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {[
            { id: "RATE_CARD" as const, label: "1. PCD Rate Card & Margins", icon: Layers },
            { id: "AGREEMENTS" as const, label: "2. Monopoly Partners & Agreements", icon: Scale },
            { id: "DISPATCH" as const, label: "3. PCD Dispatch & Legal Gate", icon: Truck },
          ].map((t) => {
            const Icon = t.icon;
            const active = subView === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setSubView(t.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer ${
                  active ? "bg-indigo-600 text-white shadow-sm" : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                <Icon size={14} /> {t.label}
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="w-60">
            <ScrollSearchBar
              value={search}
              onChange={setSearch}
              placeholder="Search SKU, partner, territory..."
              accent="indigo"
            />
          </div>
          {onAddProduct && (
            <button
              type="button"
              onClick={onAddProduct}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer shadow-xs"
            >
              <Plus size={13} /> Add PCD Product
            </button>
          )}
          <button
            type="button"
            disabled={normalizingStrips}
            onClick={normalizeExistingToStrips}
            title="Convert any Box-stocked multi-strip PCD medicines to Strip-wise counts and per-strip MRP/PTR/Cost/PCD rates"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-800 text-xs font-bold cursor-pointer disabled:opacity-50"
          >
            <RefreshCw size={12} className={normalizingStrips ? "animate-spin" : ""} />
            {normalizingStrips ? "Converting..." : "Box → Strip Sync"}
          </button>
          <DownloadFormatDropdown
            buttonLabel="Download PCD Report"
            compact
            scopeNote={`Exclusive PCD Report · ${overview?.products.length ?? 0} PCD SKUs, ${overview?.agreements.length ?? 0} Partners`}
            onExcel={() =>
              downloadPcdExcel({
                products: filteredProducts,
                agreements: filteredAgreements,
                dispatches: overview?.dispatches ?? [],
              })
            }
            onCsv={() =>
              downloadPcdCsv({
                products: filteredProducts,
                agreements: filteredAgreements,
                dispatches: overview?.dispatches ?? [],
              })
            }
            onHtml={() =>
              downloadPcdHtml({
                products: filteredProducts,
                agreements: filteredAgreements,
                dispatches: overview?.dispatches ?? [],
              })
            }
            onPdf={() =>
              printPcdPdf({
                products: filteredProducts,
                agreements: filteredAgreements,
                dispatches: overview?.dispatches ?? [],
              })
            }
            onJson={() =>
              downloadPcdJson({
                products: filteredProducts,
                agreements: filteredAgreements,
                dispatches: overview?.dispatches ?? [],
              })
            }
          />
          <Link
            href="/reports?category=PCD+Franchise"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold"
          >
            <FileSpreadsheet size={13} /> PCD Reports
          </Link>
          <Link
            href="/dms?legalOnly=true"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold"
          >
            <ShieldCheck size={13} /> Full DMS Vault <ExternalLink size={11} />
          </Link>
        </div>
      </div>

      {/* Sub-View 1: PCD Commercial Matrix */}
      {subView === "RATE_CARD" && (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="py-3 px-4">Medicine &amp; Pack</th>
                  <th className="py-3 px-3 text-right">Whse Stock (Strips)</th>
                  <th className="py-3 px-3 text-right">MRP / PTR / Cost</th>
                  <th className="py-3 px-3 text-right">PCD Base Rate (Strip)</th>
                  <th className="py-3 px-3">Scheme &amp; CD</th>
                  <th className="py-3 px-3 text-right">Effective + GST</th>
                  <th className="py-3 px-3 text-right">MOQ</th>
                  <th className="py-3 px-3 text-right">Co. Margin %</th>
                  <th className="py-3 px-3 text-right">Partner Margin %</th>
                  <th className="py-3 px-4 text-right">Configure</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProducts.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-12 px-6 text-center space-y-2.5">
                      <Layers size={28} className="mx-auto text-emerald-500/70" />
                      <p className="text-sm font-bold text-slate-800">
                        {search.trim()
                          ? `No PCD-exclusive SKUs matching "${search}"`
                          : "No Exclusive PCD Products Added Yet"}
                      </p>
                      <p className="text-xs text-slate-500 max-w-lg mx-auto">
                        PCD catalog inventory is strictly separated from Own Company PTR Stock so they never clash. Add PCD-only medicines here to configure monopoly rates, MOQ, schemes, and dispatches.
                      </p>
                      {!search.trim() && onAddProduct && (
                        <button
                          type="button"
                          onClick={onAddProduct}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer shadow-sm"
                        >
                          <Plus size={14} /> Add First Exclusive PCD Product
                        </button>
                      )}
                    </td>
                  </tr>
                ) : (
                  filteredProducts.map((p) => {
                  const ec = p.economics;
                  const strips = p.stripsPerPack ?? parseStripsPerPack(p.packSize);
                  const boxEq = p.boxEquivalent ?? Math.round((Number(p.stockQty || 0) / strips) * 100) / 100;
                  return (
                    <tr key={p.id} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-bold text-slate-900">{p.name}</div>
                        <div className="text-[10px] text-slate-400 font-mono flex flex-wrap items-center gap-1">
                          <span>{p.sku} {p.packSize ? `· ${p.packSize}` : ""}</span>
                          {strips > 1 && (
                            <span className="px-1.5 py-0.2 rounded bg-indigo-50 text-indigo-700 font-sans font-semibold">
                              {strips} strips/box
                            </span>
                          )}
                        </div>
                        {p.pcdTerm?.promotionalKitItems && (
                          <div className="text-[10px] text-indigo-600 mt-0.5 truncate max-w-xs">
                            Promo: {p.pcdTerm.promotionalKitItems}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold tabular-nums">
                        <div className="text-slate-900">
                          {p.stockQty.toLocaleString("en-IN")} {strips > 1 ? "strips" : "units"}
                        </div>
                        {strips > 1 && (
                          <div className="text-[10px] font-normal text-slate-400">
                            {boxEq} Box equiv
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <div className="text-slate-700">MRP ₹{p.mrp.toFixed(2)}</div>
                        <div className="text-[10px] text-slate-400">PTR ₹{p.ptr.toFixed(2)}</div>
                        <div className="text-[10px] text-emerald-700 font-medium">
                          Cost ₹{ec.companyPurchaseCost.toFixed(2)}{strips > 1 ? "/strip" : ""}
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span className={`font-bold ${ec.hasExplicitPcdTerm ? "text-slate-900" : "text-slate-400"}`}>
                          ₹{ec.basePcdRate.toFixed(2)}
                        </span>
                        {strips > 1 && (
                          <span className="block text-[10px] text-slate-400">
                            Box: ₹{(ec.basePcdRate * strips).toFixed(2)}
                          </span>
                        )}
                        {!ec.hasExplicitPcdTerm && <span className="block text-[9px] text-amber-600">Suggested</span>}
                      </td>
                      <td className="py-3 px-3">
                        <span className="px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 font-semibold text-[10px]">
                          {ec.schemeFreeLabel}
                        </span>
                        {(p.pcdTerm?.cashDiscountPct ?? 0) > 0 && (
                          <span className="block text-[10px] text-slate-500 mt-0.5">
                            CD {p.pcdTerm?.cashDiscountPct}% · Promo {p.pcdTerm?.promoSupportPct}%
                          </span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <div className="font-bold text-slate-900">₹{ec.effectiveSchemeLandedRate.toFixed(2)}</div>
                        <div className="text-[10px] text-slate-400">
                          Incl GST: ₹{ec.invoiceRateInclGst.toFixed(2)} ({ec.gstPct}%)
                        </div>
                      </td>
                      <td className="py-3 px-3 text-right font-semibold tabular-nums">{p.pcdTerm?.moqUnits ?? 100}</td>
                      <td className="py-3 px-3 text-right tabular-nums">
                        <span
                          className={`font-bold ${
                            !ec.hierarchyValid
                              ? "text-rose-600"
                              : (ec.companyMarginPct ?? 0) >= 20
                              ? "text-emerald-700"
                              : "text-amber-700"
                          }`}
                        >
                          {ec.companyMarginPct !== null ? `${ec.companyMarginPct}%` : "—"}
                        </span>
                        {!ec.hierarchyValid && (
                          <span className="block text-[9px] text-rose-600 font-semibold">Check Floor</span>
                        )}
                      </td>
                      <td className="py-3 px-3 text-right font-semibold text-indigo-700 tabular-nums">
                        {ec.franchiseeMarginVsPtrPct !== null ? `${ec.franchiseeMarginVsPtrPct}% vs PTR` : "—"}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <DownloadFormatDropdown
                            buttonLabel="Dossier"
                            compact
                            scopeNote={`Exclusive PCD Dossier for ${p.name} (${p.sku})`}
                            onExcel={() => downloadSinglePcdExcel({ product: p, dispatches: overview?.dispatches ?? [] })}
                            onCsv={() => downloadSinglePcdCsv({ product: p, dispatches: overview?.dispatches ?? [] })}
                            onHtml={() => downloadSinglePcdHtml({ product: p, dispatches: overview?.dispatches ?? [] })}
                            onPdf={() => printSinglePcdPdf({ product: p, dispatches: overview?.dispatches ?? [] })}
                            onJson={() => downloadSinglePcdJson({ product: p, dispatches: overview?.dispatches ?? [] })}
                          />
                          {onEditProduct && (
                            <button
                              type="button"
                              onClick={() => onEditProduct(p)}
                              className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                              title="Edit PCD Stock & Product Details"
                            >
                              <Edit2 size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => openEditTerm(p)}
                            className="px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-indigo-100 text-slate-700 hover:text-indigo-800 text-[11px] font-bold cursor-pointer"
                          >
                            Configure PCD
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                }))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Sub-View 2: Monopoly Partners & DMS Legal Compliance */}
      {subView === "AGREEMENTS" && (
        <div className="space-y-4">
          <div className="flex justify-between items-center">
            <div>
              <h3 className="text-sm font-bold text-slate-900">PCD Franchise Partners &amp; Monopoly Territory Locks</h3>
              <p className="text-xs text-slate-500">
                Prevents duplicate district monopoly allocation and tracks 6-point statutory DMS legal compliance.
              </p>
            </div>
            <button
              type="button"
              onClick={openNewAgreement}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer"
            >
              <Plus size={14} /> New PCD Agreement
            </button>
          </div>

          {filteredAgreements.length === 0 ? (
            <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center space-y-2">
              <Scale size={28} className="mx-auto text-slate-300" />
              <p className="text-sm font-semibold text-slate-600">No PCD Franchise Agreements configured yet.</p>
              <p className="text-xs text-slate-400">
                Create an agreement linking a Distributor &amp; Monopoly Territory, then upload/verify legal docs in DMS.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredAgreements.map((ag) => (
                <div key={ag.id} className="bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded">
                          {ag.agreementNo}
                        </span>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">
                          {ag.modelType.replace(/_/g, " ")}
                        </span>
                      </div>
                      <h4 className="text-base font-bold text-slate-900 mt-1.5 flex items-center gap-1.5">
                        <Building2 size={15} className="text-slate-400" /> {ag.distributorName}
                      </h4>
                      <p className="text-xs text-slate-500">
                        Territory: <strong>{ag.territoryName}</strong> · District Lock: <strong>{ag.districtScope}</strong>
                      </p>
                    </div>

                    <span
                      className={`text-[10px] font-bold px-2.5 py-1 rounded-full border shrink-0 ${
                        ag.legalReadiness.isCompliant
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                          : ag.status === "HOLD_EXPIRED_DOCS"
                          ? "bg-rose-50 text-rose-700 border-rose-200"
                          : "bg-amber-50 text-amber-800 border-amber-200"
                      }`}
                    >
                      {ag.status.replace(/_/g, " ")}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2 text-xs bg-slate-50 rounded-xl p-3 border border-slate-100">
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Monthly Target</span>
                      <span className="font-bold text-slate-900">{currency(ag.minimumMonthlyTarget)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Security Deposit</span>
                      <span className="font-bold text-slate-900">{currency(ag.securityDepositAmount)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-400 uppercase block">Term &amp; Credit</span>
                      <span className="font-bold text-slate-900">{ag.creditDays}d · {ag.endDate}</span>
                    </div>
                  </div>

                  {/* Legal Readiness Bar */}
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-700 flex items-center gap-1">
                        <ClipboardCheck size={13} className="text-indigo-600" />
                        DMS Legal Checklist: {ag.legalReadiness.score}/{ag.legalReadiness.maxScore} Verified
                      </span>
                      <span className="font-bold text-slate-500">{ag.legalReadiness.readinessPct}%</span>
                    </div>
                    <div className="h-2 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className={`h-full transition-all ${
                          ag.legalReadiness.isCompliant ? "bg-emerald-500" : "bg-amber-500"
                        }`}
                        style={{ width: `${ag.legalReadiness.readinessPct}%` }}
                      />
                    </div>
                    {ag.legalReadiness.blockers.length > 0 && (
                      <p className="text-[11px] text-rose-600 font-medium">
                        Action Needed: {ag.legalReadiness.blockers[0]}
                        {ag.legalReadiness.blockers.length > 1 ? ` (+${ag.legalReadiness.blockers.length - 1} more)` : ""}
                      </p>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setLegalAgreement(ag);
                          const firstMissing = ag.legalReadiness.missingDocTypes[0] || "FRANCHISE_AGREEMENT";
                          setUploadDocType(firstMissing);
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                      >
                        <ShieldCheck size={12} /> Manage Legal Docs (DMS)
                      </button>
                      <button
                        type="button"
                        onClick={() => openDraftAgreement(ag)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-50 hover:bg-indigo-100 text-indigo-800 border border-indigo-200 text-xs font-bold cursor-pointer"
                      >
                        <FileCode2 size={12} /> Draft Legal Agreement
                      </button>
                    </div>
                    <button
                      type="button"
                      onClick={() => openEditAgreement(ag)}
                      className="text-xs font-bold text-slate-500 hover:text-slate-900 cursor-pointer"
                    >
                      Edit Terms
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Sub-View 3: PCD Dispatch & Complete Tax Invoice Provisioning */}
      {subView === "DISPATCH" && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <form onSubmit={submitDispatch} className="lg:col-span-7 bg-white rounded-2xl border border-slate-200 p-5 space-y-4 shadow-2xs">
            <div>
              <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <Truck size={16} className="text-indigo-600" /> Issue PCD Primary Dispatch
              </h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Validates 6-point DMS Legal Compliance &amp; Warehouse stock and records complete 16-column GST Tax Invoice metadata.
              </p>
            </div>

            <div>
              <label className="block text-[11px] font-bold uppercase text-slate-500 mb-1">
                PCD Partner Agreement *
              </label>
              <select
                required
                value={dispatchAgreementId}
                onChange={(e) => setDispatchAgreementId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs font-semibold text-slate-900 bg-white"
              >
                <option value="">Select PCD Partner Agreement…</option>
                {(overview?.agreements ?? []).map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.agreementNo} — {a.distributorName} ({a.territoryName}) [{a.legalReadiness.score}/{a.legalReadiness.maxScore} DMS]
                  </option>
                ))}
              </select>
            </div>

            {selectedDispatchAgreement && (
              <div
                className={`rounded-xl p-3 text-xs border space-y-1.5 ${
                  selectedDispatchAgreement.legalReadiness.isCompliant
                    ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                    : "bg-rose-50 border-rose-200 text-rose-800"
                }`}
              >
                <div className="flex items-center justify-between font-bold">
                  <span className="flex items-center gap-1.5">
                    {selectedDispatchAgreement.legalReadiness.isCompliant ? (
                      <ShieldCheck size={14} />
                    ) : (
                      <AlertTriangle size={14} />
                    )}
                    DMS Legal Gate:{" "}
                    {selectedDispatchAgreement.legalReadiness.isCompliant
                      ? "CLEARED FOR DISPATCH"
                      : `COMPLIANCE HOLD (${selectedDispatchAgreement.legalReadiness.score}/${selectedDispatchAgreement.legalReadiness.maxScore})`}
                  </span>
                  <button
                    type="button"
                    onClick={() => setLegalAgreement(selectedDispatchAgreement)}
                    className="underline font-bold cursor-pointer"
                  >
                    Open Checklist
                  </button>
                </div>
                {!selectedDispatchAgreement.legalReadiness.isCompliant && (
                  <>
                    <ul className="list-disc pl-4 text-[11px] space-y-0.5">
                      {selectedDispatchAgreement.legalReadiness.blockers.slice(0, 4).map((b) => (
                        <li key={b}>{b}</li>
                      ))}
                    </ul>
                    <div className="pt-1">
                      <label className="block text-[10px] font-bold uppercase mb-1">
                        Admin Legal Override Reason (required &gt;= 10 chars if dispatching under hold):
                      </label>
                      <input
                        type="text"
                        value={dispatchOverrideReason}
                        onChange={(e) => setDispatchOverrideReason(e.target.value)}
                        placeholder="e.g. Original DL renewal receipt verified on file, awaiting courier"
                        className="w-full bg-white border border-rose-300 rounded-lg px-2.5 py-1.5 text-xs text-slate-900"
                      />
                    </div>
                  </>
                )}
              </div>
            )}

            {/* Full Invoice Header, LR, Transport, Weight, E-Way Bill & IRN Provisioning */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2 text-[11px]">
              <div className="font-bold uppercase tracking-wider text-slate-500">
                Invoice Metadata, Dispatch Logistics, E-Way Bill &amp; IRN
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <select
                  value={dispatchHeader.invoiceType}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, invoiceType: e.target.value })}
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white font-semibold"
                >
                  <option value="GST INVOICE">GST INVOICE</option>
                  <option value="PROFORMA">PROFORMA</option>
                  <option value="CREDIT NOTE">CREDIT NOTE</option>
                </select>
                <select
                  value={dispatchHeader.paymentTermsType}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, paymentTermsType: e.target.value })}
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white font-semibold"
                >
                  <option value="CREDIT">CREDIT</option>
                  <option value="CASH">CASH</option>
                </select>
                <input
                  type="date"
                  value={dispatchHeader.invoiceDate}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, invoiceDate: e.target.value })}
                  title="Invoice Date"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="date"
                  value={dispatchHeader.dueDate}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, dueDate: e.target.value })}
                  title="Due Date"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.orderNo}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, orderNo: e.target.value })}
                  placeholder="Order No"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.lrNo}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, lrNo: e.target.value })}
                  placeholder="L.R. No"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="date"
                  value={dispatchHeader.lrDate}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, lrDate: e.target.value })}
                  title="L.R. Date"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="number"
                  min={0}
                  value={dispatchHeader.cases}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, cases: e.target.value })}
                  placeholder="Cases"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.transport}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, transport: e.target.value })}
                  placeholder="Transport"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.weight}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, weight: e.target.value })}
                  placeholder="Weight"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.eWayBillNo}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, eWayBillNo: e.target.value })}
                  placeholder="E-Way Bill No"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.deliveryAt}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, deliveryAt: e.target.value })}
                  placeholder="Delivery At"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.ackNo}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, ackNo: e.target.value })}
                  placeholder="NIC ACK No"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="text"
                  value={dispatchHeader.irnNo}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, irnNo: e.target.value })}
                  placeholder="IRN No"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white font-mono"
                />
                <input
                  type="number"
                  step="0.01"
                  value={dispatchHeader.crDrNoteAmount}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, crDrNoteAmount: e.target.value })}
                  placeholder="Cr/Dr Note (+/-)"
                  title="CR/DR Note Amount"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
                <input
                  type="number"
                  step="0.01"
                  value={dispatchHeader.explicitRoundOff}
                  onChange={(e) => setDispatchHeader({ ...dispatchHeader, explicitRoundOff: e.target.value })}
                  placeholder="Round Off (Auto)"
                  title="Round Off Override"
                  className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white"
                />
              </div>
              <input
                type="text"
                value={dispatchHeader.specialNote}
                onChange={(e) => setDispatchHeader({ ...dispatchHeader, specialNote: e.target.value })}
                placeholder="Statutory Note (e.g. MRP revised as per reduced GST slab...)"
                className="w-full border border-slate-200 rounded-lg px-2.5 py-1.5 bg-white"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase text-slate-500">Dispatch Line Items (All 16 Invoice Columns)</span>
                <button
                  type="button"
                  onClick={() =>
                    setDispatchLines((p) => [
                      ...p,
                      {
                        productId: "",
                        quantity: 100,
                        freeQty: 10,
                        pcdRateOverride: "",
                        hsnCode: "",
                        packSize: "",
                        batchNo: "",
                        manufacturerName: "",
                        expRaw: "",
                        oldMrp: "",
                        mrp: "",
                        discountPct: "0",
                        gstPct: "",
                      },
                    ])
                  }
                  className="text-xs font-bold text-indigo-600 hover:underline cursor-pointer"
                >
                  + Add Line
                </button>
              </div>
              {dispatchLines.map((line, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-2.5 space-y-2">
                  <div className="grid grid-cols-12 gap-2 items-center">
                    <SearchableSelect
                      value={line.productId}
                      onChange={(e) => {
                        const prod = (overview?.products ?? []).find((pr) => pr.id === e.target.value);
                        setDispatchLines((prev) =>
                          prev.map((x, i) =>
                            i === idx
                              ? {
                                  ...x,
                                  productId: e.target.value,
                                  hsnCode: x.hsnCode || prod?.hsnCode || "",
                                  packSize: x.packSize || prod?.packSize || "",
                                  batchNo: x.batchNo || prod?.currentBatchNo || "",
                                  mrp: x.mrp || (prod?.mrp ? String(prod.mrp) : ""),
                                  gstPct: x.gstPct || String(prod?.gstPct ?? 5),
                                }
                              : x
                          )
                        );
                      }}
                      placeholder="Select Medicine…"
                      searchPlaceholder="Search PCD medicine, SKU, pack…"
                      className="col-span-6"
                      buttonClassName="text-xs font-semibold py-2"
                    >
                      <option value="">Select Medicine…</option>
                      {(overview?.products ?? []).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.name} — SKU {p.sku} (Stock: {p.stockQty} · ₹{p.economics.netAfterCdRate})
                        </option>
                      ))}
                    </SearchableSelect>
                    <input
                      type="number"
                      min={1}
                      value={line.quantity}
                      onChange={(e) =>
                        setDispatchLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, quantity: Number(e.target.value) || 0 } : x))
                        )
                      }
                      placeholder="Qty"
                      className="col-span-2 border border-slate-200 rounded-xl px-2 py-2 text-xs bg-white"
                    />
                    <input
                      type="number"
                      min={0}
                      value={line.freeQty}
                      onChange={(e) =>
                        setDispatchLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, freeQty: Number(e.target.value) || 0 } : x))
                        )
                      }
                      placeholder="Free"
                      className="col-span-2 border border-slate-200 rounded-xl px-2 py-2 text-xs bg-white"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={line.pcdRateOverride}
                      onChange={(e) =>
                        setDispatchLines((prev) =>
                          prev.map((x, i) => (i === idx ? { ...x, pcdRateOverride: e.target.value } : x))
                        )
                      }
                      placeholder="Rate"
                      className="col-span-1 border border-slate-200 rounded-xl px-1.5 py-2 text-xs bg-white"
                    />
                    <button
                      type="button"
                      onClick={() => setDispatchLines((prev) => prev.filter((_, i) => i !== idx))}
                      className="col-span-1 text-slate-400 hover:text-rose-600 flex justify-center"
                    >
                      <X size={14} />
                    </button>
                  </div>

                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1.5 text-[10px]">
                    <input
                      type="text"
                      value={line.hsnCode}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, hsnCode: e.target.value } : x)))
                      }
                      placeholder="HSN"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={line.packSize}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, packSize: e.target.value } : x)))
                      }
                      placeholder="Pack"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white"
                    />
                    <input
                      type="text"
                      value={line.batchNo}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, batchNo: e.target.value } : x)))
                      }
                      placeholder="Batch"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white font-mono"
                    />
                    <input
                      type="text"
                      value={line.manufacturerName}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, manufacturerName: e.target.value } : x)))
                      }
                      placeholder="Mfg"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white"
                    />
                    <input
                      type="text"
                      value={line.expRaw}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, expRaw: e.target.value } : x)))
                      }
                      placeholder="Exp MM/YY"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white font-mono"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={line.oldMrp}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, oldMrp: e.target.value } : x)))
                      }
                      placeholder="Old MRP"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={line.mrp}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, mrp: e.target.value } : x)))
                      }
                      placeholder="New MRP"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white"
                    />
                    <input
                      type="number"
                      step="0.01"
                      value={line.discountPct}
                      onChange={(e) =>
                        setDispatchLines((prev) => prev.map((x, i) => (i === idx ? { ...x, discountPct: e.target.value } : x)))
                      }
                      placeholder="Dis%"
                      className="border border-slate-200 rounded-lg px-1.5 py-1 bg-white"
                    />
                  </div>
                </div>
              ))}
            </div>

            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={dispatchDeductStock}
                onChange={(e) => setDispatchDeductStock(e.target.checked)}
              />
              Deduct dispatched units from Central Warehouse Stock (`PCD_DISPATCH`)
            </label>

            <input
              type="text"
              value={dispatchNotes}
              onChange={(e) => setDispatchNotes(e.target.value)}
              placeholder="Dispatch LR / transport note (optional)"
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-xs"
            />

            <button
              type="submit"
              disabled={dispatching}
              className="w-full py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {dispatching ? "Processing Dispatch..." : "Verify Legal Gate & Issue PCD Dispatch"}
            </button>
          </form>

          {/* Recent Dispatches Register */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200 p-5 shadow-2xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">Recent PCD Primary Dispatches</h3>
              <button type="button" onClick={loadPcd} className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-1">
                <RefreshCw size={12} /> Refresh
              </button>
            </div>
            {(overview?.dispatches ?? []).length === 0 ? (
              <p className="text-xs text-slate-400 py-10 text-center">No PCD dispatches issued yet.</p>
            ) : (
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {overview!.dispatches.map((d) => (
                  <div key={d.id} className="rounded-xl border border-slate-200 p-3 text-xs space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-mono font-bold text-indigo-700">{d.dispatchNo}</span>
                      <span className="font-bold text-slate-900">{currencyExact(d.grandTotal)}</span>
                    </div>
                    <div className="flex items-center justify-between text-slate-600">
                      <span>{d.distributorName} ({d.agreementNo})</span>
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                          d.legalClearancePass
                            ? "bg-emerald-50 text-emerald-700"
                            : "bg-amber-50 text-amber-800"
                        }`}
                      >
                        {d.legalClearancePass ? "DMS Cleared" : "Admin Legal Override"}
                      </span>
                    </div>
                    <div className="text-[10px] text-slate-500">
                      {d.taxSplit || "IGST"} · {d.totalItems ?? (d.itemsJson?.length || 0)} Items · {d.lrNo ? `LR ${d.lrNo}` : "No LR"} {d.eWayBillNo ? `· EWB ${d.eWayBillNo}` : ""}
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[10px] text-slate-400">
                        {new Date(d.createdAt).toLocaleDateString("en-IN")} · {d.deductedStock ? "Stock Deducted" : "Proforma"}
                      </span>
                      <button
                        type="button"
                        onClick={() => openDispatchInvoiceSlip(d)}
                        className="px-2.5 py-1 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[10px] font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer size={11} /> GST Invoice Slip
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          </div>
        </div>
      )}

      {/* Modal: Edit Product PCD Commercial Terms */}
      {editingProd && (() => {
        const modalStrips = editingProd.stripsPerPack ?? parseStripsPerPack(editingProd.packSize);
        return (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setEditingProd(null)}>
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-slate-900">Configure PCD Rate — {editingProd.name}</h3>
                <p className="text-[11px] text-slate-500">
                  Cost: ₹{editingProd.purchaseRate.toFixed(2)} · PTR: ₹{editingProd.ptr.toFixed(2)} · MRP: ₹{editingProd.mrp.toFixed(2)}
                  {modalStrips > 1 ? ` · Per Strip (${editingProd.packSize} = ${modalStrips} strips/box)` : ""}
                </p>
              </div>
              <button type="button" onClick={() => setEditingProd(null)} className="text-slate-400 hover:text-slate-700">
                <X size={16} />
              </button>
            </div>

            {modalStrips > 1 && (
              <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-2.5 text-[11px] flex items-center gap-2">
                <div className="flex-1">
                  <span className="font-bold text-indigo-900 block">Box Rate ÷ {modalStrips} Strips Calculator</span>
                  <input
                    type="number"
                    step="0.01"
                    placeholder={`e.g. Box rate (₹${(Number(termForm.pcdRate || 0) * modalStrips).toFixed(2)})`}
                    value={boxRateHelper}
                    onChange={(e) => setBoxRateHelper(e.target.value)}
                    className="mt-1 w-full border border-indigo-200 bg-white rounded-lg px-2 py-1 text-xs"
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const boxVal = Number(boxRateHelper);
                    if (boxVal > 0) {
                      setTermForm((prev) => ({ ...prev, pcdRate: (boxVal / modalStrips).toFixed(2) }));
                    }
                  }}
                  className="px-2.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-bold shrink-0 cursor-pointer"
                >
                  Apply ÷ {modalStrips}
                </button>
              </div>
            )}

            <form onSubmit={saveProductTerm} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">
                    PCD Billing Rate (₹{modalStrips > 1 ? "/Strip" : ""}) *
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    required
                    value={termForm.pcdRate}
                    onChange={(e) => setTermForm({ ...termForm, pcdRate: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">MOQ (Strips / Units)</label>
                  <input
                    type="number"
                    min={1}
                    value={termForm.moqUnits}
                    onChange={(e) => setTermForm({ ...termForm, moqUnits: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Free Scheme (e.g. 10+1)</label>
                  <input
                    type="text"
                    value={termForm.defaultSchemeText}
                    onChange={(e) => setTermForm({ ...termForm, defaultSchemeText: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Cash Discount %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={termForm.cashDiscountPct}
                    onChange={(e) => setTermForm({ ...termForm, cashDiscountPct: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Promo Support %</label>
                  <input
                    type="number"
                    step="0.1"
                    value={termForm.promoSupportPct}
                    onChange={(e) => setTermForm({ ...termForm, promoSupportPct: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div className="flex items-end pb-2">
                  <label className="inline-flex items-center gap-2 font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={termForm.isMonopolyEligible}
                      onChange={(e) => setTermForm({ ...termForm, isMonopolyEligible: e.target.checked })}
                    />
                    Monopoly Eligible
                  </label>
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Promotional Inputs Kit</label>
                <input
                  type="text"
                  value={termForm.promotionalKitItems}
                  onChange={(e) => setTermForm({ ...termForm, promotionalKitItems: e.target.value })}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setEditingProd(null)} className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button type="submit" disabled={savingTerm} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-500">
                  {savingTerm ? "Saving..." : "Save PCD Terms"}
                </button>
              </div>
            </form>
          </div>
        </div>
        );
      })()}

      {/* Modal: Create / Edit PCD Franchise Agreement */}
      {showAgModal && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={() => setShowAgModal(false)}>
          <div className="bg-white rounded-2xl max-w-lg w-full max-h-[90vh] overflow-y-auto p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-sm font-bold text-slate-900">
                {editingAgId ? "Edit PCD Franchise Agreement" : "Create PCD Franchise Agreement"}
              </h3>
              <button type="button" onClick={() => setShowAgModal(false)} className="text-slate-400 hover:text-slate-700">
                <X size={16} />
              </button>
            </div>

            <form onSubmit={saveAgreement} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Distributor / Partner *</label>
                  <select
                    required
                    value={agForm.distributorId}
                    onChange={(e) => {
                      const chosen = overview?.distributors.find((d) => d.id === e.target.value);
                      setAgForm({
                        ...agForm,
                        distributorId: e.target.value,
                        territoryId: chosen?.territoryId || agForm.territoryId,
                        districtScope: agForm.districtScope || chosen?.territoryName || "",
                      });
                    }}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  >
                    <option value="">Select Distributor…</option>
                    {(overview?.distributors ?? []).map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Allocated Territory *</label>
                  <select
                    required
                    value={agForm.territoryId}
                    onChange={(e) => setAgForm({ ...agForm, territoryId: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  >
                    <option value="">Select Territory…</option>
                    {(overview?.territories ?? []).map((t) => (
                      <option key={t.id} value={t.id}>{t.name}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">District / HQ Lock Scope *</label>
                  <input
                    required
                    type="text"
                    value={agForm.districtScope}
                    onChange={(e) => setAgForm({ ...agForm, districtScope: e.target.value })}
                    placeholder="e.g. Ranga Reddy & Medchal"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Franchise Model Type</label>
                  <select
                    value={agForm.modelType}
                    onChange={(e) => setAgForm({ ...agForm, modelType: e.target.value as PcdModelTypeValue })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  >
                    <option value="MONOPOLY_DISTRICT">MONOPOLY DISTRICT</option>
                    <option value="NON_EXCLUSIVE">NON EXCLUSIVE</option>
                    <option value="CO_MARKETING">CO MARKETING</option>
                    <option value="INSTITUTIONAL">INSTITUTIONAL</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Monthly Target (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={agForm.minimumMonthlyTarget}
                    onChange={(e) => setAgForm({ ...agForm, minimumMonthlyTarget: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Security Deposit (₹)</label>
                  <input
                    type="number"
                    min={0}
                    value={agForm.securityDepositAmount}
                    onChange={(e) => setAgForm({ ...agForm, securityDepositAmount: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Credit Days</label>
                  <input
                    type="number"
                    min={0}
                    max={180}
                    value={agForm.creditDays}
                    onChange={(e) => setAgForm({ ...agForm, creditDays: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Start Date</label>
                  <input
                    type="date"
                    required
                    value={agForm.startDate}
                    onChange={(e) => setAgForm({ ...agForm, startDate: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">End Date</label>
                  <input
                    type="date"
                    required
                    value={agForm.endDate}
                    onChange={(e) => setAgForm({ ...agForm, endDate: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                  />
                </div>
                <div>
                  <label className="font-bold text-slate-600 block mb-1">Legal Jurisdiction</label>
                  <input
                    type="text"
                    value={agForm.jurisdictionCity}
                    onChange={(e) => setAgForm({ ...agForm, jurisdictionCity: e.target.value })}
                    className="w-full border border-slate-200 rounded-xl px-2.5 py-2"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-slate-600 block mb-1">Security Deposit Cheque / Ref</label>
                <input
                  type="text"
                  value={agForm.securityDepositRef}
                  onChange={(e) => setAgForm({ ...agForm, securityDepositRef: e.target.value })}
                  placeholder="Cheque No / NEFT UTR / BG Reference"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2"
                />
              </div>

              <div className="flex flex-wrap gap-4 pt-1">
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agForm.lockMonopolyConflict}
                    onChange={(e) => setAgForm({ ...agForm, lockMonopolyConflict: e.target.checked })}
                  />
                  Enforce Exclusive Monopoly Lock
                </label>
                <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agForm.arbitrationClause}
                    onChange={(e) => setAgForm({ ...agForm, arbitrationClause: e.target.checked })}
                  />
                  Include Arbitration Clause
                </label>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowAgModal(false)} className="px-4 py-2 rounded-xl text-slate-600 hover:bg-slate-100">
                  Cancel
                </button>
                <button type="submit" disabled={savingAg} className="px-4 py-2 rounded-xl bg-indigo-600 text-white font-bold hover:bg-indigo-500">
                  {savingAg ? "Saving..." : "Save Agreement"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Drawer: DMS Legal Checklist & Upload */}
      {legalAgreement && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex justify-end" onClick={() => setLegalAgreement(null)}>
          <div className="w-full max-w-2xl bg-white h-full shadow-2xl border-l border-slate-200 flex flex-col" onClick={(e) => e.stopPropagation()}>
            <div className="bg-slate-900 text-white px-5 py-4 flex items-start justify-between gap-3 shrink-0">
              <div>
                <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-300">
                  DMS Legal &amp; Statutory Compliance Vault
                </div>
                <h3 className="text-base font-bold mt-0.5">
                  {legalAgreement.distributorName} ({legalAgreement.agreementNo})
                </h3>
                <p className="text-xs text-slate-300">
                  Readiness: {legalAgreement.legalReadiness.score}/{legalAgreement.legalReadiness.maxScore} Mandatory Docs Verified
                </p>
              </div>
              <button type="button" onClick={() => setLegalAgreement(null)} className="p-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-white/10">
                <X size={18} />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              {/* 6-Point Checklist */}
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Mandatory Statutory &amp; Contractual Checklist
                </h4>
                {legalAgreement.legalReadiness.checklist.map((item) => (
                  <div
                    key={item.docType}
                    className={`rounded-xl border p-3 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                      item.verified && !item.expired
                        ? "bg-emerald-50/50 border-emerald-200"
                        : item.expired
                        ? "bg-rose-50 border-rose-200"
                        : "bg-slate-50 border-slate-200"
                    }`}
                  >
                    <div>
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        {item.verified && !item.expired ? (
                          <CheckCircle2 size={14} className="text-emerald-600" />
                        ) : (
                          <AlertTriangle size={14} className={item.expired ? "text-rose-600" : "text-amber-600"} />
                        )}
                        <span>{item.label}</span>
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {item.present
                          ? `${item.title || "Uploaded"}${item.referenceNumber ? ` · Ref: ${item.referenceNumber}` : ""}${item.expiryDate ? ` · Exp: ${item.expiryDate}` : ""}`
                          : "Not uploaded in DMS yet"}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {item.docId && (
                        <button
                          type="button"
                          onClick={() => toggleLegalDocVerified(item.docId!, item.verified)}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                            item.verified
                              ? "bg-emerald-600 text-white"
                              : "bg-amber-600 text-white hover:bg-amber-500"
                          }`}
                        >
                          {item.verified ? "Verified ✓" : "Verify Legal"}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setUploadDocType(item.docType)}
                        className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        {item.present ? "Replace" : "Upload"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Upload Directly to DMS Legal Vault */}
              <form onSubmit={uploadLegalDocToDms} className="rounded-2xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3 text-xs">
                <h4 className="font-bold text-indigo-950 flex items-center gap-1.5">
                  <Upload size={14} className="text-indigo-600" /> Upload &amp; Lock Statutory Document in DMS
                </h4>
                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Legal Doc Type</label>
                    <select
                      value={uploadDocType}
                      onChange={(e) => setUploadDocType(e.target.value as PcdLegalDocTypeValue)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 bg-white"
                    >
                      {Object.entries(PCD_LEGAL_DOC_LABELS).map(([k, lbl]) => (
                        <option key={k} value={k}>{lbl}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">License / GSTIN / Ref No.</label>
                    <input
                      type="text"
                      value={uploadRefNo}
                      onChange={(e) => setUploadRefNo(e.target.value)}
                      placeholder="e.g. DL-20B-2026-411"
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Document Title</label>
                    <input
                      type="text"
                      value={uploadTitle}
                      onChange={(e) => setUploadTitle(e.target.value)}
                      placeholder={`${PCD_LEGAL_DOC_LABELS[uploadDocType]}`}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 bg-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-600 block mb-1">Expiry Date (for Licenses)</label>
                    <input
                      type="date"
                      value={uploadExpiry}
                      onChange={(e) => setUploadExpiry(e.target.value)}
                      className="w-full border border-slate-200 rounded-xl px-2.5 py-2 bg-white"
                    />
                  </div>
                </div>
                <div>
                  <input
                    type="file"
                    required
                    onChange={(e) => setUploadFile(e.target.files?.[0] ?? null)}
                    className="block w-full text-xs text-slate-600"
                  />
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={uploadStampPaid} onChange={(e) => setUploadStampPaid(e.target.checked)} />
                    Stamp Duty / Execution Verified
                  </label>
                  <label className="inline-flex items-center gap-1.5 font-semibold text-slate-700 cursor-pointer">
                    <input type="checkbox" checked={uploadVerified} onChange={(e) => setUploadVerified(e.target.checked)} />
                    Approve Legal Compliance Now
                  </label>
                </div>
                <button
                  type="submit"
                  disabled={uploadingLegal || !uploadFile}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-bold cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                >
                  <Lock size={13} /> {uploadingLegal ? "Uploading..." : "Upload & Bind to Agreement"}
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Printable Legal Agreement Draft Preview Modal */}
      {draftHtml && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setDraftHtml(null)}>
          <div className="bg-white rounded-2xl w-full max-w-4xl h-[88vh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2 text-sm font-bold">
                <FileText size={16} className="text-emerald-400" />
                <span>{draftTitle}</span>
              </div>
              <button type="button" onClick={() => setDraftHtml(null)} className="text-slate-300 hover:text-white">
                <X size={18} />
              </button>
            </div>
            <iframe title={draftTitle} srcDoc={draftHtml} className="w-full flex-1 border-0 bg-white" />
          </div>
        </div>
      )}

      {/* Printable Full 16-Column PCD Tax Invoice Slip Modal */}
      {dispatchSlipHtml && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4" onClick={() => setDispatchSlipHtml(null)}>
          <div className="bg-white rounded-2xl w-full max-w-5xl h-[90vh] flex flex-col overflow-hidden shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between bg-slate-900 text-white">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Printer size={16} className="text-emerald-400" />
                <span>{dispatchSlipTitle}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const w = window.open("", "_blank");
                    if (w) {
                      w.document.open();
                      w.document.write(dispatchSlipHtml);
                      w.document.close();
                      setTimeout(() => w.print(), 300);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold flex items-center gap-1 cursor-pointer"
                >
                  <Printer size={13} /> Print / Save PDF
                </button>
                <button type="button" onClick={() => setDispatchSlipHtml(null)} className="text-slate-300 hover:text-white">
                  <X size={18} />
                </button>
              </div>
            </div>
            <iframe title={dispatchSlipTitle} srcDoc={dispatchSlipHtml} className="w-full flex-1 border-0 bg-white" />
          </div>
        </div>
      )}
    </div>
  );
}
