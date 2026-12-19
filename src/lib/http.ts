import { sql } from "./db";

export const bad = (msg: string, status = 400) => Response.json({ error: msg }, { status });

const MAX_BYTES = 15 * 1024 * 1024; // a 5-minute voice note or a phone photo is well under this

export async function fileBytes(f: FormDataEntryValue | null) {
  if (!(f instanceof File) || f.size === 0) return null;
  if (f.size > MAX_BYTES) throw new Error(`${f.name || "file"} is over 15 MB`);
  return { bytes: Buffer.from(await f.arrayBuffer()), mime: f.type || "application/octet-stream" };
}

/** Resolve a foreman capture link. Returns the project, or null if the token is unknown. */
export async function projectByToken(token: string) {
  const [p] = await sql`select id, name, gc_name from projects where capture_token = ${token}`;
  return p ?? null;
}

/** A ticket the foreman can touch: must belong to the project behind their capture link. */
export async function foremanTicket(token: string, id: string) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [t] = await sql`select t.id from tickets t join projects p on p.id = t.project_id where t.id = ${id} and p.capture_token = ${token}`;
  return t ?? null;
}
