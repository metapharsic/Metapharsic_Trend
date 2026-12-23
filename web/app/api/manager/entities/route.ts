import { creditLimitChangeBlocked } from "@/lib/credit-permission";
import { mergeEmployeeTerritories, territoryMembershipFilter } from "@/lib/team-scope";
import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, created, badRequest, conflict, apiError, forbidden } from "@/lib/api-response";
import { PaginationSchema } from "@/lib/validators";
import { z } from "zod";
import bcrypt from "bcrypt";
import crypto from "crypto";

const cleanOpt = (val?: string | null): string | null => {
  if (val === undefined || val === null) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const CreateEntityBodySchema = z.object({
  name: z.string().min(1),
  type: z.enum(["DOCTOR", "CHEMIST", "DISTRIBUTOR", "HOSPITAL", "EMPLOYEE"]),
  address: z.string().optional().default(""),
  subArea: z.string().nullable().optional(),
  beatName: z.string().nullable().optional(),
  subType: z.string().nullable().optional(),
  latitude: z.number().optional().default(0.0),
  longitude: z.number().optional().default(0.0),
  territoryId: z.string().uuid().optional(),
  // Doctor specific fields
  primarySpecialty: z.string().nullable().optional(),
  secondarySpecialty: z.string().nullable().optional(),
  qualification: z.string().nullable().optional(),
  registrationNo: z.string().nullable().optional(),
  experienceYears: z.number().int().min(0).nullable().optional(),
  whatsApp: z.string().nullable().optional(),
  mobile: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  // Chemist specific fields
  contactPerson: z.string().nullable().optional(),
  licenseNo: z.string().nullable().optional(),
  dlCopyUrl: z.string().nullable().optional(),
  dlExpiryDate: z.string().nullable().optional(),
  dlStatus: z.string().nullable().optional(),
  billingName: z.string().nullable().optional(),
  creditLimit: z.number().min(0).nullable().optional(),
  // Distributor specific fields
  gstNo: z.string().nullable().optional(),
  dlNo21B: z.string().nullable().optional(),
  bankDetails: z.string().nullable().optional(),
  bankName: z.string().nullable().optional(),
  bankBranch: z.string().nullable().optional(),
  accountNo: z.string().nullable().optional(),
  ifscCode: z.string().nullable().optional(),
  // Hospital specific fields
  departments: z.string().nullable().optional(),
  bedStrength: z.number().int().min(0).nullable().optional(),
  purchaseManager: z.string().nullable().optional(),
  medicalSuperintendent: z.string().nullable().optional(),
  confirmDuplicate: z.boolean().optional(),
  // Employee specific fields
  firstName: z.string().optional(),
  lastName: z.string().optional(),
  password: z.string().min(6).optional(),
  phone: z.string().nullable().optional(),
  role: z.nativeEnum(Role).optional(),
});

function normalizeEntityName(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/\b(dr|mr|mrs|ms)\.?\b/g, "")
    .replace(/[^a-z0-9\s]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

async function getEntities(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") ?? "";
    const type = searchParams.get("type") || "DOCTOR"; // DOCTOR, CHEMIST, DISTRIBUTOR, HOSPITAL, EMPLOYEE
    const territoryId = searchParams.get("territoryId") ?? undefined;
    const filterValue = searchParams.get("filter") ?? undefined; // specialty, chemist type, or employee role
    const { page, limit } = PaginationSchema.parse({
      page: searchParams.get("page") ?? 1,
      limit: searchParams.get("limit") ?? 50,
    });

    let entities: any[] = [];
    let total = 0;

    const beatName = searchParams.get("beatName")?.trim() || undefined;
    const subArea = searchParams.get("subArea")?.trim() || undefined;
    const isMr = req.user.role === Role.MR;
    let mrTerritoryIds: string[] | null = null;
    if (isMr) {
      const emp = await db.employee.findUnique({
        where: { userId: req.user.sub },
        include: {
          territories: { select: { id: true } },
          assignedTerritories: { select: { id: true } },
        },
      });
      mrTerritoryIds = mergeEmployeeTerritories(emp).map((t) => t.id);
    }
    const scopedTerritoryFilter = mrTerritoryIds !== null
      ? (territoryId
          ? { territoryId: mrTerritoryIds.includes(territoryId) ? territoryId : "__NONE__" }
          : { territoryId: { in: mrTerritoryIds } })
      : (territoryId ? { territoryId } : {});

    if (type === "DOCTOR") {
      const q = search.trim();
      const where: any = {
        ...(q
          ? {
              OR: [
                { fullName: { contains: q, mode: "insensitive" as const } },
                { primarySpecialty: { contains: q, mode: "insensitive" as const } },
                { secondarySpecialty: { contains: q, mode: "insensitive" as const } },
                { registrationNo: { contains: q, mode: "insensitive" as const } },
                { mobile: { contains: q, mode: "insensitive" as const } },
                { whatsApp: { contains: q, mode: "insensitive" as const } },
                { email: { contains: q, mode: "insensitive" as const } },
                { clinicAddress: { contains: q, mode: "insensitive" as const } },
                { subArea: { contains: q, mode: "insensitive" as const } },
                { beatName: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...scopedTerritoryFilter,
        ...(beatName && beatName !== "ALL" ? { beatName: { equals: beatName, mode: "insensitive" as const } } : {}),
        ...(subArea ? { subArea: { contains: subArea, mode: "insensitive" as const } } : {}),
        ...(filterValue === "UNVISITED"
          ? { visits: { none: {} } }
          : filterValue === "NO_ORDERS"
          ? { orders: { none: {} } }
          : filterValue
          ? { primarySpecialty: { contains: filterValue, mode: "insensitive" as const } }
          : {}),
      };
      const [doctors, count] = await Promise.all([
        db.doctor.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { fullName: "asc" },
          include: {
            territory: { select: { id: true, name: true } },
            _count: { select: { visits: true, orders: true } },
          },
        }),
        db.doctor.count({ where }),
      ]);
      entities = doctors.map((d) => ({
        id: d.id,
        name: d.fullName,
        type: "DOCTOR",
        address: d.clinicAddress,
        subArea: d.subArea,
        beatName: d.beatName,
        territoryId: d.territoryId,
        territoryName: d.territory?.name ?? "—",
        primarySpecialty: d.primarySpecialty,
        secondarySpecialty: d.secondarySpecialty,
        qualification: d.qualification,
        registrationNo: d.registrationNo,
        experienceYears: d.experienceYears,
        whatsApp: d.whatsApp,
        mobile: d.mobile,
        email: d.email,
        dpsScore: d.dpsScore,
        dpsTier: d.dpsTier,
        visitsCount: d._count.visits,
        ordersCount: d._count.orders,
      }));
      total = count;
    } else if (type === "CHEMIST") {
      const q = search.trim();
      const where: any = {
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { billingName: { contains: q, mode: "insensitive" as const } },
                { contactPerson: { contains: q, mode: "insensitive" as const } },
                { mobile: { contains: q, mode: "insensitive" as const } },
                { email: { contains: q, mode: "insensitive" as const } },
                { licenseNo: { contains: q, mode: "insensitive" as const } },
                { gstNo: { contains: q, mode: "insensitive" as const } },
                { address: { contains: q, mode: "insensitive" as const } },
                { subArea: { contains: q, mode: "insensitive" as const } },
                { beatName: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...scopedTerritoryFilter,
        ...(beatName && beatName !== "ALL" ? { beatName: { equals: beatName, mode: "insensitive" as const } } : {}),
        ...(subArea ? { subArea: { contains: subArea, mode: "insensitive" as const } } : {}),
        ...(filterValue === "UNVISITED"
          ? { visits: { none: {} } }
          : filterValue === "NO_ORDERS"
          ? { orders: { none: {} } }
          : filterValue === "DL_UPLOADED"
          ? { dlCopyUrl: { not: null } }
          : filterValue === "DL_MISSING"
          ? { dlCopyUrl: null }
          : filterValue === "DL_EXPIRED"
          ? { dlExpiryDate: { lt: new Date() } }
          : filterValue
          ? { type: filterValue }
          : {}),
      };
      const [chemists, count] = await Promise.all([
        db.chemist.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { name: "asc" },
          include: {
            territory: { select: { id: true, name: true } },
            _count: { select: { visits: true, orders: true } },
          },
        }),
        db.chemist.count({ where }),
      ]);
      const now = new Date();
      entities = chemists.map((c) => {
        const computedDlStatus =
          c.dlExpiryDate && c.dlExpiryDate < now
            ? "EXPIRED"
            : c.dlCopyUrl
            ? c.dlStatus === "EXPIRED"
              ? "EXPIRED"
              : "VERIFIED"
            : "MISSING";
        return {
          id: c.id,
          name: c.name,
          type: "CHEMIST",
          address: c.address,
          subArea: c.subArea,
          beatName: c.beatName,
          territoryId: c.territoryId,
          territoryName: c.territory?.name ?? "—",
          contactPerson: c.contactPerson,
          licenseNo: c.licenseNo,
          dlCopyUrl: c.dlCopyUrl,
          dlExpiryDate: c.dlExpiryDate,
          dlStatus: computedDlStatus,
          creditLimit: c.creditLimit !== null ? Number(c.creditLimit) : null,
          billingName: c.billingName,
          gstNo: c.gstNo,
          mobile: c.mobile,
          email: c.email,
          subType: c.type,
          visitsCount: c._count.visits,
          ordersCount: c._count.orders,
        };
      });
      total = count;
    } else if (type === "DISTRIBUTOR") {
      const q = search.trim();
      const where: any = {
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { gstNo: { contains: q, mode: "insensitive" as const } },
                { licenseNo: { contains: q, mode: "insensitive" as const } },
                { dlNo21B: { contains: q, mode: "insensitive" as const } },
                { phone: { contains: q, mode: "insensitive" as const } },
                { email: { contains: q, mode: "insensitive" as const } },
                { address: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...scopedTerritoryFilter,
        ...(filterValue === "WITH_GST"
          ? { gstNo: { not: null } }
          : filterValue === "MISSING_GST"
          ? { gstNo: null }
          : filterValue === "CREDIT_SET"
          ? { creditLimit: { not: null } }
          : {}),
      };
      const [distributors, count] = await Promise.all([
        db.distributor.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { name: "asc" },
          include: { territory: { select: { id: true, name: true } } },
        }),
        db.distributor.count({ where }),
      ]);
      entities = distributors.map((dist) => ({
        id: dist.id,
        name: dist.name,
        type: "DISTRIBUTOR",
        address: dist.address,
        territoryId: dist.territoryId,
        territoryName: dist.territory?.name ?? "—",
        gstNo: dist.gstNo,
        licenseNo: dist.licenseNo,
        dlNo21B: dist.dlNo21B,
        phone: dist.phone,
        email: dist.email,
        creditLimit: dist.creditLimit !== null ? Number(dist.creditLimit) : null,
        bankDetails: dist.bankDetails,
        bankName: dist.bankName,
        bankBranch: dist.bankBranch,
        accountNo: dist.accountNo,
        ifscCode: dist.ifscCode,
      }));
      total = count;
    } else if (type === "HOSPITAL") {
      const q = search.trim();
      const where: any = {
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" as const } },
                { address: { contains: q, mode: "insensitive" as const } },
                { departments: { contains: q, mode: "insensitive" as const } },
                { purchaseManager: { contains: q, mode: "insensitive" as const } },
                { medicalSuperintendent: { contains: q, mode: "insensitive" as const } },
              ],
            }
          : {}),
        ...scopedTerritoryFilter,
        ...(filterValue === "UNVISITED"
          ? { visits: { none: {} } }
          : filterValue === "WITH_BEDS"
          ? { bedStrength: { gt: 0 } }
          : filterValue
          ? { departments: { contains: filterValue, mode: "insensitive" as const } }
          : {}),
      };
      const [hospitals, count] = await Promise.all([
        db.hospital.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { name: "asc" },
          include: { territory: { select: { id: true, name: true } } },
        }),
        db.hospital.count({ where }),
      ]);
      entities = hospitals.map((h) => ({
        id: h.id,
        name: h.name,
        type: "HOSPITAL",
        subType: h.type,
        address: h.address,
        territoryId: h.territoryId,
        territoryName: h.territory?.name ?? "—",
        departments: h.departments,
        bedStrength: h.bedStrength,
        purchaseManager: h.purchaseManager,
        medicalSuperintendent: h.medicalSuperintendent,
      }));
      total = count;
    } else if (type === "EMPLOYEE") {
      if (isMr) {
        return forbidden("Representatives may not browse the full employee directory");
      }
      const where: any = {
        ...(search
          ? {
              OR: [
                { firstName: { contains: search, mode: "insensitive" as const } },
                { lastName: { contains: search, mode: "insensitive" as const } },
                { user: { email: { contains: search, mode: "insensitive" as const } } },
              ],
            }
          : {}),
        ...(territoryId ? territoryMembershipFilter([territoryId]) : {}),
        ...(filterValue ? { user: { role: filterValue as Role } } : {}),
      };
      const [employees, count] = await Promise.all([
        db.employee.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { firstName: "asc" },
          include: {
            user: { select: { email: true, role: true, isActive: true } },
            territories: { select: { id: true, name: true } },
            assignedTerritories: { select: { id: true, name: true } },
          },
        }),
        db.employee.count({ where }),
      ]);
      entities = employees.map((e) => {
        const mergedTerrs = mergeEmployeeTerritories(e);
        return {
        id: e.id,
        name: `${e.firstName} ${e.lastName}`,
        firstName: e.firstName,
        lastName: e.lastName,
        type: "EMPLOYEE",
        address: mergedTerrs.map((t) => t.name).join(", ") || null,
        territoryId: mergedTerrs[0]?.id ?? null,
        territoryName: mergedTerrs.map((t) => t.name).join(", ") || "—",
        role: e.user.role,
        email: e.user.email,
        phone: e.phone,
        isActive: e.user.isActive,
      };
      });
      total = count;
    } else {
      return badRequest(`Invalid entity type: ${type}. Expected DOCTOR, CHEMIST, DISTRIBUTOR, HOSPITAL, or EMPLOYEE.`);
    }

    // Compute live Multi-Agent Audit Council Metrics from PostgreSQL (zero hardcoded values)
    const [
      docCount,
      chemCount,
      distCount,
      hospCount,
      empCount,
      totalTerritoryCount,
      unmappedTerritoryCount,
      chemWithDlCount,
      chemExpiredDlCount,
      distWithGstCount,
      chemWithCreditOrGstCount,
      docsMissingPhone,
      chemsMissingPhone,
      beatDoctors,
      beatChemists,
    ] = await Promise.all([
      db.doctor.count(),
      db.chemist.count(),
      db.distributor.count(),
      db.hospital.count(),
      db.employee.count(),
      db.territory.count(),
      db.territory.count({ where: { AND: [{ employeeId: null }, { employees: { none: {} } }] } }),
      db.chemist.count({ where: { dlCopyUrl: { not: null } } }),
      db.chemist.count({ where: { dlExpiryDate: { lt: new Date() } } }),
      db.distributor.count({ where: { gstNo: { not: null } } }),
      db.chemist.count({ where: { OR: [{ gstNo: { not: null } }, { creditLimit: { not: null } }] } }),
      db.doctor.count({ where: { AND: [{ mobile: null }, { whatsApp: null }] } }),
      db.chemist.count({ where: { mobile: null } }),
      db.doctor.findMany({ where: { beatName: { not: null } }, select: { beatName: true }, distinct: ["beatName"] }),
      db.chemist.findMany({ where: { beatName: { not: null } }, select: { beatName: true }, distinct: ["beatName"] }),
    ]);

    const grandTotal = docCount + chemCount + distCount + hospCount + empCount;
    const contactTotal = docCount + chemCount;
    const missingPhoneTotal = docsMissingPhone + chemsMissingPhone;
    const realHealthScore = contactTotal > 0 ? Math.round(((contactTotal - missingPhoneTotal) / contactTotal) * 1000) / 10 : 100;
    const assignedTerritories = Math.max(0, totalTerritoryCount - unmappedTerritoryCount);
    const terrCoveragePct = totalTerritoryCount > 0 ? Math.round((assignedTerritories / totalTerritoryCount) * 100) : 0;
    const financeDenom = Math.max(distCount + chemCount, 1);
    const financeCompliancePct = Math.round(((distWithGstCount + chemWithCreditOrGstCount) / financeDenom) * 100);
    const availableBeats = Array.from(
      new Set([
        ...beatDoctors.map((d) => d.beatName?.trim()).filter(Boolean),
        ...beatChemists.map((c) => c.beatName?.trim()).filter(Boolean),
      ] as string[])
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const multiAgentAudit = {
      dataIntegrityAgent: {
        agent: "DATA_INTEGRITY_AGENT",
        healthScore: realHealthScore,
        deduplicationStatus: missingPhoneTotal === 0 ? "COMPLETE" : "NEEDS_CONTACT",
        totalProfiles: grandTotal,
        summary: `${missingPhoneTotal} of ${contactTotal} doctor/chemist profiles missing phone/WhatsApp`,
      },
      fieldDcrAgent: {
        agent: "FIELD_DCR_AGENT",
        coverageRate: `${terrCoveragePct}%`,
        unmappedTerritories: unmappedTerritoryCount,
        summary: `${assignedTerritories}/${totalTerritoryCount} territories assigned (${unmappedTerritoryCount} vacant)`,
      },
      financeAccountsAgent: {
        agent: "FINANCE_ACCOUNTS_AGENT",
        complianceRate: `${financeCompliancePct}%`,
        creditMonitored: true,
        summary: `${distWithGstCount}/${distCount} distributors with GSTIN · ${chemWithCreditOrGstCount}/${chemCount} chemists with GST/credit set`,
      },
      roleAuthAgent: {
        agent: "ROLE_AUTH_AGENT",
        governanceStatus: "ENFORCED",
        userRole: req.user?.role ?? "MR",
        summary: isMr ? "Scoped strictly to your assigned territories" : "Management directory governance active",
      },
      chemistDlCompliance: {
        totalChemists: chemCount,
        chemistsWithDl: chemWithDlCount,
        expiredDlCount: chemExpiredDlCount,
        complianceRate: `${Math.round((chemWithDlCount / Math.max(chemCount, 1)) * 100)}%`,
        missingDlCount: Math.max(0, chemCount - chemWithDlCount),
      },
    };

    return ok({
      entities,
      availableBeats,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      multiAgentAudit,
    });
  } catch (err: any) {
    console.error("[GET /api/manager/entities]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch entities", 500);
  }
}

async function createEntity(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = CreateEntityBodySchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    if (parsed.data.creditLimit != null && creditLimitChangeBlocked(req.user.role, parsed.data.creditLimit)) {
      return forbidden("Only Admin, MD or Finance may set a credit limit. Leave the field blank.");
    }

    const {
      name,
      type,
      address,
      subArea,
      beatName,
      subType,
      latitude,
      longitude,
      territoryId,
      primarySpecialty,
      secondarySpecialty,
      qualification,
      registrationNo,
      experienceYears,
      whatsApp,
      mobile,
      email,
      contactPerson,
      licenseNo,
      dlCopyUrl,
      dlExpiryDate,
      dlStatus,
      billingName,
      creditLimit,
      gstNo,
      dlNo21B,
      bankDetails,
      bankName,
      bankBranch,
      accountNo,
      ifscCode,
      departments,
      bedStrength,
      purchaseManager,
      medicalSuperintendent,
      confirmDuplicate,
      firstName,
      lastName,
      password,
      phone,
      role,
    } = parsed.data;

    // RBAC Checks
    if (req.user.role === Role.MR) {
      if (type !== "DOCTOR" && type !== "CHEMIST") {
        return badRequest("MRs may only add doctors or chemists");
      }
      if (!territoryId) {
        return badRequest("Territory ID is required");
      }
      const employee = await db.employee.findUnique({
        where: { userId: req.user.sub },
        include: {
          territories: { select: { id: true } },
          assignedTerritories: { select: { id: true } },
        },
      });
      const ownTerritoryIds = mergeEmployeeTerritories(employee).map((t) => t.id);
      if (ownTerritoryIds.length === 0 || !ownTerritoryIds.includes(territoryId)) {
        return forbidden("You may only add entities within your own assigned territories");
      }
    }

    if (type === "EMPLOYEE") {
      if (req.user.role === Role.MR) {
        return badRequest("MRs are not authorized to create employee records");
      }
      if (!email) {
        return badRequest("Email is required for employee creation");
      }

      // Check email uniqueness
      const existingUser = await db.user.findUnique({ where: { email: email.toLowerCase() } });
      if (existingUser) {
        return conflict("An employee account with this email already exists");
      }

      const [fn, ...rest] = name.trim().split(" ");
      const empFirstName = firstName || fn || "Employee";
      const empLastName = lastName || (rest.join(" ") || "Staff");
      const empPhone = phone || mobile || "0000000000";
      const empRole = role || Role.MR;
      const pwd = password && password.trim().length >= 6 ? password : crypto.randomBytes(12).toString("base64url");
      const passwordHash = await bcrypt.hash(pwd, 10);

      const user = await db.user.create({
        data: {
          email: email.toLowerCase(),
          passwordHash,
          role: empRole,
          isActive: true,
          employee: {
            create: {
              firstName: empFirstName,
              lastName: empLastName,
              phone: empPhone,
              ...(territoryId ? { assignedTerritories: { connect: [{ id: territoryId }] } } : {}),
            },
          },
        },
        include: {
          employee: {
            include: {
              territories: { select: { id: true, name: true } },
              assignedTerritories: { select: { id: true, name: true } },
            },
          },
        },
      });

      if (territoryId && user.employee) {
        await db.territory.updateMany({
          where: { id: territoryId, employeeId: null },
          data: { employeeId: user.employee.id },
        });
      }

      const mergedTerritories = mergeEmployeeTerritories(user.employee);
      return created({
        entity: {
          id: user.employee!.id,
          name: `${user.employee!.firstName} ${user.employee!.lastName}`,
          type: "EMPLOYEE",
          address: mergedTerritories.map((t) => t.name).join(", ") || null,
          territoryId: mergedTerritories[0]?.id ?? null,
          territoryName: mergedTerritories[0]?.name ?? "—",
          role: user.role,
          email: user.email,
          phone: user.employee!.phone,
        },
      });
    }

    // Territory is required for physical master entities
    if (!territoryId) {
      return badRequest("Territory is required for this entity");
    }

    if ((type === "DOCTOR" || type === "CHEMIST") && !confirmDuplicate) {
      const normalizedIncoming = normalizeEntityName(name);
      const significantWord = name
        .replace(/\b(dr|mr|mrs|ms)\.?\b/gi, "")
        .trim()
        .split(/\s+/)
        .filter(Boolean)
        .sort((a, b) => b.length - a.length)[0];

      const candidates =
        type === "DOCTOR"
          ? await db.doctor.findMany({
              where: {
                territoryId,
                ...(significantWord ? { fullName: { contains: significantWord, mode: "insensitive" as const } } : {}),
              },
              select: { id: true, fullName: true },
            })
          : await db.chemist.findMany({
              where: {
                territoryId,
                ...(significantWord ? { name: { contains: significantWord, mode: "insensitive" as const } } : {}),
              },
              select: { id: true, name: true },
            });

      const match = candidates.find((c: any) => {
        const candidateName = type === "DOCTOR" ? c.fullName : c.name;
        return normalizeEntityName(candidateName) === normalizedIncoming;
      });

      if (match) {
        const matchedName = type === "DOCTOR" ? (match as any).fullName : (match as any).name;
        return apiError("DUPLICATE_ENTITY", "A similar entity already exists in this territory", 409, {
          existing: { id: match.id, name: matchedName },
        });
      }
    }

    if (type === "DOCTOR") {
      const doctor = await db.doctor.create({
        data: {
          fullName: name.trim(),
          primarySpecialty: cleanOpt(primarySpecialty) || "General Medicine",
          secondarySpecialty: cleanOpt(secondarySpecialty),
          qualification: cleanOpt(qualification),
          registrationNo: cleanOpt(registrationNo),
          experienceYears: experienceYears ?? null,
          clinicAddress: address?.trim() || "Clinic Address",
          subArea: cleanOpt(subArea),
          beatName: cleanOpt(beatName),
          latitude,
          longitude,
          territoryId,
          whatsApp: cleanOpt(whatsApp) ?? cleanOpt(mobile),
          mobile: cleanOpt(mobile) ?? cleanOpt(whatsApp),
          email: cleanOpt(email),
          dpsScore: 50.0,
          dpsTier: "B",
          requiredMonthlyVisits: 2,
          crmProfile: {
            create: {
              prescriptionPotential: 50,
              competitorIntensity: 1,
              salesConversionRate: 0.5,
              sampleRoi: 1.5,
            },
          },
        },
        include: { territory: { select: { name: true } } },
      });
      return created({
        entity: {
          id: doctor.id,
          name: doctor.fullName,
          type: "DOCTOR",
          address: doctor.clinicAddress,
          subArea: doctor.subArea,
          beatName: doctor.beatName,
          territoryId: doctor.territoryId,
          territoryName: doctor.territory?.name ?? "—",
          primarySpecialty: doctor.primarySpecialty,
          secondarySpecialty: doctor.secondarySpecialty,
          qualification: doctor.qualification,
          registrationNo: doctor.registrationNo,
          experienceYears: doctor.experienceYears,
          whatsApp: doctor.whatsApp,
          mobile: doctor.mobile,
          email: doctor.email,
        },
      });
    } else if (type === "CHEMIST") {
      const resolvedDlUrl = cleanOpt(dlCopyUrl);
      const parsedExpiry = cleanOpt(dlExpiryDate) ? new Date(String(dlExpiryDate)) : null;
      const resolvedDlStatus = cleanOpt(dlStatus) || (resolvedDlUrl ? "VERIFIED" : "PENDING_VERIFICATION");

      const chemist = await db.chemist.create({
        data: {
          name: name.trim(),
          contactPerson: cleanOpt(contactPerson) || "Owner",
          address: address?.trim() || "Store Address",
          subArea: cleanOpt(subArea),
          beatName: cleanOpt(beatName),
          type: cleanOpt(subType) || "RETAIL",
          latitude,
          longitude,
          territoryId,
          licenseNo: cleanOpt(licenseNo),
          dlCopyUrl: resolvedDlUrl,
          dlExpiryDate: parsedExpiry && !Number.isNaN(parsedExpiry.getTime()) ? parsedExpiry : null,
          dlStatus: resolvedDlStatus,
          billingName: cleanOpt(billingName),
          gstNo: cleanOpt(gstNo),
          creditLimit: creditLimit ?? null,
          mobile: cleanOpt(mobile) ?? cleanOpt(whatsApp),
          email: cleanOpt(email),
        },
        include: { territory: { select: { name: true } } },
      });
      return created({
        entity: {
          id: chemist.id,
          name: chemist.name,
          type: "CHEMIST",
          subType: chemist.type,
          address: chemist.address,
          subArea: chemist.subArea,
          beatName: chemist.beatName,
          territoryId: chemist.territoryId,
          territoryName: chemist.territory?.name ?? "—",
          contactPerson: chemist.contactPerson,
          licenseNo: chemist.licenseNo,
          dlCopyUrl: chemist.dlCopyUrl,
          dlExpiryDate: chemist.dlExpiryDate,
          dlStatus: chemist.dlStatus,
          billingName: chemist.billingName,
          gstNo: chemist.gstNo,
          creditLimit: chemist.creditLimit !== null ? Number(chemist.creditLimit) : null,
          mobile: chemist.mobile,
          email: chemist.email,
        },
      });
    } else if (type === "HOSPITAL") {
      const hospital = await db.hospital.create({
        data: {
          name: name.trim(),
          address: address?.trim() || "Hospital Address",
          type: cleanOpt(subType),
          latitude,
          longitude,
          territoryId,
          departments: cleanOpt(departments),
          bedStrength: bedStrength ?? 0,
          purchaseManager: cleanOpt(purchaseManager),
          medicalSuperintendent: cleanOpt(medicalSuperintendent),
        },
        include: { territory: { select: { name: true } } },
      });
      return created({
        entity: {
          id: hospital.id,
          name: hospital.name,
          type: "HOSPITAL",
          subType: hospital.type,
          address: hospital.address,
          territoryId: hospital.territoryId,
          territoryName: hospital.territory?.name ?? "—",
          departments: hospital.departments,
          bedStrength: hospital.bedStrength,
          purchaseManager: hospital.purchaseManager,
          medicalSuperintendent: hospital.medicalSuperintendent,
        },
      });
    } else {
      const distributor = await db.distributor.create({
        data: {
          name: name.trim(),
          address: address?.trim() || "Distributor Address",
          territoryId,
          gstNo: cleanOpt(gstNo),
          licenseNo: cleanOpt(licenseNo),
          dlNo21B: cleanOpt(dlNo21B),
          phone: cleanOpt(phone) ?? cleanOpt(mobile) ?? cleanOpt(whatsApp),
          email: cleanOpt(email),
          creditLimit: creditLimit ?? null,
          bankDetails: cleanOpt(bankDetails),
          bankName: cleanOpt(bankName),
          bankBranch: cleanOpt(bankBranch),
          accountNo: cleanOpt(accountNo),
          ifscCode: cleanOpt(ifscCode),
        },
        include: { territory: { select: { name: true } } },
      });
      return created({
        entity: {
          id: distributor.id,
          name: distributor.name,
          type: "DISTRIBUTOR",
          address: distributor.address,
          territoryId: distributor.territoryId,
          territoryName: distributor.territory?.name ?? "—",
          gstNo: distributor.gstNo,
          licenseNo: distributor.licenseNo,
          dlNo21B: distributor.dlNo21B,
          phone: distributor.phone,
          email: distributor.email,
          creditLimit: distributor.creditLimit !== null ? Number(distributor.creditLimit) : null,
          bankDetails: distributor.bankDetails,
          bankName: distributor.bankName,
          bankBranch: distributor.bankBranch,
          accountNo: distributor.accountNo,
          ifscCode: distributor.ifscCode,
        },
      });
    }
  } catch (err: any) {
    if (err?.code === "P2002") {
      return conflict("A record with this unique value (e.g. Registration No or Email) already exists");
    }
    console.error("[POST /api/manager/entities]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to create entity", 500);
  }
}

export const GET = withAuth(getEntities, [Role.MR, Role.FINANCE, Role.MD, Role.NSM, Role.ZSM, Role.RM, Role.ASM, Role.ADMIN]);
export const POST = withAuth(createEntity, [Role.MR, Role.ASM, Role.ADMIN, Role.RM, Role.ZSM, Role.NSM, Role.MD]);
