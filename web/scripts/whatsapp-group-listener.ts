/**
 * Standalone READ-ONLY WhatsApp Group Listener Sidecar (Baileys).
 *
 * Keeps `web/package.json` lean — run from an isolated folder on VPS:
 *   mkdir -p /u01/apps/wa-listener && cd /u01/apps/wa-listener
 *   npm init -y && npm install @whiskeysockets/baileys qrcode-terminal pino
 *   WA_INGEST_URL="http://127.0.0.1:3000/api/whatsapp/group-ingest" \
 *   WHATSAPP_GROUP_NAME="Metapharsic-MR Group" \
 *   WHATSAPP_GROUP_INGEST_SECRET="<random-secret>" \
 *   npx tsx /u01/apps/Metapharsic_MrTracker/web/scripts/whatsapp-group-listener.ts
 *
 * Use a DEDICATED spare SIM/number. Never calls sendMessage().
 */
import path from "path";

const TARGET_GROUP_NAME = (process.env.WHATSAPP_GROUP_NAME || "Metapharsic-MR Group").trim().toLowerCase();
const INGEST_URL = process.env.WA_INGEST_URL || "http://127.0.0.1:3000/api/whatsapp/group-ingest";
const INGEST_SECRET = process.env.WHATSAPP_GROUP_INGEST_SECRET || "";
const AUTH_DIR = process.env.WA_AUTH_DIR || path.resolve(process.cwd(), "wa_auth_state");

function extractText(msg: any): string {
  const m = msg?.message;
  if (!m) return "";
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.documentMessage?.caption ||
    ""
  ).trim();
}

function jidToPhone(jid: string | undefined | null): string | null {
  if (!jid || jid.endsWith("@lid")) return null;
  const user = jid.split("@")[0]?.split(":")[0] || "";
  const digits = user.replace(/\D/g, "");
  return digits.length >= 10 ? digits : null;
}

async function startListener() {
  if (!INGEST_SECRET || INGEST_SECRET.length < 16) {
    throw new Error("WHATSAPP_GROUP_INGEST_SECRET must be set (>= 16 chars).");
  }

  // Dynamic require so Next.js/Jest never bundle Baileys into the main web app
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const dynamicImport = new Function("m", "return import(m)");
  const baileys = await dynamicImport("@whiskeysockets/baileys");
  const qrcodeMod = await dynamicImport("qrcode-terminal");
  const pinoMod = await dynamicImport("pino");
  const makeWASocket = baileys.default || baileys.makeWASocket;
  const { useMultiFileAuthState, DisconnectReason } = baileys;
  const qrcode = qrcodeMod.default || qrcodeMod;
  const pino = pinoMod.default || pinoMod;

  const { state, saveCreds } = await useMultiFileAuthState(AUTH_DIR);
  const groupSubjectCache = new Map<string, string>();

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: "warn" }),
    printQRInTerminal: false,
  });

  sock.ev.on("creds.update", saveCreds);

  sock.ev.on("connection.update", (update: any) => {
    const { connection, lastDisconnect, qr } = update;
    if (qr) {
      console.log("[wa-listener] Scan this QR code with your SPARE WhatsApp number:");
      qrcode.generate(qr, { small: true });
    }
    if (connection === "open") {
      console.log(`[wa-listener] Connected (read-only). Watching group: "${process.env.WHATSAPP_GROUP_NAME || "Metapharsic-MR Group"}"`);
    } else if (connection === "close") {
      const code = lastDisconnect?.error?.output?.statusCode;
      if (code !== DisconnectReason.loggedOut) {
        console.log("[wa-listener] Reconnecting in 5s...");
        setTimeout(() => startListener().catch(console.error), 5000);
      } else {
        console.error("[wa-listener] Logged out. Delete auth dir and re-scan QR.");
      }
    }
  });

  sock.ev.on("messages.upsert", async ({ messages, type }: any) => {
    if (type !== "notify" && type !== "append") return;
    for (const msg of messages || []) {
      const remoteJid: string = msg?.key?.remoteJid || "";
      if (!remoteJid.endsWith("@g.us")) continue; // Strictly ignore DMs and non-group chats

      const text = extractText(msg);
      if (!text) continue;

      let subject = groupSubjectCache.get(remoteJid);
      if (!subject) {
        try {
          const meta = await sock.groupMetadata(remoteJid);
          subject = String(meta?.subject || "").trim();
          if (subject) groupSubjectCache.set(remoteJid, subject);
        } catch {
          continue;
        }
      }
      if (subject.toLowerCase() !== TARGET_GROUP_NAME) continue;

      const senderPhone = jidToPhone(msg?.key?.participantPn || msg?.key?.participant);
      const payload = {
        groupName: subject,
        messageId: String(msg?.key?.id || `${remoteJid}-${Date.now()}`),
        senderPhone,
        senderName: msg?.pushName || null,
        text,
        timestamp: msg?.messageTimestamp ? Number(msg.messageTimestamp) * 1000 : Date.now(),
      };

      try {
        const res = await fetch(INGEST_URL, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-WA-Ingest-Secret": INGEST_SECRET,
          },
          body: JSON.stringify(payload),
        });
        const body = await res.text();
        console.log(`[wa-listener] Ingest ${res.status} (${payload.messageId}): ${body.slice(0, 140)}`);
      } catch (err) {
        console.error("[wa-listener] Ingest error:", err);
      }
    }
  });
}

startListener().catch((err) => {
  console.error("[wa-listener] Fatal:", err);
  process.exit(1);
});
