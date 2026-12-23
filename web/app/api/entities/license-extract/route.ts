import { NextRequest } from "next/server";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { LicenseParserService } from "@/services/license-parser.service";
import sharp from "sharp";

async function extractLicense(req: AuthedRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let rawText = "";
    let customerTypeHint: "CHEMIST" | "DOCTOR" | "DISTRIBUTOR" | "HOSPITAL" | undefined;
    let multiThread = true;
    let fileName = "";
    let mimeType = "";

    let warning: string | null = null;
    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const file = formData.get("file") as File | null;
      const typeHint = formData.get("customerTypeHint") as string | null;
      const threadOption = formData.get("multiThread");

      if (typeHint) {
        customerTypeHint = typeHint.toUpperCase() as any;
      }
      if (threadOption !== null && threadOption !== undefined) {
        multiThread = threadOption === "true" || threadOption === "1";
      }

      if (file) {
        fileName = file.name;
        mimeType = file.type;
        const arrayBuffer = await file.arrayBuffer();
        const buffer = Buffer.from(arrayBuffer);

        if (file.type.startsWith("text/") || file.name.endsWith(".txt") || file.name.endsWith(".json")) {
          rawText = buffer.toString("utf-8");
        } else if (file.type.startsWith("image/")) {
          try {
            await sharp(buffer).metadata();
            const printable = buffer
              .toString("latin1")
              .replace(/[^\x20-\x7E\n\r\t]/g, " ")
              .replace(/\s+/g, " ");

            if (
              printable.length > 80 &&
              (printable.includes("FORM") ||
                printable.includes("LICEN") ||
                printable.includes("DRUG") ||
                printable.includes("GST"))
            ) {
              rawText = printable;
            } else {
              warning =
                "Could not read embedded text from this image automatically. No placeholder values were inserted — please enter or verify the fields manually.";
            }
          } catch {
            warning =
              "Could not parse this image file automatically. Please enter the license details manually.";
          }
        } else {
          const decoded = buffer.toString("utf-8");
          if (
            decoded.length > 20 &&
            (decoded.includes("FORM") ||
              decoded.includes("LICEN") ||
              decoded.includes("DRUG") ||
              decoded.includes("GST") ||
              decoded.includes("REGISTRATION"))
          ) {
            rawText = decoded;
          } else {
            warning =
              "No readable license text was detected in this document. No placeholder values were inserted — please enter the fields manually.";
          }
        }
      } else {
        const textParam = formData.get("text") as string | null;
        if (textParam) rawText = textParam;
      }
    } else {
      // JSON payload
      const body = await req.json();
      rawText = body.text || "";
      customerTypeHint = body.customerTypeHint;
      if (body.multiThread !== undefined) {
        multiThread = Boolean(body.multiThread);
      }
    }

    if (!rawText.trim() && !warning) {
      return badRequest("No license document, text, or file provided for extraction");
    }

    if (!rawText.trim() && warning) {
      return ok({
        extracted: {
          licenseNo: null,
          gstNo: null,
          entityName: null,
          contactPerson: null,
          address: null,
          licenseType: customerTypeHint === "DISTRIBUTOR" ? "WHOLESALE" : customerTypeHint === "DOCTOR" ? "CLINIC" : "RETAIL",
          validTill: null,
          phone: null,
          qualification: null,
          confidenceScore: 0,
          processingTimeMs: 0,
          isMultiThreaded: false,
          workerThreadId: 0,
          extractedAt: new Date().toISOString(),
        },
        warning,
        sampleLicenses: LicenseParserService.getSampleLicenses(),
      });
    }

    const extracted = await LicenseParserService.parse(rawText, {
      multiThread,
      customerTypeHint,
      fileName,
      mimeType,
    });

    return ok({
      extracted,
      warning,
      sampleLicenses: LicenseParserService.getSampleLicenses(),
    });
  } catch (err: any) {
    console.error("[POST /api/entities/license-extract]", err);
    return apiError("INTERNAL_SERVER_ERROR", err.message || "Failed to extract license data", 500);
  }
}

export const POST = withAuth(extractLicense, [
  Role.MR,
  Role.ASM,
  Role.RM,
  Role.ZSM,
  Role.NSM,
  Role.MD,
  Role.ADMIN,
]);
