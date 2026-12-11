import { Role } from "@prisma/client";
import jwt from "jsonwebtoken";
import { NextRequest } from "next/server";
import {
  buildMrCallsCsv,
  buildMrCallsHtml,
  computeMrCallAnalytics,
  filterAndSortMrCalls,
  matchesMrCallSearch,
  type MrCallRecord,
} from "../lib/mr-calls";
import { buildMrCallsXlsx } from "../lib/mr-calls-export";

const mockVisitFindMany = jest.fn();
const mockVisitCount = jest.fn();
const mockEmployeeFindUnique = jest.fn();

jest.mock("../lib/db", () => ({
  db: {
    visit: {
      findMany: (...args: unknown[]) => mockVisitFindMany(...args),
      count: (...args: unknown[]) => mockVisitCount(...args),
    },
    employee: {
      findUnique: (...args: unknown[]) => mockEmployeeFindUnique(...args),
    },
  },
}));

import { GET as getVisits } from "../app/api/mr/visits/route";

function signToken(sub: string, role: Role): string {
  return jwt.sign(
    { sub, role, email: `${sub}@test.com` },
    process.env.JWT_ACCESS_SECRET || "test-access-secret"
  );
}

function makeGetRequest(url: string, userId: string, role: Role): NextRequest {
  const token = signToken(userId, role);
  return new NextRequest(new URL(url, "http://localhost:5555"), {
    method: "GET",
    headers: { Authorization: `Bearer ${token}` },
  });
}

const SAMPLE_CALLS: MrCallRecord[] = [
  {
    id: "v-doc-1",
    createdAt: "2026-12-10T09:30:00.000Z",
    purpose: "Cardio Detailing",
    feedback: "Doctor liked CardioMax clinical study",
    durationMinutes: 20,
    boxesPlaced: 0,
    cqsScore: 9.2,
    receptiveness: "POSITIVE",
    followUpDate: "2026-12-10T00:00:00.000Z",
    locationUnavailable: false,
    latitude: 17.42,
    longitude: 78.44,
    photoUrl: "/uploads/visits/doc1.jpg",
    employeeName: "Aarav Reddy",
    subArea: "Banjara Hills",
    beatName: "Road No 12",
    territory: { id: "terr-1", name: "Hyderabad Central" },
    doctor: {
      id: "doc-1",
      fullName: "Dr. Meera Nair",
      clinicAddress: "Road No 12",
      mobile: "9876543210",
    },
    chemist: null,
    lead: { id: "lead-1", status: "IN_PROGRESS", details: "Monthly clinic formulary" },
    samples: [
      {
        id: "s-1",
        quantity: 4,
        product: {
          id: "prod-1",
          name: "CardioMax 10mg",
          sku: "CM-10",
          therapySegment: "Cardiology",
          mrp: 150,
          ptr: 110,
        },
      },
    ],
    stockAudits: [],
  },
  {
    id: "v-chem-1",
    createdAt: "2026-12-11T11:15:00.000Z",
    purpose: "Shelf Audit & Reorder",
    feedback: "Zero GlucoSafe strips remaining",
    durationMinutes: 12,
    boxesPlaced: 6,
    cqsScore: 8.4,
    receptiveness: "HIGH",
    followUpDate: "2026-12-20T00:00:00.000Z",
    locationUnavailable: false,
    latitude: 17.44,
    longitude: 78.48,
    photoUrl: null,
    employeeName: "Priya Sharma",
    subArea: "Jubilee Hills",
    beatName: "Checkpost",
    territory: { id: "terr-2", name: "Hyderabad West" },
    doctor: null,
    chemist: {
      id: "chem-1",
      name: "Sri Sai Pharmacy",
      address: "Jubilee Checkpost",
      mobile: "9988776655",
      licenseNo: "DL-TS-2026-441",
      dlStatus: "VERIFIED",
    },
    lead: null,
    samples: [],
    stockAudits: [
      {
        id: "aud-1",
        leftoverQty: 0,
        invoicedQtyToDate: 30,
        previousLeftoverQty: 5,
        notes: "Urgent refill",
        product: { id: "prod-2", name: "GlucoSafe 500", sku: "GS-500", packSize: "1x15" },
      },
      {
        id: "aud-2",
        leftoverQty: 8,
        invoicedQtyToDate: 20,
        previousLeftoverQty: 12,
        notes: null,
        product: { id: "prod-1", name: "CardioMax 10mg", sku: "CM-10", packSize: "1x10" },
      },
    ],
  },
];

describe("MR Calls Enhanced Analytics, Watermarked Exports & Visits API", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("computes comprehensive call analytics including CQS, sample valuation, stock audits, stock-outs and follow-ups", () => {
    const kpis = computeMrCallAnalytics(SAMPLE_CALLS, new Date("2026-12-11T12:00:00.000Z"));
    expect(kpis.totalCalls).toBe(2);
    expect(kpis.doctorCalls).toBe(1);
    expect(kpis.chemistCalls).toBe(1);
    expect(kpis.avgCqs).toBe(8.8);
    expect(kpis.avgDurationMinutes).toBe(16);
    expect(kpis.totalSampleUnits).toBe(4);
    expect(kpis.totalSampleMrp).toBe(600);
    expect(kpis.totalSamplePtr).toBe(440);
    expect(kpis.samplingCoveragePct).toBe(50);
    expect(kpis.counterStockCalls).toBe(1);
    expect(kpis.totalBoxesPlaced).toBe(6);
    expect(kpis.leadsGenerated).toBe(1);
    expect(kpis.followUpsScheduled).toBe(2);
    expect(kpis.followUpsDueTodayOrOverdue).toBe(1);
    expect(kpis.stockAuditedVisits).toBe(1);
    expect(kpis.stockAuditLines).toBe(2);
    expect(kpis.stockOutCount).toBe(1);
    expect(kpis.gpsVerifiedCalls).toBe(2);
    expect(kpis.photoVerifiedCalls).toBe(1);
    expect(kpis.topTherapies[0]).toEqual({ name: "Cardiology", units: 4, valueMrp: 600 });
  });

  it("filters across entity types, dates, SKU/DL/area search and sorts by CQS or samples", () => {
    expect(matchesMrCallSearch(SAMPLE_CALLS[1], "DL-TS-2026-441")).toBe(true);
    expect(matchesMrCallSearch(SAMPLE_CALLS[1], "GlucoSafe")).toBe(true);
    expect(matchesMrCallSearch(SAMPLE_CALLS[0], "Meera")).toBe(true);
    expect(matchesMrCallSearch(SAMPLE_CALLS[0], "NonExistent")).toBe(false);

    const auditedOnly = filterAndSortMrCalls(SAMPLE_CALLS, { entityFilter: "STOCK_AUDIT" });
    expect(auditedOnly).toHaveLength(1);
    expect(auditedOnly[0].id).toBe("v-chem-1");

    const byCqs = filterAndSortMrCalls(SAMPLE_CALLS, { sortBy: "CQS_DESC" });
    expect(byCqs.map((v) => v.id)).toEqual(["v-doc-1", "v-chem-1"]);

    const bySamples = filterAndSortMrCalls(SAMPLE_CALLS, { sortBy: "SAMPLES_DESC" });
    // v-chem-1 has 6 boxesPlaced vs v-doc-1 with 4 sample units
    expect(bySamples.map((v) => v.id)).toEqual(["v-chem-1", "v-doc-1"]);
  });

  it("generates watermarked CSV, HTML and XLSX exports", async () => {
    const kpis = computeMrCallAnalytics(SAMPLE_CALLS, new Date("2026-12-11T12:00:00.000Z"));
    const csv = buildMrCallsCsv(SAMPLE_CALLS, "Unit Test Register");
    expect(csv).toContain("Dr. Meera Nair");
    expect(csv).toContain("Sri Sai Pharmacy");
    expect(csv).toContain("GlucoSafe 500: 0/30");
    expect(csv).toContain('"WATERMARK"');
    expect(csv).toContain("METAPHARSIC LIFESCIENCES");

    const html = buildMrCallsHtml(SAMPLE_CALLS, kpis, "All MRs", "Admin");
    expect(html).toContain("tmr-watermark-layer");
    expect(html).toContain("data-watermark-company=\"METAPHARSIC LIFESCIENCES\"");
    expect(html).toContain("Sri Sai Pharmacy");

    const xlsxBytes = await buildMrCallsXlsx(SAMPLE_CALLS, kpis, "All MRs", "Admin");
    expect(xlsxBytes.length).toBeGreaterThan(1000);
    // ZIP/XLSX magic signature "PK"
    expect(String.fromCharCode(xlsxBytes[0], xlsxBytes[1])).toBe("PK");
  });

  it("GET /api/mr/visits rejects invalid date and non-manager employeeId override", async () => {
    mockEmployeeFindUnique.mockResolvedValue({
      id: "emp-mr",
      userId: "u-mr",
      firstName: "Aarav",
      lastName: "Reddy",
    });

    const forbiddenReq = makeGetRequest("/api/mr/visits?employeeId=emp-other", "u-mr", Role.MR);
    const forbiddenRes = await getVisits(forbiddenReq, { params: Promise.resolve({}) });
    expect(forbiddenRes.status).toBe(403);

    const badDateReq = makeGetRequest("/api/mr/visits?date=11-12-2026", "u-admin", Role.ADMIN);
    const badDateRes = await getVisits(badDateReq, { params: Promise.resolve({}) });
    expect(badDateRes.status).toBe(400);
  });

  it("GET /api/mr/visits returns server KPIs and applies date, entityType, search filters", async () => {
    const dbVisitRow = {
      id: "v-chem-1",
      employeeId: "emp-2",
      createdAt: new Date("2026-12-11T11:15:00.000Z"),
      purpose: "Shelf Audit",
      feedback: "Zero GlucoSafe",
      durationMinutes: 12,
      boxesPlaced: 6,
      cqsScore: 8.4,
      receptiveness: "HIGH",
      followUpDate: new Date("2026-12-20T00:00:00.000Z"),
      locationUnavailable: false,
      latitude: 17.44,
      longitude: 78.48,
      photoPath: null,
      employee: { firstName: "Priya", lastName: "Sharma" },
      doctor: null,
      chemist: {
        id: "chem-1",
        name: "Sri Sai Pharmacy",
        address: "Jubilee Checkpost",
        mobile: "9988776655",
        licenseNo: "DL-TS-2026-441",
        dlCopyUrl: null,
        dlStatus: "VERIFIED",
        subArea: "Jubilee Hills",
        beatName: "Checkpost",
        territory: { id: "terr-2", name: "Hyderabad West", region: "South", zone: "TS" },
      },
      lead: null,
      samples: [],
      stockAudits: [
        {
          id: "aud-1",
          leftoverQty: 0,
          invoicedQtyToDate: 30,
          previousLeftoverQty: 5,
          notes: "Refill needed",
          product: { id: "prod-2", name: "GlucoSafe 500", sku: "GS-500", packSize: "1x15" },
        },
      ],
    };

    mockVisitFindMany.mockImplementation(async (args: any) => {
      if (args?.select?.purpose) return [dbVisitRow];
      if (args?.select && !args?.select?.id) return [{ doctor: null, chemist: dbVisitRow.chemist }];
      return [dbVisitRow];
    });
    mockVisitCount.mockResolvedValueOnce(1);

    const req = makeGetRequest(
      "/api/mr/visits?date=2026-12-11&entityType=CHEMIST&search=GlucoSafe&sortBy=CQS_DESC",
      "u-admin",
      Role.ADMIN
    );
    const res = await getVisits(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.success).toBe(true);
    expect(json.data.visits).toHaveLength(1);
    expect(json.data.visits[0].chemist.name).toBe("Sri Sai Pharmacy");
    expect(json.data.kpis.chemistCalls).toBe(1);
    expect(json.data.kpis.stockOutCount).toBe(1);
    expect(json.data.appliedFilters).toEqual({
      date: "2026-12-11",
      entityType: "CHEMIST",
      sampleFilter: "ALL",
      search: "GlucoSafe",
      sortBy: "CQS_DESC",
    });
  });

  it("GET /api/mr/visits?format=CSV streams watermarked CSV with Cache-Control no-store", async () => {
    const dbVisitRow = {
      id: "v-1",
      employeeId: "emp-1",
      createdAt: new Date("2026-12-11T10:00:00.000Z"),
      purpose: "Detailing",
      feedback: null,
      durationMinutes: 10,
      boxesPlaced: 0,
      cqsScore: 8.5,
      receptiveness: "POSITIVE",
      followUpDate: null,
      locationUnavailable: false,
      latitude: 17.4,
      longitude: 78.4,
      photoPath: null,
      employee: { firstName: "Aarav", lastName: "Reddy" },
      doctor: {
        id: "doc-1",
        fullName: "Dr. Export Check",
        clinicAddress: "Hyderabad",
        mobile: "9876543210",
        whatsApp: null,
        subArea: "Banjara Hills",
        beatName: null,
        territory: { id: "t1", name: "Hyderabad", region: "South", zone: "TS" },
      },
      chemist: null,
      lead: null,
      samples: [],
      stockAudits: [],
    };

    mockVisitFindMany.mockImplementation(async (args: any) => {
      if (args?.select && !args?.select?.id) return [{ doctor: dbVisitRow.doctor, chemist: null }];
      return [dbVisitRow];
    });

    const req = makeGetRequest("/api/mr/visits?format=CSV", "u-admin", Role.ADMIN);
    const res = await getVisits(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/csv");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const text = await res.text();
    expect(text).toContain("Dr. Export Check");
    expect(text).toContain("METAPHARSIC LIFESCIENCES");
  });
});
