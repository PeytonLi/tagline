"use client";

import { useEffect, useRef, useState } from "react";

// A real note from the demo job, and the change order Tagline wrote from it (same numbers as the live app).
const WORDS =
  "Lobby, level 1. Sarah, the GC project manager, asked us to add 6 more 2x4 LED troffers. 2 journeymen, 4 hours each. We had the scissor lift for 4 hours.".split(" ");
const LINES = [
  ["2 × Journeyman · 4 hrs", 784],
  ["6 ea · 2x4 LED troffer", 708],
  ["4 hrs · Scissor lift", 180],
  ["Markup, overhead & profit", 284.02],
] as const;
const TOTAL = 1956.02;
const BARS = Array.from({ length: 34 }, (_, i) => 0.25 + Math.abs(Math.sin(i * 1.7) * Math.cos(i * 0.6)) * 0.75);

const money = (n: number) => n.toLocaleString("en-US", { style: "currency", currency: "USD" });

/** The landing hero: a voice note turns into a priced, approved change order, on a loop. */
export default function Demo() {
  const [t, setT] = useState(0); // animation clock in 100ms ticks
  const [playing, setPlaying] = useState(false);
  const audio = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    // Reduced motion: jump straight to the finished, approved tag.
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const id = setInterval(() => setT((x) => (still ? 150 : x >= 190 ? 0 : x + 1)), 100);
    return () => clearInterval(id);
  }, []);

  const words = Math.min(WORDS.length, Math.max(0, t - 6));
  const lineAt = (i: number) => 40 + i * 9;
  const shown = LINES.filter((_, i) => t >= lineAt(i)).length;
  const counting = Math.min(1, Math.max(0, (t - 78) / 14));
  const approved = t >= 100;

  return (
    <div className="relative mx-auto w-full max-w-sm">
      {/* the voice note */}
      <div className="card rise flex items-center gap-3 p-3 pr-4">
        <button
          aria-label={playing ? "Pause the sample note" : "Play the sample note"}
          onClick={() => (playing ? audio.current?.pause() : audio.current?.play())}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-safety text-white"
        >
          {playing ? "❚❚" : "▶"}
        </button>
        <div className="flex h-8 flex-1 items-center gap-[3px]">
          {BARS.map((h, i) => (
            <span
              key={i}
              className={`w-full rounded-full transition-colors ${i / BARS.length < words / WORDS.length ? "bg-safety" : "bg-line"}`}
              style={{ height: `${h * 100}%` }}
            />
          ))}
        </div>
        <span className="font-mono text-xs text-ink-faint">0:11</span>
        <audio ref={audio} src="/samples/lobby-lights.mp3" preload="none" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} />
      </div>
      <p className="mt-3 min-h-[4.5rem] px-2 text-sm text-ink-soft italic">
        {words > 0 && "“"}
        {WORDS.slice(0, words).join(" ")}
        {words > 0 && words < WORDS.length && <span className="ml-0.5 inline-block h-4 w-[2px] translate-y-0.5 animate-pulse bg-safety" />}
        {words === WORDS.length && "”"}
      </p>

      {/* the tag it becomes */}
      <div className={`tag card mt-2 rotate-[1.5deg] px-6 pt-12 pb-6 transition-all duration-500 ${t >= 34 ? "opacity-100" : "translate-y-3 opacity-0"}`}>
          {approved && (
        <div className="pop pointer-events-none absolute top-6 right-3 rotate-[-12deg] bg-card/70 rounded-lg border-4 border-go px-3 py-1 font-display text-xl font-extrabold tracking-widest text-go uppercase opacity-80">
          Approved
        </div>
      )}
        <p className="text-center font-display text-xs font-bold tracking-[0.2em] text-ink-faint uppercase">Change order · COR-001</p>
        <p className="mt-2 text-center font-semibold">Added 6 LED troffers in the Level 1 lobby at the GC PM&apos;s request.</p>
        <ul className="mt-4 divide-y divide-dashed divide-line border-t border-dashed border-line text-sm">
          {LINES.slice(0, shown).map(([label, amt]) => (
            <li key={label} className="rise flex justify-between py-2">
              <span>{label}</span>
              <span className="tabular-nums">{money(amt)}</span>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex min-h-8 items-center justify-between">
          {approved ? <span className="pop pill bg-go-soft text-go">✓ Approved by Sarah Kim</span> : <span className="text-xs text-ink-faint">{shown === LINES.length ? "Sent to Apex Builders" : "Pricing from your contract…"}</span>}
          <span className="font-display text-2xl font-extrabold tabular-nums">{money(TOTAL * counting)}</span>
        </div>
      </div>
    </div>
  );
}
