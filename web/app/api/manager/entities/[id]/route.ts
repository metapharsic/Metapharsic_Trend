import { creditLimitChangeBlocked, sameLimit } from "@/lib/credit-permission";
import { mergeEmployeeTerritories } from "@/lib/team-scope";
import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, notFound, conflict, apiError, forbidden } from "@/lib/api-response";
import { z } from "zod";

const cleanNullable = (val?: string | null): string | null => {
  if (val === undefined || val === null) return null;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : null;
};

const UpdateEntityBodySchema = z.object({
  name: z.string().min(1).optional(),
  type: z.enum(["DOCTOR", "CHEMIST", "DISTRIBUTOR", "HOSPITAL", "EMPLOYEE"]),
  address: z.string().nullable().optional(),
  subArea: z.string().nullable().optional(),
  beatName: z.string().nullable().optional(),
  subType: z.string().nullable().optional(),
  latitude: z.number().optional(),
  longitude: z.number().optional(),
  territoryId: z.string().uuid().nullable().optional(),
  primarySpecialty: z.string().nullable().optional(),
  secondarySpecialty: z.string().nullable().optional(),
  whatsApp: z.string().nullable().optional(),
  contactPerson: z.string().nullable().optional(),
  licenseNo: z.string().nullable().optional(),
  dlNo21B: z.string().nullable().optional(),
  dlCopyUrl: z.string().nullable().optional(),
  dlExpiryDate: z.string().nullable().optional(),
  dlStatus: z.string().nullable().optional(),
  billingName: z.string().nullable().optional(),
  gstNo: z.string().nullable().optional(),
  creditLimit: z.number().min(0).nullable().optional(),
  departments: z.string().nullable().optional(),
  bedStrength: z.number().int().min(0).nullable().optional(),
  // Extended profile fields
  qualification: z.string().nullable().optional(),
  registrationNo: z.string().nullable().optional(),
  experienceYears: z.number().int().min(0).nullable().optional(),
  mobile: z.string().nullable().optional(),
  email: z.string().nullable().optional(),
  purchaseManager: z.string().nullable().optional(),
  medicalSuperintendent: z.string().nullable().optional(),
  bankDetails: z.string().nullable().optional(),
  bankName: z.string().nullable().optional(),
  bankBranch: z.string().nullable().optional(),
  accountNo: z.string().nullable().optional(),
  ifscCode: z.string().nullable().optional(),
  firstName: z.string().nullable().optional(),
  lastName: z.string().nullable().optional(),
  phone: z.string().nullable().optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
});

async function getEntityDetails(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type"); // DOCTOR, CHEMIST, DISTRIBUTOR, HOSPITAL, EMPLOYEE
    if (req.user.role === Role.MR && type === "EMPLOYEE") {
      return forbidden("Representatives may not view employee dossiers");
    }
    const mrTerrIds =
      req.user.role === Role.MR
        ? mergeEmployeeTerritories(
            await db.employee.findUnique({
              where: { userId: req.user.sub },
              include: {
                territories: { select: { id: true } },
                assignedTerritories: { select: { id: true } },
              },
            })
          ).map((t) => t.id)
        : null;

    if (type === "DOCTOR") {
      const doctor = await db.doctor.findUnique({
        where: { id },
        include: {
          territory: { select: { id: true, name: true, region: true, zone: true } },
          crmProfile: true,
          visits: {
            take: 5,
            orderBy: { createdAt: "desc" },
            include: { employee: { select: { firstName: true, lastName: true } } },
          },
          prescriptionHistories: {
            take: 5,
            orderBy: { month: "desc" },
            include: { product: { select: { name: true } } },
          },
          _count: {
            select: { visits: true, orders: true, ledgers: true },
          },
        },
      });
      if (!doctor) return notFound("Doctor not found");
      if (mrTerrIds && !mrTerrIds.includes(doctor.territoryId)) {
        return forbidden("You may only view doctors in your assigned territories");
      }

      return ok({
        entity: {
          id: doctor.id,
          name: doctor.fullName,
          fullName: doctor.fullName,
          type: "DOCTOR",
          address: doctor.clinicAddress,
          clinicAddress: doctor.clinicAddress,
          subArea: doctor.subArea,
          beatName: doctor.beatName,
          territoryId: doctor.territoryId,
          territoryName: doctor.territory?.name ?? "—",
          territory: doctor.territory,
          primarySpecialty: doctor.primarySpecialty,
          secondarySpecialty: doctor.secondarySpecialty,
          qualification: doctor.qualification,
          registrationNo: doctor.registrationNo,
          experienceYears: doctor.experienceYears,
          whatsApp: doctor.whatsApp,
          mobile: doctor.mobile,
          email: doctor.email,
          dpsScore: doctor.dpsScore,
          dpsTier: doctor.dpsTier,
          requiredMonthlyVisits: doctor.requiredMonthlyVisits,
          crmProfile: doctor.crmProfile,
          recentVisits: doctor.visits,
          recentPrescriptions: doctor.prescriptionHistories,
          metrics: {
            totalVisits: doctor._count.visits,
            totalOrders: doctor._count.orders,
            totalLedgers: doctor._count.ledgers,
          },
        },
      });
    } else if (type === "CHEMIST") {
      const chemist = await db.chemist.findUnique({
        where: { id },
        include: {
          territory: { select: { id: true, name: true, region: true, zone: true } },
          orders: {
            take: 5,
            orderBy: { createdAt: "desc" },
            select: { id: true, status: true, createdAt: true },
          },
          visits: {
            take: 5,
            orderBy: { createdAt: "desc" },
            include: { employee: { select: { firstName: true, lastName: true } } },
          },
          _count: {
            select: { visits: true, orders: true, collections: true, claims: true },
          },
        },
      });
      if (!chemist) return notFound("Chemist not found");

      return ok({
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
          territory: chemist.territory,
          contactPerson: chemist.contactPerson,
          licenseNo: chemist.licenseNo,
          dlCopyUrl: chemist.dlCopyUrl,
          dlExpiryDate: chemist.dlExpiryDate,
          dlStatus: chemist.dlStatus || (chemist.dlCopyUrl ? "VERIFIED" : "MISSING"),
          billingName: chemist.billingName,
          gstNo: chemist.gstNo,
          creditLimit: chemist.creditLimit !== null ? Number(chemist.creditLimit) : null,
          mobile: chemist.mobile,
          email: chemist.email,
          recentOrders: chemist.orders,
          recentVisits: chemist.visits,
          metrics: {
            totalVisits: chemist._count.visits,
            totalOrders: chemist._count.orders,
            totalCollections: chemist._count.collections,
          },
        },
      });
    } else if (type === "DISTRIBUTOR") {
      const distributor = await db.distributor.findUnique({
        where: { id },
        include: {
          territory: { select: { id: true, name: true, region: true, zone: true } },
          orders: {
            take: 5,
            orderBy: { createdAt: "desc" },
            select: { id: true, status: true, createdAt: true },
          },
          _count: {
            select: { orders: true, claims: true },
          },
        },
      });
      if (!distributor) return notFound("Distributor not found");

      return ok({
        entity: {
          id: distributor.id,
          name: distributor.name,
          type: "DISTRIBUTOR",
          address: distributor.address,
          territoryId: distributor.territoryId,
          territoryName: distributor.territory?.name ?? "—",
          territory: distributor.territory,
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
          recentOrders: distributor.orders,
          metrics: {
            totalOrders: distributor._count.orders,
            totalClaims: distributor._count.claims,
          },
        },
      });
    } else if (type === "HOSPITAL") {
      const hospital = await db.hospital.findUnique({
        where: { id },
        include: {
          territory: { select: { id: true, name: true, region: true, zone: true } },
          tenders: {
            take: 5,
            orderBy: { createdAt: "desc" },
            include: { product: { select: { name: true } } },
          },
          visits: {
            take: 5,
            orderBy: { createdAt: "desc" },
            include: { employee: { select: { firstName: true, lastName: true } } },
          },
          _count: {
            select: { visits: true, tenders: true, formularyEntries: true },
          },
        },
      });
      if (!hospital) return notFound("Hospital not found");

      return ok({
        entity: {
          id: hospital.id,
          name: hospital.name,
          type: "HOSPITAL",
          subType: hospital.type,
          address: hospital.address,
          territoryId: hospital.territoryId,
          territoryName: hospital.territory?.name ?? "—",
          territory: hospital.territory,
          departments: hospital.departments,
          bedStrength: hospital.bedStrength,
          purchaseManager: hospital.purchaseManager,
          medicalSuperintendent: hospital.medicalSuperintendent,
          recentTenders: hospital.tenders,
          recentVisits: hospital.visits,
          metrics: {
            totalVisits: hospital._count.visits,
            totalTenders: hospital._count.tenders,
          },
        },
      });
    } else if (type === "EMPLOYEE") {
      const employee = await db.employee.findUnique({
        where: { id },
        include: {
          user: { select: { id: true, email: true, role: true, isActive: true, createdAt: true } },
          territories: { select: { id: true, name: true, region: true, zone: true } },
          assignedTerritories: { select: { id: true, name: true, region: true, zone: true } },
          manager: { select: { id: true, firstName: true, lastName: true, user: { select: { role: true } } } },
          subordinates: { select: { id: true, firstName: true, lastName: true, user: { select: { role: true } } } },
          _count: {
            select: { visits: true, orders: true, tourPlans: true, attendances: true },
          },
        },
      });
      if (!employee) return notFound("Employee not found");
      const mergedEmpTerritories = mergeEmployeeTerritories(employee);

      return ok({
        entity: {
          id: employee.id,
          name: `${employee.firstName} ${employee.lastName}`,
          firstName: employee.firstName,
          lastName: employee.lastName,
          type: "EMPLOYEE",
          address: mergedEmpTerritories.map((t) => t.name).join(", ") || "No territory assigned",
          territoryId: mergedEmpTerritories[0]?.id ?? null,
          territories: mergedEmpTerritories,
          role: employee.user.role,
          email: employee.user.email,
          phone: employee.phone,
          isActive: employee.user.isActive,
          manager: employee.manager ? `${employee.manager.firstName} ${employee.manager.lastName}` : null,
          subordinatesCount: employee.subordinates.length,
          metrics: {
            totalVisits: employee._count.visits,
            totalOrders: employee._count.orders,
            totalTourPlans: employee._count.tourPlans,
            totalAttendances: employee._count.attendances,
          },
        },
      });
    } else {
      return badRequest("Invalid type parameter");
    }
  } catch (err) {
    console.error("[GET /api/manager/entities/[id]]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch entity details", 500);
  }
}

async function updateEntity(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const body = await req.json();
    const parsed = UpdateEntityBodySchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const { type } = parsed.data;
    if (req.user.role === Role.MR && type === "EMPLOYEE") {
      return badRequest("Medical Representatives cannot modify employee internal records");
    }

    if (creditLimitChangeBlocked(req.user.role, parsed.data.creditLimit)) {
      const current =
        type === "CHEMIST"
          ? await db.chemist.findUnique({ where: { id }, select: { creditLimit: true } })
          : type === "DISTRIBUTOR"
            ? await db.distributor.findUnique({ where: { id }, select: { creditLimit: true } })
            : null;
      if (current && !sameLimit(current.creditLimit, parsed.data.creditLimit)) {
        return forbidden("Only Admin, MD or Finance may change a credit limit");
      }
    }

    const {
      name,
      address,
      subArea,
      beatName,
      subType,
      latitude,
      longitude,
      territoryId,
      primarySpecialty,
      secondarySpecialty,
      whatsApp,
      contactPerson,
      licenseNo,
      dlNo21B,
      dlCopyUrl,
      dlExpiryDate,
      dlStatus,
      billingName,
      gstNo,
      creditLimit,
      departments,
      bedStrength,
      qualification,
      registrationNo,
      experienceYears,
      mobile,
      email,
      purchaseManager,
      medicalSuperintendent,
      bankDetails,
      bankName,
      bankBranch,
      accountNo,
      ifscCode,
      firstName,
      lastName,
      phone,
      role,
      isActive,
    } = parsed.data;

    if (type === "DOCTOR") {
      const doctor = await db.doctor.findUnique({ where: { id } });
      if (!doctor) return notFound("Doctor not found");
      if (req.user.role === Role.MR) {
        const emp = await db.employee.findUnique({
          where: { userId: req.user.sub },
          include: {
            territories: { select: { id: true } },
            assignedTerritories: { select: { id: true } },
          },
        });
        const mrTerrIds = mergeEmployeeTerritories(emp).map((t) => t.id);
        if (!mrTerrIds.includes(doctor.territoryId)) {
          return forbidden("You may only update doctors in your assigned territories");
        }
      }

      const updated = await db.doctor.update({
        where: { id },
        data: {
          ...(name !== undefined && name.trim() ? { fullName: name.trim() } : {}),
          ...(address !== undefined && address && address.trim() ? { clinicAddress: address.trim() } : {}),
          ...(subArea !== undefined ? { subArea: cleanNullable(subArea) } : {}),
          ...(beatName !== undefined ? { beatName: cleanNullable(beatName) } : {}),
          ...(latitude !== undefined ? { latitude } : {}),
          ...(longitude !== undefined ? { longitude } : {}),
          ...(territoryId ? { territoryId } : {}),
          ...(primarySpecialty !== undefined && primarySpecialty && primarySpecialty.trim()
            ? { primarySpecialty: primarySpecialty.trim() }
            : {}),
          ...(secondarySpecialty !== undefined ? { secondarySpecialty: cleanNullable(secondarySpecialty) } : {}),
          ...(whatsApp !== undefined ? { whatsApp: cleanNullable(whatsApp) } : {}),
          ...(qualification !== undefined ? { qualification: cleanNullable(qualification) } : {}),
          ...(registrationNo !== undefined ? { registrationNo: cleanNullable(registrationNo) } : {}),
          ...(experienceYears !== undefined ? { experienceYears } : {}),
          ...(mobile !== undefined ? { mobile: cleanNullable(mobile) } : {}),
          ...(email !== undefined ? { email: cleanNullable(email) } : {}),
        },
        include: { territory: { select: { name: true } } },
      });
      return ok({
        entity: {
          id: updated.id,
          name: updated.fullName,
          type: "DOCTOR",
          address: updated.clinicAddress,
          subArea: updated.subArea,
          beatName: updated.beatName,
          territoryId: updated.territoryId,
          territoryName: updated.territory?.name ?? "—",
          primarySpecialty: updated.primarySpecialty,
          secondarySpecialty: updated.secondarySpecialty,
          qualification: updated.qualification,
          registrationNo: updated.registrationNo,
          experienceYears: updated.experienceYears,
          whatsApp: updated.whatsApp,
          mobile: updated.mobile,
          email: updated.email,
        },
      });
    } else if (type === "CHEMIST") {
      const chemist = await db.chemist.findUnique({ where: { id } });
      if (!chemist) return notFound("Chemist not found");

      const resolvedMobile =
        mobile !== undefined ? cleanNullable(mobile) : whatsApp !== undefined ? cleanNullable(whatsApp) : undefined;
      const parsedExpiry =
        dlExpiryDate !== undefined
          ? dlExpiryDate && dlExpiryDate.trim()
            ? new Date(dlExpiryDate)
            : null
          : undefined;

      const updated = await db.chemist.update({
        where: { id },
        data: {
          ...(name !== undefined && name.trim() ? { name: name.trim() } : {}),
          ...(address !== undefined && address && address.trim() ? { address: address.trim() } : {}),
          ...(subArea !== undefined ? { subArea: cleanNullable(subArea) } : {}),
          ...(beatName !== undefined ? { beatName: cleanNullable(beatName) } : {}),
          ...(subType !== undefined && subType && subType.trim() ? { type: subType.trim() } : {}),
          ...(latitude !== undefined ? { latitude } : {}),
          ...(longitude !== undefined ? { longitude } : {}),
          ...(territoryId ? { territoryId } : {}),
          ...(contactPerson !== undefined ? { contactPerson: cleanNullable(contactPerson) || "Owner" } : {}),
          ...(licenseNo !== undefined ? { licenseNo: cleanNullable(licenseNo) } : {}),
          ...(dlCopyUrl !== undefined ? { dlCopyUrl: cleanNullable(dlCopyUrl) } : {}),
          ...(parsedExpiry !== undefined && (parsedExpiry === null || !Number.isNaN(parsedExpiry.getTime()))
            ? { dlExpiryDate: parsedExpiry }
            : {}),
          ...(dlStatus !== undefined ? { dlStatus: cleanNullable(dlStatus) } : {}),
          ...(billingName !== undefined ? { billingName: cleanNullable(billingName) } : {}),
          ...(gstNo !== undefined ? { gstNo: cleanNullable(gstNo) } : {}),
          ...(creditLimit !== undefined ? { creditLimit } : {}),
          ...(resolvedMobile !== undefined ? { mobile: resolvedMobile } : {}),
          ...(email !== undefined ? { email: cleanNullable(email) } : {}),
        },
        include: { territory: { select: { name: true } } },
      });
      return ok({
        entity: {
          id: updated.id,
          name: updated.name,
          type: "CHEMIST",
          subType: updated.type,
          address: updated.address,
          subArea: updated.subArea,
          beatName: updated.beatName,
          territoryId: updated.territoryId,
          territoryName: updated.territory?.name ?? "—",
          contactPerson: updated.contactPerson,
          licenseNo: updated.licenseNo,
          dlCopyUrl: updated.dlCopyUrl,
          dlExpiryDate: updated.dlExpiryDate,
          dlStatus: updated.dlStatus || (updated.dlCopyUrl ? "VERIFIED" : "MISSING"),
          billingName: updated.billingName,
          gstNo: updated.gstNo,
          creditLimit: updated.creditLimit !== null ? Number(updated.creditLimit) : null,
          mobile: updated.mobile,
          email: updated.email,
        },
      });
    } else if (type === "DISTRIBUTOR") {
      const distributor = await db.distributor.findUnique({ where: { id } });
      if (!distributor) return notFound("Distributor not found");

      const resolvedPhone =
        phone !== undefined
          ? cleanNullable(phone)
          : mobile !== undefined
          ? cleanNullable(mobile)
          : whatsApp !== undefined
          ? cleanNullable(whatsApp)
          : undefined;

      const updated = await db.distributor.update({
        where: { id },
        data: {
          ...(name !== undefined && name.trim() ? { name: name.trim() } : {}),
          ...(address !== undefined && address && address.trim() ? { address: address.trim() } : {}),
          ...(territoryId ? { territoryId } : {}),
          ...(gstNo !== undefined ? { gstNo: cleanNullable(gstNo) } : {}),
          ...(licenseNo !== undefined ? { licenseNo: cleanNullable(licenseNo) } : {}),
          ...(dlNo21B !== undefined ? { dlNo21B: cleanNullable(dlNo21B) } : {}),
          ...(resolvedPhone !== undefined ? { phone: resolvedPhone } : {}),
          ...(email !== undefined ? { email: cleanNullable(email) } : {}),
          ...(creditLimit !== undefined ? { creditLimit } : {}),
          ...(bankDetails !== undefined ? { bankDetails: cleanNullable(bankDetails) } : {}),
          ...(bankName !== undefined ? { bankName: cleanNullable(bankName) } : {}),
          ...(bankBranch !== undefined ? { bankBranch: cleanNullable(bankBranch) } : {}),
          ...(accountNo !== undefined ? { accountNo: cleanNullable(accountNo) } : {}),
          ...(ifscCode !== undefined ? { ifscCode: cleanNullable(ifscCode) } : {}),
        },
        include: { territory: { select: { name: true } } },
      });
      return ok({
        entity: {
          id: updated.id,
          name: updated.name,
          type: "DISTRIBUTOR",
          address: updated.address,
          territoryId: updated.territoryId,
          territoryName: updated.territory?.name ?? "—",
          gstNo: updated.gstNo,
          licenseNo: updated.licenseNo,
          dlNo21B: updated.dlNo21B,
          phone: updated.phone,
          email: updated.email,
          creditLimit: updated.creditLimit !== null ? Number(updated.creditLimit) : null,
          bankDetails: updated.bankDetails,
          bankName: updated.bankName,
          bankBranch: updated.bankBranch,
          accountNo: updated.accountNo,
          ifscCode: updated.ifscCode,
        },
      });
    } else if (type === "HOSPITAL") {
      const hospital = await db.hospital.findUnique({ where: { id } });
      if (!hospital) return notFound("Hospital not found");

      const updated = await db.hospital.update({
        where: { id },
        data: {
          ...(name !== undefined && name.trim() ? { name: name.trim() } : {}),
          ...(address !== undefined && address && address.trim() ? { address: address.trim() } : {}),
          ...(subType !== undefined ? { type: cleanNullable(subType) } : {}),
          ...(latitude !== undefined ? { latitude } : {}),
          ...(longitude !== undefined ? { longitude } : {}),
          ...(territoryId ? { territoryId } : {}),
          ...(departments !== undefined ? { departments: cleanNullable(departments) } : {}),
          ...(bedStrength !== undefined ? { bedStrength: bedStrength ?? 0 } : {}),
          ...(purchaseManager !== undefined ? { purchaseManager: cleanNullable(purchaseManager) } : {}),
          ...(medicalSuperintendent !== undefined ? { medicalSuperintendent: cleanNullable(medicalSuperintendent) } : {}),
        },
        include: { territory: { select: { name: true } } },
      });
      return ok({
        entity: {
          id: updated.id,
          name: updated.name,
          type: "HOSPITAL",
          subType: updated.type,
          address: updated.address,
          territoryId: updated.territoryId,
          territoryName: updated.territory?.name ?? "—",
          departments: updated.departments,
          bedStrength: updated.bedStrength,
          purchaseManager: updated.purchaseManager,
          medicalSuperintendent: updated.medicalSuperintendent,
        },
      });
    } else if (type === "EMPLOYEE") {
      const employee = await db.employee.findUnique({
        where: { id },
        include: { user: true, territories: true },
      });
      if (!employee) return notFound("Employee not found");

      const isStaffAdmin = req.user.role === Role.ADMIN || req.user.role === Role.MD;
      if (!isStaffAdmin && isActive !== undefined && isActive !== employee.user.isActive) {
        return forbidden("Only Admin or MD may activate or deactivate staff");
      }

      const [fn, ...rest] = (name || "").trim().split(" ");
      const inferredFirst = firstName || (name ? fn : undefined);
      const inferredLast = lastName || (name ? (rest.join(" ") || "") : undefined);

      const updatedEmployee = await db.$transaction(async (tx) => {
        if (territoryId) {
          await tx.employee.update({
            where: { id },
            data: { assignedTerritories: { connect: [{ id: territoryId }] } },
          });
          await tx.territory.updateMany({
            where: { id: territoryId, employeeId: null },
            data: { employeeId: id },
          });
        } else if (territoryId === null) {
          await tx.employee.update({
            where: { id },
            data: { assignedTerritories: { set: [] } },
          });
          await tx.territory.updateMany({
            where: { employeeId: id },
            data: { employeeId: null },
          });
        }

        const emp = await tx.employee.update({
          where: { id },
          data: {
            ...(inferredFirst ? { firstName: inferredFirst } : {}),
            ...(inferredLast !== undefined ? { lastName: inferredLast } : {}),
            ...(phone || mobile ? { phone: (phone || mobile)! } : {}),
          },
          include: {
            user: { select: { email: true, role: true, isActive: true } },
            territories: { select: { id: true, name: true } },
            assignedTerritories: { select: { id: true, name: true } },
          },
        });

        if (role && isStaffAdmin) {
          await tx.user.update({
            where: { id: employee.userId },
            data: { role, ...(isActive !== undefined ? { isActive } : {}) },
          });
        } else if (isActive !== undefined) {
          await tx.user.update({
            where: { id: employee.userId },
            data: { isActive },
          });
        }

        return emp;
      });
      const updatedTerritories = mergeEmployeeTerritories(updatedEmployee);

      return ok({
        entity: {
          id: updatedEmployee.id,
          name: `${updatedEmployee.firstName} ${updatedEmployee.lastName}`,
          type: "EMPLOYEE",
          address: updatedTerritories.map((t) => t.name).join(", ") || null,
          territoryId: updatedTerritories[0]?.id ?? null,
          role: role || updatedEmployee.user.role,
          email: updatedEmployee.user.email,
          phone: updatedEmployee.phone,
          isActive: isActive !== undefined ? isActive : updatedEmployee.user.isActive,
        },
      });
    } else {
      return badRequest("Invalid type parameter");
    }
  } catch (err: any) {
    if (err?.code === "P2002") {
      return conflict("A record with this unique value (e.g. Registration No or Email) already exists");
    }
    console.error("[PUT /api/manager/entities/[id]]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to update entity", 500);
  }
}

async function deactivateEntity(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type"); // DOCTOR, CHEMIST, DISTRIBUTOR, HOSPITAL, EMPLOYEE
    if (req.user.role === Role.MR && type === "EMPLOYEE") {
      return forbidden("Representatives may not view employee dossiers");
    }
    const mrTerrIds =
      req.user.role === Role.MR
        ? mergeEmployeeTerritories(
            await db.employee.findUnique({
              where: { userId: req.user.sub },
              include: {
                territories: { select: { id: true } },
                assignedTerritories: { select: { id: true } },
              },
            })
          ).map((t) => t.id)
        : null;

    if (type === "DOCTOR") {
      const doctor = await db.doctor.findUnique({ where: { id } });
      if (!doctor) return notFound("Doctor not found");
      if (req.user.role === Role.MR) {
        const emp = await db.employee.findUnique({
          where: { userId: req.user.sub },
          include: {
            territories: { select: { id: true } },
            assignedTerritories: { select: { id: true } },
          },
        });
        const mrTerrIds = mergeEmployeeTerritories(emp).map((t) => t.id);
        if (!mrTerrIds.includes(doctor.territoryId)) {
          return forbidden("You may only update doctors in your assigned territories");
        }
      }
      await db.doctor.delete({ where: { id } });
      return ok({ message: "Doctor deleted" });
    } else if (type === "CHEMIST") {
      const chemist = await db.chemist.findUnique({ where: { id } });
      if (!chemist) return notFound("Chemist not found");
      await db.chemist.delete({ where: { id } });
      return ok({ message: "Chemist deleted" });
    } else if (type === "DISTRIBUTOR") {
      const distributor = await db.distributor.findUnique({ where: { id } });
      if (!distributor) return notFound("Distributor not found");
      await db.distributor.delete({ where: { id } });
      return ok({ message: "Distributor deleted" });
    } else if (type === "HOSPITAL") {
      const hospital = await db.hospital.findUnique({ where: { id } });
      if (!hospital) return notFound("Hospital not found");
      await db.hospital.delete({ where: { id } });
      return ok({ message: "Hospital deleted" });
    } else if (type === "EMPLOYEE") {
      if (req.user.role !== Role.ADMIN && req.user.role !== Role.MD) {
        return forbidden("Only Admin or MD may deactivate or delete staff");
      }
      const employee = await db.employee.findUnique({
        where: { id },
        include: {
          user: true,
          _count: {
            select: { visits: true, orders: true, attendances: true, tourPlans: true },
          },
        },
      });
      if (!employee) return notFound("Employee not found");

      const totalHistory =
        employee._count.visits +
        employee._count.orders +
        employee._count.attendances +
        employee._count.tourPlans;

      if (totalHistory > 0) {
        await db.user.update({
          where: { id: employee.userId },
          data: { isActive: false },
        });
        return ok({ message: "Employee deactivated (preserved field & order history)" });
      }

      await db.$transaction(async (tx) => {
        await tx.employee.delete({ where: { id } });
        await tx.user.delete({ where: { id: employee.userId } });
      });
      return ok({ message: "Employee permanently deleted" });
    } else {
      return badRequest("Invalid type parameter");
    }
  } catch (err: any) {
    if (err?.code === "P2003") {
      return badRequest("Cannot delete: this record has linked visits, orders, or invoices. Remove or reassign those first.");
    }
    console.error("[DELETE /api/manager/entities/[id]]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to delete entity", 500);
  }
}

const ALL_MANAGERS = [Role.ADMIN, Role.MD, Role.NSM, Role.ZSM, Role.RM, Role.ASM];

export const GET = withAuth(getEntityDetails, [...ALL_MANAGERS, Role.FINANCE, Role.MR]);
export const PUT = withAuth(updateEntity, [...ALL_MANAGERS, Role.FINANCE, Role.MR]);
export const DELETE = withAuth(deactivateEntity, ALL_MANAGERS);

