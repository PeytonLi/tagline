"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { plainLine, priceTicket, rate, usd, type Kind, type Line, type RateItem } from "@/lib/pricing";

const num = "w-20 rounded-lg border-2 border-line bg-card px-2 py-1.5 text-right tabular-nums outline-none focus:border-safety";
const KIND_LABEL: Record<Kind, string> = { labor: "Labor", material: "Material", equipment: "Equipment" };

export default function Editor(p: {
  id: string;
  status: string;
  initial: Line[];
  rates: RateItem[];
  company: { material_markup_pct: number; overhead_profit_pct: number };
  gcName: string;
  pdfId: string | null;
  edited: boolean;
  revising: { note: string; gcPerson: string } | null;
}) {
  const router = useRouter();
  const locked = ["sent", "approved", "disputed"].includes(p.status);
  const [lines, setLines] = useState(p.initial);
  const [note, setNote] = useState(p.revising?.note ?? "");
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const { lines: priced, totals } = priceTicket(lines, p.rates, p.company);
  const dirty = JSON.stringify(lines) !== JSON.stringify(p.initial) || (!!p.revising && note !== p.revising.note);

  const set = (id: string, patch: Partial<Line>) => setLines(lines.map((l) => (l.id === id ? { ...l, ...patch, flag: "code" in patch ? null : l.flag } : l)));

  async function call(method: string, body: object, label: string) {
    setBusy(label);
    setMsg("");
    const res = await fetch(`/api/tickets/${p.id}`, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json().catch(() => ({ error: "Something went wrong" }));
    setBusy("");
    if (!res.ok) {
      setMsg(j.error);
      return null;
    }
    return j;
  }

  async function save() {
    if (await call("PUT", { lines, ...(p.revising ? { note } : {}) }, "Saving…")) {
      setEditing(false);
      router.refresh();
    }
  }

  async function send() {
    if (dirty && !(await call("PUT", { lines, ...(p.revising ? { note } : {}) }, "Saving…"))) return;
    if (await call("POST", { action: "send" }, `Sending to ${p.gcName}…`)) router.refresh();
  }

  const extras: [string, number][] = [
    [`Material markup ${p.company.material_markup_pct}%`, totals.markup_cents],
    [`Overhead & profit ${p.company.overhead_profit_pct}%`, totals.overhead_profit_cents],
  ];

  return (
    <section className="card rise rise-2 overflow-hidden">
      <div className="flex items-center justify-between border-b border-line px-5 py-3">
        <h2 className="font-display text-lg font-bold">Change order</h2>
        {!locked &&
          (editing ? (
            <button onClick={() => (setLines(p.initial), setEditing(false))} className="text-sm font-semibold text-ink-soft underline">
              Cancel
            </button>
          ) : (
            <button onClick={() => setEditing(true)} className="btn-quiet px-3 py-1.5 text-sm">
              ✎ Edit
            </button>
          ))}
      </div>

      <ul className="divide-y divide-line">
        {priced.map((l) => (
          <li key={l.id} className={`px-5 py-3 ${l.total_cents === null ? "bg-warn-soft" : ""}`}>
            {editing ? (
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  <select
                    value={l.code ?? ""}
                    onChange={(e) => set(l.id, { code: e.target.value || null, description: p.rates.find((r) => r.code === e.target.value)?.label ?? l.description })}
                    className="min-w-0 flex-1 rounded-lg border-2 border-line bg-card px-2 py-1.5 outline-none focus:border-safety"
                  >
                    <option value="">Pick from rate sheet…</option>
                    {p.rates
                      .filter((r) => r.kind === l.kind)
                      .map((r) => (
                        <option key={r.code} value={r.code}>
                          {r.label} ({rate(r.rate_st)}/{r.unit})
                        </option>
                      ))}
                  </select>
                  <button aria-label="Remove line" onClick={() => setLines(lines.filter((x) => x.id !== l.id))} className="px-2 text-ink-faint hover:text-stop">
                    ✕
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-soft">
                  <label className="flex items-center gap-2">
                    {l.kind === "labor" ? "People" : l.kind === "equipment" ? "Hours" : l.unit}
                    <input type="number" inputMode="decimal" step="any" min={0} value={l.qty} onChange={(e) => set(l.id, { qty: +e.target.value })} className={num} />
                  </label>
                  {l.kind === "labor" && (
                    <>
                      <label className="flex items-center gap-2">
                        Hours
                        <input type="number" inputMode="decimal" step="0.25" min={0} value={l.hours_st} onChange={(e) => set(l.id, { hours_st: +e.target.value })} className={num} />
                      </label>
                      <label className="flex items-center gap-2">
                        Overtime
                        <input type="number" inputMode="decimal" step="0.25" min={0} value={l.hours_ot} onChange={(e) => set(l.id, { hours_ot: +e.target.value })} className={num} />
                      </label>
                    </>
                  )}
                  <span className="ml-auto font-semibold text-ink tabular-nums">{usd(l.total_cents)}</span>
                </div>
              </div>
            ) : (
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="font-medium">{plainLine(l)}</p>
                  {l.total_cents === null ? (
                    <p className="text-sm font-semibold text-warn">Not on your rate sheet. Tap Edit to pick one.</p>
                  ) : (
                    <p className="truncate text-sm text-ink-faint italic">“{l.source_quote}”</p>
                  )}
                </div>
                <span className="shrink-0 font-semibold tabular-nums">{usd(l.total_cents)}</span>
              </div>
            )}
          </li>
        ))}
        {lines.length === 0 && <li className="px-5 py-6 text-center text-ink-faint">No line items yet.</li>}
      </ul>

      {editing && (
        <div className="flex flex-wrap gap-2 border-t border-line px-5 py-3">
          {(Object.keys(KIND_LABEL) as Kind[]).map((k) => (
            <button
              key={k}
              onClick={() =>
                setLines([...lines, { id: `L${Date.now()}`, kind: k, code: null, description: KIND_LABEL[k], qty: 1, hours_st: k === "labor" ? 1 : 0, hours_ot: 0, unit: k === "material" ? "ea" : "hr", source_quote: "Added by office", flag: null }])
              }
              className="btn-quiet px-3 py-1.5 text-sm"
            >
              + {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}

      <div className="space-y-1 border-t border-line bg-paper/60 px-5 py-4">
        <details className="more">
          <summary className="!py-1 text-sm">Markup & overhead</summary>
          {extras.map(([k, v]) => (
            <div key={k} className="flex justify-between text-sm text-ink-soft">
              <span>{k}</span>
              <span className="tabular-nums">{usd(v)}</span>
            </div>
          ))}
        </details>
        <div className="flex items-baseline justify-between">
          <span className="font-display text-lg font-bold">Total</span>
          <span className="font-display text-3xl font-extrabold tabular-nums">{usd(totals.total_cents)}</span>
        </div>
      </div>

      <div className="space-y-3 border-t border-line px-5 py-4">
        {p.revising && (
          <label className="block space-y-1.5">
            <span className="text-sm font-semibold">
              Note to {p.revising.gcPerson} <span className="font-normal text-ink-faint">· drafted from your evidence, edit freely</span>
            </span>
            <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={4} className="field text-[15px]" />
          </label>
        )}
        {p.status === "disputed" && (
          <button disabled={!!busy} onClick={async () => (await call("POST", { action: "revise" }, "Drafting a reply from your evidence…")) && router.refresh()} className="btn-primary w-full py-4 text-lg">
            {busy || "Revise & resend"}
          </button>
        )}
        {!locked && editing && (
          <button disabled={!!busy || !dirty} onClick={save} className="btn-quiet w-full py-3">
            {busy || "Save changes"}
          </button>
        )}
        {!locked && !editing && (
          <button disabled={!!busy || totals.unpriced > 0 || lines.length === 0 || p.status === "captured"} onClick={send} className="btn-primary w-full py-4 text-lg">
            {busy || (totals.unpriced ? "Fix the highlighted line first" : p.revising ? `Send revision to ${p.gcName}` : `Send to ${p.gcName}`)}
          </button>
        )}
        {locked && p.pdfId && (
          <a href={`/api/media/${p.pdfId}`} target="_blank" className="btn-quiet w-full py-3">
            View PDF sent to GC
          </a>
        )}
        {msg && <p className="rounded-xl bg-stop-soft px-4 py-2 text-sm text-stop">{msg}</p>}
        <div className="flex flex-wrap justify-center gap-4 text-sm">
          {!locked && !editing && (
            <button
              disabled={!!busy}
              onClick={async () => {
                if (p.edited && !confirm("Re-reading the voice note replaces your edits with the AI's lines. Continue?")) return;
                if (await call("POST", { action: "retry" }, "Re-reading the note…")) router.refresh();
              }}
              className="font-semibold text-ink-soft underline"
            >
              Re-read the voice note
            </button>
          )}
          {p.status === "sent" && (
            <button
              disabled={!!busy}
              onClick={async () => {
                const j = await call("POST", { action: "skip", days: 3 }, "…");
                if (j) {
                  setMsg(j.reminders ? "Reminder emailed to the GC." : "No reminder due yet.");
                  router.refresh();
                }
              }}
              className="font-semibold text-ink-faint underline"
              title="Demo: pretend 3 days passed"
            >
              Demo: skip ahead 3 days
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
