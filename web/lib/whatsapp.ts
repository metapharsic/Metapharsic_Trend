// Meta WhatsApp Cloud API — needs WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_ACCESS_TOKEN in env.
// https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages

export function normalizeWhatsAppPhone(phone: string): string {
  const digits = String(phone || "").replace(/\D/g, "");
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

const WHATSAPP_TEXT_LIMIT = 4096;

export async function sendWhatsAppMessage(toPhoneE164: string, text: string) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const normalizedPhone = normalizeWhatsAppPhone(toPhoneE164);
  if (!normalizedPhone) {
    return { sent: false, reason: "missing_phone_number" as const };
  }
  if (!phoneNumberId || !accessToken) {
    console.warn("[whatsapp] WHATSAPP_PHONE_NUMBER_ID/ACCESS_TOKEN not configured — skipping message to", normalizedPhone);
    return { sent: false, reason: "not_configured" as const };
  }

  const safeBody =
    text.length > WHATSAPP_TEXT_LIMIT
      ? `${text.slice(0, WHATSAPP_TEXT_LIMIT - 28)}\n\n...(truncated to fit limit)`
      : text;

  const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizedPhone,
      type: "text",
      text: { body: safeBody },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error("[whatsapp] send failed:", res.status, body);
    return { sent: false, reason: `api_error_${res.status}` };
  }
  return { sent: true };
}

/** Business-initiated message using a Meta-approved template with body parameters. */
export async function sendWhatsAppTemplate(
  toPhoneE164: string,
  templateName: string,
  languageCode: string,
  bodyParams: string[]
) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  const normalizedPhone = normalizeWhatsAppPhone(toPhoneE164);
  if (!normalizedPhone) {
    return { sent: false, reason: "missing_phone_number" as const };
  }
  if (!phoneNumberId || !accessToken) {
    return { sent: false, reason: "not_configured" as const };
  }

  const res = await fetch(`https://graph.facebook.com/v20.0/${phoneNumberId}/messages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      messaging_product: "whatsapp",
      to: normalizedPhone,
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        components: [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }],
      },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error("[whatsapp] template send failed:", res.status, body);
    return { sent: false, reason: `api_error_${res.status}` };
  }
  return { sent: true };
}
