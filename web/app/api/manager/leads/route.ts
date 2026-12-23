import { db } from "@/lib/db";
import { LeadStatus, Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { PaginationSchema } from "@/lib/validators";
import { asmTeamIds } from "@/lib/team-scope";
import { ok, apiError, badRequest, forbidden } from "@/lib/api-response";

const MANAGER_ROLES: Role[] = [Role.ASM, Role.RM, Role.ZSM, Role.NSM, Role.MD, Role.ADMIN];
const VALID_STATUSES: LeadStatus[] = ["NEW", "IN_PROGRESS", "CONVERTED", "LOST"];

async function getLeads(req: AuthedRequest) {
  try {
    const url = new URL(req.url);
    const mrId = url.searchParams.get("mrId") ?? undefined; // User ID or Employee ID
    const statusParam = url.searchParams.get("status")?.trim().toUpperCase();
    let status: LeadStatus | undefined;
    if (statusParam) {
      if (!VALID_STATUSES.includes(statusParam as LeadStatus)) {
        return badRequest(`Invalid status filter: ${statusParam}`);
      }
      status = statusParam as LeadStatus;
    }

    const rawParams = {
      page: url.searchParams.get("page") || "1",
      limit: url.searchParams.get("limit") || "50",
    };
    const parsed = PaginationSchema.safeParse(rawParams);
    if (!parsed.success) return badRequest("Invalid pagination parameters");
    const { page, limit } = parsed.data;

    const teamAllowed = await asmTeamIds(req.user);
    let employeeWhere: { employeeId?: string | { in: string[] } } = {};

    if (mrId) {
      const employee = await db.employee.findFirst({
        where: { OR: [{ userId: mrId }, { id: mrId }] },
        select: { id: true },
      });
      if (!employee) {
        return ok({
          leads: [],
          pagination: { page, limit, total: 0, totalPages: 1 },
        });
      }
      if (teamAllowed && !teamAllowed.includes(employee.id)) {
        return forbidden("You may only view leads for your own team");
      }
      employeeWhere = { employeeId: employee.id };
    } else if (teamAllowed) {
      employeeWhere = { employeeId: { in: teamAllowed } };
    }

    const where = {
      ...employeeWhere,
      ...(status ? { status } : {}),
    };

    const [leads, total] = await Promise.all([
      db.lead.findMany({
        where,
        skip: (page - 1) * limit,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true } },
          visit: {
            select: {
              purpose: true,
              createdAt: true,
              doctor: { select: { id: true, fullName: true } },
              chemist: { select: { id: true, name: true } },
              hospital: { select: { id: true, name: true } },
            },
          },
        },
      }),
      db.lead.count({ where }),
    ]);

    return ok({
      leads: leads.map((l) => ({ ...l, mrName: `${l.employee.firstName} ${l.employee.lastName}` })),
      pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
    });
  } catch (err) {
    console.error("[GET /api/manager/leads]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch leads", 500);
  }
}

export const GET = withAuth(getLeads, MANAGER_ROLES);
