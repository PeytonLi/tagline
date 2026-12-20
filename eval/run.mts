// Extraction eval: Nexus `auto` vs pinned open models on hand-labeled field notes.
// Usage: npx tsx --env-file=.env.local eval/run.mts [runs=3]
// Scores the extraction step (transcript -> line items). Pricing is deterministic code with its own unit tests.
import { readFileSync, writeFileSync } from "node:fs";
import { sql } from "../src/lib/db";
import { extract } from "../src/lib/extract";
import { loadRates } from "../src/lib/pipeline";
import { priceTicket, type Line } from "../src/lib/pricing";
import { toLines } from "../src/lib/extract";

type Exp = {
  labor: { code: string; workers: number; hours_st: number; hours_ot: number }[] | "skip";
  materials: { code: string | null; qty: number }[];
  equipment: { code: string; hours: number }[];
  ask: boolean;
};
const cases: { id: string; note: string; transcript: string; expect: Exp }[] = JSON.parse(readFileSync(new URL("./cases.json", import.meta.url), "utf8"));
const MODELS = ["auto", "deepseek-v4p1-flash", "glm-5p3", "kimi-k3", "gpt-oss-120b"];
const RUNS = Number(process.argv[2] ?? 3);
const COMPANY = "00000000-0000-0000-0000-000000000001";
const rates = await loadRates(COMPANY);
const company = { material_markup_pct: 15, overhead_profit_pct: 10 };
const eq = (a: number, b: number) => Math.abs(a - b) < 0.01;

function score(x: Awaited<ReturnType<typeof extract>>["extraction"], e: Exp) {
  let expected = 0, correct = 0, extra = 0;
  const miss: string[] = [];
  if (e.labor !== "skip") {
    for (const l of e.labor) {
      expected++;
      const got = x.labor.find((g) => g.code === l.code);
      if (got && eq(got.workers, l.workers) && eq(got.hours_st, l.hours_st) && eq(got.hours_ot ?? 0, l.hours_ot)) correct++;
      else miss.push(`labor ${l.code}: got ${got ? `${got.workers}×${got.hours_st}+${got.hours_ot}` : "none"}`);
    }
    extra += x.labor.filter((g) => !(e.labor as { code: string }[]).some((l) => l.code === g.code)).length;
  }
  for (const m of e.materials) {
    expected++;
    const got = x.materials.find((g) => g.code === m.code && eq(g.qty, m.qty));
    if (got) correct++;
    else miss.push(`material ${m.code}: got ${JSON.stringify(x.materials.map((g) => [g.code, g.qty]))}`);
  }
  extra += x.materials.filter((g) => !e.materials.some((m) => m.code === g.code)).length;
  for (const q of e.equipment) {
    expected++;
    if (x.equipment.some((g) => g.code === q.code && eq(g.hours, q.hours))) correct++;
    else miss.push(`equipment ${q.code}`);
  }
  extra += x.equipment.filter((g) => !e.equipment.some((q) => q.code === g.code)).length;
  const askedRight = !!x.question === e.ask;
  if (!askedRight) miss.push(e.ask ? "should have asked a question" : `asked needlessly: ${x.question}`);
  // A case is fully right when every expected line matches, nothing extra is billed, and the ask decision is right.
  return { expected, correct, extra, askedRight, perfect: correct === expected && extra === 0 && askedRight, miss };
}

type Row = { model: string; served: string; case: string; run: number; ms: number; ok: boolean; error?: string } & Partial<ReturnType<typeof score>> & { total_cents?: number };
const jobs = MODELS.flatMap((model) => cases.flatMap((c) => Array.from({ length: RUNS }, (_, run) => ({ model, c, run }))));
const rows: Row[] = [];
const started = new Date();
let next = 0;
async function worker() {
  while (next < jobs.length) {
    const { model, c, run } = jobs[next++];
    const t0 = Date.now();
    try {
      const { extraction } = await extract({ ticketId: null as never, transcript: c.transcript, rates, photoNotes: [], ctx: { project: "Riverside Medical - Level 2 TI", gc: "Apex Builders" }, model });
      const lines: Line[] = toLines(extraction, c.transcript, rates);
      const s = score(extraction, c.expect);
      rows.push({ model, served: "", case: c.id, run, ms: Date.now() - t0, ok: true, ...s, total_cents: priceTicket(lines, rates, company).totals.total_cents });
    } catch (e) {
      rows.push({ model, served: "", case: c.id, run, ms: Date.now() - t0, ok: false, error: String(e).slice(0, 200), perfect: false, expected: 0, correct: 0 });
    }
    process.stdout.write(".");
  }
}
await Promise.all(Array.from({ length: 6 }, worker));

// Cost and served model come from the ai_calls log written by the app's own chat() wrapper.
const calls = await sql`select requested_model, served_model, count(*)::int n, coalesce(sum(cost_usd),0)::float8 cost, avg(latency_ms)::int ms, sum(case when ok then 0 else 1 end)::int failed
  from ai_calls where ticket_id is null and step like 'extract%' and created_at >= ${started} group by 1, 2 order by 1, 2`;
await sql.end();

const summary = MODELS.map((m) => {
  const r = rows.filter((x) => x.model === m);
  const exp = r.reduce((a, x) => a + (x.expected ?? 0), 0);
  const cor = r.reduce((a, x) => a + (x.correct ?? 0), 0);
  const c = calls.filter((x) => x.requested_model === m);
  // consistency: share of cases where every run produced the same priced total
  const consistent = cases.filter((k) => new Set(r.filter((x) => x.case === k.id).map((x) => x.total_cents ?? -1)).size === 1).length;
  const sorted = r.map((x) => x.ms).sort((a, b) => a - b);
  return {
    model: m,
    served: [...new Set(c.map((x) => x.served_model).filter(Boolean))].join(", "),
    perfect_cases: `${r.filter((x) => x.perfect).length}/${r.length}`,
    line_accuracy: exp ? +(cor / exp).toFixed(3) : 0,
    extra_lines: r.reduce((a, x) => a + (x.extra ?? 0), 0),
    ask_accuracy: +(r.filter((x) => x.askedRight).length / r.length).toFixed(3),
    consistent_totals: `${consistent}/${cases.length}`,
    failures: r.filter((x) => !x.ok).length,
    p50_s: +(sorted[Math.floor(sorted.length / 2)] / 1000).toFixed(1),
    cost_per_note_usd: +(c.reduce((a, x) => a + x.cost, 0) / r.length).toFixed(5),
  };
});

console.log("\n");
console.table(summary);
const misses = rows.filter((x) => !x.perfect).map((x) => `${x.model} | ${x.case} #${x.run} | ${x.error ?? x.miss?.join("; ")}`);
console.log(misses.join("\n"));
writeFileSync(new URL("./results.json", import.meta.url), JSON.stringify({ ran_at: started.toISOString(), runs_per_case: RUNS, summary, calls, misses }, null, 2));
