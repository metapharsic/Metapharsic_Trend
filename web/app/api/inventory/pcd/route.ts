import { NextResponse } from "next/server";
import { Role } from "@prisma/client";
import { z } from "zod";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { apiError, badRequest, created, ok } from "@/lib/api-response";
import { PcdBusinessError, PcdService } from "@/services/pcd.service";
import { buildPcdDispatchInvoiceSlipHtml, buildPcdDraftAgreementHtml, buildPcdReportHtml, buildPcdSummaryCsv } from "@/lib/pcd-model";
import { buildPcdWorkbookXlsx } from "@/lib/pcd-export";

const UpsertProductTermSchema = z.object({
  action: z.literal("UPSERT_PRODUCT_TERM"),
  productId: z.string().uuid(),
  pcdRate: z.coerce.number().min(0.01),
  ptsRate: z.coerce.number().min(0).nullable().optional(),
  moqUnits: z.coerce.number().int().min(1).max(100000).optional().default(100),
  defaultSchemeText: z.string().max(80).nullable().optional(),
  cashDiscountPct: z.coerce.number().min(0).max(50).optional().default(0),
  promoSupportPct: z.coerce.number().min(0).max(50).optional().default(0),
  isMonopolyEligible: z.boolean().optional().default(true),
  isActiveForPcd: z.boolean().optional().default(true),
  promotionalKitItems: z.string().max(300).nullable().optional(),
  notes: z.string().max(400).nullable().optional(),
});

const SaveAgreementBaseSchema = z.object({
  id: z.string().uuid().optional(),
  agreementNo: z.string().max(40).optional(),
  distributorId: z.string().uuid(),
  territoryId: z.string().uuid(),
  districtScope: z.string().min(2).max(200),
  modelType: z.enum(["MONOPOLY_DISTRICT", "NON_EXCLUSIVE", "CO_MARKETING", "INSTITUTIONAL"]),
  status: z
    .enum(["DRAFT", "PENDING_LEGAL", "ACTIVE_COMPLIANT", "HOLD_EXPIRED_DOCS", "SUSPENDED", "TERMINATED"])
    .optional(),
  minimumMonthlyTarget: z.coerce.number().min(0),
  securityDepositAmount: z.coerce.number().min(0),
  securityDepositRef: z.string().max(120).nullable().optional(),
  creditDays: z.coerce.number().int().min(0).max(180),
  defaultSchemeNote: z.string().max(200).nullable().optional(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date(),
  jurisdictionCity: z.string().max(80).optional(),
  arbitrationClause: z.boolean().optional(),
  lockMonopolyConflict: z.boolean().optional(),
  legalOverrideReason: z.string().max(300).nullable().optional(),
});

const CreateAgreementSchema = SaveAgreementBaseSchema.extend({
  action: z.literal("CREATE_AGREEMENT"),
});

const UpdateAgreementSchema = SaveAgreementBaseSchema.extend({
  action: z.literal("UPDATE_AGREEMENT"),
  id: z.string().uuid(),
});

const emptyToNull = (v: unknown) => (v === "" || v === null || v === undefined ? null : v);

const CreateDispatchSchema = z.object({
  action: z.literal("CREATE_DISPATCH"),
  agreementId: z.string().uuid(),
  invoiceType: z.preprocess(emptyToNull, z.string().max(40).nullable().optional()),
  paymentTermsType: z.preprocess(emptyToNull, z.string().max(20).nullable().optional()),
  invoiceDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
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
  crDrNoteAmount: z.coerce.number().optional().default(0),
  explicitRoundOff: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().nullable().optional()),
  sourceScanFileUrl: z.preprocess(emptyToNull, z.string().max(300).nullable().optional()),
  sourceScanRawText: z.preprocess(emptyToNull, z.string().nullable().optional()),
  deductWarehouseStock: z.boolean().optional().default(true),
  legalOverrideReason: z.preprocess(emptyToNull, z.string().max(300).nullable().optional()),
  notes: z.preprocess(emptyToNull, z.string().max(400).nullable().optional()),
  items: z
    .array(
      z.object({
        productId: z.string().uuid(),
        quantity: z.coerce.number().int().min(1),
        freeQty: z.coerce.number().int().min(0).optional().default(0),
        pcdRateOverride: z.coerce.number().min(0.01).optional(),
        hsnCode: z.preprocess(emptyToNull, z.string().max(30).nullable().optional()),
        packSize: z.preprocess(emptyToNull, z.string().max(50).nullable().optional()),
        batchNo: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
        manufacturerName: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
        expRaw: z.preprocess(emptyToNull, z.string().max(30).nullable().optional()),
        oldMrp: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0).nullable().optional()),
        mrp: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0).nullable().optional()),
        discountPct: z.coerce.number().min(0).max(100).optional().default(0),
        schemeAmount: z.coerce.number().min(0).optional().default(0),
        gstPct: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().min(0).max(100).nullable().optional()),
      })
    )
    .min(1),
});

const ImportScannedPcdGrnSchema = z.object({
  action: z.literal("IMPORT_SCANNED_PCD_GRN"),
  supplier: z.object({
    id: z.preprocess(emptyToNull, z.string().nullable().optional()),
    name: z.string().trim().min(2),
    tagline: z.preprocess(emptyToNull, z.string().nullable().optional()),
    address: z.preprocess((v) => (v == null ? "" : v), z.string().optional().default("")),
    phone: z.preprocess(emptyToNull, z.string().nullable().optional()),
    email: z.preprocess(emptyToNull, z.string().nullable().optional()),
    gstin: z.preprocess(emptyToNull, z.string().nullable().optional()),
    dlNo20B: z.preprocess(emptyToNull, z.string().nullable().optional()),
    dlNo21B: z.preprocess(emptyToNull, z.string().nullable().optional()),
    bankName: z.preprocess(emptyToNull, z.string().nullable().optional()),
    bankBranch: z.preprocess(emptyToNull, z.string().nullable().optional()),
    accountNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
    ifscCode: z.preprocess(emptyToNull, z.string().nullable().optional()),
    creditDays: z.coerce.number().int().min(0).optional().default(30),
    lateInterestPct: z.coerce.number().min(0).max(100).optional().default(24),
    jurisdictionCity: z.preprocess(emptyToNull, z.string().nullable().optional()),
    territorialRestrictionNote: z.preprocess(emptyToNull, z.string().nullable().optional()),
    defaultTerms: z.preprocess(emptyToNull, z.string().nullable().optional()),
  }),
  invoiceNo: z.string().trim().min(1),
  invoiceType: z.preprocess(emptyToNull, z.string().nullable().optional()),
  paymentTermsType: z.preprocess(emptyToNull, z.string().nullable().optional()),
  invoiceDate: z.string().trim().min(4),
  dueDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  orderNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
  orderDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  lrNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
  lrDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  cases: z.coerce.number().int().min(0).optional().default(0),
  transport: z.preprocess(emptyToNull, z.string().nullable().optional()),
  weight: z.preprocess(emptyToNull, z.string().nullable().optional()),
  eWayBillNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
  deliveryAt: z.preprocess(emptyToNull, z.string().nullable().optional()),
  specialNote: z.preprocess(emptyToNull, z.string().nullable().optional()),
  ackNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
  ackDate: z.preprocess(emptyToNull, z.string().nullable().optional()),
  irnNo: z.preprocess(emptyToNull, z.string().nullable().optional()),
  crDrNoteAmount: z.coerce.number().optional().default(0),
  roundOff: z.preprocess((v) => (v === "" || v === null || v === undefined ? null : v), z.coerce.number().nullable().optional()),
  items: z.array(z.any()).min(1),
});

const NormalizePcdStripWiseSchema = z.object({
  action: z.literal("NORMALIZE_PCD_STRIP_WISE"),
  productIds: z.array(z.string().uuid()).optional(),
});

const PcdPostSchema = z.discriminatedUnion("action", [
  UpsertProductTermSchema,
  CreateAgreementSchema,
  UpdateAgreementSchema,
  CreateDispatchSchema,
  ImportScannedPcdGrnSchema,
  NormalizePcdStripWiseSchema,
]);

async function getPcdHandler(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const format = (searchParams.get("format") || "JSON").toUpperCase();
    const agreementDraftId = searchParams.get("agreementDraftId");
    const dispatchSlipId = searchParams.get("dispatchSlipId");

    const overview = await PcdService.getOverview();
    const generatedBy = `Admin (${req.user.sub.slice(0, 8)})`;
    const dateSlug = new Date().toISOString().slice(0, 10);

    if (dispatchSlipId) {
      const disp = overview.dispatches.find((d) => d.id === dispatchSlipId);
      if (!disp) return badRequest("PCD dispatch invoice not found");
      const html = buildPcdDispatchInvoiceSlipHtml({
        dispatch: disp,
        company: overview.company,
        generatedBy,
      });
      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `inline; filename="PCD_Invoice_${disp.dispatchNo}.html"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (agreementDraftId) {
      const ag = overview.agreements.find((a) => a.id === agreementDraftId);
      if (!ag) return badRequest("Agreement not found for legal draft preview");
      const html = buildPcdDraftAgreementHtml({
        company: overview.company,
        agreement: ag,
        products: overview.products,
      });
      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `inline; filename="PCD_Agreement_${ag.agreementNo}.html"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "XLSX") {
      const bytes = await buildPcdWorkbookXlsx({
        products: overview.products,
        agreements: overview.agreements,
        dispatches: overview.dispatches,
        generatedBy,
      });
      return new NextResponse(Buffer.from(bytes), {
        status: 200,
        headers: {
          "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          "Content-Disposition": `attachment; filename="PCD_Franchise_Model_${dateSlug}.xlsx"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "CSV") {
      const csv = buildPcdSummaryCsv({
        products: overview.products,
        agreements: overview.agreements,
        dispatches: overview.dispatches,
        generatedBy,
      });
      return new NextResponse(csv, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="PCD_Franchise_Model_${dateSlug}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }

    if (format === "HTML") {
      const html = buildPcdReportHtml({
        products: overview.products,
        agreements: overview.agreements,
        dispatches: overview.dispatches,
        generatedBy,
      });
      return new NextResponse(html, {
        status: 200,
        headers: {
          "Content-Type": "text/html; charset=utf-8",
          "Content-Disposition": `attachment; filename="PCD_Franchise_Model_${dateSlug}.html"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return ok(overview);
  } catch (err: any) {
    console.error("[GET /api/inventory/pcd]", err);
    return apiError("INTERNAL_SERVER_ERROR", err.message || "Failed to load PCD model", 500);
  }
}

async function postPcdHandler(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = PcdPostSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest("Invalid PCD request payload", parsed.error.flatten());
    }

    const data = parsed.data;
    if (data.action === "UPSERT_PRODUCT_TERM") {
      const term = await PcdService.upsertProductTerm(data);
      return ok({ term, message: "PCD product rate & scheme updated." });
    }

    if (data.action === "CREATE_AGREEMENT" || data.action === "UPDATE_AGREEMENT") {
      const agreement = await PcdService.saveAgreement(data, req.user.sub);
      return data.action === "CREATE_AGREEMENT"
        ? created({ agreement, message: "PCD Franchise Agreement saved." })
        : ok({ agreement, message: "PCD Franchise Agreement updated." });
    }

    if (data.action === "IMPORT_SCANNED_PCD_GRN") {
      const imported = await PcdService.importScannedPcdInwardInvoice(data, req.user.sub);
      return created({
        ...imported,
        message: `Scanned PCD Bill ${imported.invoiceNo} provisioned into exclusive PCD stock (${imported.summary.totalItems} SKUs, ${imported.summary.totalQty} Boxes normalized strip-wise).`,
      });
    }

    if (data.action === "NORMALIZE_PCD_STRIP_WISE") {
      const result = await PcdService.normalizeExistingPcdListToStrips(req.user.sub, data.productIds);
      return ok({
        ...result,
        message:
          result.convertedCount > 0
            ? `Converted ${result.convertedCount} multi-strip PCD medicine(s) to strip-wise stock & pricing.`
            : "All PCD medicines are already strip-wise.",
      });
    }

    const dispatch = await PcdService.createDispatch(data, req.user.sub);
    return created({ dispatch, message: `PCD Dispatch ${dispatch.dispatchNo} recorded.` });
  } catch (err: any) {
    if (err instanceof PcdBusinessError) {
      return apiError(err.code, err.message, err.statusCode, err.details);
    }
    console.error("[POST /api/inventory/pcd]", err);
    return apiError("INTERNAL_SERVER_ERROR", err.message || "PCD operation failed", 500);
  }
}

export const GET = withAuth(getPcdHandler, [Role.ADMIN]);
export const POST = withAuth(postPcdHandler, [Role.ADMIN]);
