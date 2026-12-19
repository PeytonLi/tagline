import { runFollowups } from "@/lib/cor";
import { bad } from "@/lib/http";

/** Hourly follow-up sweep. Called by Render Cron (or pg_cron + pg_net) with `Authorization: Bearer $CRON_SECRET`. */
export async function POST(req: Request) {
  if (!process.env.CRON_SECRET || req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) return bad("unauthorized", 401);
  return Response.json({ reminders: await runFollowups() });
}
