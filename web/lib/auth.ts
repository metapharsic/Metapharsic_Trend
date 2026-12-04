import jwt from "jsonwebtoken";
import crypto from "crypto";
import { Role } from "@prisma/client";

// No built-in fallback: a secret that lives in the source lets anyone forge tokens.
// Read on use so that `next build` does not need the secrets.
function secret(name: "JWT_ACCESS_SECRET" | "JWT_REFRESH_SECRET"): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
const ACCESS_EXPIRES = process.env.JWT_ACCESS_EXPIRES_IN ?? "7d";
const REFRESH_EXPIRES = process.env.JWT_REFRESH_EXPIRES_IN ?? "7d";

export interface JWTPayload {
  sub: string;    // user id
  role: Role;
  iat?: number;
  exp?: number;
}

export function signAccessToken(payload: Omit<JWTPayload, "iat" | "exp">): string {
  return jwt.sign(payload, secret("JWT_ACCESS_SECRET"), { expiresIn: ACCESS_EXPIRES } as jwt.SignOptions);
}

export function signRefreshToken(payload: Omit<JWTPayload, "iat" | "exp">): string {
  return jwt.sign({ ...payload, jti: crypto.randomUUID() }, secret("JWT_REFRESH_SECRET"), { expiresIn: REFRESH_EXPIRES } as jwt.SignOptions);
}

export function verifyAccessToken(token: string): JWTPayload {
  return jwt.verify(token, secret("JWT_ACCESS_SECRET")) as JWTPayload;
}

export function verifyRefreshToken(token: string): JWTPayload {
  return jwt.verify(token, secret("JWT_REFRESH_SECRET")) as JWTPayload;
}

export function extractBearerToken(authHeader: string | null): string | null {
  if (!authHeader?.startsWith("Bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 0 ? token : null;
}
