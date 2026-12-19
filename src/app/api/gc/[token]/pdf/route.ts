import { sql } from "@/lib/db";
import { bad } from "@/lib/http";

export async function GET(_req: Request, ctx: RouteContext<"/api/gc/[token]/pdf">) {
  const { token } = await ctx.params;
  const [c] = await sql`select c.number, m.bytes from cors c join media m on m.id = c.pdf_media_id where c.gc_token = ${token}`;
  if (!c) return bad("not found", 404);
  return new Response(c.bytes, { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="${c.number}.pdf"` } });
}
