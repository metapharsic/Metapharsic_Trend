import { Role } from "@prisma/client";
import { z } from "zod";
import { ok, created, badRequest, apiError } from "@/lib/api-response";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { saveDmsFile } from "@/lib/upload";
import { PurchaseBusinessError, PurchaseInvoiceService } from "@/services/purchase-invoice.service";

const emptyToNull = (v: unknown) => (v === "" || v === null || v === undefined ? null : v);

const PurchaseLineSchema = z.object({
  lineNo: z.coerce.number().int().min(1).optional(),
  productId: z.preprocess(emptyToNull, z.string().nullable().optional()),
  productName: z.string().trim().min(1, "Product name is required").max(160),
  sku: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  hsnCode: z.preprocess(emptyToNull, z.string().max(30).nullable().optional()),
  packSize: z.preprocess(emptyToNull, z.string().max(50).nullable().optional()),
  qty: z.coerce.number().int().min(0).max(1000000),
  freeQty: z.coerce.number().int().min(0).max(1000000).optional().default(0),
  batchNo: z.string().trim().min(1, "Batch number is required").max(80),
  manufacturerName: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  expRaw: z.string().trim().max(30).optional().default(""),
  oldMrp: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0).nullable().optional()),
  mrp: z.coerce.number().min(0),
  rate: z.coerce.number().min(0),
  discountPct: z.coerce.number().min(0).max(100).optional().default(0),
  schemeAmount: z.coerce.number().min(0).optional().default(0),
  gstPct: z.coerce.number().min(0).max(100).optional().default(5),
  sellingPtrOverride: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0).nullable().optional()),
  pcdRateOverride: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0).nullable().optional()),
  stripsPerPack: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().int().min(1).max(1000).nullable().optional()),
  convertToStrips: z.boolean().optional(),
});

const CreatePurchaseInvoiceSchema = z.object({
  supplierId: z.string().trim().min(1, "Supplier is required"),
  invoiceNo: z.string().trim().min(1, "Invoice number is required").max(80),
  invoiceType: z.preprocess(emptyToNull, z.string().max(40).nullable().optional()),
  paymentTermsType: z.preprocess(emptyToNull, z.string().max(20).nullable().optional()),
  invoiceDate: z.string().trim().min(4, "Invoice date is required"),
  dueDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  orderNo: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  orderDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  lrNo: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  lrDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  cases: z.coerce.number().int().min(0).optional().default(0),
  transport: z.preprocess(emptyToNull, z.string().max(120).nullable().optional()),
  weight: z.preprocess(emptyToNull, z.string().max(40).nullable().optional()),
  eWayBillNo: z.preprocess(emptyToNull, z.string().max(60).nullable().optional()),
  deliveryAt: z.preprocess(emptyToNull, z.string().max(240).nullable().optional()),
  specialNote: z.preprocess(emptyToNull, z.string().max(1000).nullable().optional()),
  ackNo: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  ackDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  irnNo: z.preprocess(emptyToNull, z.string().max(120).nullable().optional()),
  targetInventoryScope: z.enum(["COMPANY", "PCD"]).optional().default("COMPANY"),
  crDrNoteAmount: z.coerce.number().optional().default(0),
  roundOff: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().nullable().optional()),
  items: z.array(PurchaseLineSchema).min(1, "At least one item row is required"),
  archiveToDms: z.boolean().optional().default(true),
  markPaidImmediately: z.boolean().optional().default(false),
  initialPaymentMode: z.preprocess(emptyToNull, z.string().max(40).nullable().optional()),
  initialPaymentReferenceNo: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
});

async function getPurchaseInvoices(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const scope = searchParams.get("scope");
    const supplierId = searchParams.get("supplierId");

    const overview = await PurchaseInvoiceService.getOverview({
      userRole: req.user.role,
      scopeFilter: scope,
      supplierId,
    });
    return ok(overview);
  } catch (err: any) {
    if (err instanceof PurchaseBusinessError) {
      return apiError(err.code, err.message, err.statusCode, err.details);
    }
    console.error("[GET /api/purchase-invoices]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to fetch purchase invoices", 500);
  }
}

async function createPurchaseInvoice(req: AuthedRequest) {
  try {
    const contentType = req.headers.get("content-type") || "";
    let rawPayload: unknown;
    let attachmentFile: File | null = null;

    if (contentType.includes("multipart/form-data")) {
      const formData = await req.formData();
      const payloadStr = formData.get("payload");
      if (typeof payloadStr !== "string" || !payloadStr.trim()) {
        return badRequest("Missing JSON payload field inside multipart request");
      }
      try {
        rawPayload = JSON.parse(payloadStr);
      } catch {
        return badRequest("Invalid JSON in purchase invoice payload");
      }
      const maybeFile = formData.get("file");
      if (maybeFile && typeof maybeFile === "object" && "arrayBuffer" in maybeFile) {
        attachmentFile = maybeFile as File;
      }
    } else {
      rawPayload = await req.json();
    }

    const parsed = CreatePurchaseInvoiceSchema.safeParse(rawPayload);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return badRequest(
        issue ? `${issue.path.join(".")}: ${issue.message}` : "Validation failed",
        parsed.error.flatten()
      );
    }

    if (parsed.data.targetInventoryScope === "PCD" && req.user.role !== Role.ADMIN) {
      return apiError("FORBIDDEN", "Only Admin can inward purchase bills into the exclusive PCD stock pool.", 403);
    }

    let sourceFileMeta: {
      sourceFileUrl: string | null;
      sourceFileName: string | null;
      sourceFileType: string | null;
      sourceFileSize: number | null;
    } = {
      sourceFileUrl: null,
      sourceFileName: null,
      sourceFileType: null,
      sourceFileSize: null,
    };

    if (attachmentFile && attachmentFile.size > 0) {
      const saved = await saveDmsFile(attachmentFile);
      if (!saved.ok) {
        return badRequest(saved.error.message);
      }
      sourceFileMeta = {
        sourceFileUrl: saved.result.relativePath,
        sourceFileName: saved.result.fileName,
        sourceFileType: saved.result.fileType,
        sourceFileSize: saved.result.fileSize,
      };
    }

    const result = await PurchaseInvoiceService.createPurchaseInvoice(
      {
        ...parsed.data,
        ...sourceFileMeta,
      },
      req.user.sub,
      req.user.role
    );

    return created(result);
  } catch (err: any) {
    if (err instanceof PurchaseBusinessError) {
      return apiError(err.code, err.message, err.statusCode, err.details);
    }
    console.error("[POST /api/purchase-invoices]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to load purchase invoice", 500);
  }
}

export const GET = withAuth(getPurchaseInvoices, [Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]);
export const POST = withAuth(createPurchaseInvoice, [Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]);
