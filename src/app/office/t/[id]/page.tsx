import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { loadTicketBundle } from "@/lib/cor";
import { STATUS, when } from "@/lib/status";
import { CopyLink } from "../../ui";
import Editor from "./editor";

export const dynamic = "force-dynamic";

const EVENT: Record<string, string> = {
  captured: "Foreman sent the tag",
  transcribed: "Voice note transcribed",
  answer_transcribed: "Foreman answered the question",
  question_asked: "Asked the foreman a question",
  extracted: "Line items written up",
  extracted_kept_edits: "Re-read the note, kept the office's edits",
  revising: "Office started a revision",
  pipeline_failed: "AI step failed",
  tag_signed: "GC super signed the tag",
  lines_edited: "Office edited the lines",
  cor_sent: "Change order sent to GC",
  followup_sent: "Reminder sent to GC",
  escalated: "Last reminder sent, call the GC",
  gc_approved: "GC approved",
  gc_disputed: "GC disputed",
};

export default async function TicketPage(props: PageProps<"/office/t/[id]">) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await loadTicketBundle(id);
  if (!b) notFound();
  const { t, rates } = b;
  const [media, calls, events, emails, [cor]] = await Promise.all([
    sql`select id, kind, caption from media where ticket_id = ${id} and kind in ('audio','photo','signature') order by created_at`,
    sql`select step, requested_model, served_model, latency_ms, cost_usd::float8, ok, error from ai_calls where ticket_id = ${id} order by id`,
    sql`select type, payload, created_at from events where ticket_id = ${id} order by id`,
    sql`select to_email, subject, status, created_at from emails where ticket_id = ${id} order by id`,
    sql`select number, gc_token, pdf_media_id, pdf_sha256, sent_at, next_followup_at, followup_count, decision, decided_by, decided_at, decided_ip, dispute_reason from cors where ticket_id = ${id} and superseded_at is null`,
  ]);
  const x = t.extraction ?? {};
  const st = STATUS[t.status];
  const photos = media.filter((m) => m.kind === "photo");
  const sig = media.find((m) => m.kind === "signature");
  const aiCost = calls.reduce((s, c) => s + (c.cost_usd ?? 0), 0);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-5 py-6">
      <Link href="/office" className="text-sm font-semibold text-ink-soft hover:text-ink">
        ← Back
      </Link>

      <header className="rise space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className={`pill ${st.cls}`}>{st.label}</span>
          <span className="text-sm text-ink-faint">
            {cor?.number ?? `Tag #${t.number}`} · {t.project_name}
          </span>
        </div>
        <h1 className="font-display text-3xl leading-tight font-extrabold">{x.summary ?? "Processing…"}</h1>
        <p className="text-ink-soft">
          {t.foreman_name ?? "Foreman"} · {when(t.created_at)}
          {x.authorized_by && ` · asked by ${x.authorized_by}`}
        </p>
      </header>

      {t.status === "failed" && (
        <p className="rounded-2xl bg-stop-soft p-4 text-stop">The AI couldn&apos;t read this one. Listen to the note below and add the lines yourself, or try again.</p>
      )}
      {t.status === "needs_info" && t.question && (
        <p className="rounded-2xl bg-warn-soft p-4">
          <b>Waiting on the foreman:</b> “{t.question}” You can also fill it in yourself below.
        </p>
      )}
      {cor?.decision === "approved" && (
        <p className="pop rounded-2xl bg-go-soft p-4 font-semibold text-go">
          ✓ Approved by {cor.decided_by} on {when(cor.decided_at)}
        </p>
      )}
      {cor?.decision === "disputed" && (
        <div className="rounded-2xl bg-stop-soft p-4 text-stop">
          <p className="font-semibold">
            {t.status === "disputed" ? "Disputed" : "Revising: disputed"} by {cor.decided_by} on {when(cor.decided_at)}
          </p>
          <p className="mt-1">“{cor.dispute_reason}”</p>
        </div>
      )}
      {cor && !cor.decision && (
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <p>
            Sent {when(cor.sent_at)}.{" "}
            {cor.next_followup_at ? (
              <span className="text-ink-soft">Next reminder {when(cor.next_followup_at)}.</span>
            ) : (
              <b className="text-stop">No answer after 3 reminders. Give the GC a call.</b>
            )}
          </p>
          <CopyLink path={`/gc/${cor.gc_token}`} label="Copy GC link" />
        </div>
      )}

      <Editor
        key={String(t.updated_at)}
        id={id}
        status={t.status}
        initial={t.lines}
        rates={rates}
        company={{ material_markup_pct: t.material_markup_pct, overhead_profit_pct: t.overhead_profit_pct }}
        gcName={t.gc_name}
        pdfId={cor?.pdf_media_id ?? null}
        edited={t.office_edited}
        revising={cor?.decision === "disputed" && t.status === "ready" ? { note: t.gc_note ?? "", gcPerson: cor.decided_by } : null}
      />

      <section className="card space-y-4 p-5">
        <h2 className="font-display text-lg font-bold">From the field</h2>
        {media
          .filter((m) => m.kind === "audio")
          .map((m) => (
            <audio key={m.id} controls src={`/api/media/${m.id}`} className="w-full" />
          ))}
        {photos.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {photos.map((m) => (
              <a key={m.id} href={`/api/media/${m.id}`} target="_blank" title={m.caption ?? ""}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/media/${m.id}`} alt={m.caption ?? "Jobsite photo"} className="aspect-square w-full rounded-2xl object-cover" />
              </a>
            ))}
          </div>
        )}
        <p className="flex items-center gap-3 text-sm">
          {sig ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/media/${sig.id}`} alt="Signature" className="h-10 rounded border border-line bg-white" />
              <span>
                Signed by <b>{t.signed_by}</b>, {when(t.signed_at)}
              </span>
            </>
          ) : (
            <span className="text-ink-faint">Not signed in the field</span>
          )}
        </p>
        <details className="more border-t border-line">
          <summary>What the foreman said</summary>
          <p className="pb-3 whitespace-pre-wrap text-ink-soft italic">{t.transcript ?? "No transcript."}</p>
        </details>
      </section>

      <details className="more card px-5">
        <summary>History</summary>
        <ol className="space-y-2 border-l-2 border-line pb-4 pl-4">
          {events.map((e, i) => (
            <li key={i} className="text-sm">
              <span className="text-ink-faint">{when(e.created_at)}</span> · {EVENT[e.type] ?? e.type}
              {e.payload?.by ? ` (${e.payload.by})` : ""}
            </li>
          ))}
        </ol>
        {emails.length > 0 && (
          <div className="space-y-1 pb-4 text-sm">
            <p className="font-semibold">Emails</p>
            {emails.map((e, i) => (
              <p key={i} className="text-ink-soft">
                {when(e.created_at)} · {e.subject} → {e.to_email} {e.status !== "sent" && <span className="text-warn">({e.status})</span>}
              </p>
            ))}
          </div>
        )}
        {cor && <p className="pb-4 font-mono text-xs text-ink-faint">PDF fingerprint {cor.pdf_sha256}</p>}
      </details>

      <details className="more card px-5">
        <summary>AI details · ${aiCost.toFixed(4)}</summary>
        <table className="mb-4 w-full text-left text-xs">
          <thead className="text-ink-faint">
            <tr>
              <th className="py-1">Step</th>
              <th>Model (Fireworks Nexus)</th>
              <th className="text-right">Time</th>
              <th className="text-right">Cost</th>
            </tr>
          </thead>
          <tbody className="font-mono">
            {calls.map((c, i) => (
              <tr key={i} className={c.ok ? "" : "text-stop"} title={c.error ?? ""}>
                <td className="py-1">{c.step}</td>
                <td>
                  {c.requested_model} → {c.served_model ?? "failed"}
                </td>
                <td className="text-right">{(c.latency_ms / 1000).toFixed(1)}s</td>
                <td className="text-right">{c.cost_usd ? `$${c.cost_usd.toFixed(4)}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </main>
  );
}
