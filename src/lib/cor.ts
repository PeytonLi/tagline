import { createHash } from "node:crypto";
import { sql, logEvent } from "./db";
import { sendEmail } from "./email";
import { renderCorPdf } from "./pdf";
import { loadRates } from "./pipeline";
import { priceTicket, usd, type Line } from "./pricing";

const appUrl = () => process.env.APP_URL || process.env.RENDER_EXTERNAL_URL || "http://localhost:3000";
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

const emailShell = (body: string) =>
  `<div style="font-family:Arial,sans-serif;max-width:560px;color:#1c1917;line-height:1.5">${body}<p style="color:#a8a29e;font-size:12px;margin-top:28px">Sent with Tagline · change orders priced and documented the same day</p></div>`;
const button = (href: string, label: string) =>
  `<a href="${href}" style="display:inline-block;background:#ea580c;color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;font-weight:bold">${label}</a>`;

export async function sendCor(ticketId: string) {
  const b = await loadTicketBundle(ticketId);
  if (!b) throw new Error("ticket not found");
  const { t, totals, lines } = b;
  if (totals.unpriced > 0) throw new Error(`${totals.unpriced} line(s) still need a price`);
  if (lines.length === 0) throw new Error("no line items");
  const [existing] = await sql`select id from cors where ticket_id = ${ticketId}`;
  if (existing) throw new Error("already sent");

  const number = `COR-${String(t.number).padStart(3, "0")}`;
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
  const [cor] = await sql`insert into cors (ticket_id, number, totals, pdf_media_id, pdf_sha256, next_followup_at)
    values (${ticketId}, ${number}, ${sql.json(totals as never)}, ${m.id}, ${sha}, now() + ${`${REMINDER_DAYS[0]} days`}::interval) returning *`;
  await sql`update tickets set status = 'sent', updated_at = now() where id = ${ticketId}`;

  const link = `${appUrl()}/gc/${cor.gc_token}`;
  const status = await sendEmail({
    ticketId,
    to: t.gc_pm_email,
    subject: `${number}: ${t.project_name} (${usd(totals.total_cents)})`,
    html: emailShell(
      `<p>Hi ${t.gc_pm_name ?? "there"},</p>
       <p>${t.company_name} submitted <b>${number}</b> for <b>${t.project_name}</b>: ${x.summary ?? ""}</p>
       <p style="font-size:22px;font-weight:bold;margin:16px 0">${usd(totals.total_cents)}</p>
       <p>Itemized pricing from the contract rate sheet, the field T&M tag${t.signed_by ? ` signed by ${t.signed_by}` : ""}, the foreman's notes and photos are attached and on the page below.</p>
       <p>${button(link, "Review & approve")}</p><p style="font-size:13px">No account needed. You can approve or dispute in one click.</p>`,
    ),
    pdf: { filename: `${number}.pdf`, content: pdf },
  });
  await logEvent(ticketId, "cor_sent", { number, total_cents: totals.total_cents, email: status, sha256: sha });
  return { ...cor, link, emailStatus: status };
}

/** Send due reminders. Called by pg_cron (or the demo "skip ahead" button). */
export async function runFollowups() {
  const due = await sql`select c.*, t.id as tid, p.name as project_name, p.gc_pm_name, p.gc_pm_email, co.name as company_name
    from cors c join tickets t on t.id = c.ticket_id join projects p on p.id = t.project_id join companies co on co.id = p.company_id
    where c.decision is null and c.next_followup_at is not null and c.next_followup_at <= now()`;
  for (const c of due) {
    const n = c.followup_count + 1;
    const ageDays = Math.round((Date.now() - new Date(c.sent_at).getTime()) / 86_400_000);
    await sendEmail({
      ticketId: c.tid,
      to: c.gc_pm_email,
      subject: `Reminder ${n}: ${c.number} awaiting approval (${usd(c.totals.total_cents)})`,
      html: emailShell(
        `<p>Hi ${c.gc_pm_name ?? "there"},</p><p>${c.company_name}'s <b>${c.number}</b> for ${c.project_name} has been waiting <b>${ageDays} days</b>.
         The work is complete and documented with a signed field tag and photos.</p><p>${button(`${appUrl()}/gc/${c.gc_token}`, "Review & approve")}</p>`,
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
    next_followup_at = next_followup_at - ${`${days} days`}::interval where ticket_id = ${ticketId}`;
  return runFollowups();
}

export async function decide(token: string, d: { decision: "approved" | "disputed"; name: string; reason?: string; ip: string }) {
  const [c] = await sql`select * from cors where gc_token = ${token}`;
  if (!c) throw new Error("not found");
  if (c.decision) return c; // decisions are final
  const [u] = await sql`update cors set decision = ${d.decision}, decided_by = ${d.name}, decided_at = now(), decided_ip = ${d.ip},
    dispute_reason = ${d.reason ?? null}, next_followup_at = null where id = ${c.id} and decision is null returning *`;
  await sql`update tickets set status = ${d.decision}, updated_at = now() where id = ${c.ticket_id}`;
  await logEvent(c.ticket_id, `gc_${d.decision}`, { by: d.name, reason: d.reason, pdf_sha256: c.pdf_sha256 });
  return u ?? c;
}
