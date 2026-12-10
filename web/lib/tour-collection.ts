export type TourCollectionStatus =
  | "NONE"
  | "FOLLOW_UP"
  | "PROMISED"
  | "COLLECTED"
  | "DISPUTED";

export interface TourEntityCollectionPlan {
  expectedAmount?: number | null;
  collectionStatus?: TourCollectionStatus;
  promisedDate?: string | null;
  remark?: string | null;
  contactPerson?: string | null;
  mobile?: string | null;
  recordedAmount?: number | null;
  recordedRef?: string | null;
}

const COLLECTION_PLAN_REGEX = /<!--COLLECTION_PLAN:(.*?)-->/;

export function normalizeEntityCollectionUpdate(
  input?: TourEntityCollectionPlan | null
): TourEntityCollectionPlan | null {
  if (!input) return null;

  const expectedAmount =
    input.expectedAmount != null && Number.isFinite(Number(input.expectedAmount))
      ? Math.max(0, Math.round(Number(input.expectedAmount) * 100) / 100)
      : null;

  const recordedAmount =
    input.recordedAmount != null && Number.isFinite(Number(input.recordedAmount))
      ? Math.max(0, Math.round(Number(input.recordedAmount) * 100) / 100)
      : null;

  const collectionStatus: TourCollectionStatus =
    input.collectionStatus &&
    ["NONE", "FOLLOW_UP", "PROMISED", "COLLECTED", "DISPUTED"].includes(input.collectionStatus)
      ? input.collectionStatus
      : recordedAmount && recordedAmount > 0
      ? "COLLECTED"
      : expectedAmount && expectedAmount > 0
      ? "PROMISED"
      : "FOLLOW_UP";

  const promisedDate = input.promisedDate?.trim() ? input.promisedDate.trim().slice(0, 20) : null;
  const remark = input.remark?.trim() ? input.remark.trim().slice(0, 300) : null;
  const contactPerson = input.contactPerson?.trim() ? input.contactPerson.trim().slice(0, 120) : null;
  const mobile = input.mobile?.trim() ? input.mobile.trim().slice(0, 25) : null;
  const recordedRef = input.recordedRef?.trim() ? input.recordedRef.trim().slice(0, 120) : null;

  const hasContent =
    (expectedAmount != null && expectedAmount > 0) ||
    (recordedAmount != null && recordedAmount > 0) ||
    Boolean(promisedDate) ||
    Boolean(remark) ||
    Boolean(contactPerson) ||
    Boolean(mobile) ||
    (collectionStatus !== "NONE" && collectionStatus !== "FOLLOW_UP");

  if (!hasContent && collectionStatus === "NONE") return null;

  if (
    expectedAmount == null &&
    recordedAmount == null &&
    !promisedDate &&
    !remark &&
    !contactPerson &&
    !mobile &&
    !recordedRef &&
    collectionStatus === "FOLLOW_UP"
  ) {
    return null;
  }

  return {
    expectedAmount,
    collectionStatus,
    promisedDate,
    remark,
    contactPerson,
    mobile,
    recordedAmount,
    recordedRef,
  };
}

export function formatCollectionSummaryTag(plan: TourEntityCollectionPlan | null): string {
  if (!plan) return "";
  const parts: string[] = [];
  if (plan.collectionStatus && plan.collectionStatus !== "NONE") {
    parts.push(plan.collectionStatus.replace("_", " "));
  }
  if (plan.recordedAmount != null && plan.recordedAmount > 0) {
    parts.push(`Collected Rs ${Math.round(plan.recordedAmount).toLocaleString("en-IN")}`);
  } else if (plan.expectedAmount != null && plan.expectedAmount > 0) {
    parts.push(`Expected Rs ${Math.round(plan.expectedAmount).toLocaleString("en-IN")}`);
  }
  if (plan.promisedDate) {
    parts.push(`By ${plan.promisedDate}`);
  }
  if (plan.remark) {
    parts.push(plan.remark);
  }
  return parts.length > 0 ? `[Collection Update: ${parts.join(" • ")}]` : "";
}

export function buildCollectionPlanMarker(
  input?: TourEntityCollectionPlan | null
): { marker: string; summaryTag: string; normalized: TourEntityCollectionPlan | null } {
  const normalized = normalizeEntityCollectionUpdate(input);
  if (!normalized) {
    return { marker: "", summaryTag: "", normalized: null };
  }
  const marker = `<!--COLLECTION_PLAN:${JSON.stringify(normalized)}-->`;
  const summaryTag = formatCollectionSummaryTag(normalized);
  return { marker, summaryTag, normalized };
}

export function parseCollectionPlanMarker(
  completionNotes?: string | null
): TourEntityCollectionPlan | null {
  if (!completionNotes) return null;
  const match = completionNotes.match(COLLECTION_PLAN_REGEX);
  if (!match || !match[1]) return null;
  try {
    const parsed = JSON.parse(match[1]) as TourEntityCollectionPlan;
    return parsed;
  } catch {
    return null;
  }
}
