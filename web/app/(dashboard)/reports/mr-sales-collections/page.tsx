"use client";

import React, { useEffect, useState, useMemo, useCallback } from "react";
import Link from "next/link";
import ExcelJS from "exceljs";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import {
  ArrowLeft,
  Calendar,
  ChevronDown,
  ChevronRight,
  Download,
  FileSpreadsheet,
  Printer,
  RefreshCw,
  Search,
  IndianRupee,
  Wallet,
  Receipt,
  CheckCircle2,
  AlertCircle,
  TrendingUp,
  Package,
  Store,
  Users,
  BarChart3,
  ArrowUpDown,
  X,
  ChevronsDownUp,
  Layers,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { SearchableSelect } from "@/components/searchable-select";

type PaymentModeKey = "CASH" | "UPI" | "BANK" | "CHEQUE" | "UNSPECIFIED";

interface MrOption {
  id: string;
  name: string;
  role: string;
  email: string;
  phone: string;
  primaryTerritory: string;
}

interface OrderLineItem {
  id: string;
  productId: string;
  productName: string;
  sku: string;
  hsnCode: string;
  batchNo: string;
  quantity: number;
  freeQty: number;
  rate: number;
  discountPct: number;
  discountAmt: number;
  gstPct: number;
  taxable: number;
  gstAmt: number;
  lineTotal: number;
  unitCost: number;
  costSource: string;
  costExact: boolean;
  lineCost: number;
  profit: number;
  marginPct: number;
}

interface OrderRow {
  id: string;
  date: string;
  dateShort: string;
  status: string;
  employeeId: string;
  mrName: string;
  territory: string;
  chemistId: string | null;
  partyName: string;
  partyType: string;
  partyGstNo: string | null;
  distributorName: string;
  hasInvoice: boolean;
  invoiceNo: string | null;
  invoicePaid: boolean;
  dueDate: string | null;
  billedUnits: number;
  freeUnits: number;
  taxableTotal: number;
  discountTotal: number;
  gstTotal: number;
  roundOff: number;
  grandTotal: number;
  linkedCollected: number;
  balanceDue: number;
  costTotal: number;
  costExact: boolean;
  profit: number;
  marginPct: number;
  items: OrderLineItem[];
}

interface CollectionRow {
  id: string;
  date: string;
  dateShort: string;
  timeShort: string;
  employeeId: string;
  mrName: string;
  territory: string;
  chemistId: string;
  chemistName: string;
  amount: number;
  paymentMode: PaymentModeKey;
  linkedInvoiceNo: string | null;
  refNumber: string;
  runningTotal: number;
}

interface MrRow {
  employeeId: string;
  mrName: string;
  role: string;
  email: string;
  phone: string;
  territory: string;
  ordersCount: number;
  pendingOrders: number;
  confirmedOrders: number;
  shippedOrders: number;
  deliveredOrders: number;
  invoicedCount: number;
  paidInvoicesCount: number;
  unpaidInvoicesCount: number;
  uniqueChemists: number;
  billedUnits: number;
  freeUnits: number;
  bookedTaxable: number;
  bookedGst: number;
  bookedTotal: number;
  invoicedTotal: number;
  deliveredTotal: number;
  collectionsCount: number;
  collectedTotal: number;
  modes: Record<PaymentModeKey, number>;
  pendingAgainstInvoiced: number;
  pendingAgainstBooked: number;
  collectionPctInvoiced: number;
  collectionPctBooked: number;
  costTotal: number;
  grossProfit: number;
  grossMarginPct: number;
  approvedExpenses: number;
  netProfit: number;
  lastOrderDate: string | null;
  lastCollectionDate: string | null;
}

interface ChemistRow {
  chemistId: string;
  chemistName: string;
  territory: string;
  mrNames: string;
  ordersCount: number;
  invoicesCount: number;
  bookedTotal: number;
  invoicedTotal: number;
  collectedTotal: number;
  pendingBalance: number;
  pendingAgainstBooked: number;
  collectionPct: number;
  lastOrderDate: string | null;
  lastPaymentDate: string | null;
}

interface ProductRow {
  productId: string;
  productName: string;
  sku: string;
  billedQty: number;
  freeQty: number;
  taxableRevenue: number;
  gstAmount: number;
  totalValue: number;
  costTotal: number;
  profit: number;
  marginPct: number;
  costSource: string;
  ordersCount: number;
  chemistsCount: number;
}

interface TrendRow {
  month: string;
  bookedTotal: number;
  invoicedTotal: number;
  collectedTotal: number;
  ordersCount: number;
  collectionsCount: number;
}

interface ApiPayload {
  meta: {
    timeframe: string;
    label: string;
    startDate: string;
    endDate: string;
    selectedMrId: string | null;
    selectedMrName: string | null;
    orderStatusFilter: string;
    searchQuery: string;
    generatedAt: string;
    isMrScoped: boolean;
  };
  mrs: MrOption[];
  summary: {
    totalMrsShown: number;
    totalOrders: number;
    pendingOrders: number;
    confirmedOrders: number;
    shippedOrders: number;
    deliveredOrders: number;
    totalBilledUnits: number;
    totalFreeUnits: number;
    uniqueChemists: number;
    bookedTaxable: number;
    bookedDiscount: number;
    bookedGst: number;
    bookedTotal: number;
    invoicedCount: number;
    paidInvoicesCount: number;
    unpaidInvoicesCount: number;
    invoicedTaxable: number;
    invoicedGst: number;
    invoicedTotal: number;
    deliveredCount: number;
    deliveredTotal: number;
    collectionsCount: number;
    totalCollected: number;
    modeBreakdown: Record<PaymentModeKey, number>;
    pendingAgainstInvoiced: number;
    pendingAgainstBooked: number;
    collectionPctInvoiced: number;
    collectionPctBooked: number;
    grossCost: number;
    grossProfit: number;
    grossMarginPct: number;
    approvedExpenses: number;
    netProfit: number;
    costBasisExact: boolean;
  };
  mrBreakdown: MrRow[];
  orders: OrderRow[];
  collections: CollectionRow[];
  chemistBreakdown: ChemistRow[];
  productBreakdown: ProductRow[];
  monthlyTrend: TrendRow[];
}

const fmt = (n: number) =>
  `₹${(Number(n) || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtInt = (n: number) => (Number(n) || 0).toLocaleString("en-IN");

const MODE_META: Record<PaymentModeKey, { label: string; cls: string; bar: string }> = {
  CASH: { label: "Cash", cls: "bg-emerald-50 text-emerald-700 border-emerald-200", bar: "bg-emerald-500" },
  UPI: { label: "UPI / Digital", cls: "bg-blue-50 text-blue-700 border-blue-200", bar: "bg-blue-500" },
  BANK: { label: "Bank / NEFT", cls: "bg-indigo-50 text-indigo-700 border-indigo-200", bar: "bg-indigo-500" },
  CHEQUE: { label: "Cheque", cls: "bg-purple-50 text-purple-700 border-purple-200", bar: "bg-purple-500" },
  UNSPECIFIED: { label: "Other / Untagged", cls: "bg-slate-100 text-slate-700 border-slate-200", bar: "bg-slate-400" },
};

const ORDER_STATUS_CLS: Record<string, string> = {
  DELIVERED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  SHIPPED: "bg-blue-50 text-blue-700 border-blue-200",
  CONFIRMED: "bg-indigo-50 text-indigo-700 border-indigo-200",
  PENDING: "bg-amber-50 text-amber-800 border-amber-200",
  CANCELLED: "bg-rose-50 text-rose-700 border-rose-200",
};

function styleHeaderRow(row: ExcelJS.Row, bgHex = "065F46") {
  row.eachCell((cell) => {
    cell.font = { name: "Segoe UI", size: 10, bold: true, color: { argb: "FFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: bgHex } };
    cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
    cell.border = {
      top: { style: "thin", color: { argb: "CBD5E1" } },
      bottom: { style: "medium", color: { argb: "0F172A" } },
      left: { style: "thin", color: { argb: "CBD5E1" } },
      right: { style: "thin", color: { argb: "CBD5E1" } },
    };
  });
  row.height = 24;
}

function autoFit(ws: ExcelJS.Worksheet) {
  ws.columns.forEach((col) => {
    let maxLen = 10;
    col.eachCell?.({ includeEmpty: false }, (cell) => {
      const s = cell.value == null ? "" : String(cell.value);
      if (s.length > maxLen) maxLen = s.length;
    });
    col.width = Math.min(44, Math.max(12, maxLen + 4));
  });
}

async function exportWorkbook(data: ApiPayload) {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Metapharsic Lifesciences — Trend MR";
  wb.created = new Date();
  const CURR = '"₹"#,##0.00';

  // Sheet 1: Executive Summary & MR Scorecard
  const s1 = wb.addWorksheet("Executive Summary", { views: [{ state: "frozen", ySplit: 12 }] });
  s1.mergeCells("A1:P1");
  s1.getCell("A1").value = `Metapharsic Lifesciences — MR Sales & Collections Report`;
  s1.getCell("A1").font = { name: "Segoe UI", size: 16, bold: true, color: { argb: "FFFFFF" } };
  s1.getCell("A1").fill = { type: "pattern", pattern: "solid", fgColor: { argb: "065F46" } };
  s1.getCell("A1").alignment = { horizontal: "left", vertical: "middle" };
  s1.getRow(1).height = 30;

  s1.mergeCells("A2:P2");
  s1.getCell("A2").value = `Scope: ${data.meta.selectedMrName || "All MRs"}  |  Period: ${data.meta.label} (${data.meta.startDate} to ${data.meta.endDate})  |  Orders: ${data.meta.orderStatusFilter}`;
  s1.getCell("A2").font = { name: "Segoe UI", size: 10, italic: true, color: { argb: "334155" } };

  const kpiPairs: [string, number | string, string?][] = [
    ["Booked Sales (₹)", data.summary.bookedTotal, CURR],
    ["Invoiced Sales (₹)", data.summary.invoicedTotal, CURR],
    ["Delivered Sales (₹)", data.summary.deliveredTotal, CURR],
    ["Collected Amount (₹)", data.summary.totalCollected, CURR],
    ["Pending vs Invoiced (₹)", data.summary.pendingAgainstInvoiced, CURR],
    ["Collection % (Invoiced)", `${data.summary.collectionPctInvoiced}%`],
    ["Gross Profit (₹)", data.summary.grossProfit, CURR],
    ["Net Profit after Exp (₹)", data.summary.netProfit, CURR],
  ];
  s1.addRow([]);
  const kRow = s1.addRow(kpiPairs.map((k) => k[0]));
  kRow.font = { bold: true, size: 9, color: { argb: "475569" } };
  const vRow = s1.addRow(kpiPairs.map((k) => k[1]));
  vRow.font = { bold: true, size: 12, color: { argb: "065F46" } };
  kpiPairs.forEach((k, idx) => {
    if (k[2]) vRow.getCell(idx + 1).numFmt = k[2];
  });

  s1.addRow([]);
  s1.addRow(["Payment Mode Breakdown", "Cash (₹)", "UPI (₹)", "Bank/NEFT (₹)", "Cheque (₹)", "Other/Untagged (₹)"]).font = { bold: true };
  const mRow = s1.addRow([
    "Collected",
    data.summary.modeBreakdown.CASH,
    data.summary.modeBreakdown.UPI,
    data.summary.modeBreakdown.BANK,
    data.summary.modeBreakdown.CHEQUE,
    data.summary.modeBreakdown.UNSPECIFIED,
  ]);
  for (let i = 2; i <= 6; i++) mRow.getCell(i).numFmt = CURR;

  s1.addRow([]);
  s1.addRow(["MR-by-MR Sales & Collections Scorecard"]).font = { bold: true, size: 12 };
  const h1 = s1.addRow([
    "MR Name", "Role", "Territory", "Orders", "Pending", "Confirmed", "Shipped", "Delivered",
    "Invoices", "Paid Inv", "Chemists", "Billed Qty", "Free Qty",
    "Booked Sales (₹)", "Invoiced (₹)", "Delivered (₹)", "Collected (₹)",
    "Cash (₹)", "UPI (₹)", "Other/Untagged (₹)", "Pending vs Inv (₹)",
    "Coll % (Inv)", "Gross Profit (₹)", "Expenses (₹)", "Net Profit (₹)",
  ]);
  styleHeaderRow(h1);
  for (const m of data.mrBreakdown) {
    const r = s1.addRow([
      m.mrName, m.role, m.territory, m.ordersCount, m.pendingOrders, m.confirmedOrders, m.shippedOrders, m.deliveredOrders,
      m.invoicedCount, m.paidInvoicesCount, m.uniqueChemists, m.billedUnits, m.freeUnits,
      m.bookedTotal, m.invoicedTotal, m.deliveredTotal, m.collectedTotal,
      m.modes.CASH, m.modes.UPI, m.modes.BANK + m.modes.CHEQUE + m.modes.UNSPECIFIED,
      m.pendingAgainstInvoiced, `${m.collectionPctInvoiced}%`, m.grossProfit, m.approvedExpenses, m.netProfit,
    ]);
    [14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25].forEach((c) => (r.getCell(c).numFmt = CURR));
  }
  const tot = s1.addRow([
    "TOTAL", "", "", data.summary.totalOrders, data.summary.pendingOrders, data.summary.confirmedOrders, data.summary.shippedOrders, data.summary.deliveredOrders,
    data.summary.invoicedCount, data.summary.paidInvoicesCount, data.summary.uniqueChemists, data.summary.totalBilledUnits, data.summary.totalFreeUnits,
    data.summary.bookedTotal, data.summary.invoicedTotal, data.summary.deliveredTotal, data.summary.totalCollected,
    data.summary.modeBreakdown.CASH, data.summary.modeBreakdown.UPI,
    data.summary.modeBreakdown.BANK + data.summary.modeBreakdown.CHEQUE + data.summary.modeBreakdown.UNSPECIFIED,
    data.summary.pendingAgainstInvoiced, `${data.summary.collectionPctInvoiced}%`, data.summary.grossProfit, data.summary.approvedExpenses, data.summary.netProfit,
  ]);
  tot.font = { bold: true };
  [14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25].forEach((c) => (tot.getCell(c).numFmt = CURR));
  autoFit(s1);

  // Sheet 2: Orders & Invoices
  const s2 = wb.addWorksheet("Orders & Invoices", { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeaderRow(s2.addRow([
    "Date", "MR Name", "Territory", "Status", "Invoice No", "Paid?", "Party Name", "Party Type", "Distributor",
    "Billed Qty", "Free Qty", "Taxable (₹)", "Discount (₹)", "GST (₹)", "Round Off (₹)", "Grand Total (₹)",
    "Linked Collected (₹)", "Balance Due (₹)", "Cost (₹)", "Profit (₹)", "Margin %",
  ]));
  for (const o of data.orders) {
    const r = s2.addRow([
      o.dateShort, o.mrName, o.territory, o.status, o.invoiceNo || "Not Invoiced", o.hasInvoice ? (o.invoicePaid ? "PAID" : "UNPAID") : "—",
      o.partyName, o.partyType, o.distributorName, o.billedUnits, o.freeUnits,
      o.taxableTotal, o.discountTotal, o.gstTotal, o.roundOff, o.grandTotal,
      o.linkedCollected, o.balanceDue, o.costTotal, o.profit, `${o.marginPct}%`,
    ]);
    [12, 13, 14, 15, 16, 17, 18, 19, 20].forEach((c) => (r.getCell(c).numFmt = CURR));
  }
  autoFit(s2);

  // Sheet 3: Line Items (SKUs)
  const s3 = wb.addWorksheet("Order Line Items", { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeaderRow(s3.addRow([
    "Date", "MR Name", "Invoice No", "Party", "Order Status", "Product", "SKU", "HSN", "Batch",
    "Qty", "Free Qty", "Rate (₹)", "Disc %", "Taxable (₹)", "GST %", "GST (₹)", "Line Total (₹)",
    "Unit Cost (₹)", "Cost Source", "Line Cost (₹)", "Profit (₹)", "Margin %",
  ]));
  for (const o of data.orders) {
    for (const it of o.items) {
      const r = s3.addRow([
        o.dateShort, o.mrName, o.invoiceNo || "—", o.partyName, o.status, it.productName, it.sku, it.hsnCode, it.batchNo,
        it.quantity, it.freeQty, it.rate, it.discountPct, it.taxable, it.gstPct, it.gstAmt, it.lineTotal,
        it.unitCost, it.costSource, it.lineCost, it.profit, `${it.marginPct}%`,
      ]);
      [12, 14, 16, 17, 18, 20, 21].forEach((c) => (r.getCell(c).numFmt = CURR));
    }
  }
  autoFit(s3);

  // Sheet 4: Collections Ledger
  const s4 = wb.addWorksheet("Collections Ledger", { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeaderRow(s4.addRow(["Date", "Time", "MR Name", "Territory", "Chemist", "Payment Mode", "Linked Invoice", "Reference Note", "Amount (₹)", "Running Total (₹)"]));
  for (const c of data.collections) {
    const r = s4.addRow([c.dateShort, c.timeShort, c.mrName, c.territory, c.chemistName, c.paymentMode, c.linkedInvoiceNo || "—", c.refNumber, c.amount, c.runningTotal]);
    r.getCell(9).numFmt = CURR;
    r.getCell(10).numFmt = CURR;
  }
  autoFit(s4);

  // Sheet 5: Chemist Balance
  const s5 = wb.addWorksheet("Chemist Balance", { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeaderRow(s5.addRow(["Chemist", "Territory", "MR(s)", "Orders", "Invoices", "Booked (₹)", "Invoiced (₹)", "Collected (₹)", "Pending vs Inv (₹)", "Coll %", "Last Order", "Last Payment"]));
  for (const ch of data.chemistBreakdown) {
    const r = s5.addRow([ch.chemistName, ch.territory, ch.mrNames, ch.ordersCount, ch.invoicesCount, ch.bookedTotal, ch.invoicedTotal, ch.collectedTotal, ch.pendingBalance, `${ch.collectionPct}%`, ch.lastOrderDate || "—", ch.lastPaymentDate || "—"]);
    [6, 7, 8, 9].forEach((c) => (r.getCell(c).numFmt = CURR));
  }
  autoFit(s5);

  // Sheet 6: Product Summary
  const s6 = wb.addWorksheet("Product Summary", { views: [{ state: "frozen", ySplit: 1 }] });
  styleHeaderRow(s6.addRow(["Product", "SKU", "Orders", "Chemists", "Billed Qty", "Free Qty", "Taxable (₹)", "GST (₹)", "Total Value (₹)", "Cost (₹)", "Profit (₹)", "Margin %", "Cost Source"]));
  for (const p of data.productBreakdown) {
    const r = s6.addRow([p.productName, p.sku, p.ordersCount, p.chemistsCount, p.billedQty, p.freeQty, p.taxableRevenue, p.gstAmount, p.totalValue, p.costTotal, p.profit, `${p.marginPct}%`, p.costSource]);
    [7, 8, 9, 10, 11].forEach((c) => (r.getCell(c).numFmt = CURR));
  }
  autoFit(s6);

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const mrSlug = data.meta.selectedMrName ? data.meta.selectedMrName.replace(/[^a-zA-Z0-9]+/g, "_") : "All_MRs";
  a.href = url;
  a.download = `MR_Sales_Collections_${mrSlug}_${data.meta.startDate}_to_${data.meta.endDate}.xlsx`;
  a.click();
  URL.revokeObjectURL(url);
}

export default function MrSalesCollectionsPage() {
  const [data, setData] = useState<ApiPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);

  const [timeframe, setTimeframe] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [selectedMrId, setSelectedMrId] = useState("");
  const [orderStatusFilter, setOrderStatusFilter] = useState("ACTIVE");
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  const [activeTab, setActiveTab] = useState<"orders" | "collections" | "chemists" | "products" | "trends">("orders");
  const [expandedOrderIds, setExpandedOrderIds] = useState<Set<string>>(new Set());
  const [mrSortKey, setMrSortKey] = useState<keyof MrRow>("bookedTotal");
  const [mrSortDir, setMrSortDir] = useState<"asc" | "desc">("desc");

  useEffect(() => {
    if (typeof window === "undefined") return;
    const sp = new URLSearchParams(window.location.search);
    const urlMr = sp.get("mrId");
    const urlTf = sp.get("timeframe");
    if (urlMr) setSelectedMrId(urlMr);
    if (urlTf) setTimeframe(urlTf);
  }, []);

  const fetchData = useCallback(() => {
    setLoading(true);
    setError(null);
    const params: Record<string, string> = { timeframe, orderStatus: orderStatusFilter };
    if (timeframe === "custom" && startDate) params.startDate = startDate;
    if (timeframe === "custom" && endDate) params.endDate = endDate;
    if (selectedMrId) params.mrId = selectedMrId;
    if (appliedSearch.trim()) params.search = appliedSearch.trim();

    apiClient
      .get("/api/reports/mr-sales-collections", { params })
      .then((res) => setData(res.data.data))
      .catch(() => setError("Failed to load MR Sales & Collections report."))
      .finally(() => setLoading(false));
  }, [timeframe, startDate, endDate, selectedMrId, orderStatusFilter, appliedSearch]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const sortedMrs = useMemo(() => {
    if (!data?.mrBreakdown) return [];
    return [...data.mrBreakdown].sort((a, b) => {
      const va = a[mrSortKey];
      const vb = b[mrSortKey];
      if (typeof va === "number" && typeof vb === "number") {
        return mrSortDir === "asc" ? va - vb : vb - va;
      }
      return mrSortDir === "asc"
        ? String(va ?? "").localeCompare(String(vb ?? ""))
        : String(vb ?? "").localeCompare(String(va ?? ""));
    });
  }, [data, mrSortKey, mrSortDir]);

  const toggleMrSort = (key: keyof MrRow) => {
    if (mrSortKey === key) setMrSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else {
      setMrSortKey(key);
      setMrSortDir("desc");
    }
  };

  const toggleOrder = (id: string) => {
    setExpandedOrderIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const expandAllOrders = () => {
    if (!data?.orders) return;
    if (expandedOrderIds.size === data.orders.length) setExpandedOrderIds(new Set());
    else setExpandedOrderIds(new Set(data.orders.map((o) => o.id)));
  };

  const handleExport = async () => {
    if (!data) return;
    setExporting(true);
    try {
      await exportWorkbook(data);
    } finally {
      setExporting(false);
    }
  };

  const s = data?.summary;

  return (
    <div className="space-y-5 pb-12 text-slate-900">
      {/* Header */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3.5">
          <div className="p-3 rounded-xl bg-gradient-to-br from-primary-600 to-emerald-700 text-white shadow-sm shrink-0">
            <IndianRupee className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href="/reports"
                className="text-xs font-semibold text-primary-700 hover:underline inline-flex items-center gap-1 print:hidden"
              >
                <ArrowLeft className="w-3.5 h-3.5" /> Executive BI
              </Link>
              <span className="text-slate-300 print:hidden">/</span>
              <span className="text-[11px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                Complete Bit-by-Bit Ledger
              </span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 mt-1">
              MR Sales &amp; Collections Report
              {data?.meta.selectedMrName ? ` — ${data.meta.selectedMrName}` : ""}
            </h1>
            <p className="text-xs text-slate-600 mt-0.5">
              Every order, invoice, medicine line item, GST split, receipt, payment mode, chemist balance &amp; net margin reconciled live from PostgreSQL.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 print:hidden">
          <button
            onClick={fetchData}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-50 hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 transition disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin text-primary-600" : ""}`} /> Refresh
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700 transition"
          >
            <Printer className="w-3.5 h-3.5" /> Print / PDF
          </button>
          <button
            onClick={handleExport}
            disabled={!data || exporting}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold shadow-sm transition disabled:opacity-50"
          >
            <FileSpreadsheet className="w-4 h-4" />
            {exporting ? "Building Workbook..." : "Export Excel (6 Sheets)"}
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-3 print:hidden">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs font-semibold text-slate-600 flex items-center gap-1 mr-1">
            <Calendar className="w-3.5 h-3.5 text-primary-600" /> Period:
          </span>
          {[
            { id: "all", label: "All Time" },
            { id: "this_month", label: "This Month" },
            { id: "last_month", label: "Last Month" },
            { id: "qtd", label: "Quarter (QTD)" },
            { id: "ytd", label: "Fiscal (YTD)" },
            { id: "custom", label: "Custom Range" },
          ].map((tf) => (
            <button
              key={tf.id}
              onClick={() => setTimeframe(tf.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition ${
                timeframe === tf.id
                  ? "bg-primary-600 text-white border-primary-600 shadow-sm"
                  : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
              }`}
            >
              {tf.label}
            </button>
          ))}

          {timeframe === "custom" && (
            <div className="flex items-center gap-1.5 ml-2 bg-slate-50 border border-slate-300 rounded-xl px-2.5 py-1">
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="bg-transparent text-xs text-slate-900 outline-none font-mono"
              />
              <span className="text-slate-400 text-xs">to</span>
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="bg-transparent text-xs text-slate-900 outline-none font-mono"
              />
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
          {!data?.meta.isMrScoped && (
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-slate-600">MR:</span>
              <div className="w-64">
                <SearchableSelect
                  value={selectedMrId}
                  onValueChange={(v) => setSelectedMrId(v)}
                  placeholder="All MRs Combined"
                  searchPlaceholder="Search MR name..."
                  options={[
                    { value: "", label: "All MRs Combined" },
                    ...(data?.mrs ?? []).map((m) => ({
                      value: m.id,
                      label: m.name,
                      sublabel: `${m.role} • ${m.primaryTerritory}`,
                    })),
                  ]}
                  buttonClassName="bg-slate-50 border border-slate-300 text-slate-900 text-xs rounded-xl"
                  allowClear
                />
              </div>
            </div>
          )}

          <div className="flex items-center gap-1.5">
            <span className="text-xs font-semibold text-slate-600">Sales Scope:</span>
            {[
              { id: "ACTIVE", label: "All Active" },
              { id: "INVOICED", label: "Invoiced Only" },
              { id: "DELIVERED", label: "Delivered Only" },
            ].map((st) => (
              <button
                key={st.id}
                onClick={() => setOrderStatusFilter(st.id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition ${
                  orderStatusFilter === st.id
                    ? "bg-emerald-600 text-white border-emerald-600"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setAppliedSearch(searchInput);
            }}
            className="flex items-center gap-1.5 flex-1 min-w-[220px] max-w-md ml-auto"
          >
            <div className="relative flex-1">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder="Search chemist, invoice, ref, product, batch..."
                className="w-full bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:outline-none focus:bg-white focus:border-primary-600"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchInput("");
                    setAppliedSearch("");
                  }}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-primary-600 hover:bg-primary-700 text-white text-xs font-bold transition"
            >
              Apply
            </button>
          </form>
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center gap-2 text-sm text-rose-700 font-medium">
          <AlertCircle className="w-4 h-4 shrink-0" />
          {error}
        </div>
      )}

      {loading && !data && (
        <div className="bg-white border border-slate-200 rounded-2xl p-16 text-center space-y-2 shadow-sm">
          <RefreshCw className="w-7 h-7 animate-spin mx-auto text-primary-600" />
          <p className="text-xs font-semibold text-slate-600">Loading MR Sales &amp; Collections breakdown...</p>
        </div>
      )}

      {data && s && (
        <>
          {/* 8 KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <KpiCard
              icon={IndianRupee}
              label="Total Booked Sales"
              value={fmt(s.bookedTotal)}
              sub={`${fmtInt(s.totalOrders)} orders • Taxbl ${fmt(s.bookedTaxable)} + GST ${fmt(s.bookedGst)}`}
              tone="blue"
            />
            <KpiCard
              icon={Receipt}
              label="Invoiced Sales"
              value={fmt(s.invoicedTotal)}
              sub={`${fmtInt(s.invoicedCount)} inv • ${s.paidInvoicesCount} paid / ${s.unpaidInvoicesCount} unpaid`}
              tone="indigo"
            />
            <KpiCard
              icon={CheckCircle2}
              label="Delivered Sales"
              value={fmt(s.deliveredTotal)}
              sub={`${fmtInt(s.deliveredCount)} delivered • ${s.pendingOrders} pend / ${s.confirmedOrders} conf / ${s.shippedOrders} ship`}
              tone="teal"
            />
            <KpiCard
              icon={Wallet}
              label="Collected Amount"
              value={fmt(s.totalCollected)}
              sub={`${fmtInt(s.collectionsCount)} receipt(s) recorded`}
              tone="emerald"
            />
            <KpiCard
              icon={TrendingUp}
              label="Collection Efficiency"
              value={`${s.collectionPctInvoiced}%`}
              sub={`of Invoiced • ${s.collectionPctBooked}% of Booked Sales`}
              tone={s.collectionPctInvoiced >= 75 ? "emerald" : s.collectionPctInvoiced >= 40 ? "amber" : "rose"}
            />
            <KpiCard
              icon={AlertCircle}
              label={s.pendingAgainstInvoiced >= 0 ? "Pending Balance (vs Inv)" : "Advance / Credit (vs Inv)"}
              value={fmt(Math.abs(s.pendingAgainstInvoiced))}
              sub={`vs Booked: ${fmt(s.pendingAgainstBooked)}`}
              tone={s.pendingAgainstInvoiced > 0 ? "rose" : "emerald"}
            />
            <KpiCard
              icon={BarChart3}
              label="Gross Profit → Net"
              value={fmt(s.netProfit)}
              sub={`Gross ${fmt(s.grossProfit)} (${s.grossMarginPct}%) − Exp ${fmt(s.approvedExpenses)}${s.costBasisExact ? "" : " *"}`}
              tone="emerald"
            />
            <KpiCard
              icon={Package}
              label="Units Sold & Reach"
              value={`${fmtInt(s.totalBilledUnits)} + ${fmtInt(s.totalFreeUnits)} free`}
              sub={`${fmtInt(s.uniqueChemists)} unique chemist(s) • ${s.totalMrsShown} staff`}
              tone="slate"
            />
          </div>

          {/* Payment Mode Breakdown Strip */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-sm space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                Collection Breakdown by Payment Mode
              </h2>
              <span className="text-[11px] text-slate-500">
                Parsed from collection reference tags • Total {fmt(s.totalCollected)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {(Object.keys(MODE_META) as PaymentModeKey[]).map((key) => {
                const amt = s.modeBreakdown[key] || 0;
                const pct = s.totalCollected > 0 ? Math.round((amt / s.totalCollected) * 100) : 0;
                const meta = MODE_META[key];
                return (
                  <div key={key} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${meta.cls}`}>
                        {meta.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 font-bold">{pct}%</span>
                    </div>
                    <p className="text-sm font-black font-mono text-slate-900">{fmt(amt)}</p>
                    <div className="h-1.5 w-full bg-slate-200 rounded-full overflow-hidden">
                      <div className={`h-full ${meta.bar} rounded-full`} style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
            {!s.costBasisExact && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-1.5">
                * Some line items lack an explicit manufacturer <code>purchaseRate</code>; their cost is derived via <code>lib/pricing.ts</code> margin rules (shown per SKU in the line-item breakdown).
              </p>
            )}
          </div>

          {/* Section 1: MR-by-MR Scorecard */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 bg-slate-50/70">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Users className="w-4 h-4 text-primary-600" />
                  MR-by-MR Sales &amp; Collections Scorecard ({sortedMrs.length})
                </h2>
                <p className="text-[11px] text-slate-600">
                  Click any MR row to filter every tab below to that representative&apos;s complete breakdown.
                </p>
              </div>
              {selectedMrId && (
                <button
                  onClick={() => setSelectedMrId("")}
                  className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 border border-slate-300 text-xs font-semibold text-slate-700"
                >
                  Show All MRs
                </button>
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                  <tr>
                    <SortTh label="MR / Territory" k="mrName" cur={mrSortKey} onSort={toggleMrSort} />
                    <SortTh label="Orders (P/C/S/D)" k="ordersCount" cur={mrSortKey} onSort={toggleMrSort} align="center" />
                    <SortTh label="Booked Sales" k="bookedTotal" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <SortTh label="Invoiced" k="invoicedTotal" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <SortTh label="Delivered" k="deliveredTotal" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <SortTh label="Collected" k="collectedTotal" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <th className="p-3 font-bold text-[10px] uppercase tracking-wider whitespace-nowrap">Mode Split</th>
                    <SortTh label="Pending (vs Inv)" k="pendingAgainstInvoiced" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <SortTh label="Coll %" k="collectionPctInvoiced" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <SortTh label="Net Profit" k="netProfit" cur={mrSortKey} onSort={toggleMrSort} align="right" />
                    <th className="p-3 font-bold text-[10px] uppercase tracking-wider text-right print:hidden">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {sortedMrs.map((m) => (
                    <tr
                      key={m.employeeId}
                      onClick={() => setSelectedMrId(m.employeeId)}
                      className={`cursor-pointer transition ${
                        selectedMrId === m.employeeId ? "bg-emerald-50" : "odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/50"
                      }`}
                    >
                      <td className="p-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900">{m.mrName}</div>
                        <div className="text-[10px] text-slate-500">
                          {m.territory} • {m.uniqueChemists} chemist(s) • {fmtInt(m.billedUnits)}+{fmtInt(m.freeUnits)} units
                        </div>
                      </td>
                      <td className="p-3 text-center whitespace-nowrap">
                        <div className="font-bold text-slate-900">{m.ordersCount}</div>
                        <div className="text-[10px] font-mono text-slate-500">
                          {m.pendingOrders}/{m.confirmedOrders}/{m.shippedOrders}/{m.deliveredOrders}
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-slate-900">{fmt(m.bookedTotal)}</div>
                        <div className="text-[10px] text-slate-500">GST {fmt(m.bookedGst)}</div>
                      </td>
                      <td className="p-3 text-right font-mono whitespace-nowrap">
                        <div className="font-bold text-indigo-700">{fmt(m.invoicedTotal)}</div>
                        <div className="text-[10px] text-slate-500">
                          {m.invoicedCount} inv ({m.paidInvoicesCount} paid)
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono font-semibold text-teal-700 whitespace-nowrap">
                        {fmt(m.deliveredTotal)}
                      </td>
                      <td className="p-3 text-right font-mono whitespace-nowrap">
                        <div className="font-black text-emerald-700">{fmt(m.collectedTotal)}</div>
                        <div className="text-[10px] text-slate-500">{m.collectionsCount} receipt(s)</div>
                      </td>
                      <td className="p-3 whitespace-nowrap text-[10px] text-slate-700 space-y-0.5">
                        {m.modes.CASH > 0 && <div>Cash: <b className="font-mono">{fmt(m.modes.CASH)}</b></div>}
                        {m.modes.UPI > 0 && <div>UPI: <b className="font-mono">{fmt(m.modes.UPI)}</b></div>}
                        {m.modes.BANK + m.modes.CHEQUE > 0 && (
                          <div>Bank/Chq: <b className="font-mono">{fmt(m.modes.BANK + m.modes.CHEQUE)}</b></div>
                        )}
                        {m.modes.UNSPECIFIED > 0 && (
                          <div>Other: <b className="font-mono">{fmt(m.modes.UNSPECIFIED)}</b></div>
                        )}
                        {m.collectedTotal === 0 && <span className="text-slate-400">—</span>}
                      </td>
                      <td className={`p-3 text-right font-mono font-bold whitespace-nowrap ${m.pendingAgainstInvoiced > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                        {fmt(m.pendingAgainstInvoiced)}
                      </td>
                      <td className="p-3 text-right whitespace-nowrap">
                        <div className="font-bold font-mono text-slate-900">{m.collectionPctInvoiced}%</div>
                        <div className="w-16 ml-auto h-1.5 bg-slate-200 rounded-full overflow-hidden mt-0.5">
                          <div
                            className={`h-full rounded-full ${m.collectionPctInvoiced >= 75 ? "bg-emerald-500" : m.collectionPctInvoiced >= 40 ? "bg-amber-500" : "bg-rose-500"}`}
                            style={{ width: `${Math.min(100, Math.max(0, m.collectionPctInvoiced))}%` }}
                          />
                        </div>
                      </td>
                      <td className="p-3 text-right font-mono whitespace-nowrap">
                        <div className={`font-bold ${m.netProfit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>{fmt(m.netProfit)}</div>
                        <div className="text-[10px] text-slate-500">Exp {fmt(m.approvedExpenses)}</div>
                      </td>
                      <td className="p-3 text-right whitespace-nowrap print:hidden">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedMrId(m.employeeId);
                          }}
                          className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold"
                        >
                          Details →
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
                <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold text-slate-900">
                  <tr>
                    <td className="p-3">GRAND TOTAL ({sortedMrs.length} staff)</td>
                    <td className="p-3 text-center font-mono">{s.totalOrders} ({s.pendingOrders}/{s.confirmedOrders}/{s.shippedOrders}/{s.deliveredOrders})</td>
                    <td className="p-3 text-right font-mono">{fmt(s.bookedTotal)}</td>
                    <td className="p-3 text-right font-mono text-indigo-800">{fmt(s.invoicedTotal)}</td>
                    <td className="p-3 text-right font-mono text-teal-800">{fmt(s.deliveredTotal)}</td>
                    <td className="p-3 text-right font-mono text-emerald-800">{fmt(s.totalCollected)}</td>
                    <td className="p-3 text-[10px] font-mono">
                      C:{fmtInt(s.modeBreakdown.CASH)} • U:{fmtInt(s.modeBreakdown.UPI)}
                    </td>
                    <td className={`p-3 text-right font-mono ${s.pendingAgainstInvoiced > 0 ? "text-rose-800" : "text-emerald-800"}`}>
                      {fmt(s.pendingAgainstInvoiced)}
                    </td>
                    <td className="p-3 text-right font-mono">{s.collectionPctInvoiced}%</td>
                    <td className="p-3 text-right font-mono text-emerald-800">{fmt(s.netProfit)}</td>
                    <td className="p-3 print:hidden" />
                  </tr>
                </tfoot>
              </table>
            </div>
          </div>

          {/* Section 2: Bit & Pieces Drilldown Tabs */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            <div className="px-4 pt-3 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50/60">
              <div className="flex flex-wrap items-center gap-1.5">
                {[
                  { id: "orders" as const, label: `Orders & Line Items (${data.orders.length})`, icon: Layers },
                  { id: "collections" as const, label: `Collections Ledger (${data.collections.length})`, icon: Wallet },
                  { id: "chemists" as const, label: `Chemist Balances (${data.chemistBreakdown.length})`, icon: Store },
                  { id: "products" as const, label: `Product / SKU Sales (${data.productBreakdown.length})`, icon: Package },
                  { id: "trends" as const, label: "Monthly Trend Chart", icon: BarChart3 },
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      onClick={() => setActiveTab(tab.id)}
                      className={`px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5 border-b-2 transition ${
                        active
                          ? "border-primary-600 text-primary-700 bg-white rounded-t-xl"
                          : "border-transparent text-slate-600 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {activeTab === "orders" && data.orders.length > 0 && (
                <button
                  onClick={expandAllOrders}
                  className="mb-2 px-2.5 py-1 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-[11px] font-semibold text-slate-700 inline-flex items-center gap-1 print:hidden"
                >
                  <ChevronsDownUp className="w-3.5 h-3.5" />
                  {expandedOrderIds.size === data.orders.length ? "Collapse All" : "Expand All Items"}
                </button>
              )}
            </div>

            {/* TAB 1: ORDERS & INVOICES WITH EXPANDABLE SKU LINE ITEMS */}
            {activeTab === "orders" && (
              <div className="overflow-x-auto">
                {data.orders.length === 0 ? (
                  <EmptyState text="No orders found for the selected filter." />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                      <tr>
                        <th className="p-3 w-8" />
                        <th className="p-3 font-bold uppercase text-[10px]">Date</th>
                        <th className="p-3 font-bold uppercase text-[10px]">MR</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Party / Distributor</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Status &amp; Invoice</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Qty+Free</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Taxable</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">GST</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Grand Total</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Tagged Coll.</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Due</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Profit</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {data.orders.map((o) => {
                        const open = expandedOrderIds.has(o.id);
                        return (
                          <React.Fragment key={o.id}>
                            <tr
                              onClick={() => toggleOrder(o.id)}
                              className="cursor-pointer hover:bg-emerald-50/50 transition odd:bg-white even:bg-slate-50/50"
                            >
                              <td className="p-3 text-slate-500">
                                {open ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                              </td>
                              <td className="p-3 font-mono whitespace-nowrap text-slate-700">{o.dateShort}</td>
                              <td className="p-3 whitespace-nowrap">
                                <div className="font-semibold text-slate-900">{o.mrName}</div>
                                <div className="text-[10px] text-slate-500">{o.territory}</div>
                              </td>
                              <td className="p-3">
                                <div className="font-bold text-slate-900">{o.partyName}</div>
                                <div className="text-[10px] text-slate-500">via {o.distributorName}</div>
                              </td>
                              <td className="p-3 whitespace-nowrap space-y-1">
                                <div>
                                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${ORDER_STATUS_CLS[o.status] || "bg-slate-100 text-slate-700 border-slate-200"}`}>
                                    {o.status}
                                  </span>
                                </div>
                                {o.invoiceNo ? (
                                  <div className="flex items-center gap-1 text-[10px] font-mono">
                                    <span className="text-slate-700">{o.invoiceNo}</span>
                                    <span className={`px-1.5 py-0 rounded font-bold border ${o.invoicePaid ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-amber-50 text-amber-800 border-amber-200"}`}>
                                      {o.invoicePaid ? "PAID" : "UNPAID"}
                                    </span>
                                  </div>
                                ) : (
                                  <div className="text-[10px] text-slate-400">No invoice</div>
                                )}
                              </td>
                              <td className="p-3 text-right font-mono whitespace-nowrap text-slate-800">
                                {o.billedUnits}{o.freeUnits > 0 ? <span className="text-amber-700">+{o.freeUnits}</span> : ""}
                              </td>
                              <td className="p-3 text-right font-mono whitespace-nowrap">{fmt(o.taxableTotal)}</td>
                              <td className="p-3 text-right font-mono whitespace-nowrap text-slate-600">{fmt(o.gstTotal)}</td>
                              <td className="p-3 text-right font-mono font-bold whitespace-nowrap text-slate-900">{fmt(o.grandTotal)}</td>
                              <td className="p-3 text-right font-mono whitespace-nowrap text-emerald-700 font-semibold">
                                {o.linkedCollected > 0 ? fmt(o.linkedCollected) : <span className="text-slate-400">—</span>}
                              </td>
                              <td className={`p-3 text-right font-mono whitespace-nowrap font-bold ${o.balanceDue > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                                {fmt(o.balanceDue)}
                              </td>
                              <td className={`p-3 text-right font-mono whitespace-nowrap font-semibold ${o.profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                                {fmt(o.profit)}
                                <div className="text-[10px] text-slate-500">{o.marginPct}%</div>
                              </td>
                            </tr>

                            {open && (
                              <tr className="bg-slate-50">
                                <td colSpan={12} className="px-6 py-3">
                                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                                    <div className="px-3 py-2 bg-slate-100 border-b border-slate-200 text-[11px] font-bold text-slate-700 flex justify-between">
                                      <span>Line Items Breakdown ({o.items.length} SKU{o.items.length !== 1 ? "s" : ""})</span>
                                      <span className="font-mono font-normal text-slate-600">
                                        Disc: {fmt(o.discountTotal)} • Round-Off: {fmt(o.roundOff)} • Total Cost: {fmt(o.costTotal)}
                                      </span>
                                    </div>
                                    <table className="w-full text-[11px]">
                                      <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
                                        <tr>
                                          <th className="p-2 text-left">Product / SKU</th>
                                          <th className="p-2 text-left">HSN / Batch</th>
                                          <th className="p-2 text-right">Qty</th>
                                          <th className="p-2 text-right">Free</th>
                                          <th className="p-2 text-right">Rate</th>
                                          <th className="p-2 text-right">Disc%</th>
                                          <th className="p-2 text-right">Taxable</th>
                                          <th className="p-2 text-right">GST</th>
                                          <th className="p-2 text-right">Line Total</th>
                                          <th className="p-2 text-right">Cost (src)</th>
                                          <th className="p-2 text-right">Profit</th>
                                        </tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {o.items.map((it) => (
                                          <tr key={it.id}>
                                            <td className="p-2">
                                              <span className="font-semibold text-slate-900">{it.productName}</span>
                                              <span className="text-slate-500 ml-1.5 font-mono text-[10px]">{it.sku}</span>
                                            </td>
                                            <td className="p-2 font-mono text-slate-600">{it.hsnCode} / {it.batchNo}</td>
                                            <td className="p-2 text-right font-mono">{it.quantity}</td>
                                            <td className="p-2 text-right font-mono text-amber-700">{it.freeQty}</td>
                                            <td className="p-2 text-right font-mono">{fmt(it.rate)}</td>
                                            <td className="p-2 text-right font-mono">{it.discountPct}%</td>
                                            <td className="p-2 text-right font-mono">{fmt(it.taxable)}</td>
                                            <td className="p-2 text-right font-mono text-slate-600">{it.gstPct}% ({fmt(it.gstAmt)})</td>
                                            <td className="p-2 text-right font-mono font-bold text-slate-900">{fmt(it.lineTotal)}</td>
                                            <td className="p-2 text-right font-mono text-slate-600">
                                              {fmt(it.lineCost)} <span className="text-[9px] text-slate-400">({it.costSource})</span>
                                            </td>
                                            <td className={`p-2 text-right font-mono font-bold ${it.profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                                              {fmt(it.profit)} ({it.marginPct}%)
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
                )}
              </div>
            )}

            {/* TAB 2: COLLECTIONS LEDGER */}
            {activeTab === "collections" && (
              <div className="overflow-x-auto">
                {data.collections.length === 0 ? (
                  <EmptyState text="No collections recorded for the selected filter." />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                      <tr>
                        <th className="p-3 font-bold uppercase text-[10px]">#</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Date &amp; Time</th>
                        <th className="p-3 font-bold uppercase text-[10px]">MR Name</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Chemist / Territory</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Payment Mode</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Linked Invoice</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Reference Note</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Amount Collected</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Running Total</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {data.collections.map((c, i) => (
                        <tr key={c.id} className="odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/50">
                          <td className="p-3 font-mono text-slate-500">{i + 1}</td>
                          <td className="p-3 font-mono whitespace-nowrap text-slate-700">
                            {c.dateShort} <span className="text-slate-400">{c.timeShort}</span>
                          </td>
                          <td className="p-3 font-semibold text-slate-900 whitespace-nowrap">{c.mrName}</td>
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{c.chemistName}</div>
                            <div className="text-[10px] text-slate-500">{c.territory}</div>
                          </td>
                          <td className="p-3 whitespace-nowrap">
                            <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${MODE_META[c.paymentMode].cls}`}>
                              {MODE_META[c.paymentMode].label}
                            </span>
                          </td>
                          <td className="p-3 font-mono text-[11px] text-indigo-700 whitespace-nowrap">
                            {c.linkedInvoiceNo || <span className="text-slate-400">General / On-Account</span>}
                          </td>
                          <td className="p-3 font-mono text-[11px] text-slate-600 max-w-xs truncate" title={c.refNumber}>
                            {c.refNumber}
                          </td>
                          <td className="p-3 text-right font-mono font-black text-emerald-700 whitespace-nowrap">
                            {fmt(c.amount)}
                          </td>
                          <td className="p-3 text-right font-mono text-slate-700 whitespace-nowrap">
                            {fmt(c.runningTotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot className="bg-slate-100 border-t-2 border-slate-300 font-bold">
                      <tr>
                        <td colSpan={7} className="p-3 text-slate-900">TOTAL COLLECTED ({data.collections.length} receipts)</td>
                        <td className="p-3 text-right font-mono text-emerald-800">{fmt(s.totalCollected)}</td>
                        <td className="p-3" />
                      </tr>
                    </tfoot>
                  </table>
                )}
              </div>
            )}

            {/* TAB 3: CHEMIST BALANCES */}
            {activeTab === "chemists" && (
              <div className="overflow-x-auto">
                {data.chemistBreakdown.length === 0 ? (
                  <EmptyState text="No chemist sales or collections found." />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                      <tr>
                        <th className="p-3 font-bold uppercase text-[10px]">Chemist / Territory</th>
                        <th className="p-3 font-bold uppercase text-[10px]">MR(s)</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-center">Ord / Inv</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Booked</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Invoiced</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Collected</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Pending (vs Inv)</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Coll %</th>
                        <th className="p-3 font-bold uppercase text-[10px]">Last Activity</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {data.chemistBreakdown.map((ch) => (
                        <tr key={ch.chemistId} className="odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/50">
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{ch.chemistName}</div>
                            <div className="text-[10px] text-slate-500">{ch.territory}</div>
                          </td>
                          <td className="p-3 text-slate-700">{ch.mrNames}</td>
                          <td className="p-3 text-center font-mono">{ch.ordersCount} / {ch.invoicesCount}</td>
                          <td className="p-3 text-right font-mono">{fmt(ch.bookedTotal)}</td>
                          <td className="p-3 text-right font-mono text-indigo-700 font-semibold">{fmt(ch.invoicedTotal)}</td>
                          <td className="p-3 text-right font-mono text-emerald-700 font-bold">{fmt(ch.collectedTotal)}</td>
                          <td className={`p-3 text-right font-mono font-bold ${ch.pendingBalance > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                            {fmt(ch.pendingBalance)}
                          </td>
                          <td className="p-3 text-right font-mono font-semibold">{ch.collectionPct}%</td>
                          <td className="p-3 text-[10px] text-slate-600 whitespace-nowrap">
                            <div>Ord: {ch.lastOrderDate || "—"}</div>
                            <div>Pay: {ch.lastPaymentDate || "—"}</div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 4: PRODUCT / SKU SALES */}
            {activeTab === "products" && (
              <div className="overflow-x-auto">
                {data.productBreakdown.length === 0 ? (
                  <EmptyState text="No product sales found." />
                ) : (
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-700 border-b border-slate-300">
                      <tr>
                        <th className="p-3 font-bold uppercase text-[10px]">Product / SKU</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-center">Ord / Chem</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Billed Qty</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Free Qty</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Taxable</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">GST</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Total Value</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Cost</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Profit</th>
                        <th className="p-3 font-bold uppercase text-[10px] text-right">Margin %</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {data.productBreakdown.map((p) => (
                        <tr key={p.productId} className="odd:bg-white even:bg-slate-50/60 hover:bg-emerald-50/50">
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{p.productName}</div>
                            <div className="text-[10px] font-mono text-slate-500">{p.sku} • cost: {p.costSource}</div>
                          </td>
                          <td className="p-3 text-center font-mono">{p.ordersCount} / {p.chemistsCount}</td>
                          <td className="p-3 text-right font-mono font-semibold">{fmtInt(p.billedQty)}</td>
                          <td className="p-3 text-right font-mono text-amber-700">{fmtInt(p.freeQty)}</td>
                          <td className="p-3 text-right font-mono">{fmt(p.taxableRevenue)}</td>
                          <td className="p-3 text-right font-mono text-slate-600">{fmt(p.gstAmount)}</td>
                          <td className="p-3 text-right font-mono font-bold text-slate-900">{fmt(p.totalValue)}</td>
                          <td className="p-3 text-right font-mono text-slate-600">{fmt(p.costTotal)}</td>
                          <td className={`p-3 text-right font-mono font-bold ${p.profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>
                            {fmt(p.profit)}
                          </td>
                          <td className="p-3 text-right font-mono font-semibold">{p.marginPct}%</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            )}

            {/* TAB 5: MONTHLY TREND CHART */}
            {activeTab === "trends" && (
              <div className="p-5 space-y-5">
                {data.monthlyTrend.length === 0 ? (
                  <EmptyState text="No trend data available for this selection." />
                ) : (
                  <>
                    <div className="h-80 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={data.monthlyTrend}>
                          <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                          <XAxis dataKey="month" tick={{ fill: "#475569", fontSize: 12 }} />
                          <YAxis tick={{ fill: "#475569", fontSize: 11 }} tickFormatter={(v) => `₹${Math.round(Number(v) / 1000)}k`} />
                          <Tooltip
                            formatter={(val: any) => fmt(Number(val))}
                            contentStyle={{ backgroundColor: "#FFFFFF", borderColor: "#CBD5E1", borderRadius: "12px", fontSize: "12px" }}
                          />
                          <Legend wrapperStyle={{ fontSize: "12px" }} />
                          <Bar dataKey="bookedTotal" name="Booked Sales" fill="#2563EB" radius={[6, 6, 0, 0]} />
                          <Bar dataKey="invoicedTotal" name="Invoiced Sales" fill="#4F46E5" radius={[6, 6, 0, 0]} />
                          <Bar dataKey="collectedTotal" name="Collected Amount" fill="#059669" radius={[6, 6, 0, 0]} />
                        </BarChart>
                      </ResponsiveContainer>
                    </div>

                    <div className="overflow-x-auto border border-slate-200 rounded-xl">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                          <tr>
                            <th className="p-3 font-bold uppercase text-[10px]">Month</th>
                            <th className="p-3 font-bold uppercase text-[10px] text-center">Orders</th>
                            <th className="p-3 font-bold uppercase text-[10px] text-center">Receipts</th>
                            <th className="p-3 font-bold uppercase text-[10px] text-right">Booked Sales</th>
                            <th className="p-3 font-bold uppercase text-[10px] text-right">Invoiced Sales</th>
                            <th className="p-3 font-bold uppercase text-[10px] text-right">Collected</th>
                            <th className="p-3 font-bold uppercase text-[10px] text-right">Gap (Inv − Coll)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-200">
                          {data.monthlyTrend.map((t) => {
                            const gap = Math.round((t.invoicedTotal - t.collectedTotal) * 100) / 100;
                            return (
                              <tr key={t.month} className="odd:bg-white even:bg-slate-50/60">
                                <td className="p-3 font-mono font-bold text-slate-900">{t.month}</td>
                                <td className="p-3 text-center font-mono">{t.ordersCount}</td>
                                <td className="p-3 text-center font-mono">{t.collectionsCount}</td>
                                <td className="p-3 text-right font-mono">{fmt(t.bookedTotal)}</td>
                                <td className="p-3 text-right font-mono text-indigo-700 font-semibold">{fmt(t.invoicedTotal)}</td>
                                <td className="p-3 text-right font-mono text-emerald-700 font-bold">{fmt(t.collectedTotal)}</td>
                                <td className={`p-3 text-right font-mono font-bold ${gap > 0 ? "text-rose-700" : "text-emerald-700"}`}>
                                  {fmt(gap)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

const TONE_MAP: Record<string, { border: string; icon: string; val: string }> = {
  blue: { border: "border-blue-200", icon: "text-blue-600 bg-blue-50", val: "text-blue-900" },
  indigo: { border: "border-indigo-200", icon: "text-indigo-600 bg-indigo-50", val: "text-indigo-900" },
  teal: { border: "border-teal-200", icon: "text-teal-600 bg-teal-50", val: "text-teal-900" },
  emerald: { border: "border-emerald-200", icon: "text-emerald-600 bg-emerald-50", val: "text-emerald-800" },
  amber: { border: "border-amber-200", icon: "text-amber-600 bg-amber-50", val: "text-amber-800" },
  rose: { border: "border-rose-200", icon: "text-rose-600 bg-rose-50", val: "text-rose-800" },
  slate: { border: "border-slate-200", icon: "text-slate-600 bg-slate-100", val: "text-slate-900" },
};

function KpiCard({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ElementType;
  label: string;
  value: string;
  sub: string;
  tone: string;
}) {
  const t = TONE_MAP[tone] ?? TONE_MAP.slate;
  return (
    <div className={`bg-white border ${t.border} rounded-2xl p-3.5 shadow-sm flex flex-col justify-between gap-1.5`}>
      <div className="flex items-center justify-between gap-2">
        <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{label}</span>
        <span className={`p-1.5 rounded-lg ${t.icon}`}>
          <Icon className="w-3.5 h-3.5" />
        </span>
      </div>
      <div className={`text-lg font-black font-mono leading-tight ${t.val}`}>{value}</div>
      <div className="text-[10px] text-slate-600 truncate" title={sub}>{sub}</div>
    </div>
  );
}

function SortTh({
  label,
  k,
  cur,
  onSort,
  align = "left",
}: {
  label: string;
  k: keyof MrRow;
  cur: keyof MrRow;
  onSort: (k: keyof MrRow) => void;
  align?: "left" | "center" | "right";
}) {
  return (
    <th
      onClick={() => onSort(k)}
      className={`p-3 font-bold text-[10px] uppercase tracking-wider whitespace-nowrap cursor-pointer hover:bg-slate-200/70 transition ${
        align === "right" ? "text-right" : align === "center" ? "text-center" : "text-left"
      }`}
    >
      <span className={`inline-flex items-center gap-1 ${cur === k ? "text-primary-700" : ""}`}>
        {label}
        <ArrowUpDown className="w-3 h-3 opacity-60" />
      </span>
    </th>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="p-12 text-center text-slate-500 space-y-1">
      <Download className="w-7 h-7 mx-auto text-slate-300" />
      <p className="text-xs font-semibold text-slate-700">{text}</p>
    </div>
  );
}
