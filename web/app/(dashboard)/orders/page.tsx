"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import {
  ShoppingCart,
  PackageCheck,
  Truck,
  CheckCircle,
  Plus,
  X,
  Trash2,
  Printer,
  Receipt,
  History,
  Search,
  Store,
  Check,
  MapPin,
  Stethoscope,
  Calendar,
  CalendarDays,
  Users,
  Layers,
  Sparkles,
  RefreshCw,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileCheck,
  AlertCircle,
  Clock,
  ArrowUpRight,
  SlidersHorizontal,
  BarChart3,
  FileSpreadsheet,
  Wallet,
  Eye,
  ShieldAlert,
  Share2,
  Scale,
} from "lucide-react";
import { sendInvoiceOnWhatsApp } from "@/lib/send-invoice-whatsapp";
import { apiClient } from "@/lib/api-client";
import { SearchableSelect } from "@/components/searchable-select";
import { EditInvoiceModal } from "@/components/edit-invoice-modal";
import { PrescribedDoctorPicker, type PrescribedDoctorOption } from "@/components/prescribed-doctor-picker";
import { OrderInvoiceDrawer } from "@/components/orders/order-invoice-drawer";
import { CollectPaymentModal } from "@/components/orders/collect-payment-modal";
import { InvoicingCharts } from "@/components/orders/invoicing-charts";
import { downloadOrdersInvoicingExcel } from "@/lib/orders-excel-export";
import { getMrInvoiceEditWindow } from "@/lib/invoice-edit-window";
import {
  mrpDiscountPct,
  PTR_DISCOUNT_PCT,
  rateFromMrpDiscount,
  type InvoicePricingMode,
} from "@/lib/gst";

// ─── Types ─────────────────────────────────────────────────────────────────────
interface OrderItem {
  id: string;
  quantity: number;
  freeQty?: number;
  price: string;
  discountPct?: string | number | null;
  gstPct?: string | number | null;
  batchNo?: string | null;
  expDate?: string | null;
  packSize?: string | null;
  mrp?: string | number | null;
  hsnCode?: string | null;
  product: { id: string; name: string; sku: string };
}

interface Order {
  id: string;
  status: "PENDING" | "CONFIRMED" | "SHIPPED" | "DELIVERED" | "CANCELLED";
  billingScope?: "COMPANY" | "PCD" | "MIXED";
  createdAt: string;
  chemist: {
    id: string;
    name: string;
    address?: string | null;
    subArea?: string | null;
    beatName?: string | null;
    territory?: { id: string; name: string } | null;
  } | null;
  doctor?: {
    id: string;
    fullName: string;
    primarySpecialty?: string | null;
  } | null;
  employee?: {
    id: string;
    firstName: string;
    lastName: string;
  } | null;
  distributor: { id: string; name: string } | null;
  items: OrderItem[];
  invoice: { id?: string; invoiceNo: string; amount: string; grandTotal?: string | null; paid: boolean } | null;
  chemistOutstanding: number | null;
}

interface Entity {
  id: string;
  name: string;
  billingName?: string | null;
  address?: string | null;
  territoryId?: string | null;
  territoryName?: string | null;
  mobile?: string | null;
  contactPerson?: string | null;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  inventoryScope?: "COMPANY" | "PCD";
  pcdRate?: string | number | null;
  price: string;
  ptr: string | null;
  mrp: string | null;
  gstPct?: string | number | null;
  packSize?: string | null;
  stockQty?: number | null;
  currentBatchNo?: string | null;
  currentExpDate?: string | null;
}

function getProductRate(product: Product): number {
  const ptrNum = product.ptr != null && product.ptr !== "" ? Number(product.ptr) : NaN;
  if (Number.isFinite(ptrNum) && ptrNum > 0) return ptrNum;
  return Number(product.price) || 0;
}

interface ActiveScheme {
  id: string;
  name: string;
  productId: string | null;
  minQuantity: number;
  discountPct: number;
}

interface ChemistCreditInfo {
  chemistId: string;
  chemistName: string;
  creditLimit: number | null;
  outstanding: number;
  availableHeadroom: number | null;
  status: "NO_LIMIT" | "OK" | "WARNING" | "BREACHED";
  unpaidInvoicesCount: number;
}

interface ProfitLineItem {
  id?: string;
  productId: string;
  productName: string;
  sku?: string;
  inventoryScope?: "COMPANY" | "PCD";
  quantity: number;
  freeQty: number;
  billedPrice: number;
  costBasis: number;
  costBasisSource: string;
  lineRevenue: number;
  lineCost: number;
  lineProfit: number;
  lineProfitPct: number | null;
}

interface InvoiceRow {
  id: string;
  orderId: string;
  invoiceNo: string;
  partyName?: string | null;
  amount: string;
  grandTotal?: string | null;
  paid: boolean;
  createdAt: string;
  order: {
    id: string;
    status: string;
    chemist: {
      id: string;
      name: string;
      address?: string | null;
      subArea?: string | null;
      beatName?: string | null;
      territoryId?: string | null;
      territory?: { id: string; name: string } | null;
    } | null;
    distributor: { id: string; name: string } | null;
    doctor?: {
      id: string;
      fullName: string;
      primarySpecialty?: string | null;
      clinicAddress?: string | null;
      registrationNo?: string | null;
    } | null;
    employee?: {
      id: string;
      firstName: string;
      lastName: string;
      role?: string | null;
      user?: { role: string } | null;
    } | null;
    items: OrderItem[];
  } | null;
  revenue: number;
  cost: number;
  profitAmount: number;
  profitPct: number | null;
  costBasisExact?: boolean;
  profitItems?: ProfitLineItem[];
  billingScope?: "COMPANY" | "PCD" | "MIXED";
  companyRevenue?: number;
  companyCost?: number;
  companyProfitAmount?: number;
  companyProfitPct?: number | null;
  pcdRevenue?: number;
  pcdCost?: number;
  pcdProfitAmount?: number;
  pcdProfitPct?: number | null;
}

interface InvoicePagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

interface InvoiceTotals {
  cost?: number;
  profitAmount: number;
  revenue: number;
  profitPct?: number | null;
  purchaseCost?: number;
  purchaseProfitAmount?: number;
  purchaseProfitPct?: number | null;
  purchaseCostComplete?: boolean;
  purchaseUnpricedUnits?: number;
  companyRevenue?: number;
  companyCost?: number;
  companyProfitAmount?: number;
  companyProfitPct?: number | null;
  companyPurchaseCost?: number;
  companyPurchaseProfitAmount?: number;
  pcdRevenue?: number;
  pcdCost?: number;
  pcdProfitAmount?: number;
  pcdProfitPct?: number | null;
  pcdPurchaseCost?: number;
  pcdPurchaseProfitAmount?: number;
}

interface InvoicesResponse {
  invoices: InvoiceRow[];
  pagination: InvoicePagination;
  totals: InvoiceTotals;
}

interface LineItem {
  productId: string;
  itemPool?: "ALL" | "COMPANY" | "PCD";
  quantity: number;
  batchNo: string;
  expDate: string;
  freeQty: number;
  discountPct: number;
  mrpDiscountPct?: number | null;
}

// ─── Formatting Helpers ────────────────────────────────────────────────────────
function currency(value: number | string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);
}

function currencyCompact(value: number | string): string {
  const num = Number(value) || 0;
  const abs = Math.abs(num);
  const sign = num < 0 ? "-" : "";
  if (abs >= 10000000) return `${sign}₹${(abs / 10000000).toFixed(2).replace(/\.00$/, "")}Cr`;
  if (abs >= 100000) return `${sign}₹${(abs / 100000).toFixed(1).replace(/\.0$/, "")}L`;
  if (abs >= 1000) return `${sign}₹${(abs / 1000).toFixed(1).replace(/\.0$/, "")}K`;
  return currency(num);
}

function profitColor(value: number): string {
  if (value < 0) return "text-red-600";
  if (value > 0) return "text-emerald-600";
  return "text-slate-500";
}

function orderValue(order: Order): number {
  return order.items.reduce((sum, i) => sum + Number(i.price) * i.quantity, 0);
}

function clampPct(n: number): number {
  if (!Number.isFinite(n)) return 0;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function decodeRole(): string | null {
  if (typeof window === "undefined") return null;
  const token = localStorage.getItem("accessToken");
  if (!token) return null;
  try {
    return JSON.parse(atob(token.split(".")[1])).role ?? null;
  } catch {
    return null;
  }
}

const STATUS_COLORS: Record<string, string> = {
  PENDING: "bg-amber-100 text-amber-800 border-amber-200",
  CONFIRMED: "bg-sky-100 text-sky-800 border-sky-200",
  SHIPPED: "bg-purple-100 text-purple-800 border-purple-200",
  DELIVERED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  CANCELLED: "bg-red-100 text-red-700 border-red-200",
};

const NEXT_STATUS: Record<string, string | null> = {
  PENDING: "CONFIRMED",
  CONFIRMED: "SHIPPED",
  SHIPPED: "DELIVERED",
  DELIVERED: null,
  CANCELLED: null,
};

const EDITABLE_STATUSES = ["PENDING", "CONFIRMED"];

// ─── Main Component ────────────────────────────────────────────────────────────
export default function OrdersDashboard() {
  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [initialChemistId, setInitialChemistId] = useState<string>("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Modals & Slide-over Inspector
  const [inspectOrderId, setInspectOrderId] = useState<string | null>(null);
  const [inspectProfitItems, setInspectProfitItems] = useState<ProfitLineItem[] | undefined>(undefined);
  const [collectTarget, setCollectTarget] = useState<{
    chemistId: string;
    chemistName: string;
    invoiceId?: string;
    invoiceNo?: string;
    suggestedAmount: number;
  } | null>(null);
  const [editOrderId, setEditOrderId] = useState<string | null>(null);
  const [deleteOrder, setDeleteOrder] = useState<Order | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [invoiceBusyId, setInvoiceBusyId] = useState<string | null>(null);
  const [editInvoiceId, setEditInvoiceId] = useState<string | null>(null);
  const [deleteInvoice, setDeleteInvoice] = useState<any | null>(null);
  const [deleteInvoiceError, setDeleteInvoiceError] = useState<string | null>(null);
  const [deletingInvoice, setDeletingInvoice] = useState(false);

  // Navigation Tabs & Pool Filter (All / Our Product / PCD)
  const [activeTab, setActiveTab] = useState<"orders" | "invoices" | "history">("orders");
  const [billingScope, setBillingScope] = useState<"ALL" | "COMPANY" | "PCD">("ALL");

  // Orders Filter, Selection & Expanded Row State
  const [orderStatusFilter, setOrderStatusFilter] = useState<string>("ALL");
  const [orderSearch, setOrderSearch] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState<Record<string, boolean>>({});
  const [bulkStatusBusy, setBulkStatusBusy] = useState(false);
  const [expandedOrderIds, setExpandedOrderIds] = useState<Record<string, boolean>>({});
  const [ordersPage, setOrdersPage] = useState(1);
  const [ordersTotal, setOrdersTotal] = useState(0);
  const [ordersTotalPages, setOrdersTotalPages] = useState(1);
  const [statusCounts, setStatusCounts] = useState({
    PENDING: 0,
    CONFIRMED: 0,
    SHIPPED: 0,
    DELIVERED: 0,
    CANCELLED: 0,
  });

  // Invoices Tab State
  const [invoices, setInvoices] = useState<InvoiceRow[]>([]);
  const [invoicesLoading, setInvoicesLoading] = useState(true);
  const [invoicePagination, setInvoicePagination] = useState<InvoicePagination | null>(null);
  const [invoiceTotals, setInvoiceTotals] = useState<InvoiceTotals | null>(null);
  const [invoicePage, setInvoicePage] = useState(1);
  const [invoiceQ, setInvoiceQ] = useState("");
  const [invoiceCustomer, setInvoiceCustomer] = useState("");
  const [invoicePaid, setInvoicePaid] = useState<"" | "true" | "false">("");
  const [invoiceOverdueOnly, setInvoiceOverdueOnly] = useState(false);
  const [invoiceFrom, setInvoiceFrom] = useState("");
  const [invoiceTo, setInvoiceTo] = useState("");
  const [expandedInvoiceIds, setExpandedInvoiceIds] = useState<Record<string, boolean>>({});
  const [selectedInvoiceOrderIds, setSelectedInvoiceOrderIds] = useState<Record<string, boolean>>({});
  const [showCharts, setShowCharts] = useState(false);
  const [excelExporting, setExcelExporting] = useState(false);

  // Invoicing Cadence, Dimensions & Batch Selection State
  const [cadence, setCadence] = useState<"ALL" | "DAILY" | "MONTHLY" | "QUARTERLY">("ALL");
  const [cadenceDate, setCadenceDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [cadenceMonth, setCadenceMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [cadenceQuarter, setCadenceQuarter] = useState("Q4");
  const [selectedTerritoryId, setSelectedTerritoryId] = useState("");
  const [selectedEmployeeId, setSelectedEmployeeId] = useState("");
  const [dimensionView, setDimensionView] = useState<"LIST" | "AREA" | "PERSON" | "TIMELINE">("LIST");
  const [reconFilter, setReconFilter] = useState<"ALL" | "MISMATCH" | "NO_DIST">("MISMATCH");
  const [invoicingSummary, setInvoicingSummary] = useState<any | null>(null);
  const [summaryLoading, setSummaryLoading] = useState(false);
  const [batchGenerating, setBatchGenerating] = useState(false);
  const [batchSuccessMsg, setBatchSuccessMsg] = useState<string | null>(null);

  // History Tab State (server-paginated & filtered)
  const [history, setHistory] = useState<any[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyPage, setHistoryPage] = useState(1);
  const [historyPagination, setHistoryPagination] = useState<{ page: number; limit: number; total: number; totalPages: number } | null>(null);
  const [historyTotals, setHistoryTotals] = useState<{ ordersAmt: number; invoicedAmt: number; collectedAmt: number }>({
    ordersAmt: 0,
    invoicedAmt: 0,
    collectedAmt: 0,
  });
  const [historyTypeFilter, setHistoryTypeFilter] = useState<"ALL" | "ORDER" | "INVOICE" | "COLLECTION">("ALL");
  const [historySearch, setHistorySearch] = useState("");

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 6000);
  };

  const load = useCallback(
    (page = ordersPage, status = orderStatusFilter, search = orderSearch, scopeOverride?: "ALL" | "COMPANY" | "PCD") => {
      setLoading(true);
      const canScopePcd = role === "ADMIN" || role === "MR";
      const effectiveScope = scopeOverride ?? (canScopePcd ? billingScope : "COMPANY");
      const params: Record<string, any> = { page, limit: 20 };
      if (status && status !== "ALL") params.status = status;
      if (search.trim()) params.search = search.trim();
      if (selectedTerritoryId) params.territoryId = selectedTerritoryId;
      if (selectedEmployeeId) params.employeeId = selectedEmployeeId;
      if (canScopePcd && effectiveScope !== "ALL") params.scope = effectiveScope;

      apiClient
        .get("/api/orders/secondary", { params })
        .then((res) => {
          const ordersData = res.data?.data?.orders ?? [];
          setOrders(ordersData);
          setOrdersTotal(res.data?.data?.pagination?.total ?? ordersData.length);
          setOrdersTotalPages(res.data?.data?.pagination?.totalPages ?? 1);
          setStatusCounts(
            res.data?.data?.statusCounts ?? {
              PENDING: 0,
              CONFIRMED: 0,
              SHIPPED: 0,
              DELIVERED: 0,
              CANCELLED: 0,
            }
          );
        })
        .catch((err) => {
          console.error("Failed to load orders:", err);
          setActionError("Failed to load sales orders. Please retry.");
        })
        .finally(() => setLoading(false));
    },
    [ordersPage, orderStatusFilter, orderSearch, selectedTerritoryId, selectedEmployeeId, billingScope, role]
  );

  const loadInvoices = useCallback(
    (pageOverride?: number, scopeOverride?: "ALL" | "COMPANY" | "PCD") => {
      setInvoicesLoading(true);
      const canScopePcd = role === "ADMIN" || role === "MR";
      const effectiveScope = scopeOverride ?? (canScopePcd ? billingScope : "COMPANY");
      const targetPage = pageOverride ?? invoicePage;
      const params: Record<string, string | number> = { page: targetPage, limit: 20 };
      if (invoiceQ.trim()) params.q = invoiceQ.trim();
      if (invoiceCustomer.trim()) params.customer = invoiceCustomer.trim();
      if (invoicePaid) params.paid = invoicePaid;
      if (invoiceOverdueOnly) params.overdueOnly = "true";
      if (invoiceFrom) params.from = invoiceFrom;
      if (invoiceTo) params.to = invoiceTo;
      if (!invoiceFrom && !invoiceTo && cadence !== "ALL") {
        params.cadence = cadence.toLowerCase();
        if (cadence === "DAILY" && cadenceDate) params.date = cadenceDate;
        if (cadence === "MONTHLY" && cadenceMonth) params.month = cadenceMonth;
        if (cadence === "QUARTERLY" && cadenceQuarter) params.quarter = cadenceQuarter;
      }
      if (selectedTerritoryId) params.territoryId = selectedTerritoryId;
      if (selectedEmployeeId) params.employeeId = selectedEmployeeId;
      if (canScopePcd && effectiveScope !== "ALL") params.scope = effectiveScope;

      apiClient
        .get("/api/invoices", { params })
        .then((res) => {
          const payload = res.data.data as Partial<InvoicesResponse> | undefined;
          setInvoices(payload?.invoices ?? []);
          setInvoicePagination(payload?.pagination ?? null);
          setInvoiceTotals(payload?.totals ?? null);
        })
        .catch((err) => console.error("Failed to load invoices:", err))
        .finally(() => setInvoicesLoading(false));
    },
    [
      invoicePage,
      invoiceQ,
      invoiceCustomer,
      invoicePaid,
      invoiceOverdueOnly,
      invoiceFrom,
      invoiceTo,
      cadence,
      cadenceDate,
      cadenceMonth,
      cadenceQuarter,
      selectedTerritoryId,
      selectedEmployeeId,
      billingScope,
      role,
    ]
  );

  const loadInvoicingSummary = useCallback((scopeOverride?: "ALL" | "COMPANY" | "PCD") => {
    setSummaryLoading(true);
    const canScopePcd = role === "ADMIN" || role === "MR";
    const effectiveScope = scopeOverride ?? (canScopePcd ? billingScope : "COMPANY");
    const params: Record<string, string> = {};
    if (invoiceFrom) params.from = invoiceFrom;
    if (invoiceTo) params.to = invoiceTo;
    if (!invoiceFrom && !invoiceTo && cadence !== "ALL") {
      params.cadence = cadence;
      if (cadence === "DAILY" && cadenceDate) params.date = cadenceDate;
      if (cadence === "MONTHLY" && cadenceMonth) params.month = cadenceMonth;
      if (cadence === "QUARTERLY" && cadenceQuarter) params.quarter = cadenceQuarter;
    }
    if (selectedTerritoryId) params.territoryId = selectedTerritoryId;
    if (selectedEmployeeId) params.employeeId = selectedEmployeeId;
    if (invoicePaid) params.paid = invoicePaid;
    if (canScopePcd && effectiveScope !== "ALL") params.scope = effectiveScope;

    apiClient
      .get("/api/invoices/summary", { params })
      .then((res) => {
        setInvoicingSummary(res.data?.data || null);
      })
      .catch((err) => console.error("Failed to load invoicing summary:", err))
      .finally(() => setSummaryLoading(false));
  }, [
    cadence,
    cadenceDate,
    cadenceMonth,
    cadenceQuarter,
    invoiceFrom,
    invoiceTo,
    selectedTerritoryId,
    selectedEmployeeId,
    invoicePaid,
    billingScope,
    role,
  ]);

  const loadHistory = useCallback(
    (pageOverride?: number, scopeOverride?: "ALL" | "COMPANY" | "PCD") => {
      setHistoryLoading(true);
      const canScopePcd = role === "ADMIN" || role === "MR";
      const effectiveScope = scopeOverride ?? (canScopePcd ? billingScope : "COMPANY");
      const params: Record<string, string | number> = {
        page: pageOverride ?? historyPage,
        limit: 30,
      };
      if (historyTypeFilter !== "ALL") params.type = historyTypeFilter;
      if (historySearch.trim()) params.q = historySearch.trim();
      if (canScopePcd && effectiveScope !== "ALL") params.scope = effectiveScope;

      apiClient
        .get("/api/orders/history", { params })
        .then((res) => {
          setHistory(res.data.data.transactions ?? []);
          setHistoryPagination(res.data.data.pagination ?? null);
          if (res.data.data.totals) setHistoryTotals(res.data.data.totals);
        })
        .catch((err) => console.error("Failed to load history:", err))
        .finally(() => setHistoryLoading(false));
    },
    [historyPage, historyTypeFilter, historySearch, billingScope, role]
  );

  const triggerBatchInvoicing = async (
    customParams: { territoryId?: string; subArea?: string; employeeId?: string; orderIds?: string[] }
  ) => {
    const hasScopedTarget = Boolean(
      (customParams.orderIds && customParams.orderIds.length > 0) ||
        customParams.territoryId ||
        customParams.subArea ||
        customParams.employeeId
    );
    if (!hasScopedTarget) {
      return;
    }
    setBatchGenerating(true);
    setBatchSuccessMsg(null);
    setActionError(null);
    try {
      const hasExplicitOrderIds = Boolean(customParams.orderIds && customParams.orderIds.length > 0);
      const payload: Record<string, any> = {
        cadence: !hasExplicitOrderIds && cadence !== "ALL" ? cadence : undefined,
        date: !hasExplicitOrderIds && cadence === "DAILY" ? cadenceDate : undefined,
        month: !hasExplicitOrderIds && cadence === "MONTHLY" ? cadenceMonth : undefined,
        quarter: !hasExplicitOrderIds && cadence === "QUARTERLY" ? cadenceQuarter : undefined,
        territoryId: customParams.territoryId || selectedTerritoryId || undefined,
        subArea: customParams.subArea || undefined,
        employeeId: customParams.employeeId || selectedEmployeeId || undefined,
        orderIds: customParams.orderIds || undefined,
        ...( (role === "ADMIN" || role === "MR") && billingScope !== "ALL" ? { scope: billingScope } : {}),
      };

      const res = await apiClient.post("/api/invoices/generate-batch", payload);
      const data = res.data?.data;
      if (data) {
        setBatchSuccessMsg(data.message);
        load(ordersPage, orderStatusFilter, orderSearch);
        loadInvoices(1);
        loadInvoicingSummary();
        setTimeout(() => setBatchSuccessMsg(null), 8000);
      }
    } catch (err: any) {
      console.error("Batch invoicing failed:", err);
      setActionError(err.response?.data?.error?.message || err.message || "Batch invoicing failed");
    } finally {
      setBatchGenerating(false);
    }
  };

  useEffect(() => {
    const decoded = decodeRole();
    setRole(decoded);
    let initialScope: "ALL" | "COMPANY" | "PCD" = "ALL";
    if (typeof window !== "undefined") {
      const sp = new URLSearchParams(window.location.search);
      const tabParam = sp.get("tab");
      if (tabParam === "invoices" || tabParam === "orders" || tabParam === "history") {
        setActiveTab(tabParam);
      }
      const reqScope = sp.get("scope")?.toUpperCase();
      if ((decoded === "ADMIN" || decoded === "MR") && (reqScope === "PCD" || reqScope === "COMPANY")) {
        initialScope = reqScope;
        setBillingScope(reqScope);
      }
      const reqChemistId = sp.get("chemistId")?.trim();
      if (reqChemistId && (decoded === "MR" || decoded === "ASM" || decoded === "ADMIN" || decoded === "MD")) {
        setInitialChemistId(reqChemistId);
        setShowForm(true);
      }
    }
    loadInvoices(1, initialScope);
    loadInvoicingSummary(initialScope);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced server-side orders load when filter/search/page changes
  useEffect(() => {
    const t = setTimeout(() => {
      load(ordersPage, orderStatusFilter, orderSearch);
    }, 250);
    return () => clearTimeout(t);
  }, [ordersPage, orderStatusFilter, orderSearch, load]);

  useEffect(() => {
    if (activeTab !== "invoices") return;
    const t = setTimeout(() => {
      loadInvoices();
      loadInvoicingSummary();
    }, 350);
    return () => clearTimeout(t);
  }, [activeTab, loadInvoices, loadInvoicingSummary]);

  useEffect(() => {
    if (activeTab !== "history") return;
    const t = setTimeout(() => {
      loadHistory();
    }, 300);
    return () => clearTimeout(t);
  }, [activeTab, loadHistory]);

  const isMrOnly = role === "MR";
  const isStrictAdmin = role === "ADMIN";
  const isAdmin = role === "ADMIN" || role === "MD";

  const handleSwitchBillingScope = (nextScope: "ALL" | "COMPANY" | "PCD") => {
    if (nextScope === billingScope) return;
    setBillingScope(nextScope);
    setOrdersPage(1);
    setInvoicePage(1);
    setHistoryPage(1);
    setSelectedOrderIds({});
    setSelectedInvoiceOrderIds({});
    loadInvoices(1, nextScope);
    loadInvoicingSummary(nextScope);
  };
  const canBook = role === "MR" || role === "ASM" || isAdmin;
  const canAdvance = role === "ASM" || isAdmin || role === "WAREHOUSE";
  const canManageInvoices = role === "ASM" || isAdmin || role === "MR";
  const canDeleteInvoices = isAdmin || role === "ASM";
  const canEditOrders = role === "MR" || role === "ASM" || isAdmin;

  const advance = async (order: Order) => {
    const next = NEXT_STATUS[order.status];
    if (!next) return;
    setBusyId(order.id);
    setActionError(null);
    try {
      await apiClient.put(`/api/orders/${order.id}`, { status: next });
      load(ordersPage, orderStatusFilter, orderSearch);
      showToast(`Order ${order.id.slice(0, 8).toUpperCase()} moved to ${next}.`);
    } catch (err: any) {
      console.error("Failed to advance order:", err);
      setActionError(err?.response?.data?.error?.message || `Failed to transition order to ${next}.`);
    } finally {
      setBusyId(null);
    }
  };

  const handleBulkOrderTransition = async (targetStatus: "CONFIRMED" | "SHIPPED" | "DELIVERED") => {
    const ids = orders.filter((o) => selectedOrderIds[o.id]).map((o) => o.id);
    if (ids.length === 0) return;
    setBulkStatusBusy(true);
    setActionError(null);
    try {
      const res = await apiClient.post("/api/orders/bulk-status", {
        orderIds: ids,
        status: targetStatus,
      });
      setSelectedOrderIds({});
      showToast(res.data?.data?.message || `Bulk updated orders to ${targetStatus}.`);
      load(ordersPage, orderStatusFilter, orderSearch);
    } catch (err: any) {
      setActionError(err?.response?.data?.error?.message || "Bulk order update failed.");
    } finally {
      setBulkStatusBusy(false);
    }
  };

  const confirmDeleteOrder = async () => {
    if (!deleteOrder) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiClient.delete(`/api/orders/${deleteOrder.id}`);
      setDeleteOrder(null);
      load(ordersPage, orderStatusFilter, orderSearch);
      loadInvoices();
      loadInvoicingSummary();
      showToast("Order deleted and inventory restored.");
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to delete order.";
      setDeleteError(message);
    } finally {
      setDeleting(false);
    }
  };

  const togglePaid = async (inv: any) => {
    setInvoiceBusyId(inv.id);
    setActionError(null);
    try {
      await apiClient.put(`/api/invoices/${inv.id}`, { paid: !inv.paid });
      loadInvoices();
      loadInvoicingSummary();
      load(ordersPage, orderStatusFilter, orderSearch);
      showToast(`Invoice ${inv.invoiceNo} marked ${!inv.paid ? "Paid" : "Unpaid"}.`);
    } catch (err: any) {
      console.error("Failed to update invoice:", err);
      setActionError(err?.response?.data?.error?.message || "Failed to update payment status.");
    } finally {
      setInvoiceBusyId(null);
    }
  };

  const confirmDeleteInvoice = async () => {
    if (!deleteInvoice) return;
    setDeletingInvoice(true);
    setDeleteInvoiceError(null);
    try {
      await apiClient.delete(`/api/invoices/${deleteInvoice.id}`);
      setDeleteInvoice(null);
      loadInvoices();
      load(ordersPage, orderStatusFilter, orderSearch);
      loadInvoicingSummary();
      showToast("Invoice deleted and ledger postings reversed.");
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to delete invoice.";
      setDeleteInvoiceError(message);
    } finally {
      setDeletingInvoice(false);
    }
  };

  const handleShareInvoiceWhatsApp = async (inv: InvoiceRow) => {
    showToast(await sendInvoiceOnWhatsApp(inv.id, inv.invoiceNo));
  };

  const handleExportWorkbook = async () => {
    setExcelExporting(true);
    try {
      const scopeLabel = [
        selectedTerritoryId ? "Territory Filtered" : "All Areas",
        selectedEmployeeId ? "MR Filtered" : "All Reps",
        invoiceOverdueOnly ? "Overdue >30d" : invoicePaid === "true" ? "Paid" : invoicePaid === "false" ? "Unpaid" : "All Status",
      ].join(" · ");

      await downloadOrdersInvoicingExcel({
        cadence,
        scopeLabel,
        isAdmin: role === "ADMIN",
        summary: invoicingSummary?.summary ?? null,
        agingSummary: invoicingSummary?.agingSummary ?? null,
        invoiceTotals,
        orders,
        invoices,
        areaBreakdowns: invoicingSummary?.areaBreakdowns ?? [],
        personBreakdowns: invoicingSummary?.personBreakdowns ?? [],
        uninvoicedOrders: invoicingSummary?.uninvoicedOrders ?? [],
      });
      showToast("Downloaded multi-sheet GST Orders & Invoicing Excel workbook (.xlsx).");
    } catch (err: any) {
      setActionError(err?.message || "Failed to export Excel workbook.");
    } finally {
      setExcelExporting(false);
    }
  };

  const resetInvoiceFilters = () => {
    setInvoiceQ("");
    setInvoiceCustomer("");
    setInvoicePaid("");
    setInvoiceOverdueOnly(false);
    setInvoiceFrom("");
    setInvoiceTo("");
    setSelectedTerritoryId("");
    setSelectedEmployeeId("");
    setCadence("ALL");
    setInvoicePage(1);
  };

  const refreshAll = () => {
    load(ordersPage, orderStatusFilter, orderSearch);
    loadInvoices();
    loadInvoicingSummary();
    if (activeTab === "history") loadHistory();
  };

  const checkedOrdersCount = useMemo(
    () => orders.filter((o) => selectedOrderIds[o.id]).length,
    [orders, selectedOrderIds]
  );

  const checkedBatchPrintOrderIds = useMemo(
    () => invoices.filter((inv) => selectedInvoiceOrderIds[inv.orderId]).map((inv) => inv.orderId),
    [invoices, selectedInvoiceOrderIds]
  );

  // Summary metrics
  const counts = statusCounts;
  const totalStatusOrders =
    counts.PENDING + counts.CONFIRMED + counts.SHIPPED + counts.DELIVERED + counts.CANCELLED;
  const summaryData = invoicingSummary?.summary;
  const agingData = invoicingSummary?.agingSummary;
  const totalInvoicedAmt = summaryData?.totalInvoicedAmount ?? 0;
  const totalPaidAmt = summaryData?.totalPaidAmount ?? 0;
  const totalUnpaidAmt = summaryData?.totalUnpaidAmount ?? 0;
  const collectionRatePct = totalInvoicedAmt > 0 ? clampPct((totalPaidAmt / totalInvoicedAmt) * 100) : 0;
  const pendingUnbilledCount = summaryData?.totalPendingOrdersCount ?? 0;
  const pendingUnbilledAmt = summaryData?.totalPendingOrdersAmount ?? 0;

  return (
    <div className="space-y-5 pb-12">
      {/* ═══════════════════════════════════════════════════════════════════════
          EXECUTIVE DARK HERO COMMAND HEADER
      ═══════════════════════════════════════════════════════════════════════ */}
      <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 border border-slate-800/90 shadow-2xl">
        <div className="pointer-events-none absolute -top-24 -right-20 w-80 h-80 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-24 -left-20 w-72 h-72 rounded-full bg-indigo-500/15 blur-3xl" />

        <div className="relative p-5 sm:p-7">
          <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-bold uppercase tracking-widest text-emerald-300 mb-2">
                <Sparkles size={11} />
                <span>{isMrOnly ? "Personal Secondary Sales" : "Commercial & GST Billing Engine"}</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-display font-bold text-white tracking-tight">
                {isMrOnly ? "My Sales" : "Orders & Invoicing Central"}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400 mt-1 max-w-2xl">
                {isMrOnly
                  ? "Book orders with live chemist credit headroom & schemes, issue GST invoices, and record instant collections."
                  : billingScope === "PCD"
                  ? "Filtered to bills containing Exclusive PCD medicines, tax invoices & PCD profit performance."
                  : billingScope === "COMPANY"
                  ? "Filtered to Our Company PTR product bills & PTR profit margins."
                  : isStrictAdmin
                  ? "Bill Our Company PTR & Exclusive PCD medicines in one bill, track split profits, and export GST reports."
                  : isMrOnly
                  ? "Book Our Product or PCD orders with live chemist credit headroom & schemes, and issue GST invoices."
                  : "Bulk fulfilment workflow, multi-cadence GST invoicing, overdue aging intelligence, and workbook exports."}
              </p>

              {(isStrictAdmin || isMrOnly) && (
                <div className="mt-3.5 flex flex-wrap items-center gap-2">
                  <div className="inline-flex rounded-xl bg-white/10 border border-white/15 p-1 gap-1">
                    <button
                      type="button"
                      onClick={() => handleSwitchBillingScope("ALL")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        billingScope === "ALL"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-300 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      All Bills (Our + PCD)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchBillingScope("COMPANY")}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        billingScope === "COMPANY"
                          ? "bg-emerald-500 text-white shadow-sm"
                          : "text-slate-300 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      Our Product Bills
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSwitchBillingScope("PCD")}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        billingScope === "PCD"
                          ? "bg-indigo-500 text-white shadow-sm"
                          : "text-slate-300 hover:text-white hover:bg-white/10"
                      }`}
                    >
                      <Scale size={13} /> PCD Bills
                    </button>
                  </div>
                  {isStrictAdmin && (
                    <Link
                      href="/pcd?sub=DISPATCH"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-indigo-300 hover:text-indigo-200 underline underline-offset-2"
                    >
                      PCD Monopoly Dispatch &amp; Legal Gate →
                    </Link>
                  )}
                </div>
              )}
            </div>

            {/* Header Actions */}
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={refreshAll}
                disabled={loading || invoicesLoading}
                className="p-2.5 bg-white/10 hover:bg-white/20 border border-white/15 rounded-xl text-white transition-colors disabled:opacity-50"
                title="Refresh Orders & Invoices"
                aria-label="Refresh Orders and Invoices"
              >
                <RefreshCw size={15} className={loading || invoicesLoading ? "animate-spin" : ""} />
              </button>

              <button
                type="button"
                onClick={handleExportWorkbook}
                disabled={excelExporting}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-emerald-300 text-xs font-bold transition-colors disabled:opacity-50"
              >
                <FileSpreadsheet size={15} />
                <span>{excelExporting ? "Exporting…" : "Export GST Excel"}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab("invoices");
                  setDimensionView("LIST");
                }}
                className={`px-4 py-2.5 rounded-xl text-xs font-bold border transition-all flex items-center gap-2 ${
                  activeTab === "invoices"
                    ? "bg-indigo-500 text-white border-indigo-400 shadow-lg shadow-indigo-500/25"
                    : "bg-white/10 text-white border-white/15 hover:bg-white/20"
                }`}
              >
                <Receipt size={15} />
                <span>Invoicing Hub</span>
              </button>

              {canBook && (
                <button
                  type="button"
                  onClick={() => setShowForm(true)}
                  className="bg-emerald-500 hover:bg-emerald-400 text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-lg shadow-emerald-500/25 transition-all flex items-center gap-1.5 cursor-pointer"
                >
                  <Plus size={15} /> New Sale
                </button>
              )}
            </div>
          </div>

          {/* Live Commercial Telemetry Strip */}
          <div className="mt-6 pt-5 border-t border-white/10 grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white/[0.06] border border-white/10 rounded-2xl px-4 py-3">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Booked Pipeline</p>
              <p className="text-xl font-display font-bold text-white mt-0.5 tabular-nums">{totalStatusOrders} Orders</p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {counts.PENDING} pending · {counts.DELIVERED} delivered
              </p>
            </div>

            <div className="bg-white/[0.06] border border-white/10 rounded-2xl px-4 py-3">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Invoiced Volume</p>
              <p className="text-xl font-display font-bold text-emerald-400 mt-0.5 tabular-nums">
                {currencyCompact(totalInvoicedAmt)}
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {summaryData?.totalInvoicesCount ?? 0} tax invoices issued
              </p>
            </div>

            <div className="bg-white/[0.06] border border-white/10 rounded-2xl px-4 py-3">
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Recovery Health</p>
                <span className="text-[10px] font-bold text-teal-300 tabular-nums">{collectionRatePct}%</span>
              </div>
              <p className="text-xl font-display font-bold text-teal-300 mt-0.5 tabular-nums">
                {currencyCompact(totalPaidAmt)}
              </p>
              <p className="text-[11px] text-amber-300/90 mt-0.5">
                Unpaid: {currencyCompact(totalUnpaidAmt)}
                {agingData && agingData.overdue30PlusCount > 0 ? ` (${agingData.overdue30PlusCount} >30d)` : ""}
              </p>
            </div>

            <button
              type="button"
              onClick={() => {
                setActiveTab("invoices");
                setDimensionView("LIST");
              }}
              className="text-left bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 rounded-2xl px-4 py-3 transition-colors group"
            >
              <div className="flex items-center justify-between">
                <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Awaiting Billing</p>
                <ArrowUpRight size={13} className="text-amber-300 group-hover:translate-x-0.5 transition-transform" />
              </div>
              <p className="text-xl font-display font-bold text-amber-300 mt-0.5 tabular-nums">
                {pendingUnbilledCount} Orders
              </p>
              <p className="text-[11px] text-slate-400 mt-0.5">Value: {currencyCompact(pendingUnbilledAmt)}</p>
            </button>
          </div>
        </div>
      </section>

      {/* Inline Toast & Error Banners */}
      {toastMsg && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 text-emerald-900 shadow-sm">
          <div className="flex items-center gap-2.5">
            <CheckCircle2 size={17} className="text-emerald-600 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold">{toastMsg}</span>
          </div>
          <button onClick={() => setToastMsg(null)} className="text-emerald-500 hover:text-emerald-700">
            <X size={16} />
          </button>
        </div>
      )}

      {actionError && (
        <div className="bg-red-50 border border-red-200 rounded-2xl px-5 py-3.5 flex items-center justify-between gap-3 text-red-800 shadow-sm">
          <div className="flex items-center gap-2.5">
            <AlertCircle size={17} className="text-red-600 shrink-0" />
            <span className="text-xs sm:text-sm font-semibold">{actionError}</span>
          </div>
          <button onClick={() => setActionError(null)} className="text-red-400 hover:text-red-600">
            <X size={16} />
          </button>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          INTERACTIVE FULFILMENT FUNNEL CARDS (Click to Filter Orders!)
      ═══════════════════════════════════════════════════════════════════════ */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <KpiTile
          icon={ShoppingCart}
          label="Pending"
          value={String(counts.PENDING)}
          sharePct={totalStatusOrders > 0 ? clampPct((counts.PENDING / totalStatusOrders) * 100) : 0}
          tone="warn"
          active={activeTab === "orders" && orderStatusFilter === "PENDING"}
          onClick={() => {
            setActiveTab("orders");
            setOrdersPage(1);
            setOrderStatusFilter((prev) => (prev === "PENDING" ? "ALL" : "PENDING"));
          }}
        />
        <KpiTile
          icon={PackageCheck}
          label="Confirmed"
          value={String(counts.CONFIRMED)}
          sharePct={totalStatusOrders > 0 ? clampPct((counts.CONFIRMED / totalStatusOrders) * 100) : 0}
          tone="blue"
          active={activeTab === "orders" && orderStatusFilter === "CONFIRMED"}
          onClick={() => {
            setActiveTab("orders");
            setOrdersPage(1);
            setOrderStatusFilter((prev) => (prev === "CONFIRMED" ? "ALL" : "CONFIRMED"));
          }}
        />
        <KpiTile
          icon={Truck}
          label="Shipped"
          value={String(counts.SHIPPED)}
          sharePct={totalStatusOrders > 0 ? clampPct((counts.SHIPPED / totalStatusOrders) * 100) : 0}
          tone="purple"
          active={activeTab === "orders" && orderStatusFilter === "SHIPPED"}
          onClick={() => {
            setActiveTab("orders");
            setOrdersPage(1);
            setOrderStatusFilter((prev) => (prev === "SHIPPED" ? "ALL" : "SHIPPED"));
          }}
        />
        <KpiTile
          icon={CheckCircle}
          label="Delivered"
          value={String(counts.DELIVERED)}
          sharePct={totalStatusOrders > 0 ? clampPct((counts.DELIVERED / totalStatusOrders) * 100) : 0}
          tone="good"
          active={activeTab === "orders" && orderStatusFilter === "DELIVERED"}
          onClick={() => {
            setActiveTab("orders");
            setOrdersPage(1);
            setOrderStatusFilter((prev) => (prev === "DELIVERED" ? "ALL" : "DELIVERED"));
          }}
        />
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          NAVIGATION TABS
      ═══════════════════════════════════════════════════════════════════════ */}
      <div className="bg-white rounded-2xl border border-slate-200/80 p-1.5 shadow-sm flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 overflow-x-auto flex-nowrap text-xs sm:text-sm pb-0.5 -mx-1 px-1">
          <button
            type="button"
            onClick={() => setActiveTab("orders")}
            className={`flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "orders"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <ShoppingCart size={15} />
            <span>Sales Orders ({ordersTotal})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab("invoices")}
            className={`flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "invoices"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <Receipt size={15} />
            <span>Generated Invoices ({invoicePagination?.total ?? invoices.length})</span>
            {pendingUnbilledCount > 0 && (
              <span className="px-1.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                +{pendingUnbilledCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab("history");
              loadHistory();
            }}
            className={`flex items-center gap-2 px-4 py-2.5 min-h-[40px] rounded-xl font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === "history"
                ? "bg-slate-900 text-white shadow-sm"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            <History size={15} />
            <span>Complete History ({history.length})</span>
          </button>
        </div>

        {counts.CANCELLED > 0 && activeTab === "orders" && (
          <button
            type="button"
            onClick={() => {
              setOrdersPage(1);
              setOrderStatusFilter((prev) => (prev === "CANCELLED" ? "ALL" : "CANCELLED"));
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
              orderStatusFilter === "CANCELLED"
                ? "bg-red-600 text-white"
                : "bg-red-50 text-red-700 border border-red-200 hover:bg-red-100"
            }`}
          >
            {counts.CANCELLED} Cancelled
          </button>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 1: SALES ORDERS WORKSPACE
      ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "orders" && (
        <div className="space-y-3.5">
          {/* Orders Filter & Server Search Bar */}
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 space-y-3">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap" data-testid="order-status-filter">
                {(["ALL", "PENDING", "CONFIRMED", "SHIPPED", "DELIVERED", "CANCELLED"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    name="orderStatus"
                    onClick={() => {
                      setOrdersPage(1);
                      setOrderStatusFilter(st);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                      orderStatusFilter === st
                        ? "bg-emerald-600 text-white shadow-sm"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st === "ALL" ? "All Statuses" : st}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 w-full lg:w-auto">
                <div className="relative flex-1 lg:w-72">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={orderSearch}
                    onChange={(e) => {
                      setOrdersPage(1);
                      setOrderSearch(e.target.value);
                    }}
                    placeholder="Search order ID, chemist, doctor, MR, invoice…"
                    className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
                  />
                </div>
                {orders.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const anyOpen = Object.values(expandedOrderIds).some(Boolean);
                      if (anyOpen) setExpandedOrderIds({});
                      else {
                        const next: Record<string, boolean> = {};
                        for (const o of orders) next[o.id] = true;
                        setExpandedOrderIds(next);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 shrink-0"
                  >
                    {Object.values(expandedOrderIds).some(Boolean) ? "Collapse SKUs" : "Expand SKUs"}
                  </button>
                )}
              </div>
            </div>

            {/* Bulk Action Ribbon when Orders Selected */}
            {canAdvance && checkedOrdersCount > 0 && (
              <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700">
                  {checkedOrdersCount} order{checkedOrdersCount === 1 ? "" : "s"} selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {(["CONFIRMED", "SHIPPED", "DELIVERED"] as const).map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={bulkStatusBusy}
                      onClick={() => handleBulkOrderTransition(st)}
                      className="px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold disabled:opacity-50"
                    >
                      Mark {st}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setSelectedOrderIds({})}
                    className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-600 text-xs font-semibold"
                  >
                    Clear
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
            {loading ? (
              <div className="p-12 flex flex-col items-center justify-center gap-3">
                <div className="animate-spin rounded-full h-8 w-8 border-2 border-emerald-600 border-t-transparent" />
                <p className="text-xs font-medium text-slate-400">Loading secondary orders…</p>
              </div>
            ) : orders.length === 0 ? (
              <div className="px-6 py-14 text-center">
                <ShoppingCart size={32} className="mx-auto text-slate-300 mb-2.5" />
                <p className="text-sm font-semibold text-slate-600">
                  {orderSearch || orderStatusFilter !== "ALL"
                    ? "No orders match your current search or filter."
                    : "No secondary orders booked yet."}
                </p>
                {canBook && !orderSearch && orderStatusFilter === "ALL" && (
                  <button
                    type="button"
                    onClick={() => setShowForm(true)}
                    className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700"
                  >
                    <Plus size={14} /> Book First Order
                  </button>
                )}
              </div>
            ) : (
              <>
                {/* Desktop Orders Table */}
                <div className="hidden md:block overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="bg-slate-50 text-left text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                        {canAdvance && (
                          <th className="px-4 py-3.5 w-10">
                            <input
                              type="checkbox"
                              checked={orders.length > 0 && checkedOrdersCount === orders.length}
                              onChange={(e) => {
                                const next: Record<string, boolean> = {};
                                if (e.target.checked) {
                                  for (const o of orders) next[o.id] = true;
                                }
                                setSelectedOrderIds(next);
                              }}
                              aria-label="Select all orders on page"
                              className="rounded border-slate-300 text-emerald-600"
                            />
                          </th>
                        )}
                        <th className="px-4 py-3.5 font-bold">Order &amp; Items</th>
                        <th className="px-4 py-3.5 font-bold">Distributor &amp; Chemist</th>
                        <th className="px-4 py-3.5 font-bold">Invoice</th>
                        <th className="px-4 py-3.5 font-bold text-right">Value</th>
                        <th className="px-4 py-3.5 font-bold">Status</th>
                        <th className="px-4 py-3.5 font-bold text-right">Chemist Balance</th>
                        <th className="px-4 py-3.5 font-bold text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {orders.map((order) => {
                        const isExpanded = Boolean(expandedOrderIds[order.id]);
                        const totalUnits = order.items.reduce((s, it) => s + it.quantity + (it.freeQty || 0), 0);
                        return (
                          <React.Fragment key={order.id}>
                            <tr className="hover:bg-slate-50/80 transition-colors">
                              {canAdvance && (
                                <td className="px-4 py-4 align-top">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(selectedOrderIds[order.id])}
                                    onChange={(e) =>
                                      setSelectedOrderIds((prev) => ({ ...prev, [order.id]: e.target.checked }))
                                    }
                                    aria-label={`Select order ${order.id}`}
                                    className="mt-1 rounded border-slate-300 text-emerald-600"
                                  />
                                </td>
                              )}

                              <td className="px-4 py-4 align-top">
                                <div className="flex items-start gap-2">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedOrderIds((prev) => ({ ...prev, [order.id]: !prev[order.id] }))
                                    }
                                    className="mt-0.5 p-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 transition-colors"
                                    title="Expand line items"
                                  >
                                    {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                  </button>
                                  <div>
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <p className="font-mono font-bold text-slate-900 text-xs">
                                        {order.id.slice(0, 8).toUpperCase()}
                                      </p>
                                      {order.billingScope === "MIXED" && (
                                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[9px] font-extrabold uppercase">
                                          OUR + PCD
                                        </span>
                                      )}
                                      {order.billingScope === "PCD" && (
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[9px] font-extrabold uppercase">
                                          PCD
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[11px] text-slate-500 mt-0.5">
                                      {new Date(order.createdAt).toLocaleDateString("en-IN", {
                                        day: "2-digit",
                                        month: "short",
                                        year: "numeric",
                                      })}
                                    </p>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedOrderIds((prev) => ({ ...prev, [order.id]: !prev[order.id] }))
                                      }
                                      className="text-[10px] font-semibold text-indigo-600 hover:underline mt-0.5"
                                    >
                                      {order.items.length} SKU{order.items.length === 1 ? "" : "s"} · {totalUnits} units
                                    </button>
                                  </div>
                                </div>
                              </td>

                              <td className="px-4 py-4 align-top">
                                <p className="font-bold text-slate-900">{order.chemist?.name ?? "—"}</p>
                                <p className="text-xs text-slate-500 mt-0.5">Via {order.distributor?.name ?? "—"}</p>
                                <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                  {order.chemist?.territory?.name && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 font-semibold text-[10px] border border-sky-200">
                                      {order.chemist.territory.name}
                                    </span>
                                  )}
                                  {order.chemist?.subArea && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px] border border-emerald-200">
                                      <MapPin size={9} />
                                      {order.chemist.subArea}
                                    </span>
                                  )}
                                  {order.chemist?.beatName && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium text-[9px] border border-blue-200">
                                      Beat: {order.chemist.beatName}
                                    </span>
                                  )}
                                  {order.doctor && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-purple-50 text-purple-800 font-semibold text-[10px] border border-purple-200">
                                      <Stethoscope size={9} />
                                      Dr. {order.doctor.fullName}
                                    </span>
                                  )}
                                  {order.employee && (
                                    <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium text-[10px]">
                                      MR: {order.employee.firstName} {order.employee.lastName}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-4 py-4 align-top">
                                {(() => {
                                  const pcdRestricted =
                                    !isStrictAdmin &&
                                    !isMrOnly &&
                                    (order.billingScope === "PCD" || order.billingScope === "MIXED");
                                  if (order.invoice) {
                                    if (pcdRestricted) {
                                      return (
                                        <div>
                                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-800 border border-indigo-200">
                                            <ShieldAlert size={11} /> PCD Invoice (Admin Only)
                                          </span>
                                          <span
                                            className={`block w-fit mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                              order.invoice.paid ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                                            }`}
                                          >
                                            {order.invoice.paid ? "Paid" : "Unpaid"}
                                          </span>
                                        </div>
                                      );
                                    }
                                    return (
                                      <Link href={`/invoices/${order.id}`} className="group inline-block">
                                        <p className="font-mono text-xs font-bold text-indigo-600 group-hover:text-indigo-800 flex items-center gap-1">
                                          {order.invoice.invoiceNo}
                                          <Printer size={11} />
                                        </p>
                                        <span
                                          className={`inline-flex mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                                            order.invoice.paid ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                                          }`}
                                        >
                                          {order.invoice.paid ? "Paid" : "Unpaid"}
                                        </span>
                                      </Link>
                                    );
                                  }
                                  if (canManageInvoices && !pcdRestricted) {
                                    return (
                                      <button
                                        type="button"
                                        disabled={batchGenerating}
                                        onClick={() => triggerBatchInvoicing({ orderIds: [order.id] })}
                                        className="inline-flex items-center gap-1 text-xs font-bold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 px-2.5 py-1.5 rounded-lg transition disabled:opacity-50"
                                      >
                                        <FileCheck size={12} />
                                        Generate Invoice
                                      </button>
                                    );
                                  }
                                  return <span className="text-xs text-slate-400">Pending</span>;
                                })()}
                              </td>

                              <td className="px-4 py-4 align-top text-right font-bold text-slate-900 tabular-nums">
                                {currency(orderValue(order))}
                              </td>

                              <td className="px-4 py-4 align-top">
                                <span
                                  className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold tracking-wider uppercase border ${
                                    STATUS_COLORS[order.status] ?? "bg-slate-100 text-slate-700"
                                  }`}
                                >
                                  {order.status}
                                </span>
                              </td>

                              <td className="px-4 py-4 align-top text-right font-semibold tabular-nums">
                                {order.chemistOutstanding !== null ? (
                                  <span
                                    className={
                                      order.chemistOutstanding > 0 ? "text-amber-700" : "text-emerald-700 font-bold"
                                    }
                                  >
                                    {currency(order.chemistOutstanding)}
                                  </span>
                                ) : (
                                  "—"
                                )}
                              </td>

                              <td className="px-4 py-4 align-top text-right whitespace-nowrap">
                                {(() => {
                                  const pcdRestricted =
                                    !isStrictAdmin &&
                                    !isMrOnly &&
                                    (order.billingScope === "PCD" || order.billingScope === "MIXED");
                                  if (pcdRestricted) {
                                    return (
                                      <span className="text-[11px] font-semibold text-slate-400">
                                        Admin Only
                                      </span>
                                    );
                                  }
                                  const mrEditWindow = isMrOnly ? getMrInvoiceEditWindow(order.createdAt) : null;
                                  const canEditThisOrder =
                                    canEditOrders &&
                                    (isAdmin || (EDITABLE_STATUSES.includes(order.status) && (!isMrOnly || Boolean(mrEditWindow?.canEdit))));
                                  return (
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setInspectProfitItems(undefined);
                                          setInspectOrderId(order.id);
                                        }}
                                        className="text-slate-600 hover:bg-slate-100 p-1.5 rounded-lg transition-colors"
                                        title="Inspect Order & Dispatch Drawer"
                                      >
                                        <Eye size={14} />
                                      </button>
                                      {canAdvance && NEXT_STATUS[order.status] && (
                                        <button
                                          disabled={busyId === order.id}
                                          onClick={() => advance(order)}
                                          className="text-emerald-700 bg-emerald-50 hover:bg-emerald-100 px-2.5 py-1.5 rounded-lg transition-colors font-bold text-xs border border-emerald-200 disabled:opacity-50"
                                        >
                                          {busyId === order.id ? "…" : `Mark ${NEXT_STATUS[order.status]}`}
                                        </button>
                                      )}
                                      {canEditThisOrder ? (
                                        <>
                                          <button
                                            onClick={() => setEditOrderId(order.id)}
                                            className="text-slate-600 hover:bg-slate-100 px-2 py-1.5 rounded-lg transition-colors font-semibold text-xs"
                                            title={mrEditWindow ? `Editable for ${mrEditWindow.hoursRemaining}h remaining` : "Edit order"}
                                          >
                                            {mrEditWindow ? `Edit (${mrEditWindow.hoursRemaining}h)` : "Edit"}
                                          </button>
                                          <button
                                            onClick={() => {
                                              setDeleteOrder(order);
                                              setDeleteError(null);
                                            }}
                                            className="text-red-600 hover:bg-red-50 px-2 py-1.5 rounded-lg transition-colors font-semibold text-xs"
                                          >
                                            Delete
                                          </button>
                                        </>
                                      ) : isMrOnly && mrEditWindow && !mrEditWindow.canEdit ? (
                                        <span className="text-[10px] font-semibold text-slate-400 px-1.5" title="MR edit window expired (2 days max)">
                                          Edit Locked (&gt;2d)
                                        </span>
                                      ) : null}
                                    </div>
                                  );
                                })()}
                              </td>
                            </tr>

                            {/* Expandable Inline SKU Breakdown Drawer */}
                            {isExpanded && (
                              <tr className="bg-slate-50/70">
                                <td colSpan={canAdvance ? 8 : 7} className="px-8 py-3">
                                  <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                    <table className="w-full text-xs">
                                      <thead>
                                        <tr className="bg-slate-100/80 text-slate-500 uppercase tracking-wider text-[10px]">
                                          <th className="px-3.5 py-2 text-left">Product / SKU</th>
                                          <th className="px-3.5 py-2 text-left">Batch &amp; Exp</th>
                                          <th className="px-3.5 py-2 text-right">Billed Qty</th>
                                          <th className="px-3.5 py-2 text-right">Free Qty</th>
                                          <th className="px-3.5 py-2 text-right">Disc %</th>
                                          <th className="px-3.5 py-2 text-right">GST %</th>
                                          <th className="px-3.5 py-2 text-right">Unit PTR</th>
                                          <th className="px-3.5 py-2 text-right">Subtotal</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {order.items.map((it) => (
                                          <tr key={it.id}>
                                            <td className="px-3.5 py-2">
                                              <span className="font-bold text-slate-800">{it.product.name}</span>
                                              <span className="ml-2 text-[10px] font-mono text-slate-400">
                                                {it.product.sku}
                                              </span>
                                            </td>
                                            <td className="px-3.5 py-2 text-slate-500">
                                              {it.batchNo || "Auto-batch"}
                                              {it.expDate && ` · ${String(it.expDate).slice(0, 7)}`}
                                            </td>
                                            <td className="px-3.5 py-2 text-right font-bold tabular-nums">{it.quantity}</td>
                                            <td className="px-3.5 py-2 text-right text-emerald-700 font-semibold tabular-nums">
                                              {it.freeQty ? `+${it.freeQty}` : "0"}
                                            </td>
                                            <td className="px-3.5 py-2 text-right tabular-nums">
                                              {Number(it.discountPct || 0)}%
                                            </td>
                                            <td className="px-3.5 py-2 text-right tabular-nums">
                                              {Number(it.gstPct || 0)}%
                                            </td>
                                            <td className="px-3.5 py-2 text-right tabular-nums">
                                              {currency(it.price)}
                                            </td>
                                            <td className="px-3.5 py-2 text-right font-bold text-slate-900 tabular-nums">
                                              {currency(Number(it.price) * it.quantity)}
                                            </td>
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                </td>
                              </tr>
                            )}
                          </React.Fragment>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Orders Card Stack */}
                <div className="md:hidden divide-y divide-slate-100">
                  {orders.map((order) => (
                    <div key={order.id} className="p-4 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-bold text-slate-900">
                              {order.id.slice(0, 8).toUpperCase()}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-bold uppercase border ${
                                STATUS_COLORS[order.status] ?? "bg-slate-100 text-slate-700"
                              }`}
                            >
                              {order.status}
                            </span>
                          </div>
                          <p className="font-bold text-sm text-slate-900 mt-1">{order.chemist?.name ?? "—"}</p>
                          <p className="text-xs text-slate-500">
                            Via {order.distributor?.name ?? "—"} · {new Date(order.createdAt).toLocaleDateString("en-IN")}
                          </p>
                        </div>
                        <div className="text-right shrink-0">
                          <p className="font-bold text-sm text-slate-900 tabular-nums">
                            {currency(orderValue(order))}
                          </p>
                          {order.chemistOutstanding !== null && (
                            <p className="text-[10px] text-amber-700 font-semibold mt-0.5">
                              Due: {currency(order.chemistOutstanding)}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                        {(() => {
                          const pcdRestricted =
                            !isStrictAdmin &&
                            !isMrOnly &&
                            (order.billingScope === "PCD" || order.billingScope === "MIXED");
                          if (pcdRestricted) {
                            return (
                              <span className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold text-indigo-800 bg-indigo-50 border border-indigo-200">
                                <ShieldAlert size={13} /> PCD Invoice (Admin Only)
                              </span>
                            );
                          }
                          const mrEditWindow = isMrOnly ? getMrInvoiceEditWindow(order.createdAt) : null;
                          return (
                            <>
                              {order.invoice ? (
                                <Link
                                  href={`/invoices/${order.id}`}
                                  className="inline-flex items-center gap-1.5 min-h-[40px] px-3 py-2 rounded-xl text-xs font-bold text-indigo-700 bg-indigo-50 border border-indigo-200"
                                >
                                  <Printer size={13} /> {order.invoice.invoiceNo} ({order.invoice.paid ? "Paid" : "Unpaid"})
                                </Link>
                              ) : canManageInvoices ? (
                                <button
                                  type="button"
                                  onClick={() => triggerBatchInvoicing({ orderIds: [order.id] })}
                                  className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-bold text-indigo-700 bg-indigo-50 px-3 py-2 rounded-xl border border-indigo-200"
                                >
                                  <FileCheck size={13} /> Generate Invoice
                                </button>
                              ) : (
                                <span className="text-xs text-slate-400">Invoice pending</span>
                              )}

                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setInspectProfitItems(undefined);
                                    setInspectOrderId(order.id);
                                  }}
                                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                                >
                                  Inspect
                                </button>
                                {isMrOnly && order.invoice && (
                                  mrEditWindow?.canEdit ? (
                                    <button
                                      type="button"
                                      onClick={() => setEditInvoiceId(order.invoice!.id || order.id)}
                                      className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
                                    >
                                      Edit ({mrEditWindow.hoursRemaining}h)
                                    </button>
                                  ) : (
                                    <span className="text-[10px] font-semibold text-slate-400">
                                      Locked (&gt;2d)
                                    </span>
                                  )
                                )}
                                {canAdvance && NEXT_STATUS[order.status] && (
                                  <button
                                    disabled={busyId === order.id}
                                    onClick={() => advance(order)}
                                    className="min-h-[40px] px-3.5 py-2 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-bold border border-emerald-200"
                                  >
                                    Mark {NEXT_STATUS[order.status]}
                                  </button>
                                )}
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {ordersTotalPages > 1 && (
            <div className="flex justify-center items-center gap-2 pt-1">
              <button
                disabled={ordersPage <= 1}
                onClick={() => setOrdersPage((p) => p - 1)}
                className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-500 px-3 py-1.5">
                Page {ordersPage} of {ordersTotalPages} · {ordersTotal} total
              </span>
              <button
                disabled={ordersPage >= ordersTotalPages}
                onClick={() => setOrdersPage((p) => p + 1)}
                className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 2: INVOICING HUB & COMMERCIAL ANALYTICS
      ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "invoices" && (
        <div className="space-y-4">
          {batchSuccessMsg && (
            <div className="bg-emerald-50 border border-emerald-200 text-emerald-900 px-5 py-3.5 rounded-2xl flex items-center justify-between shadow-sm">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                <span className="text-xs sm:text-sm font-semibold">{batchSuccessMsg}</span>
              </div>
              <button
                type="button"
                onClick={() => setBatchSuccessMsg(null)}
                className="text-emerald-500 hover:text-emerald-700 p-1 rounded-lg"
              >
                <X size={16} />
              </button>
            </div>
          )}

          {/* Cadence & Dimension Control Card */}
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 sm:p-5 space-y-4">
            <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3 pb-3.5 border-b border-slate-100">
              {/* Cadence Buttons */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mr-1">Cadence:</span>
                {(
                  [
                    { key: "ALL", label: "All Invoices", icon: Receipt, activeCls: "bg-slate-900 text-white" },
                    { key: "DAILY", label: "Daily", icon: Calendar, activeCls: "bg-emerald-600 text-white" },
                    { key: "MONTHLY", label: "Monthly", icon: CalendarDays, activeCls: "bg-indigo-600 text-white" },
                    { key: "QUARTERLY", label: "Quarterly", icon: Layers, activeCls: "bg-purple-600 text-white" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.key}
                    type="button"
                    onClick={() => {
                      setCadence(c.key);
                      setInvoiceFrom("");
                      setInvoiceTo("");
                      setInvoicePage(1);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition flex items-center gap-1.5 ${
                      cadence === c.key ? `${c.activeCls} shadow-sm` : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    <c.icon size={13} />
                    {c.label}
                  </button>
                ))}
              </div>

              {/* Dimension View Switcher */}
              <div className="flex items-center gap-1 bg-slate-100 p-1 rounded-xl flex-wrap self-start xl:self-auto">
                {(
                  [
                    { key: "LIST", label: "Invoices List", icon: Receipt },
                    { key: "AREA", label: "Area-Wise", icon: MapPin },
                    { key: "PERSON", label: "Person-Wise", icon: Users },
                    { key: "TIMELINE", label: "Timeline Buckets", icon: BarChart3 },
                  ] as const
                ).map((dim) => (
                  <button
                    key={dim.key}
                    type="button"
                    onClick={() => setDimensionView(dim.key)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition flex items-center gap-1.5 ${
                      dimensionView === dim.key
                        ? "bg-white text-slate-900 shadow-sm font-bold"
                        : "text-slate-600 hover:text-slate-900"
                    }`}
                  >
                    <dim.icon size={12} />
                    <span>{dim.label}</span>
                  </button>
                ))}
              </div>
            </div>

            {/* Pickers, Territory/Rep Scopes & Chart Toggle */}
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                {cadence === "DAILY" && (
                  <div className="flex items-center gap-2 bg-emerald-50/70 border border-emerald-200 rounded-xl px-2.5 py-1.5">
                    <span className="font-semibold text-emerald-900">Date:</span>
                    <input
                      type="date"
                      value={cadenceDate}
                      onChange={(e) => {
                        setCadenceDate(e.target.value);
                        setInvoicePage(1);
                      }}
                      className="bg-white border border-emerald-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setCadenceDate(new Date().toISOString().slice(0, 10))}
                      className="px-2 py-0.5 rounded bg-emerald-100 hover:bg-emerald-200 text-emerald-800 font-semibold text-[11px]"
                    >
                      Today
                    </button>
                  </div>
                )}

                {cadence === "MONTHLY" && (
                  <div className="flex items-center gap-2 bg-indigo-50/70 border border-indigo-200 rounded-xl px-2.5 py-1.5">
                    <span className="font-semibold text-indigo-900">Month:</span>
                    <input
                      type="month"
                      value={cadenceMonth}
                      onChange={(e) => {
                        setCadenceMonth(e.target.value);
                        setInvoicePage(1);
                      }}
                      className="bg-white border border-indigo-300 rounded-lg px-2 py-1 text-xs font-medium text-slate-800"
                    />
                    <button
                      type="button"
                      onClick={() => setCadenceMonth(new Date().toISOString().slice(0, 7))}
                      className="px-2 py-0.5 rounded bg-indigo-100 hover:bg-indigo-200 text-indigo-800 font-semibold text-[11px]"
                    >
                      Current
                    </button>
                  </div>
                )}

                {cadence === "QUARTERLY" && (
                  <div className="flex items-center gap-1.5 bg-purple-50/70 border border-purple-200 rounded-xl px-2.5 py-1.5">
                    <span className="font-semibold text-purple-900 mr-1">Quarter:</span>
                    {(["Q1", "Q2", "Q3", "Q4"] as const).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => {
                          setCadenceQuarter(q);
                          setInvoicePage(1);
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition ${
                          cadenceQuarter === q
                            ? "bg-purple-700 text-white shadow-sm"
                            : "bg-white text-purple-700 border border-purple-200 hover:bg-purple-100"
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                )}

                {cadence === "ALL" && (
                  <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-2.5 py-1.5">
                    <SlidersHorizontal size={12} className="text-slate-400" />
                    <span className="text-slate-500 font-semibold">Custom Range:</span>
                    <input
                      type="date"
                      value={invoiceFrom}
                      onChange={(e) => {
                        setInvoiceFrom(e.target.value);
                        setInvoicePage(1);
                      }}
                      aria-label="From date"
                      className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs"
                    />
                    <span className="text-slate-400">to</span>
                    <input
                      type="date"
                      value={invoiceTo}
                      onChange={(e) => {
                        setInvoiceTo(e.target.value);
                        setInvoicePage(1);
                      }}
                      aria-label="To date"
                      className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={selectedTerritoryId}
                  onChange={(e) => {
                    setSelectedTerritoryId(e.target.value);
                    setInvoicePage(1);
                  }}
                  aria-label="Filter Territory"
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 font-semibold"
                >
                  <option value="">All Territories / Areas</option>
                  {Array.from(
                    new Map(
                      (invoicingSummary?.areaBreakdowns || []).map((a: any) => [a.territoryId, a.territoryName])
                    ).entries()
                  ).map(([id, name]) => (
                    <option key={id as string} value={id as string}>
                      {name as string}
                    </option>
                  ))}
                </select>

                <select
                  value={selectedEmployeeId}
                  onChange={(e) => {
                    setSelectedEmployeeId(e.target.value);
                    setInvoicePage(1);
                  }}
                  aria-label="Filter Representative"
                  className="bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5 text-xs text-slate-700 font-semibold"
                >
                  <option value="">All Sales Reps (MRs)</option>
                  {(invoicingSummary?.personBreakdowns || []).map((p: any) => (
                    <option key={p.employeeId} value={p.employeeId}>
                      {p.employeeName}
                    </option>
                  ))}
                </select>

                <button
                  type="button"
                  onClick={() => setShowCharts((v) => !v)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition inline-flex items-center gap-1.5 ${
                    showCharts
                      ? "bg-indigo-600 text-white border-indigo-600"
                      : "bg-indigo-50 text-indigo-700 border-indigo-200 hover:bg-indigo-100"
                  }`}
                >
                  <BarChart3 size={13} />
                  <span>{showCharts ? "Hide Charts" : "Visual Analytics"}</span>
                </button>

                {(selectedTerritoryId ||
                  selectedEmployeeId ||
                  cadence !== "ALL" ||
                  invoiceFrom ||
                  invoiceTo ||
                  invoiceOverdueOnly) && (
                  <button
                    type="button"
                    onClick={resetInvoiceFilters}
                    className="px-3 py-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition"
                  >
                    Reset Scopes
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Toggleable Recharts Visualizations */}
          {showCharts && invoicingSummary && (
            <InvoicingCharts
              cadenceBreakdowns={invoicingSummary.cadenceBreakdowns || []}
              areaBreakdowns={invoicingSummary.areaBreakdowns || []}
            />
          )}

          {/* Financial Analytics Row */}
          {invoicingSummary && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-1">
                <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                  <span>Total Invoiced ({summaryData?.cadence || "ALL"})</span>
                  <Receipt size={15} className="text-indigo-600" />
                </div>
                <p className="text-xl font-display font-bold text-slate-900 tabular-nums">
                  {currency(totalInvoicedAmt)}
                </p>
                <p className="text-[11px] text-slate-500">{summaryData?.totalInvoicesCount ?? 0} tax invoices issued</p>
              </div>

              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                  <span>Collections &amp; Aging</span>
                  <span className="text-[11px] font-bold text-emerald-700">{collectionRatePct}% Paid</span>
                </div>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-[10px] font-bold text-emerald-700 uppercase">Paid</p>
                    <p className="text-sm font-bold text-emerald-700 tabular-nums">{currency(totalPaidAmt)}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] font-bold text-amber-700 uppercase">Unpaid</p>
                    <p className="text-sm font-bold text-amber-700 tabular-nums">{currency(totalUnpaidAmt)}</p>
                  </div>
                </div>
                <div className="h-1.5 bg-amber-100 rounded-full overflow-hidden">
                  <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${collectionRatePct}%` }} />
                </div>
              </div>

              {/* Overdue Aging Buckets Card */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                  <span>Unpaid Aging Buckets</span>
                  <Clock size={14} className="text-amber-600" />
                </div>
                {agingData ? (
                  <div className="space-y-1 text-[11px]">
                    <div className="flex justify-between">
                      <span className="text-slate-500">0–15 Days ({agingData.current0To15Count})</span>
                      <span className="font-bold text-slate-800 tabular-nums">
                        {currency(agingData.current0To15Amount)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">16–30 Days ({agingData.aging16To30Count})</span>
                      <span className="font-bold text-amber-700 tabular-nums">
                        {currency(agingData.aging16To30Amount)}
                      </span>
                    </div>
                    <div className="flex justify-between items-center pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setDimensionView("LIST");
                          setInvoicePaid("");
                          setInvoiceOverdueOnly((v) => !v);
                          setInvoicePage(1);
                        }}
                        className={`font-bold inline-flex items-center gap-1 ${
                          invoiceOverdueOnly ? "text-red-700 underline" : "text-red-600 hover:underline"
                        }`}
                      >
                        30+d Overdue ({agingData.overdue30PlusCount})
                      </button>
                      <span className="font-bold text-red-700 tabular-nums">
                        {currency(agingData.overdue30PlusAmount)}
                      </span>
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-slate-400">No unpaid aging data</p>
                )}
              </div>
            </div>
          )}

          {/* ── VIEW: AREA-WISE BREAKDOWN ── */}
          {dimensionView === "AREA" && (
            <div className="space-y-4">
              {invoicingSummary?.territoryReconciliation && (() => {
                const recon = invoicingSummary.territoryReconciliation;
                const rSum = recon.summary;
                const allReconRows: any[] = recon.rows || [];
                const visibleReconRows = allReconRows.filter((r) => {
                  if (reconFilter === "MISMATCH") return r.crossTerritoryCount > 0 || r.variance !== 0;
                  if (reconFilter === "NO_DIST") return !r.hasMappedDistributor;
                  return true;
                });

                return (
                  <div className="bg-white rounded-2xl shadow-sm border border-amber-200/80 overflow-hidden">
                    <div className="px-6 py-4 border-b border-amber-100 bg-gradient-to-r from-amber-50/70 via-white to-slate-50 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                          <ShieldAlert size={16} className="text-amber-600" />
                          Territory Billing Reconciliation (Chemist vs Distributor)
                        </h3>
                        <p className="text-xs text-slate-500">
                          Flags cross-territory routed invoices &amp; territories with 0 mapped distributors (Taxable vs Grand Total incl. GST)
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5">
                        {(
                          [
                            ["MISMATCH", `Discrepancies (${allReconRows.filter((r) => r.crossTerritoryCount > 0 || r.variance !== 0).length})`],
                            ["NO_DIST", `0 Dist (${rSum.territoriesWithoutDistributor})`],
                            ["ALL", `All (${rSum.totalTerritories})`],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setReconFilter(id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                              reconFilter === id
                                ? "bg-amber-600 text-white border-amber-600"
                                : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 p-4 border-b border-slate-100 bg-slate-50/50 text-xs">
                      <div className="rounded-xl bg-white border border-slate-200 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase text-slate-400">Cross-Territory Invoices</p>
                        <p className={`text-base font-bold mt-0.5 tabular-nums ${rSum.crossTerritoryInvoiceCount > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                          {rSum.crossTerritoryInvoiceCount} / {rSum.totalInvoices}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase text-slate-400">Routed Variance (incl. GST)</p>
                        <p className={`text-base font-bold mt-0.5 tabular-nums ${rSum.routedMismatchAmount > 0 ? "text-red-700" : "text-emerald-700"}`}>
                          {currency(rSum.routedMismatchAmount)}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase text-slate-400">Unmapped Distributor Areas</p>
                        <p className={`text-base font-bold mt-0.5 tabular-nums ${rSum.territoriesWithoutDistributor > 0 ? "text-amber-700" : "text-emerald-700"}`}>
                          {rSum.territoriesWithoutDistributor} / {rSum.totalTerritories}
                        </p>
                      </div>
                      <div className="rounded-xl bg-white border border-slate-200 px-3 py-2">
                        <p className="text-[10px] font-bold uppercase text-slate-400">Taxable vs Grand Total</p>
                        <p className="text-xs font-bold mt-1 text-slate-800 tabular-nums">
                          {currency(rSum.totalTaxableAmount)} <span className="text-slate-400 font-normal">/</span> {currency(rSum.totalGrandAmount)}
                        </p>
                      </div>
                    </div>

                    <div className="overflow-x-auto max-h-80 overflow-y-auto">
                      {visibleReconRows.length === 0 ? (
                        <div className="px-6 py-8 text-center text-xs text-slate-400">
                          No territories match the selected filter.
                        </div>
                      ) : (
                        <table className="w-full text-xs min-w-[760px]">
                          <thead className="sticky top-0 bg-slate-50 z-10 border-b border-slate-200">
                            <tr className="text-left text-[10px] text-slate-500 uppercase tracking-wider">
                              <th className="px-4 py-2.5 font-bold">Territory</th>
                              <th className="px-4 py-2.5 font-bold text-center">Distributors</th>
                              <th className="px-4 py-2.5 font-bold text-right">By Chemist Terr</th>
                              <th className="px-4 py-2.5 font-bold text-right">By Distributor Terr</th>
                              <th className="px-4 py-2.5 font-bold text-right">Variance</th>
                              <th className="px-4 py-2.5 font-bold text-center">Cross-Terr Inv</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100">
                            {visibleReconRows.map((r: any) => (
                              <tr key={r.territoryId} className="hover:bg-amber-50/30">
                                <td className="px-4 py-2.5">
                                  <p className="font-bold text-slate-900">{r.territoryName}</p>
                                  <p className="text-[10px] text-slate-400">{r.region} · {r.zone}</p>
                                </td>
                                <td className="px-4 py-2.5 text-center">
                                  {r.hasMappedDistributor ? (
                                    <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                                      {r.distributorCount} Dist
                                    </span>
                                  ) : (
                                    <span className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                      0 Dist — Unmapped
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums">
                                  <p className="font-bold text-slate-900">{currency(r.chemistGrandTotal)}</p>
                                  <p className="text-[10px] text-slate-400">Taxable {currency(r.chemistTaxableTotal)} · {r.chemistInvoiceCount} inv</p>
                                </td>
                                <td className="px-4 py-2.5 text-right tabular-nums">
                                  <p className="font-bold text-slate-900">{currency(r.distributorGrandTotal)}</p>
                                  <p className="text-[10px] text-slate-400">Taxable {currency(r.distributorTaxableTotal)} · {r.distributorInvoiceCount} inv</p>
                                </td>
                                <td className={`px-4 py-2.5 text-right font-bold tabular-nums ${r.variance > 0 ? "text-emerald-700" : r.variance < 0 ? "text-red-700" : "text-slate-400"}`}>
                                  {r.variance > 0 ? "+" : ""}{currency(r.variance)}
                                </td>
                                <td className="px-4 py-2.5 text-center font-bold tabular-nums">
                                  <span className={r.crossTerritoryCount > 0 ? "text-amber-700" : "text-slate-400"}>
                                    {r.crossTerritoryCount}
                                  </span>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}
                    </div>
                  </div>
                );
              })()}

              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-x-auto">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                    <MapPin size={16} className="text-emerald-600" />
                    Area-Wise Invoicing &amp; Recovery Breakdown
                  </h3>
                  <p className="text-xs text-slate-500">
                    Territory &amp; beat breakdown of billed revenue, recovery %, and unbilled backlog
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-500">
                  {(invoicingSummary?.areaBreakdowns || []).length} Areas
                </span>
              </div>

              {summaryLoading ? (
                <div className="flex justify-center py-16">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
                </div>
              ) : (invoicingSummary?.areaBreakdowns || []).length === 0 ? (
                <div className="px-6 py-12 text-center text-slate-400">
                  <MapPin size={32} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-sm font-medium">No area data found for this selection.</p>
                </div>
              ) : (
                <table className="w-full text-sm min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-50 text-left text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      <th className="px-6 py-3 font-bold">Territory &amp; Sub-Area</th>
                      <th className="px-6 py-3 font-bold text-right">Invoiced Revenue</th>
                      <th className="px-6 py-3 font-bold text-center">Invoices</th>
                      <th className="px-6 py-3 font-bold">Paid vs Unpaid</th>
                      <th className="px-6 py-3 font-bold text-center">Pending Orders</th>
                      <th className="px-6 py-3 font-bold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(invoicingSummary?.areaBreakdowns || []).map((area: any) => {
                      const areaPaidPct =
                        area.totalInvoiced > 0 ? clampPct((area.paidAmount / area.totalInvoiced) * 100) : 0;
                      return (
                        <tr
                          key={`${area.territoryId}_${area.subArea || "all"}`}
                          className="hover:bg-slate-50 transition-colors"
                        >
                          <td className="px-6 py-4">
                            <p className="font-bold text-slate-900">{area.territoryName}</p>
                            {area.subArea ? (
                              <span className="inline-flex items-center gap-0.5 mt-1 px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 font-semibold text-[10px] border border-emerald-200">
                                <MapPin size={9} /> {area.subArea}
                              </span>
                            ) : (
                              <span className="text-[10px] text-slate-400 italic">Entire Territory</span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-slate-900 tabular-nums">
                            {currency(area.totalInvoiced)}
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-slate-600">{area.invoiceCount}</td>
                          <td className="px-6 py-4 min-w-[180px]">
                            <div className="flex justify-between text-[11px] font-semibold mb-1">
                              <span className="text-emerald-700">{currency(area.paidAmount)}</span>
                              <span className="text-amber-700">{currency(area.unpaidAmount)}</span>
                            </div>
                            <div className="h-1.5 bg-amber-100 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${areaPaidPct}%` }} />
                            </div>
                          </td>
                          <td className="px-6 py-4 text-center">
                            {area.pendingOrdersCount > 0 ? (
                              <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800">
                                {area.pendingOrdersCount} ({currency(area.pendingOrdersAmount)})
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            <button
                              type="button"
                              onClick={() => {
                                setSelectedTerritoryId(area.territoryId);
                                setDimensionView("LIST");
                              }}
                              className="text-xs font-bold text-indigo-600 hover:underline"
                            >
                              View Invoices →
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
              </div>
            </div>
          )}

          {/* ── VIEW: PERSON-WISE BREAKDOWN ── */}
          {dimensionView === "PERSON" && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-x-auto">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                    <Users size={16} className="text-indigo-600" />
                    Person-Wise (MR) Invoicing &amp; Collections Performance
                  </h3>
                  <p className="text-xs text-slate-500">
                    Individual rep invoicing revenue, collection recovery ratio, and pending order backlog
                  </p>
                </div>
                <span className="text-xs font-bold text-slate-500">
                  {(invoicingSummary?.personBreakdowns || []).length} Sales Reps
                </span>
              </div>

              {summaryLoading ? (
                <div className="flex justify-center py-16">
                  <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
                </div>
              ) : (invoicingSummary?.personBreakdowns || []).length === 0 ? (
                <div className="px-6 py-12 text-center text-slate-400">
                  <Users size={32} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-sm font-medium">No sales representatives found for this selection.</p>
                </div>
              ) : (
                <table className="w-full text-sm min-w-[700px]">
                  <thead>
                    <tr className="bg-slate-50 text-left text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                      <th className="px-6 py-3 font-bold">Sales Representative</th>
                      <th className="px-6 py-3 font-bold text-right">Invoiced Revenue</th>
                      <th className="px-6 py-3 font-bold text-center">Invoices</th>
                      <th className="px-6 py-3 font-bold">Paid vs Unpaid</th>
                      <th className="px-6 py-3 font-bold text-center">Pending Orders</th>
                      <th className="px-6 py-3 font-bold text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {(invoicingSummary?.personBreakdowns || []).map((person: any) => {
                      const paidPct =
                        person.totalInvoiced > 0 ? clampPct((person.paidAmount / person.totalInvoiced) * 100) : 0;
                      return (
                        <tr key={person.employeeId} className="hover:bg-slate-50 transition-colors">
                          <td className="px-6 py-4">
                            <p className="font-bold text-slate-900">{person.employeeName}</p>
                            <div className="flex items-center gap-1.5 mt-0.5">
                              <span className="inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                                {person.role || "MR"}
                              </span>
                              {person.phone && <span className="text-[11px] text-slate-400">· {person.phone}</span>}
                            </div>
                          </td>
                          <td className="px-6 py-4 text-right font-bold text-slate-900 tabular-nums">
                            {currency(person.totalInvoiced)}
                          </td>
                          <td className="px-6 py-4 text-center font-bold text-slate-600">{person.invoiceCount}</td>
                          <td className="px-6 py-4 min-w-[180px]">
                            <div className="flex justify-between text-[11px] font-semibold mb-1">
                              <span className="text-emerald-700">{currency(person.paidAmount)}</span>
                              <span className="text-amber-700">{currency(person.unpaidAmount)}</span>
                            </div>
                            <div className="h-1.5 bg-amber-100 rounded-full overflow-hidden">
                              <div className="h-full bg-emerald-500 rounded-full" style={{ width: `${paidPct}%` }} />
                            </div>
                          </td>
                          <td className="px-6 py-4 text-center">
                            {person.pendingOrdersCount > 0 ? (
                              <span className="inline-flex px-2.5 py-1 rounded-full text-xs font-bold bg-purple-100 text-purple-800">
                                {person.pendingOrdersCount} ({currency(person.pendingOrdersAmount)})
                              </span>
                            ) : (
                              <span className="text-xs text-slate-400">0</span>
                            )}
                          </td>
                          <td className="px-6 py-4 text-right whitespace-nowrap">
                            {person.pendingOrdersCount > 0 ? (
                              <button
                                type="button"
                                disabled={batchGenerating}
                                onClick={() => triggerBatchInvoicing({ employeeId: person.employeeId })}
                                className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 px-3 py-1.5 rounded-lg transition disabled:opacity-50"
                              >
                                <FileCheck size={12} /> Generate ({person.pendingOrdersCount})
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedEmployeeId(person.employeeId);
                                  setDimensionView("LIST");
                                }}
                                className="text-xs font-bold text-indigo-600 hover:underline"
                              >
                                View Invoices →
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </div>
          )}

          {/* ── VIEW: TIMELINE BUCKETS (cadenceBreakdowns) ── */}
          {dimensionView === "TIMELINE" && (
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-display font-bold text-slate-900 flex items-center gap-2">
                    <BarChart3 size={16} className="text-indigo-600" />
                    Invoicing Cadence Timeline ({summaryData?.cadence || "MONTHLY"} Buckets)
                  </h3>
                  <p className="text-xs text-slate-500">Period-over-period invoiced volume and payment settlement trend</p>
                </div>
              </div>

              {(invoicingSummary?.cadenceBreakdowns || []).length === 0 ? (
                <div className="px-6 py-12 text-center text-slate-400">
                  <BarChart3 size={30} className="mx-auto mb-2 text-slate-300" />
                  <p className="text-sm font-medium">No cadence timeline buckets found.</p>
                </div>
              ) : (
                <div className="p-5 space-y-3">
                  {(() => {
                    const buckets: any[] = invoicingSummary?.cadenceBreakdowns || [];
                    const maxBucketAmt = Math.max(...buckets.map((b) => Number(b.invoicedAmount) || 0), 1);
                    return buckets.map((b) => {
                      const widthPct = clampPct(((Number(b.invoicedAmount) || 0) / maxBucketAmt) * 100);
                      const paidPct = b.invoicedAmount > 0 ? clampPct((b.paidAmount / b.invoicedAmount) * 100) : 0;
                      return (
                        <div key={b.bucketKey} className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/40 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <p className="font-bold text-sm text-slate-900">{b.bucketLabel}</p>
                              <p className="text-[11px] text-slate-500">
                                {b.invoiceCount} invoices · Paid {currency(b.paidAmount)} ({paidPct}%) · Unpaid{" "}
                                {currency(b.unpaidAmount)}
                              </p>
                            </div>
                            <p className="text-base font-display font-bold text-slate-900 tabular-nums">
                              {currency(b.invoicedAmount)}
                            </p>
                          </div>
                          <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-indigo-500 to-emerald-500 rounded-full"
                              style={{ width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    });
                  })()}
                </div>
              )}
            </div>
          )}

          {/* ── VIEW: INVOICES LIST (With Search, Collect Payment, Bulk Print, Read-Only Profit & Pagination) ── */}
          {dimensionView === "LIST" && (
            <div className="space-y-3.5">
              <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
                <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
                  <input
                    type="text"
                    name="q"
                    data-testid="invoice-search-q"
                    value={invoiceQ}
                    onChange={(e) => {
                      setInvoiceQ(e.target.value);
                      setInvoicePage(1);
                    }}
                    placeholder="Search invoice no. or customer…"
                    className="flex-1 min-w-[200px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  <input
                    type="text"
                    name="customer"
                    data-testid="invoice-search-customer"
                    value={invoiceCustomer}
                    onChange={(e) => {
                      setInvoiceCustomer(e.target.value);
                      setInvoicePage(1);
                    }}
                    placeholder="Customer name (e.g. Chemist)"
                    className="min-w-[180px] px-3 py-2 text-sm border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
                  />
                  <SearchableSelect
                    name="paid"
                    data-testid="invoice-search-paid"
                    value={invoicePaid}
                    onChange={(e) => {
                      setInvoicePaid(e.target.value as "" | "true" | "false");
                      setInvoiceOverdueOnly(false);
                      setInvoicePage(1);
                    }}
                    className="min-w-[150px]"
                    placeholder="All Invoices"
                  >
                    <option value="">All Invoices</option>
                    <option value="true">Paid Only</option>
                    <option value="false">Unpaid Only</option>
                  </SearchableSelect>

                  <button
                    type="button"
                    onClick={() => {
                      setInvoiceOverdueOnly((v) => !v);
                      setInvoicePage(1);
                    }}
                    className={`px-3 py-2 rounded-xl text-xs font-bold border transition ${
                      invoiceOverdueOnly
                        ? "bg-red-600 text-white border-red-600"
                        : "bg-red-50 text-red-700 border-red-200 hover:bg-red-100"
                    }`}
                  >
                    Overdue &gt;30d
                  </button>

                  {checkedBatchPrintOrderIds.length > 0 && (
                    <Link
                      href={`/invoices/batch-print?ids=${checkedBatchPrintOrderIds.join(",")}`}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold shadow-sm"
                    >
                      <Printer size={13} />
                      Bulk Print ({checkedBatchPrintOrderIds.length})
                    </Link>
                  )}

                  {(invoiceQ ||
                    invoiceCustomer ||
                    invoicePaid ||
                    invoiceOverdueOnly ||
                    invoiceFrom ||
                    invoiceTo ||
                    selectedTerritoryId ||
                    selectedEmployeeId ||
                    cadence !== "ALL") && (
                    <button
                      type="button"
                      onClick={resetInvoiceFilters}
                      className="px-3 py-2 text-xs font-bold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-xl transition-colors"
                    >
                      Clear All Filters
                    </button>
                  )}
                </div>

                {/* Admin Read-Only Profit Intelligence Banner (With Separate Our vs PCD Profit Reporting) */}
                {role === "ADMIN" && invoiceTotals && (
                  <div className="px-5 py-3.5 bg-gradient-to-r from-slate-50 to-emerald-50/50 border-b border-slate-100 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <p data-testid="invoice-total-profit" className="font-semibold text-slate-700">
                          Total profit (all matching invoices, not just this page):{" "}
                          <span className={`font-bold ${profitColor(invoiceTotals.profitAmount)}`}>
                            {currency(invoiceTotals.profitAmount)}
                          </span>
                        </p>
                        {typeof invoiceTotals.purchaseProfitAmount === "number" && invoiceTotals.purchaseCostComplete && (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-bold text-[10px]">
                            Exact Mfg Profit: {currency(invoiceTotals.purchaseProfitAmount)}
                          </span>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-slate-500">
                        <span>
                          Revenue: <strong className="text-slate-800">{currency(invoiceTotals.revenue)}</strong>
                        </span>
                        {typeof invoiceTotals.cost === "number" && (
                          <span>
                            Est. Cost: <strong className="text-slate-700">{currency(invoiceTotals.cost)}</strong>
                          </span>
                        )}
                        {invoiceTotals.revenue > 0 && (
                          <span>
                            Avg Margin:{" "}
                            <strong className={profitColor(invoiceTotals.profitAmount)}>
                              {((invoiceTotals.profitAmount / invoiceTotals.revenue) * 100).toFixed(1)}%
                            </strong>
                          </span>
                        )}
                        <span className="text-emerald-700 font-semibold">✓ Certified Read-Only (0 DB writes)</span>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                      <div
                        data-testid="company-profit-breakdown"
                        className="rounded-xl bg-white border border-emerald-200/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-700 block">
                            Our Product Profit (Company PTR)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Rev {currency(invoiceTotals.companyRevenue ?? 0)} · Cost {currency(invoiceTotals.companyCost ?? 0)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className={`text-sm font-extrabold tabular-nums ${profitColor(invoiceTotals.companyProfitAmount ?? 0)}`}>
                            {currency(invoiceTotals.companyProfitAmount ?? 0)}
                          </span>
                          <span className="block text-[10px] font-bold text-slate-500 tabular-nums">
                            Margin {(invoiceTotals.companyProfitPct ?? 0).toFixed(1)}%
                          </span>
                        </div>
                      </div>

                      <div
                        data-testid="pcd-profit-breakdown"
                        className="rounded-xl bg-white border border-indigo-200/80 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2"
                      >
                        <div>
                          <span className="text-[10px] font-extrabold uppercase tracking-wider text-indigo-700 block">
                            PCD Product Profit (Exclusive PCD)
                          </span>
                          <span className="text-[11px] text-slate-500">
                            Rev {currency(invoiceTotals.pcdRevenue ?? 0)} · Cost {currency(invoiceTotals.pcdCost ?? 0)}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className={`text-sm font-extrabold tabular-nums ${profitColor(invoiceTotals.pcdProfitAmount ?? 0)}`}>
                            {currency(invoiceTotals.pcdProfitAmount ?? 0)}
                          </span>
                          <span className="block text-[10px] font-bold text-slate-500 tabular-nums">
                            Margin {(invoiceTotals.pcdProfitPct ?? 0).toFixed(1)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {invoicesLoading ? (
                  <div className="flex justify-center items-center py-20">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
                  </div>
                ) : invoices.length === 0 ? (
                  <div className="px-6 py-12 text-center text-slate-400">
                    <Receipt size={32} className="mx-auto mb-2 text-slate-300" />
                    <p className="text-sm font-medium">No invoices found for the selected cadence or filters.</p>
                  </div>
                ) : (
                  <>
                    {/* Desktop Table */}
                    <div className="hidden lg:block overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-slate-50 text-left text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                            <th className="px-3.5 py-3 w-9">
                              <input
                                type="checkbox"
                                checked={invoices.length > 0 && checkedBatchPrintOrderIds.length === invoices.length}
                                onChange={(e) => {
                                  const next: Record<string, boolean> = {};
                                  if (e.target.checked) {
                                    for (const inv of invoices) next[inv.orderId] = true;
                                  }
                                  setSelectedInvoiceOrderIds(next);
                                }}
                                aria-label="Select all invoices on page for bulk print"
                                className="rounded border-slate-300 text-slate-900"
                              />
                            </th>
                            <th className="px-4 py-3 font-bold">Invoice No</th>
                            <th className="px-4 py-3 font-bold min-w-[200px] max-w-[260px]">Chemist (Customer)</th>
                            <th className="px-4 py-3 font-bold">Prescribed Doctor</th>
                            <th className="px-4 py-3 font-bold">Booked By</th>
                            <th className="px-4 py-3 font-bold text-right">Amount</th>
                            {role === "ADMIN" && <th className="px-4 py-3 font-bold text-right">Profit (₹)</th>}
                            {role === "ADMIN" && <th className="px-4 py-3 font-bold text-right">Margin %</th>}
                            <th className="px-3.5 py-3 font-bold text-center">Status</th>
                            <th className="px-4 py-3 font-bold">Date</th>
                            <th className="px-4 py-3 font-bold text-right">Actions</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {invoices.map((inv) => {
                            const isProfitOpen = Boolean(expandedInvoiceIds[inv.id]);
                            const chemistObj = inv.order?.chemist;
                            return (
                              <React.Fragment key={inv.id}>
                                <tr className="hover:bg-slate-50/80 transition-colors">
                                  <td className="px-3.5 py-4 align-top">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(selectedInvoiceOrderIds[inv.orderId])}
                                      onChange={(e) =>
                                        setSelectedInvoiceOrderIds((prev) => ({
                                          ...prev,
                                          [inv.orderId]: e.target.checked,
                                        }))
                                      }
                                      aria-label={`Select invoice ${inv.invoiceNo}`}
                                      className="mt-1 rounded border-slate-300 text-slate-900"
                                    />
                                  </td>

                                  <td className="px-4 py-4 align-top">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <Link
                                        href={`/invoices/${inv.orderId}`}
                                        className="font-mono font-bold text-indigo-600 hover:text-indigo-800 hover:underline inline-flex items-center gap-1.5"
                                      >
                                        {inv.invoiceNo}
                                        <Printer size={11} />
                                      </Link>
                                      {inv.billingScope === "MIXED" && (
                                        <span className="px-1.5 py-0.5 rounded bg-violet-100 text-violet-800 text-[9px] font-extrabold uppercase">
                                          OUR + PCD
                                        </span>
                                      )}
                                      {inv.billingScope === "PCD" && (
                                        <span className="px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-800 text-[9px] font-extrabold uppercase">
                                          PCD
                                        </span>
                                      )}
                                    </div>
                                    <p className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[160px]">
                                      {inv.order?.distributor?.name || "Unknown Distributor"}
                                    </p>
                                  </td>

                                  <td className="px-4 py-4 align-top min-w-[200px] max-w-[260px]">
                                    <p className="font-bold text-slate-900 leading-snug">
                                      {chemistObj?.name && !/^(address|name|shop|store|n\/?a|unknown|customer|chemist|-+|\.+)$/i.test(chemistObj.name.trim())
                                        ? chemistObj.name
                                        : inv.partyName || chemistObj?.name || "Unknown Chemist"}
                                    </p>
                                    <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                      {chemistObj?.territory?.name && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-sky-50 text-sky-800 font-bold text-[10px] border border-sky-200">
                                          <MapPin size={9} />
                                          {chemistObj.territory.name}
                                        </span>
                                      )}
                                      {chemistObj?.subArea && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-700 font-bold text-[10px] border border-emerald-200">
                                          {chemistObj.subArea}
                                        </span>
                                      )}
                                      {chemistObj?.beatName && (
                                        <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 font-medium text-[9px] border border-blue-200">
                                          Beat: {chemistObj.beatName}
                                        </span>
                                      )}
                                    </div>
                                  </td>

                                  <td className="px-4 py-4 align-top">
                                    {inv.order?.doctor ? (
                                      <div>
                                        <p className="font-bold text-purple-950 text-xs flex items-center gap-1">
                                          <Stethoscope size={12} className="text-purple-600 shrink-0" />
                                          Dr. {inv.order.doctor.fullName}
                                        </p>
                                        <p className="text-[10px] text-slate-500 mt-0.5">
                                          {inv.order.doctor.primarySpecialty || "Specialist"}
                                        </p>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400 italic">Direct Counter Sale</span>
                                    )}
                                  </td>

                                  <td className="px-4 py-4 align-top">
                                    {inv.order?.employee ? (
                                      <div>
                                        <p className="font-semibold text-slate-800 text-xs">
                                          {inv.order.employee.firstName} {inv.order.employee.lastName}
                                        </p>
                                        <span className="text-[10px] text-slate-400">
                                          {inv.order.employee.user?.role || inv.order.employee.role || "Sales Rep"}
                                        </span>
                                      </div>
                                    ) : (
                                      <span className="text-xs text-slate-400">Central Booking</span>
                                    )}
                                  </td>

                                  <td className="px-4 py-4 align-top text-right font-bold text-slate-900 tabular-nums">
                                    {currency(inv.amount)}
                                  </td>

                                  {role === "ADMIN" && (
                                    <td
                                      className={`px-4 py-4 align-top text-right font-bold tabular-nums ${profitColor(
                                        inv.profitAmount
                                      )}`}
                                    >
                                      <button
                                        type="button"
                                        onClick={() =>
                                          setExpandedInvoiceIds((prev) => ({ ...prev, [inv.id]: !prev[inv.id] }))
                                        }
                                        className="hover:underline inline-flex items-center gap-1"
                                        title="Click for SKU margin breakdown"
                                      >
                                        {currency(inv.profitAmount)}
                                        {isProfitOpen ? <ChevronUp size={11} /> : <ChevronDown size={11} />}
                                      </button>
                                      {(inv.billingScope === "MIXED" || (inv.pcdRevenue ?? 0) > 0) && (
                                        <div className="text-[10px] font-semibold mt-0.5 space-x-1.5">
                                          {(inv.companyRevenue ?? 0) > 0 && (
                                            <span className="text-emerald-700">
                                              Our {currency(inv.companyProfitAmount ?? 0)}
                                            </span>
                                          )}
                                          {(inv.pcdRevenue ?? 0) > 0 && (
                                            <span className="text-indigo-700">
                                              PCD {currency(inv.pcdProfitAmount ?? 0)}
                                            </span>
                                          )}
                                        </div>
                                      )}
                                    </td>
                                  )}

                                  {role === "ADMIN" && (
                                    <td
                                      className={`px-4 py-4 align-top text-right font-bold tabular-nums ${
                                        inv.profitPct == null ? "text-slate-400" : profitColor(inv.profitPct)
                                      }`}
                                    >
                                      {inv.profitPct == null ? "—" : `${inv.profitPct.toFixed(1)}%`}
                                    </td>
                                  )}

                                  <td className="px-3.5 py-4 align-top text-center">
                                    <span
                                      className={`inline-flex px-2.5 py-1 rounded-full text-[10px] font-bold uppercase ${
                                        inv.paid ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                                      }`}
                                    >
                                      {inv.paid ? "Paid" : "Unpaid"}
                                    </span>
                                  </td>

                                  <td className="px-4 py-4 align-top text-slate-500 text-xs whitespace-nowrap">
                                    {new Date(inv.createdAt).toLocaleDateString("en-IN", {
                                      day: "2-digit",
                                      month: "short",
                                      year: "numeric",
                                    })}
                                  </td>

                                  <td className="px-4 py-4 align-top text-right whitespace-nowrap">
                                    <div className="inline-flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setInspectProfitItems(inv.profitItems);
                                          setInspectOrderId(inv.orderId);
                                        }}
                                        className="text-slate-600 hover:bg-slate-100 p-1.5 rounded-lg transition-colors"
                                        title="Inspect Invoice & Dispatch"
                                      >
                                        <Eye size={14} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleShareInvoiceWhatsApp(inv)}
                                        className="text-emerald-600 hover:bg-emerald-50 p-1.5 rounded-lg transition-colors"
                                        title="Send Invoice on WhatsApp"
                                      >
                                        <Share2 size={14} />
                                      </button>
                                      {!inv.paid && chemistObj?.id && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setCollectTarget({
                                              chemistId: chemistObj.id,
                                              chemistName: chemistObj.name,
                                              invoiceId: inv.id,
                                              invoiceNo: inv.invoiceNo,
                                              suggestedAmount: Number(inv.grandTotal ?? inv.amount),
                                            })
                                          }
                                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-700 border border-teal-200 text-xs font-bold"
                                          title="Record Payment Collection"
                                        >
                                          <Wallet size={12} /> Collect
                                        </button>
                                      )}
                                      {(() => {
                                        const invWin = isMrOnly ? getMrInvoiceEditWindow(inv.createdAt) : null;
                                        if (isAdmin) {
                                          return (
                                            <button
                                              onClick={() => setEditInvoiceId(inv.id)}
                                              className="text-indigo-600 hover:bg-indigo-50 px-2 py-1.5 rounded-lg transition-colors font-semibold text-xs"
                                              title="Edit Invoice Details & Line Items"
                                            >
                                              Edit
                                            </button>
                                          );
                                        }
                                        if (isMrOnly && invWin?.canEdit) {
                                          return (
                                            <button
                                              onClick={() => setEditInvoiceId(inv.id)}
                                              className="text-indigo-600 hover:bg-indigo-50 px-2 py-1.5 rounded-lg transition-colors font-semibold text-xs"
                                              title={`Editable within 2 days of generation (${invWin.hoursRemaining}h left)`}
                                            >
                                              Edit ({invWin.hoursRemaining}h)
                                            </button>
                                          );
                                        }
                                        if (isMrOnly && invWin && !invWin.canEdit) {
                                          return (
                                            <span
                                              className="text-[10px] font-semibold text-slate-400 px-1.5"
                                              title="Edit window expired (2 days max after generation)"
                                            >
                                              Locked (&gt;2d)
                                            </span>
                                          );
                                        }
                                        return null;
                                      })()}
                                      {(() => {
                                const invWin = isMrOnly ? getMrInvoiceEditWindow(inv.createdAt) : null;
                                if (isAdmin || (isMrOnly && invWin?.canEdit)) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setEditInvoiceId(inv.id)}
                                      className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
                                    >
                                      {invWin ? `Edit (${invWin.hoursRemaining}h)` : "Edit"}
                                    </button>
                                  );
                                }
                                return null;
                              })()}
                              {canManageInvoices && (
                                        <button
                                          disabled={invoiceBusyId === inv.id}
                                          onClick={() => togglePaid(inv)}
                                          className="text-slate-600 hover:bg-slate-100 px-2 py-1.5 rounded-lg transition-colors font-semibold text-xs disabled:opacity-50"
                                        >
                                          {invoiceBusyId === inv.id ? "…" : `Mark ${inv.paid ? "Unpaid" : "Paid"}`}
                                        </button>
                                      )}
                                      {canDeleteInvoices && (
                                        <button
                                          onClick={() => {
                                            setDeleteInvoice(inv);
                                            setDeleteInvoiceError(null);
                                          }}
                                          className="text-red-600 hover:bg-red-50 px-2 py-1.5 rounded-lg transition-colors font-semibold text-xs"
                                        >
                                          Delete
                                        </button>
                                      )}
                                    </div>
                                  </td>
                                </tr>

                                {/* Admin Per-SKU Margin Breakdown Drawer */}
                                {role === "ADMIN" && isProfitOpen && inv.profitItems && inv.profitItems.length > 0 && (
                                  <tr className="bg-slate-50/70">
                                    <td colSpan={11} className="px-8 py-3">
                                      <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
                                        <table className="w-full text-xs">
                                          <thead>
                                            <tr className="bg-slate-100/80 text-slate-500 uppercase tracking-wider text-[10px]">
                                              <th className="px-3 py-2 text-left">SKU</th>
                                              <th className="px-3 py-2 text-right">Qty (+Free)</th>
                                              <th className="px-3 py-2 text-right">Billed Rate</th>
                                              <th className="px-3 py-2 text-right">Cost Basis</th>
                                              <th className="px-3 py-2 text-left">Source</th>
                                              <th className="px-3 py-2 text-right">Revenue</th>
                                              <th className="px-3 py-2 text-right">Cost</th>
                                              <th className="px-3 py-2 text-right">Line Profit</th>
                                            </tr>
                                          </thead>
                                          <tbody className="divide-y divide-slate-100">
                                            {inv.profitItems.map((pi, idx) => (
                                              <tr key={pi.id || idx}>
                                                <td className="px-3 py-2 font-bold text-slate-800">
                                                  <span>{pi.productName}</span>
                                                  <span
                                                    className={`ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-extrabold uppercase ${
                                                      pi.inventoryScope === "PCD"
                                                        ? "bg-indigo-100 text-indigo-800"
                                                        : "bg-emerald-100 text-emerald-800"
                                                    }`}
                                                  >
                                                    {pi.inventoryScope === "PCD" ? "PCD" : "OUR"}
                                                  </span>
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums">
                                                  {pi.quantity}
                                                  {pi.freeQty > 0 && (
                                                    <span className="text-emerald-700 font-semibold">
                                                      {" "}
                                                      (+{pi.freeQty})
                                                    </span>
                                                  )}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums">
                                                  {currency(pi.billedPrice)}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums">
                                                  {currency(pi.costBasis)}
                                                </td>
                                                <td className="px-3 py-2">
                                                  <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-mono">
                                                    {pi.costBasisSource}
                                                  </span>
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums">
                                                  {currency(pi.lineRevenue)}
                                                </td>
                                                <td className="px-3 py-2 text-right tabular-nums">
                                                  {currency(pi.lineCost)}
                                                </td>
                                                <td
                                                  className={`px-3 py-2 text-right font-bold tabular-nums ${profitColor(
                                                    pi.lineProfit
                                                  )}`}
                                                >
                                                  {currency(pi.lineProfit)}
                                                  {pi.lineProfitPct != null && ` (${pi.lineProfitPct.toFixed(1)}%)`}
                                                </td>
                                              </tr>
                                            ))}
                                          </tbody>
                                        </table>
                                      </div>
                                    </td>
                                  </tr>
                                )}
                              </React.Fragment>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Invoice Cards */}
                    <div className="lg:hidden divide-y divide-slate-100">
                      {invoices.map((inv) => {
                        const chemistObj = inv.order?.chemist;
                        const displayChemistName =
                          chemistObj?.name &&
                          !/^(address|name|shop|store|n\/?a|unknown|customer|chemist|-+|\.+)$/i.test(
                            chemistObj.name.trim()
                          )
                            ? chemistObj.name
                            : inv.partyName || chemistObj?.name || "Unknown Chemist";
                        return (
                          <div key={inv.id} className="p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <Link
                                  href={`/invoices/${inv.orderId}`}
                                  className="font-mono font-bold text-xs text-indigo-600 inline-flex items-center gap-1"
                                >
                                  {inv.invoiceNo} <Printer size={11} />
                                </Link>
                                <p className="font-bold text-sm text-slate-900 mt-0.5 leading-snug">
                                  {displayChemistName}
                                </p>
                                <p className="text-[11px] text-slate-500">
                                  {inv.order?.distributor?.name || "—"} ·{" "}
                                  {new Date(inv.createdAt).toLocaleDateString("en-IN", { day: "2-digit", month: "short" })}
                                </p>
                              </div>
                              <div className="text-right shrink-0">
                                <p className="font-bold text-sm text-slate-900 tabular-nums">{currency(inv.amount)}</p>
                                <span
                                  className={`inline-flex mt-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase ${
                                    inv.paid ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-800"
                                  }`}
                                >
                                  {inv.paid ? "Paid" : "Unpaid"}
                                </span>
                              </div>
                            </div>
                            <div className="grid grid-cols-2 sm:flex sm:flex-wrap sm:justify-end gap-2 pt-1">
                              <Link
                                href={`/invoices/${inv.orderId}`}
                                className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold inline-flex items-center justify-center gap-1.5"
                              >
                                <Printer size={13} /> Print A4
                              </Link>
                              <button
                                type="button"
                                onClick={() => {
                                  setInspectProfitItems(inv.profitItems);
                                  setInspectOrderId(inv.orderId);
                                }}
                                className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                              >
                                Inspect
                              </button>
                              {!inv.paid && chemistObj?.id && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCollectTarget({
                                      chemistId: chemistObj.id,
                                      chemistName: displayChemistName,
                                      invoiceId: inv.id,
                                      invoiceNo: inv.invoiceNo,
                                      suggestedAmount: Number(inv.grandTotal ?? inv.amount),
                                    })
                                  }
                                  className="min-h-[40px] px-3 py-2 rounded-xl bg-teal-50 text-teal-700 border border-teal-200 text-xs font-bold"
                                >
                                  Collect
                                </button>
                              )}
                              {(() => {
                                const invWin = isMrOnly ? getMrInvoiceEditWindow(inv.createdAt) : null;
                                if (isAdmin || (isMrOnly && invWin?.canEdit)) {
                                  return (
                                    <button
                                      type="button"
                                      onClick={() => setEditInvoiceId(inv.id)}
                                      className="min-h-[40px] px-3 py-2 rounded-xl bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold"
                                    >
                                      {invWin ? `Edit (${invWin.hoursRemaining}h)` : "Edit"}
                                    </button>
                                  );
                                }
                                return null;
                              })()}
                              {canManageInvoices && (
                                <button
                                  disabled={invoiceBusyId === inv.id}
                                  onClick={() => togglePaid(inv)}
                                  className="min-h-[40px] px-3 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-semibold"
                                >
                                  Mark {inv.paid ? "Unpaid" : "Paid"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </>
                )}
              </div>

              {/* Invoices Pagination Controls */}
              {invoicePagination && invoicePagination.totalPages > 1 && (
                <div className="flex justify-center items-center gap-2 pt-1">
                  <button
                    disabled={invoicePage <= 1}
                    onClick={() => setInvoicePage((p) => Math.max(1, p - 1))}
                    className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-semibold text-slate-500 px-3 py-1.5">
                    Page {invoicePagination.page} of {invoicePagination.totalPages} · {invoicePagination.total} total
                  </span>
                  <button
                    disabled={invoicePage >= invoicePagination.totalPages}
                    onClick={() => setInvoicePage((p) => p + 1)}
                    className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════
          TAB 3: COMPLETE LEDGER HISTORY (Server-Paginated & Filterable)
      ═══════════════════════════════════════════════════════════════════════ */}
      {activeTab === "history" && (
        <div className="space-y-3.5">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-4 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(["ALL", "ORDER", "INVOICE", "COLLECTION"] as const).map((tp) => (
                  <button
                    key={tp}
                    type="button"
                    onClick={() => {
                      setHistoryPage(1);
                      setHistoryTypeFilter(tp);
                    }}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold transition ${
                      historyTypeFilter === tp
                        ? "bg-slate-900 text-white"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {tp === "ALL" ? "All Activity" : tp}
                  </button>
                ))}
              </div>

              <div className="relative w-full md:w-72">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => {
                    setHistoryPage(1);
                    setHistorySearch(e.target.value);
                  }}
                  placeholder="Search reference no, chemist, note…"
                  className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-xl outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-500"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100 text-xs">
              <div className="flex items-center justify-between bg-sky-50/70 border border-sky-100 rounded-xl px-3.5 py-2">
                <span className="font-semibold text-sky-900">Orders Logged</span>
                <span className="font-bold text-sky-700 tabular-nums">{currency(historyTotals.ordersAmt)}</span>
              </div>
              <div className="flex items-center justify-between bg-indigo-50/70 border border-indigo-100 rounded-xl px-3.5 py-2">
                <span className="font-semibold text-indigo-900">Invoices Issued</span>
                <span className="font-bold text-indigo-700 tabular-nums">{currency(historyTotals.invoicedAmt)}</span>
              </div>
              <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-100 rounded-xl px-3.5 py-2">
                <span className="font-semibold text-emerald-900">Payments Collected</span>
                <span className="font-bold text-emerald-700 tabular-nums">{currency(historyTotals.collectedAmt)}</span>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-x-auto">
            {historyLoading ? (
              <div className="flex justify-center items-center py-20">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
              </div>
            ) : history.length === 0 ? (
              <div className="px-6 py-12 text-center text-slate-400">
                <History size={32} className="mx-auto mb-2 text-slate-300" />
                <p className="text-sm font-medium">No matching transaction history found.</p>
              </div>
            ) : (
              <table className="w-full text-sm min-w-[640px]">
                <thead>
                  <tr className="bg-slate-50 text-left text-[11px] text-slate-500 uppercase tracking-wider border-b border-slate-200">
                    <th className="px-6 py-3 font-bold">Transaction Date</th>
                    <th className="px-6 py-3 font-bold">Reference ID / No</th>
                    <th className="px-6 py-3 font-bold">Customer (Chemist)</th>
                    <th className="px-6 py-3 font-bold">Type</th>
                    <th className="px-6 py-3 font-bold">Activity Details</th>
                    <th className="px-6 py-3 font-bold text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {history.map((tx) => (
                    <tr key={tx.id} className="hover:bg-slate-50 transition-colors">
                      <td className="px-6 py-4 text-slate-500 text-xs whitespace-nowrap">
                        {new Date(tx.date).toLocaleDateString("en-IN", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-6 py-4 font-mono font-bold text-slate-800 text-xs">
                        {tx.type === "INVOICE" ? (
                          <Link
                            href={`/invoices/${tx.orderId}`}
                            className="text-indigo-600 hover:text-indigo-800 hover:underline inline-flex items-center gap-1"
                          >
                            {tx.referenceNo}
                            <Printer size={11} />
                          </Link>
                        ) : (
                          tx.referenceNo
                        )}
                      </td>
                      <td className="px-6 py-4 font-semibold text-slate-800">{tx.partyName}</td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-flex px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                            tx.type === "ORDER"
                              ? "bg-blue-100 text-blue-700"
                              : tx.type === "INVOICE"
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-emerald-100 text-emerald-700"
                          }`}
                        >
                          {tx.type}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-slate-600 text-xs">{tx.description}</td>
                      <td className="px-6 py-4 text-right font-bold text-slate-900 tabular-nums">
                        {tx.amount > 0 ? currency(tx.amount) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          {historyPagination && historyPagination.totalPages > 1 && (
            <div className="flex justify-center items-center gap-2 pt-1">
              <button
                disabled={historyPage <= 1}
                onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-xs font-semibold text-slate-500 px-3 py-1.5">
                Page {historyPagination.page} of {historyPagination.totalPages} · {historyPagination.total} total
              </span>
              <button
                disabled={historyPage >= historyPagination.totalPages}
                onClick={() => setHistoryPage((p) => p + 1)}
                className="px-3.5 py-1.5 rounded-xl bg-white text-xs font-bold border border-slate-200 hover:bg-slate-50 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </div>
      )}

      {/* ─── Drawers & Modals ──────────────────────────────────────────────────── */}
      {inspectOrderId && (
        <OrderInvoiceDrawer
          orderId={inspectOrderId}
          profitItems={inspectProfitItems}
          isAdmin={isAdmin}
          onClose={() => {
            setInspectOrderId(null);
            setInspectProfitItems(undefined);
          }}
          onCollectPayment={(ctx) => setCollectTarget(ctx)}
          onEditInvoice={(invId) => setEditInvoiceId(invId)}
        />
      )}

      {collectTarget && (
        <CollectPaymentModal
          chemistId={collectTarget.chemistId}
          chemistName={collectTarget.chemistName}
          invoiceId={collectTarget.invoiceId}
          invoiceNo={collectTarget.invoiceNo}
          suggestedAmount={collectTarget.suggestedAmount}
          onClose={() => setCollectTarget(null)}
          onCollected={(msg) => {
            setCollectTarget(null);
            showToast(msg);
            refreshAll();
          }}
        />
      )}

      {showForm && (
        <NewOrderModal
          isStrictAdmin={isStrictAdmin}
          isMrRole={isMrOnly}
          initialChemistId={initialChemistId}
          defaultPool={billingScope === "PCD" ? "PCD" : billingScope === "COMPANY" ? "COMPANY" : "ALL"}
          onClose={() => {
            setShowForm(false);
            setInitialChemistId("");
          }}
          onCreated={(summary) => {
            load(1, orderStatusFilter, orderSearch, billingScope);
            loadInvoices(1, billingScope);
            loadInvoicingSummary(billingScope);
            showToast(
              `Order booked & GST tax invoice ${summary?.invoiceNo || ""} generated.`
            );
          }}
        />
      )}

      {editOrderId && (
        <EditOrderModal
          orderId={editOrderId}
          isStrictAdmin={isStrictAdmin}
          onClose={() => setEditOrderId(null)}
          onSaved={() => {
            setEditOrderId(null);
            load(ordersPage, orderStatusFilter, orderSearch);
            loadInvoices();
            loadInvoicingSummary();
            showToast("Order changes saved & invoice synced.");
          }}
        />
      )}

      {editInvoiceId && (
        <EditInvoiceModal
          invoiceId={editInvoiceId}
          onClose={() => setEditInvoiceId(null)}
          onSaved={() => {
            setEditInvoiceId(null);
            loadInvoices();
            load(ordersPage, orderStatusFilter, orderSearch);
            loadInvoicingSummary();
            showToast("Invoice updated and ledger synchronized.");
          }}
        />
      )}

      {deleteOrder && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">
                Delete order {deleteOrder.id.slice(0, 8).toUpperCase()}?
              </h2>
              <button onClick={() => setDeleteOrder(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-slate-500">
              This permanently removes the order, restores deducted inventory, and voids its invoice &amp; ledger entries.
            </p>
            {deleteError && <p className="text-sm font-medium text-red-600">{deleteError}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteOrder(null)}
                className="flex-1 border border-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteOrder}
                disabled={deleting}
                className="flex-1 bg-red-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deleting ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}

      {deleteInvoice && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 sm:p-4">
          <div className="bg-white rounded-t-2xl sm:rounded-2xl p-6 w-full max-w-sm space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">
                Delete invoice {deleteInvoice.invoiceNo}?
              </h2>
              <button onClick={() => setDeleteInvoice(null)} className="text-slate-400 hover:text-slate-700">
                <X size={18} />
              </button>
            </div>
            <p className="text-sm text-slate-500">
              This permanently removes invoice <span className="font-semibold text-slate-700">{deleteInvoice.invoiceNo}</span>{" "}
              and reverses its accounting ledger postings.
            </p>
            {deleteInvoiceError && <p className="text-sm font-medium text-red-600">{deleteInvoiceError}</p>}
            <div className="flex gap-2">
              <button
                onClick={() => setDeleteInvoice(null)}
                className="flex-1 border border-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                onClick={confirmDeleteInvoice}
                disabled={deletingInvoice}
                className="flex-1 bg-red-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-red-700 disabled:opacity-50"
              >
                {deletingInvoice ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Shared Order Line Items Editor + Scheme & GST Live Totals Summary ─────────
function computeBestScheme(schemes: ActiveScheme[], productId: string, quantity: number): ActiveScheme | null {
  const qualifying = schemes.filter((s) => s.productId === productId && quantity >= s.minQuantity);
  if (qualifying.length === 0) return null;
  return qualifying.reduce((best, cur) => (cur.discountPct > best.discountPct ? cur : best));
}

function estimateOrderTotals(
  items: LineItem[],
  products: Product[],
  schemes: ActiveScheme[],
  pricingMode: InvoicePricingMode = "PTR_SCHEME"
) {
  return items.reduce(
    (acc, it) => {
      const p = products.find((prod) => prod.id === it.productId);
      if (!p) return acc;
      const qty = it.quantity || 0;
      const freeQty = it.freeQty || 0;
      const mrpNum = p.mrp != null ? Number(p.mrp) : 0;
      const isPcd = p.inventoryScope === "PCD";

      let gross = 0;
      let disc = 0;
      let freeValue = 0;

      if (pricingMode === "MRP_DISCOUNT") {
        const baseMrp = mrpNum > 0 ? mrpNum : getProductRate(p);
        const discPct = Math.min(100, Math.max(0, it.discountPct || 0));
        gross = baseMrp * qty;
        disc = gross * (discPct / 100);
      } else {
        const listRate = mrpNum > 0 ? rateFromMrpDiscount(mrpNum, PTR_DISCOUNT_PCT) : getProductRate(p);
        const useMrpDisc = it.mrpDiscountPct !== undefined && it.mrpDiscountPct !== null && mrpNum > 0;
        const scheme = useMrpDisc ? null : computeBestScheme(schemes, it.productId, qty);
        const effectiveDiscPct = useMrpDisc ? 0 : scheme ? scheme.discountPct : it.discountPct || 0;
        const unitRate = useMrpDisc ? rateFromMrpDiscount(mrpNum, it.mrpDiscountPct!) : listRate;
        gross = unitRate * qty;
        disc = useMrpDisc ? 0 : gross * (effectiveDiscPct / 100);
        freeValue = freeQty * unitRate;
      }

      const net = gross - disc;
      const gst = net * ((Number(p.gstPct) || 0) / 100);
      return {
        gross: acc.gross + gross,
        companyGross: acc.companyGross + (isPcd ? 0 : gross),
        pcdGross: acc.pcdGross + (isPcd ? gross : 0),
        discount: acc.discount + disc,
        netTaxable: acc.netTaxable + net,
        gst: acc.gst + gst,
        grandTotal: acc.grandTotal + net + gst,
        totalFreeQty: acc.totalFreeQty + (pricingMode === "PTR_SCHEME" ? freeQty : 0),
        totalStrips: acc.totalStrips + qty + (pricingMode === "PTR_SCHEME" ? freeQty : 0),
        freeValue: acc.freeValue + freeValue,
      };
    },
    {
      gross: 0,
      companyGross: 0,
      pcdGross: 0,
      discount: 0,
      netTaxable: 0,
      gst: 0,
      grandTotal: 0,
      totalFreeQty: 0,
      totalStrips: 0,
      freeValue: 0,
    }
  );
}

function InvoiceTypeToggle({
  value,
  onChange,
}: {
  value: InvoicePricingMode;
  onChange: (mode: InvoicePricingMode) => void;
}) {
  return (
    <div className="space-y-1.5 min-w-0">
      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">
        Invoice Billing Type *
      </label>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          data-testid="invoice-type-ptr"
          onClick={() => onChange("PTR_SCHEME")}
          className={`text-left rounded-xl border-2 px-3 py-2.5 transition ${
            value === "PTR_SCHEME"
              ? "border-indigo-600 bg-indigo-50/70 shadow-xs"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <p className={`text-xs font-bold ${value === "PTR_SCHEME" ? "text-indigo-900" : "text-slate-800"}`}>
            PTR (20% off MRP) + Free Strips
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Rate = 20% below MRP, free strips calculated on top
          </p>
        </button>
        <button
          type="button"
          data-testid="invoice-type-mrp"
          onClick={() => onChange("MRP_DISCOUNT")}
          className={`text-left rounded-xl border-2 px-3 py-2.5 transition ${
            value === "MRP_DISCOUNT"
              ? "border-emerald-600 bg-emerald-50/70 shadow-xs"
              : "border-slate-200 bg-white hover:border-slate-300"
          }`}
        >
          <p className={`text-xs font-bold ${value === "MRP_DISCOUNT" ? "text-emerald-900" : "text-slate-800"}`}>
            MRP − Discount % (No PTR)
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Direct discount % applied on MRP itself (e.g. 50% off MRP)
          </p>
        </button>
      </div>
    </div>
  );
}

function OrderLineItemsEditor({
  items,
  products,
  activeSchemes = [],
  isStrictAdmin = false,
  defaultLinePool = "ALL",
  pricingMode = "PTR_SCHEME",
  onUpdate,
  onAdd,
  onRemove,
}: {
  items: LineItem[];
  products: Product[];
  activeSchemes?: ActiveScheme[];
  isStrictAdmin?: boolean;
  defaultLinePool?: "ALL" | "COMPANY" | "PCD";
  pricingMode?: InvoicePricingMode;
  onUpdate: (index: number, patch: Partial<LineItem>) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
}) {
  const isMrpMode = pricingMode === "MRP_DISCOUNT";
  const summary = estimateOrderTotals(items, products, activeSchemes, pricingMode);
  const companyProducts = useMemo(() => products.filter((p) => p.inventoryScope !== "PCD"), [products]);
  const pcdProducts = useMemo(() => products.filter((p) => p.inventoryScope === "PCD"), [products]);

  const formatProdOption = (p: Product) => {
    const mrpVal = p.mrp != null ? Number(p.mrp) : 0;
    const rate = isMrpMode
      ? mrpVal > 0
        ? mrpVal
        : getProductRate(p)
      : mrpVal > 0
      ? rateFromMrpDiscount(mrpVal, PTR_DISCOUNT_PCT)
      : getProductRate(p);
    const poolTag = p.inventoryScope === "PCD" ? "[PCD]" : "[OUR]";
    const stockPart = typeof p.stockQty === "number" ? ` · Stock: ${p.stockQty}` : "";
    const ratePart = rate > 0 ? ` · ${isMrpMode ? "MRP " : ""}₹${rate}` : "";
    return `${poolTag} ${p.name} — SKU ${p.sku}${stockPart}${ratePart}`;
  };

  return (
    <div className="space-y-3 min-w-0">
      <div className="min-w-0">
        <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">
          Products{" "}
          <span className="font-normal normal-case text-slate-400">
            {isMrpMode
              ? "— Billed directly on MRP minus Discount % (no PTR)"
              : pcdProducts.length > 0
              ? "— Select Our Products and/or PCD Medicines (PTR = 20% off MRP + Free Strips)"
              : "— PTR = 20% off MRP + Free Strips"}
          </span>
        </label>
        <div className="space-y-2.5 min-w-0">
          {items.map((item, index) => {
            const product = products.find((p) => p.id === item.productId);
            const isPcdLine = product?.inventoryScope === "PCD";
            const mrpNum = product?.mrp != null ? Number(product.mrp) : 0;
            const unitPrice = product
              ? isMrpMode
                ? mrpNum > 0
                  ? mrpNum
                  : getProductRate(product)
                : mrpNum > 0
                ? rateFromMrpDiscount(mrpNum, PTR_DISCOUNT_PCT)
                : getProductRate(product)
              : 0;
            const stock = product?.stockQty;
            const lowStock = typeof stock === "number" && stock < item.quantity;
            const matchedScheme =
              !isMrpMode && item.productId
                ? computeBestScheme(activeSchemes, item.productId, item.quantity)
                : null;
            const useMrpDisc =
              !isMrpMode && item.mrpDiscountPct !== undefined && item.mrpDiscountPct !== null && mrpNum > 0;
            const effectiveRate = isMrpMode
              ? rateFromMrpDiscount(unitPrice, item.discountPct || 0)
              : useMrpDisc
              ? rateFromMrpDiscount(mrpNum, item.mrpDiscountPct!)
              : unitPrice;
            const effectiveDisc = isMrpMode
              ? item.discountPct || 0
              : useMrpDisc
              ? 0
              : matchedScheme
              ? matchedScheme.discountPct
              : item.discountPct || 0;
            const netLine = isMrpMode
              ? effectiveRate * item.quantity
              : effectiveRate * item.quantity * (1 - effectiveDisc / 100);
            const currentMrpDisc = mrpNum > 0 ? mrpDiscountPct(mrpNum, effectiveRate * (1 - (isMrpMode ? 0 : effectiveDisc) / 100)) : 0;
            const rowPool: "ALL" | "COMPANY" | "PCD" =
              item.itemPool ?? (product ? (isPcdLine ? "PCD" : "COMPANY") : defaultLinePool);
            const filteredForRow =
              rowPool === "COMPANY" ? companyProducts : rowPool === "PCD" ? pcdProducts : products;

            return (
              <div key={index} className="border border-slate-200 rounded-xl p-2.5 sm:p-3 space-y-2.5 bg-slate-50/40 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2 min-w-0">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                      Item #{index + 1} Source Pool
                    </span>
                    <div className="inline-flex flex-wrap max-w-full rounded-lg bg-white border border-slate-200 p-0.5 gap-0.5">
                      {(
                        [
                          { id: "ALL" as const, label: `All (${products.length})` },
                          { id: "COMPANY" as const, label: `Our Product (${companyProducts.length})` },
                          { id: "PCD" as const, label: `PCD (${pcdProducts.length})` },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => {
                            const nextPool = opt.id;
                            const keepProduct =
                              product &&
                              (nextPool === "ALL" ||
                                (nextPool === "PCD" ? product.inventoryScope === "PCD" : product.inventoryScope !== "PCD"));
                            onUpdate(index, {
                              itemPool: nextPool,
                              ...(keepProduct ? {} : { productId: "", batchNo: "", expDate: "" }),
                            });
                          }}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold transition-colors cursor-pointer ${
                            rowPool === opt.id
                              ? opt.id === "PCD"
                                ? "bg-indigo-600 text-white"
                                : opt.id === "COMPANY"
                                ? "bg-emerald-600 text-white"
                                : "bg-slate-800 text-white"
                              : "text-slate-600 hover:bg-slate-100"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                <div className="flex items-center gap-2 min-w-0">
                  <SearchableSelect
                    value={item.productId}
                    onChange={(e) => {
                      const chosen = products.find((p) => p.id === e.target.value);
                      onUpdate(index, {
                        productId: e.target.value,
                        itemPool: chosen ? (chosen.inventoryScope === "PCD" ? "PCD" : "COMPANY") : rowPool,
                        batchNo: chosen?.currentBatchNo ?? item.batchNo,
                        expDate: chosen?.currentExpDate ? String(chosen.currentExpDate).slice(0, 10) : item.expDate,
                      });
                    }}
                    placeholder={
                      rowPool === "PCD"
                        ? "Select PCD medicine"
                        : rowPool === "COMPANY"
                        ? "Select Our product"
                        : "Select product (Our or PCD)"
                    }
                    searchPlaceholder="Search medicine name, SKU, [OUR] or [PCD]…"
                    className="flex-1 min-w-0"
                  >
                    <option value="">
                      {rowPool === "PCD"
                        ? "Select PCD medicine"
                        : rowPool === "COMPANY"
                        ? "Select Our product"
                        : "Select product (Our or PCD)"}
                    </option>
                    {rowPool === "ALL" && pcdProducts.length > 0 ? (
                      <>
                        <optgroup label={`Our Company Products (${companyProducts.length}) — PTR Pricing`}>
                          {companyProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {formatProdOption(p)}
                            </option>
                          ))}
                        </optgroup>
                        <optgroup label={`PCD Exclusive Products (${pcdProducts.length}) — PTR Pricing`}>
                          {pcdProducts.map((p) => (
                            <option key={p.id} value={p.id}>
                              {formatProdOption(p)}
                            </option>
                          ))}
                        </optgroup>
                      </>
                    ) : (
                      filteredForRow.map((p) => (
                        <option key={p.id} value={p.id}>
                          {formatProdOption(p)}
                        </option>
                      ))
                    )}
                  </SearchableSelect>

                  <input
                    type="number"
                    name="quantity"
                    min={1}
                    value={item.quantity}
                    onChange={(e) => onUpdate(index, { quantity: Math.max(1, Number(e.target.value) || 1) })}
                    title="Billed Quantity"
                    className="w-16 sm:w-20 shrink-0 border border-slate-300 bg-white rounded-xl px-2 sm:px-2.5 py-2 text-base sm:text-sm text-right font-bold"
                  />

                  {items.length > 1 && (
                    <button
                      type="button"
                      onClick={() => onRemove(index)}
                      className="text-slate-400 hover:text-red-500 p-2 rounded-lg hover:bg-red-50 transition-colors shrink-0"
                      aria-label="Remove product line"
                    >
                      <Trash2 size={16} />
                    </button>
                  )}
                </div>

                {product && (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs pl-1">
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-slate-600">
                        <span
                          className={`px-1.5 py-0.5 rounded font-extrabold text-[10px] ${
                            isPcdLine ? "bg-indigo-100 text-indigo-800" : "bg-emerald-100 text-emerald-800"
                          }`}
                        >
                          {isPcdLine ? "PCD" : "OUR PRODUCT"}
                        </span>
                        {product.mrp && <span>MRP: {currency(product.mrp)}</span>}
                        {isMrpMode ? (
                          <span className="text-emerald-700 font-semibold">
                            Net Rate: {currency(effectiveRate)} ({item.discountPct || 0}% off MRP)
                          </span>
                        ) : (
                          <span>PTR (20% off MRP): {currency(unitPrice)}</span>
                        )}
                        {product.packSize && <span>Pack: {product.packSize}</span>}
                        {!isMrpMode && (item.freeQty || 0) > 0 && (
                          <span className="px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 font-bold text-[10px]">
                            Total Strips: {item.quantity + (item.freeQty || 0)} (Free Val: {currency((item.freeQty || 0) * effectiveRate)})
                          </span>
                        )}
                        {typeof stock === "number" && (
                          <span
                            className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                              lowStock
                                ? "bg-red-100 text-red-700"
                                : stock <= 10
                                ? "bg-amber-100 text-amber-800"
                                : "bg-emerald-100 text-emerald-700"
                            }`}
                          >
                            Stock: {stock}
                          </span>
                        )}
                        {matchedScheme && (
                          <span className="px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 font-bold text-[10px]">
                            Scheme: {matchedScheme.name} (-{matchedScheme.discountPct}%)
                          </span>
                        )}
                      </div>
                      <span className="font-bold text-slate-900 tabular-nums">Net: {currency(netLine)}</span>
                    </div>

                    <div className={`grid grid-cols-2 ${isMrpMode ? "sm:grid-cols-3" : "sm:grid-cols-5"} gap-2 min-w-0`}>
                      <div className="min-w-0">
                        <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">Batch No</label>
                        <input
                          name="batchNo"
                          value={item.batchNo}
                          onChange={(e) => onUpdate(index, { batchNo: e.target.value })}
                          placeholder="Batch no."
                          className="w-full min-w-0 max-w-full border border-slate-200 bg-white rounded-lg px-2 py-1.5 text-base sm:text-xs"
                        />
                      </div>
                      <div className="min-w-0">
                        <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">Expiry</label>
                        <input
                          name="expDate"
                          type="date"
                          value={item.expDate}
                          onChange={(e) => onUpdate(index, { expDate: e.target.value })}
                          className="block appearance-none w-full min-w-0 max-w-full border border-slate-200 bg-white rounded-lg px-2 py-1.5 text-base sm:text-xs"
                        />
                      </div>
                      {!isMrpMode && (
                        <>
                          <div className="min-w-0">
                            <label className="block text-[10px] font-semibold text-slate-400 mb-0.5">Free Qty</label>
                            <input
                              name="freeQty"
                              type="number"
                              min={0}
                              value={item.freeQty || ""}
                              onChange={(e) => onUpdate(index, { freeQty: Math.max(0, Number(e.target.value) || 0) })}
                              placeholder="0"
                              className="w-full min-w-0 max-w-full border border-slate-200 bg-white rounded-lg px-2 py-1.5 text-base sm:text-xs"
                            />
                          </div>
                          <div className="min-w-0">
                            <label className="block text-[10px] font-semibold text-emerald-700 mb-0.5 truncate" title="Calculate billed rate directly from MRP minus this %">
                              MRP Dis% {useMrpDisc ? `(₹${effectiveRate})` : ""}
                            </label>
                            <input
                              name="mrpDiscountPct"
                              type="number"
                              step="0.1"
                              min={0}
                              max={100}
                              disabled={mrpNum <= 0}
                              value={item.mrpDiscountPct ?? ""}
                              onChange={(e) => {
                                const raw = e.target.value;
                                if (raw === "") {
                                  onUpdate(index, { mrpDiscountPct: null });
                                  return;
                                }
                                const pct = Math.min(100, Math.max(0, Number(raw) || 0));
                                onUpdate(index, { mrpDiscountPct: pct });
                              }}
                              placeholder={mrpNum > 0 ? `${currentMrpDisc}%` : "—"}
                              className="w-full min-w-0 max-w-full border border-emerald-200 bg-emerald-50/40 rounded-lg px-2 py-1.5 text-base sm:text-xs text-emerald-900 font-semibold placeholder:text-emerald-700/60 disabled:bg-slate-100 disabled:border-slate-200 disabled:text-slate-400"
                            />
                          </div>
                        </>
                      )}
                      <div className="min-w-0">
                        <label
                          className={`block text-[10px] font-semibold mb-0.5 truncate ${
                            isMrpMode ? "text-emerald-700" : "text-slate-400"
                          }`}
                        >
                          {isMrpMode
                            ? `Discount % on MRP (₹${effectiveRate})`
                            : `Disc % ${matchedScheme && !useMrpDisc ? "(Scheme)" : ""}`}
                        </label>
                        <input
                          name="discountPct"
                          type="number"
                          step="0.1"
                          min={0}
                          max={100}
                          disabled={!isMrpMode && (useMrpDisc || Boolean(matchedScheme))}
                          value={
                            !isMrpMode && useMrpDisc
                              ? 0
                              : !isMrpMode && matchedScheme
                              ? matchedScheme.discountPct
                              : item.discountPct || ""
                          }
                          onChange={(e) =>
                            onUpdate(index, { discountPct: Math.min(100, Math.max(0, Number(e.target.value) || 0)) })
                          }
                          placeholder="0"
                          className={`w-full min-w-0 max-w-full border rounded-lg px-2 py-1.5 text-base sm:text-xs ${
                            isMrpMode
                              ? "border-emerald-300 bg-emerald-50/50 text-emerald-900 font-bold"
                              : "border-slate-200 bg-white disabled:bg-indigo-50 disabled:text-indigo-700 disabled:font-bold"
                          }`}
                        />
                      </div>
                    </div>
                  </>
                )}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={onAdd}
          className="mt-2 text-xs font-bold text-emerald-700 hover:text-emerald-800 inline-flex items-center gap-1"
        >
          <Plus size={14} /> Add another product
        </button>
      </div>

      {/* Live Financial Breakdown Footer */}
      <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-1.5 text-xs">
        {summary.companyGross > 0 && summary.pcdGross > 0 ? (
          <>
            <div className="flex justify-between text-emerald-700">
              <span>Our Product Subtotal ({isMrpMode ? "MRP" : "PTR"})</span>
              <span className="font-semibold tabular-nums">{currency(summary.companyGross)}</span>
            </div>
            <div className="flex justify-between text-indigo-700">
              <span>PCD Exclusive Subtotal ({isMrpMode ? "MRP" : "PTR"})</span>
              <span className="font-semibold tabular-nums">{currency(summary.pcdGross)}</span>
            </div>
          </>
        ) : (
          <div className="flex justify-between text-slate-600">
            <span>{isMrpMode ? "Gross @ MRP" : "PTR Subtotal (20% off MRP)"}</span>
            <span className="font-semibold tabular-nums">{currency(summary.gross)}</span>
          </div>
        )}
        {summary.discount > 0 && (
          <div className="flex justify-between text-emerald-700">
            <span>{isMrpMode ? "Discount on MRP" : "Scheme / Line Discount"}</span>
            <span className="font-semibold tabular-nums">-{currency(summary.discount)}</span>
          </div>
        )}
        {isMrpMode && summary.discount > 0 && (
          <div className="flex justify-between text-slate-600">
            <span>Taxable Value</span>
            <span className="font-semibold tabular-nums">{currency(summary.netTaxable)}</span>
          </div>
        )}
        {!isMrpMode && summary.totalFreeQty > 0 && (
          <div className="flex justify-between text-indigo-700">
            <span>
              Free Strips ({summary.totalFreeQty} | Total Delivered: {summary.totalStrips})
            </span>
            <span className="font-semibold tabular-nums">{currency(summary.freeValue)} (info)</span>
          </div>
        )}
        <div className="flex justify-between text-slate-600">
          <span>Estimated GST</span>
          <span className="font-semibold tabular-nums">+{currency(summary.gst)}</span>
        </div>
        <div className="flex justify-between items-center border-t border-slate-200 pt-2 text-sm">
          <span className="font-bold text-slate-900">Estimated Total (incl. GST)</span>
          <span className="text-lg font-display font-bold text-slate-900 tabular-nums">
            {currency(summary.grandTotal)}
          </span>
        </div>
      </div>
    </div>
  );
}

interface CreatedOrderSummary {
  orderId: string;
  invoiceId: string;
  invoiceNo: string;
  grandTotal: number;
  chemistName: string;
  isPcdOrder: boolean;
}

// ─── New Order Modal (With Credit Pre-Check & Active Scheme Auto-Preview) ────
function NewOrderModal({
  isStrictAdmin = false,
  isMrRole = false,
  initialChemistId = "",
  defaultPool = "ALL",
  onClose,
  onCreated,
}: {
  isStrictAdmin?: boolean;
  isMrRole?: boolean;
  initialChemistId?: string;
  defaultPool?: "ALL" | "COMPANY" | "PCD";
  onClose: () => void;
  onCreated: (summary?: CreatedOrderSummary) => void;
}) {
  const [chemists, setChemists] = useState<Entity[]>([]);
  const [distributors, setDistributors] = useState<Entity[]>([]);
  const [assignedTerritoryIds, setAssignedTerritoryIds] = useState<string[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [activeSchemes, setActiveSchemes] = useState<ActiveScheme[]>([]);
  const [chemistCredit, setChemistCredit] = useState<ChemistCreditInfo | null>(null);
  const [creditLoading, setCreditLoading] = useState(false);

  const [chemistId, setChemistId] = useState(initialChemistId);
  const [distributorId, setDistributorId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [pricingMode, setPricingMode] = useState<InvoicePricingMode>("PTR_SCHEME");
  const [items, setItems] = useState<LineItem[]>([
    { productId: "", itemPool: defaultPool, quantity: 1, batchNo: "", expDate: "", freeQty: 0, discountPct: 0 },
  ]);
  const [showDispatch, setShowDispatch] = useState(false);
  const [lrNo, setLrNo] = useState("");
  const [dueDate, setDueDate] = useState("");
  const [transport, setTransport] = useState("");
  const [vehicleNo, setVehicleNo] = useState("");
  const [cases, setCases] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chemistSearch, setChemistSearch] = useState("");
  const [chemistDropdownOpen, setChemistDropdownOpen] = useState(false);
  const [createdSummary, setCreatedSummary] = useState<CreatedOrderSummary | null>(null);
  const [waBusy, setWaBusy] = useState(false);
  const [waStatus, setWaStatus] = useState<string | null>(null);

  const assignedTerritorySet = useMemo(
    () => new Set(assignedTerritoryIds),
    [assignedTerritoryIds]
  );

  const sortedChemists = useMemo(() => {
    return [...chemists].sort((a, b) => {
      const aAssigned = a.territoryId && assignedTerritorySet.has(a.territoryId) ? 0 : 1;
      const bAssigned = b.territoryId && assignedTerritorySet.has(b.territoryId) ? 0 : 1;
      if (aAssigned !== bAssigned) return aAssigned - bAssigned;
      return a.name.localeCompare(b.name);
    });
  }, [chemists, assignedTerritorySet]);

  const selectedChemist = useMemo(
    () => chemists.find((c) => c.id === chemistId) ?? null,
    [chemists, chemistId]
  );

  const matchingTerritoryDistributors = useMemo(() => {
    if (!selectedChemist?.territoryId) return [];
    return distributors.filter((d) => d.territoryId === selectedChemist.territoryId);
  }, [distributors, selectedChemist]);

  const sortedDistributors = useMemo(() => {
    const chemistTerritoryId = selectedChemist?.territoryId ?? null;
    return [...distributors].sort((a, b) => {
      const aMatch = chemistTerritoryId && a.territoryId === chemistTerritoryId ? 0 : 1;
      const bMatch = chemistTerritoryId && b.territoryId === chemistTerritoryId ? 0 : 1;
      if (aMatch !== bMatch) return aMatch - bMatch;
      const aAssigned = a.territoryId && assignedTerritorySet.has(a.territoryId) ? 0 : 1;
      const bAssigned = b.territoryId && assignedTerritorySet.has(b.territoryId) ? 0 : 1;
      if (aAssigned !== bAssigned) return aAssigned - bAssigned;
      return a.name.localeCompare(b.name);
    });
  }, [distributors, selectedChemist, assignedTerritorySet]);

  const selectChemist = (c: Entity) => {
    setChemistId(c.id);
    setChemistDropdownOpen(false);
    setChemistSearch("");
    setDoctorId("");
    if (c.territoryId) {
      const matching = distributors.find((d) => d.territoryId === c.territoryId);
      if (matching) {
        setDistributorId(matching.id);
      }
    }
  };

  useEffect(() => {
    apiClient
      .get("/api/mr/territories")
      .then((res) => {
        const assigned: { id: string }[] = res.data?.data?.assignedTerritories ?? [];
        setAssignedTerritoryIds(assigned.map((t) => t.id));
      })
      .catch(() => {});

    // Load full chemist directory via /api/mr/entities so MRs with 0 or partial
    // territory assignments can still book against any chemist (assigned territories sort first).
    apiClient
      .get("/api/mr/entities", { params: { type: "CHEMIST", limit: 500 } })
      .then((res) => {
        const ents = res.data?.data?.entities || [];
        if (ents.length > 0) {
          setChemists(ents);
          return;
        }
        return apiClient
          .get("/api/manager/entities", { params: { type: "CHEMIST", limit: 500 } })
          .then((r2) => setChemists(r2.data?.data?.entities || []));
      })
      .catch(() => {
        apiClient
          .get("/api/manager/entities", { params: { type: "CHEMIST", limit: 500 } })
          .then((r2) => setChemists(r2.data?.data?.entities || []))
          .catch((err) => {
            console.error("Failed to load chemists:", err);
            setError("Failed to load chemists list. Please reopen or refresh.");
          });
      });

    // Load all active distributors from booking-context (never filtered out by MR territory scope).
    apiClient
      .get("/api/orders/booking-context")
      .then((res) => {
        setActiveSchemes(res.data?.data?.activeSchemes || []);
        const ctxDistributors: Entity[] = res.data?.data?.distributors || [];
        if (ctxDistributors.length > 0) {
          setDistributors(ctxDistributors);
          return;
        }
        return apiClient
          .get("/api/manager/entities", { params: { type: "DISTRIBUTOR", limit: 500 } })
          .then((r2) => setDistributors(r2.data?.data?.entities || []));
      })
      .catch(() => {
        apiClient
          .get("/api/manager/entities", { params: { type: "DISTRIBUTOR", limit: 500 } })
          .then((res) => setDistributors(res.data?.data?.entities || []))
          .catch((err) => {
            console.error("Failed to load distributors:", err);
            setError("Failed to load distributors list. Please reopen or refresh.");
          });
      });
  }, []);

  // Auto-match distributor once chemists & distributors load for a deep-linked ?chemistId=
  useEffect(() => {
    if (!initialChemistId || distributorId || !selectedChemist?.territoryId || distributors.length === 0) return;
    const matching = distributors.find((d) => d.territoryId === selectedChemist.territoryId);
    if (matching) setDistributorId(matching.id);
  }, [initialChemistId, distributorId, selectedChemist, distributors]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      apiClient.get("/api/products", { params: { limit: 150 } }),
      apiClient.get("/api/products", { params: { scope: "PCD", limit: 500 } }).catch(() => null),
    ])
      .then(([compRes, pcdRes]) => {
        if (cancelled) return;
        const compProds = ((compRes?.data?.data?.products || []) as Product[]).map((p) => ({
          ...p,
          inventoryScope: "COMPANY" as const,
        }));
        const pcdProds = ((pcdRes?.data?.data?.products || []) as Product[]).map((p) => ({
          ...p,
          inventoryScope: "PCD" as const,
        }));
        setProducts([...compProds, ...pcdProds]);
      })
      .catch((err) => console.error("Failed to load products:", err));
    return () => {
      cancelled = true;
    };
  }, [isStrictAdmin]);

  // Load selected chemist's live credit headroom
  useEffect(() => {
    if (!chemistId) {
      setChemistCredit(null);
      return;
    }
    let cancelled = false;
    setCreditLoading(true);
    apiClient
      .get("/api/orders/booking-context", { params: { chemistId } })
      .then((res) => {
        if (!cancelled) {
          if (res.data?.data?.activeSchemes) setActiveSchemes(res.data.data.activeSchemes);
          setChemistCredit(res.data?.data?.chemistCredit ?? null);
        }
      })
      .catch(() => {
        if (!cancelled) setChemistCredit(null);
      })
      .finally(() => {
        if (!cancelled) setCreditLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [chemistId]);

  const updateItem = (index: number, patch: Partial<LineItem>) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };
  const addItem = () =>
    setItems((prev) => [
      ...prev,
      { productId: "", itemPool: defaultPool, quantity: 1, batchNo: "", expDate: "", freeQty: 0, discountPct: 0 },
    ]);
  const removeItem = (index: number) => setItems((prev) => prev.filter((_, i) => i !== index));

  const totalsPreview = estimateOrderTotals(items, products, activeSchemes, pricingMode);
  const wouldExceedCredit =
    chemistCredit &&
    chemistCredit.availableHeadroom !== null &&
    totalsPreview.netTaxable > chemistCredit.availableHeadroom;

  const handleSubmit = async () => {
    setError(null);
    if (!chemistId) return setError("Select a chemist.");
    if (!distributorId) return setError("Select a distributor.");
    const validItems = items.filter((it) => it.productId && it.quantity > 0);
    if (validItems.length === 0) return setError("Add at least one product line.");

    setSubmitting(true);
    try {
      const res = await apiClient.post("/api/orders/secondary", {
        chemistId,
        distributorId,
        doctorId: doctorId || undefined,
        pricingMode,
        lrNo: lrNo.trim() || undefined,
        dueDate: dueDate || undefined,
        transport: transport.trim() || undefined,
        vehicleNo: vehicleNo.trim() || undefined,
        cases: cases ? Number(cases) : undefined,
        items: validItems.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          batchNo: it.batchNo || undefined,
          expDate: it.expDate || undefined,
          freeQty: pricingMode === "MRP_DISCOUNT" ? 0 : it.freeQty || undefined,
          discountPct: it.discountPct || undefined,
          mrpDiscountPct:
            pricingMode === "MRP_DISCOUNT"
              ? undefined
              : it.mrpDiscountPct !== undefined && it.mrpDiscountPct !== null
              ? it.mrpDiscountPct
              : undefined,
        })),
      });
      const respOrder = res?.data?.data?.order;
      const respInvoice = res?.data?.data?.invoice;
      const isPcdOrder = validItems.some(
        (it) => products.find((p) => p.id === it.productId)?.inventoryScope === "PCD"
      );
      const summary: CreatedOrderSummary | undefined = respOrder?.id
        ? {
            orderId: respOrder.id,
            invoiceId: respInvoice?.id ?? "",
            invoiceNo: respInvoice?.invoiceNo ?? "",
            grandTotal: Number(respInvoice?.grandTotal ?? respInvoice?.amount ?? totalsPreview.grandTotal),
            chemistName: selectedChemist?.name ?? "Chemist",
            isPcdOrder,
          }
        : undefined;
      setWaStatus(null);
      if (summary) {
        setCreatedSummary(summary);
      }
      onCreated(summary);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to create order.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  const resetForNextOrder = () => {
    setCreatedSummary(null);
    setWaStatus(null);
    setError(null);
    setChemistId("");
    setDistributorId("");
    setDoctorId("");
    setChemistSearch("");
    setItems([
      { productId: "", itemPool: defaultPool, quantity: 1, batchNo: "", expDate: "", freeQty: 0, discountPct: 0 },
    ]);
    setLrNo("");
    setDueDate("");
    setTransport("");
    setVehicleNo("");
    setCases("");
  };

  if (createdSummary) {
    const canViewInvoice = isStrictAdmin || isMrRole || !createdSummary.isPcdOrder;
    const summaryModal = (
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-[70] p-0 sm:p-4 overflow-hidden">
        <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-md shadow-2xl overflow-hidden pb-[calc(0.25rem+env(safe-area-inset-bottom))]">
          <div className="p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <CheckCircle2 size={22} />
                </div>
                <div>
                  <h2 className="text-lg font-display font-bold text-slate-900">
                    {canViewInvoice ? "Invoice Generated" : "Order Booked"}
                  </h2>
                  <p className="text-xs text-slate-500">{createdSummary.chemistName}</p>
                </div>
              </div>
              <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
                <X size={18} />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-4 space-y-2 text-sm">
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Order Ref</span>
                <span className="font-mono font-bold text-slate-900">
                  {createdSummary.orderId.slice(0, 8).toUpperCase()}
                </span>
              </div>
              {createdSummary.invoiceNo && canViewInvoice && (
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Invoice No</span>
                  <span className="font-mono font-bold text-indigo-700 text-right break-all">
                    {createdSummary.invoiceNo}
                  </span>
                </div>
              )}
              <div className="flex justify-between gap-2 border-t border-slate-200 pt-2">
                <span className="font-bold text-slate-700">Grand Total (incl. GST)</span>
                <span className="font-display font-bold text-slate-900 tabular-nums">
                  {currency(createdSummary.grandTotal)}
                </span>
              </div>
            </div>

            {canViewInvoice ? (
              <div className="space-y-2">
                <Link
                  href={`/invoices/${createdSummary.orderId}`}
                  className="w-full inline-flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-3 rounded-xl text-sm font-bold shadow-sm"
                >
                  <Printer size={16} /> View / Print Invoice
                </Link>
                {createdSummary.invoiceId && (
                  <button
                    type="button"
                    disabled={waBusy}
                    onClick={async () => {
                      setWaBusy(true);
                      try {
                        const msg = await sendInvoiceOnWhatsApp(
                          createdSummary.invoiceId,
                          createdSummary.invoiceNo
                        );
                        setWaStatus(msg);
                      } finally {
                        setWaBusy(false);
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-2 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 px-4 py-2.5 rounded-xl text-sm font-bold disabled:opacity-50"
                  >
                    <Share2 size={15} /> {waBusy ? "Preparing WhatsApp…" : "Send on WhatsApp"}
                  </button>
                )}
                {waStatus && <p className="text-xs font-medium text-emerald-700 text-center">{waStatus}</p>}
              </div>
            ) : (
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 text-xs font-medium text-amber-900">
                This order includes PCD items. Per Admin-only policy, the PCD invoice is available in Admin Login for review and printing.
              </div>
            )}

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={resetForNextOrder}
                className="border border-slate-300 text-slate-700 px-4 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-50"
              >
                Book Another Order
              </button>
              <button
                type="button"
                onClick={onClose}
                className="bg-slate-900 text-white px-4 py-2.5 rounded-xl text-xs font-bold hover:bg-slate-800"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      </div>
    );
    return typeof document !== "undefined" ? createPortal(summaryModal, document.body) : summaryModal;
  }

  const orderModal = (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-[70] p-0 sm:p-4 overflow-hidden">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-2xl min-w-0 shadow-2xl flex flex-col max-h-[88dvh] sm:max-h-[90vh] overflow-hidden">
        <div className="shrink-0 flex items-start justify-between gap-2 border-b border-slate-100 px-4 sm:px-6 pt-4 sm:pt-5 pb-3 min-w-0 bg-white">
          <div className="min-w-0">
            <h2 className="text-lg font-display font-bold text-slate-900">Book Secondary Order</h2>
            <p className="text-xs text-slate-500">Live credit check, auto-schemes, stock deduction &amp; GST invoice</p>
          </div>
          <button type="button" onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1 shrink-0">
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden overscroll-contain px-4 sm:px-6 py-4 space-y-4 min-w-0">

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
          <div className="relative min-w-0">
            <div className="flex items-center justify-between mb-1">
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider">Chemist *</label>
              {chemistId && (
                <button
                  type="button"
                  onClick={() => {
                    setChemistId("");
                    setDoctorId("");
                    setChemistSearch("");
                    setChemistDropdownOpen(true);
                  }}
                  className="text-[11px] text-emerald-600 hover:text-emerald-700 font-semibold"
                >
                  Change Chemist
                </button>
              )}
            </div>

            {(() => {
              if (selectedChemist && !chemistDropdownOpen) {
                return (
                  <div
                    onClick={() => setChemistDropdownOpen(true)}
                    className="w-full border-2 border-emerald-500/50 bg-emerald-50/60 rounded-xl p-2.5 cursor-pointer hover:bg-emerald-50 transition flex items-center justify-between"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-1.5 rounded-lg bg-emerald-100 text-emerald-700 shrink-0">
                        <Store size={15} />
                      </div>
                      <div className="min-w-0 text-left">
                        <p className="font-bold text-slate-900 text-sm truncate">{selectedChemist.name}</p>
                        {selectedChemist.billingName && selectedChemist.billingName !== selectedChemist.name && (
                          <p className="text-[11px] font-medium text-emerald-800 truncate">
                            Billing: {selectedChemist.billingName}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {selectedChemist.address && (
                            <span className="text-xs text-slate-500 truncate">{selectedChemist.address}</span>
                          )}
                          {selectedChemist.territoryName && selectedChemist.territoryName !== "—" && (
                            <span className="inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800">
                              {selectedChemist.territoryName}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setChemistId("");
                        setDoctorId("");
                        setChemistSearch("");
                        setChemistDropdownOpen(true);
                      }}
                      className="p-1 text-slate-400 hover:text-red-500 rounded-lg"
                    >
                      <X size={15} />
                    </button>
                  </div>
                );
              }

              const filteredChemists = sortedChemists.filter((c) => {
                if (!chemistSearch.trim()) return true;
                const q = chemistSearch.toLowerCase();
                return (
                  c.name.toLowerCase().includes(q) ||
                  (c.billingName && c.billingName.toLowerCase().includes(q)) ||
                  (c.address && c.address.toLowerCase().includes(q)) ||
                  (c.territoryName && c.territoryName.toLowerCase().includes(q)) ||
                  (c.contactPerson && c.contactPerson.toLowerCase().includes(q)) ||
                  (c.mobile && c.mobile.toLowerCase().includes(q))
                );
              });

              return (
                <div className="relative">
                  <div className="relative">
                    <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      type="text"
                      name="chemistSearch"
                      placeholder="Search chemist name, address, area…"
                      value={chemistSearch}
                      onChange={(e) => {
                        setChemistSearch(e.target.value);
                        setChemistDropdownOpen(true);
                      }}
                      onFocus={() => setChemistDropdownOpen(true)}
                      className="w-full pl-9 pr-8 border border-slate-300 rounded-xl py-2 text-base sm:text-sm focus:ring-2 focus:ring-emerald-500 focus:outline-none"
                    />
                    {chemistSearch && (
                      <button
                        type="button"
                        onClick={() => setChemistSearch("")}
                        className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {chemistDropdownOpen && (
                    <div className="absolute z-40 mt-1.5 w-full bg-white border border-slate-200 rounded-xl shadow-2xl max-h-56 overflow-y-auto overscroll-contain divide-y divide-slate-100">
                      <div className="p-2 bg-slate-50 text-[11px] font-semibold text-slate-500 flex justify-between items-center sticky top-0 border-b border-slate-200">
                        <span>{filteredChemists.length} Chemists</span>
                        <button
                          type="button"
                          onClick={() => setChemistDropdownOpen(false)}
                          className="text-slate-400 hover:text-slate-700"
                        >
                          Close
                        </button>
                      </div>
                      {filteredChemists.length === 0 ? (
                        <div className="p-4 text-center text-xs text-slate-400">
                          {chemists.length === 0 ? "No chemists in your territory" : `No chemists matching "${chemistSearch}"`}
                        </div>
                      ) : (
                        filteredChemists.map((c) => {
                          const isAssignedTerritory = Boolean(
                            c.territoryId && assignedTerritorySet.has(c.territoryId)
                          );
                          return (
                            <div
                              key={c.id}
                              onClick={() => selectChemist(c)}
                              className={`p-2.5 cursor-pointer hover:bg-emerald-50/70 transition flex items-center justify-between text-left ${
                                c.id === chemistId ? "bg-emerald-50 font-semibold" : ""
                              }`}
                            >
                              <div className="min-w-0 pr-2">
                                <p className="text-sm text-slate-900 font-medium truncate">{c.name}</p>
                                {c.billingName && c.billingName !== c.name && (
                                  <p className="text-[11px] text-emerald-700 truncate">Bill to: {c.billingName}</p>
                                )}
                                <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                  {c.territoryName && c.territoryName !== "—" && (
                                    <span
                                      className={`inline-flex items-center text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                                        isAssignedTerritory
                                          ? "bg-emerald-100 text-emerald-800"
                                          : "bg-slate-100 text-slate-600"
                                      }`}
                                    >
                                      {c.territoryName}
                                    </span>
                                  )}
                                  <span className="text-xs text-slate-500 truncate">
                                    {c.address || "Retail Chemist"}
                                    {c.mobile ? ` · ${c.mobile}` : ""}
                                  </span>
                                </div>
                              </div>
                              {c.id === chemistId && <Check size={16} className="text-emerald-600 shrink-0" />}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
          </div>

          <div className="min-w-0">
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">Distributor *</label>
            <SearchableSelect
              name="distributorId"
              value={distributorId}
              onChange={(e) => setDistributorId(e.target.value)}
              placeholder="Select distributor"
              searchPlaceholder="Search distributor name or territory…"
              allowClear
            >
              <option value="">Select distributor</option>
              {sortedDistributors.map((d) => {
                const terrLabel =
                  d.territoryName && d.territoryName !== "—" ? ` — ${d.territoryName}` : "";
                return (
                  <option key={d.id} value={d.id}>
                    {`${d.name}${terrLabel}`}
                  </option>
                );
              })}
            </SearchableSelect>
            {selectedChemist && matchingTerritoryDistributors.length === 0 && (
              <p className="mt-1.5 text-[11px] font-medium text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5">
                No distributor is linked to {selectedChemist.territoryName && selectedChemist.territoryName !== "—" ? selectedChemist.territoryName : "this territory"} yet — showing all {distributors.length} distributors.
              </p>
            )}
          </div>
        </div>

        {/* Live Chemist Credit Headroom Indicator */}
        {chemistId && (
          <div
            className={`rounded-xl px-3.5 py-2.5 border text-xs flex flex-wrap items-center justify-between gap-2 ${
              wouldExceedCredit || chemistCredit?.status === "BREACHED"
                ? "bg-red-50 border-red-200 text-red-800"
                : chemistCredit?.status === "WARNING"
                ? "bg-amber-50 border-amber-200 text-amber-800"
                : "bg-slate-50 border-slate-200 text-slate-700"
            }`}
          >
            {creditLoading ? (
              <span>Checking chemist credit limit &amp; exposure…</span>
            ) : chemistCredit ? (
              <>
                <div className="flex items-center gap-2 flex-wrap">
                  <ShieldAlert size={14} className="shrink-0" />
                  <span className="font-bold">
                    Outstanding: {currency(chemistCredit.outstanding)}
                    {chemistCredit.unpaidInvoicesCount > 0 && ` (${chemistCredit.unpaidInvoicesCount} unpaid inv)`}
                  </span>
                  {chemistCredit.creditLimit !== null && (
                    <span>· Limit: {currency(chemistCredit.creditLimit)}</span>
                  )}
                </div>
                <span className="font-bold">
                  {wouldExceedCredit
                    ? `Exceeds headroom (${currency(chemistCredit.availableHeadroom ?? 0)})`
                    : chemistCredit.availableHeadroom !== null
                    ? `Headroom: ${currency(chemistCredit.availableHeadroom)}`
                    : "Unrestricted limit"}
                </span>
              </>
            ) : (
              <span>Chemist credit exposure synced on submit.</span>
            )}
          </div>
        )}

        {/* Prescribed Doctor Linkage */}
        <PrescribedDoctorPicker
          chemistId={chemistId}
          doctorId={doctorId}
          onChange={setDoctorId}
          compactWhenMany
        />

        {/* Invoice Type Selector */}
        <InvoiceTypeToggle value={pricingMode} onChange={setPricingMode} />

        {/* Shared Line Item Editor */}
        <OrderLineItemsEditor
          items={items}
          products={products}
          activeSchemes={activeSchemes}
          isStrictAdmin={isStrictAdmin}
          defaultLinePool={defaultPool}
          pricingMode={pricingMode}
          onUpdate={updateItem}
          onAdd={addItem}
          onRemove={removeItem}
        />

        {/* Optional Logistics & Dispatch Metadata */}
        <div className="border border-slate-200 rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setShowDispatch((v) => !v)}
            className="w-full px-3.5 py-2.5 bg-slate-50 hover:bg-slate-100 flex items-center justify-between text-xs font-bold text-slate-700"
          >
            <span>Optional Transport, LR &amp; Due Date Details</span>
            {showDispatch ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
          {showDispatch && (
            <div className="p-3.5 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs min-w-0">
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">LR No</label>
                <input
                  name="lrNo"
                  value={lrNo}
                  onChange={(e) => setLrNo(e.target.value)}
                  placeholder="LR number"
                  className="w-full min-w-0 max-w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Due Date</label>
                <input
                  name="dueDate"
                  type="date"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                  className="block appearance-none w-full min-w-0 max-w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Cases</label>
                <input
                  name="cases"
                  type="number"
                  min={0}
                  value={cases}
                  onChange={(e) => setCases(e.target.value)}
                  placeholder="0"
                  className="w-full min-w-0 max-w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div className="min-w-0">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Transport</label>
                <input
                  name="transport"
                  value={transport}
                  onChange={(e) => setTransport(e.target.value)}
                  placeholder="Carrier name"
                  className="w-full min-w-0 max-w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                />
              </div>
              <div className="col-span-2 sm:col-span-2 min-w-0">
                <label className="block text-[10px] font-semibold text-slate-500 mb-1">Vehicle No</label>
                <input
                  name="vehicleNo"
                  value={vehicleNo}
                  onChange={(e) => setVehicleNo(e.target.value)}
                  placeholder="e.g. TS09AB1234"
                  className="w-full min-w-0 max-w-full border border-slate-200 rounded-lg px-2.5 py-1.5"
                />
              </div>
            </div>
          )}
        </div>

        </div>

        <div className="shrink-0 px-4 sm:px-6 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:py-4 border-t border-slate-100 bg-white space-y-2">
          {error && <p className="text-sm font-medium text-red-600">{error}</p>}
          <button
            type="button"
            onClick={handleSubmit}
            disabled={submitting}
            className="w-full bg-emerald-600 text-white px-4 py-3 rounded-xl text-sm font-bold hover:bg-emerald-700 disabled:opacity-50 shadow-sm"
          >
            {submitting ? "Booking Order…" : "Book Order & Issue Tax Invoice"}
          </button>
        </div>
      </div>
    </div>
  );
  return typeof document !== "undefined" ? createPortal(orderModal, document.body) : orderModal;
}

// ─── Edit Order Modal ──────────────────────────────────────────────────────────
function EditOrderModal({
  orderId,
  isStrictAdmin = false,
  onClose,
  onSaved,
}: {
  orderId: string;
  isStrictAdmin?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [products, setProducts] = useState<Product[]>([]);
  const [activeSchemes, setActiveSchemes] = useState<ActiveScheme[]>([]);
  const [items, setItems] = useState<LineItem[]>([]);
  const [orderStatus, setOrderStatus] = useState<string>("PENDING");
  const [chemistId, setChemistId] = useState<string>("");
  const [chemistName, setChemistName] = useState("");
  const [distributorName, setDistributorName] = useState("");
  const [doctorId, setDoctorId] = useState<string>("");
  const [pricingMode, setPricingMode] = useState<InvoicePricingMode>("PTR_SCHEME");
  const [initialDoctor, setInitialDoctor] = useState<PrescribedDoctorOption | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    Promise.all([
      apiClient.get(`/api/orders/${orderId}`),
      apiClient.get("/api/products", { params: { limit: 150 } }),
      apiClient.get("/api/products", { params: { scope: "PCD", limit: 500 } }).catch(() => null),
      apiClient.get("/api/orders/booking-context").catch(() => null),
    ])
      .then(([orderRes, compRes, pcdRes, ctxRes]) => {
        const order = orderRes.data.data.order;
        const compProds = ((compRes?.data?.data?.products || []) as Product[]).map((p) => ({
          ...p,
          inventoryScope: "COMPANY" as const,
        }));
        const pcdProds = ((pcdRes?.data?.data?.products || []) as Product[]).map((p) => ({
          ...p,
          inventoryScope: "PCD" as const,
        }));
        setChemistId(order.chemist?.id ?? order.chemistId ?? "");
        setChemistName(order.chemist?.name ?? "—");
        setDistributorName(order.distributor?.name ?? "—");
        setOrderStatus(order.status ?? "PENDING");
        setPricingMode(order.invoice?.pricingMode === "MRP_DISCOUNT" ? "MRP_DISCOUNT" : "PTR_SCHEME");
        setDoctorId(order.doctor?.id ?? order.doctorId ?? "");
        setInitialDoctor(
          order.doctor
            ? {
                id: order.doctor.id,
                fullName: order.doctor.fullName,
                clinicAddress: order.doctor.clinicAddress,
                subArea: order.doctor.subArea,
              }
            : null
        );
        setItems(
          order.items.map((it: any) => ({
            productId: it.product.id,
            itemPool: it.product?.inventoryScope === "PCD" ? "PCD" : "COMPANY",
            quantity: it.quantity,
            batchNo: it.batchNo ?? "",
            expDate: it.expDate ? String(it.expDate).slice(0, 10) : "",
            freeQty: it.freeQty ?? 0,
            discountPct: Number(it.discountPct ?? 0),
          }))
        );
        setProducts([...compProds, ...pcdProds]);
        if (ctxRes?.data?.data?.activeSchemes) setActiveSchemes(ctxRes.data.data.activeSchemes);
      })
      .catch((err) => {
        console.error("Failed to load order:", err);
        setError("Failed to load order.");
      })
      .finally(() => setLoading(false));
  }, [orderId, isStrictAdmin]);

  const updateItem = (index: number, patch: Partial<LineItem>) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
  };
  const addItem = () =>
    setItems((prev) => [...prev, { productId: "", quantity: 1, batchNo: "", expDate: "", freeQty: 0, discountPct: 0 }]);
  const removeItem = (index: number) => setItems((prev) => prev.filter((_, i) => i !== index));

  const handleSubmit = async () => {
    setError(null);
    const validItems = items.filter((it) => it.productId && it.quantity > 0);
    if (validItems.length === 0) return setError("Add at least one product line.");

    setSubmitting(true);
    try {
      await apiClient.put(`/api/orders/${orderId}`, {
        status: orderStatus,
        doctorId: doctorId || null,
        pricingMode,
        items: validItems.map((it) => ({
          productId: it.productId,
          quantity: it.quantity,
          batchNo: it.batchNo || undefined,
          expDate: it.expDate || undefined,
          freeQty: pricingMode === "MRP_DISCOUNT" ? 0 : it.freeQty || undefined,
          discountPct: it.discountPct || undefined,
          mrpDiscountPct:
            pricingMode === "MRP_DISCOUNT"
              ? undefined
              : it.mrpDiscountPct !== undefined && it.mrpDiscountPct !== null
              ? it.mrpDiscountPct
              : undefined,
        })),
      });
      onSaved();
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to update order.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-sm flex items-end sm:items-center justify-center z-50 p-0 sm:p-4 overflow-hidden">
      <div className="bg-white rounded-t-2xl sm:rounded-2xl p-4 sm:p-6 w-full max-w-2xl min-w-0 space-y-4 shadow-2xl max-h-[92dvh] overflow-y-auto overflow-x-hidden">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3 min-w-0">
          <h2 className="text-lg font-display font-bold text-slate-900">Edit Secondary Order</h2>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 shrink-0">
            <X size={18} />
          </button>
        </div>

        {loading ? (
          <div className="flex justify-center py-10">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-emerald-600" />
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm bg-slate-50 rounded-xl p-3 border border-slate-200/80 min-w-0">
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Chemist</p>
                <p className="font-bold text-slate-900 mt-0.5 truncate">{chemistName}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Distributor</p>
                <p className="font-bold text-slate-900 mt-0.5 truncate">{distributorName}</p>
              </div>
              <div className="min-w-0">
                <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">Order Status</p>
                <SearchableSelect
                  value={orderStatus}
                  onChange={(e) => setOrderStatus(e.target.value)}
                  placeholder="Order Status"
                >
                  <option value="PENDING">PENDING</option>
                  <option value="CONFIRMED">CONFIRMED</option>
                  <option value="SHIPPED">SHIPPED</option>
                  <option value="DELIVERED">DELIVERED</option>
                  <option value="CANCELLED">CANCELLED</option>
                </SearchableSelect>
              </div>
            </div>

            <PrescribedDoctorPicker
              chemistId={chemistId}
              doctorId={doctorId}
              initialDoctor={initialDoctor}
              onChange={setDoctorId}
            />

            <InvoiceTypeToggle value={pricingMode} onChange={setPricingMode} />

            <OrderLineItemsEditor
              items={items}
              products={products}
              activeSchemes={activeSchemes}
              isStrictAdmin={isStrictAdmin}
              pricingMode={pricingMode}
              onUpdate={updateItem}
              onAdd={addItem}
              onRemove={removeItem}
            />

            {error && <p className="text-sm font-medium text-red-600">{error}</p>}

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting}
              className="w-full bg-emerald-600 text-white px-4 py-3 rounded-xl text-sm font-bold hover:bg-emerald-700 disabled:opacity-50"
            >
              {submitting ? "Saving Changes…" : "Save Changes & Sync Invoice"}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

// ─── Interactive Status Funnel Tile ────────────────────────────────────────────
function KpiTile({
  icon: Icon,
  label,
  value,
  sharePct,
  tone,
  active,
  onClick,
}: {
  icon: typeof ShoppingCart;
  label: string;
  value: string;
  sharePct: number;
  tone: string;
  active?: boolean;
  onClick?: () => void;
}) {
  const toneClass =
    tone === "warn"
      ? "bg-amber-100 text-amber-700"
      : tone === "good"
      ? "bg-emerald-100 text-emerald-700"
      : tone === "blue"
      ? "bg-sky-100 text-sky-700"
      : "bg-purple-100 text-purple-700";

  const barClass =
    tone === "warn"
      ? "bg-amber-500"
      : tone === "good"
      ? "bg-emerald-500"
      : tone === "blue"
      ? "bg-sky-500"
      : "bg-purple-500";

  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left bg-white rounded-2xl p-4 sm:p-5 shadow-sm border transition-all hover:shadow-md ${
        active ? "border-emerald-500 ring-2 ring-emerald-500/20" : "border-slate-200/80"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${toneClass}`}>
          <Icon size={20} />
        </div>
        <span className="text-[11px] font-bold text-slate-400 tabular-nums">{sharePct}%</span>
      </div>
      <p className="text-2xl sm:text-3xl font-display font-bold text-slate-900 mt-3.5 tabular-nums">{value}</p>
      <div className="flex items-center justify-between mt-1">
        <p className="text-xs font-bold text-slate-500 uppercase tracking-wider">{label}</p>
        {active && <span className="text-[10px] font-bold text-emerald-600">Filtered</span>}
      </div>
      <div className="h-1 bg-slate-100 rounded-full overflow-hidden mt-2.5">
        <div className={`h-full rounded-full transition-all duration-500 ${barClass}`} style={{ width: `${sharePct}%` }} />
      </div>
    </button>
  );
}
