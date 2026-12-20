import { after } from "next/server";
import { sql, logEvent } from "@/lib/db";
import { appUrl } from "@/lib/cor";
import { captureAllowed } from "@/lib/http";
import { processTicket } from "@/lib/pipeline";
import { loadTicketBundle } from "@/lib/cor";
import { plainLine, usd } from "@/lib/pricing";
import { tgEnabled, tgEsc, tgFile, tgNotify, tgSecret, tg } from "@/lib/telegram";

export const maxDuration = 120;

/* eslint-disable @typescript-eslint/no-explicit-any */
type Msg = { chat: { id: number }; from?: { first_name?: string; last_name?: string }; text?: string; voice?: any; audio?: any; photo?: any[]; caption?: string };

/**
 * Telegram bot webhook. Foremen can send the same voice note + photos they'd record in the web app.
 * Telegram retries slow webhooks, so we answer 200 immediately and do the work in after().
 */
export async function POST(req: Request) {
  if (!(await tgEnabled()) || req.headers.get("x-telegram-bot-api-secret-token") !== (await tgSecret())) return new Response("forbidden", { status: 403 });
  const update = await req.json();
  const msg: Msg | undefined = update.message;
  if (msg) after(() => handle(msg).catch((e) => tgNotify(msg.chat.id, `Something went wrong on our side. Your note is saved; the office will see it. (${tgEsc(String(e).slice(0, 120))})`)));
  return new Response("ok");
}

async function handle(msg: Msg) {
  const chat = msg.chat.id;
  const say = (text: string, extra: object = {}) => tgNotify(chat, text, extra);
  const name = [msg.from?.first_name, msg.from?.last_name].filter(Boolean).join(" ") || null;

  // /start <capture-token>: the deep link from the foreman page binds this chat to a project.
  const start = /^\/start(?:\s+(\S+))?/.exec(msg.text ?? "");
  if (start) {
    const [p] = start[1] ? await sql`select id, name from projects where capture_token = ${start[1]}` : [];
    if (!p) return say("👋 Open your foreman link from the office and tap <b>Use Telegram</b> to connect a job.");
    await sql`insert into telegram_chats (chat_id, project_id, foreman_name) values (${chat}, ${p.id}, ${name})
      on conflict (chat_id) do update set project_id = excluded.project_id, foreman_name = excluded.foreman_name, ticket_id = null, photo_ids = '{}', updated_at = now()`;
    return say(`✅ Connected to <b>${tgEsc(p.name)}</b>.\n\nDid extra work? Send a 🎙️ <b>voice note</b>: what you did, who worked, how long, and what materials. Add 📷 photos too.`);
  }

  const [c] = await sql`select tc.*, p.capture_token from telegram_chats tc join projects p on p.id = tc.project_id where tc.chat_id = ${chat}`;
  if (!c) return say("👋 Open your foreman link from the office and tap <b>Use Telegram</b> to connect a job.");

  if (msg.photo?.length) {
    const bytes = await tgFile(msg.photo.at(-1).file_id); // largest size
    const [m] = await sql`insert into media (kind, mime, bytes) values ('photo', 'image/jpeg', ${bytes}) returning id`;
    await sql`update telegram_chats set photo_ids = array_append(photo_ids, ${m.id}::uuid), updated_at = now() where chat_id = ${chat}`;
    if (!msg.caption) return say("📷 Got it. Now send a voice note about the work.");
    msg.text = msg.caption; // a photo with a caption counts as a typed note
  }

  const voice = msg.voice ?? msg.audio;
  if (!voice && !msg.text) return say("Send a voice note 🎙️ (or type it out).");
  if (voice?.duration > 300) return say("That one's over 5 minutes. Keep it short: what, who, how long, materials.");

  // An open question on the last tag? This message is the answer.
  const [open] = c.ticket_id ? await sql`select id from tickets where id = ${c.ticket_id} and status = 'needs_info'` : [];
  await tg("sendChatAction", { chat_id: chat, action: "typing" }).catch(() => {});

  let out;
  if (open) {
    if (voice) {
      const [a] = await sql`insert into media (ticket_id, kind, mime, bytes) values (${open.id}, 'audio', 'audio/ogg', ${await tgFile(voice.file_id)}) returning id`;
      out = await processTicket(open.id, a.id, true);
    } else {
      await sql`update tickets set transcript = coalesce(transcript, '') || ${`\n[Follow-up answer] ${msg.text}`} where id = ${open.id}`;
      out = await processTicket(open.id, undefined, true);
    }
  } else {
    if (!(await captureAllowed(c.project_id))) return say("Too many tags from this job in the last hour. Try again later.");
    const [t] = await sql`insert into tickets (project_id, foreman_name, telegram_chat_id, transcript)
      values (${c.project_id}, ${c.foreman_name}, ${chat}, ${voice ? null : msg.text!}) returning id`;
    await sql`update media set ticket_id = ${t.id} where id = any(${c.photo_ids}::uuid[]) and ticket_id is null`;
    await sql`update telegram_chats set ticket_id = ${t.id}, photo_ids = '{}', updated_at = now() where chat_id = ${chat}`;
    let audioId: string | undefined;
    if (voice) [{ id: audioId }] = await sql`insert into media (ticket_id, kind, mime, bytes) values (${t.id}, 'audio', 'audio/ogg', ${await tgFile(voice.file_id)}) returning id`;
    await logEvent(t.id, "captured", { via: "telegram", photos: c.photo_ids.length });
    out = await processTicket(t.id, audioId);
  }

  if (out.status === "failed") return say("Saved ✓ I couldn't read this one, so the office will finish it.");
  const b = await loadTicketBundle(out.id);
  const lines = b!.lines.map((l) => `• ${tgEsc(plainLine(l))}`).join("\n");
  const head = `🏷️ <b>Tag #${out.number}</b>\n${tgEsc(out.extraction?.summary ?? "")}\n\n${lines}\n\n<b>${usd(b!.totals.total_cents)}</b>`;
  if (out.status === "needs_info") return say(`${head}\n\n❓ <b>${tgEsc(out.question)}</b>\nReply with a voice note or text.`);
  await say(`${head}\n\nHand your phone to the GC super to sign 👇`, {
    reply_markup: { inline_keyboard: [[{ text: "✍️ Get it signed", url: `${appUrl()}/c/${c.capture_token}?t=${out.id}` }]] },
  });
}
