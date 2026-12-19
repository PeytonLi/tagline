"use client";

import { useEffect, useRef, useState } from "react";

type Line = { id: string; kind: string; description: string; qty: number; hours_st: number; hours_ot: number; unit: string; source_quote: string; flag?: string | null };
type Ticket = { id: string; number: number; status: string; question: string | null; lines: Line[]; error: string | null; extraction?: { summary?: string } };

const btn = "w-full rounded-xl py-4 text-lg font-semibold disabled:opacity-40";

function useRecorder() {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [rec]);
  async function start() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const r = new MediaRecorder(stream);
    const chunks: Blob[] = [];
    r.ondataavailable = (e) => chunks.push(e.data);
    r.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      setBlob(new Blob(chunks, { type: r.mimeType || "audio/webm" }));
      setRec(null);
    };
    setBlob(null);
    setSecs(0);
    r.start();
    setRec(r);
  }
  return { recording: !!rec, blob, setBlob, secs, start, stop: () => rec?.stop() };
}

function RecordButton({ r, label }: { r: ReturnType<typeof useRecorder>; label: string }) {
  const [err, setErr] = useState("");
  return (
    <div className="flex flex-col items-center gap-3">
      <button
        onClick={() => (r.recording ? r.stop() : r.start().catch((e) => setErr(`Microphone blocked: ${e.message}`)))}
        className={`h-36 w-36 rounded-full text-white text-lg font-bold shadow-lg transition ${r.recording ? "bg-red-600 animate-pulse" : "bg-orange-600 active:scale-95"}`}
      >
        {r.recording ? `■ ${Math.floor(r.secs / 60)}:${String(r.secs % 60).padStart(2, "0")}` : "● Record"}
      </button>
      <p className="text-sm text-stone-400">{r.recording ? "Tap to stop" : r.blob ? "Recorded. Tap to redo." : label}</p>
      {r.blob && !r.recording && <audio controls src={URL.createObjectURL(r.blob)} className="w-full" />}
      <label className="text-xs text-stone-500 underline">
        or upload a voice memo
        <input type="file" accept="audio/*" className="hidden" onChange={(e) => e.target.files?.[0] && r.setBlob(e.target.files[0])} />
      </label>
      {err && <p className="text-sm text-red-400">{err}</p>}
    </div>
  );
}

function SignaturePad({ onDone, onSkip }: { onDone: (name: string, png: string) => Promise<void>; onSkip: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [name, setName] = useState("");
  const [inked, setInked] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    const c = ref.current!;
    c.width = c.offsetWidth * 2;
    c.height = c.offsetHeight * 2;
    const g = c.getContext("2d")!;
    g.scale(2, 2);
    g.lineWidth = 2.5;
    g.lineCap = "round";
    g.strokeStyle = "#1c1917";
  }, []);
  const pos = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  };
  return (
    <div className="space-y-3">
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="GC superintendent name" className="w-full rounded-lg bg-white px-4 py-3 text-stone-900" />
      <canvas
        ref={ref}
        className="h-40 w-full touch-none rounded-lg bg-white"
        onPointerDown={(e) => {
          const g = ref.current!.getContext("2d")!;
          g.beginPath();
          g.moveTo(...pos(e));
          ref.current!.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.buttons !== 1) return;
          const g = ref.current!.getContext("2d")!;
          g.lineTo(...pos(e));
          g.stroke();
          setInked(true);
        }}
      />
      <button
        disabled={!name.trim() || !inked || busy}
        onClick={async () => {
          setBusy(true);
          await onDone(name, ref.current!.toDataURL("image/png")).finally(() => setBusy(false));
        }}
        className={`${btn} bg-orange-600 text-white`}
      >
        {busy ? "Saving…" : "Sign T&M tag"}
      </button>
      <button onClick={onSkip} className="w-full py-2 text-sm text-stone-400 underline">
        Super not here. Send without signature.
      </button>
    </div>
  );
}

export default function Capture({ token, project, gc }: { token: string; project: string; gc: string }) {
  const note = useRecorder();
  const answer = useRecorder();
  const [foreman, setForeman] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [stage, setStage] = useState<"capture" | "review" | "sign" | "done">("capture");
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const key = useRef("");

  useEffect(() => setForeman(localStorage.getItem("tagline.foreman") ?? ""), []);

  async function post(url: string, body: FormData | string) {
    const res = await fetch(url, { method: "POST", body, headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined });
    const j = await res.json();
    if (!res.ok) throw new Error(j.error || `HTTP ${res.status}`);
    return j;
  }

  // ponytail: the recording is held in memory and retried with the same idempotency key; persist to IndexedDB if foremen close the tab offline.
  async function submit() {
    if (!note.blob) return;
    key.current ||= crypto.randomUUID();
    localStorage.setItem("tagline.foreman", foreman);
    const f = new FormData();
    f.append("key", key.current);
    f.append("foreman", foreman);
    f.append("audio", note.blob, "note");
    photos.forEach((p) => f.append("photos", p));
    setBusy("Transcribing and pricing…");
    setErr("");
    try {
      setTicket(await post(`/api/c/${token}`, f));
      setStage("review");
    } catch (e) {
      setErr(`Not sent: ${(e as Error).message}. Your recording is safe. Tap Send to retry.`);
    } finally {
      setBusy("");
    }
  }

  useEffect(() => {
    const retry = () => err && note.blob && submit();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  });

  async function sendAnswer() {
    if (!answer.blob || !ticket) return;
    const f = new FormData();
    f.append("audio", answer.blob, "answer");
    setBusy("Updating…");
    setErr("");
    try {
      setTicket(await post(`/api/c/${token}/${ticket.id}/answer`, f));
      answer.setBlob(null);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function sign(name: string, png: string) {
    const gps = await new Promise<string | undefined>((ok) =>
      navigator.geolocation
        ? navigator.geolocation.getCurrentPosition((p) => ok(`${p.coords.latitude.toFixed(5)},${p.coords.longitude.toFixed(5)}`), () => ok(undefined), { timeout: 4000 })
        : ok(undefined),
    );
    try {
      await post(`/api/c/${token}/${ticket!.id}/sign`, JSON.stringify({ name, signature: png, gps }));
      setStage("done");
    } catch (e) {
      setErr((e as Error).message);
    }
  }

  function reset() {
    note.setBlob(null);
    answer.setBlob(null);
    setPhotos([]);
    setTicket(null);
    key.current = "";
    setStage("capture");
  }

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col gap-6 bg-stone-900 px-5 py-6 text-stone-100">
      <header>
        <p className="text-xs font-semibold uppercase tracking-widest text-orange-500">Tagline · extra work</p>
        <h1 className="text-xl font-bold">{project}</h1>
        <p className="text-sm text-stone-400">GC: {gc}</p>
      </header>

      {stage === "capture" && (
        <>
          <div className="rounded-xl bg-stone-800 p-4 text-sm text-stone-300">
            Say <b>what</b> you did and <b>where</b>, <b>who</b> worked and <b>how long</b>, <b>materials</b> used, and <b>who told you</b> to do it.
          </div>
          <RecordButton r={note} label="Tap and describe the extra work" />
          <label className="block rounded-xl border-2 border-dashed border-stone-700 p-4 text-center text-stone-300">
            📷 {photos.length ? `${photos.length} photo(s) added` : "Add photos (up to 5)"}
            <input type="file" accept="image/*" capture="environment" multiple className="hidden" onChange={(e) => setPhotos([...photos, ...Array.from(e.target.files ?? [])].slice(0, 5))} />
          </label>
          <input value={foreman} onChange={(e) => setForeman(e.target.value)} placeholder="Your name" className="rounded-lg bg-stone-800 px-4 py-3" />
          <button disabled={!note.blob || note.recording || !!busy} onClick={submit} className={`${btn} bg-orange-600 text-white`}>
            {busy || "Send"}
          </button>
        </>
      )}

      {stage === "review" && ticket && (
        <>
          <section className="space-y-3 rounded-xl bg-stone-800 p-4">
            <p className="text-xs uppercase tracking-widest text-stone-400">T&M tag #{ticket.number}</p>
            {ticket.status === "failed" ? (
              <p className="text-amber-300">Saved. The office will finish this one by hand.</p>
            ) : (
              <>
                <p>{ticket.extraction?.summary}</p>
                <ul className="divide-y divide-stone-700 text-sm">
                  {ticket.lines.map((l) => (
                    <li key={l.id} className="py-2">
                      <div className="flex justify-between gap-3">
                        <span>{l.description}</span>
                        <span className="whitespace-nowrap font-mono">
                          {l.kind === "labor" ? `${l.qty} × ${l.hours_st + l.hours_ot} hr${l.hours_ot ? ` (${l.hours_ot} OT)` : ""}` : `${l.qty} ${l.unit}`}
                        </span>
                      </div>
                      <p className="text-xs italic text-stone-400">“{l.source_quote}”</p>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          {ticket.status === "needs_info" && ticket.question ? (
            <section className="space-y-4 rounded-xl border border-orange-500/50 bg-orange-950/40 p-4">
              <p className="font-semibold text-orange-300">One question: {ticket.question}</p>
              <RecordButton r={answer} label="Tap and answer" />
              <button disabled={!answer.blob || answer.recording || !!busy} onClick={sendAnswer} className={`${btn} bg-orange-600 text-white`}>
                {busy || "Send answer"}
              </button>
              <button onClick={() => setStage("sign")} className="w-full text-sm text-stone-400 underline">
                Skip. The office will fill it in.
              </button>
            </section>
          ) : (
            <button onClick={() => setStage("sign")} className={`${btn} bg-orange-600 text-white`}>
              Looks right. Get it signed
            </button>
          )}
        </>
      )}

      {stage === "sign" && (
        <section className="space-y-3">
          <p className="text-stone-300">Hand the phone to the GC superintendent to sign for the work above.</p>
          <SignaturePad onDone={sign} onSkip={() => setStage("done")} />
        </section>
      )}

      {stage === "done" && (
        <section className="space-y-4 text-center">
          <p className="text-5xl">✓</p>
          <p className="text-lg font-semibold">Tag #{ticket?.number} sent to the office.</p>
          <p className="text-sm text-stone-400">They'll price it and send the change order to {gc} today.</p>
          <button onClick={reset} className={`${btn} bg-stone-700`}>
            Record another
          </button>
        </section>
      )}

      {err && <p className="rounded-lg bg-red-950 p-3 text-sm text-red-300">{err}</p>}
    </main>
  );
}
