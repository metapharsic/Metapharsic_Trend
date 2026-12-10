import {
  buildCollectionPlanMarker,
  parseCollectionPlanMarker,
  normalizeEntityCollectionUpdate,
} from "../lib/tour-collection";
import { parsePlannedChemistMeta } from "../lib/team-command-logic";
import { SubmitTourPlanSchema } from "../lib/validators";

describe("Tour Plan Entity Collection Info Updates", () => {
  it("normalizes and embeds COLLECTION_PLAN marker without breaking PLANNED_CHEMIST parser", () => {
    const chemTag = `[Chemist Visit: Sri Sai Pharmacy]<!--PLANNED_CHEMIST:${JSON.stringify({
      id: "chem-1",
      name: "Sri Sai Pharmacy",
      address: "Main Road",
      subArea: "East",
      mobile: "9876543210",
    })}-->`;

    const { marker, summaryTag, normalized } = buildCollectionPlanMarker({
      expectedAmount: 14500.5,
      collectionStatus: "PROMISED",
      promisedDate: "2026-12-14",
      remark: "Cheque ready after 4 PM",
      contactPerson: "Ramesh Kumar",
      mobile: "9876543211",
    });

    expect(normalized?.expectedAmount).toBe(14500.5);
    expect(summaryTag).toContain("PROMISED");
    expect(summaryTag).toContain("Expected Rs 14,501");

    const combinedNotes = `${chemTag} ${summaryTag} ${marker}`.trim();
    const parsedChemist = parsePlannedChemistMeta(combinedNotes);
    const parsedCollection = parseCollectionPlanMarker(combinedNotes);

    expect(parsedChemist).toEqual({ id: "chem-1", name: "Sri Sai Pharmacy" });
    expect(parsedCollection?.collectionStatus).toBe("PROMISED");
    expect(parsedCollection?.expectedAmount).toBe(14500.5);
    expect(parsedCollection?.promisedDate).toBe("2026-12-14");
    expect(parsedCollection?.contactPerson).toBe("Ramesh Kumar");
    expect(parsedCollection?.mobile).toBe("9876543211");
  });

  it("drops empty collection updates cleanly", () => {
    expect(
      normalizeEntityCollectionUpdate({
        collectionStatus: "NONE",
        expectedAmount: null,
        remark: "   ",
      })
    ).toBeNull();
  });

  it("validates collectionUpdate inside SubmitTourPlanSchema", () => {
    const valid = SubmitTourPlanSchema.safeParse({
      month: "2026-12-01",
      days: [
        {
          date: "2026-12-10",
          territoryId: "11111111-1111-4111-8111-111111111111",
          plannedChemistId: "22222222-2222-4222-8222-222222222222",
          collectionUpdate: {
            expectedAmount: 12000,
            collectionStatus: "PROMISED",
            promisedDate: "2026-12-12",
            remark: "Collect UPI for INV-102",
            contactPerson: "Suresh",
            mobile: "9988776655",
          },
        },
      ],
    });
    expect(valid.success).toBe(true);

    const invalidNegative = SubmitTourPlanSchema.safeParse({
      month: "2026-12-01",
      days: [
        {
          date: "2026-12-10",
          territoryId: "11111111-1111-4111-8111-111111111111",
          plannedChemistId: "22222222-2222-4222-8222-222222222222",
          collectionUpdate: {
            expectedAmount: -500,
          },
        },
      ],
    });
    expect(invalidNegative.success).toBe(false);
  });
});
