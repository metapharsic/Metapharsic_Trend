import { NextResponse } from "next/server";
import { z } from "zod";
import { Role } from "@prisma/client";
import { withAuth, AuthedRequest } from "@/lib/with-auth";
import { ok, badRequest, apiError } from "@/lib/api-response";
import { ALL_INTERNAL_ROLES } from "@/lib/internal-ai";
import { InternalAiService } from "@/services/internal-ai.service";

const AskAiSchema = z.object({
  message: z.string().trim().min(1, "Please enter a question").max(1500),
  currentPath: z.string().max(240).optional(),
  mode: z.enum(["QUICK", "DEEP"]).optional(),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(1500),
      })
    )
    .max(12)
    .optional(),
});

async function getStatus(req: AuthedRequest): Promise<NextResponse> {
  try {
    const currentPath = new URL(req.url).searchParams.get("path") || undefined;
    const status = await InternalAiService.getStatus({
      sub: req.user.sub,
      role: req.user.role as Role,
      currentPath,
    });
    return ok(status);
  } catch (err) {
    console.error("[GET /api/ai/assistant]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Failed to load Trend MR Voice AI status", 500);
  }
}

async function askAssistant(req: AuthedRequest): Promise<NextResponse> {
  try {
    const body = await req.json();
    const parsed = AskAiSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest("Invalid AI assistant request", parsed.error.flatten());
    }

    const answer = await InternalAiService.ask({
      user: {
        sub: req.user.sub,
        role: req.user.role as Role,
      },
      message: parsed.data.message,
      history: parsed.data.history,
      currentPath: parsed.data.currentPath,
      mode: parsed.data.mode,
    });

    return ok(answer);
  } catch (err) {
    console.error("[POST /api/ai/assistant]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Internal AI Assistant failed", 500);
  }
}

export const GET = withAuth(getStatus, ALL_INTERNAL_ROLES);
export const POST = withAuth(askAssistant, ALL_INTERNAL_ROLES);
