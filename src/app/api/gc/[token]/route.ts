import { decide } from "@/lib/cor";
import { bad } from "@/lib/http";

/** GC approves or disputes from the emailed link. No login: the unguessable token is the credential. */
export async function POST(req: Request, ctx: RouteContext<"/api/gc/[token]">) {
  const { token } = await ctx.params;
  const { decision, name, reason } = (await req.json()) as { decision?: string; name?: string; reason?: string };
  if (decision !== "approved" && decision !== "disputed") return bad("decision must be approved or disputed");
  if (!name?.trim()) return bad("name is required");
  if (decision === "disputed" && !reason?.trim()) return bad("a reason is required to dispute");
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  try {
    const c = await decide(token, { decision, name: name.trim().slice(0, 80), reason: reason?.trim().slice(0, 1000), ip });
    return Response.json({ decision: c.decision, decided_by: c.decided_by, decided_at: c.decided_at });
  } catch {
    return bad("not found", 404);
  }
}
