// In-memory fixed-window limiter. Counts are per server process and reset on restart.

const buckets = new Map<string, { count: number; resetAt: number }>();

export function clientIp(headers: Headers): string {
  // x-real-ip is set by the reverse proxy; the last x-forwarded-for hop is the one it appended.
  return headers.get("x-real-ip") || headers.get("x-forwarded-for")?.split(",").pop()?.trim() || "unknown";
}

export function isLimited(key: string, max: number, now = Date.now()): boolean {
  const b = buckets.get(key);
  return !!b && b.resetAt > now && b.count >= max;
}

export function recordHit(key: string, windowMs: number, now = Date.now()): void {
  if (buckets.size > 10000) {
    buckets.forEach((v, k) => {
      if (v.resetAt <= now) buckets.delete(k);
    });
  }
  const b = buckets.get(key);
  if (!b || b.resetAt <= now) buckets.set(key, { count: 1, resetAt: now + windowMs });
  else b.count += 1;
}

export function clearHits(key: string): void {
  buckets.delete(key);
}

export const LOGIN_MAX_FAILURES = 10;
export const LOGIN_WINDOW_MS = 15 * 60 * 1000;
