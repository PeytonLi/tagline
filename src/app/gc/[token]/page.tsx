import { notFound } from "next/navigation";
import { sql } from "@/lib/db";
import { rate, usd, type PricedLine, type Totals } from "@/lib/pricing";
import { loadTicketBundle } from "@/lib/cor";
import Decide from "./decide";

export const dynamic = "force-dynamic";

export default async function GcPage(props: PageProps<"/gc/[token]">) {
  const { token } = await props.params;
  const [c] = await sql`select * from cors where gc_token = ${token}`;
  if (!c) notFound();
  const b = await loadTicketBundle(c.ticket_id);
  if (!b) notFound();
  const { t } = b;
  // Show exactly what was sent (the frozen totals), not a re-price.
  const totals = c.totals as Totals;
  const lines = b.lines as PricedLine[];
  const [{ n: photos }] = await sql`select count(*)::int n from media where ticket_id = ${c.ticket_id} and kind = 'photo'`;
  const x = t.extraction ?? {};

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-5 py-8">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-orange-600">
          Change order request · {t.company_name}
        </p>
        <h1 className="text-2xl font-bold">
          {c.number}: {t.project_name}
        </h1>
        <p className="text-sm text-stone-500">
          To {t.gc_pm_name ?? t.gc_name}, {t.gc_name}
          {t.contract_no && ` · Subcontract ${t.contract_no}`} · submitted {new Date(c.sent_at).toLocaleDateString("en-US", { dateStyle: "long" })}
        </p>
      </header>

      <section className="space-y-2 rounded-xl border border-stone-200 bg-white p-4">
        <p>{x.summary}</p>
        <p className="text-sm text-stone-500">
          {x.location && `${x.location} · `}
          {x.authorized_by && `Directed by ${x.authorized_by} · `}
          {t.signed_by ? `T&M tag signed in the field by ${t.signed_by}` : "T&M tag not signed in the field"}
          {` · ${photos} photo(s)`}
        </p>
      </section>

      <section className="rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <tbody>
            {lines.map((l) => (
              <tr key={l.id} className="border-b border-stone-100 align-top">
                <td className="p-3">
                  {l.description}
                  <p className="text-xs text-stone-400">
                    {l.kind === "labor" ? `${l.qty} × (${l.hours_st} ST + ${l.hours_ot} OT hr) @ ${rate(l.rate_st)}/${rate(l.rate_ot)}` : `${l.qty} ${l.unit} @ ${rate(l.rate_st)}`}
                  </p>
                  <p className="text-xs italic text-stone-400">Field note: “{l.source_quote}”</p>
                </td>
                <td className="p-3 text-right font-mono tabular-nums">{usd(l.total_cents)}</td>
              </tr>
            ))}
            <tr className="text-stone-500">
              <td className="px-3 pt-3">Material markup</td>
              <td className="px-3 pt-3 text-right font-mono">{usd(totals.markup_cents)}</td>
            </tr>
            <tr className="text-stone-500">
              <td className="px-3">Overhead & profit</td>
              <td className="px-3 text-right font-mono">{usd(totals.overhead_profit_cents)}</td>
            </tr>
            <tr className="text-lg font-bold">
              <td className="p-3">Total</td>
              <td className="p-3 text-right font-mono tabular-nums">{usd(totals.total_cents)}</td>
            </tr>
          </tbody>
        </table>
      </section>

      <a href={`/api/gc/${token}/pdf`} target="_blank" className="block rounded-xl border border-stone-300 bg-white p-4 text-center font-semibold">
        📄 View full PDF: signed tag, photos, field transcript
      </a>

      <Decide token={token} initial={c.decision ? { decision: c.decision, by: c.decided_by, at: c.decided_at } : null} />

      <p className="text-center text-xs text-stone-400">
        Document fingerprint (SHA-256): <span className="font-mono">{c.pdf_sha256.slice(0, 24)}…</span>
      </p>
    </main>
  );
}
