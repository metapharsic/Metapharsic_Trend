import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, apiError } from "@/lib/api-response";
import { getWhatsAppIntakeDashboard } from "@/services/whatsapp-group-intake.service";

async function listIntake(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const data = await getWhatsAppIntakeDashboard({
      status: searchParams.get("status") || undefined,
      eventType: searchParams.get("eventType") || undefined,
      employeeId: searchParams.get("employeeId") || undefined,
      q: searchParams.get("q")?.trim() || undefined,
    });
    return ok(data);
  } catch (err) {
    console.error("[GET /api/admin/whatsapp-intake]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to load WhatsApp group intake queue.", 500);
  }
}

export const GET = withAuth(listIntake, [Role.ADMIN, Role.MD]);
