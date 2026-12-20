import Link from "next/link";
import Demo from "./demo";

const steps = [
  ["🎙️", "Talk", "Foreman taps record and says what they did. 30 seconds."],
  ["🧾", "Priced", "Tagline writes the change order from your contract rates."],
  ["✍️", "Signed", "The GC super signs on the foreman's phone, on the spot."],
  ["💸", "Paid", "The GC approves in one click. Tagline chases until they do."],
];

export default function Home() {
  return (
    <main className="flex-1">
      <section className="mx-auto flex max-w-5xl flex-col gap-10 px-6 pt-10 pb-16 md:flex-row md:items-center md:pt-20">
        <div className="flex-1 space-y-6">
          <div className="rise flex items-center gap-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icon.svg" alt="" className="h-9 w-9" />
            <span className="font-display text-xl font-extrabold">Tagline</span>
          </div>
          <h1 className="rise rise-2 font-display text-5xl leading-[0.95] font-extrabold md:text-7xl">
            Get paid for
            <br />
            <span className="text-safety">extra work.</span>
          </h1>
          <p className="rise rise-3 max-w-md text-lg text-ink-soft">
            Your foreman talks for 30 seconds. Tagline writes the change order, prices it, and chases the GC until it&apos;s signed. Same day, not 48 days.
          </p>
          <div className="rise rise-4 flex flex-wrap gap-3">
            <Link href="/c/demo-riverside" className="btn-primary px-7 py-4 text-lg">
              Try it as a foreman
            </Link>
            <Link href="/office" className="btn-quiet px-7 py-4 text-lg">
              Office view
            </Link>
          </div>
        </div>

        <div className="flex-1">
          <Demo />
        </div>
      </section>

      <section className="border-y border-line bg-card/70">
        <div className="mx-auto grid max-w-5xl gap-8 px-6 py-12 sm:grid-cols-2 md:grid-cols-4">
          {steps.map(([icon, h, b]) => (
            <div key={h}>
              <p className="text-3xl">{icon}</p>
              <h2 className="mt-2 font-display text-xl font-bold">{h}</h2>
              <p className="mt-1 text-ink-soft">{b}</p>
            </div>
          ))}
        </div>
      </section>

      <section className="mx-auto max-w-5xl px-6 py-12">
        <details className="more card px-5">
          <summary>Why subcontractors need this</summary>
          <div className="grid gap-6 pb-5 sm:grid-cols-3">
            {[
              ["48 days", "from a field timesheet to a signed change order, on average"],
              ["77%", "of specialty contractors have written off change-order work"],
              ["53%", "of GCs cite missing backup when they cut a change order"],
            ].map(([n, l]) => (
              <div key={n}>
                <p className="font-display text-4xl font-extrabold text-safety">{n}</p>
                <p className="text-ink-soft">{l}</p>
              </div>
            ))}
            <p className="text-xs text-ink-faint sm:col-span-3">Source: Dodge Data &amp; Analytics for Clearstory, 2026 Subcontractor Change Order Report.</p>
          </div>
        </details>
      </section>
    </main>
  );
}
