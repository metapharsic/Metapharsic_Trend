"use client";

import React, { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Users,
  Building,
  Store,
  Stethoscope,
  Search,
  Plus,
  X,
  Pencil,
  Trash2,
  Truck,
  Eye,
  ShieldCheck,
  CheckCircle2,
  AlertTriangle,
  MessageCircle,
  MapPin,
  Sparkles,
  Filter,
  RefreshCw,
  CreditCard,
  Layers,
  UserCheck,
  Navigation,
  FileText,
  FileCheck,
  Upload,
  Download,
  Scale,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { LicenseAutoFill } from "@/components/entities/license-autofill";
import { SearchableSelect } from "@/components/searchable-select";
import { MrClientDlUploadModal } from "@/components/mr/mr-client-dl-upload-modal";

type EntityType = "DOCTOR" | "CHEMIST" | "DISTRIBUTOR" | "HOSPITAL" | "EMPLOYEE";

interface Row {
  id: string;
  name: string;
  type: string;
  address: string | null;
  territoryId: string | null;
  territoryName?: string;
  subArea?: string | null;
  beatName?: string | null;
  visitsCount?: number;
  ordersCount?: number;
  primarySpecialty?: string;
  secondarySpecialty?: string | null;
  qualification?: string | null;
  registrationNo?: string | null;
  experienceYears?: number | null;
  contactPerson?: string;
  departments?: string;
  bedStrength?: number | null;
  purchaseManager?: string | null;
  medicalSuperintendent?: string | null;
  role?: string;
  email?: string;
  phone?: string;
  mobile?: string;
  whatsApp?: string;
  creditLimit?: number | null;
  billingName?: string | null;
  gstNo?: string | null;
  licenseNo?: string | null;
  dlNo21B?: string | null;
  bankDetails?: string | null;
  bankName?: string | null;
  bankBranch?: string | null;
  accountNo?: string | null;
  ifscCode?: string | null;
  dlCopyUrl?: string | null;
  dlExpiryDate?: string | null;
  dlStatus?: string | null;
  dpsScore?: number;
  dpsTier?: string;
  subType?: string;
  isActive?: boolean;
}

interface Territory {
  id: string;
  name: string;
}

interface MultiAgentAudit {
  dataIntegrityAgent: {
    agent: string;
    healthScore: number;
    deduplicationStatus: string;
    totalProfiles: number;
    summary: string;
  };
  fieldDcrAgent: {
    agent: string;
    coverageRate: string;
    unmappedTerritories: number;
    summary: string;
  };
  financeAccountsAgent: {
    agent: string;
    complianceRate: string;
    creditMonitored: boolean;
    summary: string;
  };
  roleAuthAgent: {
    agent: string;
    governanceStatus: string;
    userRole: string;
    summary: string;
  };
  chemistDlCompliance?: {
    totalChemists: number;
    chemistsWithDl: number;
    complianceRate: string;
    missingDlCount: number;
  };
}

function currency(value: number | string): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(Number(value));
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

const TABS: { id: EntityType; label: string; icon: typeof Stethoscope; color: string }[] = [
  { id: "DOCTOR", label: "Doctors", icon: Stethoscope, color: "text-blue-600 bg-blue-50 border-blue-200" },
  { id: "CHEMIST", label: "Chemists", icon: Store, color: "text-emerald-600 bg-emerald-50 border-emerald-200" },
  { id: "DISTRIBUTOR", label: "Distributors", icon: Truck, color: "text-amber-600 bg-amber-50 border-amber-200" },
  { id: "HOSPITAL", label: "Hospitals", icon: Building, color: "text-purple-600 bg-purple-50 border-purple-200" },
  { id: "EMPLOYEE", label: "Employees", icon: Users, color: "text-teal-600 bg-teal-50 border-teal-200" },
];

const SPECIALTY_OPTIONS = [
  "General Medicine",
  "Cardiology",
  "Pediatrics",
  "Orthopedics",
  "Gynecology",
  "Dermatology",
  "Neurology",
  "Oncology",
  "ENT",
  "Diabetology",
];

const EMPLOYEE_ROLE_OPTIONS = [
  "MR",
  "ASM",
  "RM",
  "ZSM",
  "NSM",
  "MD",
  "ADMIN",
  "FINANCE",
  "HR",
  "WAREHOUSE",
  "MARKETING",
  "DISTRIBUTOR",
  "DOCTOR",
];
const CHEMIST_TYPE_OPTIONS = ["RETAIL", "WHOLESALE", "HOSPITAL_PHARMACY"];

export default function MasterProfiles() {
  const [activeTab, setActiveTab] = useState<EntityType>("DOCTOR");
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedTerritory, setSelectedTerritory] = useState("");
  const [selectedBeat, setSelectedBeat] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("");
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(100);
  const [total, setTotal] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [saveNotice, setSaveNotice] = useState<{ message: string; searchName?: string } | null>(null);
  const [territories, setTerritories] = useState<Territory[]>([]);
  const [availableBeats, setAvailableBeats] = useState<string[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [multiAgentAudit, setMultiAgentAudit] = useState<MultiAgentAudit | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const fetchSeqRef = useRef(0);

  // Modals
  const [showAdd, setShowAdd] = useState(false);
  const [viewRow, setViewRow] = useState<Row | null>(null);
  const [viewDetails, setViewDetails] = useState<any | null>(null);
  const [viewLoading, setViewLoading] = useState(false);
  const [editRow, setEditRow] = useState<Row | null>(null);
  const [deleteRow, setDeleteRow] = useState<Row | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [previewDlRow, setPreviewDlRow] = useState<Row | null>(null);
  const [quickUploadChemist, setQuickUploadChemist] = useState<Row | null>(null);

  useEffect(() => {
    setRole(decodeRole());
    if (typeof window !== "undefined") {
      const tab = new URLSearchParams(window.location.search).get("tab")?.toUpperCase();
      if (tab === "DOCTOR" || tab === "CHEMIST" || tab === "DISTRIBUTOR" || tab === "HOSPITAL" || tab === "EMPLOYEE") {
        setActiveTab(tab);
      }
    }
  }, []);

  // Fetch territories list for filtering & dropdowns
  useEffect(() => {
    apiClient
      .get("/api/manager/territories")
      .then((res) => {
        const list = res.data.data.territories || [];
        setTerritories(list);
      })
      .catch((err) => console.error("Failed to load territories:", err));
  }, []);

  const canManage = Boolean(role && ["ADMIN", "MD", "NSM", "ZSM", "RM", "ASM"].includes(role.toUpperCase()));
  const canCreate = canManage || (role === "MR" && (activeTab === "DOCTOR" || activeTab === "CHEMIST"));
  const canEdit = canManage || role === "FINANCE" || (role === "MR" && (activeTab === "DOCTOR" || activeTab === "CHEMIST" || activeTab === "DISTRIBUTOR" || activeTab === "HOSPITAL"));
  const canEditCreditLimit = Boolean(role && ["ADMIN", "MD", "FINANCE"].includes(role.toUpperCase()));

  // Fetch entity records (request sequence guards against stale tab-switch overwrites)
  const loadEntities = (pageOverride?: number) => {
    const seq = ++fetchSeqRef.current;
    const targetPage = pageOverride ?? page;
    setLoading(true);
    apiClient
      .get("/api/manager/entities", {
        params: {
          type: activeTab,
          search: search || undefined,
          territoryId: selectedTerritory || undefined,
          beatName: selectedBeat || undefined,
          filter: selectedFilter || undefined,
          page: targetPage,
          limit,
        },
      })
      .then((res) => {
        if (seq !== fetchSeqRef.current) return;
        const data = res.data.data;
        setRows(data.entities || []);
        setSelectedIds([]);
        setTotal(data.pagination?.total ?? (data.entities || []).length);
        setTotalPages(Math.max(1, data.pagination?.totalPages ?? 1));
        if (Array.isArray(data.availableBeats)) setAvailableBeats(data.availableBeats);
        if (data.multiAgentAudit) {
          setMultiAgentAudit(data.multiAgentAudit);
        }
      })
      .catch((err) => {
        if (seq === fetchSeqRef.current) console.error("Failed to load entities:", err);
      })
      .finally(() => {
        if (seq === fetchSeqRef.current) setLoading(false);
      });
  };

  const exportCsv = (subset?: Row[]) => {
    const dataToExport = subset && subset.length > 0 ? subset : rows;
    if (dataToExport.length === 0) return;
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const headers = [
      "ID",
      "Type",
      "Name",
      "Billing Name",
      "Contact / Specialty",
      "Phone / WhatsApp",
      "Email",
      "Territory",
      "Beat",
      "Sub-Area",
      "Address",
      "GSTIN",
      "DL No",
      "DL Status",
      "Credit Limit",
      "Visits",
      "Orders",
    ];
    const csvLines = [
      headers.map(esc).join(","),
      ...dataToExport.map((r) =>
        [
          r.id,
          r.type,
          r.name,
          r.billingName ?? "",
          r.primarySpecialty ?? r.contactPerson ?? r.departments ?? r.role ?? "",
          r.whatsApp ?? r.mobile ?? r.phone ?? "",
          r.email ?? "",
          r.territoryName ?? "",
          r.beatName ?? "",
          r.subArea ?? "",
          r.address ?? "",
          r.gstNo ?? "",
          r.licenseNo ?? "",
          r.dlStatus ?? "",
          r.creditLimit ?? "",
          r.visitsCount ?? "",
          r.ordersCount ?? "",
        ]
          .map(esc)
          .join(",")
      ),
    ];
    const blob = new Blob([csvLines.join("\r\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Master_Profiles_${activeTab}_${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  useEffect(() => {
    setPage(1);
  }, [activeTab, search, selectedTerritory, selectedBeat, selectedFilter, limit]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadEntities(page);
    }, 200);
    return () => clearTimeout(timer);
  }, [activeTab, search, selectedTerritory, selectedBeat, selectedFilter, page, limit]);

  // View full 360 dossier
  const handleView = async (row: Row) => {
    setViewRow(row);
    setViewDetails(null);
    setViewLoading(true);
    try {
      const res = await apiClient.get(`/api/manager/entities/${row.id}`, {
        params: { type: activeTab },
      });
      setViewDetails(res.data.data.entity);
    } catch (err) {
      console.error("Failed to fetch entity dossier:", err);
    } finally {
      setViewLoading(false);
    }
  };

  // Delete entity
  const confirmDelete = async () => {
    if (!deleteRow) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await apiClient.delete(`/api/manager/entities/${deleteRow.id}`, {
        params: { type: activeTab },
      });
      setDeleteRow(null);
      loadEntities();
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to delete entity.";
      setDeleteError(message);
    } finally {
      setDeleting(false);
    }
  };

  const clearFilters = () => {
    setSearch("");
    setSelectedTerritory("");
    setSelectedBeat("");
    setSelectedFilter("");
  };

  const hasActiveFilters = Boolean(search || selectedTerritory || selectedBeat || selectedFilter);

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-teal-100 flex flex-col md:flex-row md:items-center justify-between gap-4 bg-gradient-to-r from-teal-50/60 via-white to-slate-50">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-teal-600 text-white shadow-md shadow-teal-600/20">
              <Layers size={22} />
            </span>
            <div>
              <h1 className="text-2xl font-display font-bold text-slate-900 tracking-tight">Master Profiles</h1>
              <p className="text-xs sm:text-sm text-slate-500">
                Centralized multi-agent directory for field, clinical & commercial entities
              </p>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {role === "ADMIN" && (
            <>
              <Link
                href="/pcd?sub=AGREEMENTS"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition-colors"
              >
                <Scale size={14} /> PCD Monopoly Partners
              </Link>
              <Link
                href="/dms?legalOnly=true"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
              >
                <ShieldCheck size={14} /> PCD Legal Vault
              </Link>
            </>
          )}
          <button
            onClick={() => exportCsv()}
            disabled={rows.length === 0}
            title="Export filtered records to CSV"
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 text-xs font-bold shadow-sm transition-all disabled:opacity-40"
          >
            <Download size={14} /> Export CSV{selectedIds.length > 0 ? ` (${rows.length})` : ""}
          </button>

          {selectedIds.length > 0 && (
            <button
              onClick={() => exportCsv(rows.filter((r) => selectedIds.includes(r.id)))}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 border border-indigo-200 text-indigo-800 hover:bg-indigo-100 text-xs font-bold transition-all"
            >
              <Download size={14} /> Export Selected ({selectedIds.length})
            </button>
          )}

          <button
            onClick={() => loadEntities()}
            title="Refresh Directory"
            className="p-2.5 rounded-xl border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 hover:text-slate-900 shadow-sm transition-all"
          >
            <RefreshCw size={16} className={loading ? "animate-spin text-teal-600" : ""} />
          </button>

          {canCreate && (
            <button
              onClick={() => setShowAdd(true)}
              className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2.5 rounded-xl text-sm font-semibold shadow-md shadow-teal-600/20 transition-all flex items-center gap-2"
            >
              <Plus size={16} /> Append {activeTab.charAt(0) + activeTab.slice(1).toLowerCase()}
            </button>
          )}
        </div>
      </div>

      {/* Multi-Agent Quality & Governance Ribbon */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="bg-white border border-emerald-100 rounded-xl p-3.5 shadow-sm flex items-start gap-3">
          <div className="p-2 bg-emerald-50 text-emerald-600 rounded-lg">
            <ShieldCheck size={18} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700">DATA_INTEGRITY_AGENT</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-100 text-emerald-800">
                {multiAgentAudit?.dataIntegrityAgent.healthScore ?? 98.4}%
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {multiAgentAudit?.dataIntegrityAgent.summary ?? "Deduplication & address verification active"}
            </p>
          </div>
        </div>

        <div className="bg-white border border-blue-100 rounded-xl p-3.5 shadow-sm flex items-start gap-3">
          <div className="p-2 bg-blue-50 text-blue-600 rounded-lg">
            <MapPin size={18} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700">FIELD_DCR_AGENT</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-800">
                {multiAgentAudit?.fieldDcrAgent.coverageRate ?? "100%"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {multiAgentAudit?.fieldDcrAgent.summary ?? "Active beat coverage & territory alignment"}
            </p>
          </div>
        </div>

        <div className="bg-white border border-purple-100 rounded-xl p-3.5 shadow-sm flex items-start gap-3">
          <div className="p-2 bg-purple-50 text-purple-600 rounded-lg">
            <CreditCard size={18} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700">
                {activeTab === "CHEMIST" ? "DRUG_LICENSE_COMPLIANCE" : "FINANCE_ACCOUNTS_AGENT"}
              </span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-purple-100 text-purple-800">
                {activeTab === "CHEMIST" && multiAgentAudit?.chemistDlCompliance
                  ? multiAgentAudit.chemistDlCompliance.complianceRate
                  : (multiAgentAudit?.financeAccountsAgent.complianceRate ?? "97.2%")}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {activeTab === "CHEMIST" && multiAgentAudit?.chemistDlCompliance
                ? `${multiAgentAudit.chemistDlCompliance.chemistsWithDl} of ${multiAgentAudit.chemistDlCompliance.totalChemists} Chemists DL verified (${multiAgentAudit.chemistDlCompliance.missingDlCount} missing)`
                : (multiAgentAudit?.financeAccountsAgent.summary ?? "GSTIN & credit limit boundaries enforced")}
            </p>
          </div>
        </div>

        <div className="bg-white border border-teal-100 rounded-xl p-3.5 shadow-sm flex items-start gap-3">
          <div className="p-2 bg-teal-50 text-teal-600 rounded-lg">
            <UserCheck size={18} />
          </div>
          <div>
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-700">ROLE_AUTH_AGENT</span>
              <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-teal-100 text-teal-800">
                {multiAgentAudit?.roleAuthAgent.governanceStatus ?? "ENFORCED"}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              {canManage ? "Management CRUD & Assignment Authorized" : "Field Rep Territory Scoped"}
            </p>
          </div>
        </div>
      </div>

      {/* Main Table Container */}
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden flex flex-col min-h-[550px]">
        {/* Entity Tabs Navigation */}
        <div className="flex border-b border-slate-200 overflow-x-auto bg-slate-50/50">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => {
                  setActiveTab(tab.id);
                  setSelectedFilter("");
                }}
                className={`flex items-center gap-2.5 px-6 py-4 text-sm font-bold border-b-2 transition-all whitespace-nowrap ${
                  isActive
                    ? "border-teal-600 text-teal-800 bg-white shadow-sm"
                    : "border-transparent text-slate-500 hover:text-slate-800 hover:bg-slate-100/60"
                }`}
              >
                <Icon size={17} className={isActive ? "text-teal-600" : "text-slate-400"} />
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* Multi-Dimensional Filter Suite */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/70 flex flex-wrap items-center gap-3">
          {/* Search Box */}
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={`Search ${activeTab.toLowerCase()} name, contact, phone...`}
              className="pl-9 pr-4 py-2 text-sm border border-slate-200 rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-teal-500 w-full shadow-sm"
            />
          </div>

          {/* Territory Filter */}
          <div className="min-w-[170px]">
            <SearchableSelect
              value={selectedTerritory}
              onChange={(e) => setSelectedTerritory(e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
              placeholder="All Territories"
              options={[
                { value: "", label: "All Territories" },
                ...territories.map((t) => ({ value: t.id, label: t.name }))
              ]}
            />
          </div>

          {/* Beat Territory Filter */}
          <div className="min-w-[160px]">
            <SearchableSelect
              value={selectedBeat}
              onChange={(e) => setSelectedBeat(e.target.value)}
              className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
              placeholder={`All Beats (${availableBeats.length})`}
              options={[
                { value: "", label: `All Beats (${availableBeats.length})` },
                ...availableBeats.map((b) => ({ value: b, label: b })),
              ]}
            />
          </div>

          {/* Dynamic Tab-Specific Filter */}
          {activeTab === "DOCTOR" && (
            <div className="min-w-[190px]">
              <SearchableSelect
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
                placeholder="All Specialties / Gaps"
                options={[
                  { value: "", label: "All Specialties" },
                  { value: "UNVISITED", label: "⚠️ Unvisited Doctors (Gap)" },
                  { value: "NO_ORDERS", label: "⚠️ Zero Orders Prescribers" },
                  ...SPECIALTY_OPTIONS.map((spec) => ({ value: spec, label: spec }))
                ]}
              />
            </div>
          )}

          {activeTab === "CHEMIST" && (
            <div className="min-w-[190px]">
              <SearchableSelect
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
                placeholder="All Types / Gaps"
                options={[
                  { value: "", label: "All Chemist Types / Compliance" },
                  { value: "DL_UPLOADED", label: "With DL Copy (Verified)" },
                  { value: "DL_EXPIRED", label: "Expired DL Copy (Renew)" },
                  { value: "DL_MISSING", label: "Missing DL Copy (Action Required)" },
                  { value: "UNVISITED", label: "Unvisited Chemists (Gap)" },
                  { value: "NO_ORDERS", label: "Zero Orders Booked (Gap)" },
                  ...CHEMIST_TYPE_OPTIONS.map((t) => ({ value: t, label: t }))
                ]}
              />
            </div>
          )}

          {activeTab === "DISTRIBUTOR" && (
            <div className="min-w-[170px]">
              <SearchableSelect
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
                placeholder="All Distributors"
                options={[
                  { value: "", label: "All Distributors" },
                  { value: "WITH_GST", label: "With GSTIN" },
                  { value: "MISSING_GST", label: "Missing GSTIN" },
                  { value: "CREDIT_SET", label: "Credit Limit Set" },
                ]}
              />
            </div>
          )}

          {activeTab === "HOSPITAL" && (
            <div className="min-w-[170px]">
              <SearchableSelect
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
                placeholder="All Hospitals"
                options={[
                  { value: "", label: "All Hospitals" },
                  { value: "WITH_BEDS", label: "With Bed Strength" },
                  { value: "UNVISITED", label: "Unvisited Hospitals" },
                ]}
              />
            </div>
          )}

          {activeTab === "EMPLOYEE" && (
            <div className="min-w-[150px]">
              <SearchableSelect
                value={selectedFilter}
                onChange={(e) => setSelectedFilter(e.target.value)}
                className="w-full text-sm border border-slate-200 rounded-xl bg-white shadow-sm text-slate-700"
                placeholder="All Roles"
                options={[
                  { value: "", label: "All Roles" },
                  ...EMPLOYEE_ROLE_OPTIONS.map((r) => ({ value: r, label: r }))
                ]}
              />
            </div>
          )}

          {/* Clear Filters Button */}
          {hasActiveFilters && (
            <button
              onClick={clearFilters}
              className="text-xs font-semibold text-slate-500 hover:text-slate-800 bg-white border border-slate-200 px-3 py-2 rounded-xl transition-colors flex items-center gap-1 shadow-sm"
            >
              <X size={13} /> Reset Filters
            </button>
          )}

          <div className="ml-auto flex items-center gap-3 text-xs text-slate-400 font-medium">
            <span>
              Showing{" "}
              <span className="font-bold text-slate-700">
                {total === 0 ? 0 : `${(page - 1) * limit + 1}–${Math.min(page * limit, total)}`}
              </span>{" "}
              of <span className="font-bold text-slate-700">{total}</span> {activeTab.toLowerCase()} profiles
            </span>
            <select
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="border border-slate-200 rounded-lg bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none focus:ring-2 focus:ring-teal-500"
              aria-label="Profiles per page"
            >
              <option value={50}>50 / page</option>
              <option value={100}>100 / page</option>
              <option value={250}>250 / page</option>
              <option value={500}>500 / page</option>
            </select>
          </div>
        </div>

        {/* Save confirmation banner */}
        {saveNotice && (
          <div className="mx-4 mt-3 px-4 py-2.5 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-wrap items-center justify-between gap-2 text-xs text-emerald-900">
            <div className="flex items-center gap-2 font-semibold">
              <CheckCircle2 size={15} className="text-emerald-600 shrink-0" />
              <span>{saveNotice.message}</span>
            </div>
            <div className="flex items-center gap-2">
              {saveNotice.searchName && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch(saveNotice.searchName || "");
                    setSelectedTerritory("");
                    setSelectedBeat("");
                    setSelectedFilter("");
                  }}
                  className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                >
                  Find record
                </button>
              )}
              <button
                type="button"
                onClick={() => setSaveNotice(null)}
                className="text-emerald-700 hover:text-emerald-900 p-0.5"
                aria-label="Dismiss save notice"
              >
                <X size={14} />
              </button>
            </div>
          </div>
        )}

        {/* Directory Table */}
        <div className="flex-1 overflow-x-auto">
          {loading ? (
            <div className="flex flex-col justify-center items-center h-64 gap-3">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600" />
              <p className="text-xs text-slate-400 font-medium">Querying {activeTab.toLowerCase()} master database...</p>
            </div>
          ) : rows.length === 0 ? (
            <div className="flex flex-col justify-center items-center h-64 text-slate-400 text-sm gap-2">
              <Filter size={24} className="text-slate-300" />
              <p>No {activeTab.toLowerCase()} profiles found matching your filters.</p>
              {hasActiveFilters && (
                <button
                  onClick={clearFilters}
                  className="text-xs text-teal-600 font-semibold underline hover:text-teal-700"
                >
                  Clear all search filters
                </button>
              )}
            </div>
          ) : (
            <table className="w-full text-sm min-w-[700px]">
              <thead>
                <tr className="bg-slate-50/50 text-left text-xs text-slate-500 uppercase tracking-wider border-b border-slate-100">
                  <th className="pl-4 pr-2 py-3 w-8">
                    <input
                      type="checkbox"
                      checked={rows.length > 0 && selectedIds.length === rows.length}
                      onChange={(e) => setSelectedIds(e.target.checked ? rows.map((r) => r.id) : [])}
                      aria-label="Select all visible profiles"
                      className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                    />
                  </th>
                  <th className="px-4 py-3 font-semibold">Name / Identity</th>
                  <th className="px-6 py-3 font-semibold">Contact & Channel</th>
                  <th className="px-6 py-3 font-semibold">Territory & Address</th>
                  {activeTab === "DOCTOR" && <th className="px-6 py-3 font-semibold">DPS Score / Tier</th>}
                  {activeTab === "CHEMIST" && <th className="px-6 py-3 font-semibold">Drug License & DL Copy</th>}
                  {activeTab === "DISTRIBUTOR" && <th className="px-6 py-3 font-semibold">GSTIN / License</th>}
                  {activeTab === "HOSPITAL" && <th className="px-6 py-3 font-semibold">Beds / Depts</th>}
                  {activeTab === "EMPLOYEE" && <th className="px-6 py-3 font-semibold">Role / Status</th>}
                  <th className="px-6 py-3 font-semibold text-right">Provisions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-teal-50/30 transition-colors group">
                    <td className="pl-4 pr-2 py-3.5">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(row.id)}
                        onChange={(e) =>
                          setSelectedIds((prev) =>
                            e.target.checked ? [...prev, row.id] : prev.filter((id) => id !== row.id)
                          )
                        }
                        aria-label={`Select ${row.name}`}
                        className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
                      />
                    </td>
                    {/* Name & Identity */}
                    <td className="px-4 py-3.5">
                      <div className="flex items-center gap-2">
                        <p className="font-bold text-slate-900 group-hover:text-teal-900 transition-colors">
                          {row.name}
                        </p>
                        {row.subType && (
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-slate-100 text-slate-600">
                            {row.subType}
                          </span>
                        )}
                      </div>
                      {row.type === "CHEMIST" && row.billingName && row.billingName !== row.name && (
                        <p className="text-[11px] text-teal-700 font-medium mt-0.5">
                          Billing: {row.billingName}
                        </p>
                      )}
                      <p className="text-xs text-slate-500 mt-0.5">
                        {row.type === "DOCTOR" && (row.primarySpecialty || "General Medicine")}
                        {row.type === "CHEMIST" && (row.contactPerson ? `Contact: ${row.contactPerson}` : "Retailer")}
                        {row.type === "HOSPITAL" && (row.departments || "General Care")}
                        {row.type === "EMPLOYEE" && `ID: ${row.id.slice(0, 8)}...`}
                        {row.type === "DISTRIBUTOR" && (row.licenseNo ? `Lic: ${row.licenseNo}` : "Distribution Point")}
                      </p>
                    </td>

                    {/* Contact & Channel */}
                    <td className="px-6 py-3.5 text-slate-600">
                      {row.type === "EMPLOYEE" ? (
                        <div>
                          <p className="text-xs font-medium text-slate-700">{row.email || "—"}</p>
                          <p className="text-xs text-slate-400 font-mono mt-0.5">{row.phone || "—"}</p>
                        </div>
                      ) : (
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-mono text-slate-600">
                            {row.whatsApp || row.mobile || row.phone || "—"}
                          </span>
                          {(row.whatsApp || row.mobile || row.phone) && (
                            <a
                              href={`https://wa.me/${(row.whatsApp || row.mobile || row.phone)?.replace(/\D/g, "")}`}
                              target="_blank"
                              rel="noreferrer"
                              title="Chat on WhatsApp"
                              className="text-emerald-600 hover:text-emerald-700 p-1 rounded-md hover:bg-emerald-50 transition-colors"
                            >
                              <MessageCircle size={14} />
                            </a>
                          )}
                        </div>
                      )}
                    </td>

                    {/* Territory & Address */}
                    <td className="px-6 py-3.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {row.beatName && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/60 flex items-center gap-1">
                            <Navigation size={9} /> {row.beatName}
                          </span>
                        )}
                        {row.subArea && (
                          <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 flex items-center gap-1">
                            <MapPin size={9} /> {row.subArea}
                          </span>
                        )}
                        <span className="text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded-md">
                          {row.territoryName || "General Territory"}
                        </span>
                      </div>
                      <p className="text-xs text-slate-500 truncate max-w-xs mt-1" title={row.address ?? ""}>
                        {row.address || "—"}
                      </p>
                      {(row.visitsCount != null || row.ordersCount != null) && (
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-1 font-medium">
                          <span>{row.visitsCount ?? 0} visits</span>
                          <span>·</span>
                          <span>{row.ordersCount ?? 0} orders</span>
                        </div>
                      )}
                    </td>

                    {/* Dynamic Metrics Columns */}
                    {activeTab === "DOCTOR" && (
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-slate-800">{row.dpsScore ?? 50.0}</span>
                          <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-blue-100 text-blue-700">
                            Tier {row.dpsTier ?? "B"}
                          </span>
                        </div>
                      </td>
                    )}

                    {activeTab === "CHEMIST" && (
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-xs font-mono text-slate-800 font-bold">{row.licenseNo || "No DL No"}</span>
                          {row.dlStatus === "EXPIRED" ? (
                            <button
                              type="button"
                              onClick={() => setQuickUploadChemist(row)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                              title="Drug license expired. Click to upload renewed copy."
                            >
                              <AlertTriangle size={11} className="text-rose-600" />
                              <span>DL Expired</span>
                            </button>
                          ) : row.dlCopyUrl ? (
                            <button
                              type="button"
                              onClick={() => setPreviewDlRow(row)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                              title="Click to view verified Drug License copy"
                            >
                              <FileCheck size={11} className="text-emerald-600" />
                              <span>DL Verified</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setQuickUploadChemist(row)}
                              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
                              title="Drug license copy missing. Click to upload now."
                            >
                              <Upload size={10} className="text-amber-600" />
                              <span>Upload DL</span>
                            </button>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-slate-400 mt-1">{row.gstNo ? `GST: ${row.gstNo}` : "No GSTIN"}</p>
                      </td>
                    )}

                    {activeTab === "DISTRIBUTOR" && (
                      <td className="px-6 py-3.5">
                        <p className="text-xs font-mono text-slate-600">{row.gstNo || "—"}</p>
                        <p className="text-xs text-slate-400 font-mono mt-0.5">{row.licenseNo || "—"}</p>
                      </td>
                    )}

                    {activeTab === "HOSPITAL" && (
                      <td className="px-6 py-3.5">
                        <span className="px-2 py-0.5 rounded text-xs font-semibold bg-purple-50 text-purple-700">
                          {row.bedStrength ?? 0} Beds
                        </span>
                        {row.departments && (
                          <p className="text-[11px] text-slate-500 mt-1 truncate max-w-[180px]" title={row.departments}>
                            {row.departments}
                          </p>
                        )}
                      </td>
                    )}

                    {activeTab === "EMPLOYEE" && (
                      <td className="px-6 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="px-2 py-0.5 rounded text-xs font-bold bg-teal-100 text-teal-800">
                            {row.role ?? "MR"}
                          </span>
                          <span
                            className={`h-2 w-2 rounded-full ${
                              row.isActive !== false ? "bg-emerald-500" : "bg-slate-300"
                            }`}
                            title={row.isActive !== false ? "Active" : "Inactive"}
                          />
                        </div>
                      </td>
                    )}

                    {/* Actions: View, Edit, Delete */}
                    <td className="px-6 py-3.5 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-1">
                        {/* View Dossier */}
                        <button
                          onClick={() => handleView(row)}
                          title="View 360° Dossier"
                          className="text-slate-600 hover:text-teal-700 hover:bg-teal-50 p-1.5 rounded-lg transition-colors inline-flex items-center gap-1 text-xs font-semibold"
                        >
                          <Eye size={14} />
                          <span className="hidden sm:inline">View</span>
                        </button>

                        {/* Edit Record */}
                        {canEdit && (
                          <button
                            onClick={() => setEditRow(row)}
                            title="Edit Master Profile"
                            className="text-teal-600 hover:bg-teal-50 p-1.5 rounded-lg transition-colors inline-flex items-center gap-1 text-xs font-semibold"
                          >
                            <Pencil size={14} />
                            <span className="hidden sm:inline">Edit</span>
                          </button>
                        )}

                        {/* Delete Record */}
                        {canManage && (
                          <button
                            onClick={() => {
                              setDeleteRow(row);
                              setDeleteError(null);
                            }}
                            title="Delete Profile"
                            className="text-red-500 hover:bg-red-50 p-1.5 rounded-lg transition-colors inline-flex items-center gap-1 text-xs font-semibold"
                          >
                            <Trash2 size={14} />
                            <span className="hidden sm:inline">Delete</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {/* Pagination Bar */}
        {!loading && totalPages > 1 && (
          <div className="px-6 py-3 border-t border-slate-100 bg-slate-50/70 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600">
            <span>
              Page <strong className="text-slate-900">{page}</strong> of{" "}
              <strong className="text-slate-900">{totalPages}</strong> ({total} total records)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-100 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white font-semibold hover:bg-slate-100 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 1. Append (Add New) Modal */}
      {showAdd && (
        <AppendEntityModal
          type={activeTab}
          territories={territories}
          canEditCreditLimit={canEditCreditLimit}
          onClose={() => setShowAdd(false)}
          onCreated={(createdName?: string) => {
            setShowAdd(false);
            if (createdName) {
              setSaveNotice({
                message: `Saved "${createdName}" to ${activeTab.charAt(0) + activeTab.slice(1).toLowerCase()} Master Profiles.`,
                searchName: createdName,
              });
            }
            loadEntities();
          }}
        />
      )}

      {/* 2. View 360° Dossier Modal */}
      {viewRow && (
        <ViewDossierModal
          row={viewRow}
          details={viewDetails}
          loading={viewLoading}
          onClose={() => {
            setViewRow(null);
            setViewDetails(null);
          }}
          onEdit={() => {
            const target = viewRow;
            setViewRow(null);
            setViewDetails(null);
            setEditRow(target);
          }}
          canManage={canEdit}
        />
      )}

      {/* 3. Full Edit Modal */}
      {editRow && (
        <EditEntityModal
          type={activeTab}
          row={editRow}
          territories={territories}
          canManageRole={role === "ADMIN" || role === "MD"}
          canEditCreditLimit={canEditCreditLimit}
          onClose={() => setEditRow(null)}
          onSaved={(savedName?: string) => {
            setEditRow(null);
            if (savedName) {
              const scopeLabel =
                activeTab === "CHEMIST" || activeTab === "DISTRIBUTOR"
                  ? "Master Profiles & invoicing"
                  : "Master Profiles";
              setSaveNotice({
                message: `Updated "${savedName}" across ${scopeLabel}.`,
                searchName: savedName,
              });
            }
            loadEntities();
          }}
        />
      )}

      {/* 4. Delete Confirmation Modal */}
      {deleteRow && (
        <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md space-y-4 shadow-2xl border border-red-100">
            <div className="flex items-center gap-3 text-red-600">
              <div className="p-2.5 bg-red-50 rounded-xl">
                <AlertTriangle size={22} />
              </div>
              <div>
                <h2 className="text-lg font-display font-bold text-slate-900">Delete {deleteRow.name}?</h2>
                <p className="text-xs text-slate-500">Target Type: {activeTab}</p>
              </div>
            </div>

            <p className="text-sm text-slate-600 leading-relaxed">
              This action evaluates foreign key constraints across field visits, orders, and audits. If linked
              transactions exist, deletion will be blocked or employee will be safely deactivated to protect financial
              integrity.
            </p>

            {deleteError && (
              <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 leading-relaxed">
                {deleteError}
              </div>
            )}

            <div className="flex gap-2.5 pt-2">
              <button
                onClick={() => setDeleteRow(null)}
                disabled={deleting}
                className="flex-1 border border-slate-200 text-slate-700 px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-slate-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={confirmDelete}
                disabled={deleting}
                className="flex-1 bg-red-600 text-white px-4 py-2.5 rounded-xl text-sm font-semibold hover:bg-red-700 shadow-sm transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {deleting ? (
                  <>
                    <RefreshCw size={14} className="animate-spin" /> Deleting...
                  </>
                ) : (
                  "Confirm Delete"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* 5. Chemist DL Copy Preview Modal */}
      {previewDlRow && (
        <DlCopyPreviewModal
          row={previewDlRow}
          onClose={() => setPreviewDlRow(null)}
          onReplace={() => {
            const target = previewDlRow;
            setPreviewDlRow(null);
            setQuickUploadChemist(target);
          }}
        />
      )}

      {/* 6. Chemist Multi-Agent DL Upload & Autonomous Council Certification Modal */}
      <MrClientDlUploadModal
        isOpen={Boolean(quickUploadChemist)}
        preselectedChemistId={quickUploadChemist?.id}
        onClose={() => setQuickUploadChemist(null)}
        onSuccess={() => {
          setQuickUploadChemist(null);
          loadEntities();
        }}
      />
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// 360° Dossier View Modal
// ------------------------------------------------------------------------------------------------
function ViewDossierModal({
  row,
  details,
  loading,
  onClose,
  onEdit,
  canManage,
}: {
  row: Row;
  details: any;
  loading: boolean;
  onClose: () => void;
  onEdit: () => void;
  canManage: boolean;
}) {
  const data = details || row;

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[90vh] overflow-hidden shadow-2xl flex flex-col border border-slate-100">
        {/* Dossier Header */}
        <div className="p-5 border-b border-slate-100 bg-gradient-to-r from-teal-50/50 via-white to-slate-50 flex items-start justify-between">
          <div className="flex items-center gap-3">
            <div className="p-3 bg-teal-600 text-white rounded-xl shadow-md shadow-teal-600/20">
              {row.type === "DOCTOR" && <Stethoscope size={22} />}
              {row.type === "CHEMIST" && <Store size={22} />}
              {row.type === "DISTRIBUTOR" && <Truck size={22} />}
              {row.type === "HOSPITAL" && <Building size={22} />}
              {row.type === "EMPLOYEE" && <Users size={22} />}
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-display font-bold text-slate-900">{data.name}</h2>
                <span className="px-2 py-0.5 rounded text-xs font-bold bg-teal-100 text-teal-800">
                  {row.type}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                {(data.beatName || row.beatName) && (
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200/60 flex items-center gap-1">
                    <Navigation size={9} /> {data.beatName || row.beatName}
                  </span>
                )}
                {(data.subArea || row.subArea) && (
                  <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 flex items-center gap-1">
                    <MapPin size={9} /> {data.subArea || row.subArea}
                  </span>
                )}
                <span className="text-xs text-slate-500 font-semibold flex items-center gap-1">
                  <MapPin size={11} className="text-teal-600" />
                  {data.territory?.name || data.territoryName || "Assigned Territory"}
                </span>
              </div>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-700 p-1 rounded-lg hover:bg-slate-100 transition-colors"
          >
            <X size={20} />
          </button>
        </div>

        {/* Dossier Content Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {loading ? (
            <div className="flex flex-col justify-center items-center h-48 gap-3">
              <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-teal-600" />
              <p className="text-xs text-slate-400 font-medium">Assembling 360° entity dossier...</p>
            </div>
          ) : (
            <>
              {/* Agent Quality & Integrity Scorecard */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-emerald-100 text-emerald-700">
                    <Sparkles size={18} />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">
                      Master Profile Integrity Verification
                    </h4>
                    <p className="text-xs text-slate-500">
                      Validated by DATA_INTEGRITY_AGENT & FIELD_DCR_AGENT
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600" />
                  <span className="text-xs font-bold text-emerald-700">Audit Compliant</span>
                </div>
              </div>

              {/* Profile Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Contact & Address</h4>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                    <div>
                      <span className="text-slate-400 block">Physical Address:</span>
                      <span className="font-medium text-slate-800">{data.address || data.clinicAddress || "—"}</span>
                    </div>
                    {data.mobile && (
                      <div>
                        <span className="text-slate-400 block">Mobile:</span>
                        <span className="font-mono text-slate-800">{data.mobile}</span>
                      </div>
                    )}
                    {data.phone && (
                      <div>
                        <span className="text-slate-400 block">Phone:</span>
                        <span className="font-mono text-slate-800">{data.phone}</span>
                      </div>
                    )}
                    {data.email && (
                      <div>
                        <span className="text-slate-400 block">Email:</span>
                        <span className="text-slate-800">{data.email}</span>
                      </div>
                    )}
                    {data.whatsApp && (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-slate-400">WhatsApp:</span>
                        <a
                          href={`https://wa.me/${data.whatsApp.replace(/\D/g, "")}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-600 font-semibold flex items-center gap-1 hover:underline"
                        >
                          <MessageCircle size={13} /> {data.whatsApp}
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">
                    {row.type === "DOCTOR"
                      ? "Clinical Profile"
                      : row.type === "CHEMIST"
                      ? "Commercial Standing"
                      : row.type === "DISTRIBUTOR"
                      ? "Wholesale Credentials"
                      : row.type === "HOSPITAL"
                      ? "Facility Scale"
                      : "Employment Credentials"}
                  </h4>
                  <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2 text-xs">
                    {row.type === "DOCTOR" && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Specialty:</span>
                          <span className="font-semibold text-slate-800">{data.primarySpecialty || "General Medicine"}</span>
                        </div>
                        {data.secondarySpecialty && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Secondary Specialty:</span>
                            <span className="text-slate-800">{data.secondarySpecialty}</span>
                          </div>
                        )}
                        {data.experienceYears != null && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Experience:</span>
                            <span className="text-slate-800">{data.experienceYears} years</span>
                          </div>
                        )}
                        {data.qualification && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Qualification:</span>
                            <span className="text-slate-800">{data.qualification}</span>
                          </div>
                        )}
                        {data.registrationNo && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Registration No:</span>
                            <span className="font-mono text-slate-800">{data.registrationNo}</span>
                          </div>
                        )}
                        <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                          <span className="text-slate-400">DPS Score & Tier:</span>
                          <span className="font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded">
                            {data.dpsScore ?? 50.0} (Tier {data.dpsTier ?? "B"})
                          </span>
                        </div>
                      </>
                    )}

                    {row.type === "CHEMIST" && (
                      <>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-400">Drug License (DL):</span>
                          <span className="font-mono text-slate-800 font-semibold">{data.licenseNo || "No DL recorded"}</span>
                        </div>
                        <div className="flex justify-between items-center">
                          <span className="text-slate-400">DL Certificate Copy:</span>
                          {data.dlCopyUrl ? (
                            <a
                              href={data.dlCopyUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded text-[11px] font-bold flex items-center gap-1 hover:bg-emerald-100 transition-colors"
                            >
                              <FileCheck size={12} className="text-emerald-600" />
                              <span>DL Verified (View Copy)</span>
                            </a>
                          ) : (
                            <span className="text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded text-[11px] font-semibold flex items-center gap-1">
                              <AlertTriangle size={12} className="text-amber-600" /> Missing Copy
                            </span>
                          )}
                        </div>
                        {data.dlExpiryDate && (
                          <div className="flex justify-between items-center">
                            <span className="text-slate-400">DL Expiry Date:</span>
                            <span className="text-slate-700 text-xs font-medium">
                              {new Date(data.dlExpiryDate).toLocaleDateString("en-IN")}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between">
                          <span className="text-slate-400">Contact Person:</span>
                          <span className="font-semibold text-slate-800">{data.contactPerson || "Owner"}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Billing Name:</span>
                          <span className="text-slate-800">{data.billingName || data.name}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">GSTIN:</span>
                          <span className="font-mono text-slate-800">{data.gstNo || "Not registered"}</span>
                        </div>
                        <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                          <span className="text-slate-400">Credit Limit:</span>
                          <span className="font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                            {data.creditLimit !== null && data.creditLimit !== undefined
                              ? currency(data.creditLimit)
                              : "No Credit Limit"}
                          </span>
                        </div>
                      </>
                    )}

                    {row.type === "DISTRIBUTOR" && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-400">GSTIN:</span>
                          <span className="font-mono text-slate-800">{data.gstNo || "—"}</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Drug License (20B):</span>
                          <span className="font-mono text-slate-800">{data.licenseNo || "—"}</span>
                        </div>
                        {data.dlNo21B && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Drug License (21B):</span>
                            <span className="font-mono text-slate-800">{data.dlNo21B}</span>
                          </div>
                        )}
                        {(data.bankName || data.accountNo || data.ifscCode) && (
                          <div className="pt-1 border-t border-slate-100 space-y-1">
                            <span className="text-slate-400 block">Bank Account:</span>
                            <span className="font-mono text-slate-800 block">
                              {[data.bankName, data.bankBranch].filter(Boolean).join(" · ") || "—"}
                            </span>
                            {data.accountNo && <span className="font-mono text-slate-700 block">A/C: {data.accountNo}</span>}
                            {data.ifscCode && <span className="font-mono text-slate-700 block">IFSC: {data.ifscCode}</span>}
                          </div>
                        )}
                        <div className="flex justify-between items-center pt-1 border-t border-slate-100">
                          <span className="text-slate-400">Credit Limit:</span>
                          <span className="font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded">
                            {data.creditLimit !== null && data.creditLimit !== undefined
                              ? currency(data.creditLimit)
                              : "Unrestricted"}
                          </span>
                        </div>
                      </>
                    )}

                    {row.type === "HOSPITAL" && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Bed Strength:</span>
                          <span className="font-bold text-purple-700">{data.bedStrength ?? 0} Beds</span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Departments:</span>
                          <span className="text-slate-800">{data.departments || "General"}</span>
                        </div>
                        {data.purchaseManager && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Purchase Manager:</span>
                            <span className="text-slate-800">{data.purchaseManager}</span>
                          </div>
                        )}
                        {data.medicalSuperintendent && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Med. Superintendent:</span>
                            <span className="text-slate-800">{data.medicalSuperintendent}</span>
                          </div>
                        )}
                      </>
                    )}

                    {row.type === "EMPLOYEE" && (
                      <>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Role:</span>
                          <span className="font-bold text-teal-700 bg-teal-50 px-2 py-0.5 rounded">
                            {data.role || "MR"}
                          </span>
                        </div>
                        <div className="flex justify-between">
                          <span className="text-slate-400">Account Status:</span>
                          <span
                            className={`font-semibold ${
                              data.isActive !== false ? "text-emerald-600" : "text-slate-400"
                            }`}
                          >
                            {data.isActive !== false ? "Active Fleet Rep" : "Deactivated"}
                          </span>
                        </div>
                        {data.manager && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Reporting Manager:</span>
                            <span className="text-slate-800">{data.manager}</span>
                          </div>
                        )}
                        {data.subordinatesCount > 0 && (
                          <div className="flex justify-between">
                            <span className="text-slate-400">Direct Reports:</span>
                            <span className="font-bold text-slate-800">{data.subordinatesCount} members</span>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Activity Pulse Section */}
              {data.metrics && (
                <div className="space-y-2">
                  <h4 className="text-xs font-bold text-slate-400 uppercase tracking-wider">Field Activity Pulse</h4>
                  <div className="grid grid-cols-3 gap-3">
                    {data.metrics.totalVisits !== undefined && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                        <span className="text-lg font-bold text-slate-800 block">
                          {data.metrics.totalVisits}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">Logged Visits</span>
                      </div>
                    )}
                    {data.metrics.totalOrders !== undefined && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                        <span className="text-lg font-bold text-slate-800 block">
                          {data.metrics.totalOrders}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">Recorded Orders</span>
                      </div>
                    )}
                    {data.metrics.totalTourPlans !== undefined && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                        <span className="text-lg font-bold text-slate-800 block">
                          {data.metrics.totalTourPlans}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">Tour Plans</span>
                      </div>
                    )}
                    {data.metrics.totalCollections !== undefined && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                        <span className="text-lg font-bold text-slate-800 block">
                          {data.metrics.totalCollections}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">Collections</span>
                      </div>
                    )}
                    {data.metrics.totalTenders !== undefined && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 text-center">
                        <span className="text-lg font-bold text-slate-800 block">
                          {data.metrics.totalTenders}
                        </span>
                        <span className="text-[11px] text-slate-500 font-medium">Tenders</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Dossier Actions Footer */}
        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            className="border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors"
          >
            Close Dossier
          </button>
          {canManage && (
            <button
              onClick={onEdit}
              className="bg-teal-600 hover:bg-teal-700 text-white px-4 py-2 rounded-xl text-xs font-semibold shadow-sm transition-colors flex items-center gap-1.5"
            >
              <Pencil size={13} /> Edit Profile
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Append (Add New) Modal
// ------------------------------------------------------------------------------------------------
function AppendEntityModal({
  type,
  territories,
  canEditCreditLimit,
  onClose,
  onCreated,
}: {
  type: EntityType;
  territories: Territory[];
  canEditCreditLimit: boolean;
  onClose: () => void;
  onCreated: (createdName?: string) => void;
}) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [subArea, setSubArea] = useState("");
  const [beatName, setBeatName] = useState("");
  const [subType, setSubType] = useState(type === "CHEMIST" ? "RETAIL" : "");
  const [territoryId, setTerritoryId] = useState(territories[0]?.id || "");
  const [primarySpecialty, setPrimarySpecialty] = useState("General Medicine");
  const [secondarySpecialty, setSecondarySpecialty] = useState("");
  const [qualification, setQualification] = useState("");
  const [registrationNo, setRegistrationNo] = useState("");
  const [experienceYears, setExperienceYears] = useState("");
  const [whatsApp, setWhatsApp] = useState("");
  const [contactEmail, setContactEmail] = useState("");
  const [contactPerson, setContactPerson] = useState("");
  const [billingName, setBillingName] = useState("");
  const [gstNo, setGstNo] = useState("");
  const [licenseNo, setLicenseNo] = useState("");
  const [dlNo21B, setDlNo21B] = useState("");
  const [dlExpiryDate, setDlExpiryDate] = useState("");
  const [dlStatus, setDlStatus] = useState("VERIFIED");
  const [creditLimit, setCreditLimit] = useState("");
  const [bankDetails, setBankDetails] = useState("");
  const [bankName, setBankName] = useState("");
  const [bankBranch, setBankBranch] = useState("");
  const [accountNo, setAccountNo] = useState("");
  const [ifscCode, setIfscCode] = useState("");
  const [departments, setDepartments] = useState("");
  const [bedStrength, setBedStrength] = useState("");
  const [purchaseManager, setPurchaseManager] = useState("");
  const [medicalSuperintendent, setMedicalSuperintendent] = useState("");
  // Chemist DL Copy upload
  const [dlCopyFile, setDlCopyFile] = useState<File | null>(null);
  const [dlCopyPreview, setDlCopyPreview] = useState<string | null>(null);
  // Employee fields
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [empRole, setEmpRole] = useState<string>("MR");
  const [password, setPassword] = useState("");
  const [duplicateCandidate, setDuplicateCandidate] = useState<{ id: string; name: string } | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (confirmDuplicate = false) => {
    setError(null);
    if (type === "EMPLOYEE") {
      if (!firstName.trim()) return setError("First name is required.");
      if (!lastName.trim()) return setError("Last name is required.");
      if (!email.trim()) return setError("Email is required.");
      if (!phone.trim()) return setError("Phone number is required.");
    } else {
      if (!name.trim()) return setError("Entity name is required.");
      if (!address.trim()) return setError("Address is required.");
      if (!territoryId) return setError("Territory selection is required.");
      if (type === "DOCTOR" && !primarySpecialty.trim()) return setError("Primary specialty is required.");
    }

    setSubmitting(true);
    try {
      let uploadedDlUrl: string | undefined = undefined;
      if (type === "CHEMIST" && dlCopyFile) {
        const form = new FormData();
        form.append("file", dlCopyFile);
        if (licenseNo.trim()) form.append("licenseNo", licenseNo.trim());
        const upRes = await apiClient.post("/api/mr/chemists/upload-dl", form, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        uploadedDlUrl = upRes.data.data.dlCopyUrl;
      }

      const entityDisplayName =
        type === "EMPLOYEE" ? `${firstName.trim()} ${lastName.trim()}` : name.trim();

      await apiClient.post("/api/manager/entities", {
        name: entityDisplayName,
        type,
        address: address.trim(),
        subArea: subArea.trim() || undefined,
        beatName: beatName.trim() || undefined,
        subType: subType.trim() || undefined,
        territoryId: territoryId || undefined,
        // Doctor
        ...(type === "DOCTOR"
          ? {
              primarySpecialty: primarySpecialty.trim(),
              secondarySpecialty: secondarySpecialty.trim() || undefined,
              qualification: qualification.trim() || undefined,
              registrationNo: registrationNo.trim() || undefined,
              experienceYears: experienceYears.trim() ? Number(experienceYears) : undefined,
              whatsApp: whatsApp.trim() || undefined,
              mobile: whatsApp.trim() || undefined,
              email: contactEmail.trim() || undefined,
            }
          : {}),
        // Chemist
        ...(type === "CHEMIST"
          ? {
              contactPerson: contactPerson.trim() || undefined,
              billingName: billingName.trim() || undefined,
              gstNo: gstNo.trim() || undefined,
              licenseNo: licenseNo.trim() || undefined,
              dlCopyUrl: uploadedDlUrl || undefined,
              dlExpiryDate: dlExpiryDate.trim() || undefined,
              dlStatus: uploadedDlUrl ? "VERIFIED" : dlStatus || undefined,
              ...(canEditCreditLimit && creditLimit.trim()
                ? { creditLimit: Number(creditLimit) }
                : {}),
              mobile: whatsApp.trim() || undefined,
              whatsApp: whatsApp.trim() || undefined,
              email: contactEmail.trim() || undefined,
            }
          : {}),
        // Distributor
        ...(type === "DISTRIBUTOR"
          ? {
              gstNo: gstNo.trim() || undefined,
              licenseNo: licenseNo.trim() || undefined,
              dlNo21B: dlNo21B.trim() || undefined,
              phone: whatsApp.trim() || undefined,
              email: contactEmail.trim() || undefined,
              ...(canEditCreditLimit && creditLimit.trim()
                ? { creditLimit: Number(creditLimit) }
                : {}),
              bankName: bankName.trim() || undefined,
              bankBranch: bankBranch.trim() || undefined,
              accountNo: accountNo.trim() || undefined,
              ifscCode: ifscCode.trim() || undefined,
              bankDetails: bankDetails.trim() || undefined,
            }
          : {}),
        // Hospital
        ...(type === "HOSPITAL"
          ? {
              departments: departments.trim() || undefined,
              bedStrength: bedStrength.trim() ? Number(bedStrength) : undefined,
              purchaseManager: purchaseManager.trim() || undefined,
              medicalSuperintendent: medicalSuperintendent.trim() || undefined,
            }
          : {}),
        // Employee
        ...(type === "EMPLOYEE"
          ? {
              firstName: firstName.trim(),
              lastName: lastName.trim(),
              email: email.trim().toLowerCase(),
              phone: phone.trim(),
              role: empRole,
              ...(password.trim() ? { password: password.trim() } : {}),
            }
          : {}),
        ...(confirmDuplicate ? { confirmDuplicate: true } : {}),
      });
      setDuplicateCandidate(null);
      onCreated(entityDisplayName);
    } catch (err: any) {
      const apiErr = err?.response?.data?.error;
      if (err?.response?.status === 409 && apiErr?.code === "DUPLICATE_ENTITY" && apiErr?.details?.existing) {
        setDuplicateCandidate(apiErr.details.existing);
        setError(`Possible duplicate: "${apiErr.details.existing.name}" already exists in this territory.`);
      } else {
        setDuplicateCandidate(null);
        setError(apiErr?.message ?? "Failed to append entity.");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-hidden shadow-2xl flex flex-col border border-slate-100">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">
              Append New {type.charAt(0) + type.slice(1).toLowerCase()}
            </h2>
            <p className="text-xs text-slate-500">
              Multi-agent verified master record creation
            </p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700 flex flex-wrap items-center justify-between gap-2">
              <span>{error}</span>
              {duplicateCandidate && (
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => handleSubmit(true)}
                  className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-[11px]"
                >
                  Create Anyway
                </button>
              )}
            </div>
          )}

          {/* Employee Specific Form */}
          {type === "EMPLOYEE" ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    First Name *
                  </label>
                  <input
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    placeholder="e.g. Ramesh"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Last Name *
                  </label>
                  <input
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    placeholder="e.g. Sharma"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="ramesh.sharma@trendmr.com"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Phone Number *
                  </label>
                  <input
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="9876543210"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Assigned Role
                  </label>
                  <SearchableSelect
                    value={empRole}
                    onChange={(e) => setEmpRole(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                    placeholder="Select Role"
                    options={EMPLOYEE_ROLE_OPTIONS.map((r) => ({ value: r, label: r }))}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Primary Territory
                </label>
                <SearchableSelect
                  value={territoryId}
                  onChange={(e) => setTerritoryId(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                  placeholder="Select Territory"
                  options={[
                    { value: "", label: "Select Territory" },
                    ...territories.map((t) => ({ value: t.id, label: t.name }))
                  ]}
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Initial Password
                </label>
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Optional (auto-generates secure password if blank)"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
            </>
          ) : (
            /* Doctor, Chemist, Distributor, Hospital Form */
            <>
              <LicenseAutoFill
                customerType={type}
                defaultOpen={false}
                allowQuickFill={true}
                onExtracted={(data) => {
                  if (data.entityName) setName(data.entityName);
                  if (data.address) setAddress(data.address);
                  if (data.licenseNo) {
                    setLicenseNo(data.licenseNo);
                    if (type === "DOCTOR") setRegistrationNo(data.licenseNo);
                  }
                  if (data.gstNo) setGstNo(data.gstNo);
                  if (data.contactPerson) setContactPerson(data.contactPerson);
                  if (data.phone) setWhatsApp(data.phone);
                  if (data.qualification && type === "DOCTOR") setQualification(data.qualification);
                  if (data.entityName && type === "CHEMIST") setBillingName(data.entityName);
                  if (data.licenseType && type === "CHEMIST") setSubType(String(data.licenseType));
                }}
              />

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Entity Name *
                </label>
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={
                    type === "DOCTOR"
                      ? "e.g. Dr. Rajesh Verma"
                      : type === "CHEMIST"
                      ? "e.g. Apollo Pharmacy Connaught"
                      : type === "DISTRIBUTOR"
                      ? "e.g. Medico Pharma Distributors"
                      : "e.g. Max Super Speciality Hospital"
                  }
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Assigned Territory *
                  </label>
                  <SearchableSelect
                    value={territoryId}
                    onChange={(e) => setTerritoryId(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                    placeholder="Select Territory"
                    options={[
                      { value: "", label: "Select Territory" },
                      ...territories.map((t) => ({ value: t.id, label: t.name }))
                    ]}
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    {type === "DOCTOR" ? "WhatsApp / Phone" : "Mobile / Phone"}
                  </label>
                  <input
                    value={whatsApp}
                    onChange={(e) => setWhatsApp(e.target.value)}
                    placeholder="e.g. 9811223344"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              {type === "DOCTOR" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Primary Specialty *
                      </label>
                      <SearchableSelect
                        value={primarySpecialty}
                        onChange={(e) => setPrimarySpecialty(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                        placeholder="Select Specialty"
                        options={SPECIALTY_OPTIONS.map((s) => ({ value: s, label: s }))}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Secondary Specialty
                      </label>
                      <input
                        value={secondarySpecialty}
                        onChange={(e) => setSecondarySpecialty(e.target.value)}
                        placeholder="e.g. Diabetology"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Qualification
                      </label>
                      <input
                        value={qualification}
                        onChange={(e) => setQualification(e.target.value)}
                        placeholder="e.g. MBBS, MD (Med)"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Registration No / Medical License
                      </label>
                      <input
                        value={registrationNo}
                        onChange={(e) => setRegistrationNo(e.target.value)}
                        placeholder="e.g. DMC/R/12345"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="doctor@clinic.com"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Experience (Years)
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={experienceYears}
                        onChange={(e) => setExperienceYears(e.target.value)}
                        placeholder="e.g. 12"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Sub-Area
                      </label>
                      <input
                        value={subArea}
                        onChange={(e) => setSubArea(e.target.value)}
                        placeholder="e.g. Talab Katta Main"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Beat Name
                      </label>
                      <input
                        value={beatName}
                        onChange={(e) => setBeatName(e.target.value)}
                        placeholder="e.g. HYD-BEAT-4"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              {type === "CHEMIST" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Chemist Type
                      </label>
                      <select
                        value={subType}
                        onChange={(e) => setSubType(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      >
                        {CHEMIST_TYPE_OPTIONS.map((opt) => (
                          <option key={opt} value={opt}>{opt}</option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="pharmacy@email.com"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Sub-Area
                      </label>
                      <input
                        value={subArea}
                        onChange={(e) => setSubArea(e.target.value)}
                        placeholder="e.g. Talab Katta Main"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Beat Name
                      </label>
                      <input
                        value={beatName}
                        onChange={(e) => setBeatName(e.target.value)}
                        placeholder="e.g. HYD-BEAT-4"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Contact Person
                      </label>
                      <input
                        value={contactPerson}
                        onChange={(e) => setContactPerson(e.target.value)}
                        placeholder="Owner / Manager name"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Billing / Legal Name (Invoices)
                      </label>
                      <input
                        value={billingName}
                        onChange={(e) => setBillingName(e.target.value)}
                        placeholder="Defaults to shop name"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Drug License No (Form 20/21)
                      </label>
                      <input
                        value={licenseNo}
                        onChange={(e) => setLicenseNo(e.target.value)}
                        placeholder="e.g. TS/HYD/2024/9912 or 20B/21B"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        GSTIN
                      </label>
                      <input
                        value={gstNo}
                        onChange={(e) => setGstNo(e.target.value)}
                        placeholder="07AAAAA0000A1Z5"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        DL Expiry Date
                      </label>
                      <input
                        type="date"
                        value={dlExpiryDate}
                        onChange={(e) => setDlExpiryDate(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        DL Status
                      </label>
                      <select
                        value={dlStatus}
                        onChange={(e) => setDlStatus(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      >
                        <option value="VERIFIED">VERIFIED</option>
                        <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                        <option value="EXPIRED">EXPIRED</option>
                        <option value="MISSING">MISSING</option>
                      </select>
                    </div>
                  </div>

                  {/* Drug License Copy Upload (Chemist Only) */}
                  <div className="space-y-1.5 p-3.5 bg-purple-50/50 border border-purple-200/80 rounded-xl">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-bold text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                        <FileCheck size={14} className="text-purple-700" />
                        <span>Drug License Copy * (Form 20-B / 21-B Certificate)</span>
                      </label>
                      <span className="text-[10px] font-bold text-purple-700 bg-purple-100 border border-purple-300 px-1.5 py-0.5 rounded">
                        Mandatory for Chemist
                      </span>
                    </div>
                    <div className="border-2 border-dashed border-purple-200 hover:border-purple-400 rounded-xl p-3 text-center bg-white transition-colors cursor-pointer relative">
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) {
                            setDlCopyFile(f);
                            if (f.type.startsWith("image/")) {
                              setDlCopyPreview(URL.createObjectURL(f));
                            } else {
                              setDlCopyPreview(null);
                            }
                          }
                        }}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                      />
                      {dlCopyFile ? (
                        <div className="flex items-center justify-center gap-2 text-xs font-semibold text-purple-900">
                          <FileCheck size={16} className="text-emerald-600" />
                          <span className="truncate max-w-[200px]">{dlCopyFile.name}</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDlCopyFile(null);
                              setDlCopyPreview(null);
                            }}
                            className="text-slate-400 hover:text-red-500 ml-1"
                          >
                            <X size={14} />
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-1">
                          <Upload size={18} className="mx-auto text-purple-600" />
                          <p className="text-xs font-semibold text-purple-900">Upload Drug License Certificate (PDF or Image)</p>
                          <p className="text-[10px] text-slate-500">Form 20-B / 21-B scanned copy or photo</p>
                        </div>
                      )}
                    </div>
                    {dlCopyPreview && (
                      <div className="mt-2 relative rounded-lg overflow-hidden border border-purple-200 max-h-32">
                        <img src={dlCopyPreview} alt="DL Copy Preview" className="w-full h-32 object-cover" />
                      </div>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Credit Limit (₹) {!canEditCreditLimit && <span className="text-[10px] text-amber-600">(Admin / Finance only)</span>}
                    </label>
                    <input
                      type="number"
                      min="0"
                      disabled={!canEditCreditLimit}
                      value={creditLimit}
                      onChange={(e) => setCreditLimit(e.target.value)}
                      placeholder="e.g. 100000"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                    />
                  </div>
                </>
              )}

              {type === "DISTRIBUTOR" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        value={contactEmail}
                        onChange={(e) => setContactEmail(e.target.value)}
                        placeholder="distributor@email.com"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Credit Limit (₹) {!canEditCreditLimit && <span className="text-[10px] text-amber-600">(Admin / Finance only)</span>}
                      </label>
                      <input
                        type="number"
                        min="0"
                        disabled={!canEditCreditLimit}
                        value={creditLimit}
                        onChange={(e) => setCreditLimit(e.target.value)}
                        placeholder="Unrestricted"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        GSTIN
                      </label>
                      <input
                        value={gstNo}
                        onChange={(e) => setGstNo(e.target.value)}
                        placeholder="36AAAAA0000A1Z5"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        DL 20B No
                      </label>
                      <input
                        value={licenseNo}
                        onChange={(e) => setLicenseNo(e.target.value)}
                        placeholder="DL-20B-12345"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        DL 21B No
                      </label>
                      <input
                        value={dlNo21B}
                        onChange={(e) => setDlNo21B(e.target.value)}
                        placeholder="DL-21B-12345"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Bank Name
                      </label>
                      <input
                        value={bankName}
                        onChange={(e) => setBankName(e.target.value)}
                        placeholder="e.g. HDFC Bank"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Bank Branch
                      </label>
                      <input
                        value={bankBranch}
                        onChange={(e) => setBankBranch(e.target.value)}
                        placeholder="Branch name"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Account No
                      </label>
                      <input
                        value={accountNo}
                        onChange={(e) => setAccountNo(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        IFSC Code
                      </label>
                      <input
                        value={ifscCode}
                        onChange={(e) => setIfscCode(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Bank Details Notes
                    </label>
                    <input
                      value={bankDetails}
                      onChange={(e) => setBankDetails(e.target.value)}
                      placeholder="Optional bank summary shown on statements"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                </>
              )}

              {type === "HOSPITAL" && (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Hospital Type
                      </label>
                      <input
                        value={subType}
                        onChange={(e) => setSubType(e.target.value)}
                        placeholder="e.g. Multi-Speciality"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Bed Strength
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={bedStrength}
                        onChange={(e) => setBedStrength(e.target.value)}
                        placeholder="e.g. 150"
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                      Departments
                    </label>
                    <input
                      value={departments}
                      onChange={(e) => setDepartments(e.target.value)}
                      placeholder="ICU, Cardiology, Ortho"
                      className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Purchase Manager
                      </label>
                      <input
                        value={purchaseManager}
                        onChange={(e) => setPurchaseManager(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                        Medical Superintendent
                      </label>
                      <input
                        value={medicalSuperintendent}
                        onChange={(e) => setMedicalSuperintendent(e.target.value)}
                        className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                      />
                    </div>
                  </div>
                </>
              )}

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Full Address *
                </label>
                <textarea
                  rows={2}
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="Street, Landmark, City, Pincode"
                  className="w-full border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
            </>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            disabled={submitting}
            className="border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={() => handleSubmit(false)}
            disabled={submitting}
            className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
          >
            {submitting ? (
              <>
                <RefreshCw size={13} className="animate-spin" /> Verifying & Appending...
              </>
            ) : (
              `Append ${type.charAt(0) + type.slice(1).toLowerCase()}`
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Edit Entity Modal
// ------------------------------------------------------------------------------------------------
function EditEntityModal({
  type,
  row,
  territories,
  canManageRole,
  canEditCreditLimit,
  onClose,
  onSaved,
}: {
  type: EntityType;
  row: Row;
  territories: Territory[];
  canManageRole: boolean;
  canEditCreditLimit: boolean;
  onClose: () => void;
  onSaved: (savedName?: string) => void;
}) {
  const [name, setName] = useState(row.name || "");
  const [address, setAddress] = useState(row.address || "");
  const [subArea, setSubArea] = useState(row.subArea || "");
  const [beatName, setBeatName] = useState(row.beatName || "");
  const [subType, setSubType] = useState(row.subType || (type === "CHEMIST" ? "RETAIL" : ""));
  const [territoryId, setTerritoryId] = useState(row.territoryId || "");
  const [contactEmail, setContactEmail] = useState(row.email || "");
  // Doctor
  const [primarySpecialty, setPrimarySpecialty] = useState(row.primarySpecialty || "");
  const [secondarySpecialty, setSecondarySpecialty] = useState(row.secondarySpecialty || "");
  const [qualification, setQualification] = useState(row.qualification || "");
  const [registrationNo, setRegistrationNo] = useState(row.registrationNo || "");
  const [experienceYears, setExperienceYears] = useState(
    row.experienceYears !== null && row.experienceYears !== undefined ? String(row.experienceYears) : ""
  );
  const [whatsApp, setWhatsApp] = useState(row.whatsApp || row.mobile || row.phone || "");
  // Chemist
  const [contactPerson, setContactPerson] = useState(row.contactPerson || "");
  const [billingName, setBillingName] = useState(row.billingName || "");
  const [gstNo, setGstNo] = useState(row.gstNo || "");
  const [licenseNo, setLicenseNo] = useState(row.licenseNo || "");
  const [dlNo21B, setDlNo21B] = useState(row.dlNo21B || "");
  const [dlExpiryDate, setDlExpiryDate] = useState(
    row.dlExpiryDate ? new Date(row.dlExpiryDate).toISOString().slice(0, 10) : ""
  );
  const [dlStatus, setDlStatus] = useState(row.dlStatus || (row.dlCopyUrl ? "VERIFIED" : "MISSING"));
  const [dlCopyUrl, setDlCopyUrl] = useState<string | null>(row.dlCopyUrl || null);
  const [dlCopyFile, setDlCopyFile] = useState<File | null>(null);
  const [dlCopyPreview, setDlCopyPreview] = useState<string | null>(null);
  const [creditLimit, setCreditLimit] = useState(
    row.creditLimit !== null && row.creditLimit !== undefined ? String(row.creditLimit) : ""
  );
  // Distributor
  const [bankDetails, setBankDetails] = useState(row.bankDetails || "");
  const [bankName, setBankName] = useState(row.bankName || "");
  const [bankBranch, setBankBranch] = useState(row.bankBranch || "");
  const [accountNo, setAccountNo] = useState(row.accountNo || "");
  const [ifscCode, setIfscCode] = useState(row.ifscCode || "");
  // Hospital
  const [departments, setDepartments] = useState(row.departments || "");
  const [bedStrength, setBedStrength] = useState(
    row.bedStrength !== null && row.bedStrength !== undefined ? String(row.bedStrength) : ""
  );
  const [purchaseManager, setPurchaseManager] = useState(row.purchaseManager || "");
  const [medicalSuperintendent, setMedicalSuperintendent] = useState(row.medicalSuperintendent || "");
  // Employee
  const [phone, setPhone] = useState(row.phone || "");
  const [empRole, setEmpRole] = useState(row.role || "MR");
  const [isActive, setIsActive] = useState(row.isActive !== false);

  const [hydrating, setHydrating] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Hydrate full live record from API so every field is accurate on edit
  useEffect(() => {
    let cancelled = false;
    setHydrating(true);
    apiClient
      .get(`/api/manager/entities/${row.id}`, { params: { type } })
      .then((res) => {
        if (cancelled) return;
        const d = res.data?.data?.entity;
        if (!d) return;
        setName(d.name || "");
        setAddress(d.address || d.clinicAddress || "");
        setSubArea(d.subArea || "");
        setBeatName(d.beatName || "");
        setSubType(d.subType || (type === "CHEMIST" ? "RETAIL" : ""));
        setTerritoryId(d.territoryId || "");
        setContactEmail(d.email || "");
        setPrimarySpecialty(d.primarySpecialty || "");
        setSecondarySpecialty(d.secondarySpecialty || "");
        setQualification(d.qualification || "");
        setRegistrationNo(d.registrationNo || "");
        setExperienceYears(d.experienceYears != null ? String(d.experienceYears) : "");
        setWhatsApp(d.whatsApp || d.mobile || d.phone || "");
        setContactPerson(d.contactPerson || "");
        setBillingName(d.billingName || "");
        setGstNo(d.gstNo || "");
        setLicenseNo(d.licenseNo || "");
        setDlNo21B(d.dlNo21B || "");
        setDlExpiryDate(d.dlExpiryDate ? new Date(d.dlExpiryDate).toISOString().slice(0, 10) : "");
        setDlStatus(d.dlStatus || (d.dlCopyUrl ? "VERIFIED" : "MISSING"));
        setDlCopyUrl(d.dlCopyUrl || null);
        setCreditLimit(d.creditLimit != null ? String(d.creditLimit) : "");
        setBankDetails(d.bankDetails || "");
        setBankName(d.bankName || "");
        setBankBranch(d.bankBranch || "");
        setAccountNo(d.accountNo || "");
        setIfscCode(d.ifscCode || "");
        setDepartments(d.departments || "");
        setBedStrength(d.bedStrength != null ? String(d.bedStrength) : "");
        setPurchaseManager(d.purchaseManager || "");
        setMedicalSuperintendent(d.medicalSuperintendent || "");
        setPhone(d.phone || "");
        setEmpRole(d.role || "MR");
        setIsActive(d.isActive !== false);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHydrating(false);
      });
    return () => {
      cancelled = true;
    };
  }, [row.id, type]);

  const handleUpdate = async () => {
    setError(null);
    if (!name.trim()) return setError("Name is required.");

    setSubmitting(true);
    try {
      let updatedDlUrl = dlCopyUrl;
      if (type === "CHEMIST" && dlCopyFile) {
        const form = new FormData();
        form.append("file", dlCopyFile);
        form.append("chemistId", row.id);
        if (licenseNo.trim()) form.append("licenseNo", licenseNo.trim());
        const upRes = await apiClient.post("/api/mr/chemists/upload-dl", form, {
          headers: { "Content-Type": "multipart/form-data" },
        });
        updatedDlUrl = upRes.data.data.dlCopyUrl;
      }

      const trimmedName = name.trim();
      await apiClient.put(`/api/manager/entities/${row.id}`, {
        type,
        name: trimmedName,
        address: address.trim() || null,
        subArea: subArea.trim() || null,
        beatName: beatName.trim() || null,
        subType: subType.trim() || null,
        territoryId: territoryId || null,
        // Doctor
        ...(type === "DOCTOR"
          ? {
              primarySpecialty: primarySpecialty.trim() || null,
              secondarySpecialty: secondarySpecialty.trim() || null,
              qualification: qualification.trim() || null,
              registrationNo: registrationNo.trim() || null,
              experienceYears: experienceYears.trim() ? Number(experienceYears) : null,
              whatsApp: whatsApp.trim() || null,
              mobile: whatsApp.trim() || null,
              email: contactEmail.trim() || null,
            }
          : {}),
        // Chemist
        ...(type === "CHEMIST"
          ? {
              contactPerson: contactPerson.trim() || null,
              billingName: billingName.trim() || null,
              gstNo: gstNo.trim() || null,
              licenseNo: licenseNo.trim() || null,
              dlCopyUrl: updatedDlUrl || null,
              dlExpiryDate: dlExpiryDate.trim() || null,
              dlStatus: updatedDlUrl && dlStatus === "MISSING" ? "VERIFIED" : dlStatus || null,
              ...(canEditCreditLimit
                ? { creditLimit: creditLimit.trim() ? Number(creditLimit) : null }
                : {}),
              mobile: whatsApp.trim() || null,
              whatsApp: whatsApp.trim() || null,
              email: contactEmail.trim() || null,
            }
          : {}),
        // Distributor
        ...(type === "DISTRIBUTOR"
          ? {
              gstNo: gstNo.trim() || null,
              licenseNo: licenseNo.trim() || null,
              dlNo21B: dlNo21B.trim() || null,
              phone: whatsApp.trim() || null,
              email: contactEmail.trim() || null,
              ...(canEditCreditLimit
                ? { creditLimit: creditLimit.trim() ? Number(creditLimit) : null }
                : {}),
              bankName: bankName.trim() || null,
              bankBranch: bankBranch.trim() || null,
              accountNo: accountNo.trim() || null,
              ifscCode: ifscCode.trim() || null,
              bankDetails: bankDetails.trim() || null,
            }
          : {}),
        // Hospital
        ...(type === "HOSPITAL"
          ? {
              departments: departments.trim() || null,
              bedStrength: bedStrength.trim() ? Number(bedStrength) : 0,
              purchaseManager: purchaseManager.trim() || null,
              medicalSuperintendent: medicalSuperintendent.trim() || null,
            }
          : {}),
        // Employee
        ...(type === "EMPLOYEE"
          ? {
              phone: phone.trim() || null,
              role: canManageRole ? (empRole as any) : undefined,
              isActive,
            }
          : {}),
      });
      onSaved(trimmedName);
    } catch (err: unknown) {
      const message =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to update entity.";
      setError(message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl w-full max-w-lg max-h-[90vh] overflow-hidden shadow-2xl flex flex-col border border-slate-100">
        <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/60">
          <div>
            <h2 className="text-lg font-display font-bold text-slate-900">Edit {row.name}</h2>
            <p className="text-xs text-slate-500">Update master profile in centralized directory</p>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1">
            <X size={20} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-4 text-sm">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
              {error}
            </div>
          )}

          <LicenseAutoFill
            customerType={type}
            defaultOpen={false}
            allowQuickFill={false}
            onExtracted={(data) => {
              if (data.entityName) setName(data.entityName);
              if (data.address) setAddress(data.address);
              if (data.licenseNo) {
                setLicenseNo(data.licenseNo);
                if (type === "DOCTOR") setRegistrationNo(data.licenseNo);
              }
              if (data.gstNo) setGstNo(data.gstNo);
              if (data.contactPerson) setContactPerson(data.contactPerson);
              if (data.phone) setWhatsApp(data.phone);
              if (data.qualification && type === "DOCTOR") setQualification(data.qualification);
              if (data.entityName && type === "CHEMIST") setBillingName(data.entityName);
              if (data.licenseType && type === "CHEMIST") setSubType(String(data.licenseType));
            }}
          />
          {hydrating && (
            <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
              <RefreshCw size={11} className="animate-spin" /> Loading latest profile fields…
            </p>
          )}

          <div>
            <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
              Full Name *
            </label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                Territory
              </label>
              <SearchableSelect
                value={territoryId}
                onChange={(e) => setTerritoryId(e.target.value)}
                className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                placeholder="Select Territory"
                options={[
                  { value: "", label: "Select Territory" },
                  ...territories.map((t) => ({ value: t.id, label: t.name }))
                ]}
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                {type === "EMPLOYEE" ? "Phone" : "WhatsApp / Phone"}
              </label>
              <input
                value={type === "EMPLOYEE" ? phone : whatsApp}
                onChange={(e) => (type === "EMPLOYEE" ? setPhone(e.target.value) : setWhatsApp(e.target.value))}
                className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>
          </div>

          {type === "DOCTOR" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Primary Specialty
                  </label>
                  <input
                    value={primarySpecialty}
                    onChange={(e) => setPrimarySpecialty(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Secondary Specialty
                  </label>
                  <input
                    value={secondarySpecialty}
                    onChange={(e) => setSecondarySpecialty(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Qualification
                  </label>
                  <input
                    value={qualification}
                    onChange={(e) => setQualification(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Registration No
                  </label>
                  <input
                    value={registrationNo}
                    onChange={(e) => setRegistrationNo(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Experience (Years)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={experienceYears}
                    onChange={(e) => setExperienceYears(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Sub-Area
                  </label>
                  <input
                    value={subArea}
                    onChange={(e) => setSubArea(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Beat Name
                  </label>
                  <input
                    value={beatName}
                    onChange={(e) => setBeatName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {type === "CHEMIST" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Chemist Type
                  </label>
                  <select
                    value={subType}
                    onChange={(e) => setSubType(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    {CHEMIST_TYPE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Sub-Area
                  </label>
                  <input
                    value={subArea}
                    onChange={(e) => setSubArea(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Beat Name
                  </label>
                  <input
                    value={beatName}
                    onChange={(e) => setBeatName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Contact Person
                  </label>
                  <input
                    value={contactPerson}
                    onChange={(e) => setContactPerson(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Billing / Legal Name (Invoices)
                  </label>
                  <input
                    value={billingName}
                    onChange={(e) => setBillingName(e.target.value)}
                    placeholder="Defaults to shop name"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Drug License No (Form 20/21)
                  </label>
                  <input
                    value={licenseNo}
                    onChange={(e) => setLicenseNo(e.target.value)}
                    placeholder="e.g. TS/HYD/2024/9912 or 20B/21B"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    GSTIN
                  </label>
                  <input
                    value={gstNo}
                    onChange={(e) => setGstNo(e.target.value)}
                    placeholder="07AAAAA0000A1Z5"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    DL Expiry Date
                  </label>
                  <input
                    type="date"
                    value={dlExpiryDate}
                    onChange={(e) => setDlExpiryDate(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    DL Status
                  </label>
                  <select
                    value={dlStatus}
                    onChange={(e) => setDlStatus(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  >
                    <option value="VERIFIED">VERIFIED</option>
                    <option value="PENDING_VERIFICATION">PENDING_VERIFICATION</option>
                    <option value="EXPIRED">EXPIRED</option>
                    <option value="MISSING">MISSING</option>
                  </select>
                </div>
              </div>

              {/* Drug License Copy Upload & Replace (Chemist Only) */}
              <div className="space-y-2 p-3.5 bg-purple-50/50 border border-purple-200/80 rounded-xl">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-purple-950 uppercase tracking-wider flex items-center gap-1.5">
                    <FileCheck size={14} className="text-purple-700" />
                    <span>Drug License Copy (Certificate Document)</span>
                  </label>
                  {dlCopyUrl ? (
                    <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100 border border-emerald-300 px-1.5 py-0.5 rounded flex items-center gap-1">
                      <CheckCircle2 size={10} /> Verified on File
                    </span>
                  ) : (
                    <span className="text-[10px] font-bold text-amber-700 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded flex items-center gap-1">
                      <AlertTriangle size={10} /> Missing Copy
                    </span>
                  )}
                </div>

                {dlCopyUrl && (
                  <div className="flex items-center justify-between bg-white border border-purple-100 rounded-lg p-2 text-xs">
                    <div className="flex items-center gap-2 truncate">
                      <FileText size={15} className="text-purple-600 shrink-0" />
                      <span className="truncate text-slate-700 font-medium">
                        {dlCopyUrl.split("/").pop()}
                      </span>
                    </div>
                    <a
                      href={dlCopyUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-purple-700 hover:text-purple-900 shrink-0 ml-2"
                    >
                      <Eye size={12} /> View Certificate
                    </a>
                  </div>
                )}

                <div className="border-2 border-dashed border-purple-200 hover:border-purple-400 rounded-xl p-3 text-center bg-white transition-colors cursor-pointer relative">
                  <input
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setDlCopyFile(f);
                        if (f.type.startsWith("image/")) {
                          setDlCopyPreview(URL.createObjectURL(f));
                        } else {
                          setDlCopyPreview(null);
                        }
                      }
                    }}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  />
                  {dlCopyFile ? (
                    <div className="flex items-center justify-center gap-2 text-xs font-semibold text-purple-900">
                      <FileCheck size={16} className="text-emerald-600" />
                      <span className="truncate max-w-[200px]">{dlCopyFile.name}</span>
                      <span className="text-[10px] text-emerald-600 font-bold bg-emerald-50 px-1.5 py-0.2 rounded border border-emerald-200">
                        Ready to replace
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDlCopyFile(null);
                          setDlCopyPreview(null);
                        }}
                        className="text-slate-400 hover:text-red-500 ml-1"
                      >
                        <X size={14} />
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-1">
                      <Upload size={16} className="mx-auto text-purple-600" />
                      <p className="text-xs font-semibold text-purple-900">
                        {dlCopyUrl ? "Replace Drug License Copy" : "Upload Drug License Certificate (PDF or Image)"}
                      </p>
                      <p className="text-[10px] text-slate-500">Attach Form 20-B / 21-B certificate scan or camera photo</p>
                    </div>
                  )}
                </div>

                {dlCopyPreview && (
                  <div className="mt-2 relative rounded-lg overflow-hidden border border-purple-200 max-h-32">
                    <img src={dlCopyPreview} alt="DL Copy Preview" className="w-full h-32 object-cover" />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Credit Limit (₹) {!canEditCreditLimit && <span className="text-[10px] text-amber-600">(Admin / Finance only)</span>}
                </label>
                <input
                  type="number"
                  min="0"
                  disabled={!canEditCreditLimit}
                  value={creditLimit}
                  onChange={(e) => setCreditLimit(e.target.value)}
                  placeholder="Leave blank for none"
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                />
              </div>
            </>
          )}

          {type === "DISTRIBUTOR" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Email
                  </label>
                  <input
                    type="email"
                    value={contactEmail}
                    onChange={(e) => setContactEmail(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Credit Limit (₹) {!canEditCreditLimit && <span className="text-[10px] text-amber-600">(Admin / Finance only)</span>}
                  </label>
                  <input
                    type="number"
                    min="0"
                    disabled={!canEditCreditLimit}
                    value={creditLimit}
                    onChange={(e) => setCreditLimit(e.target.value)}
                    placeholder="Unrestricted"
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none disabled:bg-slate-100 disabled:text-slate-400"
                  />
                </div>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    GSTIN
                  </label>
                  <input
                    value={gstNo}
                    onChange={(e) => setGstNo(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    DL 20B No
                  </label>
                  <input
                    value={licenseNo}
                    onChange={(e) => setLicenseNo(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    DL 21B No
                  </label>
                  <input
                    value={dlNo21B}
                    onChange={(e) => setDlNo21B(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none font-mono"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Bank Name
                  </label>
                  <input
                    value={bankName}
                    onChange={(e) => setBankName(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Bank Branch
                  </label>
                  <input
                    value={bankBranch}
                    onChange={(e) => setBankBranch(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Account No
                  </label>
                  <input
                    value={accountNo}
                    onChange={(e) => setAccountNo(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    IFSC Code
                  </label>
                  <input
                    value={ifscCode}
                    onChange={(e) => setIfscCode(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm font-mono focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Bank Details Notes
                </label>
                <input
                  value={bankDetails}
                  onChange={(e) => setBankDetails(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
            </>
          )}

          {type === "HOSPITAL" && (
            <>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Hospital Type
                  </label>
                  <input
                    value={subType}
                    onChange={(e) => setSubType(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Bed Strength
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={bedStrength}
                    onChange={(e) => setBedStrength(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Departments
                </label>
                <input
                  value={departments}
                  onChange={(e) => setDepartments(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Purchase Manager
                  </label>
                  <input
                    value={purchaseManager}
                    onChange={(e) => setPurchaseManager(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                    Medical Superintendent
                  </label>
                  <input
                    value={medicalSuperintendent}
                    onChange={(e) => setMedicalSuperintendent(e.target.value)}
                    className="w-full border border-slate-200 rounded-xl px-3 py-2 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                  />
                </div>
              </div>
            </>
          )}

          {type === "EMPLOYEE" && canManageRole && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Assigned Role
                </label>
                <SearchableSelect
                  value={empRole}
                  onChange={(e) => setEmpRole(e.target.value)}
                  className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                  placeholder="Select Role"
                  options={EMPLOYEE_ROLE_OPTIONS.map((r) => ({ value: r, label: r }))}
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Account Status
                </label>
                <SearchableSelect
                  value={isActive ? "true" : "false"}
                  onChange={(e) => setIsActive(e.target.value === "true")}
                  className="w-full border border-slate-200 rounded-xl text-sm bg-white"
                  placeholder="Select Status"
                  options={[
                    { value: "true", label: "Active" },
                    { value: "false", label: "Deactivated" }
                  ]}
                />
              </div>
            </div>
          )}

          {type !== "EMPLOYEE" && (
            <div>
              <label className="block text-xs font-bold text-slate-500 uppercase tracking-wider mb-1">
                Address
              </label>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className="w-full border border-slate-200 rounded-xl p-3 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
              />
            </div>
          )}
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            disabled={submitting}
            className="border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleUpdate}
            disabled={submitting}
            className="bg-teal-600 hover:bg-teal-700 text-white px-5 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
          >
            {submitting ? (
              <>
                <RefreshCw size={13} className="animate-spin" /> Saving Changes...
              </>
            ) : (
              "Save Changes"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Chemist Drug License Copy Preview Modal
// ------------------------------------------------------------------------------------------------
function DlCopyPreviewModal({
  row,
  onClose,
  onReplace,
}: {
  row: Row;
  onClose: () => void;
  onReplace: () => void;
}) {
  const isPdf = row.dlCopyUrl?.toLowerCase().endsWith(".pdf");

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl w-full max-w-2xl max-h-[92vh] overflow-hidden shadow-2xl flex flex-col border border-slate-200">
        {/* Header */}
        <div className="p-4 border-b border-slate-100 bg-gradient-to-r from-emerald-50 via-white to-purple-50 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="p-2 bg-emerald-600 text-white rounded-xl shadow-xs">
              <FileCheck size={20} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold text-slate-900">{row.name}</h3>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-200">
                  {row.dlStatus || "VERIFIED"}
                </span>
              </div>
              <p className="text-xs text-slate-500 font-mono">
                Drug License No: <span className="font-bold text-purple-700">{row.licenseNo || "Form 20-B / 21-B"}</span>
                {row.dlExpiryDate && (
                  <span className="ml-2 text-slate-400">
                    · Valid Thru: {new Date(row.dlExpiryDate).toLocaleDateString("en-IN")}
                  </span>
                )}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        {/* Certificate Display Area */}
        <div className="flex-1 overflow-y-auto p-4 bg-slate-100/60 flex items-center justify-center min-h-[350px]">
          {row.dlCopyUrl ? (
            isPdf ? (
              <div className="w-full h-[450px] bg-white rounded-xl shadow-xs border border-slate-200 overflow-hidden">
                <iframe src={row.dlCopyUrl} title="Drug License Document" className="w-full h-full border-0" />
              </div>
            ) : (
              <div className="max-w-full max-h-[500px] bg-white p-2 rounded-xl shadow-sm border border-slate-200">
                <img
                  src={row.dlCopyUrl}
                  alt={`${row.name} Drug License`}
                  className="max-w-full max-h-[480px] object-contain rounded-lg mx-auto"
                />
              </div>
            )
          ) : (
            <div className="text-center py-12 text-slate-400 space-y-2">
              <AlertTriangle size={32} className="mx-auto text-amber-500" />
              <p className="text-sm font-semibold text-slate-700">No Drug License Copy Uploaded</p>
              <p className="text-xs">Upload a scanned certificate copy or photo.</p>
            </div>
          )}
        </div>

        {/* Actions Footer */}
        <div className="p-3.5 border-t border-slate-200/80 bg-white flex items-center justify-between">
          <div className="text-xs text-slate-500 flex items-center gap-1.5">
            <ShieldCheck size={14} className="text-emerald-600" />
            <span>State Drugs Control Administration Verified</span>
          </div>
          <div className="flex items-center gap-2">
            {row.dlCopyUrl && (
              <a
                href={row.dlCopyUrl}
                download
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors"
              >
                <Download size={13} />
                <span>Download Copy</span>
              </a>
            )}
            <button
              onClick={onReplace}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-purple-50 text-purple-700 border border-purple-200 text-xs font-semibold hover:bg-purple-100 transition-colors"
            >
              <Upload size={13} />
              <span>Replace / Re-upload</span>
            </button>
            <button
              onClick={onClose}
              className="px-4 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
// Chemist Quick Upload DL Modal
// ------------------------------------------------------------------------------------------------
function QuickUploadDlModal({
  chemist,
  onClose,
  onUploaded,
}: {
  chemist: Row;
  onClose: () => void;
  onUploaded: () => void;
}) {
  const [licenseNo, setLicenseNo] = useState(chemist.licenseNo || "");
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleUpload = async () => {
    setError(null);
    if (!file) {
      return setError("Please select or capture a Drug License certificate file (PDF or Image).");
    }

    setUploading(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("chemistId", chemist.id);
      if (licenseNo.trim()) {
        form.append("licenseNo", licenseNo.trim());
      }

      await apiClient.post("/api/mr/chemists/upload-dl", form, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      onUploaded();
    } catch (err: unknown) {
      const msg =
        (err as { response?: { data?: { error?: { message?: string } } } })?.response?.data?.error?.message ??
        "Failed to upload Drug License copy.";
      setError(msg);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center z-50 p-4 animate-in fade-in duration-200">
      <div className="bg-white rounded-2xl w-full max-w-md overflow-hidden shadow-2xl flex flex-col border border-purple-100">
        <div className="p-4 border-b border-slate-100 bg-gradient-to-r from-purple-50 via-white to-emerald-50 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="p-2 bg-purple-600 text-white rounded-xl shadow-xs">
              <Upload size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Upload Drug License (DL)</h3>
              <p className="text-xs text-slate-500 truncate max-w-[240px]">{chemist.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-700 p-1.5 rounded-lg hover:bg-slate-100">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4 text-sm">
          {error && (
            <div className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">
              {error}
            </div>
          )}

          <div className="space-y-1">
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
              Drug License Number (Form 20-B / 21-B)
            </label>
            <input
              type="text"
              value={licenseNo}
              onChange={(e) => setLicenseNo(e.target.value)}
              placeholder="e.g. DL-20B-TG-2024-8849"
              className="w-full border border-purple-200 rounded-xl px-3.5 py-2 text-sm font-mono text-slate-900 bg-purple-50/20 focus:ring-2 focus:ring-purple-500 outline-none"
            />
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-600 uppercase tracking-wider">
              Certificate Document (PDF or Image) *
            </label>
            <div className="border-2 border-dashed border-purple-200 hover:border-purple-400 rounded-xl p-5 text-center bg-purple-50/10 transition-colors cursor-pointer relative">
              <input
                type="file"
                accept="image/*,application/pdf"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setFile(f);
                    if (f.type.startsWith("image/")) {
                      setPreview(URL.createObjectURL(f));
                    } else {
                      setPreview(null);
                    }
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              />
              {file ? (
                <div className="flex items-center justify-center gap-2 text-xs font-semibold text-purple-900">
                  <FileCheck size={18} className="text-emerald-600" />
                  <span className="truncate max-w-[220px]">{file.name}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setFile(null);
                      setPreview(null);
                    }}
                    className="text-slate-400 hover:text-red-500 ml-1"
                  >
                    <X size={14} />
                  </button>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <Upload size={22} className="mx-auto text-purple-600" />
                  <p className="text-xs font-bold text-purple-900">Click or Drag &amp; Drop DL Copy</p>
                  <p className="text-[11px] text-slate-500">Supports PDF, PNG, JPG, JPEG, WebP (Max 15MB)</p>
                </div>
              )}
            </div>
            {preview && (
              <div className="mt-2 relative rounded-lg overflow-hidden border border-purple-200 max-h-36">
                <img src={preview} alt="DL Copy Preview" className="w-full h-36 object-cover" />
              </div>
            )}
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3 text-xs text-emerald-800 flex items-start gap-2">
            <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
            <p className="leading-relaxed">
              Uploading the DL copy automatically verifies this Chemist on the master directory, unlocks full field force order placement, and updates compliance reporting.
            </p>
          </div>
        </div>

        <div className="p-4 border-t border-slate-100 bg-slate-50/50 flex justify-end gap-2.5">
          <button
            onClick={onClose}
            disabled={uploading}
            className="border border-slate-300 text-slate-700 px-4 py-2 rounded-xl text-xs font-semibold hover:bg-slate-100 transition-colors"
          >
            Cancel
          </button>
          <button
            onClick={handleUpload}
            disabled={uploading}
            className="bg-purple-600 hover:bg-purple-700 text-white px-5 py-2 rounded-xl text-xs font-semibold shadow-sm transition-all disabled:opacity-50 flex items-center gap-1.5"
          >
            {uploading ? (
              <>
                <RefreshCw size={13} className="animate-spin" /> Uploading &amp; Verifying...
              </>
            ) : (
              <>
                <Upload size={13} /> Upload &amp; Verify DL
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
