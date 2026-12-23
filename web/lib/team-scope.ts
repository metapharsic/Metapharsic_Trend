import { Role } from "@prisma/client";
import { db } from "@/lib/db";
import { resolveTeam } from "@/lib/hierarchy";

/**
 * Employee ids a user is limited to, or null for no limit.
 * An ASM is limited to themselves and everyone reporting to them (Employee.managerId).
 */
export async function asmTeamIds(user: { sub: string; role: string }): Promise<string[] | null> {
  if (user.role !== Role.ASM) return null;
  const self = await db.employee.findUnique({ where: { userId: user.sub } });
  if (!self) return [];
  const team = await resolveTeam(db, self.id);
  return [self.id, ...team.map((m) => m.id)];
}

/** Prisma filter combining a requested employee with the allowed set. */
export function employeeFilter(allowed: string[] | null, requested?: string) {
  if (!allowed) return requested ? { employeeId: requested } : {};
  return { employeeId: { in: requested ? allowed.filter((id) => id === requested) : allowed } };
}

/**
 * Merges legacy 1:N primary `employee.territories` and M:N shared
 * `employee.assignedTerritories` into a single deduplicated array.
 */
export function mergeEmployeeTerritories<T extends { id: string }>(
  employee?: {
    territories?: T[] | null;
    assignedTerritories?: T[] | null;
  } | null
): T[] {
  const map = new Map<string, T>();
  for (const t of [...(employee?.territories ?? []), ...(employee?.assignedTerritories ?? [])]) {
    if (t && t.id && !map.has(t.id)) {
      map.set(t.id, t);
    }
  }
  return Array.from(map.values());
}

/** Prisma Employee filter matching either primary or shared M:N territory membership. */
export function territoryMembershipFilter(territoryIds: string[]) {
  return {
    OR: [
      { territories: { some: { id: { in: territoryIds } } } },
      { assignedTerritories: { some: { id: { in: territoryIds } } } },
    ],
  };
}
