import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { ChemistDoctorTaggingService } from "@/services/chemist-doctor-tagging.service";
import { EntityFixedCallLinkService } from "@/services/entity-fixed-call-link.service";

async function getPrescribedDoctors(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const chemistId = searchParams.get("chemistId");

    if (!chemistId) {
      return badRequest("Missing chemistId query parameter");
    }

    const [result, fixedLink] = await Promise.all([
      ChemistDoctorTaggingService.getPrescribedDoctorsForChemist(chemistId),
      EntityFixedCallLinkService.getChemistFixedDoctorLink(chemistId),
    ]);

    if (fixedLink?.doctor) {
      const rest = result.doctors.filter((d) => d.id !== fixedLink.doctor!.id);
      return ok({
        ...result,
        doctors: [
          {
            ...fixedLink.doctor,
            matchReason: "Fixed prescribing doctor on file",
            isHistoricalPrescriber: true,
          },
          ...rest,
        ],
        autoSelect: true,
        defaultDoctor: {
          ...fixedLink.doctor,
          matchReason: "Fixed prescribing doctor on file",
          isHistoricalPrescriber: true,
        },
        multiple: false,
        fixedLink,
      });
    }

    return ok({ ...result, fixedLink });
  } catch (err: unknown) {
    console.error("[GET /api/chemists/prescribed-doctors]", err);
    const message = err instanceof Error ? err.message : "Failed to load prescribed doctors";
    return apiError("INTERNAL_SERVER_ERROR", message, 500);
  }
}

export const GET = withAuth(getPrescribedDoctors, [
  Role.ADMIN,
  Role.MD,
  Role.NSM,
  Role.ZSM,
  Role.RM,
  Role.ASM,
  Role.MR,
  Role.FINANCE,
  Role.WAREHOUSE,
]);
