import Link from "next/link";
import { sql } from "@/lib/db";
import { loadRates } from "@/lib/pipeline";
import { priceTicket, usd, type Line, type RateItem } from "@/lib/pricing";
import { STATUS, ago } from "@/lib/status";
import { CopyLink, Live } from "./ui";

export const dynamic = "force-dynamic";

const NEEDS_YOU = ["needs_info", "ready", "failed", "captured", "disputed"];

export default async function Office() {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const rows: any[] = await sql`select t.id, t.number, t.status, t.foreman_name, t.lines, t.created_at, t.extraction->>'summary' as summary,
      p.name as project, p.company_id, co.material_markup_pct::float8, co.overhead_profit_pct::float8,
      c.number as cor_no, (c.totals->>'total_cents')::int as sent_cents, c.sent_at, c.decided_at, c.followup_count,
      (select coalesce(sum(cost_usd), 0)::float8 from ai_calls a where a.ticket_id = t.id) as ai_cost
    from tickets t join projects p on p.id = t.project_id join companies co on co.id = p.company_id
    left join cors c on c.ticket_id = t.id and c.superseded_at is null order by t.created_at desc limit 200`;
  const projects = await sql`select name, capture_token from projects order by created_at`;

  const rates = new Map<string, RateItem[]>();
  for (const id of new Set(rows.map((r) => r.company_id as string))) rates.set(id, await loadRates(id));
  const tickets = rows.map((r) => ({ ...r, total: r.sent_cents ?? priceTicket(r.lines as Line[], rates.get(r.company_id)!, r).totals.total_cents }));

  const group = (s: string[]) => tickets.filter((t) => s.includes(t.status));
  const sum = (ts: typeof tickets) => ts.reduce((a, t) => a + t.total, 0);
  const needsYou = group(NEEDS_YOU);
  const waiting = group(["sent"]);
  const done = group(["approved"]);

  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const sent = tickets.filter((t) => t.sent_at);
  const hrsToSend = avg(sent.map((t) => (+new Date(t.sent_at) - +new Date(t.created_at)) / 3_600_000));
  const daysToDecide = avg(sent.filter((t) => t.decided_at).map((t) => (+new Date(t.decided_at) - +new Date(t.sent_at)) / 86_400_000));
  const aiPerTag = avg(tickets.map((t) => t.ai_cost));

  const big = [
    { label: "Needs you", value: needsYou.length, money: sum(needsYou), accent: "text-safety" },
    { label: "Waiting on GC", value: waiting.length, money: sum(waiting), accent: "text-ink" },
    { label: "Approved", value: group(["approved"]).length, money: sum(group(["approved"])), accent: "text-go" },
  ];

  const list = (title: string, items: typeof tickets) =>
    items.length === 0 ? null : (
      <section className="space-y-3">
        <h2 className="font-display text-sm font-bold tracking-[0.15em] text-ink-faint uppercase">{title}</h2>
        <ul className="space-y-2">
          {items.map((t) => (
            <li key={t.id}>
              <Link href={`/office/t/${t.id}`} className="card flex items-center gap-4 p-4 transition hover:-translate-y-0.5 hover:border-ink-faint">
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">{t.summary ?? "Processing…"}</p>
                  <p className="truncate text-sm text-ink-faint">
                    {t.foreman_name ?? "Foreman"} · {t.project} · {ago(t.sent_at ?? t.created_at)}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  <span className="font-display text-lg font-bold tabular-nums">{usd(t.total)}</span>
                  <span className={`pill ${STATUS[t.status].cls}`}>{STATUS[t.status].label}</span>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    );

  return (
    <main className="mx-auto w-full max-w-5xl space-y-8 px-5 py-8">
      <Live latest={tickets[0] ? { id: tickets[0].id, text: `${tickets[0].foreman_name ?? "Foreman"}: ${tickets[0].summary ?? "processing…"} · ${usd(tickets[0].total)}` } : null} />
      <section className="grid grid-cols-3 gap-3">
        {big.map((s, i) => (
          <div key={s.label} className={`card rise rise-${i + 2} p-4 md:p-6`}>
            <p className="text-sm font-semibold text-ink-soft">{s.label}</p>
            <p className={`font-display text-3xl font-extrabold tabular-nums md:text-5xl ${s.accent}`}>{usd(s.money).replace(/\.\d\d$/, "")}</p>
            <p className="text-sm text-ink-faint">
              {s.value} {s.value === 1 ? "tag" : "tags"}
            </p>
          </div>
        ))}
      </section>

      {tickets.length === 0 ? (
        <section className="card rise flex flex-col items-center gap-4 p-10 text-center">
          <p className="font-display text-2xl font-bold">No tags yet</p>
          <p className="max-w-sm text-ink-soft">Text this link to your foremen. They tap it, talk, and the change order shows up here.</p>
          {projects[0] && <CopyLink path={`/c/${projects[0].capture_token}`} label="Copy foreman link" />}
        </section>
      ) : (
        <>
          {list("Needs you", needsYou)}
          {list("Waiting on GC", waiting)}
          {list("Done", done)}
        </>
      )}

      <details className="more card px-5">
        <summary>Foreman links & stats</summary>
        <div className="grid gap-6 pb-5 md:grid-cols-2">
          <div className="space-y-2">
            <p className="text-sm text-ink-soft">Text a project&apos;s link to its foremen.</p>
            {projects.map((p) => (
              <div key={p.capture_token} className="flex items-center justify-between gap-3">
                <span className="truncate">{p.name}</span>
                <CopyLink path={`/c/${p.capture_token}`} />
              </div>
            ))}
          </div>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {[
              ["Field → sent", hrsToSend === null ? "—" : `${hrsToSend.toFixed(1)} hrs`],
              ["Sent → GC decision", daysToDecide === null ? "—" : `${daysToDecide.toFixed(1)} days`],
              ["Disputed", usd(sum(group(["disputed"])))],
              ["AI cost per tag", aiPerTag === null ? "—" : `$${aiPerTag.toFixed(3)}`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="text-ink-faint">{k}</dt>
                <dd className="font-display text-xl font-bold">{v}</dd>
              </div>
            ))}
            <p className="col-span-2 text-xs text-ink-faint">Industry average field → signed change order: 48 days.</p>
          </dl>
        </div>
      </details>
    </main>
  );
}
