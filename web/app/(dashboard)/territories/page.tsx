"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  Map as MapIcon,
  Users,
  Building2,
  MapPin,
  ChevronRight,
  MoreVertical,
  Plus,
  X,
  UserCheck,
  Edit2,
  Trash2,
  Scale,
} from "lucide-react";
import { apiClient } from "@/lib/api-client";
import { SearchableSelect } from "@/components/searchable-select";

interface Employee {
  id: string;
  firstName: string;
  lastName: string;
  user: { role: string };
}

interface Territory {
  id: string;
  name: string;
  region: string;
  zone: string;
  employeeId: string | null;
  employee?: any;
  employees?: Employee[];
  doctors?: { id: string; fullName: string }[];
  chemists?: { id: string; name: string }[];
  distributors?: { id: string; name: string }[];
}

interface Node {
  id: string;
  name: string;
  type: "ZONE" | "REGION" | "TERRITORY";
  manager?: string;
  children?: Node[];
}

export default function TerritoriesDashboard() {
  const [territories, setTerritories] = useState<Territory[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [loading, setLoading] = useState(true);

  // Modals state
  const [showNewNodeModal, setShowNewNodeModal] = useState(false);
  const [showAssignModal, setShowAssignModal] = useState(false);
  const [showEditModal, setShowEditModal] = useState(false);
  const [activeTerritory, setActiveTerritory] = useState<Territory | null>(null);
  const [role, setRole] = useState<string | null>(null);

  // Form states
  const [newName, setNewName] = useState("");
  const [newZone, setNewZone] = useState("");
  const [newEmployeeId, setNewEmployeeId] = useState("");
  const [assignEmployeeIds, setAssignEmployeeIds] = useState<string[]>([]);
  const [editName, setEditName] = useState("");
  const [editZone, setEditZone] = useState("");
  const [editError, setEditError] = useState<string | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "ASSIGNED" | "VACANT" | "NO_DIST" | "WITH_DIST">("ALL");

  useEffect(() => {
    const token = localStorage.getItem("accessToken");
    if (token) {
      try {
        setRole(JSON.parse(atob(token.split(".")[1])).role);
      } catch (e) {
        console.error("Failed to decode token");
      }
    }
  }, []);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadData = () => {
    setLoading(true);
    apiClient
      .get("/api/manager/territories")
      .then((res) => {
        setTerritories(res.data.data.territories || []);
        setEmployees(res.data.data.employees || []);
      })
      .catch((err) => console.error("Failed to load territories:", err))
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateNode = async () => {
    setError(null);
    const trimmed = newName.trim();
    if (!trimmed) return setError("Territory name is required");

    setSubmitting(true);
    try {
      await apiClient.post("/api/manager/territories", {
        name: trimmed,
        // Keep territory strictly standalone; never merge into a shared region.
        region: trimmed,
        zone: newZone.trim() || "Standalone",
        employeeId: newEmployeeId || null,
      });
      setShowNewNodeModal(false);
      setNewName("");
      setNewZone("");
      setNewEmployeeId("");
      loadData();
    } catch (err: any) {
      setError(err?.response?.data?.error?.message || "Failed to create territory");
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignMR = async () => {
    if (!activeTerritory) return;
    setSubmitting(true);
    try {
      await apiClient.put("/api/manager/territories", {
        territoryId: activeTerritory.id,
        employeeIds: assignEmployeeIds,
        employeeId: assignEmployeeIds[0] ?? null,
      });
      setShowAssignModal(false);
      setActiveTerritory(null);
      setAssignEmployeeIds([]);
      loadData();
    } catch (err: any) {
      alert(err?.response?.data?.error?.message || "Failed to assign representative");
    } finally {
      setSubmitting(false);
    }
  };

  const openEdit = (t: Territory) => {
    setActiveTerritory(t);
    setEditName(t.name);
    setEditZone(t.zone);
    setEditError(null);
    setShowEditModal(true);
  };

  const handleEditSave = async () => {
    if (!activeTerritory) return;
    setEditError(null);
    const trimmed = editName.trim();
    if (!trimmed) return setEditError("Territory name is required");

    setSubmitting(true);
    try {
      await apiClient.put(`/api/manager/territories/${activeTerritory.id}`, {
        name: trimmed,
        // Keep territory standalone; never merge into any region.
        region: trimmed,
        zone: editZone.trim() || "Standalone",
      });
      setShowEditModal(false);
      setActiveTerritory(null);
      loadData();
    } catch (err: any) {
      setEditError(err?.response?.data?.error?.message || "Failed to update territory");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (t: Territory) => {
    if (!confirm(`Delete territory "${t.name}"? This cannot be undone.`)) return;
    try {
      await apiClient.delete(`/api/manager/territories/${t.id}`);
      loadData();
    } catch (err: any) {
      alert(err?.response?.data?.error?.message || "Failed to delete territory");
    }
  };

  const mrEmployees = employees.filter((e) => e.user.role === "MR");

  const getAssignedCount = (t: Territory) => {
    const ids = new Set<string>();
    if (t.employee?.id) ids.add(t.employee.id);
    for (const emp of t.employees ?? []) if (emp?.id) ids.add(emp.id);
    return ids.size;
  };
  const assignedCount = territories.filter((t) => getAssignedCount(t) > 0).length;
  const zeroDistCount = territories.filter((t) => (t.distributors?.length ?? 0) === 0).length;
  const filteredTerritories = territories.filter((t) => {
    const q = searchTerm.trim().toLowerCase();
    if (q && !t.name.toLowerCase().includes(q) && !t.zone.toLowerCase().includes(q)) return false;
    const reps = getAssignedCount(t);
    const dists = t.distributors?.length ?? 0;
    if (statusFilter === "ASSIGNED" && reps === 0) return false;
    if (statusFilter === "VACANT" && reps > 0) return false;
    if (statusFilter === "NO_DIST" && dists > 0) return false;
    if (statusFilter === "WITH_DIST" && dists === 0) return false;
    return true;
  });

  if (loading) {
    return (
      <div className="flex justify-center items-center py-24">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-blue-600" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white rounded-2xl p-6 shadow-sm border border-blue-100 flex justify-between items-center bg-gradient-to-r from-blue-50 to-white">
        <div>
          <h1 className="text-2xl font-display font-bold text-slate-900">Territories Management</h1>
          <p className="text-sm text-slate-500 mt-1">Standalone territories — no regional merging, each area tracked independently</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {role === "ADMIN" && (
            <Link
              href="/pcd?sub=AGREEMENTS"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold transition-colors"
            >
              <Scale size={14} /> PCD Monopoly Territory Locks
            </Link>
          )}
          <button
            onClick={() => setShowNewNodeModal(true)}
            className="bg-blue-600 text-white px-4 py-2 rounded-xl text-sm font-semibold hover:bg-blue-700 shadow-sm transition-colors flex items-center gap-2 cursor-pointer"
          >
            <Plus size={16} /> New Node
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard icon={MapPin} label="Standalone Territories" value={territories.length} />
        <StatCard icon={Users} label="Assigned Territories" value={assignedCount} />
        <StatCard icon={Building2} label="0 Distributor Mapped" value={zeroDistCount} />
      </div>

      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
          <h2 className="text-base font-bold text-slate-800">Standalone Territory Directory ({filteredTerritories.length})</h2>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search territory name..."
              className="border border-slate-200 rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="border border-slate-200 rounded-lg px-2.5 py-1.5 text-xs font-semibold text-slate-700 bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="ALL">All ({territories.length})</option>
              <option value="ASSIGNED">Assigned ({assignedCount})</option>
              <option value="VACANT">Vacant ({territories.length - assignedCount})</option>
              <option value="NO_DIST">0 Distributors ({zeroDistCount})</option>
              <option value="WITH_DIST">With Distributor ({territories.length - zeroDistCount})</option>
            </select>
          </div>
        </div>
        <div className="space-y-3">
          {filteredTerritories.length === 0 ? (
            <p className="text-slate-400 text-center py-10 text-sm">No matching territories found.</p>
          ) : (
            filteredTerritories.map((t) => {
              const repMap = new Map<string, { id: string; firstName: string; lastName: string; role?: string }>();
              if (t.employee) {
                repMap.set(t.employee.id, {
                  id: t.employee.id,
                  firstName: t.employee.firstName,
                  lastName: t.employee.lastName,
                  role: t.employee.user?.role || "MR",
                });
              }
              for (const emp of t.employees ?? []) {
                if (emp?.id && !repMap.has(emp.id)) {
                  repMap.set(emp.id, {
                    id: emp.id,
                    firstName: emp.firstName,
                    lastName: emp.lastName,
                    role: emp.user?.role || "MR",
                  });
                }
              }
              const assignedReps = Array.from(repMap.values());
              const asmName = t.employee?.manager
                ? `${t.employee.manager.firstName} ${t.employee.manager.lastName}`.trim()
                : null;
              const drCount = t.doctors?.length ?? 0;
              const chCount = t.chemists?.length ?? 0;
              const distCount = t.distributors?.length ?? 0;

              return (
                <div key={t.id} className="border border-slate-100 rounded-xl overflow-hidden bg-white">
                  <div className="bg-slate-50/50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-slate-100 transition-colors">
                    <div className="flex items-start gap-3 min-w-0">
                      <MapPin size={18} className="text-blue-500 mt-0.5 shrink-0" />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-slate-900 text-sm">{t.name}</span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                            {drCount} Dr · {chCount} Ch
                          </span>
                          <span
                            className={`inline-flex items-center text-[11px] font-semibold px-2 py-0.5 rounded-full border ${
                              distCount === 0
                                ? "bg-amber-50 text-amber-800 border-amber-200"
                                : "bg-emerald-50 text-emerald-700 border-emerald-200"
                            }`}
                          >
                            {distCount} Dist
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Standalone Territory{t.zone && t.zone !== "Standalone" ? ` · Group: ${t.zone}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-4">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {assignedReps.length === 0 ? (
                          <span className="text-xs font-semibold text-red-500">Vacant</span>
                        ) : (
                          <>
                            {assignedReps.map((rep) => (
                              <span
                                key={rep.id}
                                className="inline-flex items-center gap-1 text-xs font-semibold px-2 py-0.5 rounded-md bg-blue-50 text-blue-800 border border-blue-100"
                              >
                                {rep.firstName} {rep.lastName} ({rep.role || "MR"})
                              </span>
                            ))}
                            {asmName && (
                              <span className="text-xs text-slate-500 font-medium">
                                ASM: {asmName}
                              </span>
                            )}
                          </>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button
                          onClick={() => {
                            setActiveTerritory(t);
                            const existingIds = Array.from(
                              new Set([
                                ...(t.employees?.map((emp) => emp.id) ?? []),
                                ...(t.employeeId ? [t.employeeId] : []),
                              ])
                            );
                            setAssignEmployeeIds(existingIds);
                            setShowAssignModal(true);
                          }}
                          title="Assign Representative"
                          className="text-blue-600 hover:text-blue-800 p-1 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                        >
                          <UserCheck size={16} />
                        </button>
                        {role === "ADMIN" && (
                          <>
                            <button
                              onClick={() => openEdit(t)}
                              title="Edit Territory"
                              className="text-slate-500 hover:text-slate-800 p-1 hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
                            >
                              <Edit2 size={15} />
                            </button>
                            <button
                              onClick={() => handleDelete(t)}
                              title="Delete Territory"
                              className="text-red-500 hover:text-red-700 p-1 hover:bg-red-50 rounded-lg transition-colors cursor-pointer"
                            >
                              <Trash2 size={15} />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>

      {/* Modal: New Territory Node */}
      {showNewNodeModal && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">Add New Territory</h2>
              <button onClick={() => setShowNewNodeModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Territory Name *</label>
              <input
                type="text"
                placeholder="e.g. South Delhi Central"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Zone / Cluster Label (Optional)</label>
              <input
                type="text"
                placeholder="Standalone (no region merge)"
                value={newZone}
                onChange={(e) => setNewZone(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[11px] text-slate-400">Saved independently — never merged into any shared region.</p>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Assign Representative (Optional)</label>
              <SearchableSelect
                value={newEmployeeId}
                onChange={(e) => setNewEmployeeId(e.target.value)}
                placeholder="Vacant (Unassigned)"
                searchPlaceholder="Search representative..."
                allowClear
              >
                <option value="">Vacant (Unassigned)</option>
                {mrEmployees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.firstName} {e.lastName}
                  </option>
                ))}
              </SearchableSelect>
            </div>

            {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}

            <button
              onClick={handleCreateNode}
              disabled={submitting}
              className="w-full bg-blue-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? "Saving..." : "Create Node"}
            </button>
          </div>
        </div>
      )}

      {/* Modal: Edit Territory */}
      {showEditModal && activeTerritory && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-md space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">Edit Territory</h2>
              <button onClick={() => setShowEditModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Territory Name *</label>
              <input
                type="text"
                value={editName}
                onChange={(e) => setEditName(e.target.value)}
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
            </div>
            <div className="space-y-1">
              <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">Zone / Cluster Label (Optional)</label>
              <input
                type="text"
                value={editZone}
                onChange={(e) => setEditZone(e.target.value)}
                placeholder="Standalone"
                className="w-full border border-slate-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p className="text-[11px] text-slate-400">Territory stays standalone and is never merged into a region.</p>
            </div>

            {editError && <p className="text-xs text-red-600 font-semibold">{editError}</p>}

            <button
              onClick={handleEditSave}
              disabled={submitting}
              className="w-full bg-blue-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      {/* Modal: Assign MR */}
      {showAssignModal && activeTerritory && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-2xl p-6 w-full max-w-sm space-y-4 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-display font-bold text-slate-900">Assign Representative</h2>
              <button onClick={() => setShowAssignModal(false)} className="text-slate-400 hover:text-slate-700 cursor-pointer">
                <X size={18} />
              </button>
            </div>

            <p className="text-xs text-slate-500">
              Assign one or more Medical Representatives to manage <strong className="text-slate-800">{activeTerritory.name}</strong>.
            </p>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-semibold text-slate-500 uppercase tracking-wider">
                  Choose Representatives ({assignEmployeeIds.length} selected)
                </label>
                {assignEmployeeIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAssignEmployeeIds([])}
                    className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                  >
                    Clear all
                  </button>
                )}
              </div>
              <div className="max-h-56 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-100">
                {mrEmployees.map((e) => {
                  const checked = assignEmployeeIds.includes(e.id);
                  return (
                    <label
                      key={e.id}
                      className={`flex items-center gap-2.5 px-3 py-2 text-sm cursor-pointer hover:bg-slate-50 ${
                        checked ? "bg-blue-50/60" : ""
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(ev) => {
                          setAssignEmployeeIds((prev) =>
                            ev.target.checked ? [...prev, e.id] : prev.filter((id) => id !== e.id)
                          );
                        }}
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span className="font-medium text-slate-800">
                        {e.firstName} {e.lastName}
                      </span>
                      <span className="ml-auto text-[10px] font-semibold uppercase text-slate-400">
                        {e.user?.role || "MR"}
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            <button
              onClick={handleAssignMR}
              disabled={submitting}
              className="w-full bg-blue-600 text-white py-2.5 rounded-xl text-sm font-semibold hover:bg-blue-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {submitting ? "Saving..." : "Save Assignment"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: any; label: string; value: number }) {
  return (
    <div className="bg-white rounded-2xl p-5 shadow-sm border border-slate-100 flex items-center gap-4">
      <div className="w-12 h-12 rounded-full bg-blue-50 flex items-center justify-center text-blue-600">
        <Icon size={24} />
      </div>
      <div>
        <p className="text-2xl font-bold text-slate-900">{value}</p>
        <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">{label}</p>
      </div>
    </div>
  );
}
