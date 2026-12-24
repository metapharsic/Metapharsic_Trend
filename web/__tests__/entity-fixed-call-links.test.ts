import { testDb, resetFixture, TestFixture } from "./helpers/api";
import { EntityFixedCallLinkService } from "../services/entity-fixed-call-link.service";
import {
  CallComplianceAgentsService,
  isValidNonPlaceholderPhone,
} from "../services/call-compliance-agents.service";

describe("EntityFixedCallLinkService & Fixed Phone Lock", () => {
  let fx: TestFixture;

  beforeEach(async () => {
    fx = await resetFixture();
    await testDb.$executeRawUnsafe(`DELETE FROM "entity_fixed_call_links"`);
  });

  afterAll(async () => {
    await testDb.$disconnect();
  });

  it("fixes doctor -> chemist on first call, allows KEEP without burning allowance, permits 1 CHANGE, then blocks further changes", async () => {
    const chem2 = await testDb.chemist.create({
      data: {
        name: "Second Medical Store",
        contactPerson: "Owner 2",
        address: "Main Rd 2",
        latitude: 17.4,
        longitude: 78.4,
        territoryId: fx.territoryId,
      },
    });
    const chem3 = await testDb.chemist.create({
      data: {
        name: "Third Medical Store",
        contactPerson: "Owner 3",
        address: "Main Rd 3",
        latitude: 17.41,
        longitude: 78.41,
        territoryId: fx.territoryId,
      },
    });

    // 1. First fix (changeUsed remains false)
    await EntityFixedCallLinkService.applyDoctorChemistFix({
      doctorId: fx.doctorId,
      placementType: "NEAREST_CHEMIST",
      chemistId: fx.chemistId,
      employeeId: fx.mrEmployeeId,
      tx: testDb,
    });
    let link = await EntityFixedCallLinkService.getDoctorFixedChemistLink(fx.doctorId, testDb);
    expect(link?.chemist?.id).toBe(fx.chemistId);
    expect(link?.changeUsed).toBe(false);
    expect(link?.remainingChanges).toBe(1);

    // 2. KEEP same chemist preserves the 1-time allowance
    await EntityFixedCallLinkService.applyDoctorChemistFix({
      doctorId: fx.doctorId,
      placementType: "NEAREST_CHEMIST",
      chemistId: fx.chemistId,
      changeMode: "KEEP",
      employeeId: fx.mrEmployeeId,
      tx: testDb,
    });
    link = await EntityFixedCallLinkService.getDoctorFixedChemistLink(fx.doctorId, testDb);
    expect(link?.changeUsed).toBe(false);

    // 3. One-time CHANGE succeeds
    const changeAllowed = await EntityFixedCallLinkService.validateDoctorChemistUpdate({
      doctorId: fx.doctorId,
      placementType: "NEAREST_CHEMIST",
      chemistId: chem2.id,
      changeMode: "CHANGE",
      customDb: testDb,
    });
    expect(changeAllowed.ok).toBe(true);
    await EntityFixedCallLinkService.applyDoctorChemistFix({
      doctorId: fx.doctorId,
      placementType: "NEAREST_CHEMIST",
      chemistId: chem2.id,
      changeMode: "CHANGE",
      employeeId: fx.mrEmployeeId,
      tx: testDb,
    });
    link = await EntityFixedCallLinkService.getDoctorFixedChemistLink(fx.doctorId, testDb);
    expect(link?.chemist?.id).toBe(chem2.id);
    expect(link?.changeUsed).toBe(true);
    expect(link?.changeAction).toBe("CHANGED");
    expect(link?.remainingChanges).toBe(0);

    // 4. Second CHANGE or ADD is blocked
    const secondChange = await EntityFixedCallLinkService.validateDoctorChemistUpdate({
      doctorId: fx.doctorId,
      placementType: "NEAREST_CHEMIST",
      chemistId: chem3.id,
      changeMode: "CHANGE",
      customDb: testDb,
    });
    expect(secondChange.ok).toBe(false);

    const secondAdd = await EntityFixedCallLinkService.validateDoctorChemistUpdate({
      doctorId: fx.doctorId,
      addedChemistId: chem3.id,
      changeMode: "ADD",
      customDb: testDb,
    });
    expect(secondAdd.ok).toBe(false);
  });

  it("supports 1-time ADD for chemist -> doctor while keeping original fixed doctor, then permanently locks", async () => {
    const doc2 = await testDb.doctor.create({
      data: {
        fullName: "Dr. Second Prescriber",
        primarySpecialty: "General",
        clinicAddress: "Clinic 2",
        latitude: 17.42,
        longitude: 78.42,
        territoryId: fx.territoryId,
      },
    });
    const doc3 = await testDb.doctor.create({
      data: {
        fullName: "Dr. Third Prescriber",
        primarySpecialty: "ENT",
        clinicAddress: "Clinic 3",
        latitude: 17.43,
        longitude: 78.43,
        territoryId: fx.territoryId,
      },
    });

    // Initial fix
    await EntityFixedCallLinkService.applyChemistDoctorFix({
      chemistId: fx.chemistId,
      doctorId: fx.doctorId,
      employeeId: fx.mrEmployeeId,
      tx: testDb,
    });
    let link = await EntityFixedCallLinkService.getChemistFixedDoctorLink(fx.chemistId, testDb);
    expect(link?.doctor?.id).toBe(fx.doctorId);
    expect(link?.changeUsed).toBe(false);

    // One-time ADD of doc2
    const canAddSame = await EntityFixedCallLinkService.validateChemistDoctorUpdate({
      chemistId: fx.chemistId,
      addedDoctorId: fx.doctorId,
      changeMode: "ADD",
      customDb: testDb,
    });
    expect(canAddSame.ok).toBe(false);

    const canAddDoc2 = await EntityFixedCallLinkService.validateChemistDoctorUpdate({
      chemistId: fx.chemistId,
      addedDoctorId: doc2.id,
      changeMode: "ADD",
      customDb: testDb,
    });
    expect(canAddDoc2.ok).toBe(true);

    await EntityFixedCallLinkService.applyChemistDoctorFix({
      chemistId: fx.chemistId,
      addedDoctorId: doc2.id,
      changeMode: "ADD",
      employeeId: fx.mrEmployeeId,
      tx: testDb,
    });
    link = await EntityFixedCallLinkService.getChemistFixedDoctorLink(fx.chemistId, testDb);
    expect(link?.doctor?.id).toBe(fx.doctorId);
    expect(link?.addedDoctor?.id).toBe(doc2.id);
    expect(link?.changeUsed).toBe(true);
    expect(link?.changeAction).toBe("ADDED");

    // Further change/add blocked
    const thirdTry = await EntityFixedCallLinkService.validateChemistDoctorUpdate({
      chemistId: fx.chemistId,
      doctorId: doc3.id,
      changeMode: "CHANGE",
      customDb: testDb,
    });
    expect(thirdTry.ok).toBe(false);

    const thirdAdd = await EntityFixedCallLinkService.validateChemistDoctorUpdate({
      chemistId: fx.chemistId,
      addedDoctorId: doc3.id,
      changeMode: "ADD",
      customDb: testDb,
    });
    expect(thirdAdd.ok).toBe(false);
  });

  it("locks entity phone once a valid non-placeholder number is saved (never overwrites)", async () => {
    expect(isValidNonPlaceholderPhone(null)).toBe(false);
    expect(isValidNonPlaceholderPhone("9848011223")).toBe(false);
    expect(isValidNonPlaceholderPhone("9999999999")).toBe(false);
    expect(isValidNonPlaceholderPhone("9123456789")).toBe(true);

    await testDb.doctor.update({
      where: { id: fx.doctorId },
      data: { mobile: null, whatsApp: null },
    });

    // First write succeeds
    const first = await CallComplianceAgentsService.syncEntityContactNumber({
      doctorId: fx.doctorId,
      phone: "9123456789",
      onlyFillIfMissing: true,
    });
    expect(first.updated).toBe(true);
    expect(first.locked).toBe(false);

    // Second write is ignored / locked
    const second = await CallComplianceAgentsService.syncEntityContactNumber({
      doctorId: fx.doctorId,
      phone: "9876543210",
      onlyFillIfMissing: true,
    });
    expect(second.updated).toBe(false);
    expect(second.locked).toBe(true);

    const docAfter = await testDb.doctor.findUniqueOrThrow({ where: { id: fx.doctorId } });
    expect(docAfter.mobile).toBe("9123456789");
    expect(docAfter.whatsApp).toBe("9123456789");

    // Chemist phone lock
    await testDb.chemist.update({
      where: { id: fx.chemistId },
      data: { mobile: "9848011223" }, // placeholder -> allowed to be replaced once
    });
    const chemFirst = await CallComplianceAgentsService.syncEntityContactNumber({
      chemistId: fx.chemistId,
      phone: "9000012345",
      onlyFillIfMissing: true,
    });
    expect(chemFirst.updated).toBe(true);
    const chemSecond = await CallComplianceAgentsService.syncEntityContactNumber({
      chemistId: fx.chemistId,
      phone: "9111122222",
      onlyFillIfMissing: true,
    });
    expect(chemSecond.updated).toBe(false);
    expect(chemSecond.locked).toBe(true);
    const chemAfter = await testDb.chemist.findUniqueOrThrow({ where: { id: fx.chemistId } });
    expect(chemAfter.mobile).toBe("9000012345");
  });
});
