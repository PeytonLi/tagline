"use client";

import { useState } from "react";
import { rate } from "@/lib/pricing";
import { importRates, readRateSheet } from "./actions";

type Item = Awaited<ReturnType<typeof readRateSheet>>["items"][number];

/** Snap a photo of the contract's rate schedule (or paste it) and let the AI fill in the sheet. */
export default function ImportRates() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [skip, setSkip] = useState<Set<number>>(new Set());
  const [text, setText] = useState("");
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");

  async function read(input: { image?: string; text?: string }) {
    setBusy("Reading your rate sheet…");
    setMsg("");
    const r = await readRateSheet(input).catch(() => ({ items: [], error: "Couldn't read that. Try again." }));
    setBusy("");
    setItems(r.items.length ? r.items : null);
    setSkip(new Set());
    if (r.error) setMsg(r.error);
  }

  async function photo(f: File) {
    // Phones take huge photos: shrink to 1600px so the upload is fast and under the model's limit.
    const img = await createImageBitmap(f);
    const k = Math.min(1, 1600 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement("canvas"), { width: img.width * k, height: img.height * k });
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    await read({ image: c.toDataURL("image/jpeg", 0.85) });
  }

  if (items)
    return (
      <div className="rise space-y-3 rounded-2xl border-2 border-safety/40 bg-safety-soft/50 p-4">
        <p className="font-semibold">Found {items.length} rates. Uncheck anything wrong.</p>
        <ul className="max-h-80 divide-y divide-line overflow-y-auto rounded-xl bg-card">
          {items.map((r, i) => (
            <li key={i} className="flex items-center gap-3 px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={!skip.has(i)}
                onChange={() =>
                  setSkip((s) => {
                    const n = new Set(s);
                    if (!n.delete(i)) n.add(i);
                    return n;
                  })
                }
                className="h-5 w-5 accent-[var(--color-safety)]"
                aria-label={`Include ${r.label}`}
              />
              <span className="pill bg-line text-ink-soft">{r.kind}</span>
              <span className="min-w-0 flex-1 truncate">{r.label}</span>
              <span className="shrink-0 tabular-nums">
                {rate(r.rate_st)}/{r.unit}
                {r.rate_ot ? ` · OT ${rate(r.rate_ot)}` : ""}
              </span>
            </li>
          ))}
        </ul>
        <div className="flex gap-2">
          <button
            disabled={!!busy}
            onClick={async () => {
              setBusy("Saving…");
              const n = await importRates(items.filter((_, i) => !skip.has(i)));
              setBusy("");
              setItems(null);
              setMsg(`Added ${n} rates ✓`);
            }}
            className="btn-primary flex-1"
          >
            {busy || "Add to my rate sheet"}
          </button>
          <button onClick={() => setItems(null)} className="btn-quiet">
            Cancel
          </button>
        </div>
      </div>
    );

  return (
    <div className="space-y-2">
      <label className={`btn-quiet w-full cursor-pointer border-dashed py-4 ${busy ? "pointer-events-none opacity-60" : ""}`}>
        {busy || "📸 Snap your contract's rate sheet"}
        <input type="file" accept="image/*" className="sr-only" disabled={!!busy} onChange={(e) => e.target.files?.[0] && photo(e.target.files[0])} />
      </label>
      <details className="more">
        <summary className="!py-1 text-sm">Or paste it as text</summary>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} placeholder={"Journeyman  $98/hr  OT $147\n3/4\" EMT  $1.85/ft"} className="field text-sm" />
        <button disabled={!!busy || !text.trim()} onClick={() => read({ text })} className="btn-quiet mt-2 w-full">
          Read rates
        </button>
      </details>
      {msg && <p className="text-sm font-semibold text-ink-soft">{msg}</p>}
    </div>
  );
}
