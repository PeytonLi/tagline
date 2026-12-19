import { sql, logEvent } from "@/lib/db";
import { bad, foremanTicket } from "@/lib/http";

/** GC superintendent signs the T&M tag on the foreman's phone. */
export async function POST(req: Request, ctx: RouteContext<"/api/c/[token]/[id]/sign">) {
  const { token, id } = await ctx.params;
  if (!(await foremanTicket(token, id))) return bad("not found", 404);
  const { name, signature, gps } = (await req.json()) as { name?: string; signature?: string; gps?: string };
  const m = /^data:(image\/png);base64,(.+)$/.exec(signature ?? "");
  if (!name?.trim() || !m) return bad("name and signature are required");
  const bytes = Buffer.from(m[2], "base64");
  if (bytes.length > 500_000) return bad("signature too large", 413);
  const [s] = await sql`insert into media (ticket_id, kind, mime, bytes) values (${id}, 'signature', ${m[1]}, ${bytes}) returning id`;
  await sql`update tickets set signed_by = ${name.trim().slice(0, 80)}, signed_at = now(), signature_media_id = ${s.id}, updated_at = now() where id = ${id}`;
  await logEvent(id, "tag_signed", { by: name.trim(), gps: gps ?? null });
  return Response.json({ ok: true });
}
