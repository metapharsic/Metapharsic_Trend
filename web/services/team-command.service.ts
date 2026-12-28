import {
  OrderStatus,
  PrismaClient,
  Role,
  TourPlanStatus,
} from "@prisma/client";
import { resolveTeam, membersWithRole } from "@/lib/hierarchy";
import { mergeEmployeeTerritories, territoryMembershipFilter } from "@/lib/team-scope";
import {
  aggregateTeamCommandData,
  resolveTeamCommandPeriod,
  type TeamCommandPayload,
} from "@/lib/team-command-logic";

export const COMMAND_ALLOWED_ROLES: readonly Role[] = [
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
];

const MANAGER_DROPDOWN_ROLES: readonly Role[] = [
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
];

export interface TeamCommandQueryParams {
  preset?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  managerId?: string | null;
  territoryId?: string | null;
  territoryIds?: string[];
  employeeIds?: string[];
  includeCallLogs?: boolean;
  now?: Date;
}

export interface TeamCommandFilterOptions {
  managers: Array<{ id: string; name: string; role: Role }>;
  territories: Array<{ id: string; name: string; region: string; zone: string }>;
}

export interface TeamCommandServiceResult {
  payload: TeamCommandPayload;
  filterOptions: TeamCommandFilterOptions;
  caller: {
    userId: string;
    role: Role;
    name: string;
    employeeId: string | null;
    isGlobalScope: boolean;
  };
}

export class TeamCommandAccessError extends Error {
  status: number;
  code: string;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/**
 * Strictly READ-ONLY snapshot loader for Team Field Command and Selective Reports.
 * Zero DB mutations anywhere in this service.
 */
export async function getTeamCommandSnapshot(
  db: PrismaClient,
  user: { sub: string; role: Role | string; email?: string },
  params: TeamCommandQueryParams = {}
): Promise<TeamCommandServiceResult> {
  const role = user.role as Role;
  if (!COMMAND_ALLOWED_ROLES.includes(role)) {
    throw new TeamCommandAccessError("FORBIDDEN", "Manager access required", 403);
  }

  let period;
  try {
    period = resolveTeamCommandPeriod({
      preset: params.preset,
      startDate: params.startDate,
      endDate: params.endDate,
      now: params.now,
    });
  } catch (err) {
    throw new TeamCommandAccessError(
      "BAD_REQUEST",
      err instanceof Error ? err.message : "Invalid date window",
      400
    );
  }

  const isGlobalScope = role === Role.ADMIN || role === Role.MD;

  const callerEmployee = await db.employee.findUnique({
    where: { userId: user.sub },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      user: { select: { role: true } },
    },
  });

  if (!isGlobalScope && !callerEmployee) {
    throw new TeamCommandAccessError("UNAUTHORIZED", "Employee record not found", 401);
  }

  // Determine authorized org subtree for managers, or all active/inactive MRs for ADMIN/MD.
  let allowedMrIdSet: Set<string> | null = null;
  let allowedManagerOptions: Array<{ id: string; name: string; role: Role }> = [];

  if (isGlobalScope) {
    const allManagers = await db.employee.findMany({
      where: { user: { role: { in: [...MANAGER_DROPDOWN_ROLES] } } },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        user: { select: { role: true } },
      },
      orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
    });
    allowedManagerOptions = allManagers.map((m) => ({
      id: m.id,
      name: `${m.firstName} ${m.lastName}`.trim(),
      role: m.user.role,
    }));
  } else if (callerEmployee) {
    const subtree = await resolveTeam(db, callerEmployee.id);
    const subordinateMrs = membersWithRole(subtree, Role.MR);
    allowedMrIdSet = new Set(subordinateMrs.map((m) => m.id));

    const subtreeManagers = subtree.filter((m) =>
      MANAGER_DROPDOWN_ROLES.includes(m.role as Role)
    );
    const mgrList: Array<{ id: string; name: string; role: Role }> = [];
    if (MANAGER_DROPDOWN_ROLES.includes(callerEmployee.user.role)) {
      mgrList.push({
        id: callerEmployee.id,
        name: `${callerEmployee.firstName} ${callerEmployee.lastName}`.trim(),
        role: callerEmployee.user.role,
      });
    }
    for (const m of subtreeManagers) {
      mgrList.push({
        id: m.id,
        name: `${m.firstName} ${m.lastName}`.trim(),
        role: m.role as Role,
      });
    }
    allowedManagerOptions = mgrList.sort((a, b) => a.name.localeCompare(b.name));
  }

  // Optional managerId drill-down filter (enforcing hierarchy boundaries)
  if (params.managerId) {
    if (!isGlobalScope) {
      const canInspectManager =
        params.managerId === callerEmployee?.id ||
        allowedManagerOptions.some((m) => m.id === params.managerId);
      if (!canInspectManager) {
        throw new TeamCommandAccessError(
          "FORBIDDEN",
          "Cannot view MRs outside your reporting hierarchy",
          403
        );
      }
    }
    const managerSubtree = await resolveTeam(db, params.managerId);
    const subMrSet = new Set(membersWithRole(managerSubtree, Role.MR).map((m) => m.id));
    if (allowedMrIdSet) {
      allowedMrIdSet = new Set([...allowedMrIdSet].filter((id) => subMrSet.has(id)));
    } else {
      allowedMrIdSet = subMrSet;
    }
  }

  // Validate explicit employeeIds filter (used by selective exports)
  const requestedEmployeeIds =
    params.employeeIds && params.employeeIds.length > 0 ? params.employeeIds : null;
  if (requestedEmployeeIds && allowedMrIdSet) {
    const unauthorizedId = requestedEmployeeIds.find((id) => !allowedMrIdSet!.has(id));
    if (unauthorizedId) {
      throw new TeamCommandAccessError(
        "FORBIDDEN",
        "Requested report includes an MR outside your reporting hierarchy",
        403
      );
    }
  }

  const effectiveTerritoryIds = [
    ...(params.territoryId ? [params.territoryId] : []),
    ...(params.territoryIds ?? []),
  ].filter(Boolean);

  // Fetch scoped active MR employee directory (READ-ONLY)
  const employeesRaw = await db.employee.findMany({
    where: {
      user: { role: Role.MR, isActive: true },
      ...(allowedMrIdSet ? { id: { in: [...allowedMrIdSet] } } : {}),
      ...(requestedEmployeeIds ? { id: { in: requestedEmployeeIds } } : {}),
      ...(effectiveTerritoryIds.length > 0
        ? territoryMembershipFilter(effectiveTerritoryIds)
        : {}),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      phone: true,
      managerId: true,
      manager: {
        select: {
          firstName: true,
          lastName: true,
          user: { select: { role: true } },
        },
      },
      user: {
        select: {
          isActive: true,
          lockedAt: true,
          lockedReason: true,
        },
      },
      territories: {
        select: { id: true, name: true, region: true, zone: true },
        orderBy: { name: "asc" },
      },
      assignedTerritories: {
        select: { id: true, name: true, region: true, zone: true },
        orderBy: { name: "asc" },
      },
    },
    orderBy: [{ firstName: "asc" }, { lastName: "asc" }],
  });

  const allTerritories = await db.territory.findMany({
    where:
      allowedMrIdSet && !isGlobalScope
        ? {
            OR: [
              { employeeId: { in: [...allowedMrIdSet] } },
              { employees: { some: { id: { in: [...allowedMrIdSet] } } } },
              ...(callerEmployee
                ? [
                    { employeeId: callerEmployee.id },
                    { employees: { some: { id: callerEmployee.id } } },
                  ]
                : []),
            ],
          }
        : undefined,
    select: { id: true, name: true, region: true, zone: true, employeeId: true },
    orderBy: { name: "asc" },
  });

  const employees = employeesRaw.map((emp) => ({
    id: emp.id,
    firstName: emp.firstName,
    lastName: emp.lastName,
    phone: emp.phone,
    managerId: emp.managerId,
    managerName: emp.manager
      ? `${emp.manager.firstName} ${emp.manager.lastName}`.trim()
      : null,
    isActive: emp.user.isActive,
    lockedAt: emp.user.lockedAt,
    lockedReason: emp.user.lockedReason,
    territories: mergeEmployeeTerritories(emp),
  }));

  const employeeIds = employees.map((e) => e.id);
  const now = params.now ?? new Date();

  if (employeeIds.length === 0) {
    const emptyPayload = aggregateTeamCommandData({
      now,
      period,
      employees: [],
      attendances: [],
      leaves: [],
      locationLogs: [],
      visits: [],
      orderItems: [],
      collections: [],
      targets: [],
      tourPlanDays: [],
      tourPlanStatuses: [],
      expenses: [],
      allTerritories,
      includeCallLogs: params.includeCallLogs,
    });
    return {
      payload: emptyPayload,
      filterOptions: {
        managers: allowedManagerOptions,
        territories: allTerritories.map((t) => ({
          id: t.id,
          name: t.name,
          region: t.region,
          zone: t.zone,
        })),
      },
      caller: {
        userId: user.sub,
        role,
        name: callerEmployee
          ? `${callerEmployee.firstName} ${callerEmployee.lastName}`.trim()
          : user.email || role,
        employeeId: callerEmployee?.id ?? null,
        isGlobalScope,
      },
    };
  }

  // Batched READ-ONLY telemetry queries
  const [
    attendances,
    leaves,
    locationLogs,
    visitsRaw,
    orderItemsRaw,
    collectionsRaw,
    targetsRaw,
    tourPlanDaysRaw,
    tourPlanStatusesRaw,
    expensesRaw,
  ] = await Promise.all([
    db.attendance.findMany({
      where: {
        employeeId: { in: employeeIds },
        date: { gte: period.startUtc, lt: period.endExclusiveUtc },
      },
      select: {
        employeeId: true,
        date: true,
        status: true,
        checkIn: true,
        checkOut: true,
      },
      orderBy: { checkIn: "asc" },
    }),
    db.leaveRequest.findMany({
      where: {
        employeeId: { in: employeeIds },
        status: "APPROVED",
        startDate: { lt: period.endExclusiveUtc },
        endDate: { gte: period.startUtc },
      },
      select: {
        employeeId: true,
        startDate: true,
        endDate: true,
        status: true,
      },
    }),
    db.locationLog.findMany({
      where: {
        employeeId: { in: employeeIds },
        recordedAt: { gte: period.startUtc, lt: period.endExclusiveUtc },
      },
      select: {
        employeeId: true,
        latitude: true,
        longitude: true,
        isMocked: true,
        recordedAt: true,
      },
      orderBy: { recordedAt: "asc" },
    }),
    db.visit.findMany({
      where: {
        employeeId: { in: employeeIds },
        createdAt: { gte: period.startUtc, lt: period.endExclusiveUtc },
      },
      select: {
        id: true,
        employeeId: true,
        doctorId: true,
        chemistId: true,
        hospitalId: true,
        purpose: true,
        feedback: true,
        receptiveness: true,
        durationMinutes: true,
        cqsScore: true,
        boxesPlaced: true,
        anomalyFlag: true,
        anomalyDetails: true,
        createdAt: true,
        doctor: {
          select: {
            fullName: true,
            territoryId: true,
            beatName: true,
            territory: { select: { name: true } },
          },
        },
        chemist: {
          select: {
            name: true,
            territoryId: true,
            beatName: true,
            territory: { select: { name: true } },
          },
        },
        hospital: {
          select: {
            name: true,
            territoryId: true,
            territory: { select: { name: true } },
          },
        },
        anomalyReviews: {
          where: { status: { in: ["DISMISSED", "CONFIRMED"] } },
          select: { id: true },
          take: 1,
        },
      },
      orderBy: { createdAt: "desc" },
    }),
    db.orderItem.findMany({
      where: {
        order: {
          employeeId: { in: employeeIds },
          createdAt: { gte: period.startUtc, lt: period.endExclusiveUtc },
          status: { not: OrderStatus.CANCELLED },
        },
      },
      select: {
        orderId: true,
        price: true,
        quantity: true,
        freeQty: true,
        discountPct: true,
        gstPct: true,
        order: {
          select: {
            employeeId: true,
            chemist: { select: { territoryId: true } },
            doctor: { select: { territoryId: true } },
          },
        },
      },
    }),
    db.collection.findMany({
      where: {
        employeeId: { in: employeeIds },
        createdAt: { gte: period.startUtc, lt: period.endExclusiveUtc },
      },
      select: {
        employeeId: true,
        amount: true,
        chemist: { select: { territoryId: true } },
      },
    }),
    db.target.findMany({
      where: {
        employeeId: { in: employeeIds },
        startDate: { lt: period.endExclusiveUtc },
        endDate: { gte: period.startUtc },
      },
      select: {
        employeeId: true,
        territoryId: true,
        value: true,
        startDate: true,
        endDate: true,
      },
    }),
    db.tourPlanDay.findMany({
      where: {
        date: { gte: period.startUtc, lt: period.endExclusiveUtc },
        tourPlan: {
          employeeId: { in: employeeIds },
          status: TourPlanStatus.APPROVED,
        },
      },
      select: {
        date: true,
        territoryId: true,
        plannedDoctorId: true,
        completionNotes: true,
        isCompleted: true,
        visitStatus: true,
        tourPlan: { select: { employeeId: true } },
      },
    }),
    db.tourPlan.findMany({
      where: {
        employeeId: { in: employeeIds },
        month: period.monthStartUtc,
      },
      select: { employeeId: true, status: true },
    }),
    db.expense.findMany({
      where: {
        employeeId: { in: employeeIds },
        createdAt: { gte: period.startUtc, lt: period.endExclusiveUtc },
      },
      select: {
        employeeId: true,
        amount: true,
        status: true,
      },
    }),
  ]);

  const payload = aggregateTeamCommandData({
    now,
    period,
    employees,
    attendances,
    leaves,
    locationLogs,
    visits: visitsRaw.map((v) => ({
      id: v.id,
      employeeId: v.employeeId,
      doctorId: v.doctorId,
      doctorName: v.doctor?.fullName ?? null,
      doctorTerritoryId: v.doctor?.territoryId ?? null,
      doctorTerritoryName: v.doctor?.territory?.name ?? null,
      doctorBeatName: v.doctor?.beatName ?? null,
      chemistId: v.chemistId,
      chemistName: v.chemist?.name ?? null,
      chemistTerritoryId: v.chemist?.territoryId ?? null,
      chemistTerritoryName: v.chemist?.territory?.name ?? null,
      chemistBeatName: v.chemist?.beatName ?? null,
      hospitalId: v.hospitalId,
      hospitalName: v.hospital?.name ?? null,
      hospitalTerritoryId: v.hospital?.territoryId ?? null,
      hospitalTerritoryName: v.hospital?.territory?.name ?? null,
      purpose: v.purpose,
      feedback: v.feedback,
      receptiveness: v.receptiveness,
      durationMinutes: v.durationMinutes,
      cqsScore: v.cqsScore,
      boxesPlaced: v.boxesPlaced,
      anomalyFlag: v.anomalyFlag,
      anomalyDetails: v.anomalyDetails,
      hasReviewedAnomaly: v.anomalyReviews.length > 0,
      createdAt: v.createdAt,
    })),
    orderItems: orderItemsRaw.map((item) => ({
      orderId: item.orderId,
      employeeId: item.order.employeeId,
      price: Number(item.price),
      quantity: item.quantity,
      freeQty: item.freeQty,
      discountPct: Number(item.discountPct ?? 0),
      gstPct: Number(item.gstPct ?? 0),
      chemistTerritoryId: item.order.chemist?.territoryId ?? null,
      doctorTerritoryId: item.order.doctor?.territoryId ?? null,
    })),
    collections: collectionsRaw.map((c) => ({
      employeeId: c.employeeId,
      amount: Number(c.amount),
      chemistTerritoryId: c.chemist?.territoryId ?? null,
    })),
    targets: targetsRaw.map((t) => ({
      employeeId: t.employeeId,
      territoryId: t.territoryId,
      value: Number(t.value),
      startDate: t.startDate,
      endDate: t.endDate,
    })),
    tourPlanDays: tourPlanDaysRaw.map((d) => ({
      employeeId: d.tourPlan.employeeId,
      date: d.date,
      territoryId: d.territoryId,
      plannedDoctorId: d.plannedDoctorId,
      completionNotes: d.completionNotes,
      isCompleted: d.isCompleted,
      visitStatus: d.visitStatus,
    })),
    tourPlanStatuses: tourPlanStatusesRaw,
    expenses: expensesRaw.map((ex) => ({
      employeeId: ex.employeeId,
      amount: Number(ex.amount),
      status: ex.status,
    })),
    allTerritories,
    includeCallLogs: params.includeCallLogs,
  });

  // Ensure filter territory options reflect all company territories for ADMIN/MD or scoped territories for managers
  const territoryOptions = allTerritories.map((t) => ({
    id: t.id,
    name: t.name,
    region: t.region,
    zone: t.zone,
  }));

  return {
    payload,
    filterOptions: {
      managers: allowedManagerOptions,
      territories: territoryOptions,
    },
    caller: {
      userId: user.sub,
      role,
      name: callerEmployee
        ? `${callerEmployee.firstName} ${callerEmployee.lastName}`.trim()
        : user.email || role,
      employeeId: callerEmployee?.id ?? null,
      isGlobalScope,
    },
  };
}
