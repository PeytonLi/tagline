import Link from "next/link";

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
            Your foreman talks for 30 seconds. Tagline writes the change order, prices it, and chases the GC until it&apos;s signed. Same day, not 48.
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

        <div className="rise rise-3 mx-auto w-full max-w-xs">
          <div className="tag card rotate-2 px-6 pt-12 pb-6">
            <p className="text-center font-display text-xs font-bold tracking-[0.2em] text-ink-faint uppercase">T&amp;M tag #114</p>
            <p className="mt-3 text-center font-semibold">Relocated 4 outlets in Room 204 at the super&apos;s request.</p>
            <ul className="mt-4 divide-y divide-dashed divide-line border-t border-dashed border-line text-sm">
              <li className="flex justify-between py-2">
                <span>2 × Journeyman · 4 hrs</span>
                <span>$784</span>
              </li>
              <li className="flex justify-between py-2">
                <span>40 ft · 3/4&quot; EMT</span>
                <span>$74</span>
              </li>
              <li className="flex justify-between py-2">
                <span>4 ea · Boxes</span>
                <span>$27</span>
              </li>
            </ul>
            <div className="mt-3 flex items-center justify-between">
              <span className="pill bg-go-soft text-go">✓ Approved</span>
              <span className="font-display text-2xl font-extrabold">$990</span>
            </div>
          </div>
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
