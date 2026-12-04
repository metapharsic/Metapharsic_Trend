import { NextRequest, NextResponse } from "next/server";
import { isPublicUpload, verifiedRole } from "@/lib/upload-access";

/** Uploaded documents live under public/uploads, so require a signed-in user to fetch them. */
export async function middleware(req: NextRequest) {
  if (isPublicUpload(req.nextUrl.pathname)) return NextResponse.next();

  const secret = process.env.JWT_ACCESS_SECRET;
  const bearer = req.headers.get("authorization")?.replace(/^Bearer /, "");
  const tokens = [bearer, req.cookies.get("access_token")?.value, req.cookies.get("mr_access_token")?.value];

  if (secret) {
    for (const token of tokens) {
      if (token && (await verifiedRole(token, secret))) return NextResponse.next();
    }
  }
  return new NextResponse("Authentication required", { status: 401 });
}

export const config = { matcher: ["/uploads/:path*"] };
