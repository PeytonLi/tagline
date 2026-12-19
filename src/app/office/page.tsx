import Link from "next/link";
import { sql } from "@/lib/db";
import { loadRates } from "@/lib/pipeline";
import { priceTicket, usd, type Line, type RateItem } from "@/lib/pricing";

export const dynamic = "force-dynamic";

const STATUS: Record<string, string> = {
  captured: "bg-stone-200 text-stone-700",
  needs_info: "bg-amber-100 text-amber-800",
  ready: "bg-blue-100 text-blue-800",
  failed: "bg-red-100 text-red-800",
  sent: "bg-orange-100 text-orange-800",
  approved: "bg-green-100 text-green-800",
  disputed: "bg-red-100 text-red-800",
};
const LABEL: Record<string, string> = { needs_info: "needs info", ready: "ready to send", sent: "awaiting GC" };

export default async function Office() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = await sql`select t.id, t.number, t.status, t.foreman_name, t.lines, t.created_at, t.extraction->>'summary' as summary,
      p.name as project, p.company_id, co.material_markup_pct::float8, co.overhead_profit_pct::float8,
      c.number as cor_no, (c.totals->>'total_cents')::int as sent_cents, c.sent_at, c.decided_at, c.followup_count,
      (select coalesce(sum(cost_usd), 0)::float8 from ai_calls a where a.ticket_id = t.id) as ai_cost
    from tickets t join projects p on p.id = t.project_id join companies co on co.id = p.company_id
    left join cors c on c.ticket_id = t.id order by t.created_at desc limit 200`;

  const rates = new Map<string, RateItem[]>();
  for (const id of new Set(rows.map((r) => r.company_id as string))) rates.set(id, await loadRates(id));
  const tickets = rows.map((r) => ({
    ...r,
    total: r.sent_cents ?? priceTicket(r.lines as Line[], rates.get(r.company_id)!, r).totals.total_cents,
  }));

  const sum = (s: string[]) => tickets.filter((t) => s.includes(t.status)).reduce((a, t) => a + t.total, 0);
  const sent = tickets.filter((t) => t.sent_at);
  const decided = sent.filter((t) => t.decided_at);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const hrsToSend = avg(sent.map((t) => (+new Date(t.sent_at) - +new Date(t.created_at)) / 3_600_000));
  const daysToDecide = avg(decided.map((t) => (+new Date(t.decided_at) - +new Date(t.sent_at)) / 86_400_000));
  const aiPerCor = avg(tickets.map((t) => t.ai_cost));

  const stats = [
    { label: "Not yet sent", value: usd(sum(["captured", "needs_info", "ready", "failed"])), note: "in the office queue" },
    { label: "Awaiting GC", value: usd(sum(["sent"])), note: `${tickets.filter((t) => t.status === "sent").length} CORs out` },
    { label: "Approved", value: usd(sum(["approved"])), note: `${decided.length ? Math.round((tickets.filter((t) => t.status === "approved").length / decided.length) * 100) : 0}% of decided` },
    { label: "Disputed", value: usd(sum(["disputed"])), note: "needs a call" },
  ];
  const kpis = [
    { label: "Field to COR sent", value: hrsToSend === null ? "—" : `${hrsToSend.toFixed(1)} hr`, note: "industry: 22 + 26 days" },
    { label: "Sent to GC decision", value: daysToDecide === null ? "—" : `${daysToDecide.toFixed(1)} days`, note: "auto follow-up day 3/7/14" },
    { label: "AI cost per tag", value: aiPerCor === null ? "—" : `$${aiPerCor.toFixed(4)}`, note: "Fireworks Nexus auto" },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl space-y-8 px-6 py-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-orange-600">Tagline office</p>
          <h1 className="text-2xl font-bold">Change orders</h1>
        </div>
        <Link href="/c/demo-riverside" className="rounded-lg bg-stone-900 px-4 py-2 text-sm font-semibold text-white">
          Open foreman app ↗
        </Link>
      </header>

      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="rounded-xl border border-stone-200 bg-white p-4">
            <p className="text-sm text-stone-500">{s.label}</p>
            <p className="text-2xl font-bold tabular-nums">{s.value}</p>
            <p className="text-xs text-stone-400">{s.note}</p>
          </div>
        ))}
      </section>
      <section className="grid grid-cols-1 gap-3 md:grid-cols-3">
        {kpis.map((s) => (
          <div key={s.label} className="rounded-xl bg-stone-900 p-4 text-white">
            <p className="text-sm text-stone-400">{s.label}</p>
            <p className="text-2xl font-bold tabular-nums">{s.value}</p>
            <p className="text-xs text-stone-500">{s.note}</p>
          </div>
        ))}
      </section>

      <section className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
        <table className="w-full text-sm">
          <thead className="bg-stone-100 text-left text-stone-500">
            <tr>
              <th className="p-3">Tag</th>
              <th className="p-3">Work</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Amount</th>
              <th className="p-3">Age</th>
            </tr>
          </thead>
          <tbody>
            {tickets.map((t) => (
              <tr key={t.id} className="border-t border-stone-100 hover:bg-orange-50/50">
                <td className="p-3 font-mono">
                  <Link href={`/office/t/${t.id}`} className="text-orange-700 underline">
                    {t.cor_no ?? `#${t.number}`}
                  </Link>
                </td>
                <td className="max-w-md p-3">
                  <p className="truncate">{t.summary ?? "Processing…"}</p>
                  <p className="text-xs text-stone-400">
                    {t.project} · {t.foreman_name ?? "foreman"}
                  </p>
                </td>
                <td className="p-3">
                  <span className={`rounded-full px-2 py-1 text-xs font-medium ${STATUS[t.status]}`}>{LABEL[t.status] ?? t.status}</span>
                  {t.followup_count > 0 && t.status === "sent" && <span className="ml-2 text-xs text-stone-400">{t.followup_count} reminder(s)</span>}
                </td>
                <td className="p-3 text-right font-mono tabular-nums">{usd(t.total)}</td>
                <td className="p-3 text-stone-500">{Math.floor((Date.now() - +new Date(t.sent_at ?? t.created_at)) / 86_400_000)}d</td>
              </tr>
            ))}
            {tickets.length === 0 && (
              <tr>
                <td colSpan={5} className="p-8 text-center text-stone-400">
                  No tags yet. Open the foreman app and record one.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </section>
    </main>
  );
}
