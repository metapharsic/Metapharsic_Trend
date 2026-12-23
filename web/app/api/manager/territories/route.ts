import { db } from "@/lib/db";
import { NextRequest } from "next/server";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError, created } from "@/lib/api-response";
import { z } from "zod";

const AssignTerritorySchema = z.object({
  territoryId: z.string().uuid(),
  employeeId: z.string().uuid().nullable().optional(),
  employeeIds: z.array(z.string().uuid()).optional(),
});

const CreateTerritorySchema = z.object({
  name: z.string().min(1, "Territory name is required"),
  region: z.string().optional().nullable(),
  zone: z.string().optional().nullable(),
  employeeId: z.string().uuid().nullable().optional(),
});

async function getTerritories(req: AuthedRequest) {
  try {
    const territories = await db.territory.findMany({
      include: {
        employee: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            managerId: true,
            user: { select: { role: true } },
            manager: {
              select: {
                id: true,
                firstName: true,
                lastName: true,
                managerId: true,
                user: { select: { role: true } },
                manager: {
                  select: {
                    id: true,
                    firstName: true,
                    lastName: true,
                    managerId: true,
                    user: { select: { role: true } },
                    manager: {
                      select: {
                        id: true,
                        firstName: true,
                        lastName: true,
                        user: { select: { role: true } },
                      }
                    }
                  }
                }
              }
            }
          },
        },
        doctors: { select: { id: true, fullName: true } },
        chemists: { select: { id: true, name: true } },
        distributors: { select: { id: true, name: true } },
        employees: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            user: { select: { role: true } },
          },
        },
      },
      orderBy: { name: "asc" },
    });

    // Fetch all field employees (MR, ASM, RM, ZSM) to populate assignment lists
    const employees = await db.employee.findMany({
      select: {
        id: true,
        firstName: true,
        lastName: true,
        user: { select: { role: true } },
      },
      orderBy: { firstName: "asc" },
    });

    return ok({ territories, employees });
  } catch (err) {
    console.error("[GET /api/manager/territories]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch territories", 500);
  }
}

async function createTerritory(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = CreateTerritorySchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const { name, region, zone, employeeId } = parsed.data;
    const trimmedName = name.trim();
    // Standalone territory: never force-merge into a shared region.
    const standaloneRegion = region?.trim() || trimmedName;
    const standaloneZone = zone?.trim() || "Standalone";

    // Check if name is unique
    const existing = await db.territory.findUnique({ where: { name: trimmedName } });
    if (existing) {
      return badRequest("A territory with this name already exists");
    }

    const territory = await db.territory.create({
      data: {
        name: trimmedName,
        region: standaloneRegion,
        zone: standaloneZone,
        employeeId: employeeId || null,
        ...(employeeId ? { employees: { connect: [{ id: employeeId }] } } : {}),
      },
    });

    return created({ territory, success: true });
  } catch (err) {
    console.error("[POST /api/manager/territories]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to create territory", 500);
  }
}

async function assignTerritory(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = AssignTerritorySchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const { territoryId, employeeId, employeeIds } = parsed.data;
    const ids = Array.isArray(employeeIds)
      ? Array.from(new Set(employeeIds.filter(Boolean)))
      : employeeId
      ? [employeeId]
      : [];

    const updated = await db.territory.update({
      where: { id: territoryId },
      data: {
        employeeId: ids[0] ?? null,
        employees: {
          set: ids.map((id) => ({ id })),
        },
      },
      include: {
        employee: true,
        employees: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            user: { select: { role: true } },
          },
        },
      },
    });

    return ok({ territory: updated, success: true });
  } catch (err) {
    console.error("[PUT /api/manager/territories]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to assign territory", 500);
  }
}

export const GET = withAuth(getTerritories, [Role.MR, Role.ASM, Role.ADMIN, Role.MD, Role.RM, Role.ZSM, Role.NSM]);
export const POST = withAuth(createTerritory, [Role.ASM, Role.ADMIN, Role.MD]);
export const PUT = withAuth(assignTerritory, [Role.ASM, Role.ADMIN, Role.MD]);
