import { z } from "zod";
import { chat, parseJson } from "./ai";
import type { Line, RateItem } from "./pricing";

const num = z.coerce.number().min(0).max(10_000);
const quote = z.string().min(3);

export const Extraction = z.object({
  language: z.string().default("en"),
  summary: z.string(),
  location: z.string().nullable().default(null),
  authorized_by: z.string().nullable().default(null),
  work_date: z.string().nullable().default(null),
  labor: z.array(z.object({ code: z.string().nullable(), workers: num, hours_st: num, hours_ot: num.default(0), source_quote: quote })).default([]),
  materials: z.array(z.object({ code: z.string().nullable(), description: z.string(), qty: num, unit: z.string(), source_quote: quote })).default([]),
  equipment: z.array(z.object({ code: z.string().nullable(), description: z.string(), hours: num, source_quote: quote })).default([]),
  missing: z.array(z.string()).default([]),
  question: z.string().nullable().default(null),
});
export type Extraction = z.infer<typeof Extraction>;

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim();

/** True if the quote appears in the transcript: exact after normalizing, or >=80% of its words appear. */
export function quoteFound(q: string, transcript: string) {
  const nq = norm(q);
  const nt = norm(transcript);
  if (nt.includes(nq)) return true;
  const words = nq.split(" ").filter(Boolean);
  const tw = new Set(nt.split(" "));
  return words.length > 0 && words.filter((w) => tw.has(w)).length / words.length >= 0.8;
}

function prompt(transcript: string, rates: RateItem[], photoNotes: string[], ctx: { project: string; gc: string }) {
  const sheet = rates.map((r) => `${r.code} | ${r.kind} | ${r.label} | per ${r.unit}`).join("\n");
  return `You turn a construction foreman's spoken field note into a time-and-materials (T&M) record for extra work.
Project: ${ctx.project}. General contractor: ${ctx.gc}.

CONTRACT RATE SHEET (code | kind | label | unit):
${sheet}

PHOTO NOTES (supporting evidence only; never bill an item that only appears in a photo):
${photoNotes.length ? photoNotes.map((p, i) => `photo ${i + 1}: ${p}`).join("\n") : "none"}

FIELD NOTE TRANSCRIPT (may be English, Spanish, or mixed):
"""${transcript}"""

Rules:
- Extract ONLY what the foreman said. Do not invent quantities, people, or hours.
- Every labor/material/equipment entry MUST include source_quote: a short phrase copied word-for-word from the transcript that supports it.
- Map each entry to a rate sheet code. Use code null if nothing on the sheet matches.
- Labor: one entry per trade class. workers = number of people in that class; hours_st/hours_ot = hours PER WORKER.
  Convert time ranges to hours (e.g. "seven to eleven thirty" = 4.5). Count overtime only if the foreman says overtime/OT/time and a half/after hours, or a worker exceeds 8 hours.
  "me" or "I" means the foreman (code FOREMAN) unless they say their trade class.
- Generic names map to the rate sheet when there is exactly one plausible item of that kind (e.g. "boxes" -> the only box on the sheet, "MC" -> the only MC cable). If the item is clearly not on the sheet (e.g. "floor boxes"), use code null: the office prices it. Never ask the foreman about prices, rates, part numbers or product specs.
- Ask a "question" ONLY when billing is impossible without it: nobody said who worked (number/class of workers), no hours were given, or a material was mentioned with no quantity. Write ONE short, friendly question in the language they spoke and list the gap in "missing".
- NEVER ask about the date, the exact location, prices, box types, or anything else that does not change the quantities. If nothing billable is missing, question = null.
- summary: ONE short sentence (max 15 words) in English saying what was done and where, e.g. "Relocated 4 outlets in Room 204 at the GC super's request." No crew or hours in the summary.

Reply with ONLY a JSON object:
{"language":"en|es|mixed","summary":"...","location":"... or null","authorized_by":"name/role or null","work_date":"as said, or null",
 "labor":[{"code":"JOURNEYMAN","workers":1,"hours_st":3.5,"hours_ot":0,"source_quote":"..."}],
 "materials":[{"code":"EMT-075","description":"3/4 inch EMT","qty":40,"unit":"ft","source_quote":"..."}],
 "equipment":[{"code":"LIFT-SCISSOR","description":"scissor lift","hours":2,"source_quote":"..."}],
 "missing":["..."],"question":"... or null"}`;
}

/** Extract structured T&M data. Validates schema and source quotes; retries once with the errors fed back. */
export async function extract(opts: {
  ticketId: string;
  transcript: string;
  rates: RateItem[];
  photoNotes: string[];
  ctx: { project: string; gc: string };
  model?: string; // evals pin a model; production uses Nexus auto
}) {
  const messages = [{ role: "user" as const, content: prompt(opts.transcript, opts.rates, opts.photoNotes, opts.ctx) }];
  let problems: string[] = [];
  let result: Extraction | null = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { text } = await chat({ ticketId: opts.ticketId, step: attempt ? "extract-retry" : "extract", messages, json: true, maxTokens: 3000, model: opts.model });
    problems = [];
    try {
      const parsed = Extraction.safeParse(parseJson(text));
      if (!parsed.success) {
        problems = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`);
      } else {
        result = parsed.data;
        const codes = new Set(opts.rates.map((r) => r.code));
        for (const [i, l] of [...result.labor, ...result.materials, ...result.equipment].entries()) {
          if (!quoteFound(l.source_quote, opts.transcript)) problems.push(`entry ${i}: source_quote "${l.source_quote}" is not in the transcript`);
          if (l.code && !codes.has(l.code)) problems.push(`entry ${i}: code ${l.code} is not on the rate sheet`);
        }
      }
    } catch (e) {
      problems = [String(e)];
    }
    if (result && problems.length === 0) break;
    messages.push({ role: "assistant" as never, content: text }, { role: "user", content: `Fix these problems and reply with the corrected JSON only:\n- ${problems.join("\n- ")}` });
  }
  if (!result) throw new Error(`extraction failed: ${problems.join("; ")}`);
  return { extraction: result, problems };
}

/** Turn an extraction into editable line items, flagging anything that failed validation. */
export function toLines(x: Extraction, transcript: string, rates: RateItem[]): Line[] {
  const codes = new Set(rates.map((r) => r.code));
  const flag = (q: string, code: string | null) =>
    !quoteFound(q, transcript) ? "Quote not found in transcript: verify" : code && !codes.has(code) ? "Unknown rate code" : null;
  const label = (code: string | null) => rates.find((r) => r.code === code)?.label;
  let n = 0;
  const id = () => `L${++n}`;
  return [
    ...x.labor.map((l) => ({
      id: id(), kind: "labor" as const, code: l.code, description: label(l.code) ?? "Labor", qty: l.workers, hours_st: l.hours_st,
      hours_ot: l.hours_ot, unit: "hr", source_quote: l.source_quote, flag: flag(l.source_quote, l.code) ?? (l.hours_st + l.hours_ot === 0 ? "No hours given" : null),
    })),
    ...x.materials.map((m) => ({
      id: id(), kind: "material" as const, code: m.code, description: label(m.code) ?? m.description, qty: m.qty, hours_st: 0, hours_ot: 0,
      unit: m.unit, source_quote: m.source_quote, flag: flag(m.source_quote, m.code),
    })),
    ...x.equipment.map((e) => ({
      id: id(), kind: "equipment" as const, code: e.code, description: label(e.code) ?? e.description, qty: e.hours, hours_st: 0, hours_ot: 0,
      unit: "hr", source_quote: e.source_quote, flag: flag(e.source_quote, e.code),
    })),
  ];
}

/** Describe a jobsite photo as evidence. */
export async function describePhoto(ticketId: string, dataUrl: string) {
  const { text } = await chat({
    ticketId,
    step: "photo",
    maxTokens: 1500,
    messages: [
      {
        role: "user",
        content: [
          { type: "text", text: "This is a construction jobsite photo attached as backup for extra work. In one or two sentences, describe what work or materials are visible (fixtures, conduit, boxes, quantities, labels you can read). Be factual; say 'unclear' if you cannot tell." },
          { type: "image_url", image_url: { url: dataUrl } },
        ],
      },
    ],
  });
  return text.trim();
}
