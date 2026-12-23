/**
 * Idempotent Single-Area Territory Split Script
 * ---------------------------------------------
 * Splits multi-area composite territories into 1 clean Territory per distinct
 * non-null `subArea` while:
 *  - Keeping all 20 original parent territories intact (TourPlanDays, Distributors,
 *    and null-subArea entities remain attached safely).
 *  - Leaving all 6 existing Distributors untouched.
 *  - Copying parent `region`, `zone`, primary `employeeId`, and M:N `employees`
 *    onto every new single-area territory so MR access never breaks.
 *  - Skipping known address-mismatch outliers (logged explicitly for Admin review).
 *
 * Usage:
 *   node scripts/split-territories-by-area.js            # dry-run (default)
 *   node scripts/split-territories-by-area.js --apply    # commit transaction
 */
const fs = require("fs");
const path = require("path");

const envPath = path.resolve(process.cwd(), ".env");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^['"]|['"]$/g, "");
  }
}

const { PrismaClient } = require(path.resolve(process.cwd(), "node_modules/@prisma/client"));
const prisma = new PrismaClient();
const APPLY = process.argv.includes("--apply");

// Known address/subArea mismatch: address says "Santosh nagar", tagged "Kalapathar".
// Leave inside Santosh Nagar & IS Sadan for Admin confirmation instead of silently moving.
const SKIP_CHEMIST_IDS = new Set(["262e8a5e-9ab6-4d82-8398-b9b97e732f2b"]);

async function main() {
  const [territories, doctors, chemists, distributors, ordersCount, invoicesAgg] = await Promise.all([
    prisma.territory.findMany({
      include: { employees: { select: { id: true } } },
    }),
    prisma.doctor.findMany({
      select: { id: true, fullName: true, subArea: true, territoryId: true },
    }),
    prisma.chemist.findMany({
      select: { id: true, name: true, address: true, subArea: true, territoryId: true },
    }),
    prisma.distributor.count(),
    prisma.order.count(),
    prisma.invoice.aggregate({ _count: { _all: true }, _sum: { amount: true, grandTotal: true } }),
  ]);

  const terrById = new Map(territories.map((t) => [t.id, t]));
  const terrByNameLower = new Map(territories.map((t) => [t.name.trim().toLowerCase(), t]));

  // Determine dominant parent territory for each distinct non-null subArea
  const subAreaStats = new Map();
  const record = (subArea, territoryId, kind) => {
    const clean = (subArea || "").trim();
    if (!clean) return;
    if (!subAreaStats.has(clean)) {
      subAreaStats.set(clean, { name: clean, parentCounts: new Map(), doctors: 0, chemists: 0 });
    }
    const entry = subAreaStats.get(clean);
    entry[kind]++;
    entry.parentCounts.set(territoryId, (entry.parentCounts.get(territoryId) || 0) + 1);
  };

  for (const d of doctors) record(d.subArea, d.territoryId, "doctors");
  for (const c of chemists) {
    if (SKIP_CHEMIST_IDS.has(c.id)) continue;
    record(c.subArea, c.territoryId, "chemists");
  }

  const planCreate = [];
  const subAreaToParent = new Map();
  for (const [name, stat] of [...subAreaStats.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const dominantParentId = [...stat.parentCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
    const parent = terrById.get(dominantParentId);
    subAreaToParent.set(name, parent);
    if (!terrByNameLower.has(name.toLowerCase())) {
      const empIds = Array.from(
        new Set([
          ...(parent.employeeId ? [parent.employeeId] : []),
          ...parent.employees.map((e) => e.id),
        ])
      );
      planCreate.push({
        name,
        region: parent.region,
        zone: parent.zone,
        employeeId: parent.employeeId || empIds[0] || null,
        employeeIds: empIds,
        parentName: parent.name,
        doctors: stat.doctors,
        chemists: stat.chemists,
      });
    }
  }

  const doctorMoves = doctors.filter((d) => {
    const sa = (d.subArea || "").trim();
    if (!sa) return false;
    const target = terrByNameLower.get(sa.toLowerCase());
    return !target || d.territoryId !== target.id;
  });
  const chemistMoves = chemists.filter((c) => {
    if (SKIP_CHEMIST_IDS.has(c.id)) return false;
    const sa = (c.subArea || "").trim();
    if (!sa) return false;
    const target = terrByNameLower.get(sa.toLowerCase());
    return !target || c.territoryId !== target.id;
  });

  console.log(`MODE: ${APPLY ? "APPLY" : "DRY-RUN"}`);
  console.log(
    `BEFORE: territories=${territories.length} doctors=${doctors.length} chemists=${chemists.length} distributors=${distributors} orders=${ordersCount} invoices=${invoicesAgg._count._all} sumAmount=${invoicesAgg._sum.amount} sumGrandTotal=${invoicesAgg._sum.grandTotal}`
  );
  console.log(`PLAN: createTerritories=${planCreate.length} moveDoctors=${doctorMoves.length} moveChemists=${chemistMoves.length}`);
  console.log(`SKIPPED_MISMATCH_CHEMISTS: ${[...SKIP_CHEMIST_IDS].join(", ")}`);
  for (const p of planCreate.slice(0, 15)) {
    console.log(`  + "${p.name}" (from "${p.parentName}", zone="${p.zone}", Dr=${p.doctors}, Ch=${p.chemists}, reps=${p.employeeIds.length})`);
  }
  if (planCreate.length > 15) console.log(`  ... and ${planCreate.length - 15} more territories`);

  if (!APPLY) {
    console.log("DRY-RUN complete. Re-run with --apply to execute.");
    return;
  }

  await prisma.$transaction(
    async (tx) => {
      const targetIdByNameLower = new Map(
        territories.map((t) => [t.name.trim().toLowerCase(), t.id])
      );

      for (const p of planCreate) {
        const created = await tx.territory.create({
          data: {
            name: p.name,
            region: p.region,
            zone: p.zone,
            employeeId: p.employeeId,
            ...(p.employeeIds.length > 0
              ? { employees: { connect: p.employeeIds.map((id) => ({ id })) } }
              : {}),
          },
        });
        targetIdByNameLower.set(p.name.toLowerCase(), created.id);
      }

      // Group doctor and chemist updates by target territoryId for fast bulk updates
      const docsByTarget = new Map();
      for (const d of doctorMoves) {
        const sa = d.subArea.trim().toLowerCase();
        const tid = targetIdByNameLower.get(sa);
        if (!tid || d.territoryId === tid) continue;
        if (!docsByTarget.has(tid)) docsByTarget.set(tid, []);
        docsByTarget.get(tid).push(d.id);
      }
      for (const [tid, ids] of docsByTarget) {
        await tx.doctor.updateMany({ where: { id: { in: ids } }, data: { territoryId: tid } });
      }

      const chemsByTarget = new Map();
      for (const c of chemistMoves) {
        const sa = c.subArea.trim().toLowerCase();
        const tid = targetIdByNameLower.get(sa);
        if (!tid || c.territoryId === tid) continue;
        if (!chemsByTarget.has(tid)) chemsByTarget.set(tid, []);
        chemsByTarget.get(tid).push(c.id);
      }
      for (const [tid, ids] of chemsByTarget) {
        await tx.chemist.updateMany({ where: { id: { in: ids } }, data: { territoryId: tid } });
      }
    },
    { timeout: 60000 }
  );

  const [afterTerrs, afterDocs, afterChems, afterDist, afterOrders, afterInv] = await Promise.all([
    prisma.territory.count(),
    prisma.doctor.count(),
    prisma.chemist.count(),
    prisma.distributor.count(),
    prisma.order.count(),
    prisma.invoice.aggregate({ _count: { _all: true }, _sum: { amount: true, grandTotal: true } }),
  ]);

  console.log(
    `AFTER:  territories=${afterTerrs} doctors=${afterDocs} chemists=${afterChems} distributors=${afterDist} orders=${afterOrders} invoices=${afterInv._count._all} sumAmount=${afterInv._sum.amount} sumGrandTotal=${afterInv._sum.grandTotal}`
  );
  if (
    afterDocs !== doctors.length ||
    afterChems !== chemists.length ||
    afterDist !== distributors ||
    afterOrders !== ordersCount ||
    afterInv._count._all !== invoicesAgg._count._all ||
    String(afterInv._sum.amount) !== String(invoicesAgg._sum.amount) ||
    String(afterInv._sum.grandTotal) !== String(invoicesAgg._sum.grandTotal)
  ) {
    throw new Error("Post-migration invariant mismatch!");
  }
  console.log("ALL INVARIANTS VERIFIED: zero records lost, zero invoice amounts changed.");
}

main()
  .catch((err) => {
    console.error("SPLIT_FAILED:", err);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
