import path from "path";
import { readFile } from "fs/promises";
import { NextResponse } from "next/server";
import { DmsAuditAction, DmsStatus, Role } from "@prisma/client";
import { db } from "@/lib/db";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { apiError, badRequest, notFound } from "@/lib/api-response";

const UPLOADS_ROOT = path.resolve(process.cwd(), "public", "uploads");

async function downloadDmsDocument(
  req: AuthedRequest,
  context: { params: Record<string, string | string[] | undefined> }
) {
  try {
    const id = String(context.params.id ?? "").trim();
    if (!id) return badRequest("Document ID is required");

    const doc = await db.dmsDocument.findUnique({ where: { id } });
    if (!doc || doc.status === DmsStatus.Deleted) {
      return notFound("Document not found");
    }
    if (!doc.fileUrl) {
      return notFound("Document has no attached file");
    }

    const relPath = doc.fileUrl.replace(/^\/+/, "");
    const absPath = path.resolve(process.cwd(), "public", relPath);
    if (!absPath.startsWith(UPLOADS_ROOT)) {
      return badRequest("Invalid document storage path");
    }

    const fileBytes = await readFile(absPath);

    await db.dmsAuditTrail.create({
      data: {
        documentId: doc.id,
        action: DmsAuditAction.Downloaded,
        userId: req.user.sub,
        userName: `User #${req.user.sub.slice(0, 8)}`,
        details: `Downloaded "${doc.title}" (${doc.fileName || doc.id})`,
      },
    });

    const downloadName = (doc.fileName || `${doc.id}.${doc.fileType.toLowerCase()}`).replace(/["\r\n]/g, "_");
    const ext = doc.fileType.toUpperCase();
    const contentType =
      ext === "PDF"
        ? "application/pdf"
        : ext === "PNG"
        ? "image/png"
        : ext === "JPG" || ext === "JPEG"
        ? "image/jpeg"
        : ext === "XLSX"
        ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
        : ext === "DOCX"
        ? "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        : "application/octet-stream";

    return new NextResponse(Buffer.from(fileBytes), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Disposition": `attachment; filename="${downloadName}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err: any) {
    if (err?.code === "ENOENT") {
      return notFound("Stored document file is missing on disk");
    }
    console.error("[GET /api/dms/[id]/download]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to download DMS document", 500);
  }
}

export const GET = withAuth(downloadDmsDocument, [Role.ADMIN]);
