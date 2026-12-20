import { z } from "zod";
import { sql, logEvent } from "@/lib/db";
import { bad } from "@/lib/http";
import { reviseCor, sendCor, skipAhead } from "@/lib/cor";
import { processTicket } from "@/lib/pipeline";

export const maxDuration = 120;

const n = z.coerce.number().min(0).max(100_000);
const Lines = z.array(
  z.object({
    id: z.string(),
    kind: z.enum(["labor", "material", "equipment"]),
    code: z.string().nullable(),
    description: z.string().max(200),
    qty: n,
    hours_st: n,
    hours_ot: n,
    unit: z.string().max(20),
    source_quote: z.string().max(500),
    flag: z.string().nullable().optional(),
  }),
).max(100);

/** Office edits the line items before sending. Locked once the COR is sent. */
export async function PUT(req: Request, ctx: RouteContext<"/api/tickets/[id]">) {
  const { id } = await ctx.params;
  const body = await req.json();
  const parsed = Lines.safeParse(body.lines);
  if (!parsed.success) return bad(parsed.error.issues[0].message);
  const note = typeof body.note === "string" ? body.note.trim().slice(0, 2000) || null : undefined;
  const [t] = await sql`update tickets set lines = ${sql.json(parsed.data as never)}, office_edited = true, updated_at = now()
    ${note !== undefined ? sql`, gc_note = ${note}` : sql``}
    where id = ${id} and status not in ('sent','approved','disputed') returning id`;
  if (!t) return bad("ticket not found or already sent", 409);
  await logEvent(id, "lines_edited", { count: parsed.data.length });
  return Response.json({ ok: true });
}

/** Office actions: send the COR, revise a disputed one, re-run the AI pipeline, or (demo) skip time ahead to trigger follow-ups. */
export async function POST(req: Request, ctx: RouteContext<"/api/tickets/[id]">) {
  const { id } = await ctx.params;
  const { action, days } = (await req.json()) as { action: string; days?: number };
  try {
    if (action === "send") return Response.json(await sendCor(id));
    if (action === "retry") return Response.json(await processTicket(id, undefined, false, true));
    if (action === "revise") return Response.json(await reviseCor(id));
    if (action === "skip") return Response.json({ reminders: await skipAhead(id, Math.min(Math.max(Number(days) || 3, 1), 30)) });
  } catch (e) {
    return bad(String((e as Error).message), 409);
  }
  return bad("unknown action");
}
