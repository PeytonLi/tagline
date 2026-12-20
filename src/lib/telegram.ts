import { createHash } from "node:crypto";
import { sql } from "./db";

// Telegram Bot API: free, works on any Android/iPhone, voice notes and photos built in.
// Token comes from the env var, or from the locked app_secrets table (so it can be set without redeploying).
let cached: string | undefined; // only a found token is cached, so a failed lookup is retried
async function token() {
  if (!cached) {
    cached = process.env.TELEGRAM_BOT_TOKEN || undefined;
    if (!cached) {
      const [row] = await sql`select value from app_secrets where key = 'TELEGRAM_BOT_TOKEN'`.catch((e) => (console.error("telegram token lookup", e), []));
      cached = row?.value;
    }
  }
  return cached ?? null;
}
export const tgEnabled = async () => !!(await token());
/** Webhook secret derived from the bot token, so there is no extra env var to manage. */
export const tgSecret = async () => createHash("sha256").update(`tagline-webhook:${await token()}`).digest("hex").slice(0, 40);

export async function tg(method: string, body: object) {
  const res = await fetch(`https://api.telegram.org/bot${await token()}/${method}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30_000),
  });
  const j = await res.json();
  if (!j.ok) throw new Error(`telegram ${method}: ${j.description}`);
  return j.result;
}

/** Download a file the user sent (voice note or photo). */
export async function tgFile(fileId: string) {
  const f = await tg("getFile", { file_id: fileId });
  const res = await fetch(`https://api.telegram.org/file/bot${await token()}/${f.file_path}`);
  if (!res.ok) throw new Error(`telegram download ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Best-effort message to a chat; never breaks the caller. */
export async function tgNotify(chatId: number | string, text: string, extra: object = {}) {
  if (!(await tgEnabled())) return;
  await tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...extra }).catch(() => {});
}

export const tgEsc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

let username: string | undefined;
/** The bot's @username, for the "Use Telegram" deep link. Cached once found. */
export async function tgUsername() {
  if (!username && (await tgEnabled())) username = (await tg("getMe", {}).catch((e) => (console.error("telegram getMe", e), null)))?.username;
  return username ?? null;
}
