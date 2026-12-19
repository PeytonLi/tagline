import Link from "next/link";
import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { loadTicketBundle } from "@/lib/cor";
import { usd } from "@/lib/pricing";
import Editor from "./editor";

export const dynamic = "force-dynamic";

const ts = (d: Date | string) => new Date(d).toLocaleString("en-US", { dateStyle: "medium", timeStyle: "short" });

export default async function TicketPage(props: PageProps<"/office/t/[id]">) {
  const { id } = await props.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const b = await loadTicketBundle(id);
  if (!b) notFound();
  const { t, rates } = b;
  const [media, calls, events, emails, [cor]] = await Promise.all([
    sql`select id, kind, caption from media where ticket_id = ${id} and kind in ('audio','photo','signature') order by created_at`,
    sql`select step, provider, requested_model, served_model, latency_ms, input_tokens, output_tokens, cost_usd::float8, ok, error from ai_calls where ticket_id = ${id} order by id`,
    sql`select type, payload, created_at from events where ticket_id = ${id} order by id`,
    sql`select to_email, subject, status, created_at from emails where ticket_id = ${id} order by id`,
    sql`select number, gc_token, pdf_sha256, sent_at, next_followup_at, followup_count, decision, decided_by, decided_at, decided_ip, dispute_reason from cors where ticket_id = ${id}`,
  ]);
  const aiCost = calls.reduce((s, c) => s + (c.cost_usd ?? 0), 0);
  const x = t.extraction ?? {};
  const locked = ["sent", "approved", "disputed"].includes(t.status);

  return (
    <main className="mx-auto w-full max-w-6xl space-y-6 px-6 py-8">
      <Link href="/office" className="text-sm text-stone-500 underline">
        ← All change orders
      </Link>
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-orange-600">
            {cor?.number ?? `T&M tag #${t.number}`} · {t.project_name}
          </p>
          <h1 className="max-w-3xl text-2xl font-bold">{x.summary ?? "Processing…"}</h1>
          <p className="text-sm text-stone-500">
            {t.foreman_name ?? "Foreman"} · {ts(t.created_at)}
            {x.location && ` · ${x.location}`}
            {x.authorized_by && ` · authorized by ${x.authorized_by}`}
          </p>
        </div>
        {cor && (
          <div className="rounded-xl border border-stone-200 bg-white p-4 text-sm">
            <p className="font-semibold">
              {cor.decision ? `${cor.decision === "approved" ? "✅ Approved" : "⚠️ Disputed"} by ${cor.decided_by}` : `Sent ${ts(cor.sent_at)}`}
            </p>
            {cor.decision ? (
              <p className="text-stone-500">
                {ts(cor.decided_at)} · IP {cor.decided_ip}
                {cor.dispute_reason && <span className="block text-red-700">“{cor.dispute_reason}”</span>}
              </p>
            ) : (
              <p className="text-stone-500">
                {cor.followup_count} reminder(s) · next {cor.next_followup_at ? ts(cor.next_followup_at) : "escalated to you"}
              </p>
            )}
            <p className="mt-1 font-mono text-xs text-stone-400">PDF sha256 {cor.pdf_sha256.slice(0, 16)}…</p>
            <a href={`/gc/${cor.gc_token}`} target="_blank" className="text-orange-700 underline">
              GC approval page ↗
            </a>
          </div>
        )}
      </header>

      {t.status === "failed" && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-800">AI pipeline failed: {t.error}. The audio and photos are saved; retry or enter lines by hand.</p>}
      {t.question && t.status === "needs_info" && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900">Asked the foreman: “{t.question}”</p>}

      <Editor
        key={String(t.updated_at)}
        id={id}
        locked={locked}
        initial={t.lines}
        rates={rates}
        company={{ material_markup_pct: t.material_markup_pct, overhead_profit_pct: t.overhead_profit_pct }}
        sent={!!cor && !cor.decision}
      />

      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="font-semibold">Field evidence</h2>
          {media
            .filter((m) => m.kind === "audio")
            .map((m) => (
              <audio key={m.id} controls src={`/api/media/${m.id}`} className="w-full" />
            ))}
          <p className="whitespace-pre-wrap rounded-lg bg-stone-50 p-3 text-sm italic">{t.transcript ?? "No transcript yet."}</p>
          <div className="grid grid-cols-2 gap-2">
            {media
              .filter((m) => m.kind !== "audio")
              .map((m) => (
                <figure key={m.id} className="text-xs text-stone-500">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/media/${m.id}`} alt={m.caption ?? m.kind} className="rounded-lg border border-stone-200" />
                  <figcaption>{m.kind === "signature" ? `Signed by ${t.signed_by}, ${ts(t.signed_at)}` : m.caption}</figcaption>
                </figure>
              ))}
          </div>
        </section>

        <section className="space-y-4 rounded-xl border border-stone-200 bg-white p-4">
          <h2 className="font-semibold">
            AI calls <span className="font-normal text-stone-400">· ${aiCost.toFixed(4)} total</span>
          </h2>
          <table className="w-full text-xs">
            <thead className="text-left text-stone-400">
              <tr>
                <th>Step</th>
                <th>Requested → served</th>
                <th className="text-right">ms</th>
                <th className="text-right">$</th>
              </tr>
            </thead>
            <tbody className="font-mono">
              {calls.map((c, i) => (
                <tr key={i} className={c.ok ? "" : "text-red-600"} title={c.error ?? ""}>
                  <td>{c.step}</td>
                  <td>
                    {c.requested_model} → {c.served_model ?? "error"}
                  </td>
                  <td className="text-right">{c.latency_ms}</td>
                  <td className="text-right">{c.cost_usd?.toFixed(4) ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>

          <h2 className="font-semibold">Emails to GC</h2>
          {emails.length === 0 && <p className="text-sm text-stone-400">None yet.</p>}
          <ul className="space-y-1 text-sm">
            {emails.map((e, i) => (
              <li key={i}>
                <span className="text-stone-400">{ts(e.created_at)}</span> {e.subject} <span className="text-xs text-stone-400">({e.status} → {e.to_email})</span>
              </li>
            ))}
          </ul>

          <h2 className="font-semibold">Audit trail</h2>
          <ul className="space-y-1 font-mono text-xs text-stone-600">
            {events.map((e, i) => (
              <li key={i}>
                {ts(e.created_at)} {e.type}
                {e.payload?.total_cents ? ` ${usd(e.payload.total_cents)}` : ""}
                {e.payload?.by ? ` by ${e.payload.by}` : ""}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </main>
  );
}
