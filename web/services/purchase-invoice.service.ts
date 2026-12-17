import { DmsCategory, DmsStatus, Role, type InventoryScope } from "@prisma/client";
import { db } from "@/lib/db";
import { round2 } from "@/lib/gst";
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  postAutoLedger,
  SYSTEM_ACCOUNT_CODES,
  type LedgerLine,
} from "@/lib/ledger";
import {
  computePurchaseInvoiceSummary,
  convertBoxToStripPricing,
  normalizeSkuSlug,
  parseInvoiceDateInput,
  parseStripsPerPack,
  type PurchaseLineInput,
} from "@/lib/purchase-invoice";

export class PurchaseBusinessError extends Error {
  statusCode: number;
  code: string;
  details?: unknown;
  constructor(code: string, message: string, statusCode = 400, details?: unknown) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
  }
}

export interface CreateSupplierInput {
  id?: string | null;
  name: string;
  tagline?: string | null;
  address?: string | null;
  phone?: string | null;
  email?: string | null;
  gstin?: string | null;
  stateCode?: string | null;
  dlNo20B?: string | null;
  dlNo21B?: string | null;
  bankName?: string | null;
  bankBranch?: string | null;
  accountNo?: string | null;
  ifscCode?: string | null;
  creditDays?: number | null;
  lateInterestPct?: number | null;
  jurisdictionCity?: string | null;
  territorialRestrictionNote?: string | null;
  defaultTerms?: string | null;
}

export interface CreatePurchaseInvoiceInput {
  supplierId: string;
  invoiceNo: string;
  invoiceType?: string | null;
  paymentTermsType?: string | null;
  invoiceDate: string;
  dueDate?: string | null;
  orderNo?: string | null;
  orderDate?: string | null;
  lrNo?: string | null;
  lrDate?: string | null;
  cases?: number | null;
  transport?: string | null;
  weight?: string | null;
  eWayBillNo?: string | null;
  deliveryAt?: string | null;
  specialNote?: string | null;
  ackNo?: string | null;
  ackDate?: string | null;
  irnNo?: string | null;
  targetInventoryScope?: "COMPANY" | "PCD";
  crDrNoteAmount?: number | null;
  roundOff?: number | null;
  items: PurchaseLineInput[];
  sourceFileUrl?: string | null;
  sourceFileName?: string | null;
  sourceFileType?: string | null;
  sourceFileSize?: number | null;
  archiveToDms?: boolean;
  markPaidImmediately?: boolean;
  initialPaymentMode?: string | null;
  initialPaymentReferenceNo?: string | null;
}

export interface RecordSupplierPaymentInput {
  amount: number;
  mode?: string | null;
  referenceNo?: string | null;
  paidAt?: string | null;
  notes?: string | null;
}

function toIsoDate(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function deriveStateCode(gstin: string | null | undefined, explicit?: string | null): string | null {
  const cleanExplicit = String(explicit ?? "").trim();
  if (cleanExplicit) return cleanExplicit.slice(0, 2);
  const cleanGstin = String(gstin ?? "").trim().toUpperCase();
  if (/^\d{2}/.test(cleanGstin)) return cleanGstin.slice(0, 2);
  return null;
}

async function ensureChartAccountsExist(tx: any, codes: string[]): Promise<void> {
  if (!tx.chartOfAccount?.findMany || !tx.chartOfAccount?.create) return;
  const uniqueCodes = [...new Set(codes)];
  if (uniqueCodes.length === 0) return;

  const existing = await tx.chartOfAccount.findMany({
    where: { code: { in: uniqueCodes } },
    select: { code: true },
  });
  const present = new Set((existing || []).map((a: any) => String(a.code)));
  const missing = uniqueCodes.filter((c) => !present.has(c));

  for (const code of missing) {
    const def = DEFAULT_CHART_OF_ACCOUNTS.find((d) => d.code === code);
    if (!def) continue;
    await tx.chartOfAccount.create({
      data: {
        code: def.code,
        name: def.name,
        type: def.type,
      },
    });
  }
}

async function generateUniqueSku(tx: any, productName: string, reserved: Set<string>): Promise<string> {
  const base = normalizeSkuSlug(productName);
  let suffix = 0;
  while (suffix < 500) {
    const candidate = suffix === 0 ? base : `${base}-${suffix + 1}`;
    if (!reserved.has(candidate.toUpperCase())) {
      const exists = await tx.product.findFirst({
        where: { sku: { equals: candidate, mode: "insensitive" } },
        select: { id: true },
      });
      if (!exists) {
        reserved.add(candidate.toUpperCase());
        return candidate;
      }
    }
    suffix += 1;
  }
  const fallback = `${base}-${Date.now().toString().slice(-5)}`;
  reserved.add(fallback.toUpperCase());
  return fallback;
}

function buildMrpRevisionMessage(oldMrp: number | null, newMrp: number, specialNote?: string | null): string | null {
  if (!oldMrp || oldMrp <= 0 || Math.abs(oldMrp - newMrp) <= 0.005) return null;
  const base = `MRP revised ₹${oldMrp.toFixed(2)} → ₹${newMrp.toFixed(2)}`;
  const noteTrimmed = String(specialNote ?? "").trim();
  return noteTrimmed ? `${base} (${noteTrimmed})` : base;
}

async function postSupplierPaymentGL(
  tx: any,
  payment: { id: string; amount: number; mode: string; paidAt: Date },
  invoiceNo: string,
  supplierName: string
) {
  const cashOrBankCode =
    String(payment.mode || "NEFT").toUpperCase() === "CASH"
      ? SYSTEM_ACCOUNT_CODES.cash
      : SYSTEM_ACCOUNT_CODES.bank;

  const lines: LedgerLine[] = [
    { accountCode: SYSTEM_ACCOUNT_CODES.accountsPayable, debit: payment.amount },
    { accountCode: cashOrBankCode, credit: payment.amount },
  ];

  await ensureChartAccountsExist(
    tx,
    lines.map((l) => l.accountCode)
  );

  await postAutoLedger(tx, {
    sourceType: "PURCHASE_INVOICE",
    sourceId: `PAY:${payment.id}`,
    date: payment.paidAt,
    narration: `Supplier Payment (${payment.mode}) — ${supplierName} · Inv ${invoiceNo}`,
    lines,
  });
}

export class PurchaseInvoiceService {
  static async saveSupplier(input: CreateSupplierInput) {
    const cleanName = String(input.name ?? "").trim();
    if (!cleanName) {
      throw new PurchaseBusinessError("INVALID_SUPPLIER", "Supplier legal name is required", 400);
    }

    const cleanGstin = input.gstin ? String(input.gstin).trim().toUpperCase() : null;
    const stateCode = deriveStateCode(cleanGstin, input.stateCode);

    const payload = {
      name: cleanName,
      tagline: input.tagline?.trim() || null,
      address: input.address?.trim() || "",
      phone: input.phone?.trim() || null,
      email: input.email?.trim() || null,
      gstin: cleanGstin,
      stateCode,
      dlNo20B: input.dlNo20B?.trim() || null,
      dlNo21B: input.dlNo21B?.trim() || null,
      bankName: input.bankName?.trim() || null,
      bankBranch: input.bankBranch?.trim() || null,
      accountNo: input.accountNo?.trim() || null,
      ifscCode: input.ifscCode?.trim()?.toUpperCase() || null,
      creditDays: input.creditDays != null ? Math.max(0, Number(input.creditDays)) : 30,
      lateInterestPct: input.lateInterestPct != null ? round2(Math.max(0, Number(input.lateInterestPct))) : 24,
      jurisdictionCity: input.jurisdictionCity?.trim() || null,
      territorialRestrictionNote: input.territorialRestrictionNote?.trim() || null,
      defaultTerms: input.defaultTerms?.trim() || null,
    };

    if (input.id) {
      const existing = await db.supplier.findUnique({ where: { id: input.id } });
      if (!existing) {
        throw new PurchaseBusinessError("SUPPLIER_NOT_FOUND", "Supplier not found", 404);
      }
      return db.supplier.update({ where: { id: input.id }, data: payload });
    }

    return db.supplier.upsert({
      where: { name: cleanName },
      create: payload,
      update: payload,
    });
  }

  static async getOverview(options: { userRole: string; scopeFilter?: string | null; supplierId?: string | null }) {
    const isAdmin = options.userRole === Role.ADMIN;
    const requestedScope = String(options.scopeFilter ?? "").toUpperCase();

    if (requestedScope === "PCD" && !isAdmin) {
      throw new PurchaseBusinessError("FORBIDDEN", "Only Admin can access PCD inward purchase records.", 403);
    }

    const invoiceWhere: any = {};
    if (!isAdmin) {
      invoiceWhere.targetInventoryScope = "COMPANY";
    } else if (requestedScope === "COMPANY" || requestedScope === "PCD") {
      invoiceWhere.targetInventoryScope = requestedScope;
    }
    if (options.supplierId) {
      invoiceWhere.supplierId = options.supplierId;
    }

    const productWhere: any = !isAdmin
      ? { inventoryScope: "COMPANY" }
      : requestedScope === "COMPANY" || requestedScope === "PCD"
      ? { inventoryScope: requestedScope }
      : {};

    const batchWhere: any = !isAdmin
      ? { product: { inventoryScope: "COMPANY" } }
      : requestedScope === "COMPANY" || requestedScope === "PCD"
      ? { product: { inventoryScope: requestedScope } }
      : {};

    const [suppliersRaw, invoicesRaw, batchesRaw, productsRaw, companyRaw] = await Promise.all([
      db.supplier.findMany({
        where: { isActive: true },
        orderBy: { name: "asc" },
      }),
      db.purchaseInvoice.findMany({
        where: invoiceWhere,
        include: {
          supplier: true,
          items: {
            include: {
              product: { select: { id: true, name: true, sku: true, inventoryScope: true } },
            },
            orderBy: { lineNo: "asc" },
          },
          payments: { orderBy: { paidAt: "desc" } },
        },
        orderBy: [{ invoiceDate: "desc" }, { createdAt: "desc" }],
        take: 150,
      }),
      db.productBatch.findMany({
        where: batchWhere,
        include: {
          product: {
            select: {
              id: true,
              name: true,
              sku: true,
              inventoryScope: true,
              mrp: true,
              oldMrp: true,
              ptr: true,
              price: true,
              stockQty: true,
            },
          },
          purchaseInvoice: {
            select: {
              id: true,
              invoiceNo: true,
              invoiceDate: true,
              supplier: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ expDate: "asc" }, { createdAt: "desc" }],
        take: 250,
      }),
      db.product.findMany({
        where: productWhere,
        include: { pcdTerm: true },
        orderBy: { name: "asc" },
      }),
      db.companySettings.findFirst(),
    ]);

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    const supplierStatsMap = new Map<
      string,
      {
        invoiceCount: number;
        totalBilled: number;
        totalPaid: number;
        outstandingBalance: number;
        overdueBalance: number;
        overdueCount: number;
        accruedLateInterest: number;
      }
    >();

    const invoices = invoicesRaw.map((inv: any) => {
      const grandTotal = Number(inv.grandTotal || 0);
      const paidAmount = Number(inv.paidAmount || 0);
      const balanceDue = round2(Math.max(0, grandTotal - paidAmount));
      const dueDateObj = inv.dueDate ? new Date(inv.dueDate) : null;
      let daysOverdue = 0;
      let isOverdue = false;
      if (dueDateObj && balanceDue > 0) {
        const diffMs = today.getTime() - dueDateObj.getTime();
        if (diffMs > 0) {
          daysOverdue = Math.floor(diffMs / 86400000);
          isOverdue = daysOverdue > 0;
        }
      }
      const interestPct = Number(inv.supplier?.lateInterestPct ?? 24);
      const accruedInterestEstimate =
        isOverdue && balanceDue > 0
          ? round2((balanceDue * (interestPct / 100) * daysOverdue) / 365)
          : 0;

      const cur = supplierStatsMap.get(inv.supplierId) ?? {
        invoiceCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        outstandingBalance: 0,
        overdueBalance: 0,
        overdueCount: 0,
        accruedLateInterest: 0,
      };
      cur.invoiceCount += 1;
      cur.totalBilled = round2(cur.totalBilled + grandTotal);
      cur.totalPaid = round2(cur.totalPaid + paidAmount);
      cur.outstandingBalance = round2(cur.outstandingBalance + balanceDue);
      if (isOverdue) {
        cur.overdueBalance = round2(cur.overdueBalance + balanceDue);
        cur.overdueCount += 1;
        cur.accruedLateInterest = round2(cur.accruedLateInterest + accruedInterestEstimate);
      }
      supplierStatsMap.set(inv.supplierId, cur);

      return {
        id: inv.id,
        supplierId: inv.supplierId,
        supplier: inv.supplier
          ? {
              ...inv.supplier,
              lateInterestPct: Number(inv.supplier.lateInterestPct ?? 24),
            }
          : null,
        invoiceNo: inv.invoiceNo,
        invoiceType: inv.invoiceType,
        paymentTermsType: inv.paymentTermsType,
        invoiceDate: toIsoDate(inv.invoiceDate),
        dueDate: inv.dueDate ? toIsoDate(inv.dueDate) : null,
        orderNo: inv.orderNo,
        orderDate: inv.orderDate ? toIsoDate(inv.orderDate) : null,
        lrNo: inv.lrNo,
        lrDate: inv.lrDate ? toIsoDate(inv.lrDate) : null,
        cases: inv.cases,
        transport: inv.transport,
        weight: inv.weight,
        eWayBillNo: inv.eWayBillNo,
        deliveryAt: inv.deliveryAt,
        specialNote: inv.specialNote,
        ackNo: inv.ackNo,
        ackDate: inv.ackDate ? toIsoDate(inv.ackDate) : null,
        irnNo: inv.irnNo,
        targetInventoryScope: String(inv.targetInventoryScope),
        taxSplit: inv.taxSplit,
        totalItems: inv.totalItems,
        totalQty: inv.totalQty,
        totalFreeQty: inv.totalFreeQty,
        taxableTotal: Number(inv.taxableTotal || 0),
        schemeTotal: Number(inv.schemeTotal || 0),
        discountTotal: Number(inv.discountTotal || 0),
        totalGst: Number(inv.totalGst || 0),
        cgstTotal: Number(inv.cgstTotal || 0),
        sgstTotal: Number(inv.sgstTotal || 0),
        igstTotal: Number(inv.igstTotal || 0),
        crDrNoteAmount: Number(inv.crDrNoteAmount || 0),
        roundOff: Number(inv.roundOff || 0),
        grandTotal,
        paidAmount,
        balanceDue,
        status: String(inv.status),
        isOverdue,
        daysOverdue,
        accruedInterestEstimate,
        slabSummaryJson: inv.slabSummaryJson,
        sourceFileUrl: inv.sourceFileUrl,
        dmsDocumentId: inv.dmsDocumentId,
        createdAt: inv.createdAt?.toISOString?.() ?? null,
        items: (inv.items || []).map((it: any) => ({
          id: it.id,
          lineNo: it.lineNo,
          productId: it.productId,
          productSku: it.product?.sku ?? null,
          productNameSnapshot: it.productNameSnapshot,
          hsnCode: it.hsnCode,
          packSize: it.packSize,
          qty: it.qty,
          freeQty: it.freeQty,
          batchId: it.batchId,
          batchNo: it.batchNo,
          manufacturerName: it.manufacturerName,
          expDate: it.expDate ? toIsoDate(it.expDate) : null,
          expLabelRaw: it.expLabelRaw,
          oldMrp: it.oldMrp != null ? Number(it.oldMrp) : null,
          mrp: Number(it.mrp || 0),
          rate: Number(it.rate || 0),
          discountPct: Number(it.discountPct || 0),
          schemeAmount: Number(it.schemeAmount || 0),
          gstPct: Number(it.gstPct || 0),
          taxAmount: Number(it.taxAmount || 0),
          taxableAmount: Number(it.taxableAmount || 0),
          lineTotal: Number(it.lineTotal || 0),
          effectiveUnitCost: Number(it.effectiveUnitCost || 0),
        })),
        payments: (inv.payments || []).map((p: any) => ({
          id: p.id,
          amount: Number(p.amount || 0),
          mode: p.mode,
          referenceNo: p.referenceNo,
          paidAt: toIsoDate(p.paidAt),
          notes: p.notes,
        })),
      };
    });

    const suppliers = suppliersRaw.map((s: any) => {
      const stats = supplierStatsMap.get(s.id) ?? {
        invoiceCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        outstandingBalance: 0,
        overdueBalance: 0,
        overdueCount: 0,
        accruedLateInterest: 0,
      };
      return {
        ...s,
        lateInterestPct: Number(s.lateInterestPct ?? 24),
        ...stats,
      };
    });

    const ninetyDaysOut = new Date(today.getTime() + 90 * 86400000);
    const batches = batchesRaw.map((b: any) => {
      const expObj = b.expDate ? new Date(b.expDate) : null;
      const isExpired = Boolean(expObj && expObj < today);
      const isExpiringSoon = Boolean(expObj && !isExpired && expObj <= ninetyDaysOut);
      const oldMrp = b.oldMrp != null ? Number(b.oldMrp) : null;
      const mrp = Number(b.mrp || 0);
      const mrpRevised = Boolean(oldMrp && oldMrp > 0 && Math.abs(oldMrp - mrp) > 0.005);

      return {
        id: b.id,
        productId: b.productId,
        productName: b.product?.name ?? "SKU",
        productSku: b.product?.sku ?? "",
        inventoryScope: String(b.product?.inventoryScope ?? "COMPANY"),
        batchNo: b.batchNo,
        manufacturerName: b.manufacturerName,
        expDate: b.expDate ? toIsoDate(b.expDate) : null,
        expLabelRaw: b.expLabelRaw,
        hsnCode: b.hsnCode,
        packSize: b.packSize,
        qtyReceived: b.qtyReceived,
        freeQtyReceived: b.freeQtyReceived,
        qtyRemaining: b.qtyRemaining,
        purchaseRate: Number(b.purchaseRate || 0),
        oldMrp,
        mrp,
        mrpRevised,
        mrpRevisionNote: b.mrpRevisionNote,
        isExpired,
        isExpiringSoon,
        purchaseInvoiceId: b.purchaseInvoiceId,
        invoiceNo: b.purchaseInvoice?.invoiceNo ?? null,
        invoiceDate: b.purchaseInvoice?.invoiceDate ? toIsoDate(b.purchaseInvoice.invoiceDate) : null,
        supplierName: b.purchaseInvoice?.supplier?.name ?? null,
      };
    });

    const products = productsRaw.map((p: any) => ({
      id: p.id,
      name: p.name,
      sku: p.sku,
      inventoryScope: String(p.inventoryScope),
      hsnCode: p.hsnCode,
      packSize: p.packSize,
      manufacturer: p.manufacturer,
      mrp: Number(p.mrp || 0),
      oldMrp: p.oldMrp != null ? Number(p.oldMrp) : null,
      ptr: p.ptr != null ? Number(p.ptr) : null,
      price: Number(p.price || 0),
      purchaseRate: p.purchaseRate != null ? Number(p.purchaseRate) : null,
      gstPct: p.gstPct != null ? Number(p.gstPct) : 5,
      stockQty: p.stockQty,
      pcdRate: p.pcdTerm ? Number(p.pcdTerm.pcdRate) : null,
    }));

    const kpis = {
      totalInvoices: invoices.length,
      totalPurchasedValue: round2(invoices.reduce((s, i) => s + i.grandTotal, 0)),
      totalPayableOutstanding: round2(invoices.reduce((s, i) => s + i.balanceDue, 0)),
      totalPaid: round2(invoices.reduce((s, i) => s + i.paidAmount, 0)),
      totalInputGst: round2(invoices.reduce((s, i) => s + i.totalGst, 0)),
      overdueInvoicesCount: invoices.filter((i) => i.isOverdue).length,
      accruedLateInterestTotal: round2(invoices.reduce((s, i) => s + i.accruedInterestEstimate, 0)),
      activeBatchesCount: batches.length,
      expiringSoonBatchesCount: batches.filter((b) => b.isExpiringSoon || b.isExpired).length,
      mrpRevisedBatchesCount: batches.filter((b) => b.mrpRevised).length,
    };

    return {
      kpis,
      suppliers,
      invoices,
      batches,
      products,
      company: companyRaw,
    };
  }

  static async createPurchaseInvoice(
    input: CreatePurchaseInvoiceInput,
    userId: string,
    userRole: string
  ) {
    const targetScope: InventoryScope =
      String(input.targetInventoryScope ?? "COMPANY").toUpperCase() === "PCD" ? "PCD" : "COMPANY";

    if (targetScope === "PCD" && userRole !== Role.ADMIN && userRole !== "ADMIN") {
      throw new PurchaseBusinessError(
        "FORBIDDEN",
        "Only Admin can load purchase invoices into the exclusive PCD Franchise stock pool.",
        403
      );
    }

    const cleanInvoiceNo = String(input.invoiceNo ?? "").trim();
    if (!cleanInvoiceNo) {
      throw new PurchaseBusinessError("INVALID_INVOICE_NO", "Supplier Invoice Number is required.", 400);
    }

    const validItems = (input.items || []).filter(
      (it) => String(it.productName ?? "").trim().length > 0 && (Number(it.qty || 0) > 0 || Number(it.freeQty || 0) > 0)
    );
    if (validItems.length === 0) {
      throw new PurchaseBusinessError("EMPTY_ITEMS", "At least one line item with Qty > 0 is required.", 400);
    }

    const parsedInvoiceDate = parseInvoiceDateInput(input.invoiceDate);
    if (!parsedInvoiceDate) {
      throw new PurchaseBusinessError("INVALID_DATE", "Valid Invoice Date (YYYY-MM-DD or DD/MM/YYYY) is required.", 400);
    }

    const supplier = await db.supplier.findUnique({ where: { id: input.supplierId } });
    if (!supplier) {
      throw new PurchaseBusinessError("SUPPLIER_NOT_FOUND", "Selected supplier does not exist.", 404);
    }

    const company = await db.companySettings.findFirst();

    const parsedDueDate =
      parseInvoiceDateInput(input.dueDate) ??
      new Date(parsedInvoiceDate.getTime() + (supplier.creditDays || 30) * 86400000);

    const parsedOrderDate = parseInvoiceDateInput(input.orderDate);
    const parsedLrDate = parseInvoiceDateInput(input.lrDate);
    const parsedAckDate = parseInvoiceDateInput(input.ackDate);

    const summary = computePurchaseInvoiceSummary(validItems, {
      supplierGstin: supplier.gstin,
      companyGstin: company?.gstin ?? null,
      crDrNoteAmount: Number(input.crDrNoteAmount ?? 0),
      explicitRoundOff: input.roundOff !== undefined ? input.roundOff : null,
    });

    const result = await db.$transaction(async (tx: any) => {
      const duplicate = await tx.purchaseInvoice.findFirst({
        where: { supplierId: supplier.id, invoiceNo: cleanInvoiceNo },
        select: { id: true },
      });
      if (duplicate) {
        throw new PurchaseBusinessError(
          "DUPLICATE_INVOICE",
          `Purchase invoice ${cleanInvoiceNo} is already recorded for ${supplier.name}.`,
          409
        );
      }

      const employee = await tx.employee.findUnique({
        where: { userId },
        select: { id: true },
      });

      let dmsDocumentId: string | null = null;
      if (input.sourceFileUrl && input.archiveToDms !== false && tx.dmsDocument?.create) {
        const docCount = await tx.dmsDocument.count();
        const docId = `DOC-${String(docCount + 1).padStart(5, "0")}`;
        const createdDms = await tx.dmsDocument.create({
          data: {
            id: docId,
            title: `Purchase Invoice ${cleanInvoiceNo} — ${supplier.name}`,
            category: DmsCategory.Tax_KYC,
            fileType: input.sourceFileType || "PDF",
            currentVersion: "1.0",
            status: DmsStatus.Active,
            authorId: userId,
            authorName: `Supplier GRN`,
            fileUrl: input.sourceFileUrl,
            fileName: input.sourceFileName || `${cleanInvoiceNo}.pdf`,
            fileSize: BigInt(Math.max(1, Number(input.sourceFileSize ?? 1024))),
            referenceNumber: cleanInvoiceNo,
            executionDate: parsedInvoiceDate,
            jurisdictionCity: supplier.jurisdictionCity || null,
            notes: `Archived inward vendor GST bill from ${supplier.name} (GSTIN: ${supplier.gstin || "N/A"})`,
          },
        });
        if (tx.dmsVersion?.create) {
          await tx.dmsVersion.create({
            data: {
              documentId: createdDms.id,
              versionLabel: "1.0",
              fileUrl: input.sourceFileUrl,
              fileSizeBytes: BigInt(Math.max(1, Number(input.sourceFileSize ?? 1024))),
              changeLog: "Inward supplier invoice archived on GRN creation",
              uploadedBy: userId,
              uploadedName: "Purchase GRN",
            },
          });
        }
        dmsDocumentId = createdDms.id;
      }

      const invoice = await tx.purchaseInvoice.create({
        data: {
          supplierId: supplier.id,
          invoiceNo: cleanInvoiceNo,
          invoiceType: String(input.invoiceType || "GST INVOICE").trim(),
          paymentTermsType: String(input.paymentTermsType || "CREDIT").trim().toUpperCase(),
          invoiceDate: parsedInvoiceDate,
          dueDate: parsedDueDate,
          orderNo: input.orderNo?.trim() || null,
          orderDate: parsedOrderDate,
          lrNo: input.lrNo?.trim() || null,
          lrDate: parsedLrDate,
          cases: Math.max(0, Number(input.cases ?? 0)),
          transport: input.transport?.trim() || null,
          weight: input.weight?.trim() || null,
          eWayBillNo: input.eWayBillNo?.trim() || null,
          deliveryAt: input.deliveryAt?.trim() || null,
          specialNote: input.specialNote?.trim() || null,
          ackNo: input.ackNo?.trim() || null,
          ackDate: parsedAckDate,
          irnNo: input.irnNo?.trim() || null,
          targetInventoryScope: targetScope,
          taxSplit: summary.taxSplit,
          totalItems: summary.totalItems,
          totalQty: summary.totalQty,
          totalFreeQty: summary.totalFreeQty,
          taxableTotal: summary.taxableTotal,
          schemeTotal: summary.schemeTotal,
          discountTotal: summary.discountTotal,
          totalGst: summary.totalGst,
          cgstTotal: summary.cgstTotal,
          sgstTotal: summary.sgstTotal,
          igstTotal: summary.igstTotal,
          crDrNoteAmount: summary.crDrNoteAmount,
          roundOff: summary.roundOff,
          grandTotal: summary.grandTotal,
          paidAmount: 0,
          status: "UNPAID",
          slabSummaryJson: summary.slabSummary,
          sourceFileUrl: input.sourceFileUrl || null,
          dmsDocumentId,
          createdById: userId,
        },
      });

      const reservedSkus = new Set<string>();
      const productCache = new Map<string, any>();

      for (let i = 0; i < validItems.length; i++) {
        const rawLine = validItems[i];
        const comp = summary.lines[i];
        const lineRevisionNote = buildMrpRevisionMessage(comp.oldMrp, comp.mrp, input.specialNote);

        let product: any = null;
        if (rawLine.productId) {
          product = productCache.get(rawLine.productId) ?? (await tx.product.findUnique({
            where: { id: rawLine.productId },
            include: { pcdTerm: true },
          }));
          if (!product) {
            throw new PurchaseBusinessError(
              "PRODUCT_NOT_FOUND",
              `Product referenced on line ${comp.lineNo} (${comp.productName}) was not found.`,
              404
            );
          }
        } else {
          const skuCand = rawLine.sku?.trim();
          const bySku = skuCand
            ? await tx.product.findFirst({
                where: { sku: { equals: skuCand, mode: "insensitive" } },
                include: { pcdTerm: true },
              })
            : null;
          const byName = !bySku
            ? await tx.product.findFirst({
                where: { name: { equals: comp.productName, mode: "insensitive" } },
                include: { pcdTerm: true },
              })
            : null;
          const matched = bySku ?? byName;
          if (matched) {
            product = productCache.get(matched.id) ?? matched;
          }
        }

        const isStripConvertedPcd = targetScope === "PCD" && rawLine.convertToStrips !== false;
        const stripsPerPack = isStripConvertedPcd
          ? rawLine.stripsPerPack && rawLine.stripsPerPack > 0
            ? Math.round(rawLine.stripsPerPack)
            : parseStripsPerPack(comp.packSize)
          : 1;
        const stripCalc = convertBoxToStripPricing({
          qty: comp.qty,
          freeQty: comp.freeQty,
          effectiveUnitCost: comp.effectiveUnitCost,
          mrp: comp.mrp,
          oldMrp: comp.oldMrp,
          stripsPerPack,
          sellingPtrOverride: rawLine.sellingPtrOverride,
          pcdRateOverride: rawLine.pcdRateOverride,
        });

        const unitCostVal = isStripConvertedPcd ? stripCalc.stripCost : comp.effectiveUnitCost;
        const mrpForProd = isStripConvertedPcd
          ? stripCalc.stripMrp
          : comp.mrp > 0
          ? comp.mrp
          : round2(comp.effectiveUnitCost * 1.4);
        const oldMrpForProd = isStripConvertedPcd ? stripCalc.stripOldMrp : comp.oldMrp;
        const stockToAdd = isStripConvertedPcd ? stripCalc.stripTotalQty : comp.qty + comp.freeQty;
        const batchQtyRec = isStripConvertedPcd ? stripCalc.stripQty : comp.qty;
        const batchFreeRec = isStripConvertedPcd ? stripCalc.stripFreeQty : comp.freeQty;

        if (product) {
          const existingScope = String(product.inventoryScope || "COMPANY").toUpperCase();
          if (existingScope !== targetScope) {
            throw new PurchaseBusinessError(
              "SCOPE_MISMATCH",
              `Line ${comp.lineNo} (${product.name} · ${product.sku}) belongs to ${existingScope} inventory and cannot be inwarded into ${targetScope} stock.`,
              409
            );
          }
        } else {
          const sku = rawLine.sku?.trim() || (await generateUniqueSku(tx, comp.productName, reservedSkus));
          const mrpVal = mrpForProd;
          const ptrVal = isStripConvertedPcd
            ? stripCalc.stripPtr
            : rawLine.sellingPtrOverride && rawLine.sellingPtrOverride > 0
            ? round2(rawLine.sellingPtrOverride)
            : round2(mrpVal * 0.8);
          const ptsVal = isStripConvertedPcd ? stripCalc.stripPts : round2(ptrVal * 0.9);
          const pcdRateVal = isStripConvertedPcd
            ? stripCalc.stripPcdRate
            : rawLine.pcdRateOverride && rawLine.pcdRateOverride > 0
            ? round2(rawLine.pcdRateOverride)
            : round2(Math.max(unitCostVal * 1.15, mrpVal * 0.68));
          const priceVal = targetScope === "PCD" ? pcdRateVal : ptrVal;

          product = await tx.product.create({
            data: {
              name: comp.productName,
              sku,
              inventoryScope: targetScope,
              price: priceVal,
              mrp: mrpVal,
              oldMrp: oldMrpForProd,
              mrpRevisionNote: lineRevisionNote,
              ptr: ptrVal,
              pts: ptsVal,
              purchaseRate: unitCostVal,
              packSize: comp.packSize,
              hsnCode: comp.hsnCode,
              manufacturer: comp.manufacturerName,
              gstPct: comp.gstPct,
              stockQty: 0,
              currentBatchNo: comp.batchNo,
              currentExpDate: comp.expDate,
            },
          });

          if (targetScope === "PCD" && tx.pcdProductTerm?.create) {
            await tx.pcdProductTerm.create({
              data: {
                productId: product.id,
                pcdRate: pcdRateVal,
                moqUnits: 100,
                isActiveForPcd: true,
                isMonopolyEligible: true,
                notes:
                  stripsPerPack > 1
                    ? `Auto-provisioned via Supplier Invoice ${cleanInvoiceNo} · Strip-wise (÷${stripsPerPack})`
                    : `Auto-provisioned via Supplier Invoice ${cleanInvoiceNo}`,
              },
            });
          }
        }

        const nextStockQty = Number(product.stockQty || 0) + stockToAdd;

        const updateData: any = {
          stockQty: nextStockQty,
          purchaseRate: unitCostVal,
          currentBatchNo: comp.batchNo,
          gstPct: comp.gstPct,
        };
        if (mrpForProd > 0) updateData.mrp = mrpForProd;
        if (oldMrpForProd !== null) updateData.oldMrp = oldMrpForProd;
        if (isStripConvertedPcd && comp.mrp > 0) {
          updateData.ptr = stripCalc.stripPtr;
          updateData.pts = stripCalc.stripPts;
        }
        if (lineRevisionNote) updateData.mrpRevisionNote = lineRevisionNote;
        if (comp.expDate) updateData.currentExpDate = comp.expDate;
        if (comp.hsnCode) updateData.hsnCode = comp.hsnCode;
        if (comp.packSize) updateData.packSize = comp.packSize;
        if (comp.manufacturerName) updateData.manufacturer = comp.manufacturerName;
        if (targetScope === "COMPANY" && rawLine.sellingPtrOverride && rawLine.sellingPtrOverride > 0) {
          updateData.ptr = round2(rawLine.sellingPtrOverride);
          updateData.price = round2(rawLine.sellingPtrOverride);
        }
        if (targetScope === "PCD" && rawLine.pcdRateOverride && rawLine.pcdRateOverride > 0) {
          updateData.price = round2(rawLine.pcdRateOverride);
        }

        const updatedProduct = await tx.product.update({
          where: { id: product.id },
          data: updateData,
        });
        productCache.set(product.id, updatedProduct);

        if (targetScope === "PCD" && rawLine.pcdRateOverride && rawLine.pcdRateOverride > 0 && tx.pcdProductTerm?.upsert) {
          await tx.pcdProductTerm.upsert({
            where: { productId: product.id },
            create: {
              productId: product.id,
              pcdRate: round2(rawLine.pcdRateOverride),
              moqUnits: 100,
              isActiveForPcd: true,
              isMonopolyEligible: true,
            },
            update: {
              pcdRate: round2(rawLine.pcdRateOverride),
            },
          });
        }

        const batch = await tx.productBatch.create({
          data: {
            productId: product.id,
            purchaseInvoiceId: invoice.id,
            batchNo: comp.batchNo,
            manufacturerName: comp.manufacturerName,
            expDate: comp.expDate,
            expLabelRaw: comp.expLabelRaw || null,
            hsnCode: comp.hsnCode,
            packSize: comp.packSize,
            qtyReceived: batchQtyRec,
            freeQtyReceived: batchFreeRec,
            qtyRemaining: stockToAdd,
            purchaseRate: unitCostVal,
            oldMrp: oldMrpForProd,
            mrp: mrpForProd,
            mrpRevisionNote: lineRevisionNote,
          },
        });

        await tx.purchaseInvoiceItem.create({
          data: {
            purchaseInvoiceId: invoice.id,
            productId: product.id,
            batchId: batch.id,
            lineNo: comp.lineNo,
            productNameSnapshot: comp.productName,
            hsnCode: comp.hsnCode,
            packSize: comp.packSize,
            qty: comp.qty,
            freeQty: comp.freeQty,
            batchNo: comp.batchNo,
            manufacturerName: comp.manufacturerName,
            expDate: comp.expDate,
            expLabelRaw: comp.expLabelRaw || null,
            oldMrp: comp.oldMrp,
            mrp: comp.mrp,
            rate: comp.rate,
            discountPct: comp.discountPct,
            schemeAmount: comp.schemeAmount,
            gstPct: comp.gstPct,
            taxAmount: comp.taxAmount,
            taxableAmount: comp.taxableAmount,
            lineTotal: comp.lineTotal,
            effectiveUnitCost: comp.effectiveUnitCost,
          },
        });

        await tx.inventoryMovement.create({
          data: {
            productId: product.id,
            batchId: batch.id,
            purchaseInvoiceId: invoice.id,
            type: "PURCHASE_GRN",
            delta: stockToAdd,
            quantityAfter: nextStockQty,
            unitCost: unitCostVal,
            employeeId: employee?.id ?? null,
            note: `Inward GRN ${cleanInvoiceNo} (${supplier.name}) · Batch ${comp.batchNo}${comp.manufacturerName ? ` · Mfg ${comp.manufacturerName}` : ""}${stripsPerPack > 1 ? ` · ${comp.qty + comp.freeQty} Box × ${stripsPerPack} = ${stockToAdd} Strips` : ""}${comp.freeQty > 0 && stripsPerPack === 1 ? ` · +${comp.freeQty} Free` : ""}`,
          },
        });
      }

      // Post Balanced Double-Entry GL Voucher
      const glLines: LedgerLine[] = [];
      if (summary.taxableTotal > 0) {
        glLines.push({ accountCode: SYSTEM_ACCOUNT_CODES.inventory, debit: summary.taxableTotal });
      }
      if (summary.taxSplit === "CGST_SGST") {
        if (summary.cgstTotal > 0) {
          glLines.push({ accountCode: SYSTEM_ACCOUNT_CODES.inputCgst, debit: summary.cgstTotal });
        }
        if (summary.sgstTotal > 0) {
          glLines.push({ accountCode: SYSTEM_ACCOUNT_CODES.inputSgst, debit: summary.sgstTotal });
        }
      } else if (summary.igstTotal > 0) {
        glLines.push({ accountCode: SYSTEM_ACCOUNT_CODES.inputIgst, debit: summary.igstTotal });
      }

      const debitSumBeforeAdj = round2(
        summary.taxableTotal +
          (summary.taxSplit === "CGST_SGST" ? summary.cgstTotal + summary.sgstTotal : summary.igstTotal)
      );
      const netAdjustment = round2(summary.grandTotal - debitSumBeforeAdj);
      if (netAdjustment > 0) {
        glLines.push({ accountCode: SYSTEM_ACCOUNT_CODES.officeAdminExpense, debit: netAdjustment });
      } else if (netAdjustment < 0) {
        glLines.push({
          accountCode: SYSTEM_ACCOUNT_CODES.officeAdminExpense,
          credit: round2(Math.abs(netAdjustment)),
        });
      }

      if (summary.grandTotal > 0) {
        glLines.push({ accountCode: SYSTEM_ACCOUNT_CODES.accountsPayable, credit: summary.grandTotal });
      }

      if (glLines.length >= 2) {
        await ensureChartAccountsExist(
          tx,
          glLines.map((l) => l.accountCode)
        );
        await postAutoLedger(tx, {
          sourceType: "PURCHASE_INVOICE",
          sourceId: invoice.id,
          date: parsedInvoiceDate,
          narration: `Purchase GRN ${cleanInvoiceNo} (${targetScope}) — ${supplier.name}`,
          lines: glLines,
        });
      }

      // Optional instant full settlement when buyer marks Cash / Immediate Payment on entry
      if (input.markPaidImmediately && summary.grandTotal > 0) {
        const payMode = String(
          input.initialPaymentMode || (input.paymentTermsType === "CASH" ? "CASH" : "NEFT")
        )
          .trim()
          .toUpperCase();
        const payment = await tx.supplierPayment.create({
          data: {
            supplierId: supplier.id,
            purchaseInvoiceId: invoice.id,
            amount: summary.grandTotal,
            mode: payMode,
            referenceNo: input.initialPaymentReferenceNo?.trim() || null,
            paidAt: parsedInvoiceDate,
            notes: `Immediate settlement on entry of ${cleanInvoiceNo}`,
            recordedById: userId,
          },
        });
        await tx.purchaseInvoice.update({
          where: { id: invoice.id },
          data: { paidAmount: summary.grandTotal, status: "PAID" },
        });
        await postSupplierPaymentGL(
          tx,
          { id: payment.id, amount: summary.grandTotal, mode: payMode, paidAt: parsedInvoiceDate },
          cleanInvoiceNo,
          supplier.name
        );
      }

      return {
        invoiceId: invoice.id,
        invoiceNo: invoice.invoiceNo,
        targetInventoryScope: targetScope,
        summary,
        dmsDocumentId,
      };
    });

    return result;
  }

  static async recordPayment(
    purchaseInvoiceId: string,
    input: RecordSupplierPaymentInput,
    userId: string
  ) {
    const amount = round2(Number(input.amount || 0));
    if (amount <= 0) {
      throw new PurchaseBusinessError("INVALID_AMOUNT", "Payment amount must be greater than zero.", 400);
    }

    const paidAt = parseInvoiceDateInput(input.paidAt) ?? new Date();
    const mode = String(input.mode || "NEFT").trim().toUpperCase();

    return db.$transaction(async (tx: any) => {
      const invoice = await tx.purchaseInvoice.findUnique({
        where: { id: purchaseInvoiceId },
        include: { supplier: { select: { id: true, name: true } } },
      });
      if (!invoice) {
        throw new PurchaseBusinessError("NOT_FOUND", "Purchase invoice not found.", 404);
      }

      const grandTotal = round2(Number(invoice.grandTotal || 0));
      const alreadyPaid = round2(Number(invoice.paidAmount || 0));
      const remaining = round2(Math.max(0, grandTotal - alreadyPaid));

      if (amount > remaining + 0.01) {
        throw new PurchaseBusinessError(
          "OVERPAYMENT",
          `Payment ₹${amount.toFixed(2)} exceeds remaining balance ₹${remaining.toFixed(2)}.`,
          400
        );
      }

      const payment = await tx.supplierPayment.create({
        data: {
          supplierId: invoice.supplierId,
          purchaseInvoiceId: invoice.id,
          amount,
          mode,
          referenceNo: input.referenceNo?.trim() || null,
          paidAt,
          notes: input.notes?.trim() || null,
          recordedById: userId,
        },
      });

      const newPaidAmount = round2(Math.min(grandTotal, alreadyPaid + amount));
      const newStatus = newPaidAmount >= grandTotal - 0.01 ? "PAID" : "PARTIAL";

      const updatedInvoice = await tx.purchaseInvoice.update({
        where: { id: invoice.id },
        data: { paidAmount: newPaidAmount, status: newStatus },
      });

      await postSupplierPaymentGL(
        tx,
        { id: payment.id, amount, mode, paidAt },
        invoice.invoiceNo,
        invoice.supplier?.name || "Supplier"
      );

      return {
        payment: {
          ...payment,
          amount: Number(payment.amount),
          paidAt: toIsoDate(payment.paidAt),
        },
        paidAmount: Number(updatedInvoice.paidAmount),
        status: updatedInvoice.status,
        balanceDue: round2(Math.max(0, grandTotal - newPaidAmount)),
      };
    });
  }
}
