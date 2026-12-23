import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, conflict, apiError } from "@/lib/api-response";
import { z } from "zod";
import bcrypt from "bcrypt";
import { mergeEmployeeTerritories } from "@/lib/team-scope";
import { UserProvisioningAgentsService } from "@/services/user-provisioning-agents.service";

const CreateUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
  role: z.nativeEnum(Role),
  firstName: z.string().min(1),
  lastName: z.string().min(1),
  phone: z.string().min(10),
  managerId: z.string().uuid().optional(),
  territoryIds: z.array(z.string().uuid()).optional(),
});

async function getUsers(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const role = searchParams.get("role") as Role | null;
    const search = searchParams.get("search") ?? "";

    const users = await db.user.findMany({
      where: {
        ...(role ? { role } : {}),
        ...(search
          ? {
              OR: [
                { email: { contains: search, mode: "insensitive" } },
                {
                  employee: {
                    OR: [
                      { firstName: { contains: search, mode: "insensitive" } },
                      { lastName: { contains: search, mode: "insensitive" } },
                    ],
                  },
                },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        email: true,
        role: true,
        isActive: true,
        deviceUuid: true,
        assignedTasks: true,
        createdAt: true,
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            phone: true,
            managerId: true,
            assignedTasks: true,
            manager: { select: { id: true, firstName: true, lastName: true, user: { select: { role: true } } } },
            territories: { select: { id: true, name: true, region: true, zone: true } },
            assignedTerritories: { select: { id: true, name: true, region: true, zone: true } },
          },
        },
      },
      orderBy: [{ role: "asc" }, { createdAt: "desc" }],
    });

    const normalizedUsers = users.map((u) => {
      if (!u.employee) return u;
      return {
        ...u,
        employee: {
          ...u.employee,
          territories: mergeEmployeeTerritories(u.employee),
        },
      };
    });

    return ok({ users: normalizedUsers });
  } catch (err) {
    console.error("[GET /api/users]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch users", 500);
  }
}

async function createUser(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = CreateUserSchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const { email, password, role, firstName, lastName, phone, managerId, territoryIds } = parsed.data;

    const passwordHash = await bcrypt.hash(password, 12);

    const user = await db.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          email,
          passwordHash,
          role,
          isActive: true,
          ...(role !== Role.DOCTOR && role !== Role.DISTRIBUTOR
            ? {
                employee: {
                  create: {
                    firstName,
                    lastName,
                    phone,
                    ...(managerId ? { managerId } : {}),
                  },
                },
              }
            : {}),
        },
        include: {
          employee: { select: { id: true, firstName: true, lastName: true, phone: true } },
        },
      });

      if (created.employee && territoryIds && territoryIds.length > 0) {
        await UserProvisioningAgentsService.alignEmployeeTerritories(
          created.employee.id,
          territoryIds,
          tx
        );
      }

      return tx.user.findUnique({
        where: { id: created.id },
        include: {
          employee: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              phone: true,
              territories: { select: { id: true, name: true } },
              assignedTerritories: { select: { id: true, name: true } },
            },
          },
        },
      });
    });

    const normalizedUser =
      user && user.employee
        ? {
            ...user,
            employee: {
              ...user.employee,
              territories: mergeEmployeeTerritories(user.employee),
            },
          }
        : user;

    return ok({ user: normalizedUser });
  } catch (err: any) {
    if (err?.code === "P2002") return conflict("A user with this email already exists");
    console.error("[POST /api/users]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to create user", 500);
  }
}

export const GET = withAuth(getUsers, [Role.ADMIN, Role.MD, Role.HR, Role.NSM, Role.ZSM, Role.RM, Role.ASM]);
export const POST = withAuth(createUser, [Role.ADMIN]);
