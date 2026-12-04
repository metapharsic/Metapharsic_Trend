// Meta WhatsApp Cloud API — needs WHATSAPP_PHONE_NUMBER_ID + WHATSAPP_ACCESS_TOKEN in env.
// https://developers.facebook.com/docs/whatsapp/cloud-api/reference/messages

export async function sendWhatsAppMessage(toPhoneE164: string, text: string) {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!phoneNumberId || !accessToken) {
    console.warn("[whatsapp] WHATSAPP_PHONE_NUMBER_ID/ACCESS_TOKEN not configured — skipping message to", toPhoneE164);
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
      to: toPhoneE164,
      type: "text",
      text: { body: text },
    }),
  });

  if (!res.ok) {
    const body = await res.text();
    console.error("[whatsapp] send failed:", res.status, body);
    return { sent: false, reason: "api_error" as const };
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
      to: toPhoneE164,
      type: "template",
      template: {
        name: templateName,
        language: { code: languageCode },
        components: [{ type: "body", parameters: bodyParams.map((text) => ({ type: "text", text })) }],
      },
    }),
  });

  if (!res.ok) {
    console.error("[whatsapp] template send failed:", res.status, await res.text());
    return { sent: false, reason: "api_error" as const };
  }
  return { sent: true };
}
