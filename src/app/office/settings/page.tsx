import { sql } from "@/lib/db";
import { CopyLink } from "../ui";
import ImportRates from "./import";
import { addProject, company, deleteRate, saveCompany, saveRate, updateProject } from "./actions";

export const dynamic = "force-dynamic";

const KINDS = [
  { kind: "labor", title: "Labor", unit: "hr", hint: "Per hour" },
  { kind: "material", title: "Materials", unit: "ea", hint: "Per unit" },
  { kind: "equipment", title: "Equipment", unit: "hr", hint: "Per hour" },
] as const;

const small = "w-24 rounded-lg border-2 border-line bg-card px-2 py-1.5 text-right tabular-nums outline-none focus:border-safety";
const text = "min-w-0 flex-1 rounded-lg border-2 border-transparent bg-transparent px-2 py-1.5 outline-none hover:border-line focus:border-safety focus:bg-card";

function Section({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <section className="card rise space-y-4 p-5 md:p-6">
      <div>
        <h2 className="font-display text-xl font-bold">{title}</h2>
        <p className="text-sm text-ink-soft">{sub}</p>
      </div>
      {children}
    </section>
  );
}

function ProjectFields({ p }: { p?: Record<string, string | null> }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <input name="name" required defaultValue={p?.name ?? ""} placeholder="Project name" className="field" />
      <input name="gc_name" required defaultValue={p?.gc_name ?? ""} placeholder="General contractor" className="field" />
      <input name="gc_pm_name" defaultValue={p?.gc_pm_name ?? ""} placeholder="GC contact name" className="field" />
      <input name="gc_pm_email" type="email" required defaultValue={p?.gc_pm_email ?? ""} placeholder="GC contact email" className="field" />
      <input name="contract_no" defaultValue={p?.contract_no ?? ""} placeholder="Contract # (optional)" className="field sm:col-span-2" />
    </div>
  );
}

export default async function Settings() {
  const c = await company();
  const [projects, rates] = await Promise.all([
    sql`select id, name, gc_name, gc_pm_name, gc_pm_email, contract_no, capture_token from projects where company_id = ${c.id} order by created_at`,
    sql`select id, kind, label, unit, rate_st::float8, rate_ot::float8 from rate_items where company_id = ${c.id} order by kind, label`,
  ]);

  return (
    <main className="mx-auto w-full max-w-3xl space-y-5 px-5 py-8">
      <h1 className="font-display text-3xl font-extrabold">Settings</h1>

      <Section title="Projects" sub="Each project gets its own link. Text it to the foremen on that job.">
        <ul className="space-y-3">
          {projects.map((p) => (
            <li key={p.id} className="rounded-2xl border border-line p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate font-semibold">{p.name}</p>
                  <p className="truncate text-sm text-ink-faint">
                    {p.gc_name} · {p.gc_pm_email}
                  </p>
                </div>
                <CopyLink path={`/c/${p.capture_token}`} label="Copy foreman link" />
              </div>
              <details className="more">
                <summary className="!pb-0 text-sm">Edit project</summary>
                <form action={updateProject} className="space-y-3 pt-3">
                  <input type="hidden" name="id" value={p.id} />
                  <ProjectFields p={p} />
                  <button className="btn-quiet w-full">Save project</button>
                </form>
              </details>
            </li>
          ))}
        </ul>
        <details className="more border-t border-line" open={projects.length === 0}>
          <summary>+ Add a project</summary>
          <form action={addProject} className="space-y-3 pb-2">
            <ProjectFields />
            <button className="btn-primary w-full">Add project</button>
          </form>
        </details>
      </Section>

      <Section title="Rate sheet" sub="Your contract rates. Tagline prices every change order from these, never from guesses.">
        <ImportRates />
        {KINDS.map(({ kind, title, unit, hint }) => (
          <div key={kind} className="space-y-1">
            <div className="flex items-baseline justify-between px-2">
              <h3 className="font-semibold">{title}</h3>
              <span className="text-xs text-ink-faint">
                {hint}
                {kind === "labor" && " · overtime"}
              </span>
            </div>
            <ul className="divide-y divide-line rounded-2xl border border-line">
              {rates
                .filter((r) => r.kind === kind)
                .map((r) => (
                  <li key={r.id}>
                    <form action={saveRate} className="flex flex-wrap items-center gap-2 px-2 py-1.5">
                      <input type="hidden" name="id" value={r.id} />
                      <input type="hidden" name="kind" value={kind} />
                      <input name="label" defaultValue={r.label} aria-label="Name" className={text} />
                      {kind === "material" && <input name="unit" defaultValue={r.unit} aria-label="Unit" className="w-14 rounded-lg border-2 border-line bg-card px-2 py-1.5 text-center" />}
                      <label className="flex items-center gap-1 text-ink-faint">
                        $<input name="rate_st" type="number" step="0.01" min={0} defaultValue={r.rate_st} aria-label="Rate" className={small} />
                      </label>
                      {kind === "labor" && (
                        <label className="flex items-center gap-1 text-ink-faint">
                          $<input name="rate_ot" type="number" step="0.01" min={0} defaultValue={r.rate_ot ?? ""} placeholder="1.5×" aria-label="Overtime rate" className={small} />
                        </label>
                      )}
                      <button className="rounded-lg px-2 py-1.5 text-sm font-semibold text-safety-dark hover:bg-safety-soft">Save</button>
                      <button formAction={deleteRate} aria-label={`Delete ${r.label}`} className="rounded-lg px-2 py-1.5 text-ink-faint hover:text-stop">
                        ✕
                      </button>
                    </form>
                  </li>
                ))}
              <li>
                <form action={saveRate} className="flex flex-wrap items-center gap-2 bg-paper/50 px-2 py-1.5">
                  <input type="hidden" name="kind" value={kind} />
                  <input name="label" required placeholder={`+ Add ${title.toLowerCase().replace(/s$/, "")}`} aria-label="New item name" className={text} />
                  {kind === "material" && <input name="unit" placeholder={unit} aria-label="Unit" className="w-14 rounded-lg border-2 border-line bg-card px-2 py-1.5 text-center" />}
                  <label className="flex items-center gap-1 text-ink-faint">
                    $<input name="rate_st" type="number" step="0.01" min={0} required aria-label="Rate" className={small} />
                  </label>
                  {kind === "labor" && (
                    <label className="flex items-center gap-1 text-ink-faint">
                      $<input name="rate_ot" type="number" step="0.01" min={0} placeholder="1.5×" aria-label="Overtime rate" className={small} />
                    </label>
                  )}
                  <button className="rounded-lg px-2 py-1.5 text-sm font-semibold text-safety-dark hover:bg-safety-soft">Add</button>
                </form>
              </li>
            </ul>
          </div>
        ))}
      </Section>

      <Section title="Company" sub="Shown on every change order.">
        <form action={saveCompany} className="space-y-3">
          <input name="name" defaultValue={c.name} placeholder="Company name" className="field" />
          <label className="block space-y-1">
            <span className="text-sm text-ink-soft">Email me when a GC approves or disputes</span>
            <input name="office_email" type="email" defaultValue={c.office_email ?? ""} placeholder="office@yourcompany.com" className="field" />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="space-y-1">
              <span className="text-sm text-ink-soft">Material markup %</span>
              <input name="markup" type="number" step="0.1" min={0} max={100} defaultValue={c.material_markup_pct} className="field" />
            </label>
            <label className="space-y-1">
              <span className="text-sm text-ink-soft">Overhead & profit %</span>
              <input name="op" type="number" step="0.1" min={0} max={100} defaultValue={c.overhead_profit_pct} className="field" />
            </label>
          </div>
          <button className="btn-primary w-full">Save</button>
        </form>
      </Section>
    </main>
  );
}
