import { Role } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { ok, created, badRequest, apiError } from "@/lib/api-response";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { PurchaseBusinessError, PurchaseInvoiceService } from "@/services/purchase-invoice.service";

const emptyToNull = (v: unknown) => (v === "" || v === null || v === undefined ? null : v);

const SupplierSchema = z.object({
  id: z.preprocess(emptyToNull, z.string().nullable().optional()),
  name: z.string().trim().min(2, "Supplier legal name is required").max(160),
  tagline: z.preprocess(emptyToNull, z.string().max(120).nullable().optional()),
  address: z.preprocess((v) => (v == null ? "" : v), z.string().max(500).optional().default("")),
  phone: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  email: z.preprocess(emptyToNull, z.string().max(120).nullable().optional()),
  gstin: z.preprocess(emptyToNull, z.string().max(25).nullable().optional()),
  stateCode: z.preprocess(emptyToNull, z.string().max(4).nullable().optional()),
  dlNo20B: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  dlNo21B: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  bankName: z.preprocess(emptyToNull, z.string().max(120).nullable().optional()),
  bankBranch: z.preprocess(emptyToNull, z.string().max(120).nullable().optional()),
  accountNo: z.preprocess(emptyToNull, z.string().max(60).nullable().optional()),
  ifscCode: z.preprocess(emptyToNull, z.string().max(25).nullable().optional()),
  creditDays: z.coerce.number().int().min(0).max(365).optional().default(30),
  lateInterestPct: z.coerce.number().min(0).max(100).optional().default(24),
  jurisdictionCity: z.preprocess(emptyToNull, z.string().max(80).nullable().optional()),
  territorialRestrictionNote: z.preprocess(emptyToNull, z.string().max(240).nullable().optional()),
  defaultTerms: z.preprocess(emptyToNull, z.string().max(2000).nullable().optional()),
});

async function getSuppliers() {
  try {
    const suppliers = await db.supplier.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });
    return ok({
      suppliers: suppliers.map((s) => ({
        ...s,
        lateInterestPct: Number(s.lateInterestPct ?? 24),
      })),
    });
  } catch (err: any) {
    console.error("[GET /api/suppliers]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to fetch suppliers", 500);
  }
}

async function saveSupplier(req: AuthedRequest, isUpdate: boolean) {
  try {
    const body = await req.json();
    const parsed = SupplierSchema.safeParse(body);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return badRequest(issue ? `${issue.path.join(".")}: ${issue.message}` : "Invalid supplier payload", parsed.error.flatten());
    }
    if (isUpdate && !parsed.data.id) {
      return badRequest("Supplier id is required for update");
    }

    const supplier = await PurchaseInvoiceService.saveSupplier(parsed.data);
    const formatted = { ...supplier, lateInterestPct: Number(supplier.lateInterestPct ?? 24) };
    return isUpdate ? ok({ supplier: formatted }) : created({ supplier: formatted });
  } catch (err: any) {
    if (err instanceof PurchaseBusinessError) {
      return apiError(err.code, err.message, err.statusCode, err.details);
    }
    console.error("[POST/PUT /api/suppliers]", err);
    return apiError("INTERNAL_SERVER_ERROR", err?.message || "Failed to save supplier", 500);
  }
}

export const GET = withAuth(getSuppliers, [Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]);
export const POST = withAuth((req) => saveSupplier(req, false), [Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]);
export const PUT = withAuth((req) => saveSupplier(req, true), [Role.ADMIN, Role.WAREHOUSE, Role.FINANCE]);
