import { sql } from "@/lib/db";
import { bad } from "@/lib/http";

/** Office-only (behind proxy auth): serve an uploaded file. */
export async function GET(_req: Request, ctx: RouteContext<"/api/media/[id]">) {
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return bad("not found", 404);
  const [m] = await sql`select mime, bytes from media where id = ${id}`;
  if (!m) return bad("not found", 404);
  return new Response(m.bytes, { headers: { "Content-Type": m.mime, "Cache-Control": "private, max-age=3600" } });
}
