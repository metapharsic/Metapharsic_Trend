import { apiClient } from "@/lib/api-client";

/** Browser helper: sends via API when configured, otherwise opens WhatsApp pre-filled. */
export async function sendInvoiceOnWhatsApp(id: string, invoiceNo: string): Promise<string> {
  // Open the tab during the click, before awaiting, so popup blockers allow it.
  const tab = window.open("", "_blank");
  if (tab) tab.opener = null;
  try {
    const res = await apiClient.post(`/api/invoices/${id}/whatsapp`);
    const r = res.data.data as { sent: boolean; reason?: string; phone: string | null; waUrl: string | null };
    if (r.sent) {
      tab?.close();
      return `${invoiceNo} sent on WhatsApp to +${r.phone}.`;
    }
    if (!r.waUrl) {
      tab?.close();
      return `${invoiceNo}: no valid mobile number for this party. Add one and retry.`;
    }
    if (!tab) return "Allow pop-ups for this site, then click send again.";
    tab.location.href = r.waUrl;
    return r.reason === "api_error"
      ? `Automatic send failed. WhatsApp opened for ${invoiceNo}; press Send there.`
      : `WhatsApp opened for ${invoiceNo}; press Send there.`;
  } catch {
    tab?.close();
    return `Could not prepare the WhatsApp message for ${invoiceNo}.`;
  }
}
