import { sql } from "@/lib/db";
import { bad, fileBytes, foremanTicket } from "@/lib/http";
import { processTicket } from "@/lib/pipeline";

export const maxDuration = 120;

/** Foreman answers the clarifying question by voice; the answer is appended to the transcript. */
export async function POST(req: Request, ctx: RouteContext<"/api/c/[token]/[id]/answer">) {
  const { token, id } = await ctx.params;
  if (!(await foremanTicket(token, id))) return bad("not found", 404);
  const audio = await fileBytes((await req.formData()).get("audio")).catch(() => null);
  if (!audio) return bad("audio is required");
  const [a] = await sql`insert into media (ticket_id, kind, mime, bytes) values (${id}, 'audio', ${audio.mime}, ${audio.bytes}) returning id`;
  return Response.json(await processTicket(id, a.id, true));
}
