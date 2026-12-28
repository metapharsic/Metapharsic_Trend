"use client";

import React, { useEffect, useState, useMemo } from "react";
import Link from "next/link";
import {
  BarChart,
  PieChart,
  TrendingUp,
  Download,
  Filter,
  ChevronRight,
  Layers,
  Search,
  DollarSign,
  Briefcase,
  TrendingDown,
  Percent,
  FileSpreadsheet,
  Printer,
  Calendar,
  Sparkles,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  RefreshCw,
  Eye,
  CheckCircle2,
  Table as TableIcon,
  BarChart3,
  MessageCircle,
  Calculator,
  Cpu,
  Copy,
  Check,
  X,
  FileDown,
  Compass,
  Building2,
  Users,
  ShieldCheck,
  Award,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { downloadExcelReportWithDashboard } from "@/lib/excel-export";
import { SearchableSelect } from "@/components/searchable-select";

interface ReportMeta {
  id: string;
  category: string;
  title: string;
  description: string;
}

interface PersonMeta {
  id: string;
  name: string;
  role: string;
  email: string | null;
  phone: string;
  territory: string;
}

interface ReportData {
  id: string;
  title: string;
  category: string;
  timeframe?: string;
  dateRange?: { startDate: string; endDate?: string };
  rows: any[];
  summary?: {
    totalExpenses?: number;
    person?: {
      id: string;
      name: string;
      email: string | null;
      phone: string;
      role: string;
      territories: string[];
    };
    kpis?: {
      target: number;
      salesValue: number;
      achievementPercent: number;
      grossProfit: number;
      approvedExpenses: number;
      netProfit: number;
      collectionsRealized: number;
      ordersCount: number;
      doctorCalls: number;
      chemistCalls: number;
      hospitalCalls: number;
      totalCalls: number;
      daysPresent: number;
      mockedGpsLogs: number;
      coursesEnrolled: number;
      coursesCompleted: number;
      avgQuizScore: number | null;
    };
  };
}

const CATEGORY_COLORS: Record<string, string> = {
  "Sales & Commercial": "bg-blue-50 text-blue-700 border border-blue-200",
  "PCD Franchise": "bg-emerald-50 text-emerald-700 border border-emerald-200",
  "Activity & Field Force": "bg-emerald-50 text-emerald-700 border border-emerald-200",
  "Financial & Outstanding": "bg-amber-50 text-amber-800 border border-amber-200",
  "Compliance & Audit": "bg-rose-50 text-rose-700 border border-rose-200",
  "Institutional": "bg-teal-50 text-teal-700 border border-teal-200",
  "HRMS": "bg-purple-50 text-purple-700 border border-purple-200",
};

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  "Sales & Commercial": <DollarSign className="w-3.5 h-3.5" />,
  "PCD Franchise": <Layers className="w-3.5 h-3.5" />,
  "Activity & Field Force": <Compass className="w-3.5 h-3.5" />,
  "Financial & Outstanding": <Calculator className="w-3.5 h-3.5" />,
  "Compliance & Audit": <ShieldCheck className="w-3.5 h-3.5" />,
  "Institutional": <Building2 className="w-3.5 h-3.5" />,
  "HRMS": <Award className="w-3.5 h-3.5" />,
};

// Map raw keys to executive display labels
const KEY_LABELS: Record<string, string> = {
  name: "Product Name",
  sku: "SKU",
  therapySegment: "Therapy Segment",
  packSize: "Pack Size",
  mrp: "MRP (₹)",
  ptr: "PTR (₹)",
  pts: "PTS (₹)",
  stockQty: "Stock Qty",
  units: "Units Sold",
  ptsValue: "PTS Value (₹)",
  ptrValue: "PTR Value (₹)",
  profit: "Profit (₹)",
  marginPercent: "Margin %",
  markupPercent: "Markup %",
  mrName: "MR Name",
  territory: "Territory",
  salesValue: "Sales Value (₹)",
  expenses: "Expenses (₹)",
  netProfit: "Net Profit (₹)",
  profitMargin: "Profit Margin %",
  zone: "Zone",
  region: "Region",
  target: "Target (₹)",
  achieved: "Achieved (₹)",
  achievementPercent: "Achievement %",
  totalDoctors: "Total Doctors",
  doctorsVisited: "Doctors Visited",
  coveragePercent: "Coverage %",
  doctor: "Doctor",
  specialty: "Specialty",
  tier: "DPS Tier",
  dpsScore: "DPS Score",
  patientFootfall: "Daily Footfall",
  avgPrescriptions: "Daily Rx",
  requiredVisits: "Required Visits",
  actualVisits: "Actual Visits",
  adherencePct: "Adherence %",
  isKol: "Category",
  required: "Required Visits",
  actual: "Actual Visits",
  shortfall: "Shortfall",
  mr: "MR Name",
  totalCalls: "Total Calls",
  dailyAverage: "Daily Average",
  plannedDays: "Planned Tour Days",
  planStatus: "Plan Status",
  adherenceScore: "Adherence Score",
  allocatedQty: "Allocated Qty",
  distributedQty: "Distributed Qty",
  balanceStock: "Balance Stock",
  stockValue: "Stock Value",
  chemist: "Chemist Name",
  billingName: "Billing / Trade Name",
  contactPerson: "Contact Person",
  creditLimit: "Credit Limit (₹)",
  totalBilled: "Total Billed (₹)",
  totalCollected: "Total Collected (₹)",
  outstanding: "Outstanding (₹)",
  aging0To30: "Current (0-30d) (₹)",
  aging31To60: "Overdue (31-60d) (₹)",
  aging61To90: "Overdue (61-90d) (₹)",
  aging90Plus: "Critical (90+d) (₹)",
  dsoDays: "DSO (Days)",
  unpaidInvoicesCount: "Open Invoices",
  creditUtilization: "Credit Utilized %",
  utilizationPct: "Limit Utilized",
  creditStatus: "Credit Status",
  riskCategory: "Risk Tier",
  riskTier: "Risk Tier",
  lastPaymentDate: "Last Payment Date",
  lastPaymentAmount: "Last Payment Amount (₹)",
  invoiceNo: "Invoice No",
  orderNo: "Order No",
  partyName: "Party / Chemist",
  gstin: "GSTIN",
  taxableValue: "Taxable Value (₹)",
  cgstAmount: "CGST 6% (₹)",
  sgstAmount: "SGST 6% (₹)",
  totalGst: "Total GST (₹)",
  roundOff: "Round Off (₹)",
  grandTotal: "Grand Total (₹)",
  employee: "Employee",
  category: "Category",
  total: "Total Amount (₹)",
  claims: "Claims Count",
  amount: "Amount (₹)",
  status: "Status",
  daysPending: "Days Pending",
  entity: "Target Entity",
  loggedAt: "Logged At",
  details: "Details",
  tenderNo: "Tender No",
  hospital: "Hospital",
  contractRate: "Contract Rate (₹)",
  quantity: "Quantity",
  contractValue: "Contract Value (₹)",
  validTo: "Valid To",
  enrolled: "Courses Enrolled",
  completed: "Completed",
  quizScore: "Avg Quiz Score",
  completionPercent: "Completion %",
  molecule: "Active Molecule / Salt",
  brandNames: "Brand SKUs",
  skuCount: "SKUs Count",
  unitsSold: "Units Sold",
  deliveredUnits: "Delivered Units",
  freeQty: "Free Bonus Qty",
  revenue: "Revenue (₹)",
  cost: "COGS Cost (₹)",
  grossProfit: "Gross Profit (₹)",
  totalStock: "Total Stock (Units)",
  avgSellingPrice: "Avg Selling Price (₹)",
  activeDoctorsPrescribing: "Prescribing Doctors",
  location: "GPS Coordinates",
  address: "Address",
  totalOrders: "Total Orders",
  lastVisitDate: "Last Visited",
  lastVisitedMr: "Last Visited MR",
  daysSinceVisit: "Days Since Visit",
  lastLocation: "Last Known GPS Coordinates",
  lastLocationTime: "Last Ping Time",
  locationSource: "Location Telemetry Source",
  gpsStatus: "GPS Telemetry Status",
  lastVisitedEntity: "Last Visited Stop",
  doctorCalls: "Doctor Calls",
  chemistCalls: "Chemist Calls",
  collectionsRealized: "Collections Realized (₹)",
  approvedExpenses: "Approved Expenses (₹)",
  netContribution: "Net Contribution (₹)",
  dailyCallAverage: "Daily Call Avg",
  clinicLocation: "Clinic GPS Coordinates",
  prescribedUnits: "Prescribed Units (Rx)",
  samplesDropped: "Samples Dropped",
  productName: "Product Name",
  batchNo: "Batch Number",
  mfgDate: "Mfg Date",
  expDate: "Expiry Date",
  daysToExpiry: "Days to Expiry",
  expiryRisk: "Expiry Risk Tier",
  mrLocation: "MR Recorded GPS",
  targetLocation: "Entity Registered GPS",
  distanceMeters: "Geofence Distance (m)",
  geofenceStatus: "Geofence Status",
  cqsScore: "Call Quality (CQS)",
  visitTime: "Visit Timestamp",
  entityVisited: "Entity Visited",
  entityType: "Entity Type",
  secondarySales: "Secondary Sales (₹)",
  primaryAttainment: "Target Attainment %",
  collectionEfficiency: "Collection Efficiency",
  activeChemists: "Active Chemist Accounts",
  pcdRate: "PCD Base Rate (₹)",
  schemeLabel: "PCD Scheme",
  effectiveLandedRate: "Effective Rate (₹)",
  invoiceRateInclGst: "Invoice Rate Incl GST (₹)",
  moqUnits: "MOQ Units",
  stockCostValue: "PCD Stock Cost (₹)",
  stockPcdValue: "Stock @ PCD Rate (₹)",
  companyMarginPct: "Co. Margin %",
  franchiseeMarginVsPtrPct: "Partner Margin vs PTR %",
  agreementNo: "Agreement No",
  distributorName: "Franchise Partner",
  districtScope: "District Lock",
  modelType: "Franchise Model",
  legalScore: "DMS Legal Score",
  minimumMonthlyTarget: "Monthly Target (₹)",
  securityDepositAmount: "Security Deposit (₹)",
  creditDays: "Credit Days",
  dispatchesCount: "Dispatches",
  totalDispatchedValue: "Dispatched Value (₹)",
  dispatchNo: "Dispatch No",
  dispatchDate: "Dispatch Date",
  legalClearance: "Legal Gate",
  deductedStock: "Stock Deducted",
  docId: "DMS Doc ID",
  title: "Document Title",
  legalDocType: "Statutory Doc Type",
  referenceNumber: "License / Ref No",
  expiryDate: "Expiry Date",
  stampDutyPaid: "Stamp Duty",
  verifiedByLegal: "Legal Signoff",
  lockLegalDelete: "Delete Lock",
  employeeId: "Employee ID",
  role: "Role",
  daysPresent: "Days Present",
  mockedGpsLogs: "Mocked GPS",
  coursesCompleted: "Courses Done",
  activityType: "Activity Type",
};

export default function ReportsDashboard() {
  const [reports, setReports] = useState<ReportMeta[]>([]);
  const [people, setPeople] = useState<PersonMeta[]>([]);
  const [selectedPersonId, setSelectedPersonId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [selected, setSelected] = useState<string | null>("individual-person-report");
  const [timeframe, setTimeframe] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"table" | "chart">("table");

  // Selected report data state
  const [reportData, setReportData] = useState<ReportData | null>(null);
  const [fetchingData, setFetchingData] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [reportSearch, setReportSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("ALL");

  // Sorting state
  const [sortKey, setSortKey] = useState<string | null>(null);
  const [sortOrder, setSortOrder] = useState<"asc" | "desc">("desc");

  // Clipboard copy feedback
  const [copiedText, setCopiedText] = useState<string | null>(null);

  // Multi-Agent Council Telemetry state
  const [councilSynthesis, setCouncilSynthesis] = useState<{
    score: number;
    grade: string;
    summary: string;
    totalMrs: number;
  } | null>(null);

  // Direct export spinner
  const [exportingReportId, setExportingReportId] = useState<string | null>(null);
  const [exportingExcel, setExportingExcel] = useState(false);

  // Fetch Multi-Agent Council summary
  useEffect(() => {
    apiClient
      .get("/api/mr/reports/multi-agent?period=monthly")
      .then((res) => {
        const list = res.data?.data?.reports || (Array.isArray(res.data?.data) ? res.data.data : []);
        if (list.length > 0) {
          const avgScore = Math.round(
            list.reduce((s: number, r: any) => s + (r.councilEvaluation?.councilScore || 0), 0) / list.length
          );
          const grade = avgScore >= 90 ? "A+" : avgScore >= 80 ? "A" : avgScore >= 70 ? "B" : "C";
          setCouncilSynthesis({
            score: avgScore,
            grade,
            summary: `Multi-Agent Council evaluated ${list.length} active field representatives across India.`,
            totalMrs: list.length,
          });
        }
      })
      .catch(() => {});
  }, []);

  // Fetch report catalog
  useEffect(() => {
    apiClient
      .get("/api/reports")
      .then((res) => {
        const list = res.data?.data?.reports ?? [];
        setReports(list);
        setPeople(res.data?.data?.people ?? []);
        const urlParams = typeof window !== "undefined" ? new URLSearchParams(window.location.search) : null;
        const queryReport = urlParams?.get("report");
        const queryCategory = urlParams?.get("category");
        const queryEmployeeId = urlParams?.get("employeeId");
        if (queryEmployeeId) setSelectedPersonId(queryEmployeeId);
        if (queryCategory && list.some((r: any) => r.category === queryCategory)) {
          setCategoryFilter(queryCategory);
        }
        if (queryReport && list.some((r: any) => r.id === queryReport)) {
          setSelected(queryReport);
        } else if (queryCategory) {
          const catMatches = list.filter((r: any) => r.category === queryCategory);
          if (catMatches.length > 0) setSelected(catMatches[0].id);
        } else if (list.length > 0 && !selected) {
          setSelected(list[0].id);
        }
      })
      .catch((err) => {
        console.error("Failed to fetch reports catalog", err);
      })
      .finally(() => setLoading(false));
  }, []);

  // Fetch report details when selection, timeframe, or selected person changes
  const fetchReportData = (reportId: string, tf: string, empId: string = selectedPersonId) => {
    setFetchingData(true);
    const empParam = reportId === "individual-person-report" && empId ? `&employeeId=${encodeURIComponent(empId)}` : "";
    apiClient
      .get(`/api/reports?report=${reportId}&timeframe=${tf}${empParam}`)
      .then((res) => {
        setReportData(res.data?.data);
      })
      .catch((err) => {
        console.error(`Failed to fetch report data for ${reportId}`, err);
      })
      .finally(() => setFetchingData(false));
  };

  useEffect(() => {
    if (selected) {
      fetchReportData(selected, timeframe, selectedPersonId);
    }
  }, [selected, timeframe, selectedPersonId]);

  // Unique categories for filtering
  const categories = useMemo(() => {
    const set = new Set(reports.map((r) => r.category));
    return ["ALL", ...Array.from(set)];
  }, [reports]);

  // Filtered reports in sidebar
  const visibleReports = useMemo(() => {
    return reports.filter((r) => {
      const matchCat = categoryFilter === "ALL" || r.category === categoryFilter;
      const matchSearch =
        !reportSearch.trim() ||
        r.title.toLowerCase().includes(reportSearch.toLowerCase()) ||
        r.description.toLowerCase().includes(reportSearch.toLowerCase()) ||
        r.category.toLowerCase().includes(reportSearch.toLowerCase());
      return matchCat && matchSearch;
    });
  }, [reports, categoryFilter, reportSearch]);

  // Sorted and searched rows
  const displayRows = useMemo(() => {
    if (!reportData?.rows) return [];
    let rows = [...reportData.rows];

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      rows = rows.filter((r) =>
        Object.values(r).some((val) => String(val).toLowerCase().includes(q))
      );
    }

    if (sortKey) {
      rows.sort((a, b) => {
        const valA = a[sortKey];
        const valB = b[sortKey];
        if (typeof valA === "number" && typeof valB === "number") {
          return sortOrder === "asc" ? valA - valB : valB - valA;
        }
        return sortOrder === "asc"
          ? String(valA || "").localeCompare(String(valB || ""))
          : String(valB || "").localeCompare(String(valA || ""));
      });
    }

    return rows;
  }, [reportData, searchQuery, sortKey, sortOrder]);

  const handleSort = (key: string) => {
    if (sortKey === key) {
      setSortOrder(sortOrder === "asc" ? "desc" : "asc");
    } else {
      setSortKey(key);
      setSortOrder("desc");
    }
  };

  // Copy coordinates helper
  const handleCopy = (text: string) => {
    if (typeof navigator !== "undefined" && navigator.clipboard) {
      navigator.clipboard.writeText(text);
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 2000);
    }
  };

  // Dynamic KPI calculations
  const dynamicKpis = useMemo(() => {
    if (!displayRows.length) return null;
    const count = displayRows.length;

    // Detect primary numeric column
    const sampleRow = displayRows[0];
    const numericKeys = Object.keys(sampleRow).filter((k) => typeof sampleRow[k] === "number");

    if (!numericKeys.length) return { count, primaryTotal: null, primaryAvg: null, keyName: null };

    // Prefer value, ptrValue, salesValue, amount, actual, totalCalls, revenue, grossProfit
    const priority = [
      "revenue",
      "salesValue",
      "ptrValue",
      "grandTotal",
      "totalBilled",
      "outstanding",
      "grossProfit",
      "totalStock",
      "totalCalls",
      "amount",
      "total",
      "shortfall",
    ];
    const chosenKey = priority.find((k) => numericKeys.includes(k)) || numericKeys[0];

    const sum = displayRows.reduce((acc, r) => acc + (Number(r[chosenKey]) || 0), 0);
    const avg = sum / count;

    return {
      count,
      primaryTotal: sum,
      primaryAvg: avg,
      keyName: KEY_LABELS[chosenKey] || chosenKey,
    };
  }, [displayRows]);

  // Export to Professional Excel (.xlsx) with Executive Dashboard & Potential Customer Highlights
  const handleExportExcel = async (exportFilteredOnly: boolean = true) => {
    if (!reportData?.rows?.length) return;
    const rowsToExport = exportFilteredOnly ? displayRows : reportData.rows;
    if (!rowsToExport.length) return;

    setExportingExcel(true);
    try {
      const keys = Object.keys(rowsToExport[0]);
      const detailHeaders = keys.map((k) => KEY_LABELS[k] || k);
      const detailRows = rowsToExport.map((r) =>
        keys.map((k) => {
          const val = r[k];
          return val === null || val === undefined ? "" : val;
        })
      );

      const activeMeta = reports.find((r) => r.id === selected);
      const personSuffix = selected === "individual-person-report" && reportData?.summary?.person?.name
        ? ` — ${reportData.summary.person.name}`
        : "";
      const activeTitle = (activeMeta?.title || (selected ? selected.replace(/-/g, " ").toUpperCase() : "Pharmaceutical Report")) + personSuffix;
      const activeDesc = exportFilteredOnly && searchQuery.trim()
        ? `Filtered Search View: "${searchQuery}" (${rowsToExport.length} of ${reportData.rows.length} records)`
        : activeMeta?.description || "Executive Multi-Dimensional Business Intelligence";

      const kpis = [
        { label: "Report Domain", value: activeTitle, note: "Analytical Domain" },
        {
          label: "Exported Records",
          value: rowsToExport.length,
          note: exportFilteredOnly && searchQuery.trim() ? `Filtered by "${searchQuery}"` : "Reconciled DB Dataset",
        },
        { label: "Reporting Cycle", value: timeframe.toUpperCase(), note: "Active Timeframe" },
      ];

      if (exportFilteredOnly && searchQuery.trim()) {
        kpis.push({
          label: "Search Filter Query",
          value: `"${searchQuery}"`,
          note: `Matches: ${rowsToExport.length} records`,
        });
      }

      // Add numeric aggregates if any exist in the rows
      for (const k of keys) {
        if (typeof rowsToExport[0][k] === "number" && !k.toLowerCase().includes("id")) {
          const sum = rowsToExport.reduce((acc, row) => acc + (Number(row[k]) || 0), 0);
          const isCurrency =
            k.toLowerCase().includes("amount") ||
            k.toLowerCase().includes("value") ||
            k.toLowerCase().includes("revenue") ||
            k.toLowerCase().includes("profit") ||
            k.toLowerCase().includes("billed") ||
            k.toLowerCase().includes("collected") ||
            k.toLowerCase().includes("outstanding") ||
            k.toLowerCase().includes("price");
          kpis.push({
            label: `Total ${KEY_LABELS[k] || k}`,
            value: isCurrency ? `₹${sum.toLocaleString("en-IN")}` : sum.toLocaleString("en-IN"),
            note: "Computed aggregate sum",
          });
          if (kpis.length >= 6) break;
        }
      }

      // Fetch live Potential Customer Intelligence only for non-PCD Company reports
      // so extracted PCD reports never mix in retail chemist/doctor pipelines.
      let potentialTable: { headers: string[]; rows: (string | number)[][] } | undefined = undefined;
      let potSummary: any = undefined;

      if (activeMeta?.category !== "PCD Franchise") {
        try {
          const res = await fetch("/api/reports/potential-customers?limit=40");
          if (res.ok) {
            const data = await res.json();
            if (data && data.topOpportunities) {
              potSummary = {
                vipKolCount: data.vipKolCount,
                coreTierCount: data.coreTierCount,
                growthTierCount: data.growthTierCount,
                retainTierCount: data.retainTierCount,
                totalEstimatedMonthlyPotentialInr: data.totalEstimatedMonthlyPotentialInr,
                urgentFollowupsCount: data.urgentFollowupsCount,
              };

              potentialTable = {
                headers: [
                  "Customer / Account Name",
                  "Entity Type",
                  "Specialty / Category",
                  "Territory",
                  "Assigned MR",
                  "Potential Tier",
                  "Score",
                  "Daily Footfall",
                  "Est. Monthly Value",
                  "Current Stage",
                  "Urgency Window",
                  "Conversion Highlights & Strategic Value Points",
                  "Recommended Tactical Next Action",
                ],
                rows: data.topOpportunities.map((item: any) => [
                  item.name,
                  item.customerType,
                  item.specialty,
                  item.territory,
                  item.assignedMr,
                  item.potentialTier,
                  item.potentialScore,
                  item.dailyPatientFootfall,
                  `₹${(item.estimatedMonthlyValueInr || 0).toLocaleString("en-IN")}`,
                  item.currentStage,
                  item.urgencyLevel,
                  (item.keyHighlightPoints || []).join(" | "),
                  item.recommendedTacticalAction,
                ]),
              };
            }
          }
        } catch (err) {
          console.warn("Potential customer fetch fallback:", err);
        }
      }

      const searchTag = exportFilteredOnly && searchQuery.trim()
        ? `_Filtered_${searchQuery.replace(/[^a-zA-Z0-9]/g, "_")}`
        : "_Full";
      const filename = `Metapharsic_${selected}_${timeframe}${searchTag}_${new Date().toISOString().slice(0, 10)}.xlsx`;

      await downloadExcelReportWithDashboard(
        {
          reportTitle: activeTitle,
          reportSubtitle: activeDesc,
          period: timeframe.toUpperCase(),
          searchFilterQuery: exportFilteredOnly && searchQuery.trim() ? searchQuery.trim() : undefined,
          kpis,
          potentialCustomersTable: potentialTable,
          potentialCustomerSummary: potSummary,
          detailHeaders,
          detailRows,
        },
        filename
      );
    } catch (e) {
      console.error("Excel export error:", e);
    } finally {
      setExportingExcel(false);
    }
  };

  // Direct export of any report directly from the sidebar without needing to open it
  const exportReportDirectly = async (reportId: string, event?: React.MouseEvent) => {
    if (event) event.stopPropagation();
    setExportingReportId(reportId);
    try {
      const empParam = reportId === "individual-person-report" && selectedPersonId ? `&employeeId=${encodeURIComponent(selectedPersonId)}` : "";
      const res = await apiClient.get(`/api/reports?report=${reportId}&timeframe=${timeframe}${empParam}`);
      const repData = res.data?.data;
      if (!repData || !repData.rows || !repData.rows.length) {
        alert("No data records available for this report in the selected timeframe.");
        return;
      }

      const rows = repData.rows;
      const keys = Object.keys(rows[0]);
      const detailHeaders = keys.map((k) => KEY_LABELS[k] || k);
      const detailRows = rows.map((r: any) =>
        keys.map((k) => {
          const val = r[k];
          return val === null || val === undefined ? "" : val;
        })
      );

      const repMeta = reports.find((r) => r.id === reportId);
      const title = repMeta?.title || repData.title || reportId.toUpperCase();
      const desc = repMeta?.description || repData.category;

      const kpis = [
        { label: "Report Domain", value: title, note: "Executive Intelligence Report" },
        { label: "Total Audited Records", value: rows.length, note: "Live Database Reconciliation" },
        { label: "Reporting Cycle", value: timeframe.toUpperCase(), note: "Selected Timeframe" },
      ];

      for (const k of keys) {
        if (typeof rows[0][k] === "number" && !k.toLowerCase().includes("id")) {
          const sum = rows.reduce((acc: number, row: any) => acc + (Number(row[k]) || 0), 0);
          const isCurr =
            k.toLowerCase().includes("amount") ||
            k.toLowerCase().includes("value") ||
            k.toLowerCase().includes("revenue") ||
            k.toLowerCase().includes("profit") ||
            k.toLowerCase().includes("cost") ||
            k.toLowerCase().includes("price");
          kpis.push({
            label: `Total ${KEY_LABELS[k] || k}`,
            value: isCurr ? `₹${sum.toLocaleString("en-IN")}` : sum.toLocaleString("en-IN"),
            note: "Computed Column Sum",
          });
          if (kpis.length >= 6) break;
        }
      }

      const filename = `Metapharsic_${reportId}_${timeframe}_Report_${new Date().toISOString().slice(0, 10)}.xlsx`;
      await downloadExcelReportWithDashboard(
        {
          reportTitle: title,
          reportSubtitle: desc,
          period: timeframe.toUpperCase(),
          kpis,
          detailHeaders,
          detailRows,
        },
        filename
      );
    } catch (err) {
      console.error("Direct export error:", err);
    } finally {
      setExportingReportId(null);
    }
  };

  // Print Executive View
  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 p-4 md:p-6 space-y-5">
      {/* ── Top Header Bar ── */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-white border border-slate-200 rounded-2xl p-5 shadow-sm">
        <div>
          <div className="flex items-center gap-3">
            <span className="p-2.5 bg-gradient-to-br from-primary-600 to-emerald-700 text-white rounded-xl shadow-md">
              <BarChart3 className="w-6 h-6" />
            </span>
            <div>
              <h1 className="text-2xl font-black text-slate-900 tracking-tight flex items-center gap-2 flex-wrap">
                Executive BI &amp; Pharmaceutical Reports
                <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-bold flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live Sync
                </span>
              </h1>
              <p className="text-xs text-slate-600 mt-0.5">
                Multi-dimensional enterprise intelligence: individual person dossiers, molecule analytics, chemist ledger audits, MR geolocation, and statutory GST reports.
              </p>
            </div>
          </div>
        </div>

        {/* Global Export Toolbar */}
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => selected && fetchReportData(selected, timeframe, selectedPersonId)}
            disabled={fetchingData}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 rounded-xl border border-slate-300 transition shadow-sm"
            title="Refresh live dataset"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${fetchingData ? "animate-spin text-primary-600" : ""}`} />
            Sync
          </button>

          {searchQuery.trim() && (
            <button
              onClick={() => handleExportExcel(true)}
              disabled={!displayRows.length || exportingExcel}
              className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition shadow-sm disabled:opacity-50"
              title={`Download ${displayRows.length} search results in Excel format`}
            >
              <FileSpreadsheet className={`w-3.5 h-3.5 ${exportingExcel ? "animate-bounce" : ""}`} />
              <span>Export Search ({displayRows.length})</span>
            </button>
          )}

          <button
            onClick={() => handleExportExcel(false)}
            disabled={!reportData?.rows?.length || exportingExcel}
            className="flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold bg-primary-600 hover:bg-primary-700 text-white rounded-xl transition shadow-sm disabled:opacity-50"
            title="Download full report dataset in Excel workbook with Executive Dashboard"
          >
            <Download className={`w-3.5 h-3.5 ${exportingExcel ? "animate-bounce" : ""}`} />
            <span>{exportingExcel ? "Exporting XLSX..." : "Export Full Report (.xlsx)"}</span>
          </button>

          <button
            onClick={handlePrint}
            disabled={!displayRows.length}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white hover:bg-slate-100 text-slate-700 rounded-xl border border-slate-300 transition shadow-sm disabled:opacity-50"
            title="Print Executive PDF Summary"
          >
            <Printer className="w-3.5 h-3.5" />
            Print
          </button>
        </div>
      </div>

      {/* ── Cross-Module Intelligence Quick Navigation ── */}
      <div className="flex flex-wrap items-center gap-2 pb-1 text-xs font-bold">
        <span className="text-slate-500 font-semibold mr-1 shrink-0 uppercase tracking-wider text-[10px]">Domain:</span>
        <span className="px-3 py-1.5 rounded-xl bg-primary-600 text-white shrink-0 border border-primary-600 flex items-center gap-1.5 shadow-sm">
          <BarChart3 size={13} />
          <span>Executive BI Reports ({reports.length})</span>
        </span>
        <Link
          href="/reports/mr-sales-collections"
          className="px-3 py-1.5 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 shrink-0 border border-emerald-200 transition flex items-center gap-1.5 shadow-sm"
        >
          <DollarSign size={13} className="text-emerald-600" />
          <span>MR Sales &amp; Collections</span>
        </Link>
        <Link
          href="/reports/mr-daily-calls"
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 shrink-0 border border-slate-200 transition flex items-center gap-1.5 shadow-sm"
        >
          <Compass size={13} className="text-indigo-600" />
          <span>MR Daily Calls &amp; DCR</span>
        </Link>
        <Link
          href="/mr/reports/council"
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 shrink-0 border border-slate-200 transition flex items-center gap-1.5 shadow-sm"
        >
          <MessageCircle size={13} className="text-emerald-600" />
          <span>Multi-Agent Council &amp; WhatsApp</span>
        </Link>
        <Link
          href="/simulator"
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 shrink-0 border border-slate-200 transition flex items-center gap-1.5 shadow-sm"
        >
          <Calculator size={13} className="text-fuchsia-600" />
          <span>Scheme Margin Simulator</span>
        </Link>
        <Link
          href="/marketing"
          className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-700 hover:text-slate-900 shrink-0 border border-slate-200 transition flex items-center gap-1.5 shadow-sm"
        >
          <Sparkles size={13} className="text-purple-600" />
          <span>Marketing &amp; Campaign ROI</span>
        </Link>
      </div>

      {/* ── Multi-Agent Council Telemetry Ribbon ── */}
      {councilSynthesis && (
        <div className="rounded-2xl bg-gradient-to-r from-indigo-50 via-white to-emerald-50 p-4 border border-indigo-200 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center border border-indigo-200 shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-indigo-800 uppercase tracking-wider">
                  8-Domain AI Council Telemetry
                </span>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                  Grade {councilSynthesis.grade} ({councilSynthesis.score}%)
                </span>
              </div>
              <p className="text-xs text-slate-700 mt-0.5">{councilSynthesis.summary}</p>
            </div>
          </div>

          <div className="flex items-center gap-2 self-end md:self-auto flex-wrap">
            <button
              onClick={() => setSelected("individual-person-report")}
              className="px-3 py-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <Users size={13} className="text-indigo-600" />
              <span>Individual Person Report</span>
            </button>
            <Link
              href="/mr/reports/council"
              className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition flex items-center gap-1.5 shadow-sm"
            >
              <MessageCircle size={13} />
              <span>Open Daily Dispatch</span>
            </Link>
          </div>
        </div>
      )}

      {/* ── Main Grid Layout: Sidebar Catalog + Viewer ── */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-5">
        {/* ── Left Sidebar: Report Search & Catalog ── */}
        <div className="lg:col-span-1 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-3 space-y-2.5 shadow-sm">
            <div className="relative">
              <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder={`Search ${reports.length} reports...`}
                value={reportSearch}
                onChange={(e) => setReportSearch(e.target.value)}
                className="bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:outline-none focus:bg-white focus:border-primary-600 w-full transition"
              />
              {reportSearch && (
                <button
                  onClick={() => setReportSearch("")}
                  className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                >
                  <X className="w-3 h-3" />
                </button>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-slate-600">
                <span className="flex items-center gap-1">
                  <Filter className="w-3 h-3 text-primary-600" /> Category
                </span>
                <span className="text-[10px] text-slate-500">{visibleReports.length} listed</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {categories.map((cat) => {
                  const count =
                    cat === "ALL"
                      ? reports.length
                      : reports.filter((r) => r.category === cat).length;
                  return (
                    <button
                      key={cat}
                      onClick={() => setCategoryFilter(cat)}
                      className={`text-[11px] px-2.5 py-1 rounded-lg transition font-medium flex items-center gap-1.5 border ${
                        categoryFilter === cat
                          ? "bg-primary-600 text-white border-primary-600 shadow-sm"
                          : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <span>{cat === "ALL" ? "All" : cat}</span>
                      <span className={`text-[10px] px-1 rounded-full font-mono ${categoryFilter === cat ? "bg-white/20 text-white" : "bg-slate-200 text-slate-700"}`}>
                        {count}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-2xl p-2 space-y-1.5 max-h-[680px] overflow-y-auto shadow-sm">
            {loading ? (
              <div className="p-8 text-center text-xs text-slate-500 space-y-2">
                <RefreshCw className="w-5 h-5 animate-spin mx-auto text-primary-600" />
                <p>Loading enterprise catalog...</p>
              </div>
            ) : !visibleReports.length ? (
              <div className="p-6 text-center text-xs text-slate-500 space-y-1">
                <Layers className="w-6 h-6 mx-auto text-slate-400 mb-1" />
                <p className="font-semibold text-slate-700">No reports matched</p>
                <p className="text-[11px]">Clear search or change category filter</p>
              </div>
            ) : (
              visibleReports.map((r) => {
                const isSelected = selected === r.id;
                const isExportingThis = exportingReportId === r.id;

                return (
                  <div
                    key={r.id}
                    onClick={() => setSelected(r.id)}
                    className={`w-full text-left p-3 rounded-xl transition group flex items-start justify-between border cursor-pointer ${
                      isSelected
                        ? "bg-primary-50 border-primary-500 text-slate-900 shadow-sm"
                        : "bg-slate-50/70 border-slate-200/70 hover:bg-slate-100 text-slate-800"
                    }`}
                  >
                    <div className="space-y-1 pr-2 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[9px] px-1.5 py-0.5 rounded font-semibold flex items-center gap-1 ${
                            CATEGORY_COLORS[r.category] || "bg-slate-100 text-slate-700 border border-slate-300"
                          }`}
                        >
                          {CATEGORY_ICONS[r.category]}
                          {r.category}
                        </span>
                      </div>
                      <p className="text-xs font-bold text-slate-900 group-hover:text-primary-700 transition">
                        {r.title}
                      </p>
                      <p className="text-[11px] text-slate-600 line-clamp-1">{r.description}</p>
                    </div>

                    <div className="flex items-center gap-1 mt-1">
                      <button
                        onClick={(e) => exportReportDirectly(r.id, e)}
                        disabled={isExportingThis}
                        className={`p-1.5 rounded-lg transition hover:bg-emerald-100 text-slate-500 hover:text-emerald-700 ${
                          isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100"
                        }`}
                        title={`Download ${r.title} as Excel (.xlsx)`}
                      >
                        <FileSpreadsheet className={`w-3.5 h-3.5 ${isExportingThis ? "animate-spin text-emerald-600" : ""}`} />
                      </button>
                      <ChevronRight
                        className={`w-4 h-4 transition ${
                          isSelected ? "text-primary-600 translate-x-0.5" : "text-slate-400 opacity-0 group-hover:opacity-100"
                        }`}
                      />
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* ── Right Main Panel: Report Controls & Content ── */}
        <div className="lg:col-span-3 space-y-4">
          {/* Controls Bar: Timeframe & Search */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col gap-3 shadow-sm">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs text-slate-600 font-semibold flex items-center gap-1 mr-1 shrink-0">
                <Calendar className="w-3.5 h-3.5 text-primary-600" /> Timeframe:
              </span>
              {[
                { id: "this_month", label: "This Month" },
                { id: "last_month", label: "Last Month" },
                { id: "qtd", label: "Quarter (QTD)" },
                { id: "ytd", label: "Fiscal (YTD)" },
                { id: "all", label: "All Time" },
              ].map((tf) => (
                <button
                  key={tf.id}
                  onClick={() => setTimeframe(tf.id)}
                  className={`text-xs px-3 py-1.5 rounded-xl font-semibold whitespace-nowrap transition border ${
                    timeframe === tf.id
                      ? "bg-primary-600 text-white border-primary-600 shadow-sm"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  {tf.label}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex items-center bg-slate-100 rounded-xl p-0.5 border border-slate-200">
                <button
                  onClick={() => setViewMode("table")}
                  className={`p-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1 ${
                    viewMode === "table" ? "bg-white text-primary-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Table View"
                >
                  <TableIcon className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={() => setViewMode("chart")}
                  className={`p-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1 ${
                    viewMode === "chart" ? "bg-white text-primary-700 shadow-sm" : "text-slate-500 hover:text-slate-800"
                  }`}
                  title="Visual Analytics Chart"
                >
                  <BarChart3 className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="relative">
                <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Filter active records..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="bg-slate-50 border border-slate-300 rounded-xl pl-8 pr-7 py-1.5 text-xs text-slate-900 placeholder-slate-500 focus:outline-none focus:bg-white focus:border-primary-600 w-48 md:w-60 transition"
                />
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700"
                    title="Clear filter"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              <button
                onClick={() => handleExportExcel(true)}
                disabled={!displayRows.length || exportingExcel}
                className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-300 rounded-xl text-xs font-bold transition disabled:opacity-40"
                title={`Quick download ${displayRows.length} records as Excel`}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Export</span>
              </button>
            </div>
          </div>

          {/* Individual Person Picker Bar */}
          {selected === "individual-person-report" && (
            <div className="bg-indigo-50 border border-indigo-200 rounded-2xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
              <div className="flex items-center gap-3 flex-wrap flex-1">
                <span className="text-xs font-bold text-indigo-900 flex items-center gap-1.5 whitespace-nowrap">
                  <Users className="w-4 h-4 text-indigo-600" /> Select Individual Person:
                </span>
                <div className="w-72 max-w-full">
                  <SearchableSelect
                    value={selectedPersonId}
                    onValueChange={(v) => setSelectedPersonId(v)}
                    placeholder="All Staff Rollup (Everyone)"
                    searchPlaceholder="Search person by name / role..."
                    options={[
                      { value: "", label: "All Staff Rollup (Everyone)" },
                      ...people.map((p) => ({
                        value: p.id,
                        label: p.name,
                        sublabel: `${p.role} • ${p.territory}`,
                      })),
                    ]}
                    buttonClassName="bg-white border border-indigo-300 text-slate-900 text-xs rounded-xl"
                    allowClear
                  />
                </div>
                {selectedPersonId && (
                  <button
                    onClick={() => setSelectedPersonId("")}
                    className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-indigo-200 text-indigo-700 text-xs font-semibold transition"
                  >
                    Show All People
                  </button>
                )}
              </div>
              <span className="text-[11px] text-indigo-700 font-medium">
                {selectedPersonId ? "Showing individual activity ledger" : "Click any row below to inspect that person"}
              </span>
            </div>
          )}

          {/* Active Search Notification Banner */}
          {searchQuery.trim() && reportData && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-3 px-4 bg-primary-50 border border-primary-200 rounded-xl text-xs text-primary-900 shadow-sm">
              <div className="flex items-center gap-2">
                <Search className="w-4 h-4 text-primary-600 shrink-0" />
                <span>
                  Filtering on <strong className="text-slate-900 font-mono bg-white border border-primary-200 px-1.5 py-0.5 rounded">&ldquo;{searchQuery}&rdquo;</strong> — showing{" "}
                  <strong className="text-emerald-700 font-bold">{displayRows.length}</strong> of {reportData.rows.length} records
                </span>
              </div>
              <div className="flex items-center gap-2 self-end sm:self-auto">
                <button
                  onClick={() => handleExportExcel(true)}
                  disabled={exportingExcel || !displayRows.length}
                  className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1.5 transition shadow-sm"
                >
                  <FileSpreadsheet className="w-3 h-3" />
                  <span>Download Filtered Excel ({displayRows.length})</span>
                </button>
                <button
                  onClick={() => setSearchQuery("")}
                  className="p-1 hover:bg-primary-100 text-primary-700 rounded transition"
                  title="Clear filter"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Active Report Header & KPI Ribbon */}
          {reportData && (
            <div className="space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white border border-slate-200 rounded-2xl p-4 shadow-sm">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`text-xs px-2 py-0.5 rounded font-semibold flex items-center gap-1 ${
                        CATEGORY_COLORS[reportData.category] || "bg-slate-100 text-slate-700 border border-slate-300"
                      }`}
                    >
                      {CATEGORY_ICONS[reportData.category]}
                      {reportData.category}
                    </span>
                    <span className="text-xs text-slate-600 font-medium">
                      Scope: {timeframe.replace("_", " ").toUpperCase()}
                    </span>
                  </div>
                  <h2 className="text-lg font-bold text-slate-900 mt-1">
                    {selected === "individual-person-report" && reportData.summary?.person
                      ? `Individual Report — ${reportData.summary.person.name}`
                      : reportData.title}
                  </h2>
                </div>
                <div className="text-right">
                  <span className="text-xs text-slate-500 font-medium">Active Dataset</span>
                  <p className="text-base font-bold text-primary-700">
                    {displayRows.length}{" "}
                    <span className="text-xs font-normal text-slate-500">
                      {searchQuery ? `of ${reportData.rows.length} Records` : "Records"}
                    </span>
                  </p>
                </div>
              </div>

              {/* Individual Person Profile Dossier Card */}
              {selected === "individual-person-report" && reportData.summary?.person && reportData.summary?.kpis && (
                <div className="bg-white border border-indigo-200 rounded-2xl p-4 shadow-sm space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-12 h-12 rounded-full bg-indigo-600 text-white flex items-center justify-center font-black text-lg">
                        {reportData.summary.person.name.charAt(0).toUpperCase()}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <h3 className="text-base font-bold text-slate-900">{reportData.summary.person.name}</h3>
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-800 border border-indigo-200">
                            {reportData.summary.person.role}
                          </span>
                        </div>
                        <p className="text-xs text-slate-600">
                          {reportData.summary.person.email || "No email"} • {reportData.summary.person.phone} •{" "}
                          {reportData.summary.person.territories.join(", ") || "Unassigned"}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                      <span className="px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200">
                        Doctor Calls: {reportData.summary.kpis.doctorCalls}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Chemist Calls: {reportData.summary.kpis.chemistCalls}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200">
                        Days Present: {reportData.summary.kpis.daysPresent}
                      </span>
                      <span className="px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200">
                        Courses: {reportData.summary.kpis.coursesCompleted}/{reportData.summary.kpis.coursesEnrolled}
                      </span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    {[
                      { label: "Target (₹)", val: `₹${reportData.summary.kpis.target.toLocaleString("en-IN")}`, cls: "text-slate-900" },
                      { label: "Sales (₹)", val: `₹${reportData.summary.kpis.salesValue.toLocaleString("en-IN")}`, cls: "text-emerald-700" },
                      { label: "Achieved %", val: `${reportData.summary.kpis.achievementPercent}%`, cls: "text-blue-700" },
                      { label: "Collections (₹)", val: `₹${reportData.summary.kpis.collectionsRealized.toLocaleString("en-IN")}`, cls: "text-teal-700" },
                      { label: "Expenses (₹)", val: `₹${reportData.summary.kpis.approvedExpenses.toLocaleString("en-IN")}`, cls: "text-rose-700" },
                      { label: "Net Profit (₹)", val: `₹${reportData.summary.kpis.netProfit.toLocaleString("en-IN")}`, cls: "text-emerald-700" },
                    ].map((k) => (
                      <div key={k.label} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                        <div className="text-[10px] font-semibold uppercase text-slate-500">{k.label}</div>
                        <div className={`text-sm font-black mt-0.5 ${k.cls}`}>{k.val}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Dynamic KPI Strip */}
              {dynamicKpis && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="bg-white border border-slate-200 p-3.5 rounded-2xl shadow-sm">
                    <p className="text-[11px] text-slate-600 font-semibold">
                      {searchQuery ? "Filtered Records" : "Dataset Count"}
                    </p>
                    <p className="text-xl font-bold text-slate-900 mt-0.5">{dynamicKpis.count}</p>
                  </div>
                  {dynamicKpis.primaryTotal !== null && (
                    <div className="bg-white border border-slate-200 p-3.5 rounded-2xl shadow-sm">
                      <p className="text-[11px] text-slate-600 font-semibold">Total {dynamicKpis.keyName}</p>
                      <p className="text-xl font-bold text-emerald-700 mt-0.5">
                        {dynamicKpis.primaryTotal >= 100000
                          ? `₹${(dynamicKpis.primaryTotal / 100000).toFixed(2)}L`
                          : typeof dynamicKpis.primaryTotal === "number" && dynamicKpis.primaryTotal % 1 !== 0
                          ? dynamicKpis.primaryTotal.toFixed(2)
                          : dynamicKpis.primaryTotal.toLocaleString("en-IN")}
                      </p>
                    </div>
                  )}
                  {dynamicKpis.primaryAvg !== null && (
                    <div className="bg-white border border-slate-200 p-3.5 rounded-2xl shadow-sm">
                      <p className="text-[11px] text-slate-600 font-semibold">Average per Row</p>
                      <p className="text-xl font-bold text-blue-700 mt-0.5">
                        {(dynamicKpis.primaryAvg as number).toFixed(1)}
                      </p>
                    </div>
                  )}
                  <div className="bg-white border border-slate-200 p-3.5 rounded-2xl shadow-sm">
                    <p className="text-[11px] text-slate-600 font-semibold">Report Integrity</p>
                    <p className="text-xl font-bold text-emerald-700 mt-0.5 flex items-center gap-1.5">
                      <CheckCircle2 className="w-4 h-4" /> 100% DB Live
                    </p>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ── View Container: Table or Visual Chart ── */}
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm">
            {fetchingData ? (
              <div className="p-16 text-center text-slate-600 space-y-3">
                <RefreshCw className="w-7 h-7 animate-spin mx-auto text-primary-600" />
                <p className="text-xs font-semibold">Computing live report from PostgreSQL database...</p>
              </div>
            ) : !displayRows.length ? (
              <div className="p-16 text-center text-slate-500 space-y-2">
                <Layers className="w-9 h-9 mx-auto text-slate-400 mb-2" />
                <p className="text-sm font-semibold text-slate-800">No records found matching query</p>
                <p className="text-xs text-slate-600">
                  Try adjusting your search criteria, switching timeframes, or clicking &ldquo;All Time&rdquo;.
                </p>
                {searchQuery && (
                  <button
                    onClick={() => setSearchQuery("")}
                    className="mt-2 px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-xs font-semibold text-slate-800 rounded-lg transition border border-slate-300"
                  >
                    Clear Search Filter
                  </button>
                )}
              </div>
            ) : viewMode === "table" ? (
              <div className="space-y-0">
                <div className="overflow-x-auto max-h-[620px]">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead className="bg-slate-100 text-slate-700 sticky top-0 z-10">
                      <tr>
                        <th className="p-3 border-b-2 border-slate-300 font-bold text-slate-600 w-12 text-center">
                          #
                        </th>
                        {Object.keys(displayRows[0])
                          .filter((k) => k !== "employeeId")
                          .map((key) => (
                            <th
                              key={key}
                              onClick={() => handleSort(key)}
                              className="p-3 border-b-2 border-slate-300 font-bold text-slate-800 cursor-pointer hover:bg-slate-200 transition whitespace-nowrap"
                            >
                              <div className="flex items-center gap-1.5">
                                <span>{KEY_LABELS[key] || key}</span>
                                {sortKey === key ? (
                                  sortOrder === "asc" ? (
                                    <ArrowUp className="w-3 h-3 text-primary-600" />
                                  ) : (
                                    <ArrowDown className="w-3 h-3 text-primary-600" />
                                  )
                                ) : (
                                  <ArrowUpDown className="w-3 h-3 text-slate-400" />
                                )}
                              </div>
                            </th>
                          ))}
                        {selected === "individual-person-report" && !selectedPersonId && (
                          <th className="p-3 border-b-2 border-slate-300 font-bold text-slate-800 text-right whitespace-nowrap">
                            Details
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {displayRows.map((row, idx) => (
                        <tr
                          key={idx}
                          onClick={() => {
                            if (selected === "individual-person-report" && !selectedPersonId && row.employeeId) {
                              setSelectedPersonId(String(row.employeeId));
                            }
                          }}
                          className={`odd:bg-white even:bg-slate-50/70 hover:bg-emerald-50/60 transition ${
                            selected === "individual-person-report" && !selectedPersonId && row.employeeId ? "cursor-pointer" : ""
                          }`}
                        >
                          <td className="p-3 text-slate-500 font-mono text-center">{idx + 1}</td>
                          {Object.keys(displayRows[0])
                            .filter((k) => k !== "employeeId")
                            .map((key) => {
                              const val = row[key];
                              const isNumber = typeof val === "number";
                              const isFormattedAmount =
                                key.toLowerCase().includes("value") ||
                                key.toLowerCase().includes("amount") ||
                                key.toLowerCase().includes("profit") ||
                                key.toLowerCase().includes("billed") ||
                                key.toLowerCase().includes("collected") ||
                                key.toLowerCase().includes("outstanding") ||
                                key.toLowerCase().includes("target") ||
                                key.toLowerCase().includes("achieved") ||
                                key.toLowerCase().includes("rate") ||
                                key.toLowerCase().includes("revenue") ||
                                key.toLowerCase().includes("cost") ||
                                key.toLowerCase().includes("contribution") ||
                                key.toLowerCase().includes("expenses") ||
                                (key.toLowerCase().includes("price") && !key.toLowerCase().includes("pack"));

                              const isBadgeKey =
                                key === "riskCategory" ||
                                key === "status" ||
                                key === "planStatus" ||
                                key === "gpsStatus" ||
                                key === "locationSource" ||
                                key === "expiryRisk" ||
                                key === "geofenceStatus" ||
                                key === "activityType";

                              const isLocation =
                                key === "lastLocation" ||
                                key === "location" ||
                                key === "clinicLocation" ||
                                key === "mrLocation" ||
                                key === "targetLocation";

                              return (
                                <td key={key} className="p-3 text-slate-800 whitespace-nowrap font-medium">
                                  {val === null || val === undefined ? (
                                    <span className="text-slate-400">-</span>
                                  ) : isBadgeKey ? (
                                    <span
                                      className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                                        val === "HEALTHY" ||
                                        val === "PAID" ||
                                        val === "APPROVED" ||
                                        val === "ADEQUATE" ||
                                        val === "ACTIVE" ||
                                        val === "GEO-VERIFIED" ||
                                        val === "VERIFIED_ON_SITE" ||
                                        val === "COLLECTED" ||
                                        val === "COMPLETED" ||
                                        val === "DELIVERED" ||
                                        String(val).startsWith("SAFE")
                                          ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                          : val === "HIGH_RISK" ||
                                            val === "OUTSTANDING" ||
                                            val === "LOW_STOCK" ||
                                            val === "REJECTED" ||
                                            val === "INACTIVE" ||
                                            val === "MOCKED_GPS" ||
                                            val === "OUT_OF_GEOFENCE" ||
                                            val === "ANOMALY_FLAGGED" ||
                                            val === "CANCELLED" ||
                                            String(val).startsWith("CRITICAL")
                                          ? "bg-red-50 text-red-700 border-red-200"
                                          : val === "GPS Telemetry" ||
                                            val === "Visit Geotag" ||
                                            val === "Clinic Check-in" ||
                                            val === "ACTIVE_ZONE" ||
                                            val === "ORDER" ||
                                            val === "DOCTOR_CALL"
                                          ? "bg-blue-50 text-blue-700 border-blue-200"
                                          : "bg-amber-50 text-amber-800 border-amber-200"
                                      }`}
                                    >
                                      {String(val)}
                                    </span>
                                  ) : isLocation && typeof val === "string" && val.includes("°") ? (
                                    <div
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleCopy(val);
                                      }}
                                      className="flex items-center gap-1.5 cursor-pointer group/loc font-mono text-[11px] text-primary-700 hover:text-primary-900"
                                      title="Click to copy GPS coordinates"
                                    >
                                      <span>{val}</span>
                                      {copiedText === val ? (
                                        <Check className="w-3 h-3 text-emerald-600" />
                                      ) : (
                                        <Copy className="w-3 h-3 text-slate-400 opacity-0 group-hover/loc:opacity-100 transition" />
                                      )}
                                    </div>
                                  ) : isNumber && isFormattedAmount ? (
                                    <span className="font-mono font-bold text-emerald-700">
                                      ₹{val.toLocaleString("en-IN")}
                                    </span>
                                  ) : isNumber ? (
                                    <span className="font-mono text-slate-800">
                                      {val.toLocaleString("en-IN")}
                                    </span>
                                  ) : (
                                    String(val)
                                  )}
                                </td>
                              );
                            })}
                          {selected === "individual-person-report" && !selectedPersonId && (
                            <td className="p-3 text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  if (row.employeeId) setSelectedPersonId(String(row.employeeId));
                                }}
                                className="px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 text-indigo-700 border border-indigo-200 text-[11px] font-bold transition"
                              >
                                View Person →
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Table Bottom Action Ribbon */}
                <div className="bg-slate-50 border-t border-slate-200 p-3 px-4 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-600">
                  <div className="flex items-center gap-2">
                    <span>
                      Showing <strong className="text-slate-900">{displayRows.length}</strong> of {reportData?.rows?.length ?? 0} rows
                      {searchQuery ? ` matching "${searchQuery}"` : ""}
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => handleExportExcel(true)}
                      disabled={exportingExcel || !displayRows.length}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold flex items-center gap-1.5 transition shadow-sm"
                      title="Download these records in Excel (.xlsx)"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" />
                      <span>Download View ({displayRows.length} Records)</span>
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              /* Visual Analytics Chart View */
              <div className="p-6 space-y-5">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-sm font-bold text-slate-900">Top Distribution Ranking</h3>
                    <p className="text-xs text-slate-600">Ranked by primary analytical metric in active scope</p>
                  </div>
                  <button
                    onClick={() => handleExportExcel(true)}
                    className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition shadow-sm"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5" />
                    <span>Export Chart Data (.xlsx)</span>
                  </button>
                </div>

                <div className="space-y-3.5">
                  {displayRows.slice(0, 10).map((row, idx) => {
                    const labelKey =
                      Object.keys(row).find(
                        (k) => typeof row[k] === "string" && !k.includes("Date") && !k.includes("Id") && !k.includes("Location")
                      ) || Object.keys(row)[0];
                    const numKey =
                      Object.keys(row).find((k) => typeof row[k] === "number") || Object.keys(row)[1];
                    const label = String(row[labelKey] || `Record #${idx + 1}`);
                    const val = Number(row[numKey] || 0);
                    const maxVal = Math.max(...displayRows.map((r) => Number(r[numKey] || 0))) || 1;
                    const pct = Math.min(100, Math.max(5, (val / maxVal) * 100));

                    const isCurr =
                      numKey.toLowerCase().includes("amount") ||
                      numKey.toLowerCase().includes("value") ||
                      numKey.toLowerCase().includes("revenue") ||
                      numKey.toLowerCase().includes("profit") ||
                      numKey.toLowerCase().includes("billed") ||
                      numKey.toLowerCase().includes("collected") ||
                      numKey.toLowerCase().includes("outstanding");

                    return (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-xs font-medium">
                          <span className="text-slate-800 truncate max-w-sm">
                            <span className="text-slate-500 font-mono mr-1.5">#{idx + 1}</span>
                            {label}
                          </span>
                          <span className="text-emerald-700 font-mono font-bold">
                            {KEY_LABELS[numKey] || numKey}: {isCurr ? `₹${val.toLocaleString("en-IN")}` : val.toLocaleString("en-IN")}
                          </span>
                        </div>
                        <div className="w-full bg-slate-200 rounded-full h-2.5 overflow-hidden">
                          <div
                            className="bg-gradient-to-r from-primary-600 to-emerald-500 h-2.5 rounded-full transition-all duration-700"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
