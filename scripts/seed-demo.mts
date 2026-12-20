// Reset the demo: wipe all tickets, then run real voice notes through the live pipeline.
// Usage: npx tsx --env-file=.env.local scripts/seed-demo.mts https://tagline-57z5.onrender.com <office-password>
import { readFileSync } from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { sql } from "../src/lib/db";

const [base, pw] = process.argv.slice(2);
if (!base) throw new Error("usage: seed-demo.mts <base-url> [office-password]");
const office = { Authorization: `Basic ${Buffer.from(`office:${pw ?? ""}`).toString("base64")}`, "Content-Type": "application/json" };
const audio = (name: string) => new Blob([readFileSync(new URL(`../eval/audio/${name}.wav`, import.meta.url))], { type: "audio/wav" });

/** Draw a handwriting-like scribble for `name` as a grayscale PNG, so demo signatures look real. */
function signaturePng(name: string) {
  const W = 360, H = 100;
  const px = new Uint8Array(W * H).fill(255);
  const dot = (x: number, y: number) => {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      const xi = Math.round(x + dx), yi = Math.round(y + dy);
      if (xi >= 0 && xi < W && yi >= 0 && yi < H) px[yi * W + xi] = 29;
    }
  };
  let seed = [...name].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 2 ** 31, 7);
  const rnd = () => (seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31;
  let x = 20;
  [...name].forEach((ch, i) => {
    if (ch === " ") return void (x += 10);
    const big = i === 0 || name[i - 1] === " " ? 1.8 : 1; // capitals are taller loops
    const amp = (10 + rnd() * 10) * big, w = 14 + rnd() * 8, ph = rnd() * Math.PI;
    for (let s = 0; s <= 60; s++) {
      const u = s / 60;
      dot(x + u * w + Math.sin(u * Math.PI * 2 + ph) * 4, 60 - Math.sin(u * Math.PI) * amp + Math.cos(u * Math.PI * 3 + ph) * 3);
    }
    x += w;
  });
  for (let s = 0; s < Math.min(x, W - 30); s += 0.5) dot(15 + s, 76 + Math.sin(s / 25) * 3); // underline flourish
  const raw = Buffer.alloc((W + 1) * H);
  for (let y = 0; y < H; y++) raw.set(px.subarray(y * W, y * W + W), y * (W + 1) + 1);
  const chunk = (type: string, data: Buffer) => {
    const t = Buffer.concat([Buffer.from(type), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(t));
    return Buffer.concat([len, t, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // 8-bit grayscale
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
  return `data:image/png;base64,${png.toString("base64")}`;
}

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
  fetch(`${base}/api/c/demo-riverside/${id}/sign`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, signature: signaturePng(name) }) });
const send = async (id: string) => (await fetch(`${base}/api/tickets/${id}`, { method: "POST", headers: office, body: JSON.stringify({ action: "send" }) })).json();
const gc = (token: string, body: object) => fetch(`${base}/api/gc/${token}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

if (process.argv.includes("--sig")) {
  // Preview a signature: npx tsx scripts/seed-demo.mts x --sig > sig.txt
  console.log(signaturePng("Sarah Kim"));
  process.exit(0);
}

await sql`delete from tickets`; // cascades to media, cors, events, emails, ai_calls
await sql`delete from telegram_chats`;
await sql`select setval('tickets_number_seq', 1, false)`; // first tag is COR-001
console.log("wiped");

const lobby = await capture("lobby-lights", "Luis Ortega");
const gfci = await capture("breakroom-gfci", "Luis Ortega");
const exits = await capture("exit-signs", "Luis Ortega");
const conduit = await capture("conduit-repair", "Marco Diaz");
await capture("panel-move", "Marco Diaz"); // vague on crew: stays "Missing info"

await sign(lobby.id, "Sarah Kim");
const a = await send(lobby.id);
console.log("lobby", a.number ?? a.error, (await gc(a.gc_token, { decision: "approved", name: "Sarah Kim" })).status);

await sign(gfci.id, "Mike Torres");
const b = await send(gfci.id);
console.log("gfci", b.number ?? b.error); // left "Waiting on GC"

await sign(exits.id, "Dana Reyes");
const c = await send(exits.id);
const reason = "We never approved Saturday overtime for this. Please bill straight time only.";
console.log("exits", c.number ?? c.error, (await gc(c.gc_token, { decision: "disputed", name: "Dana Reyes", reason })).status);

await sign(conduit.id, "Dana Reyes"); // left "Ready to send" for the live demo
await sql.end();
