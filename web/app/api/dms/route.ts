import { db } from "@/lib/db";
import { Role, DmsCategory, DmsStatus, PcdLegalDocType, DmsWorkflowStep, DmsWorkflowStatus } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError, created } from "@/lib/api-response";
import { saveDmsFile } from "@/lib/upload";

function formatBytes(b: number): string {
  if (b >= 1073741824) return (b / 1073741824).toFixed(2) + " GB";
  if (b >= 1048576) return (b / 1048576).toFixed(2) + " MB";
  if (b >= 1024) return (b / 1024).toFixed(2) + " KB";
  return b + " B";
}

async function getDocuments(req: AuthedRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const search = searchParams.get("search") ?? "";
    const category = searchParams.get("category") ?? "All";
    const status = searchParams.get("status") ?? "All";
    const distributorId = searchParams.get("distributorId")?.trim() || "";
    const pcdAgreementId = searchParams.get("pcdAgreementId")?.trim() || "";
    const legalDocType = searchParams.get("legalDocType")?.trim() || "";
    const legalOnly = searchParams.get("legalOnly") === "true";

    const where: any = {
      status: { not: DmsStatus.Deleted },
    };

    if (search) {
      where.OR = [
        { title: { contains: search, mode: "insensitive" } },
        { id: { contains: search, mode: "insensitive" } },
        { referenceNumber: { contains: search, mode: "insensitive" } },
      ];
    }

    if (category !== "All" && Object.values(DmsCategory).includes(category as DmsCategory)) {
      where.category = category as DmsCategory;
    }

    if (status !== "All" && Object.values(DmsStatus).includes(status as DmsStatus)) {
      where.status = status as DmsStatus;
    }

    if (distributorId) where.distributorId = distributorId;
    if (pcdAgreementId) where.pcdAgreementId = pcdAgreementId;
    if (legalDocType && Object.values(PcdLegalDocType).includes(legalDocType as PcdLegalDocType)) {
      where.legalDocType = legalDocType as PcdLegalDocType;
    }
    if (legalOnly) {
      where.AND = [
        {
          OR: [
            { legalDocType: { not: null } },
            { pcdAgreementId: { not: null } },
            { distributorId: { not: null } },
            { category: { in: [DmsCategory.Legal, DmsCategory.Agreement, DmsCategory.Tax_KYC, DmsCategory.Regulatory_NOC, DmsCategory.License] } },
          ],
        },
      ];
    }

    const docs = await db.dmsDocument.findMany({
      where,
      include: {
        distributor: { select: { id: true, name: true } },
        pcdAgreement: { select: { id: true, agreementNo: true } },
      },
      orderBy: { createdAt: "desc" },
    });

    const formatted = docs.map((doc) => ({
      id: doc.id,
      title: doc.title,
      category: doc.category,
      type: doc.fileType,
      version: doc.currentVersion,
      status: doc.status,
      expiryDate: doc.expiryDate ? doc.expiryDate.toISOString().slice(0, 10) : undefined,
      author: doc.authorName || "System",
      uploadDate: doc.createdAt.toISOString().slice(0, 10),
      size: formatBytes(Number(doc.fileSize)),
      fileUrl: doc.fileUrl,
      fileName: doc.fileName,
      notes: doc.notes,
      legalDocType: doc.legalDocType ?? null,
      distributorId: doc.distributorId ?? null,
      distributorName: doc.distributor?.name ?? null,
      pcdAgreementId: doc.pcdAgreementId ?? null,
      agreementNo: doc.pcdAgreement?.agreementNo ?? null,
      referenceNumber: doc.referenceNumber ?? null,
      executionDate: doc.executionDate ? doc.executionDate.toISOString().slice(0, 10) : null,
      jurisdictionCity: doc.jurisdictionCity ?? null,
      stampDutyPaid: doc.stampDutyPaid,
      verifiedByLegal: doc.verifiedByLegal,
      lockLegalDelete: doc.lockLegalDelete,
    }));

    return ok(formatted);
  } catch (err: any) {
    console.error("[GET /api/dms]", err);
    return apiError("INTERNAL_SERVER_ERROR", err.message || "Failed to fetch documents", 500);
  }
}

async function createDocument(req: AuthedRequest) {
  try {
    const formData = await req.formData();
    const file = formData.get("file") as File | null;
    const title = formData.get("title") as string | null;
    const category = (formData.get("category") as string) || "SOP";
    const version = (formData.get("version") as string) || "1.0";
    const status = (formData.get("status") as string) || "Active";
    const expiryDateStr = formData.get("expiryDate") as string | null;
    const description = formData.get("description") as string | null;
    const distributorId = (formData.get("distributorId") as string | null)?.trim() || null;
    const pcdAgreementId = (formData.get("pcdAgreementId") as string | null)?.trim() || null;
    const legalDocTypeRaw = (formData.get("legalDocType") as string | null)?.trim() || null;
    const referenceNumber = (formData.get("referenceNumber") as string | null)?.trim() || null;
    const executionDateStr = (formData.get("executionDate") as string | null)?.trim() || null;
    const jurisdictionCity = (formData.get("jurisdictionCity") as string | null)?.trim() || null;
    const stampDutyPaid = formData.get("stampDutyPaid") === "true";
    const verifiedByLegal = formData.get("verifiedByLegal") === "true";
    const lockLegalDelete = formData.get("lockLegalDelete") === "true" || Boolean(legalDocTypeRaw);

    if (!title || !file) {
      return badRequest("Title and document file are required");
    }

    const uploadRes = await saveDmsFile(file);
    if (!uploadRes.ok) {
      return badRequest(uploadRes.error.message);
    }

    const count = await db.dmsDocument.count();
    const docId = `DOC-${String(count + 1).padStart(5, "0")}`;

    const validCategory = Object.values(DmsCategory).includes(category as DmsCategory)
      ? (category as DmsCategory)
      : DmsCategory.SOP;

    const validStatus = Object.values(DmsStatus).includes(status as DmsStatus)
      ? (status as DmsStatus)
      : DmsStatus.Active;

    const validLegalDocType =
      legalDocTypeRaw && Object.values(PcdLegalDocType).includes(legalDocTypeRaw as PcdLegalDocType)
        ? (legalDocTypeRaw as PcdLegalDocType)
        : null;

    const authorName = req.user.sub ? `User #${req.user.sub.slice(0, 8)}` : "System";
    const authorId = req.user.sub || null;

    const createdDoc = await db.$transaction(async (tx) => {
      const doc = await tx.dmsDocument.create({
        data: {
          id: docId,
          title,
          category: validCategory,
          fileType: uploadRes.result.fileType,
          currentVersion: version,
          status: validStatus,
          expiryDate: expiryDateStr ? new Date(expiryDateStr) : null,
          authorId,
          authorName,
          fileUrl: uploadRes.result.relativePath,
          fileName: uploadRes.result.fileName,
          fileSize: BigInt(uploadRes.result.fileSize),
          notes: description || null,
          distributorId,
          pcdAgreementId,
          legalDocType: validLegalDocType,
          referenceNumber,
          executionDate: executionDateStr ? new Date(executionDateStr) : null,
          jurisdictionCity,
          stampDutyPaid,
          verifiedByLegal,
          lockLegalDelete,
        },
      });

      await tx.dmsVersion.create({
        data: {
          documentId: docId,
          versionLabel: version,
          fileUrl: uploadRes.result.relativePath,
          fileSizeBytes: BigInt(uploadRes.result.fileSize),
          changeLog: "Initial document upload",
          uploadedBy: authorId,
          uploadedName: authorName,
        },
      });

      if (validLegalDocType) {
        await tx.dmsWorkflow.create({
          data: {
            id: `WF-${docId}`,
            documentId: docId,
            documentTitle: title,
            currentStep: verifiedByLegal ? DmsWorkflowStep.Published : DmsWorkflowStep.Review,
            assignedTo: "Admin Legal Compliance Desk",
            dueDate: expiryDateStr ? new Date(expiryDateStr) : null,
            status: verifiedByLegal ? DmsWorkflowStatus.Completed : DmsWorkflowStatus.In_Progress,
          },
        });
      }

      await tx.dmsAuditTrail.create({
        data: {
          documentId: docId,
          action: "Created",
          userId: authorId,
          userName: authorName,
          details: `Document "${title}" created${validLegalDocType ? ` [${validLegalDocType}]` : ""} and file uploaded (${uploadRes.result.fileName})`,
        },
      });

      return doc;
    });

    return created({
      ...createdDoc,
      fileSize: Number(createdDoc.fileSize),
    });
  } catch (err: any) {
    console.error("[POST /api/dms]", err);
    return apiError("INTERNAL_SERVER_ERROR", err.message || "Failed to create document", 500);
  }
}

export const GET = withAuth(getDocuments, [Role.ADMIN]);
export const POST = withAuth(createDocument, [Role.ADMIN]);

