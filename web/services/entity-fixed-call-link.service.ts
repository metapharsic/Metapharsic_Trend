import { db } from "@/lib/db";
import { isValidNonPlaceholderPhone } from "./call-compliance-agents.service";

export type FixedLinkDirection = "DOCTOR_TO_CHEMIST" | "CHEMIST_TO_DOCTOR";
export type FixedLinkChangeMode = "KEEP" | "CHANGE" | "ADD";

export interface FixedChemistSummary {
  id: string;
  name: string;
  address: string;
  subArea: string | null;
  beatName: string | null;
  mobile: string | null;
  licenseNo: string | null;
  dlStatus: string | null;
}

export interface FixedDoctorSummary {
  id: string;
  fullName: string;
  primarySpecialty: string;
  clinicAddress: string;
  subArea: string | null;
  beatName: string | null;
  mobile: string | null;
  whatsApp: string | null;
  phone: string | null;
}

export interface DoctorFixedChemistLinkDTO {
  id: string;
  direction: "DOCTOR_TO_CHEMIST";
  placementType: "NEAREST_CHEMIST" | "DOCTOR_DESIGNATED_CHEMIST" | "IN_HOUSE";
  chemist: FixedChemistSummary | null;
  customChemistName: string | null;
  addedChemist: FixedChemistSummary | null;
  addedChemistName: string | null;
  changeUsed: boolean;
  changeAction: "CHANGED" | "ADDED" | null;
  canChangeOnce: boolean;
  remainingChanges: number;
  fixedAt: string;
  changedAt: string | null;
}

export interface ChemistFixedDoctorLinkDTO {
  id: string;
  direction: "CHEMIST_TO_DOCTOR";
  doctor: FixedDoctorSummary | null;
  addedDoctor: FixedDoctorSummary | null;
  changeUsed: boolean;
  changeAction: "CHANGED" | "ADDED" | null;
  canChangeOnce: boolean;
  remainingChanges: number;
  fixedAt: string;
  changedAt: string | null;
}

function cleanPhone(raw?: string | null): string | null {
  return isValidNonPlaceholderPhone(raw) ? raw!.trim() : null;
}

function mapChemist(c: any): FixedChemistSummary | null {
  if (!c) return null;
  return {
    id: c.id,
    name: c.name,
    address: c.address ?? "",
    subArea: c.subArea ?? null,
    beatName: c.beatName ?? null,
    mobile: cleanPhone(c.mobile),
    licenseNo: c.licenseNo ?? null,
    dlStatus: c.dlStatus ?? null,
  };
}

function mapDoctor(d: any): FixedDoctorSummary | null {
  if (!d) return null;
  const phone = cleanPhone(d.mobile) || cleanPhone(d.whatsApp);
  return {
    id: d.id,
    fullName: d.fullName,
    primarySpecialty: d.primarySpecialty ?? "",
    clinicAddress: d.clinicAddress ?? "",
    subArea: d.subArea ?? null,
    beatName: d.beatName ?? null,
    mobile: cleanPhone(d.mobile),
    whatsApp: cleanPhone(d.whatsApp),
    phone,
  };
}

const CHEMIST_SELECT = {
  id: true,
  name: true,
  address: true,
  subArea: true,
  beatName: true,
  mobile: true,
  licenseNo: true,
  dlStatus: true,
} as const;

const DOCTOR_SELECT = {
  id: true,
  fullName: true,
  primarySpecialty: true,
  clinicAddress: true,
  subArea: true,
  beatName: true,
  mobile: true,
  whatsApp: true,
} as const;

export type LinkValidationResult = { ok: true } | { ok: false; error: string };

export class EntityFixedCallLinkService {
  static async getDoctorFixedChemistLink(
    doctorId: string,
    customDb?: any
  ): Promise<DoctorFixedChemistLinkDTO | null> {
    const client = customDb || db;
    const row = await client.entityFixedCallLink.findUnique({
      where: {
        direction_sourceEntityId: {
          direction: "DOCTOR_TO_CHEMIST",
          sourceEntityId: doctorId,
        },
      },
      include: {
        chemist: { select: CHEMIST_SELECT },
      },
    });
    if (!row) return null;

    const addedChemistRow = row.addedChemistId
      ? await client.chemist.findUnique({ where: { id: row.addedChemistId }, select: CHEMIST_SELECT })
      : null;

    return {
      id: row.id,
      direction: "DOCTOR_TO_CHEMIST",
      placementType: (row.placementType as DoctorFixedChemistLinkDTO["placementType"]) || "NEAREST_CHEMIST",
      chemist: mapChemist(row.chemist),
      customChemistName: row.customChemistName ?? null,
      addedChemist: mapChemist(addedChemistRow),
      addedChemistName: row.addedChemistName ?? null,
      changeUsed: Boolean(row.changeUsed),
      changeAction: (row.changeAction as "CHANGED" | "ADDED" | null) ?? null,
      canChangeOnce: !row.changeUsed,
      remainingChanges: row.changeUsed ? 0 : 1,
      fixedAt: row.fixedAt instanceof Date ? row.fixedAt.toISOString() : String(row.fixedAt),
      changedAt: row.changedAt
        ? row.changedAt instanceof Date
          ? row.changedAt.toISOString()
          : String(row.changedAt)
        : null,
    };
  }

  static async getChemistFixedDoctorLink(
    chemistId: string,
    customDb?: any
  ): Promise<ChemistFixedDoctorLinkDTO | null> {
    const client = customDb || db;
    const row = await client.entityFixedCallLink.findUnique({
      where: {
        direction_sourceEntityId: {
          direction: "CHEMIST_TO_DOCTOR",
          sourceEntityId: chemistId,
        },
      },
      include: {
        doctor: { select: DOCTOR_SELECT },
      },
    });
    if (!row) return null;

    const addedDoctorRow = row.addedDoctorId
      ? await client.doctor.findUnique({ where: { id: row.addedDoctorId }, select: DOCTOR_SELECT })
      : null;

    return {
      id: row.id,
      direction: "CHEMIST_TO_DOCTOR",
      doctor: mapDoctor(row.doctor),
      addedDoctor: mapDoctor(addedDoctorRow),
      changeUsed: Boolean(row.changeUsed),
      changeAction: (row.changeAction as "CHANGED" | "ADDED" | null) ?? null,
      canChangeOnce: !row.changeUsed,
      remainingChanges: row.changeUsed ? 0 : 1,
      fixedAt: row.fixedAt instanceof Date ? row.fixedAt.toISOString() : String(row.fixedAt),
      changedAt: row.changedAt
        ? row.changedAt instanceof Date
          ? row.changedAt.toISOString()
          : String(row.changedAt)
        : null,
    };
  }

  static async validateDoctorChemistUpdate(params: {
    doctorId: string;
    placementType?: string | null;
    chemistId?: string | null;
    customChemistName?: string | null;
    changeMode?: FixedLinkChangeMode;
    addedChemistId?: string | null;
    addedChemistName?: string | null;
    customDb?: any;
  }): Promise<LinkValidationResult> {
    const client = params.customDb || db;
    const mode: FixedLinkChangeMode = params.changeMode || "KEEP";
    const normalizedType = params.placementType || "NEAREST_CHEMIST";
    if (normalizedType === "NONE" && mode === "KEEP") return { ok: true };

    const existing = await client.entityFixedCallLink.findUnique({
      where: {
        direction_sourceEntityId: {
          direction: "DOCTOR_TO_CHEMIST",
          sourceEntityId: params.doctorId,
        },
      },
    });
    if (!existing) return { ok: true };

    if (mode === "ADD") {
      if (existing.changeUsed) {
        return {
          ok: false,
          error: "Chemist for this doctor is permanently fixed (1/1 change or addition already used).",
        };
      }
      const hasAdded = Boolean(params.addedChemistId || params.addedChemistName?.trim());
      if (!hasAdded) {
        return { ok: false, error: "Select a chemist to add as the one-time additional pharmacy." };
      }
      if (params.addedChemistId && existing.chemistId && params.addedChemistId === existing.chemistId) {
        return { ok: false, error: "Choose a different chemist than the already-fixed pharmacy." };
      }
      return { ok: true };
    }

    const incomingChemistId = normalizedType === "IN_HOUSE" ? null : params.chemistId || null;
    const incomingCustomName =
      normalizedType === "DOCTOR_DESIGNATED_CHEMIST"
        ? params.customChemistName?.trim() || null
        : normalizedType === "IN_HOUSE"
        ? "In-House Clinic Dispensary"
        : null;

    const primaryChanged =
      normalizedType !== (existing.placementType || "NEAREST_CHEMIST") ||
      incomingChemistId !== (existing.chemistId || null) ||
      (normalizedType === "DOCTOR_DESIGNATED_CHEMIST" &&
        incomingCustomName !== (existing.customChemistName || null));

    if ((mode === "CHANGE" || primaryChanged) && existing.changeUsed && primaryChanged) {
      return {
        ok: false,
        error: "Chemist for this doctor is permanently fixed (1/1 change or addition already used).",
      };
    }

    if (mode === "CHANGE" && existing.changeUsed) {
      return {
        ok: false,
        error: "Chemist for this doctor is permanently fixed (1/1 change or addition already used).",
      };
    }

    return { ok: true };
  }

  static async applyDoctorChemistFix(params: {
    doctorId: string;
    placementType?: string | null;
    chemistId?: string | null;
    customChemistName?: string | null;
    changeMode?: FixedLinkChangeMode;
    addedChemistId?: string | null;
    addedChemistName?: string | null;
    employeeId?: string | null;
    tx?: any;
  }): Promise<void> {
    const client = params.tx || db;
    const mode: FixedLinkChangeMode = params.changeMode || "KEEP";
    const normalizedType = params.placementType || "NEAREST_CHEMIST";
    if (normalizedType === "NONE" && mode === "KEEP") return;

    const incomingChemistId = normalizedType === "IN_HOUSE" ? null : params.chemistId || null;
    const incomingCustomName =
      normalizedType === "DOCTOR_DESIGNATED_CHEMIST"
        ? params.customChemistName?.trim() || null
        : normalizedType === "IN_HOUSE"
        ? "In-House Clinic Dispensary"
        : null;

    if (normalizedType !== "IN_HOUSE" && !incomingChemistId && !incomingCustomName && mode !== "ADD") {
      return;
    }

    const existing = await client.entityFixedCallLink.findUnique({
      where: {
        direction_sourceEntityId: {
          direction: "DOCTOR_TO_CHEMIST",
          sourceEntityId: params.doctorId,
        },
      },
    });

    if (!existing) {
      await client.entityFixedCallLink.create({
        data: {
          direction: "DOCTOR_TO_CHEMIST",
          sourceEntityId: params.doctorId,
          doctorId: params.doctorId,
          chemistId: incomingChemistId,
          placementType: normalizedType,
          customChemistName: incomingCustomName,
          changeUsed: false,
          fixedByEmployeeId: params.employeeId ?? null,
        },
      });
      return;
    }

    if (mode === "ADD" && !existing.changeUsed) {
      await client.entityFixedCallLink.update({
        where: { id: existing.id },
        data: {
          addedChemistId: params.addedChemistId || null,
          addedChemistName: params.addedChemistName?.trim() || null,
          changeUsed: true,
          changeAction: "ADDED",
          changedAt: new Date(),
          changedByEmpId: params.employeeId ?? null,
        },
      });
      return;
    }

    const primaryChanged =
      normalizedType !== (existing.placementType || "NEAREST_CHEMIST") ||
      incomingChemistId !== (existing.chemistId || null) ||
      (normalizedType === "DOCTOR_DESIGNATED_CHEMIST" &&
        incomingCustomName !== (existing.customChemistName || null));

    if (primaryChanged && !existing.changeUsed) {
      await client.entityFixedCallLink.update({
        where: { id: existing.id },
        data: {
          chemistId: incomingChemistId,
          placementType: normalizedType,
          customChemistName: incomingCustomName,
          changeUsed: true,
          changeAction: "CHANGED",
          changedAt: new Date(),
          changedByEmpId: params.employeeId ?? null,
        },
      });
    }
  }

  static async validateChemistDoctorUpdate(params: {
    chemistId: string;
    doctorId?: string | null;
    changeMode?: FixedLinkChangeMode;
    addedDoctorId?: string | null;
    customDb?: any;
  }): Promise<LinkValidationResult> {
    const client = params.customDb || db;
    const mode: FixedLinkChangeMode = params.changeMode || "KEEP";

    const existing = await client.entityFixedCallLink.findUnique({
      where: {
        direction_sourceEntityId: {
          direction: "CHEMIST_TO_DOCTOR",
          sourceEntityId: params.chemistId,
        },
      },
    });
    if (!existing) return { ok: true };

    if (mode === "ADD") {
      if (existing.changeUsed) {
        return {
          ok: false,
          error: "Prescribed doctor for this chemist is permanently fixed (1/1 change or addition already used).",
        };
      }
      if (!params.addedDoctorId) {
        return { ok: false, error: "Select a doctor to add as the one-time additional prescriber." };
      }
      if (existing.doctorId && params.addedDoctorId === existing.doctorId) {
        return { ok: false, error: "Choose a different doctor than the already-fixed prescriber." };
      }
      return { ok: true };
    }

    const incomingDoctorId = params.doctorId || null;
    const primaryChanged = Boolean(incomingDoctorId) && incomingDoctorId !== (existing.doctorId || null);

    if ((mode === "CHANGE" || primaryChanged) && existing.changeUsed && primaryChanged) {
      return {
        ok: false,
        error: "Prescribed doctor for this chemist is permanently fixed (1/1 change or addition already used).",
      };
    }

    if (mode === "CHANGE" && existing.changeUsed) {
      return {
        ok: false,
        error: "Prescribed doctor for this chemist is permanently fixed (1/1 change or addition already used).",
      };
    }

    return { ok: true };
  }

  static async applyChemistDoctorFix(params: {
    chemistId: string;
    doctorId?: string | null;
    changeMode?: FixedLinkChangeMode;
    addedDoctorId?: string | null;
    employeeId?: string | null;
    tx?: any;
  }): Promise<void> {
    const client = params.tx || db;
    const mode: FixedLinkChangeMode = params.changeMode || "KEEP";

    const existing = await client.entityFixedCallLink.findUnique({
      where: {
        direction_sourceEntityId: {
          direction: "CHEMIST_TO_DOCTOR",
          sourceEntityId: params.chemistId,
        },
      },
    });

    if (!existing) {
      if (!params.doctorId) return;
      await client.entityFixedCallLink.create({
        data: {
          direction: "CHEMIST_TO_DOCTOR",
          sourceEntityId: params.chemistId,
          chemistId: params.chemistId,
          doctorId: params.doctorId,
          changeUsed: false,
          fixedByEmployeeId: params.employeeId ?? null,
        },
      });
      return;
    }

    if (mode === "ADD" && !existing.changeUsed && params.addedDoctorId) {
      await client.entityFixedCallLink.update({
        where: { id: existing.id },
        data: {
          addedDoctorId: params.addedDoctorId,
          changeUsed: true,
          changeAction: "ADDED",
          changedAt: new Date(),
          changedByEmpId: params.employeeId ?? null,
        },
      });
      return;
    }

    if (params.doctorId && params.doctorId !== existing.doctorId && !existing.changeUsed) {
      await client.entityFixedCallLink.update({
        where: { id: existing.id },
        data: {
          doctorId: params.doctorId,
          changeUsed: true,
          changeAction: "CHANGED",
          changedAt: new Date(),
          changedByEmpId: params.employeeId ?? null,
        },
      });
    }
  }
}
