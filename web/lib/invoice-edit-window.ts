export const MR_INVOICE_EDIT_WINDOW_HOURS = 48;
export const MR_INVOICE_EDIT_WINDOW_MS = MR_INVOICE_EDIT_WINDOW_HOURS * 60 * 60 * 1000;

export interface MrEditWindowStatus {
  canEdit: boolean;
  expiresAt: string | null;
  hoursRemaining: number;
}

/**
 * Checks whether an MR is still within the 2-day (48-hour) edit window after
 * invoice generation. Missing/invalid timestamps fail closed.
 */
export function getMrInvoiceEditWindow(
  invoiceCreatedAt: Date | string | null | undefined,
  nowMs: number = Date.now()
): MrEditWindowStatus {
  if (!invoiceCreatedAt) {
    return { canEdit: false, expiresAt: null, hoursRemaining: 0 };
  }
  const ts =
    invoiceCreatedAt instanceof Date
      ? invoiceCreatedAt.getTime()
      : new Date(invoiceCreatedAt).getTime();
  if (Number.isNaN(ts)) {
    return { canEdit: false, expiresAt: null, hoursRemaining: 0 };
  }
  const expiresMs = ts + MR_INVOICE_EDIT_WINDOW_MS;
  const remainingMs = expiresMs - nowMs;
  return {
    canEdit: remainingMs > 0,
    expiresAt: new Date(expiresMs).toISOString(),
    hoursRemaining: remainingMs > 0 ? Math.max(1, Math.ceil(remainingMs / (60 * 60 * 1000))) : 0,
  };
}
