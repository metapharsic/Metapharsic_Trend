import { NextResponse } from "next/server";
import { CacheService } from "@/services/cache.service";
import { db } from "@/lib/db";
import { Prisma, Role } from "@prisma/client";
import { randomUUID } from "crypto";
import path from "path";
import { unlink } from "fs/promises";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { CreateVisitSchema, PaginationSchema } from "@/lib/validators";
import { saveVisitPhoto, photoUrl, saveDrugLicenseFile } from "@/lib/upload";
import { haversineDistanceKm } from "@/lib/gps";
import { calculateCqs } from "@/lib/cqs";
import { ok, badRequest, unauthorized, forbidden, notFound, apiError } from "@/lib/api-response";
import { getWorkflowSettings } from "@/lib/workflow-settings";
import { startOfUtcDay, addUtcDays } from "@/lib/date";
import { VisitDeduplicationAgentsService } from "@/services/visit-deduplication-agents.service";
import { CallComplianceAgentsService } from "@/services/call-compliance-agents.service";
import { NearbyChemistAgentsService } from "@/services/nearby-chemist-agents.service";
import {
  EntityFixedCallLinkService,
  type FixedLinkChangeMode,
} from "@/services/entity-fixed-call-link.service";
import { ChemistStockService } from "@/services/chemist-stock.service";
import {
  validateCompulsoryLeftoverCounts,
  type LeftoverStockSubmissionItem,
  type ValidatedLeftoverAuditEntry,
} from "@/lib/chemist-stock";
import {
  buildMrCallsCsv,
  buildMrCallsHtml,
  computeMrCallAnalytics,
  filterAndSortMrCalls,
  type MrCallEntityFilter,
  type MrCallRecord,
  type MrCallSampleFilter,
  type MrCallSortKey,
} from "@/lib/mr-calls";
import { buildMrCallsXlsx } from "@/lib/mr-calls-export";

const VISIT_INCLUDE = {
  doctor: {
    select: {
      id: true,
      fullName: true,
      clinicAddress: true,
      mobile: true,
      whatsApp: true,
      subArea: true,
      beatName: true,
      territory: { select: { id: true, name: true, region: true, zone: true } },
    },
  },
  chemist: {
    select: {
      id: true,
      name: true,
      address: true,
      mobile: true,
      licenseNo: true,
      dlCopyUrl: true,
      dlStatus: true,
      subArea: true,
      beatName: true,
      territory: { select: { id: true, name: true, region: true, zone: true } },
    },
  },
  lead: true,
  samples: {
    include: {
      product: {
        select: {
          id: true,
          name: true,
          sku: true,
          therapySegment: true,
          mrp: true,
          ptr: true,
          packSize: true,
          currentBatchNo: true,
          currentExpDate: true,
        },
      },
    },
  },
  stockAudits: {
    include: {
      product: { select: { id: true, name: true, sku: true, packSize: true } },
    },
    orderBy: { recordedAt: "asc" as const },
  },
  employee: { select: { firstName: true, lastName: true } },
};

const VALID_ENTITY_FILTERS = new Set<MrCallEntityFilter>([
  "ALL",
  "DOCTOR",
  "CHEMIST",
  "STOCK_AUDIT",
  "FOLLOW_UP",
  "WITH_LEAD",
]);
const VALID_SAMPLE_FILTERS = new Set<MrCallSampleFilter>([
  "ALL",
  "WITH_SAMPLES",
  "COUNTER_STOCK",
  "NO_SAMPLES",
]);
const VALID_SORT_KEYS = new Set<MrCallSortKey>([
  "LATEST",
  "CQS_DESC",
  "DURATION_DESC",
  "SAMPLES_DESC",
]);

function mapAreaCounts(
  rawEntityAreas: Array<{
    doctor: { subArea: string | null; beatName: string | null; territory: { id: string; name: string } | null } | null;
    chemist: { subArea: string | null; beatName: string | null; territory: { id: string; name: string } | null } | null;
  }>
) {
  const subAreaCountMap: Record<string, { id: string; name: string; count: number; territoryName: string }> = {};
  const territoryCountMap: Record<string, { id: string; name: string; count: number }> = {};

  for (const v of rawEntityAreas) {
    const subArea = v.doctor?.subArea ?? v.chemist?.subArea;
    const territory = v.doctor?.territory ?? v.chemist?.territory;

    if (subArea) {
      if (!subAreaCountMap[subArea]) {
        subAreaCountMap[subArea] = {
          id: subArea,
          name: subArea,
          count: 0,
          territoryName: territory?.name || "General Territory",
        };
      }
      subAreaCountMap[subArea].count += 1;
    }

    if (territory) {
      if (!territoryCountMap[territory.id]) {
        territoryCountMap[territory.id] = { id: territory.id, name: territory.name, count: 0 };
      }
      territoryCountMap[territory.id].count += 1;
    }
  }

  return {
    areaCounts: Object.values(subAreaCountMap).sort((a, b) => b.count - a.count),
    subAreaCounts: Object.values(subAreaCountMap).sort((a, b) => b.count - a.count),
    territoryCounts: Object.values(territoryCountMap).sort((a, b) => b.count - a.count),
  };
}

function formatVisitForResponse(v: any): MrCallRecord & Record<string, any> {
  const subArea = v.doctor?.subArea ?? v.chemist?.subArea ?? null;
  const beatName = v.doctor?.beatName ?? v.chemist?.beatName ?? null;
  const territory = v.doctor?.territory ?? v.chemist?.territory ?? null;
  const address = v.doctor?.clinicAddress ?? v.chemist?.address ?? null;

  return {
    ...v,
    createdAt: v.createdAt instanceof Date ? v.createdAt.toISOString() : String(v.createdAt),
    followUpDate: v.followUpDate
      ? v.followUpDate instanceof Date
        ? v.followUpDate.toISOString()
        : String(v.followUpDate)
      : null,
    area: subArea || territory?.name || "General Area",
    subArea,
    beatName,
    territory,
    address,
    photoUrl: v.photoPath ? photoUrl(v.photoPath) : null,
    employeeName: v.employee ? `${v.employee.firstName} ${v.employee.lastName}` : null,
    samples: v.samples || [],
    stockAudits: v.stockAudits || [],
  };
}

async function getVisits(req: AuthedRequest) {
  try {
    const url = new URL(req.url);
    const requestedEmployeeId = url.searchParams.get("employeeId")?.trim() || undefined;
    const isManager = ([
      Role.ADMIN,
      Role.MD,
      Role.NSM,
      Role.ZSM,
      Role.RM,
      Role.ASM,
    ] as Role[]).includes(req.user.role as Role);
    if (requestedEmployeeId && !isManager) return forbidden("You may only view your own calls");

    // Managers with no employeeId filter see every MR's calls, not just their own.
    let scopeEmployeeId: string | undefined;
    let scopedEmployeeName = "";
    if (requestedEmployeeId) {
      const employee = await db.employee.findUnique({ where: { id: requestedEmployeeId } });
      if (!employee) return notFound("Employee not found");
      scopeEmployeeId = employee.id;
      scopedEmployeeName = `${employee.firstName} ${employee.lastName}`.trim();
    } else if (!isManager) {
      const employee = await db.employee.findUnique({ where: { userId: req.user.sub } });
      if (!employee) return unauthorized("Employee record not found");
      scopeEmployeeId = employee.id;
      scopedEmployeeName = `${employee.firstName} ${employee.lastName}`.trim();
    }

    const rawParams = {
      page: url.searchParams.get("page") || "1",
      limit: url.searchParams.get("limit") || "20",
    };

    const parsed = PaginationSchema.safeParse(rawParams);
    if (!parsed.success) {
      return badRequest("Invalid pagination parameters");
    }

    const { page, limit } = parsed.data;
    const skip = (page - 1) * limit;
    const territoryId = url.searchParams.get("territoryId")?.trim() || undefined;
    const subAreaFilter = url.searchParams.get("subArea")?.trim() || undefined;
    const dateParam = url.searchParams.get("date")?.trim() || undefined;
    const search = url.searchParams.get("search")?.trim() || undefined;

    const rawEntityType = (url.searchParams.get("entityType") || "ALL").trim().toUpperCase() as MrCallEntityFilter;
    const entityType: MrCallEntityFilter = VALID_ENTITY_FILTERS.has(rawEntityType) ? rawEntityType : "ALL";

    const rawSampleFilter = (url.searchParams.get("sampleFilter") || "ALL").trim().toUpperCase() as MrCallSampleFilter;
    const sampleFilter: MrCallSampleFilter = VALID_SAMPLE_FILTERS.has(rawSampleFilter) ? rawSampleFilter : "ALL";

    const rawSortBy = (url.searchParams.get("sortBy") || "LATEST").trim().toUpperCase() as MrCallSortKey;
    const sortBy: MrCallSortKey = VALID_SORT_KEYS.has(rawSortBy) ? rawSortBy : "LATEST";

    const exportFormat = url.searchParams.get("format")?.trim().toUpperCase() || null;

    if (dateParam && !/^\d{4}-\d{2}-\d{2}$/.test(dateParam)) {
      return badRequest("date must be YYYY-MM-DD");
    }

    const andConditions: Prisma.VisitWhereInput[] = [];
    if (scopeEmployeeId) andConditions.push({ employeeId: scopeEmployeeId });
    if (subAreaFilter) {
      andConditions.push({
        OR: [{ doctor: { subArea: subAreaFilter } }, { chemist: { subArea: subAreaFilter } }],
      });
    } else if (territoryId) {
      andConditions.push({
        OR: [{ doctor: { territoryId } }, { chemist: { territoryId } }],
      });
    }

    if (dateParam) {
      const dayStart = startOfUtcDay(new Date(`${dateParam}T00:00:00.000Z`));
      if (Number.isNaN(dayStart.getTime())) {
        return badRequest("date must be YYYY-MM-DD");
      }
      andConditions.push({ createdAt: { gte: dayStart, lt: addUtcDays(dayStart, 1) } });
    }

    if (entityType === "DOCTOR") andConditions.push({ doctorId: { not: null } });
    else if (entityType === "CHEMIST") andConditions.push({ chemistId: { not: null } });
    else if (entityType === "STOCK_AUDIT") andConditions.push({ stockAudits: { some: {} } });
    else if (entityType === "FOLLOW_UP") andConditions.push({ followUpDate: { not: null } });
    else if (entityType === "WITH_LEAD") andConditions.push({ lead: { isNot: null } });

    if (sampleFilter === "WITH_SAMPLES") andConditions.push({ samples: { some: {} } });
    else if (sampleFilter === "COUNTER_STOCK") andConditions.push({ boxesPlaced: { gt: 0 }, samples: { none: {} } });
    else if (sampleFilter === "NO_SAMPLES") andConditions.push({ samples: { none: {} }, OR: [{ boxesPlaced: null }, { boxesPlaced: 0 }] });

    if (search) {
      andConditions.push({
        OR: [
          { purpose: { contains: search, mode: "insensitive" } },
          { feedback: { contains: search, mode: "insensitive" } },
          { doctor: { fullName: { contains: search, mode: "insensitive" } } },
          { doctor: { subArea: { contains: search, mode: "insensitive" } } },
          { doctor: { beatName: { contains: search, mode: "insensitive" } } },
          { chemist: { name: { contains: search, mode: "insensitive" } } },
          { chemist: { subArea: { contains: search, mode: "insensitive" } } },
          { chemist: { beatName: { contains: search, mode: "insensitive" } } },
          { chemist: { licenseNo: { contains: search, mode: "insensitive" } } },
          { employee: { firstName: { contains: search, mode: "insensitive" } } },
          { employee: { lastName: { contains: search, mode: "insensitive" } } },
          { samples: { some: { product: { name: { contains: search, mode: "insensitive" } } } } },
          { stockAudits: { some: { product: { name: { contains: search, mode: "insensitive" } } } } },
        ],
      });
    }

    const where: Prisma.VisitWhereInput = andConditions.length > 0 ? { AND: andConditions } : {};

    const rawAreaSelectPromise = db.visit.findMany({
      where: scopeEmployeeId ? { employeeId: scopeEmployeeId } : {},
      select: {
        doctor: {
          select: {
            subArea: true,
            beatName: true,
            territory: { select: { id: true, name: true } },
          },
        },
        chemist: {
          select: {
            subArea: true,
            beatName: true,
            territory: { select: { id: true, name: true } },
          },
        },
      },
    });

    // Export mode or custom cross-relation sample sort loads full filtered set (capped safely at 2000 rows).
    if (exportFormat === "CSV" || exportFormat === "HTML" || exportFormat === "XLSX" || sortBy === "SAMPLES_DESC") {
      const [allRows, rawEntityAreas] = await Promise.all([
        db.visit.findMany({
          where,
          take: 2000,
          orderBy: { createdAt: "desc" },
          include: VISIT_INCLUDE,
        }),
        rawAreaSelectPromise,
      ]);

      const purifiedAll = VisitDeduplicationAgentsService.purifyVisitList(allRows);
      const mappedAll = purifiedAll.map(formatVisitForResponse);
      const sortedAll = filterAndSortMrCalls(mappedAll, { sortBy });
      const kpis = computeMrCallAnalytics(sortedAll);

      if (exportFormat) {
        const scopeParts = [
          scopedEmployeeName || (isManager ? "All MRs" : "My Calls"),
          dateParam ? `Date ${dateParam}` : "All Dates",
          subAreaFilter || (territoryId ? "Territory Filtered" : "All Areas"),
          entityType !== "ALL" ? entityType : null,
          sampleFilter !== "ALL" ? sampleFilter : null,
          search ? `Search "${search}"` : null,
        ].filter(Boolean);
        const filterSummary = scopeParts.join(" · ");
        const exporterName = scopedEmployeeName || req.user.role;
        const dateTag = dateParam || new Date().toISOString().slice(0, 10);

        if (exportFormat === "CSV") {
          const csv = buildMrCallsCsv(sortedAll, `Field Calls (${filterSummary})`);
          return new NextResponse(csv, {
            status: 200,
            headers: {
              "Content-Type": "text/csv; charset=utf-8",
              "Content-Disposition": `attachment; filename="trend-mr-calls-${dateTag}.csv"`,
              "Cache-Control": "no-store",
            },
          });
        }
        if (exportFormat === "HTML") {
          const html = buildMrCallsHtml(sortedAll, kpis, filterSummary, exporterName);
          return new NextResponse(html, {
            status: 200,
            headers: {
              "Content-Type": "text/html; charset=utf-8",
              "Content-Disposition": `attachment; filename="trend-mr-calls-${dateTag}.html"`,
              "Cache-Control": "no-store",
            },
          });
        }
        if (exportFormat === "XLSX") {
          const bytes = await buildMrCallsXlsx(sortedAll, kpis, filterSummary, exporterName);
          return new NextResponse(Buffer.from(bytes), {
            status: 200,
            headers: {
              "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
              "Content-Disposition": `attachment; filename="trend-mr-calls-${dateTag}.xlsx"`,
              "Cache-Control": "no-store",
            },
          });
        }
      }

      const { areaCounts, subAreaCounts, territoryCounts } = mapAreaCounts(rawEntityAreas);
      const paged = sortedAll.slice(skip, skip + limit);
      return ok({
        visits: paged,
        total: sortedAll.length,
        page,
        limit,
        kpis,
        areaCounts,
        subAreaCounts,
        territoryCounts,
        appliedFilters: { date: dateParam ?? null, entityType, sampleFilter, search: search ?? null, sortBy },
      });
    }

    const orderBy: Prisma.VisitOrderByWithRelationInput[] =
      sortBy === "CQS_DESC"
        ? [{ cqsScore: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
        : sortBy === "DURATION_DESC"
        ? [{ durationMinutes: { sort: "desc", nulls: "last" } }, { createdAt: "desc" }]
        : [{ createdAt: "desc" }];

    const [visits, total, rawEntityAreas, kpiRows] = await Promise.all([
      db.visit.findMany({
        where,
        skip,
        take: limit,
        orderBy,
        include: VISIT_INCLUDE,
      }),
      db.visit.count({ where }),
      rawAreaSelectPromise,
      db.visit.findMany({
        where,
        take: 2000,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          employeeId: true,
          createdAt: true,
          purpose: true,
          feedback: true,
          durationMinutes: true,
          boxesPlaced: true,
          cqsScore: true,
          followUpDate: true,
          locationUnavailable: true,
          latitude: true,
          longitude: true,
          photoPath: true,
          doctor: { select: { id: true, fullName: true, clinicAddress: true } },
          chemist: { select: { id: true, name: true, address: true } },
          lead: { select: { id: true, status: true, details: true } },
          samples: {
            select: {
              id: true,
              quantity: true,
              product: {
                select: { id: true, name: true, therapySegment: true, mrp: true, ptr: true },
              },
            },
          },
          stockAudits: {
            select: {
              id: true,
              leftoverQty: true,
              invoicedQtyToDate: true,
              previousLeftoverQty: true,
              notes: true,
              product: { select: { id: true, name: true } },
            },
          },
        },
      }),
    ]);

    const { areaCounts, subAreaCounts, territoryCounts } = mapAreaCounts(rawEntityAreas);
    const purifiedVisits = VisitDeduplicationAgentsService.purifyVisitList(visits);
    const purifiedKpiRows = VisitDeduplicationAgentsService.purifyVisitList(kpiRows);
    const kpis = computeMrCallAnalytics(
      purifiedKpiRows.map((row) => ({
        ...row,
        createdAt: row.createdAt.toISOString(),
        followUpDate: row.followUpDate ? row.followUpDate.toISOString() : null,
        lead: row.lead ?? null,
        samples: (row.samples || []).map((s) => ({
          ...s,
          product: {
            ...s.product,
            mrp: s.product.mrp !== null && s.product.mrp !== undefined ? Number(s.product.mrp) : null,
            ptr: s.product.ptr !== null && s.product.ptr !== undefined ? Number(s.product.ptr) : null,
          },
        })),
        stockAudits: row.stockAudits || [],
      }))
    );

    return ok({
      visits: purifiedVisits.map(formatVisitForResponse),
      total: purifiedVisits.length === visits.length ? total : total - (visits.length - purifiedVisits.length),
      page,
      limit,
      kpis,
      areaCounts,
      subAreaCounts,
      territoryCounts,
      appliedFilters: { date: dateParam ?? null, entityType, sampleFilter, search: search ?? null, sortBy },
    });
  } catch (err) {
    console.error("[GET /api/mr/visits]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to fetch visits", 500);
  }
}

async function createVisit(req: AuthedRequest) {
  let uploadedPhotoDiskPath: string | null = null;
  let uploadedDlDiskPath: string | null = null;
  try {
    const employee = await db.employee.findUnique({
      where: { userId: req.user.sub },
      include: {
        manager: {
          select: {
            userId: true,
          },
        },
      },
    });
    if (!employee) return unauthorized("Employee record not found for your account");

    const formData = await req.formData();
    const phoneInput = formData.get("phone") || formData.get("contactPhone") || formData.get("mobile");
    const raw = {
      doctorId: formData.get("doctorId") || undefined,
      chemistId: formData.get("chemistId") || undefined,
      hospitalId: formData.get("hospitalId") || undefined,
      tourPlanDayId: formData.get("tourPlanDayId") || undefined,
      prescribedDoctorId: formData.get("prescribedDoctorId") || undefined,
      prescribedDoctorName: formData.get("prescribedDoctorName") || undefined,
      purpose: formData.get("purpose"),
      phone: phoneInput ? String(phoneInput) : undefined,
      feedback: formData.get("feedback") || undefined,
      receptiveness: formData.get("receptiveness") || undefined,
      followUpDate: formData.get("followUpDate") || undefined,
      latitude: formData.get("latitude") ?? "0",
      longitude: formData.get("longitude") ?? "0",
      locationUnavailable: formData.get("locationUnavailable") === "true" ? true : undefined,
      accuracy: formData.get("accuracy") || formData.get("gpsAccuracy") || undefined,
      startedAt: formData.get("startedAt") || undefined,
      startLatitude: formData.get("startLatitude") || undefined,
      startLongitude: formData.get("startLongitude") || undefined,
      durationMinutes: formData.get("durationMinutes") || undefined,
      boxesPlaced: formData.get("boxesPlaced") || undefined,
      idempotencyKey: formData.get("idempotencyKey") || undefined,
    };

    const parsed = CreateVisitSchema.safeParse(raw);
    if (!parsed.success) {
      return badRequest("Validation error", parsed.error.flatten());
    }

    const {
      doctorId,
      chemistId,
      hospitalId,
      tourPlanDayId,
      prescribedDoctorId,
      prescribedDoctorName,
      purpose,
      phone,
      feedback,
      receptiveness,
      followUpDate,
      latitude,
      longitude,
      locationUnavailable,
      accuracy,
      startedAt,
      startLatitude,
      startLongitude,
      durationMinutes,
      boxesPlaced,
    } = parsed.data;

    let leadInput: { status: "NEW" | "IN_PROGRESS" | "CONVERTED" | "LOST"; details?: string; followUpAction?: string; followUpDate?: Date } | null = null;
    const leadJson = formData.get("lead");
    if (leadJson) {
      let rawLead: unknown;
      try {
        rawLead = JSON.parse(leadJson.toString());
      } catch {
        return badRequest("Invalid lead JSON payload");
      }
      const leadParsed = CreateVisitSchema.shape.lead.unwrap().safeParse(rawLead);
      if (!leadParsed.success) {
        return badRequest("Invalid lead data", leadParsed.error.flatten());
      }
      leadInput = leadParsed.data;
    }

    let rawSamples: { productId: string; quantity: number }[] = [];
    const samplesJson = formData.get("samples");
    if (samplesJson) {
      try {
        rawSamples = JSON.parse(samplesJson.toString());
      } catch {
        return badRequest("Invalid samples JSON payload");
      }
    }

    let rawGifts: { giftCatalogId: string; quantity: number }[] = [];
    const giftsJson = formData.get("gifts");
    if (giftsJson) {
      try {
        rawGifts = JSON.parse(giftsJson.toString());
      } catch {
        return badRequest("Invalid gifts JSON payload");
      }
    }

    let rawCompetitors: { brandName: string; activityIntensity: string; notes?: string }[] = [];
    const compJson = formData.get("competitorLogs");
    if (compJson) {
      try {
        rawCompetitors = JSON.parse(compJson.toString());
      } catch {
        return badRequest("Invalid competitorLogs JSON payload");
      }
    }

    let rawLeftoverStock: LeftoverStockSubmissionItem[] = [];
    const leftoverJson = formData.get("leftoverStock");
    if (leftoverJson) {
      try {
        const parsedLeftover = JSON.parse(leftoverJson.toString());
        if (!Array.isArray(parsedLeftover)) {
          return badRequest("leftoverStock payload must be an array");
        }
        rawLeftoverStock = parsedLeftover.map((entry: any) => {
          const rawQty = entry?.leftoverQty;
          const normalizedQty =
            typeof rawQty === "number"
              ? rawQty
              : typeof rawQty === "string" && rawQty.trim() !== ""
              ? Number(rawQty.trim())
              : NaN;
          return {
            productId: String(entry?.productId ?? ""),
            leftoverQty: normalizedQty,
            notes: typeof entry?.notes === "string" ? entry.notes : undefined,
          };
        });
      } catch {
        return badRequest("Invalid leftoverStock JSON payload");
      }
    }

    if (!doctorId && !chemistId && !hospitalId) {
      return badRequest("One of doctorId, chemistId, or hospitalId must be provided");
    }

    const settings = await getWorkflowSettings();

    let targetLat = 0;
    let targetLon = 0;
    let doctorTier: string | null = null;
    let doctorSpecialty: string | null = null;

    let leftoverAuditEntries: ValidatedLeftoverAuditEntry[] = [];

    // 1. Verify Target and fetch coordinates for proximity telemetry & TP enforcement
    if (doctorId) {
      const doctor = await db.doctor.findUnique({ where: { id: doctorId } });
      if (!doctor) return notFound("Doctor not found");
      targetLat = doctor.latitude;
      targetLon = doctor.longitude;
      doctorTier = doctor.dpsTier;
      doctorSpecialty = doctor.primarySpecialty;

      if (settings.enforceTourPlan) {
        const todayStart = startOfUtcDay();
        const todayEnd = addUtcDays(todayStart, 1);
        const plannedToday = await db.tourPlanDay.findFirst({
          where: {
            plannedDoctorId: doctorId,
            date: { gte: todayStart, lt: todayEnd },
            tourPlan: { employeeId: employee.id, status: "APPROVED" },
          },
        });
        if (!plannedToday) {
          return badRequest(
            "This doctor is not on your approved Tour Plan for today. Visits must match the approved TP calendar."
          );
        }
      }
    } else if (chemistId) {
      const chemist = await db.chemist.findUnique({ where: { id: chemistId } });
      if (!chemist) return notFound("Chemist not found");
      targetLat = chemist.latitude;
      targetLon = chemist.longitude;

      const invoicedContext = await ChemistStockService.getInvoicedMedicinesForChemist(chemistId);
      const leftoverValidation = validateCompulsoryLeftoverCounts({
        isChemistVisit: true,
        requiredItems: invoicedContext.items,
        submittedItems: rawLeftoverStock,
      });
      if (!leftoverValidation.valid) {
        return badRequest(leftoverValidation.message, {
          missingProductIds: leftoverValidation.missingProductIds,
          missingProductNames: leftoverValidation.missingProductNames,
        });
      }
      leftoverAuditEntries = leftoverValidation.entries;
    } else if (hospitalId) {
      const hospital = await db.hospital.findUnique({ where: { id: hospitalId } });
      if (!hospital) return notFound("Hospital not found");
      targetLat = hospital.latitude;
      targetLon = hospital.longitude;
    }

    // 2. Optional Phone Validation: allow empty phone; validate & sync ONLY if user entered one
    const phoneValidation = CallComplianceAgentsService.verifyOptionalPhone(phone);
    if (!phoneValidation.isValid) {
      return badRequest(phoneValidation.error || "Invalid phone number format");
    }
    if (!hospitalId && !phoneValidation.isEmpty && phoneValidation.cleanPhone) {
      CallComplianceAgentsService.syncEntityContactNumber({
        doctorId,
        chemistId,
        phone: phoneValidation.cleanPhone,
        onlyFillIfMissing: true,
      }).catch((e) => console.error("[CallCompliance] Contact sync error:", e));
    }

    // 2b. Parse & pre-validate fixed Doctor <-> Chemist link rules BEFORE file uploads / DB transaction
    const rawLinkChangeMode = formData.get("linkChangeMode")
      ? String(formData.get("linkChangeMode")).toUpperCase()
      : "KEEP";
    const linkChangeMode: FixedLinkChangeMode =
      rawLinkChangeMode === "CHANGE" || rawLinkChangeMode === "ADD" ? rawLinkChangeMode : "KEEP";
    const nearbyChemistIdPre = formData.get("nearbyChemistId") ? String(formData.get("nearbyChemistId")).trim() || null : null;
    const nearbyChemistNamePre = formData.get("nearbyChemistName") ? String(formData.get("nearbyChemistName")).trim() || null : null;
    const nearbyChemistTypePre = formData.get("nearbyChemistType") ? String(formData.get("nearbyChemistType")).trim() || null : null;
    const addedChemistId = formData.get("addedChemistId") ? String(formData.get("addedChemistId")).trim() || null : null;
    const addedChemistName = formData.get("addedChemistName") ? String(formData.get("addedChemistName")).trim() || null : null;
    const addedDoctorId = formData.get("addedDoctorId") ? String(formData.get("addedDoctorId")).trim() || null : null;

    if (doctorId && (nearbyChemistTypePre || linkChangeMode !== "KEEP")) {
      const linkCheck = await EntityFixedCallLinkService.validateDoctorChemistUpdate({
        doctorId,
        placementType: nearbyChemistTypePre || "NEAREST_CHEMIST",
        chemistId: nearbyChemistIdPre,
        customChemistName: nearbyChemistTypePre === "DOCTOR_DESIGNATED_CHEMIST" ? nearbyChemistNamePre : null,
        changeMode: linkChangeMode,
        addedChemistId,
        addedChemistName,
      });
      if (!linkCheck.ok) {
        return badRequest(linkCheck.error);
      }
    } else if (chemistId && (prescribedDoctorId || linkChangeMode !== "KEEP")) {
      const linkCheck = await EntityFixedCallLinkService.validateChemistDoctorUpdate({
        chemistId,
        doctorId: prescribedDoctorId || null,
        changeMode: linkChangeMode,
        addedDoctorId,
      });
      if (!linkCheck.ok) {
        return badRequest(linkCheck.error);
      }
    }

    // 3. Honest GPS Telemetry Processing (Never fabricate coordinates!)
    const gpsTelemetry = CallComplianceAgentsService.processSilentGpsTelemetry({
      latitude,
      longitude,
      accuracy,
    });
    const hasValidGps = gpsTelemetry.hasGps && !locationUnavailable;
    const recordedLat = hasValidGps ? gpsTelemetry.latitude : 0;
    const recordedLon = hasValidGps ? gpsTelemetry.longitude : 0;
    const isLocationUnavailable = !hasValidGps;
    const startHasGps = startLatitude !== undefined && startLongitude !== undefined && (Number(startLatitude) !== 0 || Number(startLongitude) !== 0);
    const recordedStartLat = startHasGps ? Number(startLatitude) : null;
    const recordedStartLon = startHasGps ? Number(startLongitude) : null;

    const distanceFromEntityMeters =
      hasValidGps && targetLat && targetLon
        ? Math.round(haversineDistanceKm(recordedLat, recordedLon, targetLat, targetLon) * 1000)
        : null;

    // 4. Multi-Agent Idempotency Check
    const dupeCheck = await VisitDeduplicationAgentsService.findExistingDuplicateVisit({
      employeeId: employee.id,
      doctorId,
      chemistId,
      hospitalId,
      purpose,
    });
    if (dupeCheck.isDuplicate && dupeCheck.existingVisitId) {
      const existing = await db.visit.findUnique({
        where: { id: dupeCheck.existingVisitId },
        include: {
          doctor: { select: { id: true, fullName: true, clinicAddress: true, territory: { select: { id: true, name: true } } } },
          chemist: { select: { id: true, name: true, address: true, territory: { select: { id: true, name: true } } } },
          lead: true,
          samples: { include: { product: { select: { id: true, name: true } } } },
        },
      });
      if (existing) {
        return ok({
          visitId: existing.id,
          visit: {
            ...existing,
            photoUrl: existing.photoPath ? photoUrl(existing.photoPath) : null,
          },
          anomaly: { isAnomalous: false, reason: null, calculatedSpeed: 0 },
          deduplicated: true,
        });
      }
    }

    // 5. Merge duplicate sample/gift lines and validate positive integer quantities
    const sampleMap = new Map<string, number>();
    for (const s of rawSamples) {
      if (!s.productId || !Number.isInteger(s.quantity) || s.quantity <= 0) {
        return badRequest("All sample quantities must be positive whole numbers");
      }
      sampleMap.set(s.productId, (sampleMap.get(s.productId) ?? 0) + s.quantity);
    }
    const samples = Array.from(sampleMap.entries()).map(([productId, quantity]) => ({ productId, quantity }));

    const giftMap = new Map<string, number>();
    for (const g of rawGifts) {
      if (!g.giftCatalogId || !Number.isInteger(g.quantity) || g.quantity <= 0) {
        return badRequest("All gift quantities must be positive whole numbers");
      }
      giftMap.set(g.giftCatalogId, (giftMap.get(g.giftCatalogId) ?? 0) + g.quantity);
    }
    const gifts = Array.from(giftMap.entries()).map(([giftCatalogId, quantity]) => ({ giftCatalogId, quantity }));

    const visitId = randomUUID();

    // 6. Handle Photo upload & Chemist DL copy validation BEFORE committing DB transaction
    const photoFile = formData.get("photo") as File | null;
    let photoPath: string | null = null;
    if (photoFile && photoFile.size > 0) {
      const uploadResult = await saveVisitPhoto(photoFile, employee.id, visitId);
      if (!uploadResult.ok) {
        return badRequest(uploadResult.error.message);
      }
      photoPath = uploadResult.result.relativePath;
      uploadedPhotoDiskPath = path.join(process.cwd(), "public", "uploads", "visits", photoPath);
    } else if (settings.requirePhoto) {
      return badRequest("A visit verification photo is required");
    }

    const dlCopyFile = chemistId ? (formData.get("dlCopy") as File | null) : null;
    const dlNumberInput = chemistId ? formData.get("dlNumber") || formData.get("licenseNo") : null;
    let dlUrl: string | null = null;
    if (chemistId && dlCopyFile && dlCopyFile.size > 0) {
      const uploadRes = await saveDrugLicenseFile(dlCopyFile, chemistId);
      if (!uploadRes.ok) {
        if (uploadedPhotoDiskPath) {
          unlink(uploadedPhotoDiskPath).catch(() => {});
          uploadedPhotoDiskPath = null;
        }
        return badRequest(uploadRes.error.message);
      }
      dlUrl = uploadRes.result.relativePath;
      uploadedDlDiskPath = path.join(process.cwd(), "public", dlUrl.replace(/^\/+/, ""));
    }

    // 7. Compute authentic Call Duration & Call Quality Score (CQS)
    const nowTime = new Date();
    const callStartedAt = startedAt || nowTime;
    const elapsedMinutes = startedAt
      ? Math.max(1, Math.min(600, Math.round((nowTime.getTime() - startedAt.getTime()) / 60000)))
      : 5;
    const resolvedDuration = durationMinutes !== undefined ? durationMinutes : elapsedMinutes;

    let cqsScore: number | null = null;
    if (doctorId) {
      const sampledProducts = samples.length
        ? await db.product.findMany({
            where: { id: { in: samples.map((s) => s.productId) } },
            select: { therapySegment: true },
          })
        : [];
      const matchingProducts = sampledProducts.filter(
        (p) => p.therapySegment && doctorSpecialty && p.therapySegment === doctorSpecialty
      ).length;

      cqsScore = calculateCqs({
        durationMinutes: resolvedDuration,
        matchingProducts,
        totalProducts: sampledProducts.length,
        samplesGiven: samples.reduce((sum, s) => sum + s.quantity, 0),
        doctorTier,
      });
    }

    // Resolve structured feedback with prescribed doctor metadata when provided for Chemist visit
    let finalFeedback = feedback?.trim() || null;
    if (chemistId && (prescribedDoctorId || prescribedDoctorName)) {
      let resolvedDocName = prescribedDoctorName?.trim() || "";
      let resolvedDocPhone: string | null = null;
      const prescribedDocPhoneInput = formData.get("prescribedDoctorPhone")
        ? String(formData.get("prescribedDoctorPhone"))
        : undefined;
      if (prescribedDocPhoneInput) {
        const docPhoneCheck = CallComplianceAgentsService.verifyOptionalPhone(prescribedDocPhoneInput);
        if (!docPhoneCheck.isValid) {
          return badRequest(docPhoneCheck.error || "Invalid prescribed doctor phone number");
        }
        if (!docPhoneCheck.isEmpty && docPhoneCheck.cleanPhone && prescribedDoctorId) {
          resolvedDocPhone = docPhoneCheck.cleanPhone;
          await CallComplianceAgentsService.syncEntityContactNumber({
            doctorId: prescribedDoctorId,
            phone: docPhoneCheck.cleanPhone,
            onlyFillIfMissing: true,
          });
        }
      }
      if (prescribedDoctorId) {
        const docRow = await db.doctor.findUnique({
          where: { id: prescribedDoctorId },
          select: { fullName: true, mobile: true, whatsApp: true },
        });
        if (docRow) {
          resolvedDocName = docRow.fullName;
          resolvedDocPhone = resolvedDocPhone || docRow.mobile || docRow.whatsApp || null;
        }
      }
      if (resolvedDocName) {
        const displayDocName = /^dr\.?\s+/i.test(resolvedDocName) ? resolvedDocName : `Dr. ${resolvedDocName}`;
        const docMetaLine = `Prescribed Doctor: ${displayDocName}${resolvedDocPhone ? ` (${resolvedDocPhone})` : ""}`;
        finalFeedback = finalFeedback && !finalFeedback.includes(resolvedDocName)
          ? `${finalFeedback} | ${docMetaLine}`
          : finalFeedback || docMetaLine;
      }
    }

    // Never auto-copy sample count into boxesPlaced — samples and display boxes are separate metrics.
    const resolvedBoxesPlaced = boxesPlaced !== undefined ? boxesPlaced : null;

    // 8. Atomic Transaction: Visit + LocationLog + Lead + Samples + Gifts + CompetitorLogs
    const visit = await db.$transaction(async (tx) => {
      const createdVisit = await tx.visit.create({
        data: {
          id: visitId,
          employeeId: employee.id,
          doctorId,
          chemistId,
          hospitalId,
          purpose,
          feedback: finalFeedback,
          photoPath,
          receptiveness: receptiveness || null,
          followUpDate: followUpDate || null,
          latitude: recordedLat,
          longitude: recordedLon,
          locationUnavailable: isLocationUnavailable,
          startedAt: callStartedAt,
          startLatitude: recordedStartLat,
          startLongitude: recordedStartLon,
          endedAt: nowTime,
          durationMinutes: resolvedDuration,
          boxesPlaced: resolvedBoxesPlaced,
          cqsScore,
          anomalyFlag: false,
          anomalyDetails: null,
        },
      });

      if (hasValidGps) {
        await tx.locationLog.create({
          data: {
            employeeId: employee.id,
            latitude: recordedLat,
            longitude: recordedLon,
            isMocked: false,
            recordedAt: nowTime,
          },
        });
      }

      if (leadInput) {
        await tx.lead.create({
          data: {
            visitId,
            employeeId: employee.id,
            status: leadInput.status ?? "NEW",
            details: leadInput.details,
            followUpAction: leadInput.followUpAction,
            followUpDate: leadInput.followUpDate ?? followUpDate ?? undefined,
          },
        });
      }

      if (samples.length > 0) {
        for (const sample of samples) {
          await tx.sample.create({
            data: {
              visitId,
              productId: sample.productId,
              quantity: sample.quantity,
            },
          });

          const decremented = await tx.sampleInventory.updateMany({
            where: { employeeId: employee.id, productId: sample.productId, quantity: { gte: sample.quantity } },
            data: { quantity: { decrement: sample.quantity } },
          });
          if (decremented.count === 0) {
            const pcdProduct = await tx.product.findUnique({
              where: { id: sample.productId },
              select: { id: true, inventoryScope: true },
            });
            if (pcdProduct?.inventoryScope === "PCD") {
              const pcdDecremented = await tx.product.updateMany({
                where: { id: sample.productId, inventoryScope: "PCD", stockQty: { gte: sample.quantity } },
                data: { stockQty: { decrement: sample.quantity } },
              });
              if (pcdDecremented.count === 0) {
                throw new Error(`Insufficient sample stock for product ${sample.productId}`);
              }
              const updatedPcd = await tx.product.findUniqueOrThrow({
                where: { id: sample.productId },
                select: { stockQty: true },
              });
              await tx.inventoryMovement.create({
                data: {
                  productId: sample.productId,
                  type: "PCD_DISPATCH",
                  delta: -sample.quantity,
                  quantityAfter: updatedPcd.stockQty,
                  employeeId: employee.id,
                  note: `PCD sample given on call ${visitId.slice(0, 8).toUpperCase()}`,
                },
              });
            } else {
              throw new Error(`Insufficient sample stock for product ${sample.productId}`);
            }
          }
        }
      }

      if (gifts.length > 0) {
        for (const gift of gifts) {
          await tx.gift.create({
            data: {
              visitId,
              giftCatalogId: gift.giftCatalogId,
              quantity: gift.quantity,
            },
          });

          const giftDecremented = await tx.giftCatalog.updateMany({
            where: { id: gift.giftCatalogId, stockQty: { gte: gift.quantity } },
            data: { stockQty: { decrement: gift.quantity } },
          });
          if (giftDecremented.count === 0) {
            throw new Error(`Insufficient gift stock for ${gift.giftCatalogId}`);
          }
        }
      }

      if (rawCompetitors.length > 0) {
        await tx.competitorLog.createMany({
          data: rawCompetitors.map((c) => ({
            visitId,
            brandName: c.brandName,
            activityIntensity: c.activityIntensity,
            notes: c.notes || null,
          })),
        });
      }

      if (leftoverAuditEntries.length > 0 && chemistId) {
        await tx.chemistStockAudit.createMany({
          data: leftoverAuditEntries.map((entry) => ({
            visitId,
            chemistId,
            productId: entry.productId,
            employeeId: employee.id,
            leftoverQty: entry.leftoverQty,
            invoicedQtyToDate: entry.invoicedQtyToDate,
            previousLeftoverQty: entry.previousLeftoverQty,
            notes: entry.notes,
          })),
        });
      }

      if (doctorId && (nearbyChemistTypePre || linkChangeMode !== "KEEP")) {
        await EntityFixedCallLinkService.applyDoctorChemistFix({
          doctorId,
          placementType: nearbyChemistTypePre || "NEAREST_CHEMIST",
          chemistId: nearbyChemistIdPre,
          customChemistName: nearbyChemistTypePre === "DOCTOR_DESIGNATED_CHEMIST" ? nearbyChemistNamePre : null,
          changeMode: linkChangeMode,
          addedChemistId,
          addedChemistName,
          employeeId: employee.id,
          tx,
        });
      } else if (chemistId && (prescribedDoctorId || linkChangeMode !== "KEEP")) {
        await EntityFixedCallLinkService.applyChemistDoctorFix({
          chemistId,
          doctorId: prescribedDoctorId || null,
          changeMode: linkChangeMode,
          addedDoctorId,
          employeeId: employee.id,
          tx,
        });
      }

      return createdVisit;
    });

    uploadedPhotoDiskPath = null; // Committed cleanly; keep uploaded photo
    uploadedDlDiskPath = null; // Committed cleanly; keep uploaded DL copy
    CacheService.invalidate("admin_kpis");

    // 9. Tour Plan (N+1) & Nearby Chemist Sync
    const nearbyChemistId = formData.get("nearbyChemistId") ? String(formData.get("nearbyChemistId")) : null;
    const nearbyChemistName = formData.get("nearbyChemistName") ? String(formData.get("nearbyChemistName")) : null;
    const nearbyChemistType = formData.get("nearbyChemistType") ? String(formData.get("nearbyChemistType")) : null;
    const nearbyChemistNotes = formData.get("nearbyChemistNotes") ? String(formData.get("nearbyChemistNotes")) : null;

    let nearbyChemistSyncResult: any = null;
    let tourPlanSync: { tourPlanSynced: boolean; tourPlanDayId: string | null } = {
      tourPlanSynced: false,
      tourPlanDayId: null,
    };

    if (doctorId && (nearbyChemistId || nearbyChemistName)) {
      try {
        nearbyChemistSyncResult = await NearbyChemistAgentsService.processVisitWithNearbyChemist({
          visitId: visit.id,
          employeeId: employee.id,
          doctorId,
          tourPlanDayId,
          nearbyChemistId,
          nearbyChemistName,
          placementType: (nearbyChemistType as any) || "NEAREST_CHEMIST",
          notes: nearbyChemistNotes || finalFeedback || "Completed call with nearby chemist tagged",
          boxesPlaced: resolvedBoxesPlaced ?? 0,
        });
        tourPlanSync = {
          tourPlanSynced: nearbyChemistSyncResult.tourPlanSynced,
          tourPlanDayId: nearbyChemistSyncResult.tourPlanDayId ?? null,
        };
      } catch (e) {
        console.error("[POST /api/mr/visits] Nearby chemist agent error:", e);
      }
    } else if (doctorId || chemistId) {
      try {
        tourPlanSync = await NearbyChemistAgentsService.syncScheduledStopOnVisit({
          employeeId: employee.id,
          doctorId,
          chemistId,
          tourPlanDayId,
          notes: finalFeedback || `Call logged: ${purpose}`,
        });
      } catch (e) {
        console.error("[POST /api/mr/visits] Tour plan sync error:", e);
      }
    }

    // 10. Chemist Drug License (DL) Copy Capture Agent (file already validated & saved pre-tx)
    let dlCopyResult: any = null;
    if (chemistId && (dlUrl || dlNumberInput)) {
      try {
        const updatedChemist = await db.chemist.update({
          where: { id: chemistId },
          data: {
            ...(dlUrl ? { dlCopyUrl: dlUrl, dlStatus: "VERIFIED" } : {}),
            ...(dlNumberInput ? { licenseNo: String(dlNumberInput).trim() } : {}),
          },
          select: { id: true, name: true, licenseNo: true, dlCopyUrl: true, dlStatus: true },
        });
        dlCopyResult = updatedChemist;
      } catch (e) {
        console.error("[POST /api/mr/visits] Chemist DL update error:", e);
      }
    }

    const updatedFixedLink = doctorId
      ? await EntityFixedCallLinkService.getDoctorFixedChemistLink(doctorId).catch(() => null)
      : chemistId
      ? await EntityFixedCallLinkService.getChemistFixedDoctorLink(chemistId).catch(() => null)
      : null;

    return ok({
      visitId: visit.id,
      success: true,
      visit: {
        id: visit.id,
        durationMinutes: visit.durationMinutes,
        cqsScore: visit.cqsScore,
        boxesPlaced: visit.boxesPlaced,
        locationUnavailable: visit.locationUnavailable,
        latitude: visit.latitude,
        longitude: visit.longitude,
        photoUrl: visit.photoPath ? photoUrl(visit.photoPath) : null,
      },
      gpsTracking: {
        captured: hasValidGps,
        latitude: recordedLat,
        longitude: recordedLon,
        accuracyMeters: gpsTelemetry.accuracyMeters ?? null,
        distanceFromEntityMeters,
      },
      tourPlanSync,
      nearbyChemistSync: nearbyChemistSyncResult,
      chemistDl: dlCopyResult,
      fixedLink: updatedFixedLink,
      stockAuditsCount: leftoverAuditEntries.length,
    });
  } catch (err) {
    if (uploadedPhotoDiskPath) {
      unlink(uploadedPhotoDiskPath).catch(() => {});
    }
    if (uploadedDlDiskPath) {
      unlink(uploadedDlDiskPath).catch(() => {});
    }
    if (err instanceof Error && (err.message.startsWith("Insufficient sample stock") || err.message.startsWith("Insufficient gift stock"))) {
      return badRequest(err.message);
    }
    console.error("[POST /api/mr/visits]", err);
    return apiError("INTERNAL_SERVER_ERROR", "DCR submission failed", 500);
  }
}

export const GET = withAuth(getVisits, [Role.MR, Role.ASM, Role.RM, Role.ZSM, Role.NSM, Role.MD, Role.ADMIN]);
export const POST = withAuth(createVisit, [Role.MR, Role.ASM, Role.RM, Role.ZSM, Role.NSM, Role.MD, Role.ADMIN]);
