import crypto from "crypto";
import { NextRequest } from "next/server";
import { z } from "zod";
import { ok, badRequest, apiError } from "@/lib/api-response";
import {
  getAllowedWhatsAppGroupName,
  ingestWhatsAppGroupMessages,
} from "@/services/whatsapp-group-intake.service";

const IngestPayloadSchema = z.object({
  groupName: z.string().min(1),
  messageId: z.string().min(1).max(200),
  senderPhone: z.string().max(40).nullable().optional(),
  senderName: z.string().max(120).nullable().optional(),
  text: z.string().min(1).max(4096),
  timestamp: z.string().or(z.number()).optional(),
});

function secretsMatch(provided: string, expected: string): boolean {
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

/**
 * Internal read-only webhook for the dedicated Baileys listener sidecar.
 * Fails closed (503) if WHATSAPP_GROUP_INGEST_SECRET is not configured.
 */
export async function POST(req: NextRequest) {
  const expectedSecret = process.env.WHATSAPP_GROUP_INGEST_SECRET;
  if (!expectedSecret || expectedSecret.length < 16) {
    return apiError(
      "SERVICE_UNAVAILABLE",
      "WHATSAPP_GROUP_INGEST_SECRET is not configured on this server.",
      503
    );
  }

  const providedSecret = req.headers.get("x-wa-ingest-secret") || "";
  if (!providedSecret || !secretsMatch(providedSecret, expectedSecret)) {
    return apiError("UNAUTHORIZED", "Invalid webhook secret.", 401);
  }

  try {
    const body = await req.json();
    const parsed = IngestPayloadSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest("Invalid ingest payload", parsed.error.flatten());
    }

    const allowedGroup = getAllowedWhatsAppGroupName();
    if (parsed.data.groupName.trim().toLowerCase() !== allowedGroup.toLowerCase()) {
      return ok({ ignored: true, reason: "group_not_allowlisted" });
    }

    const ts = parsed.data.timestamp ? new Date(parsed.data.timestamp) : new Date();
    const result = await ingestWhatsAppGroupMessages({
      groupName: allowedGroup,
      source: "LIVE_BRIDGE",
      messages: [
        {
          messageId: parsed.data.messageId,
          senderPhone: parsed.data.senderPhone ?? null,
          senderName: parsed.data.senderName ?? null,
          text: parsed.data.text,
          timestamp: Number.isNaN(ts.getTime()) ? new Date() : ts,
        },
      ],
    });

    return ok({ ignored: false, ...result });
  } catch (err) {
    console.error("[POST /api/whatsapp/group-ingest]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to ingest WhatsApp message.", 500);
  }
}
