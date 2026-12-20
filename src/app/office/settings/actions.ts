"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { officeAllowed } from "@/lib/auth";
import { z } from "zod";
import { chat, parseJson } from "@/lib/ai";
import { sql } from "@/lib/db";

// Server actions are reachable by POST from any route, so each one checks the office login itself.
// ponytail: one company per deployment (the office login); add company_id to the session for multi-tenant.
export async function company() {
  if (!officeAllowed((await headers()).get("authorization"))) throw new Error("Office login required");
  const [c] = await sql`select id, name, office_email, material_markup_pct::float8, overhead_profit_pct::float8 from companies order by created_at limit 1`;
  return c;
}

const str = (f: FormData, k: string, max = 120) => String(f.get(k) ?? "").trim().slice(0, max);
const pct = (f: FormData, k: string) => Math.min(Math.max(Number(f.get(k)) || 0, 0), 100);
const money = (f: FormData, k: string) => {
  const v = String(f.get(k) ?? "").trim();
  return v === "" ? null : Math.min(Math.max(Number(v) || 0, 0), 100_000);
};
const done = () => revalidatePath("/office/settings");

export async function saveCompany(f: FormData) {
  const c = await company();
  await sql`update companies set name = ${str(f, "name") || c.name}, office_email = ${str(f, "office_email") || null},
    material_markup_pct = ${pct(f, "markup")}, overhead_profit_pct = ${pct(f, "op")} where id = ${c.id}`;
  done();
}

export async function addProject(f: FormData) {
  const c = await company();
  const [name, gc, email] = [str(f, "name"), str(f, "gc_name"), str(f, "gc_pm_email")];
  if (!name || !gc || !/^\S+@\S+\.\S+$/.test(email)) return;
  await sql`insert into projects (company_id, name, gc_name, gc_pm_name, gc_pm_email, contract_no)
    values (${c.id}, ${name}, ${gc}, ${str(f, "gc_pm_name") || null}, ${email}, ${str(f, "contract_no") || null})`;
  done();
}

export async function updateProject(f: FormData) {
  const c = await company();
  const [name, gc, email] = [str(f, "name"), str(f, "gc_name"), str(f, "gc_pm_email")];
  if (!name || !gc || !/^\S+@\S+\.\S+$/.test(email)) return;
  await sql`update projects set name = ${name}, gc_name = ${gc}, gc_pm_name = ${str(f, "gc_pm_name") || null},
    gc_pm_email = ${email}, contract_no = ${str(f, "contract_no") || null} where id = ${str(f, "id", 40)} and company_id = ${c.id}`;
  done();
}

export async function saveRate(f: FormData) {
  const c = await company();
  const kind = str(f, "kind", 12);
  const label = str(f, "label");
  const unit = str(f, "unit", 10) || (kind === "material" ? "ea" : "hr");
  const st = money(f, "rate_st");
  if (!["labor", "material", "equipment"].includes(kind) || !label || st === null) return;
  const id = str(f, "id", 40);
  if (id) {
    await sql`update rate_items set label = ${label}, unit = ${unit}, rate_st = ${st}, rate_ot = ${money(f, "rate_ot")} where id = ${id} and company_id = ${c.id}`;
  } else {
    await upsertRate(c.id, { kind: kind as Rate["kind"], label, unit, rate_st: st, rate_ot: money(f, "rate_ot") });
  }
  done();
}

const Rate = z.object({
  kind: z.enum(["labor", "material", "equipment"]),
  label: z.string().trim().min(1).max(120),
  unit: z.string().trim().min(1).max(10),
  rate_st: z.coerce.number().min(0).max(100_000),
  rate_ot: z.coerce.number().min(0).max(100_000).nullable().catch(null),
});
type Rate = z.infer<typeof Rate>;

// The code is what the AI maps to; derive it from the label so nobody has to invent one.
const upsertRate = (companyId: string, r: Rate) => {
  const code = r.label.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "ITEM";
  return sql`insert into rate_items (company_id, kind, code, label, unit, rate_st, rate_ot)
    values (${companyId}, ${r.kind}, ${code}, ${r.label}, ${r.unit}, ${r.rate_st}, ${r.rate_ot})
    on conflict (company_id, code) do update set label = excluded.label, unit = excluded.unit, rate_st = excluded.rate_st, rate_ot = excluded.rate_ot`;
};

/** Read a photo or pasted text of a contract rate schedule. Returns rows for the office to confirm; saves nothing. */
export async function readRateSheet(input: { image?: string; text?: string }): Promise<{ items: Rate[]; error?: string }> {
  await company();
  if (!input.image && !input.text?.trim()) return { items: [], error: "Add a photo or paste the rates." };
  if (input.image && (!/^data:image\/(png|jpe?g|webp);base64,/.test(input.image) || input.image.length > 8_000_000)) return { items: [], error: "Use a JPG or PNG under 6 MB." };
  const ask = `This is a subcontractor's contract rate schedule (labor rates, material unit prices, equipment rates). List every rate.
Reply with ONLY JSON: {"items":[{"kind":"labor|material|equipment","label":"short plain name, e.g. Journeyman electrician, 3/4\" EMT conduit","unit":"hr for labor and equipment; ft, ea, lb, etc. for materials","rate_st":98,"rate_ot":147}]}
rate_st is the straight-time (or only) price as a number. rate_ot is the overtime hourly rate for labor if shown, else null. Skip headers, totals and anything that is not a rate.`;
  try {
    const { text } = await chat({
      ticketId: null, step: "rate-sheet", maxTokens: 6000, json: true,
      messages: [{ role: "user", content: input.image ? [{ type: "text", text: ask }, { type: "image_url", image_url: { url: input.image } }] : `${ask}\n\n"""${input.text!.slice(0, 20_000)}"""` }],
    });
    const raw = (parseJson(text) as { items?: unknown[] }).items ?? [];
    const items = raw.flatMap((r) => { const p = Rate.safeParse(r); return p.success ? [p.data] : []; }).slice(0, 200);
    return items.length ? { items } : { items, error: "Couldn't find any rates. Try a sharper photo." };
  } catch {
    return { items: [], error: "Couldn't read that. Try again or a sharper photo." };
  }
}

export async function importRates(items: Rate[]) {
  const c = await company();
  const ok = z.array(Rate).max(200).parse(items);
  for (const r of ok) await upsertRate(c.id, r);
  done();
  return ok.length;
}

export async function deleteRate(f: FormData) {
  const c = await company();
  await sql`delete from rate_items where id = ${str(f, "id", 40)} and company_id = ${c.id}`;
  done();
}
