import { sql, logEvent } from "@/lib/db";
import { bad, captureAllowed, fileBytes, projectByToken } from "@/lib/http";
import { processTicket } from "@/lib/pipeline";

export const maxDuration = 120;

/** Foreman submits a new field note: one audio file plus up to 5 photos. Idempotent on `key`. */
export async function POST(req: Request, ctx: RouteContext<"/api/c/[token]">) {
  const { token } = await ctx.params;
  const project = await projectByToken(token);
  if (!project) return bad("unknown capture link", 404);

  const form = await req.formData();
  const key = String(form.get("key") ?? "");
  if (key) {
    // Phone retried after a dropped connection: return the ticket we already made.
    const [dup] = await sql`select id, number, status, question, lines, error from tickets where idempotency_key = ${key}`;
    if (dup) return Response.json(dup);
  }
  if (!(await captureAllowed(project.id))) return bad("Too many tags from this job in the last hour. Try again later.", 429);
  let audio, photos;
  try {
    audio = await fileBytes(form.get("audio"));
    photos = (await Promise.all(form.getAll("photos").slice(0, 5).map(fileBytes))).filter((p) => p !== null);
  } catch (e) {
    return bad(String((e as Error).message), 413);
  }
  if (!audio) return bad("audio is required");

  const [t] = await sql`insert into tickets (project_id, foreman_name, idempotency_key)
    values (${project.id}, ${String(form.get("foreman") ?? "").slice(0, 80) || null}, ${key || null}) returning id`;
  const [a] = await sql`insert into media (ticket_id, kind, mime, bytes) values (${t.id}, 'audio', ${audio.mime}, ${audio.bytes}) returning id`;
  for (const p of photos) await sql`insert into media (ticket_id, kind, mime, bytes) values (${t.id}, 'photo', ${p.mime}, ${p.bytes})`;
  await logEvent(t.id, "captured", { photos: photos.length, audio_bytes: audio.bytes.length });

  return Response.json(await processTicket(t.id, a.id));
}
