import { createHash } from "node:crypto";

// Telegram Bot API: free, works on any Android/iPhone, voice notes and photos built in.
const token = () => process.env.TELEGRAM_BOT_TOKEN;
export const tgEnabled = () => !!token();
/** Webhook secret derived from the bot token, so there is no extra env var to manage. */
export const tgSecret = () => createHash("sha256").update(`tagline-webhook:${token()}`).digest("hex").slice(0, 40);

export async function tg(method: string, body: object) {
  const res = await fetch(`https://api.telegram.org/bot${token()}/${method}`, {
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
  const res = await fetch(`https://api.telegram.org/file/bot${token()}/${f.file_path}`);
  if (!res.ok) throw new Error(`telegram download ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

/** Best-effort message to a chat; never breaks the caller. */
export async function tgNotify(chatId: number | string, text: string, extra: object = {}) {
  if (!tgEnabled()) return;
  await tg("sendMessage", { chat_id: chatId, text, parse_mode: "HTML", ...extra }).catch(() => {});
}

export const tgEsc = (s: unknown) => String(s ?? "").replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

let username: string | null | undefined;
/** The bot's @username, for the "Use Telegram" deep link. Cached after the first lookup. */
export async function tgUsername() {
  if (username === undefined) username = tgEnabled() ? ((await tg("getMe", {}).catch(() => null))?.username ?? null) : null;
  return username;
}
