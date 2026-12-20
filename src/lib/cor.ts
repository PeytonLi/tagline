import { createHash } from "node:crypto";
import { chat } from "./ai";
import { sql, logEvent } from "./db";
import { sendEmail } from "./email";
import { renderCorPdf } from "./pdf";
import { loadRates } from "./pipeline";
import { plainLine, priceTicket, usd, type Line } from "./pricing";
import { tgNotify } from "./telegram";

export const appUrl = () => process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
// Reminders go out 3, 7 and 14 days after sending, then the COR is escalated to the office.
const REMINDER_DAYS = [3, 7, 14];

export async function loadTicketBundle(ticketId: string) {
  const [t] = await sql`select t.*, p.name as project_name, p.gc_name, p.gc_pm_name, p.gc_pm_email, p.contract_no, p.company_id,
      c.name as company_name, c.material_markup_pct::float8, c.overhead_profit_pct::float8
    from tickets t join projects p on p.id = t.project_id join companies c on c.id = p.company_id where t.id = ${ticketId}`;
  if (!t) return null;
  const rates = await loadRates(t.company_id);
  const priced = priceTicket(t.lines as Line[], rates, t as unknown as { material_markup_pct: number; overhead_profit_pct: number });
  return { t, rates, ...priced };
}

/** Escape anything user- or model-written before it goes into email HTML. */
export const esc = (s: unknown) => String(s ?? "").replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const emailShell = (body: string) =>
  `<div style="font-family:Helvetica,Arial,sans-serif;max-width:520px;color:#1d1a16;line-height:1.5;font-size:16px">${body}<p style="color:#9a9184;font-size:12px;margin-top:28px">Sent with Tagline</p></div>`;
const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#ff5a1f;color:#fff;padding:14px 24px;border-radius:14px;text-decoration:none;font-weight:bold;font-size:17px">${label}</a>`;
const amount = (cents: number) => `<p style="font-size:34px;font-weight:800;margin:8px 0 20px">${usd(cents)}</p>`;

export async function sendCor(ticketId: string) {
  const b = await loadTicketBundle(ticketId);
  if (!b) throw new Error("ticket not found");
  const { t, totals, lines } = b;
  if (totals.unpriced > 0) throw new Error(`${totals.unpriced} line(s) still need a price`);
  if (lines.length === 0) throw new Error("no line items");
  // A disputed COR can be revised and resent; anything else is final once sent.
  const [prev] = await sql`select id, revision, decision from cors where ticket_id = ${ticketId} and superseded_at is null`;
  if (prev && prev.decision !== "disputed") throw new Error("already sent");
  const revision = prev ? prev.revision + 1 : 0;
  const number = `COR-${String(t.number).padStart(3, "0")}${revision ? ` Rev ${revision}` : ""}`;
  const note = revision ? (t.gc_note as string | null) : null;
  const photos = await sql`select mime, encode(bytes,'base64') b64, caption from media where ticket_id = ${ticketId} and kind = 'photo' order by created_at`;
  const [sig] = t.signature_media_id ? await sql`select mime, encode(bytes,'base64') b64 from media where id = ${t.signature_media_id}` : [];
  const x = t.extraction ?? {};
  const pdf = await renderCorPdf({
    number,
    date: new Date().toLocaleDateString("en-US", { dateStyle: "long" }),
    company: t.company_name,
    project: t.project_name,
    contractNo: t.contract_no,
    gc: t.gc_name,
    gcPm: t.gc_pm_name,
    foreman: t.foreman_name,
    summary: x.summary ?? "",
    note,
    location: x.location ?? null,
    authorizedBy: x.authorized_by ?? null,
    lines,
    totals,
    markupPct: t.material_markup_pct,
    opPct: t.overhead_profit_pct,
    transcript: t.transcript ?? "",
    signedBy: t.signed_by,
    signedAt: t.signed_at ? new Date(t.signed_at).toLocaleString("en-US") : null,
    signature: sig ? `data:${sig.mime};base64,${sig.b64}` : null,
    photos: photos.map((p) => ({ dataUrl: `data:${p.mime};base64,${p.b64}`, caption: p.caption })),
  });
  const sha = createHash("sha256").update(pdf).digest("hex");
  const [m] = await sql`insert into media (ticket_id, kind, mime, bytes) values (${ticketId}, 'pdf', 'application/pdf', ${pdf}) returning id`;
  if (prev) await sql`update cors set superseded_at = now() where id = ${prev.id}`;
  const [cor] = await sql`insert into cors (ticket_id, number, revision, totals, pdf_media_id, pdf_sha256, next_followup_at)
    values (${ticketId}, ${number}, ${revision}, ${sql.json(totals as never)}, ${m.id}, ${sha}, now() + ${`${REMINDER_DAYS[0]} days`}::interval) returning *`;
  await sql`update tickets set status = 'sent', updated_at = now() where id = ${ticketId}`;

  const link = `${appUrl()}/gc/${cor.gc_token}`;
  const status = await sendEmail({
    ticketId,
    to: t.gc_pm_email,
    subject: `${revision ? "Revised " : ""}${number}: ${t.project_name} (${usd(totals.total_cents)})`,
    html: emailShell(
      `<p>Hi ${esc(t.gc_pm_name ?? "there")},</p>
       <p>${esc(t.company_name)} ${revision ? "revised the" : "sent a"} change order for <b>${esc(t.project_name)}</b>: ${esc(x.summary)}</p>
       ${note ? `<p style="background:#f5efe3;padding:12px;border-radius:8px;white-space:pre-wrap">${esc(note)}</p>` : ""}
       ${amount(totals.total_cents)}
       <p>${button(link, "Review & approve")}</p>
       <p style="font-size:14px;color:#5c554b">${t.signed_by ? `Signed in the field by ${esc(t.signed_by)}. ` : ""}PDF with photos attached. No account needed.</p>`,
    ),
    pdf: { filename: `${number}.pdf`, content: pdf },
  });
  await logEvent(ticketId, "cor_sent", { number, revision, total_cents: totals.total_cents, email: status, sha256: sha });
  if (t.telegram_chat_id) await tgNotify(t.telegram_chat_id, `📤 The office sent <b>${number}</b> to ${t.gc_name}: <b>${usd(totals.total_cents)}</b>. I'll tell you when they answer.`);
  return { ...cor, link, emailStatus: status };
}

/** Send due reminders. Called by pg_cron (or the demo "skip ahead" button). */
export async function runFollowups() {
  const due = await sql`select c.*, t.id as tid, p.name as project_name, p.gc_pm_name, p.gc_pm_email, co.name as company_name
    from cors c join tickets t on t.id = c.ticket_id join projects p on p.id = t.project_id join companies co on co.id = p.company_id
    where c.decision is null and c.superseded_at is null and c.next_followup_at is not null and c.next_followup_at <= now()`;
  for (const c of due) {
    const n = c.followup_count + 1;
    const ageDays = Math.round((Date.now() - new Date(c.sent_at).getTime()) / 86_400_000);
    await sendEmail({
      ticketId: c.tid,
      to: c.gc_pm_email,
      subject: `Reminder ${n}: ${c.number} awaiting approval (${usd(c.totals.total_cents)})`,
      html: emailShell(
        `<p>Hi ${esc(c.gc_pm_name ?? "there")},</p><p>Friendly reminder: ${esc(c.company_name)}'s change order for ${esc(c.project_name)} has been waiting <b>${ageDays} days</b>.</p>
         ${amount(c.totals.total_cents)}<p>${button(`${appUrl()}/gc/${c.gc_token}`, "Review & approve")}</p>`,
      ),
    });
    const next = REMINDER_DAYS[n];
    await sql`update cors set followup_count = ${n},
      next_followup_at = ${next ? sql`sent_at + ${`${next} days`}::interval` : null} where id = ${c.id}`;
    await logEvent(c.tid, next ? "followup_sent" : "escalated", { reminder: n, age_days: ageDays });
  }
  return due.length;
}

/** Demo control: pretend `days` have passed for one COR, then run follow-ups. */
export async function skipAhead(ticketId: string, days: number) {
  await sql`update cors set sent_at = sent_at - ${`${days} days`}::interval,
    next_followup_at = next_followup_at - ${`${days} days`}::interval where ticket_id = ${ticketId} and superseded_at is null`;
  return runFollowups();
}

export async function decide(token: string, d: { decision: "approved" | "disputed"; name: string; reason?: string; ip: string }) {
  const [c] = await sql`select * from cors where gc_token = ${token}`;
  if (!c) throw new Error("not found");
  if (c.decision || c.superseded_at) return c; // decisions are final; old revisions can't be acted on
  const [u] = await sql`update cors set decision = ${d.decision}, decided_by = ${d.name}, decided_at = now(), decided_ip = ${d.ip},
    dispute_reason = ${d.reason ?? null}, next_followup_at = null where id = ${c.id} and decision is null returning *`;
  await sql`update tickets set status = ${d.decision}, updated_at = now() where id = ${c.ticket_id}`;
  await logEvent(c.ticket_id, `gc_${d.decision}`, { by: d.name, reason: d.reason, pdf_sha256: c.pdf_sha256 });
  const [co] = await sql`select co.office_email, t.telegram_chat_id from tickets t join projects p on p.id = t.project_id join companies co on co.id = p.company_id where t.id = ${c.ticket_id}`;
  if (u && co?.office_email) {
    const ok = d.decision === "approved";
    await sendEmail({
      ticketId: c.ticket_id,
      to: co.office_email,
      subject: `${ok ? "✓ Approved" : "Disputed"}: ${c.number} (${usd(c.totals.total_cents)})`,
      html: emailShell(
        `<p><b>${esc(d.name)}</b> ${ok ? "approved" : "disputed"} <b>${c.number}</b>.</p>${amount(c.totals.total_cents)}
         ${d.reason ? `<p style="background:#fbe1de;padding:12px;border-radius:8px">“${esc(d.reason)}”</p>` : ""}
         <p>${button(`${appUrl()}/office/t/${c.ticket_id}`, "Open in Tagline")}</p>`,
      ),
    });
  }
  if (u && co?.telegram_chat_id)
    await tgNotify(co.telegram_chat_id, d.decision === "approved"
      ? `✅ ${c.number} approved by ${d.name}: ${usd(c.totals.total_cents)}. Nice work.`
      : `⚠️ ${c.number} was disputed by ${d.name}. The office is on it.`);
  return u ?? c;
}

/**
 * Start a revision after a GC dispute: unlock the lines and have the AI draft a reply to the GC
 * from the evidence on file (signature, photos, the foreman's own words). The office edits and resends.
 */
export async function reviseCor(ticketId: string) {
  const b = await loadTicketBundle(ticketId);
  const [c] = await sql`select number, decided_by, dispute_reason from cors where ticket_id = ${ticketId} and superseded_at is null and decision = 'disputed'`;
  if (!b || !c) throw new Error("only a disputed change order can be revised");
  const { t, lines } = b;
  const photos = await sql`select caption from media where ticket_id = ${ticketId} and kind = 'photo' and caption is not null`;
  const evidence = [
    t.signed_by && `Signed on site by ${t.signed_by} (GC side) at ${new Date(t.signed_at).toLocaleString("en-US")}.`,
    t.extraction?.authorized_by && `Work was directed by ${t.extraction.authorized_by}.`,
    ...photos.map((p, i) => `Photo ${i + 1}: ${p.caption}`),
    `Foreman's field note: "${t.transcript}"`,
    `Billed lines: ${lines.map((l) => `${plainLine(l)} = ${usd(l.total_cents)}`).join("; ")}`,
  ].filter(Boolean).join("\n");
  let draft = "";
  try {
    ({ text: draft } = await chat({
      ticketId, step: "dispute-reply", maxTokens: 2000,
      messages: [{ role: "user", content: `You write for ${t.company_name}, an electrical subcontractor. ${c.decided_by} at ${t.gc_name} disputed ${c.number} with this reason:
"${c.dispute_reason}"

Evidence on file:
${evidence}

Write the note that goes to ${c.decided_by} with the revised change order. Max 80 words, plain text, polite and factual.
- If the evidence supports the billed work, say so and cite the specific evidence (signature, who directed it, the photos, the foreman's words).
- If the GC's point looks fair (e.g. a quantity or hours error), say the revised order corrects it.
No greeting and no sign-off. Reply with the note only.` }],
    }));
  } catch {
    draft = ""; // the office can write it themselves
  }
  await sql`update tickets set status = 'ready', gc_note = ${draft.trim() || null}, updated_at = now() where id = ${ticketId}`;
  await logEvent(ticketId, "revising", { reason: c.dispute_reason });
  return { ok: true };
}
