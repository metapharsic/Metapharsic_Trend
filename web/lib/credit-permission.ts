const CREDIT_ROLES = ["ADMIN", "MD", "FINANCE"];

/** True when the request carries a credit limit from a role that may not set one. */
export function creditLimitChangeBlocked(role: string, requested: number | null | undefined): boolean {
  return requested !== undefined && !CREDIT_ROLES.includes(role);
}

/** Edit forms resend the stored value, which is not a change. */
export function sameLimit(current: unknown, requested: number | null | undefined): boolean {
  if (current === null || current === undefined) return requested === null;
  return requested !== null && Number(current) === Number(requested);
}
