import { db } from "@/lib/db";
import { LeadStatus, Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { PaginationSchema } from "@/lib/validators";
import { asmTeamIds } from "@/lib/team-scope";
import { ok, unauthorized, forbidden, notFound, apiError, badRequest } from "@/lib/api-response";

const MANAGER_ROLES: Role[] = [Role.ASM, Role.RM, Role.ZSM, Role.NSM, Role.MD, Role.ADMIN];
const VALID_STATUSES: LeadStatus[] = ["NEW", "IN_PROGRESS", "CONVERTED", "LOST"];

async function getLeads(req: AuthedRequest) {
  try {
    const url = new URL(req.url);
    const requestedEmployeeId = url.searchParams.get("employeeId");
    const isManager = MANAGER_ROLES.includes(req.user.role as Role);
    if (requestedEmployeeId && !isManager) {
      return forbidden("You may only view your own leads");
    }

    const teamAllowed = await asmTeamIds(req.user);
    let employeeWhere: { employeeId?: string | { in: string[] } } = {};

    if (requestedEmployeeId) {
      const employee = await db.employee.findUnique({ where: { id: requestedEmployeeId }, select: { id: true } });
      if (!employee) return notFound("Employee not found");
      if (teamAllowed && !teamAllowed.includes(employee.id)) {
        return forbidden("You may only view leads for your own team");
      }
      employeeWhere = { employeeId: employee.id };
    } else if (!isManager) {
      const employee = await db.employee.findUnique({ where: { userId: req.user.sub }, select: { id: true } });
      if (!employee) return unauthorized("Employee record not found");
      employeeWhere = { employeeId: employee.id };
    } else if (teamAllowed) {
      employeeWhere = { employeeId: { in: teamAllowed } };
    }

    const statusParam = url.searchParams.get("status")?.trim().toUpperCase();
    let statusFilter: LeadStatus | undefined;
    if (statusParam) {
      if (!VALID_STATUSES.includes(statusParam as LeadStatus)) {
        return badRequest(`Invalid status filter: ${statusParam}`);
      }
      statusFilter = statusParam as LeadStatus;
    }

    const search = url.searchParams.get("search")?.trim() || undefined;
    const beatName = url.searchParams.get("beatName")?.trim() || undefined;

    const rawParams = {
      page: url.searchParams.get("page") || "1",
      limit: url.searchParams.get("limit") || "50",
    };
    const parsed = PaginationSchema.safeParse(rawParams);
    if (!parsed.success) return badRequest("Invalid pagination parameters");
    const { page, limit } = parsed.data;

    const andFilters: any[] = [];
    if (search) {
      andFilters.push({
        OR: [
          { details: { contains: search, mode: "insensitive" } },
          { followUpAction: { contains: search, mode: "insensitive" } },
          { visit: { purpose: { contains: search, mode: "insensitive" } } },
          { visit: { feedback: { contains: search, mode: "insensitive" } } },
          { visit: { doctor: { fullName: { contains: search, mode: "insensitive" } } } },
          { visit: { doctor: { subArea: { contains: search, mode: "insensitive" } } } },
          { visit: { doctor: { beatName: { contains: search, mode: "insensitive" } } } },
          { visit: { doctor: { territory: { name: { contains: search, mode: "insensitive" } } } } },
          { visit: { chemist: { name: { contains: search, mode: "insensitive" } } } },
          { visit: { chemist: { subArea: { contains: search, mode: "insensitive" } } } },
          { visit: { chemist: { beatName: { contains: search, mode: "insensitive" } } } },
          { visit: { chemist: { territory: { name: { contains: search, mode: "insensitive" } } } } },
          { visit: { hospital: { name: { contains: search, mode: "insensitive" } } } },
          { visit: { hospital: { territory: { name: { contains: search, mode: "insensitive" } } } } },
        ],
      });
    }

    if (beatName && beatName !== "ALL") {
      andFilters.push({
        OR: [
          { visit: { doctor: { beatName: { equals: beatName, mode: "insensitive" } } } },
          { visit: { chemist: { beatName: { equals: beatName, mode: "insensitive" } } } },
        ],
      });
    }

    const baseWhere: any = {
      ...employeeWhere,
      ...(andFilters.length > 0 ? { AND: andFilters } : {}),
    };
    const where: any = {
      ...baseWhere,
      ...(statusFilter ? { status: statusFilter } : {}),
    };

    const [leads, total, newCount, inProgressCount, convertedCount, lostCount, beatDoctors, beatChemists] =
      await Promise.all([
        db.lead.findMany({
          where,
          skip: (page - 1) * limit,
          take: limit,
          orderBy: { createdAt: "desc" },
          include: {
            visit: {
              select: {
                id: true,
                purpose: true,
                feedback: true,
                receptiveness: true,
                cqsScore: true,
                boxesPlaced: true,
                createdAt: true,
                doctorId: true,
                chemistId: true,
                hospitalId: true,
                doctor: {
                  select: {
                    id: true,
                    fullName: true,
                    primarySpecialty: true,
                    clinicAddress: true,
                    subArea: true,
                    beatName: true,
                    territory: { select: { name: true } },
                  },
                },
                chemist: {
                  select: {
                    id: true,
                    name: true,
                    contactPerson: true,
                    address: true,
                    subArea: true,
                    beatName: true,
                    territory: { select: { name: true } },
                  },
                },
                hospital: {
                  select: {
                    id: true,
                    name: true,
                    type: true,
                    address: true,
                    territory: { select: { name: true } },
                  },
                },
              },
            },
            employee: { select: { id: true, firstName: true, lastName: true } },
          },
        }),
        db.lead.count({ where }),
        db.lead.count({ where: { ...baseWhere, status: "NEW" } }),
        db.lead.count({ where: { ...baseWhere, status: "IN_PROGRESS" } }),
        db.lead.count({ where: { ...baseWhere, status: "CONVERTED" } }),
        db.lead.count({ where: { ...baseWhere, status: "LOST" } }),
        db.doctor.findMany({ where: { beatName: { not: null } }, select: { beatName: true }, distinct: ["beatName"] }),
        db.chemist.findMany({ where: { beatName: { not: null } }, select: { beatName: true }, distinct: ["beatName"] }),
      ]);

    // Sync matched commercial orders & invoices for the returned page's target accounts
    const chemistIds = Array.from(new Set(leads.map((l) => l.visit.chemistId).filter(Boolean) as string[]));
    const doctorIds = Array.from(new Set(leads.map((l) => l.visit.doctorId).filter(Boolean) as string[]));
    const orderOr: any[] = [];
    if (chemistIds.length > 0) orderOr.push({ chemistId: { in: chemistIds } });
    if (doctorIds.length > 0) orderOr.push({ doctorId: { in: doctorIds } });

    const matchedOrders = orderOr.length > 0
      ? await db.order.findMany({
          where: {
            OR: orderOr,
            status: { not: "CANCELLED" },
            ...(!isManager ? employeeWhere : {}),
          },
          select: {
            id: true,
            employeeId: true,
            chemistId: true,
            doctorId: true,
            invoice: { select: { invoiceNo: true, grandTotal: true, amount: true, paid: true, createdAt: true } },
          },
        })
      : [];

    const ordersByChemist = new Map<string, typeof matchedOrders>();
    const ordersByDoctor = new Map<string, typeof matchedOrders>();
    for (const o of matchedOrders) {
      if (o.chemistId) {
        const list = ordersByChemist.get(o.chemistId) || [];
        list.push(o);
        ordersByChemist.set(o.chemistId, list);
      }
      if (o.doctorId) {
        const list = ordersByDoctor.get(o.doctorId) || [];
        list.push(o);
        ordersByDoctor.set(o.doctorId, list);
      }
    }

    const overallTotal = newCount + inProgressCount + convertedCount + lostCount;
    const conversionRate = overallTotal > 0 ? Math.round((convertedCount / overallTotal) * 100) : 0;

    const availableBeats = Array.from(
      new Set([
        ...beatDoctors.map((d) => d.beatName?.trim()).filter(Boolean),
        ...beatChemists.map((c) => c.beatName?.trim()).filter(Boolean),
      ] as string[])
    ).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

    const mappedLeads = leads.map((l) => {
      const targetName = l.visit.doctor?.fullName || l.visit.chemist?.name || l.visit.hospital?.name || "Target Contact";
      const targetType = l.visit.doctor ? "DOCTOR" : l.visit.chemist ? "CHEMIST" : l.visit.hospital ? "HOSPITAL" : "PROSPECT";
      const subArea = l.visit.doctor?.subArea || l.visit.chemist?.subArea || null;
      const beat = l.visit.doctor?.beatName || l.visit.chemist?.beatName || null;
      const territoryName =
        l.visit.doctor?.territory?.name ||
        l.visit.chemist?.territory?.name ||
        l.visit.hospital?.territory?.name ||
        null;

      const relOrders = l.visit.chemistId
        ? ordersByChemist.get(l.visit.chemistId) || []
        : l.visit.doctorId
        ? ordersByDoctor.get(l.visit.doctorId) || []
        : [];
      const invoices = relOrders.map((o) => o.invoice).filter(Boolean) as NonNullable<typeof relOrders[number]["invoice"]>[];
      const latestInv = [...invoices].sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
      const totalInvoicedValue = invoices.reduce((sum, inv) => sum + Number(inv.grandTotal ?? inv.amount ?? 0), 0);

      return {
        ...l,
        employeeName: `${l.employee.firstName} ${l.employee.lastName}`,
        targetName,
        targetType,
        subArea,
        beatName: beat,
        territoryName,
        cqsScore: l.visit.cqsScore,
        boxesPlaced: l.visit.boxesPlaced,
        matchedOrdersCount: relOrders.length,
        matchedInvoicesCount: invoices.length,
        totalInvoicedValue: Math.round(totalInvoicedValue * 100) / 100,
        lastInvoiceNo: latestInv?.invoiceNo ?? null,
        hasUnpaidInvoice: invoices.some((inv) => !inv.paid),
      };
    });

    return ok({
      leads: mappedLeads,
      availableBeats,
      total,
      page,
      limit,
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      summary: {
        total: overallTotal,
        new: newCount,
        inProgress: inProgressCount,
        converted: convertedCount,
        lost: lostCount,
        conversionRate,
      },
    });
  } catch (err) {
    console.error("[GET /api/mr/leads]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch leads", 500);
  }
}

export const GET = withAuth(getLeads, [Role.MR, ...MANAGER_ROLES]);
