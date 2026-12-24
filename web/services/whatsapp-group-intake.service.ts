import { db } from "@/lib/db";
import {
  parseGroupMessageEvents,
  type ParserCatalog,
  type RawWhatsAppMessage,
} from "@/lib/whatsapp-group-parser";

export const DEFAULT_WA_GROUP_NAME = "Metapharsic-MR Group";

export function getAllowedWhatsAppGroupName(): string {
  return (process.env.WHATSAPP_GROUP_NAME || DEFAULT_WA_GROUP_NAME).trim();
}

export async function loadParserCatalog(): Promise<ParserCatalog> {
  const [employees, products, chemists, doctors] = await Promise.all([
    db.employee.findMany({
      select: {
        id: true,
        firstName: true,
        lastName: true,
        phone: true,
        user: { select: { role: true, isActive: true } },
      },
      orderBy: { firstName: "asc" },
    }),
    db.product.findMany({
      select: { id: true, name: true, sku: true },
      orderBy: { name: "asc" },
    }),
    db.chemist.findMany({
      select: { id: true, name: true, billingName: true },
      orderBy: { name: "asc" },
    }),
    db.doctor.findMany({
      select: { id: true, fullName: true },
      orderBy: { fullName: "asc" },
    }),
  ]);

  return {
    employees: employees.map((e) => ({
      id: e.id,
      firstName: e.firstName,
      lastName: e.lastName,
      phone: e.phone,
      role: e.user.role,
      isActive: e.user.isActive,
    })),
    products,
    chemists,
    doctors,
  };
}

export async function ingestWhatsAppGroupMessages(params: {
  groupName: string;
  source: "LIVE_BRIDGE" | "CHAT_EXPORT" | "MANUAL_PASTE";
  messages: RawWhatsAppMessage[];
}) {
  const catalog = await loadParserCatalog();
  const parsedEvents = params.messages.flatMap((m) => parseGroupMessageEvents(m, catalog));

  if (parsedEvents.length === 0) {
    return { parsedCount: 0, insertedCount: 0, duplicateCount: 0 };
  }

  const res = await db.whatsAppGroupIntake.createMany({
    data: parsedEvents.map((ev) => ({
      dedupeKey: ev.dedupeKey,
      groupName: params.groupName,
      source: params.source,
      messageId: ev.messageId,
      messageTimestamp: ev.messageTimestamp,
      senderPhone: ev.senderPhone,
      senderName: ev.senderName,
      rawMessage: ev.rawMessage,
      eventType: ev.eventType,
      status: "PENDING",
      employeeId: ev.employeeId,
      chemistId: ev.chemistId,
      chemistNameRaw: ev.chemistNameRaw,
      doctorId: ev.doctorId,
      doctorNameRaw: ev.doctorNameRaw,
      productId: ev.productId,
      productNameRaw: ev.productNameRaw,
      quantity: ev.quantity,
      amount: ev.amount,
      confidence: ev.confidence,
    })),
    skipDuplicates: true,
  });

  return {
    parsedCount: parsedEvents.length,
    insertedCount: res.count,
    duplicateCount: Math.max(0, parsedEvents.length - res.count),
  };
}

export async function getWhatsAppIntakeDashboard(filters: {
  status?: string;
  eventType?: string;
  employeeId?: string;
  q?: string;
}) {
  const where: Record<string, any> = {};
  if (filters.status && filters.status !== "ALL") where.status = filters.status;
  if (filters.eventType && filters.eventType !== "ALL") where.eventType = filters.eventType;
  if (filters.employeeId && filters.employeeId !== "ALL") where.employeeId = filters.employeeId;
  if (filters.q) {
    where.OR = [
      { rawMessage: { contains: filters.q, mode: "insensitive" } },
      { senderName: { contains: filters.q, mode: "insensitive" } },
      { chemistNameRaw: { contains: filters.q, mode: "insensitive" } },
      { productNameRaw: { contains: filters.q, mode: "insensitive" } },
    ];
  }

  const [rows, allForStats, catalog] = await Promise.all([
    db.whatsAppGroupIntake.findMany({
      where,
      include: {
        employee: { select: { id: true, firstName: true, lastName: true, phone: true } },
      },
      orderBy: [{ status: "desc" }, { messageTimestamp: "desc" }],
      take: 300,
    }),
    db.whatsAppGroupIntake.findMany({
      select: {
        status: true,
        eventType: true,
        employeeId: true,
        quantity: true,
        amount: true,
        employee: { select: { firstName: true, lastName: true } },
      },
    }),
    loadParserCatalog(),
  ]);

  let pendingCount = 0;
  let approvedBoxes = 0;
  let approvedProductPlaced = 0;
  let approvedSamples = 0;
  let approvedCash = 0;
  let pendingBoxes = 0;

  const perMrMap = new Map<
    string,
    {
      employeeId: string;
      employeeName: string;
      pendingCount: number;
      boxesPlaced: number;
      productPlaced: number;
      samplesGiven: number;
      cashCollected: number;
    }
  >();

  for (const r of allForStats) {
    if (r.status === "PENDING") {
      pendingCount++;
      if (r.eventType === "BOXES_PLACED" || r.eventType === "PRODUCT_PLACED") {
        pendingBoxes += r.quantity || 0;
      }
    }
    if (r.status === "APPROVED") {
      if (r.eventType === "BOXES_PLACED") approvedBoxes += r.quantity || 0;
      if (r.eventType === "PRODUCT_PLACED") approvedProductPlaced += r.quantity || 0;
      if (r.eventType === "SAMPLE_GIVEN") approvedSamples += r.quantity || 0;
      if (r.eventType === "CASH_COLLECTED") approvedCash += Number(r.amount || 0);
    }

    const key = r.employeeId || "unassigned";
    if (!perMrMap.has(key)) {
      perMrMap.set(key, {
        employeeId: key,
        employeeName: r.employee ? `${r.employee.firstName} ${r.employee.lastName}` : "Unmatched Sender",
        pendingCount: 0,
        boxesPlaced: 0,
        productPlaced: 0,
        samplesGiven: 0,
        cashCollected: 0,
      });
    }
    const bucket = perMrMap.get(key)!;
    if (r.status === "PENDING") bucket.pendingCount++;
    if (r.status !== "DISMISSED") {
      if (r.eventType === "BOXES_PLACED") bucket.boxesPlaced += r.quantity || 0;
      if (r.eventType === "PRODUCT_PLACED") bucket.productPlaced += r.quantity || 0;
      if (r.eventType === "SAMPLE_GIVEN") bucket.samplesGiven += r.quantity || 0;
      if (r.eventType === "CASH_COLLECTED") bucket.cashCollected += Number(r.amount || 0);
    }
  }

  return {
    groupName: getAllowedWhatsAppGroupName(),
    rows: rows.map((r) => ({
      ...r,
      amount: r.amount !== null ? Number(r.amount) : null,
    })),
    summary: {
      pendingCount,
      pendingBoxes,
      approvedBoxes,
      approvedProductPlaced,
      approvedSamples,
      approvedCash: Math.round(approvedCash * 100) / 100,
    },
    perMrSummary: Array.from(perMrMap.values()).sort(
      (a, b) => b.boxesPlaced + b.productPlaced - (a.boxesPlaced + a.productPlaced)
    ),
    options: {
      employees: catalog.employees
        .filter((e) => e.isActive && (e.role === "MR" || e.role === "ASM" || e.role === "ADMIN"))
        .map((e) => ({ id: e.id, name: `${e.firstName} ${e.lastName}`, role: e.role, phone: e.phone })),
      chemists: catalog.chemists.map((c) => ({ id: c.id, name: c.name })),
      doctors: catalog.doctors.map((d) => ({ id: d.id, name: d.fullName })),
      products: catalog.products,
    },
  };
}
