// Runs once when the server starts: point the Telegram bot at this deployment.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs" || !process.env.TELEGRAM_BOT_TOKEN) return;
  const base = process.env.APP_URL || process.env.RENDER_EXTERNAL_URL;
  if (!base?.startsWith("https://")) return; // Telegram only calls https; local dev keeps the live webhook
  const { tg, tgSecret } = await import("./lib/telegram");
  await tg("setWebhook", { url: `${base}/api/telegram`, secret_token: tgSecret(), allowed_updates: ["message"] }).catch((e) => console.error(e));
  await tg("setMyCommands", { commands: [{ command: "start", description: "Connect a job" }] }).catch(() => {});
}
