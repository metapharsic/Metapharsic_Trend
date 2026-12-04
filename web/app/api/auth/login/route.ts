import { clientIp, isLimited, recordHit, clearHits, LOGIN_MAX_FAILURES, LOGIN_WINDOW_MS } from "@/lib/rate-limit";
import { db } from "@/lib/db";
import { NextRequest } from "next/server";
import bcrypt from "bcrypt";
import { Role } from "@prisma/client";
import { signAccessToken, signRefreshToken } from "@/lib/auth";
import { LoginSchema } from "@/lib/validators";
import { ok, badRequest, unauthorized, apiError } from "@/lib/api-response";


export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = LoginSchema.safeParse(body);
    if (!parsed.success) {
      return badRequest("Validation error", parsed.error.flatten());
    }

    const email = parsed.data.email.trim().toLowerCase();
    const password = parsed.data.password;
    const { role, deviceUuid } = parsed.data;

    const limitKey = `login:${clientIp(req.headers)}:${String(parsed.data.email).trim().toLowerCase()}`;
    if (isLimited(limitKey, LOGIN_MAX_FAILURES)) {
      return apiError("TOO_MANY_REQUESTS", "Too many failed attempts. Try again in 15 minutes.", 429);
    }

    const user = await db.user.findFirst({
      where: {
        email: {
          equals: email,
          mode: "insensitive",
        },
      },
      include: { employee: true },
    });

    if (!user) {
      return unauthorized("Invalid credentials. Please verify your email.");
    }

    // Strict role check
    if (user.role !== role) {
      return unauthorized(`Role mismatch. You must log in as ${role}.`);
    }

    if (!user.isActive) {
      return apiError("FORBIDDEN", "Account is inactive", 403);
    }

    const passwordMatch = await bcrypt.compare(password, user.passwordHash);

    if (!passwordMatch) {
      recordHit(limitKey, LOGIN_WINDOW_MS);
      return unauthorized("Invalid credentials. Please check your password.");
    }
    clearHits(limitKey);

    // MR specific device UUID binding validation
    if (role === Role.MR) {
      if (!deviceUuid) {
        return badRequest("Device UUID is required for MR login");
      }

      // Soft device binding — always allow login, auto-update UUID to current device.
      // This prevents lockouts when MRs change phones or reinstall the app.
      // Admins can see the bound device in Users panel for audit purposes.
      if (deviceUuid && user.deviceUuid !== deviceUuid) {
        await db.user.update({
          where: { id: user.id },
          data: { deviceUuid },
        });
      }
    }

    const tokenPayload = { sub: user.id, role: user.role };
    const accessToken = signAccessToken(tokenPayload);
    const refreshToken = signRefreshToken(tokenPayload);

    // Save refresh token
    await db.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      },
    });

    const response = ok({
      user: {
        id: user.id,
        email: user.email,
        role: user.role,
        firstName: user.employee?.firstName || "",
        lastName: user.employee?.lastName || "",
        phone: user.employee?.phone || "",
      },
      accessToken,
      refreshToken,
    });

    response.cookies.set("mr_access_token", accessToken, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 7 * 24 * 60 * 60,
      path: "/",
    });

    return response;
  } catch (err) {
    console.error("[POST /api/auth/login]", err);
    return apiError("INTERNAL_SERVER_ERROR", "Login failed", 500);
  }
}
