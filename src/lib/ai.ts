import { sql } from "./db";

// All LLM calls go through the Fireworks Nexus router with model "auto".
// With only a Fireworks key, auto routes across open-weight models (DeepSeek, GLM, Kimi, MiniMax).
const FW_URL = "https://api.fireworks.ai/inference/v1/chat/completions";
export const ROUTER_MODEL = process.env.TAGLINE_MODEL || "auto";
const FALLBACK_MODEL = "glm-5p3-flash";

type Content = string | Array<{ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } }>;
export type Msg = { role: "system" | "user" | "assistant"; content: Content };

async function logCall(row: {
  ticketId: string | null;
  step: string;
  provider: string;
  requested: string;
  served?: string | null;
  ms: number;
  inTok?: number;
  outTok?: number;
  cost?: number | null;
  ok: boolean;
  error?: string;
}) {
  await sql`insert into ai_calls (ticket_id, step, provider, requested_model, served_model, latency_ms, input_tokens, output_tokens, cost_usd, ok, error)
    values (${row.ticketId}, ${row.step}, ${row.provider}, ${row.requested}, ${row.served ?? null}, ${row.ms}, ${row.inTok ?? null},
            ${row.outTok ?? null}, ${row.cost ?? null}, ${row.ok}, ${row.error ?? null})`.catch(() => {});
}

async function once(model: string, messages: Msg[], json: boolean, maxTokens: number) {
  const res = await fetch(FW_URL, {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.FIREWORKS_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      max_tokens: maxTokens,
      temperature: 0,
      ...(json ? { response_format: { type: "json_object" } } : {}),
    }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`fireworks ${res.status}: ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

/** Chat completion via Nexus auto, with one retry and a pinned open-model fallback. Logs every attempt. */
export async function chat(opts: { ticketId: string | null; step: string; messages: Msg[]; json?: boolean; maxTokens?: number; model?: string }) {
  const models = [opts.model ?? ROUTER_MODEL, opts.model ?? ROUTER_MODEL, FALLBACK_MODEL];
  let lastErr: unknown;
  for (const model of models) {
    const t0 = Date.now();
    try {
      const r = await once(model, opts.messages, !!opts.json, opts.maxTokens ?? 2000);
      const text: string = r.choices?.[0]?.message?.content ?? "";
      // auto can route to a reasoning model that spends the whole budget thinking and returns no answer.
      if (!text.trim()) throw new Error(`empty reply from ${r.model} (finish_reason=${r.choices?.[0]?.finish_reason})`);
      await logCall({
        ticketId: opts.ticketId, step: opts.step, provider: "fireworks", requested: model, served: r.model, ms: Date.now() - t0,
        inTok: r.usage?.prompt_tokens, outTok: r.usage?.completion_tokens, cost: r.usage?.cost ?? null, ok: true,
      });
      return { text, servedModel: r.model as string };
    } catch (e) {
      lastErr = e;
      await logCall({ ticketId: opts.ticketId, step: opts.step, provider: "fireworks", requested: model, ms: Date.now() - t0, ok: false, error: String(e).slice(0, 500) });
    }
  }
  throw lastErr;
}

/** Speech-to-text with open-weight Whisper large-v3 (Hugging Face Inference). */
export async function transcribe(ticketId: string, audio: Uint8Array, mime: string) {
  const model = "openai/whisper-large-v3";
  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const t0 = Date.now();
    try {
      const res = await fetch(`https://router.huggingface.co/hf-inference/models/${model}`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.HF_TOKEN}`, "Content-Type": mime.split(";")[0] || "audio/webm" },
        body: audio as BodyInit,
        signal: AbortSignal.timeout(90_000),
      });
      if (!res.ok) throw new Error(`whisper ${res.status}: ${(await res.text()).slice(0, 300)}`);
      const j = (await res.json()) as { text: string };
      await logCall({ ticketId, step: "transcribe", provider: "huggingface", requested: model, served: model, ms: Date.now() - t0, ok: true });
      return j.text.trim();
    } catch (e) {
      lastErr = e;
      await logCall({ ticketId, step: "transcribe", provider: "huggingface", requested: model, ms: Date.now() - t0, ok: false, error: String(e).slice(0, 500) });
      await new Promise((r) => setTimeout(r, 1500 * (attempt + 1))); // cold starts return 503
    }
  }
  throw lastErr;
}

/** Pull the first JSON object out of a model reply (some models wrap it in prose or fences). */
export function parseJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end < start) throw new Error("no JSON object in reply");
  return JSON.parse(text.slice(start, end + 1));
}
