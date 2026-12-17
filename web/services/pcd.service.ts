import {
  DmsAuditAction,
  InventoryMovementType,
  PcdAgreementStatus,
  PcdModelType,
  Prisma,
} from "@prisma/client";
import {
  computePurchaseInvoiceSummary,
  parseInvoiceDateInput,
  parseStripsPerPack,
  type PurchaseLineInput,
} from "@/lib/purchase-invoice";
import { PurchaseBusinessError, PurchaseInvoiceService } from "@/services/purchase-invoice.service";
import { round2 } from "@/lib/gst";
import { db } from "@/lib/db";
import {
  computePcdUnitEconomics,
  detectMonopolyConflict,
  evaluatePcdLegalReadiness,
  type LinkedDmsLegalDoc,
  type PcdAgreementSummary,
  type PcdDispatchSummary,
  type PcdLegalDocTypeValue,
  type PcdModelTypeValue,
  type PcdProductSummary,
} from "@/lib/pcd-model";

export class PcdBusinessError extends Error {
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

function toIsoDate(val: Date | string | null | undefined): string {
  if (!val) return new Date().toISOString().slice(0, 10);
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

function mapDmsDocToLinked(d: any): LinkedDmsLegalDoc {
  return {
    id: d.id,
    title: d.title,
    category: String(d.category),
    status: String(d.status),
    legalDocType: (d.legalDocType as PcdLegalDocTypeValue | null) ?? null,
    distributorId: d.distributorId ?? null,
    pcdAgreementId: d.pcdAgreementId ?? null,
    referenceNumber: d.referenceNumber ?? null,
    executionDate: d.executionDate ? toIsoDate(d.executionDate) : null,
    expiryDate: d.expiryDate ? toIsoDate(d.expiryDate) : null,
    jurisdictionCity: d.jurisdictionCity ?? null,
    stampDutyPaid: Boolean(d.stampDutyPaid),
    verifiedByLegal: Boolean(d.verifiedByLegal),
    lockLegalDelete: Boolean(d.lockLegalDelete),
    fileUrl: d.fileUrl ?? null,
    fileName: d.fileName ?? null,
  };
}

export class PcdService {
  static async getOverview() {
    const [productsRaw, agreementsRaw, dmsDocsRaw, dispatchesRaw, distributorsRaw, territoriesRaw, companyRaw] =
      await Promise.all([
        db.product.findMany({
          where: { inventoryScope: "PCD" },
          include: { pcdTerm: true },
          orderBy: { name: "asc" },
        }),
        db.pcdFranchiseAgreement.findMany({
          include: {
            distributor: {
              select: { id: true, name: true, address: true, gstNo: true, licenseNo: true },
            },
            territory: { select: { id: true, name: true, region: true } },
            dispatches: { select: { id: true, grandTotal: true } },
          },
          orderBy: { updatedAt: "desc" },
        }),
        db.dmsDocument.findMany({
          where: {
            status: { not: "Deleted" },
            OR: [{ distributorId: { not: null } }, { pcdAgreementId: { not: null } }, { legalDocType: { not: null } }],
          },
          orderBy: { createdAt: "desc" },
        }),
        db.pcdDispatch.findMany({
          include: {
            agreement: { select: { agreementNo: true, districtScope: true } },
            distributor: {
              select: { name: true, address: true, gstNo: true, licenseNo: true, dlNo21B: true, phone: true },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 50,
        }),
        db.distributor.findMany({
          include: { territory: { select: { id: true, name: true, region: true } } },
          orderBy: { name: "asc" },
        }),
        db.territory.findMany({
          select: { id: true, name: true, region: true, zone: true },
          orderBy: { name: "asc" },
        }),
        db.companySettings.findUnique({ where: { id: "singleton" } }),
      ]);

    const products: PcdProductSummary[] = productsRaw.map((p) => {
      const term = p.pcdTerm
        ? {
            id: p.pcdTerm.id,
            productId: p.pcdTerm.productId,
            pcdRate: Number(p.pcdTerm.pcdRate),
            ptsRate: p.pcdTerm.ptsRate !== null ? Number(p.pcdTerm.ptsRate) : null,
            moqUnits: p.pcdTerm.moqUnits,
            defaultSchemeText: p.pcdTerm.defaultSchemeText,
            cashDiscountPct: Number(p.pcdTerm.cashDiscountPct),
            promoSupportPct: Number(p.pcdTerm.promoSupportPct),
            isMonopolyEligible: p.pcdTerm.isMonopolyEligible,
            isActiveForPcd: p.pcdTerm.isActiveForPcd,
            promotionalKitItems: p.pcdTerm.promotionalKitItems,
            notes: p.pcdTerm.notes,
          }
        : null;

      const stripsPerPack = parseStripsPerPack(p.packSize);
      const boxEquivalent = round2(Number(p.stockQty || 0) / stripsPerPack);

      return {
        id: p.id,
        name: p.name,
        sku: p.sku,
        packSize: p.packSize,
        stripsPerPack,
        boxEquivalent,
        therapySegment: p.therapySegment,
        hsnCode: p.hsnCode,
        gstPct: Number(p.gstPct ?? 5),
        mrp: Number(p.mrp || 0),
        ptr: Number(p.ptr || p.price || 0),
        pts: Number(p.pts || 0),
        purchaseRate: Number(p.purchaseRate || 0),
        stockQty: p.stockQty,
        currentBatchNo: p.currentBatchNo,
        currentExpDate: p.currentExpDate ? toIsoDate(p.currentExpDate) : null,
        pcdTerm: term,
        economics: computePcdUnitEconomics(
          {
            mrp: Number(p.mrp || 0),
            ptr: Number(p.ptr || p.price || 0),
            pts: Number(p.pts || 0),
            price: Number(p.price || 0),
            purchaseRate: Number(p.purchaseRate || 0),
            gstPct: Number(p.gstPct ?? 5),
          },
          term
        ),
      };
    });

    const linkedDocs = dmsDocsRaw.map(mapDmsDocToLinked);
    const now = new Date();

    const agreements: PcdAgreementSummary[] = agreementsRaw.map((ag) => {
      const legalReadiness = evaluatePcdLegalReadiness(
        {
          id: ag.id,
          distributorId: ag.distributorId,
          status: ag.status,
          endDate: ag.endDate,
        },
        linkedDocs,
        now
      );

      const matchingDocsCount = linkedDocs.filter(
        (d) => d.pcdAgreementId === ag.id || (!d.pcdAgreementId && d.distributorId === ag.distributorId)
      ).length;

      return {
        id: ag.id,
        agreementNo: ag.agreementNo,
        distributorId: ag.distributorId,
        distributorName: ag.distributor.name,
        distributorAddress: ag.distributor.address,
        distributorGstNo: ag.distributor.gstNo,
        distributorLicenseNo: ag.distributor.licenseNo,
        territoryId: ag.territoryId,
        territoryName: ag.territory.name,
        territoryRegion: ag.territory.region,
        districtScope: ag.districtScope,
        modelType: ag.modelType,
        status: legalReadiness.recommendedStatus,
        minimumMonthlyTarget: Number(ag.minimumMonthlyTarget),
        securityDepositAmount: Number(ag.securityDepositAmount),
        securityDepositRef: ag.securityDepositRef,
        creditDays: ag.creditDays,
        defaultSchemeNote: ag.defaultSchemeNote,
        startDate: toIsoDate(ag.startDate),
        endDate: toIsoDate(ag.endDate),
        jurisdictionCity: ag.jurisdictionCity,
        arbitrationClause: ag.arbitrationClause,
        lockMonopolyConflict: ag.lockMonopolyConflict,
        legalOverrideReason: ag.legalOverrideReason,
        linkedDocsCount: matchingDocsCount,
        dispatchesCount: ag.dispatches.length,
        totalDispatchedValue: Math.round(
          ag.dispatches.reduce((s, d) => s + Number(d.grandTotal || 0), 0)
        ),
        legalReadiness,
      };
    });

    const dispatches: PcdDispatchSummary[] = dispatchesRaw.map((d) => ({
      id: d.id,
      dispatchNo: d.dispatchNo,
      agreementId: d.agreementId,
      agreementNo: d.agreement.agreementNo,
      districtScope: d.agreement.districtScope,
      distributorId: d.distributorId,
      distributorName: d.distributor.name,
      distributorAddress: d.distributor.address ?? null,
      distributorGstNo: d.distributor.gstNo ?? null,
      distributorLicenseNo: d.distributor.licenseNo ?? null,
      distributorDlNo21B: (d.distributor as any).dlNo21B ?? null,
      distributorPhone: (d.distributor as any).phone ?? null,
      invoiceType: d.invoiceType,
      paymentTermsType: d.paymentTermsType,
      invoiceDate: toIsoDate(d.invoiceDate),
      dueDate: d.dueDate ? toIsoDate(d.dueDate) : null,
      orderNo: d.orderNo,
      orderDate: d.orderDate ? toIsoDate(d.orderDate) : null,
      lrNo: d.lrNo,
      lrDate: d.lrDate ? toIsoDate(d.lrDate) : null,
      cases: d.cases,
      transport: d.transport,
      weight: d.weight,
      eWayBillNo: d.eWayBillNo,
      deliveryAt: d.deliveryAt,
      specialNote: d.specialNote,
      ackNo: d.ackNo,
      ackDate: d.ackDate ? toIsoDate(d.ackDate) : null,
      irnNo: d.irnNo,
      taxSplit: d.taxSplit,
      totalItems: d.totalItems,
      totalQty: d.totalQty,
      totalFreeQty: d.totalFreeQty,
      schemeTotal: Number(d.schemeTotal || 0),
      discountTotal: Number(d.discountTotal || 0),
      totalTaxableValue: Number(d.totalTaxableValue),
      totalGstValue: Number(d.totalGstValue),
      cgstTotal: Number(d.cgstTotal || 0),
      sgstTotal: Number(d.sgstTotal || 0),
      igstTotal: Number(d.igstTotal || 0),
      crDrNoteAmount: Number(d.crDrNoteAmount || 0),
      roundOff: Number(d.roundOff || 0),
      grandTotal: Number(d.grandTotal),
      slabSummaryJson: Array.isArray(d.slabSummaryJson) ? (d.slabSummaryJson as any) : null,
      bankDetailsSnapshot: d.bankDetailsSnapshot ?? null,
      termsSnapshot: d.termsSnapshot ?? null,
      sourceScanFileUrl: d.sourceScanFileUrl ?? null,
      deductedStock: d.deductedStock,
      legalClearancePass: d.legalClearancePass,
      legalSnapshotJson: (d.legalSnapshotJson as PcdDispatchSummary["legalSnapshotJson"]) ?? null,
      itemsJson: Array.isArray(d.itemsJson) ? (d.itemsJson as unknown as PcdDispatchSummary["itemsJson"]) : [],
      notes: d.notes,
      createdAt: d.createdAt.toISOString(),
    }));

    const company = companyRaw
      ? {
          name: companyRaw.name,
          address: companyRaw.address,
          phone: companyRaw.phone,
          email: companyRaw.email,
          gstin: companyRaw.gstin,
          dlNo1: companyRaw.dlNo1,
          dlNo2: companyRaw.dlNo2,
          panNo: companyRaw.panNo,
          bankName: companyRaw.bankName,
          bankBranch: companyRaw.bankBranch,
          accountNo: companyRaw.accountNo,
          ifscCode: companyRaw.ifscCode,
        }
      : {
          name: "Trend MR",
          address: "",
          phone: null,
          email: null,
          gstin: null,
          dlNo1: null,
          dlNo2: null,
          panNo: null,
          bankName: null,
          bankBranch: null,
          accountNo: null,
          ifscCode: null,
        };

    const totalPcdStockUnits = products.reduce((s, p) => s + Number(p.stockQty || 0), 0);
    const totalPcdStockBoxes = round2(
      products.reduce((s, p) => s + Number(p.boxEquivalent ?? p.stockQty ?? 0), 0)
    );
    const totalPcdStockCost = Math.round(products.reduce((s, p) => s + p.stockQty * p.economics.companyPurchaseCost, 0));
    const totalPcdStockValue = Math.round(products.reduce((s, p) => s + p.stockQty * p.economics.basePcdRate, 0));
    const totalPcdPotentialProfit = Math.round(totalPcdStockValue - totalPcdStockCost);

    const kpis = {
      totalSkus: products.length,
      configuredSkus: products.filter((p) => p.economics.hasExplicitPcdTerm).length,
      totalPcdStockUnits,
      totalPcdStockBoxes,
      totalPcdStockCost,
      totalPcdStockValue,
      totalPcdPotentialProfit,
      activeMonopolyAgreements: agreements.filter(
        (a) => a.modelType === "MONOPOLY_DISTRICT" && a.status !== "TERMINATED" && a.status !== "SUSPENDED"
      ).length,
      totalAgreements: agreements.length,
      compliantAgreements: agreements.filter((a) => a.legalReadiness.isCompliant).length,
      holdOrPendingAgreements: agreements.filter((a) => !a.legalReadiness.isCompliant).length,
      totalSecurityDeposits: Math.round(agreements.reduce((s, a) => s + a.securityDepositAmount, 0)),
      totalMonthlyCommitments: Math.round(agreements.reduce((s, a) => s + a.minimumMonthlyTarget, 0)),
      dispatchesCount: dispatches.length,
      totalDispatchedValue: Math.round(dispatches.reduce((s, d) => s + d.grandTotal, 0)),
    };

    return {
      kpis,
      products,
      agreements,
      dispatches,
      linkedDocs,
      distributors: distributorsRaw.map((d) => ({
        id: d.id,
        name: d.name,
        address: d.address,
        gstNo: d.gstNo,
        licenseNo: d.licenseNo,
        territoryId: d.territoryId,
        territoryName: d.territory.name,
      })),
      territories: territoriesRaw,
      company,
    };
  }

  static async upsertProductTerm(input: {
    productId: string;
    pcdRate: number;
    ptsRate?: number | null;
    moqUnits?: number;
    defaultSchemeText?: string | null;
    cashDiscountPct?: number;
    promoSupportPct?: number;
    isMonopolyEligible?: boolean;
    isActiveForPcd?: boolean;
    promotionalKitItems?: string | null;
    notes?: string | null;
  }) {
    const product = await db.product.findUnique({ where: { id: input.productId } });
    if (!product) {
      throw new PcdBusinessError("NOT_FOUND", "Product not found", 404);
    }
    if (product.inventoryScope !== "PCD") {
      throw new PcdBusinessError(
        "SCOPE_CONFLICT",
        `"${product.name}" belongs to Company Catalog & PTR Stock. Only exclusive PCD products can hold PCD Franchise terms.`,
        409
      );
    }

    return db.pcdProductTerm.upsert({
      where: { productId: input.productId },
      create: {
        productId: input.productId,
        pcdRate: new Prisma.Decimal(input.pcdRate),
        ptsRate: input.ptsRate !== undefined && input.ptsRate !== null ? new Prisma.Decimal(input.ptsRate) : null,
        moqUnits: input.moqUnits ?? 100,
        defaultSchemeText: input.defaultSchemeText?.trim() || null,
        cashDiscountPct: new Prisma.Decimal(input.cashDiscountPct ?? 0),
        promoSupportPct: new Prisma.Decimal(input.promoSupportPct ?? 0),
        isMonopolyEligible: input.isMonopolyEligible ?? true,
        isActiveForPcd: input.isActiveForPcd ?? true,
        promotionalKitItems: input.promotionalKitItems?.trim() || null,
        notes: input.notes?.trim() || null,
      },
      update: {
        pcdRate: new Prisma.Decimal(input.pcdRate),
        ptsRate: input.ptsRate !== undefined && input.ptsRate !== null ? new Prisma.Decimal(input.ptsRate) : null,
        moqUnits: input.moqUnits ?? 100,
        defaultSchemeText: input.defaultSchemeText?.trim() || null,
        cashDiscountPct: new Prisma.Decimal(input.cashDiscountPct ?? 0),
        promoSupportPct: new Prisma.Decimal(input.promoSupportPct ?? 0),
        isMonopolyEligible: input.isMonopolyEligible ?? true,
        isActiveForPcd: input.isActiveForPcd ?? true,
        promotionalKitItems: input.promotionalKitItems?.trim() || null,
        notes: input.notes?.trim() || null,
      },
    });
  }

  static async saveAgreement(
    input: {
      id?: string;
      agreementNo?: string;
      distributorId: string;
      territoryId: string;
      districtScope: string;
      modelType: PcdModelTypeValue;
      status?: PcdAgreementStatus;
      minimumMonthlyTarget: number;
      securityDepositAmount: number;
      securityDepositRef?: string | null;
      creditDays: number;
      defaultSchemeNote?: string | null;
      startDate: Date;
      endDate: Date;
      jurisdictionCity?: string;
      arbitrationClause?: boolean;
      lockMonopolyConflict?: boolean;
      legalOverrideReason?: string | null;
    },
    userId: string
  ) {
    if (input.endDate.getTime() < input.startDate.getTime()) {
      throw new PcdBusinessError("VALIDATION_ERROR", "End date must be on or after start date.", 400);
    }

    const [distributor, territory, existingRaw] = await Promise.all([
      db.distributor.findUnique({ where: { id: input.distributorId } }),
      db.territory.findUnique({ where: { id: input.territoryId } }),
      db.pcdFranchiseAgreement.findMany({
        include: { distributor: { select: { name: true } } },
      }),
    ]);

    if (!distributor) throw new PcdBusinessError("NOT_FOUND", "Distributor not found", 404);
    if (!territory) throw new PcdBusinessError("NOT_FOUND", "Territory not found", 404);

    const conflictCheck = detectMonopolyConflict(
      {
        id: input.id,
        territoryId: input.territoryId,
        districtScope: input.districtScope,
        modelType: input.modelType,
        startDate: input.startDate,
        endDate: input.endDate,
        lockMonopolyConflict: input.lockMonopolyConflict ?? true,
      },
      existingRaw.map((ex) => ({
        id: ex.id,
        agreementNo: ex.agreementNo,
        distributorName: ex.distributor.name,
        territoryId: ex.territoryId,
        districtScope: ex.districtScope,
        modelType: ex.modelType,
        status: ex.status,
        startDate: ex.startDate,
        endDate: ex.endDate,
        lockMonopolyConflict: ex.lockMonopolyConflict,
      }))
    );

    if (conflictCheck.hasConflict) {
      throw new PcdBusinessError(
        "MONOPOLY_CONFLICT",
        conflictCheck.reason || "Monopoly territory lock conflict detected.",
        409,
        conflictCheck.conflictWith
      );
    }

    const linkedDocs = (
      await db.dmsDocument.findMany({
        where: {
          status: { not: "Deleted" },
          OR: [{ distributorId: input.distributorId }, ...(input.id ? [{ pcdAgreementId: input.id }] : [])],
        },
      })
    ).map(mapDmsDocToLinked);

    const readiness = evaluatePcdLegalReadiness(
      {
        id: input.id || "new-agreement",
        distributorId: input.distributorId,
        status: input.status || PcdAgreementStatus.PENDING_LEGAL,
        endDate: input.endDate,
      },
      linkedDocs
    );

    const resolvedStatus =
      input.status === PcdAgreementStatus.SUSPENDED || input.status === PcdAgreementStatus.TERMINATED
        ? input.status
        : readiness.recommendedStatus;

    if (input.id) {
      return db.pcdFranchiseAgreement.update({
        where: { id: input.id },
        data: {
          distributorId: input.distributorId,
          territoryId: input.territoryId,
          districtScope: input.districtScope.trim(),
          modelType: input.modelType as PcdModelType,
          status: resolvedStatus as PcdAgreementStatus,
          minimumMonthlyTarget: new Prisma.Decimal(input.minimumMonthlyTarget),
          securityDepositAmount: new Prisma.Decimal(input.securityDepositAmount),
          securityDepositRef: input.securityDepositRef?.trim() || null,
          creditDays: input.creditDays,
          defaultSchemeNote: input.defaultSchemeNote?.trim() || null,
          startDate: input.startDate,
          endDate: input.endDate,
          jurisdictionCity: input.jurisdictionCity?.trim() || "Hyderabad",
          arbitrationClause: input.arbitrationClause ?? true,
          lockMonopolyConflict: input.lockMonopolyConflict ?? true,
          legalOverrideReason: input.legalOverrideReason?.trim() || null,
        },
      });
    }

    const count = await db.pcdFranchiseAgreement.count();
    const generatedNo =
      input.agreementNo?.trim() ||
      `PCD-${new Date().getFullYear()}-${String(count + 1).padStart(4, "0")}`;

    return db.pcdFranchiseAgreement.create({
      data: {
        agreementNo: generatedNo,
        distributorId: input.distributorId,
        territoryId: input.territoryId,
        districtScope: input.districtScope.trim(),
        modelType: input.modelType as PcdModelType,
        status: resolvedStatus as PcdAgreementStatus,
        minimumMonthlyTarget: new Prisma.Decimal(input.minimumMonthlyTarget),
        securityDepositAmount: new Prisma.Decimal(input.securityDepositAmount),
        securityDepositRef: input.securityDepositRef?.trim() || null,
        creditDays: input.creditDays,
        defaultSchemeNote: input.defaultSchemeNote?.trim() || null,
        startDate: input.startDate,
        endDate: input.endDate,
        jurisdictionCity: input.jurisdictionCity?.trim() || "Hyderabad",
        arbitrationClause: input.arbitrationClause ?? true,
        lockMonopolyConflict: input.lockMonopolyConflict ?? true,
        legalOverrideReason: input.legalOverrideReason?.trim() || null,
        createdById: userId,
      },
    });
  }

  static async createDispatch(
    input: {
      agreementId: string;
      invoiceType?: string | null;
      paymentTermsType?: string | null;
      invoiceDate?: string | null;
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
      crDrNoteAmount?: number | null;
      explicitRoundOff?: number | null;
      sourceScanFileUrl?: string | null;
      sourceScanRawText?: string | null;
      items: Array<{
        productId: string;
        quantity: number;
        freeQty?: number;
        pcdRateOverride?: number;
        hsnCode?: string | null;
        packSize?: string | null;
        batchNo?: string | null;
        manufacturerName?: string | null;
        expRaw?: string | null;
        oldMrp?: number | null;
        mrp?: number | null;
        discountPct?: number;
        schemeAmount?: number;
        gstPct?: number | null;
      }>;
      deductWarehouseStock?: boolean;
      legalOverrideReason?: string | null;
      notes?: string | null;
    },
    userId: string
  ) {
    if (!input.items || input.items.length === 0) {
      throw new PcdBusinessError("VALIDATION_ERROR", "Select at least one SKU for PCD dispatch.", 400);
    }

    const [agreement, docsRaw, productsRaw, companyRaw] = await Promise.all([
      db.pcdFranchiseAgreement.findUnique({
        where: { id: input.agreementId },
        include: { distributor: true, territory: true },
      }),
      db.dmsDocument.findMany({
        where: {
          status: { not: "Deleted" },
          pcdAgreementId: input.agreementId,
        },
      }),
      db.product.findMany({
        where: {
          id: { in: input.items.map((i) => i.productId) },
          inventoryScope: "PCD",
        },
        include: { pcdTerm: true },
      }),
      db.companySettings.findUnique({ where: { id: "singleton" } }),
    ]);

    if (!agreement) throw new PcdBusinessError("NOT_FOUND", "PCD Franchise Agreement not found.", 404);
    if (agreement.status === PcdAgreementStatus.TERMINATED || agreement.status === PcdAgreementStatus.SUSPENDED) {
      throw new PcdBusinessError(
        "AGREEMENT_INACTIVE",
        `Agreement ${agreement.agreementNo} is ${agreement.status}. Dispatches are disabled.`,
        409
      );
    }

    const allDistDocs = await db.dmsDocument.findMany({
      where: {
        status: { not: "Deleted" },
        OR: [{ pcdAgreementId: agreement.id }, { distributorId: agreement.distributorId }],
      },
    });
    const readiness = evaluatePcdLegalReadiness(
      {
        id: agreement.id,
        distributorId: agreement.distributorId,
        status: agreement.status,
        endDate: agreement.endDate,
      },
      allDistDocs.map(mapDmsDocToLinked)
    );

    const overrideReason = input.legalOverrideReason?.trim() || "";
    if (!readiness.isCompliant && overrideReason.length < 10) {
      throw new PcdBusinessError(
        "LEGAL_COMPLIANCE_HOLD",
        `DMS legal verification incomplete (${readiness.score}/${readiness.maxScore}). Resolve missing/expired legal documents or provide an Admin Legal Override reason (>= 10 characters).`,
        409,
        readiness
      );
    }

    const productMap = new Map(productsRaw.map((p) => [p.id, p]));
    const deductStock = input.deductWarehouseStock !== false;

    const purchaseStyleInputs: PurchaseLineInput[] = [];
    const prodPerLine: Array<(typeof productsRaw)[number]> = [];

    for (let i = 0; i < input.items.length; i++) {
      const item = input.items[i];
      const prod = productMap.get(item.productId);
      if (!prod) {
        throw new PcdBusinessError("NOT_FOUND", `Product ${item.productId} not found`, 404);
      }
      const freeQty = Math.max(0, Number(item.freeQty || 0));
      const totalUnitsOut = item.quantity + freeQty;
      if (deductStock && prod.stockQty < totalUnitsOut) {
        throw new PcdBusinessError(
          "INSUFFICIENT_STOCK",
          `Insufficient warehouse stock for ${prod.name}: available ${prod.stockQty}, requested ${totalUnitsOut}.`,
          400
        );
      }

      const econ = computePcdUnitEconomics(
        {
          mrp: Number(prod.mrp || 0),
          ptr: Number(prod.ptr || prod.price || 0),
          price: Number(prod.price || 0),
          purchaseRate: Number(prod.purchaseRate || 0),
          gstPct: Number(prod.gstPct ?? 5),
        },
        prod.pcdTerm
          ? {
              pcdRate: Number(prod.pcdTerm.pcdRate),
              cashDiscountPct: Number(prod.pcdTerm.cashDiscountPct),
              promoSupportPct: Number(prod.pcdTerm.promoSupportPct),
              defaultSchemeText: prod.pcdTerm.defaultSchemeText,
            }
          : null
      );

      const appliedRate =
        item.pcdRateOverride && item.pcdRateOverride > 0
          ? item.pcdRateOverride
          : econ.netAfterCdRate;
      const gstPct = item.gstPct != null ? Number(item.gstPct) : Number(prod.gstPct ?? 5);
      const expLabel =
        item.expRaw?.trim() ||
        (prod.currentExpDate
          ? `${prod.currentExpDate.getUTCMonth() + 1}/${String(prod.currentExpDate.getUTCFullYear()).slice(-2)}`
          : "");

      purchaseStyleInputs.push({
        lineNo: i + 1,
        productId: prod.id,
        productName: prod.name,
        sku: prod.sku,
        hsnCode: item.hsnCode?.trim() || prod.hsnCode || null,
        packSize: item.packSize?.trim() || prod.packSize || null,
        qty: item.quantity,
        freeQty,
        batchNo: item.batchNo?.trim() || prod.currentBatchNo || "STD",
        manufacturerName: item.manufacturerName?.trim() || prod.manufacturer || null,
        expRaw: expLabel,
        oldMrp: item.oldMrp != null ? Number(item.oldMrp) : prod.oldMrp != null ? Number(prod.oldMrp) : null,
        mrp: item.mrp != null ? Number(item.mrp) : Number(prod.mrp || 0),
        rate: appliedRate,
        discountPct: Number(item.discountPct || 0),
        schemeAmount: Number(item.schemeAmount || 0),
        gstPct,
      });
      prodPerLine.push(prod);
    }

    const invoiceSummary = computePurchaseInvoiceSummary(purchaseStyleInputs, {
      supplierGstin: companyRaw?.gstin ?? null,
      companyGstin: agreement.distributor.gstNo ?? null,
      crDrNoteAmount: Number(input.crDrNoteAmount ?? 0),
      explicitRoundOff: input.explicitRoundOff !== undefined ? input.explicitRoundOff : null,
    });

    const lineDetails = invoiceSummary.lines.map((cl, idx) => ({
      lineNo: cl.lineNo,
      productId: prodPerLine[idx].id,
      hsnCode: cl.hsnCode,
      name: cl.productName,
      sku: prodPerLine[idx].sku,
      packSize: cl.packSize,
      batchNo: cl.batchNo,
      manufacturerName: cl.manufacturerName,
      expDate: cl.expDate ? cl.expDate.toISOString().slice(0, 10) : null,
      expLabelRaw: cl.expLabelRaw || null,
      oldMrp: cl.oldMrp,
      mrp: cl.mrp,
      quantity: cl.qty,
      freeQty: cl.freeQty,
      pcdRate: cl.rate,
      discountPct: cl.discountPct,
      schemeAmount: cl.schemeAmount,
      gstPct: cl.gstPct,
      taxAmount: cl.taxAmount,
      gstAmount: cl.taxAmount,
      taxableValue: cl.taxableAmount,
      lineTotal: cl.lineTotal,
    }));

    const parsedInvDate = parseInvoiceDateInput(input.invoiceDate) ?? new Date();
    const parsedDueDate =
      parseInvoiceDateInput(input.dueDate) ??
      new Date(parsedInvDate.getTime() + (agreement.creditDays || 15) * 86400000);

    const bankDetailsSnapshot = companyRaw?.bankName
      ? `${companyRaw.bankName} A/C:${companyRaw.accountNo || ""}, IFSC-${companyRaw.ifscCode || ""}, ${companyRaw.bankBranch || ""}`
      : null;

    const termsSnapshot = [
      "1. Goods once sold will not be taken back or exchanged.",
      "2. Bills not paid on due date will attract 24% interest.",
      `3. Above goods can be sold within the district territory (${agreement.districtScope}) as per Franchise Agreement ${agreement.agreementNo}.`,
      `4. All disputes subject to ${agreement.jurisdictionCity || "Hyderabad"} Jurisdiction only.`,
    ].join("\n");

    const emp = await db.employee.findUnique({ where: { userId }, select: { id: true } });

    return db.$transaction(async (tx) => {
      const dispatchCount = await tx.pcdDispatch.count();
      const dispatchNo = `PCD-DSP-${new Date().getFullYear()}-${String(dispatchCount + 1).padStart(4, "0")}`;

      if (deductStock) {
        for (const line of lineDetails) {
          const totalOut = line.quantity + line.freeQty;
          const updated = await tx.product.update({
            where: { id: line.productId },
            data: { stockQty: { decrement: totalOut } },
          });
          await tx.inventoryMovement.create({
            data: {
              productId: line.productId,
              type: InventoryMovementType.PCD_DISPATCH,
              delta: -totalOut,
              quantityAfter: updated.stockQty,
              employeeId: emp?.id ?? null,
              note: `PCD Dispatch ${dispatchNo} to ${agreement.distributor.name} (${agreement.agreementNo})`,
            },
          });
        }
      }

      if (!readiness.isCompliant && overrideReason && docsRaw.length > 0) {
        await tx.dmsAuditTrail.create({
          data: {
            documentId: docsRaw[0].id,
            action: DmsAuditAction.Legal_Hold,
            userId,
            userName: `Admin (${userId.slice(0, 8)})`,
            details: `PCD Dispatch ${dispatchNo} authorized via Admin Legal Override: ${overrideReason}`,
          },
        });
      }

      return tx.pcdDispatch.create({
        data: {
          dispatchNo,
          agreementId: agreement.id,
          distributorId: agreement.distributorId,
          invoiceType: String(input.invoiceType || "GST INVOICE").trim(),
          paymentTermsType: String(input.paymentTermsType || "CREDIT").trim().toUpperCase(),
          invoiceDate: parsedInvDate,
          dueDate: parsedDueDate,
          orderNo: input.orderNo?.trim() || agreement.agreementNo,
          orderDate: parseInvoiceDateInput(input.orderDate),
          lrNo: input.lrNo?.trim() || null,
          lrDate: parseInvoiceDateInput(input.lrDate),
          cases: Math.max(0, Number(input.cases ?? 0)),
          transport: input.transport?.trim() || null,
          weight: input.weight?.trim() || null,
          eWayBillNo: input.eWayBillNo?.trim() || null,
          deliveryAt: input.deliveryAt?.trim() || agreement.districtScope,
          specialNote: input.specialNote?.trim() || null,
          ackNo: input.ackNo?.trim() || null,
          ackDate: parseInvoiceDateInput(input.ackDate),
          irnNo: input.irnNo?.trim() || null,
          taxSplit: invoiceSummary.taxSplit,
          totalItems: invoiceSummary.totalItems,
          totalQty: invoiceSummary.totalQty,
          totalFreeQty: invoiceSummary.totalFreeQty,
          schemeTotal: new Prisma.Decimal(round2(invoiceSummary.schemeTotal)),
          discountTotal: new Prisma.Decimal(round2(invoiceSummary.discountTotal)),
          totalTaxableValue: new Prisma.Decimal(round2(invoiceSummary.taxableTotal)),
          totalGstValue: new Prisma.Decimal(round2(invoiceSummary.totalGst)),
          cgstTotal: new Prisma.Decimal(round2(invoiceSummary.cgstTotal)),
          sgstTotal: new Prisma.Decimal(round2(invoiceSummary.sgstTotal)),
          igstTotal: new Prisma.Decimal(round2(invoiceSummary.igstTotal)),
          crDrNoteAmount: new Prisma.Decimal(round2(invoiceSummary.crDrNoteAmount)),
          roundOff: new Prisma.Decimal(round2(invoiceSummary.roundOff)),
          grandTotal: new Prisma.Decimal(round2(invoiceSummary.grandTotal)),
          slabSummaryJson: invoiceSummary.slabSummary as unknown as Prisma.InputJsonValue,
          bankDetailsSnapshot,
          termsSnapshot,
          sourceScanFileUrl: input.sourceScanFileUrl || null,
          sourceScanRawText: input.sourceScanRawText || null,
          deductedStock: deductStock,
          legalClearancePass: readiness.isCompliant,
          legalSnapshotJson: {
            score: readiness.score,
            maxScore: readiness.maxScore,
            isCompliant: readiness.isCompliant,
            blockers: readiness.blockers,
            overrideReason: !readiness.isCompliant ? overrideReason : null,
          },
          itemsJson: lineDetails,
          createdById: userId,
          notes: input.notes?.trim() || null,
        },
      });
    });
  }

  /**
   * Scans / imports a supplier GST invoice straight into the exclusive PCD stock pool,
   * auto-creating/updating the supplier master (with DL 20B/21B, GSTIN, Bank/IFSC)
   * and posting PCD SKUs + PcdProductTerms + batches + balanced GL atomically.
   */
  static async importScannedPcdInwardInvoice(
    input: {
      supplier: {
        id?: string | null;
        name: string;
        tagline?: string | null;
        address?: string | null;
        phone?: string | null;
        email?: string | null;
        gstin?: string | null;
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
      };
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
      crDrNoteAmount?: number | null;
      roundOff?: number | null;
      items: PurchaseLineInput[];
    },
    userId: string
  ) {
    try {
      const savedSupplier = await PurchaseInvoiceService.saveSupplier(input.supplier);
      return await PurchaseInvoiceService.createPurchaseInvoice(
        {
          supplierId: savedSupplier.id,
          invoiceNo: input.invoiceNo,
          invoiceType: input.invoiceType || "GST INVOICE",
          paymentTermsType: input.paymentTermsType || "CREDIT",
          invoiceDate: input.invoiceDate,
          dueDate: input.dueDate,
          orderNo: input.orderNo,
          orderDate: input.orderDate,
          lrNo: input.lrNo,
          lrDate: input.lrDate,
          cases: input.cases,
          transport: input.transport,
          weight: input.weight,
          eWayBillNo: input.eWayBillNo,
          deliveryAt: input.deliveryAt,
          specialNote: input.specialNote,
          ackNo: input.ackNo,
          ackDate: input.ackDate,
          irnNo: input.irnNo,
          targetInventoryScope: "PCD",
          crDrNoteAmount: input.crDrNoteAmount,
          roundOff: input.roundOff,
          items: input.items,
        },
        userId,
        "ADMIN"
      );
    } catch (err: any) {
      if (err instanceof PurchaseBusinessError) {
        throw new PcdBusinessError(err.code, err.message, err.statusCode, err.details);
      }
      throw err;
    }
  }

  /**
   * Idempotently converts multi-strip Box-stocked PCD SKUs (e.g. "10*10" = 10 strips/box,
   * "3*10" = 3 strips/box) to exact strip-wise quantities and per-strip MRP/PTR/PTS/Cost/PCD rates.
   * Never double-divides SKUs already tagged "Strip-wise" or already below box GRN thresholds.
   */
  static async normalizeExistingPcdListToStrips(userId: string, explicitProductIds?: string[]) {
    const pcdProducts = await db.product.findMany({
      where: {
        inventoryScope: "PCD",
        ...(explicitProductIds && explicitProductIds.length > 0 ? { id: { in: explicitProductIds } } : {}),
      },
      include: { pcdTerm: true, batches: true },
      orderBy: { name: "asc" },
    });

    const emp = await db.employee.findUnique({ where: { userId }, select: { id: true } });
    const convertedNames: string[] = [];
    let skippedCount = 0;

    await db.$transaction(async (tx) => {
      for (const prod of pcdProducts) {
        const strips = parseStripsPerPack(prod.packSize);
        if (strips <= 1) {
          skippedCount += 1;
          continue;
        }
        const termNotes = String(prod.pcdTerm?.notes || "");
        if (termNotes.includes("Strip-wise") || termNotes.includes("Box -> Strip")) {
          skippedCount += 1;
          continue;
        }

        const latestGrn = await tx.purchaseInvoiceItem.findFirst({
          where: { productId: prod.id },
          orderBy: { createdAt: "desc" },
        });
        const isExplicit = Boolean(explicitProductIds?.includes(prod.id));
        if (latestGrn && !isExplicit) {
          const looksLikeBoxRate =
            (Number(latestGrn.mrp || 0) > 0 && Number(prod.mrp || 0) > Number(latestGrn.mrp) * 0.75) ||
            (Number(latestGrn.effectiveUnitCost || 0) > 0 &&
              Number(prod.purchaseRate || 0) > Number(latestGrn.effectiveUnitCost) * 0.75);
          if (!looksLikeBoxRate) {
            skippedCount += 1;
            continue;
          }
        } else if (!latestGrn && !isExplicit) {
          // Without an inward Box GRN reference, don't blindly guess manual SKUs unless explicitly requested
          skippedCount += 1;
          continue;
        }

        const oldStock = Number(prod.stockQty || 0);
        const newStock = oldStock * strips;
        const newPurchaseRate = round2(Number(prod.purchaseRate || 0) / strips);
        const newMrp = round2(Number(prod.mrp || 0) / strips);
        const newOldMrp = prod.oldMrp != null && Number(prod.oldMrp) > 0 ? round2(Number(prod.oldMrp) / strips) : null;
        const newPtr = prod.ptr != null && Number(prod.ptr) > 0 ? round2(Number(prod.ptr) / strips) : round2(newMrp * 0.8);
        const newPts = prod.pts != null && Number(prod.pts) > 0 ? round2(Number(prod.pts) / strips) : round2(newPtr * 0.9);
        const oldPcdRate = prod.pcdTerm ? Number(prod.pcdTerm.pcdRate) : Number(prod.price || 0);
        const newPcdRate = oldPcdRate > 0 ? round2(oldPcdRate / strips) : round2(Math.max(newPurchaseRate * 1.15, newMrp * 0.68));
        const newPrice = newPcdRate > 0 ? newPcdRate : newPtr;

        await tx.product.update({
          where: { id: prod.id },
          data: {
            stockQty: newStock,
            purchaseRate: newPurchaseRate,
            mrp: newMrp,
            oldMrp: newOldMrp,
            ptr: newPtr,
            pts: newPts,
            price: newPrice,
          },
        });

        const nextNotes = termNotes ? `${termNotes} · Strip-wise (÷${strips})` : `Strip-wise (÷${strips})`;
        if (prod.pcdTerm) {
          await tx.pcdProductTerm.update({
            where: { productId: prod.id },
            data: {
              pcdRate: newPcdRate,
              notes: nextNotes,
            },
          });
        } else {
          await tx.pcdProductTerm.create({
            data: {
              productId: prod.id,
              pcdRate: newPcdRate,
              moqUnits: 100,
              isActiveForPcd: true,
              isMonopolyEligible: true,
              notes: nextNotes,
            },
          });
        }

        for (const b of prod.batches) {
          const bLooksLikeBox =
            (Number(b.mrp || 0) > newMrp * 1.5) || (Number(b.purchaseRate || 0) > newPurchaseRate * 1.5);
          if (!bLooksLikeBox) continue;
          await tx.productBatch.update({
            where: { id: b.id },
            data: {
              qtyReceived: Number(b.qtyReceived || 0) * strips,
              freeQtyReceived: Number(b.freeQtyReceived || 0) * strips,
              qtyRemaining: Number(b.qtyRemaining || 0) * strips,
              purchaseRate: round2(Number(b.purchaseRate || 0) / strips),
              mrp: round2(Number(b.mrp || 0) / strips),
              oldMrp: b.oldMrp != null && Number(b.oldMrp) > 0 ? round2(Number(b.oldMrp) / strips) : null,
            },
          });
        }

        await tx.inventoryMovement.create({
          data: {
            productId: prod.id,
            type: InventoryMovementType.MANUAL_ADJUSTMENT,
            delta: newStock - oldStock,
            quantityAfter: newStock,
            unitCost: newPurchaseRate,
            employeeId: emp?.id ?? null,
            note: `Strip-wise normalization (${prod.packSize} = ÷${strips}): MRP ₹${Number(prod.mrp || 0)}→₹${newMrp}, Cost ₹${Number(prod.purchaseRate || 0)}→₹${newPurchaseRate}`,
          },
        });

        convertedNames.push(`${prod.name} (${oldStock} Box → ${newStock} Strips · ₹${newPcdRate}/strip)`);
      }
    });

    return {
      convertedCount: convertedNames.length,
      skippedCount,
      convertedNames,
    };
  }
}
