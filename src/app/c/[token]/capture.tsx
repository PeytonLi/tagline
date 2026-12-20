"use client";
/* eslint-disable react-hooks/set-state-in-effect -- effects here sync with browser APIs (recorder, localStorage, IndexedDB, object URLs) */

import { useEffect, useRef, useState } from "react";
import { plainLine } from "@/lib/pricing";

type Line = { id: string; kind: "labor" | "material" | "equipment"; description: string; qty: number; hours_st: number; hours_ot: number; unit: string; flag?: string | null };
type Ticket = { id: string; number: number; status: string; question: string | null; lines: Line[]; error: string | null; extraction?: { summary?: string } };
type Stage = "name" | "capture" | "working" | "review" | "sign" | "done";

const WORKING = ["Listening to your note…", "Writing up the tag…", "Matching your rate sheet…", "Almost done…"];
const MAX_SECS = 300; // 5-minute cap keeps notes focused and AI costs bounded

// A note recorded with no signal survives closing the tab: it waits in IndexedDB until it's sent.
type Pending = { key: string; foreman: string; audio: Blob; photos: File[] };
function idb<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest): Promise<T | undefined> {
  return new Promise((ok) => {
    const open = indexedDB.open("tagline", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("pending");
    open.onerror = () => ok(undefined);
    open.onsuccess = () => {
      const r = fn(open.result.transaction("pending", mode).objectStore("pending"));
      r.onsuccess = () => ok(r.result as T);
      r.onerror = () => ok(undefined);
    };
  });
}
const savePending = (p: Pending) => idb("readwrite", (s) => s.put(p, "note"));
const loadPending = () => idb<Pending>("readonly", (s) => s.get("note"));
const clearPending = () => idb("readwrite", (s) => s.delete("note"));

function useRecorder() {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [blob, setBlob] = useState<Blob | null>(null);
  const [url, setUrl] = useState("");
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    if (!rec) return;
    const t = setInterval(() => setSecs((s) => s + 1), 1000);
    return () => clearInterval(t);
  }, [rec]);
  useEffect(() => {
    if (secs >= MAX_SECS) rec?.stop();
  }, [secs, rec]);
  useEffect(() => {
    if (!blob) return setUrl("");
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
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
  return { recording: !!rec, blob, url, setBlob, secs, start, stop: () => rec?.stop() };
}

const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;

function MicIcon({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
      <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
    </svg>
  );
}

function RecordButton({ r, idle, size = "lg" }: { r: ReturnType<typeof useRecorder>; idle: string; size?: "lg" | "sm" }) {
  const [err, setErr] = useState("");
  const dim = size === "lg" ? "h-44 w-44" : "h-28 w-28";
  return (
    <div className="flex flex-col items-center gap-4">
      <button
        aria-label={r.recording ? "Stop recording" : "Start recording"}
        onClick={() => (r.recording ? r.stop() : r.start().catch(() => setErr("Allow the microphone in your browser settings, then try again.")))}
        className={`${dim} flex flex-col items-center justify-center rounded-full text-white transition active:scale-95 ${
          r.recording ? "ring bg-stop" : "bg-safety shadow-[0_8px_0_var(--color-safety-dark)] active:translate-y-1 active:shadow-[0_4px_0_var(--color-safety-dark)]"
        }`}
      >
        {r.recording ? (
          <>
            <span className="h-8 w-8 rounded-md bg-white" />
            <span className="mt-2 font-mono text-lg">{clock(r.secs)}</span>
            {r.secs >= MAX_SECS - 30 && <span className="text-xs">{MAX_SECS - r.secs}s left</span>}
          </>
        ) : (
          <MicIcon className={size === "lg" ? "h-14 w-14" : "h-10 w-10"} />
        )}
      </button>
      <p className="text-center text-lg font-semibold">{r.recording ? "Tap to stop" : r.blob ? "Got it ✓" : idle}</p>
      {r.url && !r.recording && (
        <div className="flex w-full items-center gap-2">
          <audio controls src={r.url} className="h-10 flex-1" />
          <button onClick={() => r.setBlob(null)} className="text-sm font-semibold text-ink-soft underline">
            Redo
          </button>
        </div>
      )}
      {err && <p className="rounded-xl bg-stop-soft px-4 py-2 text-sm text-stop">{err}</p>}
    </div>
  );
}

function SignaturePad({ onDone, onSkip }: { onDone: (name: string, png: string) => Promise<void>; onSkip: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [name, setName] = useState("");
  const [inked, setInked] = useState(false);
  const [busy, setBusy] = useState(false);
  function setup() {
    const c = ref.current!;
    c.width = c.offsetWidth * 2;
    c.height = c.offsetHeight * 2;
    const g = c.getContext("2d")!;
    g.scale(2, 2);
    g.lineWidth = 2.5;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.strokeStyle = "#1d1a16";
    setInked(false);
  }
  useEffect(setup, []);
  const pos = (e: React.PointerEvent) => {
    const b = ref.current!.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top] as const;
  };
  return (
    <div className="space-y-4">
      <div className="relative">
        <canvas
          ref={ref}
          aria-label="Signature pad"
          className="h-48 w-full touch-none rounded-2xl border-2 border-dashed border-ink-faint bg-card"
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
        {!inked && <p className="pointer-events-none absolute inset-0 flex items-center justify-center text-xl text-ink-faint">Sign here</p>}
        {inked && (
          <button onClick={setup} className="absolute top-2 right-3 text-sm font-semibold text-ink-soft underline">
            Clear
          </button>
        )}
      </div>
      <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className="field text-lg" />
      <button
        disabled={!name.trim() || !inked || busy}
        onClick={async () => {
          setBusy(true);
          await onDone(name, ref.current!.toDataURL("image/png")).finally(() => setBusy(false));
        }}
        className="btn-primary w-full py-4 text-lg"
      >
        {busy ? "Saving…" : "Sign"}
      </button>
      <button onClick={onSkip} className="w-full py-2 text-sm font-semibold text-ink-soft underline">
        Skip, no one here to sign
      </button>
    </div>
  );
}

export default function Capture({ token, project, gc, bot, signTicket }: { token: string; project: string; gc: string; bot: string | null; signTicket: string | null }) {
  const note = useRecorder();
  const answer = useRecorder();
  const [foreman, setForeman] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [thumbs, setThumbs] = useState<string[]>([]);
  const [ticket, setTicket] = useState<Ticket | null>(signTicket ? ({ id: signTicket } as Ticket) : null);
  const [stage, setStage] = useState<Stage>(signTicket ? "sign" : "capture");
  const [step, setStep] = useState(0);
  const [err, setErr] = useState("");
  const key = useRef("");

  useEffect(() => {
    const n = localStorage.getItem("tagline.foreman") ?? "";
    setForeman(n);
    if (signTicket) return; // opened from Telegram to collect a signature
    if (!n) setStage("name");
    // A note that never made it out last time: restore it and send it as soon as we're online.
    loadPending().then((p) => {
      if (!p) return;
      key.current = p.key;
      note.setBlob(p.audio);
      setPhotos(p.photos);
      if (navigator.onLine) setResume(true);
      else setErr("Your last note is saved on this phone. It sends when you have signal.");
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [resume, setResume] = useState(false);
  useEffect(() => {
    if (resume && note.blob) {
      setResume(false);
      submit();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resume, note.blob]);

  useEffect(() => {
    const urls = photos.map((p) => URL.createObjectURL(p));
    setThumbs(urls);
    return () => urls.forEach(URL.revokeObjectURL);
  }, [photos]);

  useEffect(() => {
    if (stage !== "working") return;
    setStep(0);
    const t = setInterval(() => setStep((s) => Math.min(s + 1, WORKING.length - 1)), 2200);
    return () => clearInterval(t);
  }, [stage]);

  async function post(url: string, body: FormData | string) {
    const res = await fetch(url, { method: "POST", body, headers: typeof body === "string" ? { "Content-Type": "application/json" } : undefined });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || "Connection problem");
    return j;
  }

  async function submit() {
    if (!note.blob) return;
    key.current ||= crypto.randomUUID();
    await savePending({ key: key.current, foreman, audio: note.blob, photos });
    const f = new FormData();
    f.append("key", key.current);
    f.append("foreman", foreman);
    f.append("audio", note.blob, "note");
    photos.forEach((p) => f.append("photos", p));
    setErr("");
    setStage("working");
    try {
      setTicket(await post(`/api/c/${token}`, f));
      await clearPending();
      setStage("review");
    } catch (e) {
      setStage("capture");
      setErr(navigator.onLine && (e as Error).message !== "Connection problem" ? (e as Error).message : "No signal? Your note is saved on this phone. It sends by itself when you're back online.");
    }
  }

  useEffect(() => {
    const retry = () => err && note.blob && stage === "capture" && submit();
    window.addEventListener("online", retry);
    return () => window.removeEventListener("online", retry);
  });

  async function sendAnswer() {
    if (!answer.blob || !ticket) return;
    const f = new FormData();
    f.append("audio", answer.blob, "answer");
    setErr("");
    setStage("working");
    try {
      setTicket(await post(`/api/c/${token}/${ticket.id}/answer`, f));
      answer.setBlob(null);
    } catch {
      setErr("Couldn't send your answer. Try again.");
    }
    setStage("review");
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
    } catch {
      setErr("Couldn't save the signature. Try again.");
    }
  }

  function reset() {
    clearPending();
    note.setBlob(null);
    answer.setBlob(null);
    setPhotos([]);
    setTicket(null);
    setErr("");
    key.current = "";
    setStage("capture");
  }

  const asking = ticket?.status === "needs_info" && ticket.question;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col px-5 pt-5 pb-8">
      <header className="mb-6 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-display text-xs font-bold tracking-[0.2em] text-safety uppercase">Tagline</p>
          <p className="truncate font-semibold">{project}</p>
        </div>
        {foreman && stage === "capture" && (
          <button onClick={() => setStage("name")} className="shrink-0 rounded-full bg-card px-3 py-1.5 text-sm font-semibold text-ink-soft">
            {foreman.split(" ")[0]} ✎
          </button>
        )}
      </header>

      {stage === "name" && (
        <section className="rise flex flex-1 flex-col justify-center gap-5">
          <h1 className="font-display text-4xl leading-tight font-extrabold">What&apos;s your name?</h1>
          <p className="text-ink-soft">So the office knows who sent the tag.</p>
          <input autoFocus value={foreman} onChange={(e) => setForeman(e.target.value)} placeholder="First and last name" autoComplete="name" className="field text-lg" />
          <button
            disabled={!foreman.trim()}
            onClick={() => {
              localStorage.setItem("tagline.foreman", foreman.trim());
              setStage("capture");
            }}
            className="btn-primary py-4 text-lg"
          >
            Continue
          </button>
        </section>
      )}

      {stage === "capture" && (
        <section className="flex flex-1 flex-col gap-6">
          <div className="rise text-center">
            <h1 className="font-display text-4xl leading-tight font-extrabold">Did extra work?</h1>
            <p className="mt-1 text-ink-soft">Tap and tell us about it.</p>
          </div>

          <div className="rise rise-2">
            <RecordButton r={note} idle="Tap to record" />
            {!note.blob && !note.recording && (
              <button
                onClick={async () => note.setBlob(await (await fetch("/samples/lobby-lights.mp3")).blob())}
                className="mx-auto mt-2 block text-sm font-semibold text-ink-faint underline"
              >
                No mic? Try a sample note
              </button>
            )}
          </div>

          <details className="more rise rise-3 card px-5">
            <summary>What should I say?</summary>
            <ul className="space-y-1.5 pb-4 text-ink-soft">
              <li>
                📍 <b className="text-ink">Where</b> and <b className="text-ink">what</b> you did
              </li>
              <li>
                👷 <b className="text-ink">Who</b> worked and <b className="text-ink">how long</b>
              </li>
              <li>
                🧰 <b className="text-ink">Materials</b> you used
              </li>
              <li>
                🗣️ <b className="text-ink">Who asked</b> you to do it
              </li>
              <li className="pt-2 text-sm">English or Spanish is fine.</li>
              <li className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-sm font-semibold">
                <label className="cursor-pointer underline">
                  Upload a recording
                  <input type="file" accept="audio/*" className="sr-only" onChange={(e) => e.target.files?.[0] && note.setBlob(e.target.files[0])} />
                </label>
                {bot && (
                  <a href={`https://t.me/${bot}?start=${token}`} className="underline">
                    Use Telegram instead
                  </a>
                )}
              </li>
            </ul>
          </details>

          <div className="rise rise-4 flex gap-3 overflow-x-auto pb-1">
            {thumbs.map((u, i) => (
              <div key={u} className="relative shrink-0">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={u} alt={`Photo ${i + 1}`} className="h-20 w-20 rounded-2xl object-cover" />
                <button
                  aria-label="Remove photo"
                  onClick={() => setPhotos(photos.filter((_, j) => j !== i))}
                  className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-ink text-xs text-white"
                >
                  ✕
                </button>
              </div>
            ))}
            {photos.length < 5 && (
              <label className="flex h-20 shrink-0 cursor-pointer items-center gap-2 rounded-2xl border-2 border-dashed border-ink-faint px-5 font-semibold text-ink-soft">
                📷 {photos.length ? "Add" : "Add photos"}
                <input
                  type="file"
                  accept="image/*"
                  capture="environment"
                  multiple
                  className="sr-only"
                  onChange={(e) => setPhotos([...photos, ...Array.from(e.target.files ?? [])].slice(0, 5))}
                />
              </label>
            )}
          </div>

          {err && <p className="rounded-2xl bg-warn-soft p-4 text-sm font-medium text-ink">{err}</p>}

          <div className="mt-auto">
            <button disabled={!note.blob || note.recording} onClick={submit} className="btn-primary w-full py-5 text-xl">
              Send
            </button>
          </div>
        </section>
      )}

      {stage === "working" && (
        <section className="flex flex-1 flex-col items-center justify-center gap-6 text-center">
          <div className="ring flex h-24 w-24 items-center justify-center rounded-full bg-safety text-white">
            <MicIcon className="h-10 w-10" />
          </div>
          <p key={step} className="rise font-display text-2xl font-bold">
            {WORKING[step]}
          </p>
          <p className="text-sm text-ink-faint">About 10 seconds</p>
        </section>
      )}

      {stage === "review" && ticket && (
        <section className="flex flex-1 flex-col gap-5">
          <div className="rise tag card px-6 pt-12 pb-6">
            <p className="text-center font-display text-xs font-bold tracking-[0.2em] text-ink-faint uppercase">T&amp;M tag #{ticket.number}</p>
            {ticket.status === "failed" ? (
              <p className="mt-4 text-center text-lg">Saved ✓ The office will finish this one.</p>
            ) : (
              <>
                <p className="mt-3 text-center text-lg leading-snug font-semibold">{ticket.extraction?.summary}</p>
                <ul className="mt-5 divide-y divide-dashed divide-line border-t border-dashed border-line">
                  {ticket.lines.map((l) => (
                    <li key={l.id} className="py-2.5">
                      {plainLine(l)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          {asking ? (
            <div className="rise rise-2 card space-y-5 border-safety/40 bg-safety-soft p-5">
              <p className="text-lg font-semibold">
                <span className="mb-1 block font-display text-sm tracking-widest text-safety-dark uppercase">Quick question</span>
                {ticket.question}
              </p>
              <RecordButton r={answer} idle="Tap to answer" size="sm" />
              <button disabled={!answer.blob || answer.recording} onClick={sendAnswer} className="btn-primary w-full py-4 text-lg">
                Send answer
              </button>
              <button onClick={() => setStage("sign")} className="w-full text-sm font-semibold text-ink-soft underline">
                Skip, the office will fix it
              </button>
            </div>
          ) : (
            <div className="mt-auto space-y-3">
              <button onClick={() => setStage("sign")} className="btn-primary w-full py-5 text-xl">
                Looks right
              </button>
              <button onClick={reset} className="w-full text-sm font-semibold text-ink-soft underline">
                Something&apos;s wrong, record again
              </button>
            </div>
          )}
          {err && <p className="rounded-2xl bg-warn-soft p-4 text-sm font-medium">{err}</p>}
        </section>
      )}

      {stage === "sign" && (
        <section className="rise flex flex-1 flex-col gap-5">
          <div>
            <h1 className="font-display text-3xl leading-tight font-extrabold">Hand the phone to the GC super</h1>
            <p className="mt-1 text-ink-soft">They sign to confirm the work was done.</p>
          </div>
          <SignaturePad onDone={sign} onSkip={() => setStage("done")} />
          {err && <p className="rounded-2xl bg-warn-soft p-4 text-sm font-medium">{err}</p>}
        </section>
      )}

      {stage === "done" && (
        <section className="flex flex-1 flex-col items-center justify-center gap-4 text-center">
          <div className="pop flex h-28 w-28 items-center justify-center rounded-full bg-go text-6xl text-white">✓</div>
          <h1 className="rise font-display text-3xl font-extrabold">Sent to the office</h1>
          <p className="rise rise-2 max-w-xs text-ink-soft">They&apos;ll send it to {gc} for approval today.</p>
          <button onClick={reset} className="btn-quiet rise rise-3 mt-6 w-full py-4 text-lg">
            Record another
          </button>
        </section>
      )}
    </main>
  );
}
