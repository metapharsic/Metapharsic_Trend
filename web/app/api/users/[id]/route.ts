import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, notFound, forbidden, conflict, apiError } from "@/lib/api-response";
import { z } from "zod";
import bcrypt from "bcrypt";

import { mergeEmployeeTerritories } from "@/lib/team-scope";
import { UserProvisioningAgentsService } from "@/services/user-provisioning-agents.service";

const UpdateUserSchema = z.object({
  email: z.string().email().optional(),
  firstName: z.string().min(1).optional(),
  lastName: z.string().min(1).optional(),
  phone: z.string().optional(),
  role: z.nativeEnum(Role).optional(),
  isActive: z.boolean().optional(),
  resetDeviceUuid: z.boolean().optional(),
  password: z
    .string()
    .nullable()
    .optional()
    .transform((val) => (val && val.trim().length > 0 ? val.trim() : undefined))
    .pipe(z.string().min(6).optional()),
  managerId: z.string().uuid().nullable().optional(),
  territoryIds: z.array(z.string().uuid()).optional(),
  assignedTasks: z.union([z.array(z.string()), z.string()]).nullable().optional(),
});

async function getUser(req: AuthedRequest, context: { params: Record<string, string | string[] | undefined> }) {
  try {
    const id = String(context?.params?.id ?? "");
    if (id !== req.user.sub && req.user.role !== Role.ADMIN && req.user.role !== Role.HR) {
      return forbidden("You do not have permission to view other users' profiles");
    }
    const user = await db.user.findUnique({
      where: { id },
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            managerId: true,
            assignedTasks: true,
            manager: {
              select: {
                firstName: true,
                lastName: true,
                user: { select: { role: true } },
              },
            },
            subordinates: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                user: { select: { role: true } },
              },
            },
            territories: { select: { id: true, name: true, region: true, zone: true } },
            assignedTerritories: { select: { id: true, name: true, region: true, zone: true } },
          },
        },
      },
    });
    if (!user) return notFound("User not found");
    const normalizedUser = user.employee
      ? {
          ...user,
          employee: {
            ...user.employee,
            territories: mergeEmployeeTerritories(user.employee),
          },
        }
      : user;
    return ok({ user: normalizedUser });
  } catch (err) {
    console.error("[GET /api/users/:id]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch user", 500);
  }
}

async function updateUser(req: AuthedRequest, context: { params: Record<string, string | string[] | undefined> }) {
  try {
    const id = String(context?.params?.id ?? "");

    // Allow users to update their own profile; only ADMIN/HR can update others
    const isSelf = Boolean(req.user?.sub && id && req.user.sub.trim().toLowerCase() === id.trim().toLowerCase());
    const canManageOthers = req.user?.role === Role.ADMIN || req.user?.role === Role.HR;
    if (!isSelf && !canManageOthers) {
      return forbidden("You do not have permission to update other users' profiles");
    }

    const body = await req.json();
    const parsed = UpdateUserSchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const updateData = { ...parsed.data };
    // Non-admin/HR users editing their own profile cannot elevate role or change org hierarchy
    if (!canManageOthers) {
      delete updateData.role;
      delete updateData.isActive;
      delete updateData.managerId;
      delete updateData.territoryIds;
      delete updateData.assignedTasks;
    }

    const user = await UserProvisioningAgentsService.updateUserDetails(id, updateData);

    return ok({ user });
  } catch (err: any) {
    console.error("[PUT /api/users/:id]", err);
    return apiError("INTERNAL_SERVER_ERROR", err.message || "Failed to update user", 500);
  }
}

async function deleteUser(req: AuthedRequest, context: { params: Record<string, string | string[] | undefined> }) {
  try {
    const id = context.params.id as string;
    const { searchParams } = new URL(req.url);
    const permanent = searchParams.get("permanent") === "true";

    if (!permanent) {
      await db.user.update({ where: { id }, data: { isActive: false } });
      return ok({ message: "User deactivated" });
    }

    // Permanent delete — ADMIN only (enforced below via export), and only
    // when the linked employee has no real history. Cascading through live
    // visits/orders/leads would silently gut financial and field records,
    // so we block and point the admin at deactivation instead.
    const user = await db.user.findUnique({
      where: { id },
      include: {
        employee: {
          include: {
            _count: {
              select: {
                visits: true,
                leads: true,
                orders: true,
                expenses: true,
                attendances: true,
                targets: true,
                collections: true,
                tourPlans: true,
                locationLogs: true,
                claims: true,
                enrollments: true,
                sampleInventories: true,
                leaveRequests: true,
                payrolls: true,
                entityLedgers: true,
                subordinates: true,
              },
            },
          },
        },
      },
    });
    if (!user) return notFound("User not found");

    if (user.employee) {
      const c = user.employee._count;
      const total = Object.values(c).reduce((sum, n) => sum + n, 0);
      if (total > 0) {
        return conflict(
          `Cannot permanently delete — this user has recorded activity (${Object.entries(c).filter(([, n]) => n > 0).map(([k, n]) => `${n} ${k}`).join(", ")}). Deactivate instead, or reassign/clear the linked records first.`
        );
      }
    }

    await db.user.delete({ where: { id } });
    return ok({ message: "User permanently deleted" });
  } catch (err: any) {
    if (err?.code === "P2003" || err?.code === "23503") {
      return conflict("Cannot permanently delete — this user still has linked records elsewhere in the system.");
    }
    console.error("[DELETE /api/users/:id]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to delete user", 500);
  }
}

export const GET = withAuth(getUser);
export const PUT = withAuth(updateUser);
export const DELETE = withAuth(deleteUser, [Role.ADMIN]);
