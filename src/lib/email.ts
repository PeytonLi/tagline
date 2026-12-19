import { sql } from "./db";

/**
 * Send via Resend when RESEND_API_KEY is set; otherwise record in the in-app outbox.
 * Either way the email is stored, so the dashboard shows exactly what the GC received.
 */
export async function sendEmail(m: { ticketId: string; to: string; subject: string; html: string; pdf?: { filename: string; content: Buffer } }) {
  let status = "outbox";
  let providerId: string | null = null;
  if (process.env.RESEND_API_KEY) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: process.env.EMAIL_FROM || "Tagline <onboarding@resend.dev>",
          to: [m.to],
          subject: m.subject,
          html: m.html,
          attachments: m.pdf ? [{ filename: m.pdf.filename, content: m.pdf.content.toString("base64") }] : undefined,
        }),
      });
      const j = await res.json();
      status = res.ok ? "sent" : `failed: ${JSON.stringify(j).slice(0, 200)}`;
      providerId = j.id ?? null;
    } catch (e) {
      status = `failed: ${String(e).slice(0, 200)}`;
    }
  }
  await sql`insert into emails (ticket_id, to_email, subject, html, provider_id, status) values (${m.ticketId}, ${m.to}, ${m.subject}, ${m.html}, ${providerId}, ${status})`;
  return status;
}
