"use client";

import React, { useEffect, useState } from "react";
import { X, MapPin, Stethoscope, Store, Clock, Camera, FileText, Phone, Edit2, User, Award, Gift, ShieldAlert } from "lucide-react";
import { apiClient } from "@/lib/api-client";

interface VisitDetail {
  id: string;
  createdAt: string;
  purpose: string;
  feedback: string | null;
  latitude: number;
  longitude: number;
  locationUnavailable: boolean;
  startedAt: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endedAt: string | null;
  durationMinutes: number | null;
  boxesPlaced: number | null;
  cqsScore?: number | null;
  receptiveness?: string | null;
  followUpDate?: string | null;
  photoUrl: string | null;
  employee?: { id: string; firstName: string; lastName: string } | null;
  doctor: {
    id: string;
    fullName: string;
    clinicAddress: string | null;
    mobile?: string | null;
    whatsApp?: string | null;
    subArea?: string | null;
    beatName?: string | null;
  } | null;
  chemist: {
    id: string;
    name: string;
    address: string | null;
    mobile?: string | null;
    licenseNo?: string | null;
    dlStatus?: string | null;
    subArea?: string | null;
    beatName?: string | null;
  } | null;
  lead: { id: string; status: string; details: string | null; followUpAction?: string | null } | null;
  samples?: { id: string; quantity: number; product: { id: string; name: string; sku?: string | null; packSize?: string | null } }[];
  gifts?: { id: string; quantity: number; giftCatalog: { id: string; name: string } }[];
  competitorLogs?: { id: string; brandName: string; activityIntensity: string; notes: string | null }[];
  stockAudits?: Array<{
    id: string;
    leftoverQty: number;
    invoicedQtyToDate: number;
    previousLeftoverQty: number | null;
    notes: string | null;
    product: { id: string; name: string; sku: string; packSize: string | null };
  }>;
}

function timeStr(iso: string) {
  return new Date(iso).toLocaleString("en-IN", {
    day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: true,
  });
}

export function VisitDetailModal({
  visitId,
  onClose,
  onEdit,
}: {
  visitId: string;
  onClose: () => void;
  onEdit?: (visitId: string) => void;
}) {
  const [visit, setVisit] = useState<VisitDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    apiClient.get(`/api/mr/visits/${visitId}`)
      .then((res) => { if (!cancelled) setVisit(res.data.data.visit); })
      .catch((e) => { if (!cancelled) setError(e?.response?.data?.error?.message ?? "Failed to load call details."); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [visitId]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 px-4" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white rounded-t-2xl z-10">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-bold text-slate-900">Call Details & Audit Dossier</h3>
            {visit?.cqsScore !== null && visit?.cqsScore !== undefined && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                CQS {visit.cqsScore.toFixed(1)}/10
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {visit && onEdit && (
              <button
                type="button"
                onClick={() => onEdit(visit.id)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-slate-100 hover:bg-emerald-100 text-slate-700 hover:text-emerald-800 transition-colors cursor-pointer"
              >
                <Edit2 size={12} /> Edit
              </button>
            )}
            <button onClick={onClose} aria-label="Close call details" className="text-slate-400 hover:text-slate-600 p-1 rounded-lg hover:bg-slate-100 cursor-pointer">
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="p-5 space-y-4">
          {loading && <p className="text-sm text-slate-400 text-center py-8">Loading...</p>}
          {error && <p className="text-sm text-red-500 text-center py-8">{error}</p>}

          {visit && (
            <>
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0">
                  {visit.doctor ? <Stethoscope size={18} className="text-emerald-600" /> : <Store size={18} className="text-emerald-600" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="font-bold text-slate-900 text-sm">{visit.doctor?.fullName ?? visit.chemist?.name ?? "Unknown"}</p>
                    {visit.employee && (
                      <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-100">
                        <User size={10} /> {visit.employee.firstName} {visit.employee.lastName}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">{visit.doctor?.clinicAddress ?? visit.chemist?.address ?? "—"}</p>
                  <div className="flex flex-wrap items-center gap-2 mt-1">
                    {(visit.doctor?.mobile || visit.doctor?.whatsApp || visit.chemist?.mobile) && (
                      <span className="text-xs text-emerald-700 font-semibold flex items-center gap-1">
                        <Phone size={11} className="text-emerald-600" />
                        <span>{visit.doctor?.mobile || visit.doctor?.whatsApp || visit.chemist?.mobile}</span>
                      </span>
                    )}
                    {visit.chemist?.licenseNo && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200 inline-flex items-center gap-1">
                        <Award size={10} /> DL: {visit.chemist.licenseNo}
                      </span>
                    )}
                    {(visit.doctor?.subArea || visit.chemist?.subArea || visit.doctor?.beatName || visit.chemist?.beatName) && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700">
                        {[visit.doctor?.subArea || visit.chemist?.subArea, visit.doctor?.beatName || visit.chemist?.beatName].filter(Boolean).join(" · ")}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Clock size={13} />
                <span>{timeStr(visit.createdAt)}</span>
                {visit.durationMinutes !== null && <span>· {visit.durationMinutes} min</span>}
              </div>

              {(visit.startedAt || visit.endedAt) && (
                <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 rounded-xl p-3">
                  <div>
                    <p className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Call Started</p>
                    <p className="text-slate-700 mt-0.5">{visit.startedAt ? timeStr(visit.startedAt) : "—"}</p>
                    {visit.startLatitude !== null && visit.startLongitude !== null && (
                      <p className="text-slate-400 mt-0.5">{visit.startLatitude.toFixed(5)}, {visit.startLongitude.toFixed(5)}</p>
                    )}
                  </div>
                  <div>
                    <p className="font-bold text-slate-500 uppercase tracking-wider text-[10px]">Call Ended</p>
                    <p className="text-slate-700 mt-0.5">{visit.endedAt ? timeStr(visit.endedAt) : "—"}</p>
                    {!visit.locationUnavailable && (
                      <p className="text-slate-400 mt-0.5">{visit.latitude.toFixed(5)}, {visit.longitude.toFixed(5)}</p>
                    )}
                  </div>
                </div>
              )}

              <p className="text-xs text-slate-600"><span className="font-bold">Purpose:</span> {visit.purpose}</p>
              <div className="flex flex-wrap gap-2 text-xs">
                {visit.cqsScore !== null && visit.cqsScore !== undefined && (
                  <span className="px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold">
                    CQS: {visit.cqsScore.toFixed(1)}
                  </span>
                )}
                {visit.receptiveness && (
                  <span className="px-2 py-0.5 rounded-md bg-sky-50 border border-sky-200 text-sky-800 font-semibold">
                    Receptiveness: {visit.receptiveness}
                  </span>
                )}
                {visit.boxesPlaced !== null && (
                  <span className="px-2 py-0.5 rounded-md bg-purple-50 border border-purple-200 text-purple-800 font-semibold">
                    Boxes placed: {visit.boxesPlaced}
                  </span>
                )}
                {visit.followUpDate && (
                  <span className="px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-amber-800 font-semibold">
                    Follow-up: {new Date(visit.followUpDate).toLocaleDateString("en-IN")}
                  </span>
                )}
              </div>

              {visit.samples && visit.samples.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5">Samples Distributed</p>
                  <div className="flex flex-wrap gap-1.5">
                    {visit.samples.map((s) => (
                      <span key={s.id} className="text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-700 font-semibold">
                        {s.product.name} × {s.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {visit.stockAudits && visit.stockAudits.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-amber-700 uppercase tracking-wider mb-1.5">
                    Chemist Leftover Medicine Audit
                  </p>
                  <div className="rounded-xl border border-amber-200 overflow-hidden">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-amber-50 text-[10px] uppercase text-amber-800">
                        <tr>
                          <th className="px-3 py-1.5">Medicine</th>
                          <th className="px-3 py-1.5 text-right">Invoiced</th>
                          <th className="px-3 py-1.5 text-right">Prev</th>
                          <th className="px-3 py-1.5 text-right">Leftover</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-amber-100">
                        {visit.stockAudits.map((a) => (
                          <tr key={a.id}>
                            <td className="px-3 py-1.5 font-semibold text-slate-800">
                              {a.product.name}
                              {a.notes && (
                                <span className="block text-[10px] font-normal text-slate-500">
                                  {a.notes}
                                </span>
                              )}
                            </td>
                            <td className="px-3 py-1.5 text-right text-slate-500 tabular-nums">
                              {a.invoicedQtyToDate}
                            </td>
                            <td className="px-3 py-1.5 text-right text-slate-500 tabular-nums">
                              {a.previousLeftoverQty ?? "—"}
                            </td>
                            <td className="px-3 py-1.5 text-right font-bold text-slate-900 tabular-nums">
                              {a.leftoverQty}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {!visit.locationUnavailable && (visit.latitude !== 0 || visit.longitude !== 0) ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <MapPin size={13} className="text-emerald-600" />
                  <span>GPS Verified: {visit.latitude.toFixed(5)}, {visit.longitude.toFixed(5)}</span>
                  <a
                    href={`https://www.google.com/maps?q=${visit.latitude},${visit.longitude}`}
                    target="_blank" rel="noopener noreferrer"
                    className="text-emerald-600 hover:underline font-semibold"
                  >
                    View on map
                  </a>
                </div>
              ) : (
                <div className="flex items-center gap-2 text-xs text-amber-700 bg-amber-50 rounded-lg px-2.5 py-1.5">
                  <MapPin size={13} />
                  <span>GPS Unavailable (Manual Checkout)</span>
                </div>
              )}

              {visit.lead && (
                <div className="bg-blue-50/70 border border-blue-200 rounded-xl p-3 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-blue-800 uppercase tracking-wider text-[10px]">Commercial Lead</span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-100 text-blue-800 font-bold text-[10px]">
                      {visit.lead.status.replace(/_/g, " ")}
                    </span>
                  </div>
                  {visit.lead.details && <p className="text-slate-700">{visit.lead.details}</p>}
                  {visit.lead.followUpAction && (
                    <p className="text-[11px] text-blue-700 font-semibold">Next action: {visit.lead.followUpAction}</p>
                  )}
                </div>
              )}

              {visit.gifts && visit.gifts.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <Gift size={12} /> Promotional Inputs / Gifts
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {visit.gifts.map((g) => (
                      <span key={g.id} className="text-xs px-2 py-0.5 rounded-md bg-pink-50 border border-pink-200 text-pink-800 font-semibold">
                        {g.giftCatalog.name} × {g.quantity}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {visit.competitorLogs && visit.competitorLogs.length > 0 && (
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-1.5 flex items-center gap-1">
                    <ShieldAlert size={12} /> Competitor Activity Logged
                  </p>
                  <div className="space-y-1.5">
                    {visit.competitorLogs.map((c) => (
                      <div key={c.id} className="text-xs px-3 py-2 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-bold text-slate-800">{c.brandName}</span>
                          {c.notes && <p className="text-[11px] text-slate-500">{c.notes}</p>}
                        </div>
                        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 shrink-0">
                          {c.activityIntensity}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {visit.feedback && (
                <div className="flex gap-2 text-xs text-slate-600 bg-slate-50 rounded-xl p-3">
                  <FileText size={13} className="flex-shrink-0 mt-0.5 text-slate-400" />
                  <span>{visit.feedback}</span>
                </div>
              )}

              {visit.photoUrl && (
                <div>
                  <p className="text-xs font-bold text-slate-500 uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Camera size={12} /> Photo
                  </p>
                  <img src={visit.photoUrl} alt="Visit proof" className="rounded-xl border border-slate-200 w-full max-h-64 object-cover" />
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
