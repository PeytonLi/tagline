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
    return (
      <div className={`rounded-xl p-4 text-center font-semibold ${done.decision === "approved" ? "bg-green-50 text-green-800" : "bg-red-50 text-red-800"}`}>
        {done.decision === "approved" ? "✅ Approved" : "⚠️ Disputed"} by {done.by} on {new Date(done.at).toLocaleString("en-US")}
      </div>
    );

  async function submit() {
    setBusy(true);
    setErr("");
    const res = await fetch(`/api/gc/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: mode, name, reason }) });
    const j = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(j.error);
    setDone({ decision: j.decision, by: j.decided_by, at: j.decided_at });
  }

  return (
    <section className="space-y-3">
      {!mode ? (
        <div className="grid grid-cols-2 gap-3">
          <button onClick={() => setMode("approved")} className="rounded-xl bg-green-700 py-4 font-semibold text-white">
            Approve
          </button>
          <button onClick={() => setMode("disputed")} className="rounded-xl border border-stone-300 bg-white py-4 font-semibold">
            Dispute
          </button>
        </div>
      ) : (
        <div className="space-y-3 rounded-xl border border-stone-200 bg-white p-4">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your full name" className="w-full rounded-lg border border-stone-300 px-3 py-2" />
          {mode === "disputed" && (
            <textarea value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What's wrong? (scope, hours, rates…)" className="w-full rounded-lg border border-stone-300 px-3 py-2" rows={3} />
          )}
          <p className="text-xs text-stone-400">Typing your name {mode === "approved" ? "approves" : "disputes"} this change order request. The time, your IP and the document fingerprint are recorded.</p>
          <div className="flex gap-2">
            <button disabled={busy || !name.trim() || (mode === "disputed" && !reason.trim())} onClick={submit} className={`flex-1 rounded-lg py-3 font-semibold text-white disabled:opacity-40 ${mode === "approved" ? "bg-green-700" : "bg-red-700"}`}>
              {busy ? "Saving…" : mode === "approved" ? "Approve change order" : "Submit dispute"}
            </button>
            <button onClick={() => setMode(null)} className="px-4 text-sm text-stone-500 underline">
              Back
            </button>
          </div>
          {err && <p className="text-sm text-red-700">{err}</p>}
        </div>
      )}
    </section>
  );
}
