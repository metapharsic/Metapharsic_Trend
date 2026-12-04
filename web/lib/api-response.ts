import { NextResponse } from "next/server";

// Credential fields must never leave the server, whichever query loaded them.
const SECRET_FIELDS = new Set(["passwordHash"]);

function safeJson(body: unknown, status: number) {
  return new NextResponse(
    JSON.stringify(body, (key, value) => (SECRET_FIELDS.has(key) ? undefined : value)),
    { status, headers: { "content-type": "application/json" } }
  );
}

export function ok(data: unknown) {
  return safeJson({ success: true, data }, 200);
}

export function created(data: unknown) {
  return safeJson({ success: true, data }, 201);
}

export function apiError(code: string, message: string, status: number, details?: unknown) {
  return NextResponse.json(
    { success: false, error: { code, message, ...(details !== undefined ? { details } : {}) } },
    { status }
  );
}

export function badRequest(message: string, details?: unknown) {
  return apiError("BAD_REQUEST", message, 400, details);
}

export function unauthorized(message = "Authentication required") {
  return apiError("UNAUTHORIZED", message, 401);
}

export function forbidden(message = "You do not have permission to perform this action") {
  return apiError("FORBIDDEN", message, 403);
}

export function notFound(message = "Resource not found") {
  return apiError("NOT_FOUND", message, 404);
}

export function conflict(message = "Resource conflict") {
  return apiError("CONFLICT", message, 409);
}
