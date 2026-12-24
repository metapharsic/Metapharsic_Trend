import { Role } from "@prisma/client";
import { z } from "zod";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { parseWhatsAppChatText } from "@/lib/whatsapp-group-parser";
import {
  getAllowedWhatsAppGroupName,
  ingestWhatsAppGroupMessages,
} from "@/services/whatsapp-group-intake.service";

const ImportSchema = z.object({
  rawText: z.string().min(1).max(2_000_000),
  source: z.enum(["CHAT_EXPORT", "MANUAL_PASTE"]).default("MANUAL_PASTE"),
  groupName: z.string().min(1).max(120).optional(),
});

async function importChat(req: AuthedRequest) {
  try {
    const body = await req.json();
    const parsed = ImportSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest("Please paste or upload WhatsApp messages.", parsed.error.flatten());
    }

    const messages = parseWhatsAppChatText(parsed.data.rawText);
    if (messages.length === 0) {
      return badRequest("No readable messages found in the text provided.");
    }

    const result = await ingestWhatsAppGroupMessages({
      groupName: parsed.data.groupName?.trim() || getAllowedWhatsAppGroupName(),
      source: parsed.data.source,
      messages,
    });

    return ok({
      messagesRead: messages.length,
      ...result,
    });
  } catch (err) {
    console.error("[POST /api/admin/whatsapp-intake/import]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to parse and import WhatsApp messages.", 500);
  }
}

export const POST = withAuth(importChat, [Role.ADMIN, Role.MD]);
