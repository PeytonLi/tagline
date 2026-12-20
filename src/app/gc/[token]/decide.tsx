"use client";

import { useState } from "react";

type Done = { decision: string; by: string; at: string } | null;

export default function Decide({ token, initial }: { token: string; initial: Done }) {
  const [done, setDone] = useState<Done>(initial);
  const [mode, setMode] = useState<"approved" | "disputed" | null>(null);
  const [name, setName] = useState("");
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  if (done)
    return done.decision === "approved" ? (
      <div className="pop rounded-3xl bg-go-soft p-6 text-center text-go">
        <p className="text-4xl">✓</p>
        <p className="font-display text-2xl font-extrabold">Approved</p>
        <p className="text-sm">
          by {done.by}, {new Date(done.at).toLocaleDateString("en-US", { dateStyle: "medium" })}
        </p>
      </div>
    ) : (
      <div className="rounded-3xl bg-stop-soft p-6 text-center text-stop">
        <p className="font-display text-2xl font-extrabold">Disputed</p>
        <p className="text-sm">by {done.by}. The subcontractor has been notified.</p>
      </div>
    );

  async function submit() {
    setBusy(true);
    setErr("");
    const res = await fetch(`/api/gc/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: mode, name, reason }) });
    const j = await res.json().catch(() => ({ error: "Something went wrong" }));
    setBusy(false);
    if (!res.ok) return setErr(j.error);
    setDone({ decision: j.decision, by: j.decided_by, at: j.decided_at });
  }

  if (!mode)
    return (
      <div className="grid grid-cols-[2fr_1fr] gap-3">
        <button onClick={() => setMode("approved")} className="btn-go py-5 text-xl">
          Approve
        </button>
        <button onClick={() => setMode("disputed")} className="btn-quiet py-5">
          Dispute
        </button>
      </div>
    );

  return (
    <div className="card space-y-3 p-5">
      <input autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" autoComplete="name" className="field" />
      {mode === "disputed" && <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What needs to change?" rows={3} className="field" />}
      <button
        disabled={busy || !name.trim() || (mode === "disputed" && !reason.trim())}
        onClick={submit}
        className={`${mode === "approved" ? "btn-go" : "btn-primary"} w-full py-4 text-lg`}
      >
        {busy ? "Saving…" : mode === "approved" ? "Approve change order" : "Send dispute"}
      </button>
      <p className="text-center text-xs text-ink-faint">Your name, the time and this exact document are recorded.</p>
      <button onClick={() => setMode(null)} className="w-full text-sm font-semibold text-ink-soft underline">
        Back
      </button>
      {err && <p className="rounded-xl bg-stop-soft px-4 py-2 text-sm text-stop">{err}</p>}
    </div>
  );
}
