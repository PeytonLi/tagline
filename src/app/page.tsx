import Link from "next/link";

const stats = [
  ["48 days", "average from field timesheet to signed change order"],
  ["77%", "of specialty contractors have written off change-order work"],
  ["53%", "of GCs cite missing backup when they cut a change order"],
];

const steps = [
  ["Talk", "The foreman records 30 seconds on their phone: what, where, who, how long, what materials, who asked. English or Spanish. Snaps photos."],
  ["Priced", "Whisper transcribes it. An open model on Fireworks extracts every line with the foreman's exact words as proof. Code, not AI, prices it against your contract rate sheet."],
  ["Signed", "If something's missing, Tagline asks one question. The GC super signs the T&M tag on the foreman's phone, on the spot."],
  ["Paid", "The office reviews and sends. The GC gets a PDF and a one-click approve link. Tagline follows up on day 3, 7 and 14 until it's answered."],
];

export default function Home() {
  return (
    <main className="flex-1">
      <section className="bg-stone-900 text-stone-100">
        <div className="mx-auto max-w-5xl px-6 py-20">
          <p className="text-sm font-semibold uppercase tracking-widest text-orange-500">Tagline</p>
          <h1 className="mt-4 max-w-3xl text-4xl font-bold leading-tight md:text-6xl">
            Extra work, priced and signed <span className="text-orange-500">the same day.</span>
          </h1>
          <p className="mt-6 max-w-2xl text-lg text-stone-300">
            For electrical, plumbing, HVAC and drywall subcontractors still running change orders on paper. Your foreman talks. Tagline turns it into a priced,
            documented change order request and chases the GC until it&apos;s signed.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link href="/c/demo-riverside" className="rounded-xl bg-orange-600 px-6 py-3 font-semibold text-white">
              Try the foreman app
            </Link>
            <Link href="/office" className="rounded-xl border border-stone-600 px-6 py-3 font-semibold">
              Open the office dashboard
            </Link>
          </div>
        </div>
      </section>

      <section className="mx-auto grid max-w-5xl gap-6 px-6 py-14 md:grid-cols-3">
        {stats.map(([n, l]) => (
          <div key={n}>
            <p className="text-4xl font-bold text-orange-600">{n}</p>
            <p className="mt-1 text-stone-600">{l}</p>
          </div>
        ))}
        <p className="text-xs text-stone-400 md:col-span-3">Dodge Data & Analytics for Clearstory, 2026 Subcontractor Change Order Report.</p>
      </section>

      <section className="mx-auto max-w-5xl px-6 pb-20">
        <div className="grid gap-4 md:grid-cols-4">
          {steps.map(([h, b], i) => (
            <div key={h} className="rounded-xl border border-stone-200 bg-white p-5">
              <p className="font-mono text-sm text-orange-600">0{i + 1}</p>
              <h2 className="mt-1 text-lg font-bold">{h}</h2>
              <p className="mt-2 text-sm text-stone-600">{b}</p>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
