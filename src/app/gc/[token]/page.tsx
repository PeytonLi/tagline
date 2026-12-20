import { notFound, redirect } from "next/navigation";
import { sql } from "@/lib/db";
import { plainLine, usd, type PricedLine, type Totals } from "@/lib/pricing";
import { loadTicketBundle } from "@/lib/cor";
import Decide from "./decide";

export const dynamic = "force-dynamic";

export default async function GcPage(props: PageProps<"/gc/[token]">) {
  const { token } = await props.params;
  const [c] = await sql`select * from cors where gc_token = ${token}`;
  if (!c) notFound();
  if (c.superseded_at) {
    // An old link from before a revision: send the GC to the current version.
    const [live] = await sql`select gc_token from cors where ticket_id = ${c.ticket_id} and superseded_at is null`;
    if (live) redirect(`/gc/${live.gc_token}`);
  }
  const b = await loadTicketBundle(c.ticket_id);
  if (!b) notFound();
  const { t } = b;
  const totals = c.totals as Totals; // exactly what was sent
  const lines = b.lines as PricedLine[];
  const photos = await sql`select caption from media where ticket_id = ${c.ticket_id} and kind = 'photo'`;
  const x = t.extraction ?? {};

  return (
    <main className="mx-auto w-full max-w-xl space-y-5 px-5 py-8">
      <header className="rise space-y-1">
        <p className="font-display text-xs font-bold tracking-[0.2em] text-safety uppercase">
          Change order · {t.company_name}
        </p>
        <h1 className="font-display text-3xl leading-tight font-extrabold">{x.summary}</h1>
        <p className="text-ink-soft">
          {t.project_name} · {c.number}
        </p>
      </header>

      {c.revision > 0 && t.gc_note && (
        <section className="rise rounded-2xl bg-safety-soft p-4">
          <p className="text-xs font-bold tracking-widest text-safety-dark uppercase">Revised after your comments</p>
          <p className="mt-1 whitespace-pre-wrap">{t.gc_note}</p>
        </section>
      )}

      <section className="card rise rise-2 p-6 text-center">
        <p className="text-sm font-semibold text-ink-soft">Amount</p>
        <p className="font-display text-5xl font-extrabold tabular-nums">{usd(totals.total_cents)}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2 text-sm">
          {t.signed_by && <span className="pill bg-go-soft text-go">✓ Signed in the field by {t.signed_by}</span>}
          {photos.length > 0 && <span className="pill bg-line text-ink">📷 {photos.length} photo{photos.length > 1 ? "s" : ""}</span>}
          {x.authorized_by && <span className="pill bg-line text-ink">Asked by {x.authorized_by}</span>}
        </div>
      </section>

      <div className="rise rise-3">
        <Decide token={token} initial={c.decision ? { decision: c.decision, by: c.decided_by, at: c.decided_at } : null} />
      </div>

      <details className="more card px-5">
        <summary>See the breakdown</summary>
        <ul className="divide-y divide-line pb-2">
          {lines.map((l) => (
            <li key={l.id} className="flex justify-between gap-4 py-2.5">
              <div className="min-w-0">
                <p>{plainLine(l)}</p>
                <p className="truncate text-xs text-ink-faint italic">“{l.source_quote}”</p>
              </div>
              <span className="shrink-0 tabular-nums">{usd(l.total_cents)}</span>
            </li>
          ))}
          <li className="flex justify-between py-2.5 text-sm text-ink-soft">
            <span>Markup, overhead & profit</span>
            <span className="tabular-nums">{usd(totals.markup_cents + totals.overhead_profit_cents)}</span>
          </li>
        </ul>
        <a href={`/api/gc/${token}/pdf`} target="_blank" className="btn-quiet mb-4 w-full">
          Open full PDF with photos
        </a>
      </details>

      <p className="text-center text-xs text-ink-faint">Sent with Tagline · no account needed</p>
    </main>
  );
}
