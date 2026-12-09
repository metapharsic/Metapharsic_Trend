"use client";

import React, { useEffect, useState } from "react";
import { X, MapPin, Stethoscope, Store, Clock, Camera, FileText, Phone } from "lucide-react";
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
  doctor: { id: string; fullName: string; clinicAddress: string | null; mobile?: string | null; whatsApp?: string | null } | null;
  chemist: { id: string; name: string; address: string | null; mobile?: string | null; licenseNo?: string | null } | null;
  lead: unknown | null;
  samples?: { id: string; quantity: number; product: { id: string; name: string } }[];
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

export function VisitDetailModal({ visitId, onClose }: { visitId: string; onClose: () => void }) {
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
        <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100 sticky top-0 bg-white rounded-t-2xl">
          <h3 className="text-sm font-bold text-slate-900">Call Details</h3>
          <button onClick={onClose} className="text-slate-400 hover:text-slate-600">
            <X size={18} />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {loading && <p className="text-sm text-slate-400 text-center py-8">Loading...</p>}
          {error && <p className="text-sm text-red-500 text-center py-8">{error}</p>}

          {visit && (
            <>
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 flex items-center justify-center flex-shrink-0">
                  {visit.doctor ? <Stethoscope size={18} className="text-emerald-600" /> : <Store size={18} className="text-emerald-600" />}
                </div>
                <div>
                  <p className="font-bold text-slate-900 text-sm">{visit.doctor?.fullName ?? visit.chemist?.name ?? "Unknown"}</p>
                  <p className="text-xs text-slate-500 mt-0.5">{visit.doctor?.clinicAddress ?? visit.chemist?.address ?? "—"}</p>
                  {(visit.doctor?.mobile || visit.doctor?.whatsApp || visit.chemist?.mobile) && (
                    <p className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                      <Phone size={11} className="text-emerald-600" />
                      <span>{visit.doctor?.mobile || visit.doctor?.whatsApp || visit.chemist?.mobile}</span>
                    </p>
                  )}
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
