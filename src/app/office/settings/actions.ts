"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { officeAllowed } from "@/lib/auth";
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
    // The code is what the AI maps to; derive it from the label so nobody has to invent one.
    const code = label.toUpperCase().replace(/[^A-Z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 24) || "ITEM";
    await sql`insert into rate_items (company_id, kind, code, label, unit, rate_st, rate_ot)
      values (${c.id}, ${kind}, ${code}, ${label}, ${unit}, ${st}, ${money(f, "rate_ot")})
      on conflict (company_id, code) do update set label = excluded.label, unit = excluded.unit, rate_st = excluded.rate_st, rate_ot = excluded.rate_ot`;
  }
  done();
}

export async function deleteRate(f: FormData) {
  const c = await company();
  await sql`delete from rate_items where id = ${str(f, "id", 40)} and company_id = ${c.id}`;
  done();
}
