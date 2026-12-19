"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { priceTicket, rate, usd, type Line, type RateItem } from "@/lib/pricing";

const cell = "w-20 rounded border border-stone-200 px-2 py-1 text-right font-mono disabled:border-transparent disabled:bg-transparent";

export default function Editor(p: {
  id: string;
  locked: boolean;
  sent: boolean;
  initial: Line[];
  rates: RateItem[];
  company: { material_markup_pct: number; overhead_profit_pct: number };
}) {
  const router = useRouter();
  const [lines, setLines] = useState(p.initial);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const { lines: priced, totals } = priceTicket(lines, p.rates, p.company);

  const set = (id: string, patch: Partial<Line>) => {
    setLines(lines.map((l) => (l.id === id ? { ...l, ...patch, flag: patch.code !== undefined ? null : l.flag } : l)));
    setDirty(true);
  };

  async function call(method: string, body: object, label: string) {
    setBusy(label);
    setMsg("");
    const res = await fetch(`/api/tickets/${p.id}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json();
    setBusy("");
    if (!res.ok) {
      setMsg(j.error);
      return null;
    }
    router.refresh();
    return j;
  }

  async function save() {
    if (await call("PUT", { lines }, "Saving…")) setDirty(false);
  }

  async function send() {
    if (dirty && !(await call("PUT", { lines }, "Saving…"))) return;
    setDirty(false);
    const j = await call("POST", { action: "send" }, "Building PDF and emailing GC…");
    if (j) setMsg(`Sent ${j.number}. Email: ${j.emailStatus}.`);
  }

  const totalRows: [string, number][] = [
    ["Labor", totals.labor_cents],
    ["Materials", totals.material_cents],
    [`Material markup ${p.company.material_markup_pct}%`, totals.markup_cents],
    ["Equipment", totals.equipment_cents],
    [`Overhead & profit ${p.company.overhead_profit_pct}%`, totals.overhead_profit_cents],
  ];

  return (
    <section className="overflow-x-auto rounded-xl border border-stone-200 bg-white">
      <table className="w-full text-sm">
        <thead className="bg-stone-100 text-left text-stone-500">
          <tr>
            <th className="p-3">Item (rate sheet)</th>
            <th className="p-3">Foreman said</th>
            <th className="p-3 text-right">Qty / workers</th>
            <th className="p-3 text-right">ST hr</th>
            <th className="p-3 text-right">OT hr</th>
            <th className="p-3 text-right">Rate</th>
            <th className="p-3 text-right">Amount</th>
            {!p.locked && <th />}
          </tr>
        </thead>
        <tbody>
          {priced.map((l) => (
            <tr key={l.id} className={`border-t border-stone-100 align-top ${l.flag ? "bg-amber-50" : ""}`}>
              <td className="p-3">
                <select
                  disabled={p.locked}
                  value={l.code ?? ""}
                  onChange={(e) => set(l.id, { code: e.target.value || null, description: p.rates.find((r) => r.code === e.target.value)?.label ?? l.description })}
                  className="max-w-56 rounded border border-stone-200 px-1 py-1 disabled:border-transparent disabled:bg-transparent"
                >
                  <option value="">⚠ not on rate sheet</option>
                  {p.rates
                    .filter((r) => r.kind === l.kind)
                    .map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.label}
                      </option>
                    ))}
                </select>
                {l.flag && <p className="mt-1 text-xs text-amber-700">{l.flag}</p>}
              </td>
              <td className="max-w-xs p-3 text-xs italic text-stone-500">“{l.source_quote}”</td>
              <td className="p-3 text-right">
                <input disabled={p.locked} type="number" step="any" min={0} value={l.qty} onChange={(e) => set(l.id, { qty: +e.target.value })} className={cell} />
                {l.kind !== "labor" && <span className="ml-1 text-xs text-stone-400">{l.unit}</span>}
              </td>
              <td className="p-3 text-right">
                {l.kind === "labor" && <input disabled={p.locked} type="number" step="0.25" min={0} value={l.hours_st} onChange={(e) => set(l.id, { hours_st: +e.target.value })} className={cell} />}
              </td>
              <td className="p-3 text-right">
                {l.kind === "labor" && <input disabled={p.locked} type="number" step="0.25" min={0} value={l.hours_ot} onChange={(e) => set(l.id, { hours_ot: +e.target.value })} className={cell} />}
              </td>
              <td className="p-3 text-right font-mono text-xs text-stone-500">
                {l.rate_st === null ? "—" : l.kind === "labor" ? `${rate(l.rate_st)} / ${rate(l.rate_ot)} OT` : `${rate(l.rate_st)}/${l.kind === "equipment" ? "hr" : l.unit}`}
              </td>
              <td className="p-3 text-right font-mono tabular-nums">{usd(l.total_cents)}</td>
              {!p.locked && (
                <td className="p-3">
                  <button onClick={() => (setLines(lines.filter((x) => x.id !== l.id)), setDirty(true))} className="text-stone-400 hover:text-red-600" title="Remove line">
                    ✕
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-wrap items-end justify-between gap-6 border-t border-stone-200 p-4">
        <div className="flex flex-wrap gap-2">
          {!p.locked && (
            <>
              {(["labor", "material", "equipment"] as const).map((k) => (
                <button
                  key={k}
                  onClick={() => {
                    setLines([...lines, { id: `L${Date.now()}`, kind: k, code: null, description: k, qty: 1, hours_st: 0, hours_ot: 0, unit: k === "material" ? "ea" : "hr", source_quote: "Added by office", flag: null }]);
                    setDirty(true);
                  }}
                  className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm"
                >
                  + {k}
                </button>
              ))}
              <button disabled={!!busy || !dirty} onClick={save} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm disabled:opacity-40">
                Save
              </button>
              <button disabled={!!busy} onClick={() => call("POST", { action: "retry" }, "Re-running AI…")} className="rounded-lg border border-stone-300 px-3 py-1.5 text-sm">
                Re-run AI
              </button>
            </>
          )}
          {p.sent && (
            <button disabled={!!busy} onClick={async () => { const j = await call("POST", { action: "skip", days: 3 }, "Skipping ahead…"); if (j) setMsg(`${j.reminders} reminder(s) sent.`); }} className="rounded-lg border border-dashed border-stone-400 px-3 py-1.5 text-sm text-stone-600">
              Demo: skip ahead 3 days
            </button>
          )}
        </div>
        <div className="min-w-72 space-y-1 text-sm">
          {totalRows.map(([k, v]) => (
            <div key={k} className="flex justify-between text-stone-500">
              <span>{k}</span>
              <span className="font-mono tabular-nums">{usd(v)}</span>
            </div>
          ))}
          <div className="flex justify-between border-t border-stone-200 pt-2 text-lg font-bold">
            <span>Total</span>
            <span className="font-mono tabular-nums">{usd(totals.total_cents)}</span>
          </div>
          {!p.locked && (
            <button
              disabled={!!busy || totals.unpriced > 0 || lines.length === 0}
              onClick={send}
              className="mt-2 w-full rounded-lg bg-orange-600 py-3 font-semibold text-white disabled:opacity-40"
            >
              {busy || (totals.unpriced ? `${totals.unpriced} line(s) need a rate` : "Approve & send to GC")}
            </button>
          )}
          {busy && p.locked && <p className="text-stone-500">{busy}</p>}
          {msg && <p className="text-stone-600">{msg}</p>}
        </div>
      </div>
    </section>
  );
}
