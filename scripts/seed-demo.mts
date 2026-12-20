// Reset the demo: wipe all tickets, then run real voice notes through the live pipeline.
// Usage: npx tsx --env-file=.env.local scripts/seed-demo.mts https://tagline-57z5.onrender.com <office-password>
import { readFileSync } from "node:fs";
import { sql } from "../src/lib/db";

const [base, pw] = process.argv.slice(2);
if (!base) throw new Error("usage: seed-demo.mts <base-url> [office-password]");
const office = { Authorization: `Basic ${Buffer.from(`office:${pw ?? ""}`).toString("base64")}`, "Content-Type": "application/json" };
const audio = (name: string) => new Blob([readFileSync(new URL(`../eval/audio/${name}.wav`, import.meta.url))], { type: "audio/wav" });

async function capture(name: string, foreman: string) {
  const f = new FormData();
  f.append("key", `demo-${name}-${Date.now()}`);
  f.append("foreman", foreman);
  f.append("audio", audio(name), `${name}.wav`);
  const r = await fetch(`${base}/api/c/demo-riverside`, { method: "POST", body: f });
  const t = await r.json();
  console.log(name, r.status, t.status, t.question ?? "");
  return t;
}
const sign = (id: string, name: string) =>
  fetch(`${base}/api/c/demo-riverside/${id}/sign`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    // 1x1 PNG stand-in; real signatures come from the phone's signature pad
    body: JSON.stringify({ name, signature: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==" }),
  });
const send = async (id: string) => (await fetch(`${base}/api/tickets/${id}`, { method: "POST", headers: office, body: JSON.stringify({ action: "send" }) })).json();

await sql`delete from tickets`; // cascades to media, cors, events, emails, ai_calls
console.log("wiped");

const lobby = await capture("lobby-lights", "Luis Ortega");
const gfci = await capture("breakroom-gfci", "Luis Ortega");
const conduit = await capture("conduit-repair", "Marco Diaz");
await capture("panel-move", "Marco Diaz"); // vague on crew: stays "Missing info"

await sign(lobby.id, "Sarah Kim");
const sentLobby = await send(lobby.id);
console.log("lobby sent", sentLobby.number ?? sentLobby.error);
if (sentLobby.gc_token) {
  const r = await fetch(`${base}/api/gc/${sentLobby.gc_token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ decision: "approved", name: "Sarah Kim" }) });
  console.log("lobby approved", r.status);
}
await sign(gfci.id, "Mike Torres");
const sentGfci = await send(gfci.id);
console.log("gfci sent", sentGfci.number ?? sentGfci.error);
await sign(conduit.id, "Dana Reyes"); // left "Ready to send" for the live demo
await sql.end();
