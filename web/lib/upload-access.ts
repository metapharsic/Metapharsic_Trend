// Edge-safe (Web Crypto only): used by middleware to gate files under /uploads.

/** The company logo is needed on pre-login screens. Plain file names only. */
export function isPublicUpload(pathname: string): boolean {
  return /^\/uploads\/company\/[A-Za-z0-9_-]+(\.[A-Za-z0-9_-]+)+$/.test(pathname);
}

const fromBase64Url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Verifies an HS256 access token and returns its role, or null. */
export async function verifiedRole(token: string, secret: string, now = Date.now()): Promise<string | null> {
  try {
    const [header, body, signature] = token.split(".");
    if (JSON.parse(new TextDecoder().decode(fromBase64Url(header))).alg !== "HS256") return null;
    const key = await crypto.subtle.importKey(
      "raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "HMAC", key, fromBase64Url(signature), new TextEncoder().encode(`${header}.${body}`)
    );
    if (!valid) return null;
    const payload = JSON.parse(new TextDecoder().decode(fromBase64Url(body)));
    if (payload.exp && payload.exp * 1000 <= now) return null;
    return payload.role ?? null;
  } catch {
    return null;
  }
}
