import { db } from "@/lib/db";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { UpdateLeadSchema } from "@/lib/validators";
import { asmTeamIds } from "@/lib/team-scope";
import { ok, forbidden, notFound, apiError, badRequest } from "@/lib/api-response";

const ALLOWED_ROLES: Role[] = [Role.MR, Role.ASM, Role.RM, Role.ZSM, Role.NSM, Role.MD, Role.ADMIN];

async function canAccessLead(user: AuthedRequest["user"], lead: { employeeId: string; employee: { userId: string } }) {
  if (user.role === Role.MR) {
    return lead.employee.userId === user.sub;
  }
  const team = await asmTeamIds(user);
  if (team && !team.includes(lead.employeeId)) return false;
  return true;
}

async function updateLead(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const lead = await db.lead.findUnique({
      where: { id },
      include: { employee: { select: { userId: true } } },
    });
    if (!lead) return notFound("Lead not found");
    if (!(await canAccessLead(req.user, lead))) return forbidden("You may not edit this lead");

    const body = await req.json();
    const parsed = UpdateLeadSchema.safeParse(body);
    if (!parsed.success) return badRequest("Validation error", parsed.error.flatten());

    const updated = await db.$transaction(async (tx) => {
      const next = await tx.lead.update({ where: { id }, data: parsed.data });
      if (parsed.data.followUpDate !== undefined) {
        await tx.visit.update({
          where: { id: lead.visitId },
          data: { followUpDate: parsed.data.followUpDate },
        });
      }
      return next;
    });
    return ok({ lead: updated });
  } catch (err) {
    console.error("[PUT /api/mr/leads/[id]]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to update lead", 500);
  }
}

async function deleteLead(
  req: AuthedRequest,
  { params }: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(params.id ?? "");
    const lead = await db.lead.findUnique({
      where: { id },
      include: { employee: { select: { userId: true } } },
    });
    if (!lead) return notFound("Lead not found");
    if (!(await canAccessLead(req.user, lead))) return forbidden("You may not delete this lead");

    await db.lead.delete({ where: { id } });
    return ok({ success: true });
  } catch (err) {
    console.error("[DELETE /api/mr/leads/[id]]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to delete lead", 500);
  }
}

export const PUT = withAuth(updateLead, ALLOWED_ROLES);
export const DELETE = withAuth(deleteLead, ALLOWED_ROLES);
