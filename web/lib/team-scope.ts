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
