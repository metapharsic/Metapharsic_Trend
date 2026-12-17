import { Role } from "@prisma/client";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { parsePurchaseImportSpreadsheet } from "@/lib/purchase-invoice";
import { parsePharmaInvoiceText, scanInvoiceDocumentBuffer } from "@/lib/invoice-scanner";

async function parsePurchaseBillUpload(req: AuthedRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("application/json")) {
      const body = await req.json();
      const rawText = String(body?.rawText ?? "").trim();
      if (!rawText) {
        return badRequest("rawText is required when parsing raw invoice text.");
      }
      const scanned = parsePharmaInvoiceText(rawText, { engine: "TEXT_PARSER", confidence: 100 });
      return ok({
        mode: "SCANNED_TEXT",
        fileName: "pasted-invoice.txt",
        ...scanned,
      });
    }

    const formData = await req.formData();
    const file = formData.get("file");
    if (!file || typeof file !== "object" || !("arrayBuffer" in file)) {
      return badRequest("Upload an .xlsx, .csv, image (.png/.jpg/.webp), or .pdf bill file.");
    }

    const uploaded = file as File;
    const fileName = uploaded.name || "invoice";
    const lower = fileName.toLowerCase();
    const buffer = Buffer.from(await uploaded.arrayBuffer());

    if (lower.endsWith(".csv") || lower.endsWith(".txt") || lower.endsWith(".xlsx") || lower.endsWith(".xls")) {
      const parsed = await parsePurchaseImportSpreadsheet(buffer, fileName);
      return ok({
        mode: "SPREADSHEET",
        engine: "SPREADSHEET",
        confidence: 100,
        fileName,
        items: parsed.items,
        warnings: parsed.warnings,
      });
    }

    const isVisual =
      lower.endsWith(".png") ||
      lower.endsWith(".jpg") ||
      lower.endsWith(".jpeg") ||
      lower.endsWith(".webp") ||
      lower.endsWith(".pdf");

    if (!isVisual) {
      return badRequest("Unsupported file type. Upload .xlsx, .csv, .png, .jpg, .webp, or .pdf.");
    }

    const scanned = await scanInvoiceDocumentBuffer(buffer, fileName, uploaded.type);
    return ok({
      mode: scanned.engine === "PDF_TEXT" ? "SCANNED_PDF" : "SCANNED_OCR",
      fileName,
      ocrConfigured: true,
      ...scanned,
    });
  } catch (err: any) {
    console.error("[POST /api/purchase-invoices/parse]", err);
    return apiError("BAD_REQUEST", err?.message || "Could not scan or parse uploaded bill file", 400);
  }
}

export const POST = withAuth(parsePurchaseBillUpload, [Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]);
