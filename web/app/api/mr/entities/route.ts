import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError } from "@/lib/api-response";
import { PaginationSchema } from "@/lib/validators";

function sanitizePhone(phone?: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits || digits === "9848011223") return null;
  return phone;
}

async function handler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const idParam = searchParams.get("id");
    const search = searchParams.get("search") ?? "";
    const type = searchParams.get("type"); // DOCTOR or CHEMIST
    const territoryId = searchParams.get("territoryId") ?? undefined;

    if (idParam) {
      const doctor =
        type !== "CHEMIST"
          ? await db.doctor.findUnique({
              where: { id: idParam },
              select: {
                id: true,
                fullName: true,
                clinicAddress: true,
                territoryId: true,
                primarySpecialty: true,
                mobile: true,
                whatsApp: true,
                assistantContact: true,
                latitude: true,
                longitude: true,
                beatName: true,
                subArea: true,
                dpsTier: true,
                territory: { select: { id: true, name: true } },
              },
            })
          : null;

      if (doctor) {
        const entity = {
          id: doctor.id,
          name: doctor.fullName,
          type: "DOCTOR",
          address: doctor.clinicAddress,
          territoryId: doctor.territoryId,
          territoryName: doctor.territory?.name ?? null,
          beatName: doctor.beatName ?? null,
          subArea: doctor.subArea ?? null,
          primarySpecialty: doctor.primarySpecialty,
          dpsTier: doctor.dpsTier ?? null,
          phone: sanitizePhone(doctor.mobile || doctor.whatsApp || doctor.assistantContact),
          latitude: doctor.latitude,
          longitude: doctor.longitude,
        };
        return ok({ entity, entities: [entity] });
      }

      const chemist =
        type !== "DOCTOR"
          ? await db.chemist.findUnique({
              where: { id: idParam },
              select: {
                id: true,
                name: true,
                address: true,
                territoryId: true,
                contactPerson: true,
                mobile: true,
                licenseNo: true,
                dlCopyUrl: true,
                dlStatus: true,
                latitude: true,
                longitude: true,
                beatName: true,
                subArea: true,
                territory: { select: { id: true, name: true } },
              },
            })
          : null;

      if (chemist) {
        const entity = {
          id: chemist.id,
          name: chemist.name,
          type: "CHEMIST",
          address: chemist.address,
          territoryId: chemist.territoryId,
          territoryName: chemist.territory?.name ?? null,
          beatName: chemist.beatName ?? null,
          subArea: chemist.subArea ?? null,
          contactPerson: chemist.contactPerson,
          phone: sanitizePhone(chemist.mobile),
          licenseNo: chemist.licenseNo,
          dlCopyUrl: chemist.dlCopyUrl,
          dlStatus: chemist.dlStatus || (chemist.dlCopyUrl ? "VERIFIED" : "MISSING"),
          latitude: chemist.latitude,
          longitude: chemist.longitude,
        };
        return ok({ entity, entities: [entity] });
      }

      return ok({ entity: null, entities: [] });
    }

    const { page, limit } = PaginationSchema.parse({
      page: searchParams.get("page") ?? 1,
      limit: searchParams.get("limit") ?? 20,
    });

    const isManager =
      req.user.role === Role.ADMIN ||
      req.user.role === Role.ASM ||
      req.user.role === Role.RM ||
      req.user.role === Role.ZSM ||
      req.user.role === Role.NSM ||
      req.user.role === Role.MD;

    let territoryFilter: { in: string[] } | undefined = undefined;

    // Only filter by territory if explicitly requested via query param
    if (territoryId) {
      territoryFilter = { in: [territoryId] };
    }

    const doctorWhere = {
      ...(territoryFilter ? { territoryId: territoryFilter } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: "insensitive" as const } },
              { primarySpecialty: { contains: search, mode: "insensitive" as const } },
              { mobile: { contains: search, mode: "insensitive" as const } },
              { whatsApp: { contains: search, mode: "insensitive" as const } },
              { clinicAddress: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    const chemistWhere = {
      ...(territoryFilter ? { territoryId: territoryFilter } : {}),
      ...(search
        ? {
            OR: [
              { name: { contains: search, mode: "insensitive" as const } },
              { billingName: { contains: search, mode: "insensitive" as const } },
              { contactPerson: { contains: search, mode: "insensitive" as const } },
              { mobile: { contains: search, mode: "insensitive" as const } },
              { licenseNo: { contains: search, mode: "insensitive" as const } },
              { gstNo: { contains: search, mode: "insensitive" as const } },
              { address: { contains: search, mode: "insensitive" as const } },
            ],
          }
        : {}),
    };

    let entities: any[] = [];
    let total = 0;

    if (type === "DOCTOR") {
      let [doctors, count] = await Promise.all([
        db.doctor.findMany({
          where: doctorWhere,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { fullName: "asc" },
          select: {
            id: true,
            fullName: true,
            clinicAddress: true,
            territoryId: true,
            primarySpecialty: true,
            mobile: true,
            whatsApp: true,
            assistantContact: true,
            latitude: true,
            longitude: true,
            beatName: true,
            subArea: true,
            territory: { select: { id: true, name: true } },
          },
        }),
        db.doctor.count({ where: doctorWhere }),
      ]);

      // If territory filter returned 0 results for a search, fallback to global search
      if (doctors.length === 0 && search && territoryFilter) {
        const fallbackWhere = {
          fullName: { contains: search, mode: "insensitive" as const },
        };
        const [fallbackDocs, fallbackCount] = await Promise.all([
          db.doctor.findMany({
            where: fallbackWhere,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: { fullName: "asc" },
            select: {
              id: true,
              fullName: true,
              clinicAddress: true,
              territoryId: true,
              primarySpecialty: true,
              mobile: true,
              whatsApp: true,
              assistantContact: true,
              latitude: true,
              longitude: true,
              beatName: true,
              subArea: true,
              territory: { select: { id: true, name: true } },
            },
          }),
          db.doctor.count({ where: fallbackWhere }),
        ]);
        if (fallbackDocs.length > 0) {
          doctors = fallbackDocs;
          count = fallbackCount;
        }
      }

      entities = doctors.map((d) => ({
        id: d.id,
        name: d.fullName,
        type: "DOCTOR",
        address: d.clinicAddress,
        territoryId: d.territoryId,
        territoryName: d.territory?.name ?? null,
        beatName: d.beatName ?? null,
        subArea: d.subArea ?? null,
        primarySpecialty: d.primarySpecialty,
        phone: sanitizePhone(d.mobile || d.whatsApp || d.assistantContact),
        latitude: d.latitude,
        longitude: d.longitude,
      }));
      total = count;
    } else if (type === "CHEMIST") {
      let [chemists, count] = await Promise.all([
        db.chemist.findMany({
          where: chemistWhere,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            billingName: true,
            gstNo: true,
            email: true,
            type: true,
            address: true,
            territoryId: true,
            contactPerson: true,
            mobile: true,
            licenseNo: true,
            dlCopyUrl: true,
            dlStatus: true,
            latitude: true,
            longitude: true,
            beatName: true,
            subArea: true,
            territory: { select: { id: true, name: true } },
          },
        }),
        db.chemist.count({ where: chemistWhere }),
      ]);

      // If territory filter returned 0 results for a search, fallback to global search
      if (chemists.length === 0 && search && territoryFilter) {
        const fallbackWhere = {
          OR: [
            { name: { contains: search, mode: "insensitive" as const } },
            { billingName: { contains: search, mode: "insensitive" as const } },
            { contactPerson: { contains: search, mode: "insensitive" as const } },
            { mobile: { contains: search, mode: "insensitive" as const } },
            { licenseNo: { contains: search, mode: "insensitive" as const } },
            { gstNo: { contains: search, mode: "insensitive" as const } },
            { address: { contains: search, mode: "insensitive" as const } },
          ],
        };
        const [fallbackChems, fallbackCount] = await Promise.all([
          db.chemist.findMany({
            where: fallbackWhere,
            skip: (page - 1) * limit,
            take: limit,
            orderBy: { name: "asc" },
            select: {
              id: true,
              name: true,
              billingName: true,
              gstNo: true,
              email: true,
              type: true,
              address: true,
              territoryId: true,
              contactPerson: true,
              mobile: true,
              licenseNo: true,
              dlCopyUrl: true,
              dlStatus: true,
              latitude: true,
              longitude: true,
              beatName: true,
              subArea: true,
              territory: { select: { id: true, name: true } },
            },
          }),
          db.chemist.count({ where: fallbackWhere }),
        ]);
        if (fallbackChems.length > 0) {
          chemists = fallbackChems;
          count = fallbackCount;
        }
      }
      entities = chemists.map((c) => ({
        id: c.id,
        name: c.name,
        billingName: c.billingName ?? null,
        gstNo: c.gstNo ?? null,
        email: c.email ?? null,
        subType: c.type ?? null,
        type: "CHEMIST",
        address: c.address,
        territoryId: c.territoryId,
        territoryName: c.territory?.name ?? null,
        beatName: c.beatName ?? null,
        subArea: c.subArea ?? null,
        contactPerson: c.contactPerson,
        phone: sanitizePhone(c.mobile),
        licenseNo: c.licenseNo,
        dlCopyUrl: c.dlCopyUrl,
        dlStatus: c.dlStatus || (c.dlCopyUrl ? "VERIFIED" : "MISSING"),
        latitude: c.latitude,
        longitude: c.longitude,
      }));
      total = count;
    } else {
      // Fetch both and combine
      const [doctors, chemists] = await Promise.all([
        db.doctor.findMany({
          where: doctorWhere,
          orderBy: { fullName: "asc" },
          select: {
            id: true,
            fullName: true,
            clinicAddress: true,
            territoryId: true,
            primarySpecialty: true,
            mobile: true,
            whatsApp: true,
            assistantContact: true,
            latitude: true,
            longitude: true,
            territory: { select: { id: true, name: true } },
          },
        }),
        db.chemist.findMany({
          where: chemistWhere,
          orderBy: { name: "asc" },
          select: {
            id: true,
            name: true,
            billingName: true,
            gstNo: true,
            email: true,
            type: true,
            address: true,
            territoryId: true,
            contactPerson: true,
            mobile: true,
            latitude: true,
            longitude: true,
            territory: { select: { id: true, name: true } },
          },
        }),
      ]);
      const combined = [
        ...doctors.map((d) => ({
          id: d.id,
          name: d.fullName,
          type: "DOCTOR",
          address: d.clinicAddress,
          territoryId: d.territoryId,
          territoryName: d.territory?.name ?? null,
          primarySpecialty: d.primarySpecialty,
          phone: sanitizePhone(d.mobile || d.whatsApp || d.assistantContact),
          latitude: d.latitude,
          longitude: d.longitude,
        })),
        ...chemists.map((c) => ({
          id: c.id,
          name: c.name,
          type: "CHEMIST",
          address: c.address,
          territoryId: c.territoryId,
          territoryName: c.territory?.name ?? null,
          contactPerson: c.contactPerson,
          phone: sanitizePhone(c.mobile),
          latitude: c.latitude,
          longitude: c.longitude,
        })),
      ];
      total = combined.length;
      entities = combined.slice((page - 1) * limit, page * limit);
    }

    return ok({
      entities,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    });
  } catch (err) {
    console.error("[GET /api/mr/entities]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch entities", 500);
  }
}

export const GET = withAuth(handler, [
  Role.MR,
  Role.ASM,
  Role.ADMIN,
  Role.RM,
  Role.ZSM,
  Role.NSM,
  Role.MD,
]);
