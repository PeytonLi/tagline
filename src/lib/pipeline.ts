import { sql, logEvent } from "./db";
import { transcribe } from "./ai";
import { describePhoto, extract, toLines } from "./extract";
import type { RateItem } from "./pricing";

const MAX_QUESTIONS = 2;

export async function loadRates(companyId: string): Promise<RateItem[]> {
  const rows = await sql`select kind, code, label, unit, rate_st::float8, rate_ot::float8 from rate_items where company_id = ${companyId} order by kind, code`;
  return rows as unknown as RateItem[];
}

/**
 * Run the AI pipeline on a ticket: transcribe new audio (appending answers to the transcript),
 * caption new photos, extract line items, and decide whether to ask the foreman a question.
 */
export async function processTicket(ticketId: string, newAudioId?: string, isAnswer = false, overwriteEdits = false) {
  const [t] = await sql`select t.*, p.name as project_name, p.gc_name, p.company_id
    from tickets t join projects p on p.id = t.project_id where t.id = ${ticketId}`;
  try {
    let transcript: string = t.transcript ?? "";
    if (newAudioId) {
      const [m] = await sql`select bytes, mime from media where id = ${newAudioId}`;
      const text = await transcribe(ticketId, m.bytes, m.mime);
      transcript = isAnswer ? `${transcript}\n[Follow-up answer] ${text}` : text;
      await sql`update tickets set transcript = ${transcript}, updated_at = now() where id = ${ticketId}`;
      await logEvent(ticketId, isAnswer ? "answer_transcribed" : "transcribed", { chars: text.length });
    }

    const photos = await sql`select id, mime, encode(bytes, 'base64') as b64, caption from media where ticket_id = ${ticketId} and kind = 'photo' order by created_at`;
    await Promise.all(
      photos
        .filter((p) => !p.caption)
        .map(async (p) => {
          const caption = await describePhoto(ticketId, `data:${p.mime};base64,${p.b64}`).catch(() => "Photo attached (AI description unavailable)");
          p.caption = caption;
          await sql`update media set caption = ${caption} where id = ${p.id}`;
        }),
    );

    const rates = await loadRates(t.company_id);
    const { extraction, problems } = await extract({
      ticketId,
      transcript,
      rates,
      photoNotes: photos.map((p) => p.caption as string),
      ctx: { project: t.project_name, gc: t.gc_name },
    });
    // Office edits win: a foreman's late answer must not silently replace lines the office already fixed.
    const keep = t.office_edited && !overwriteEdits;
    const lines = keep ? t.lines : toLines(extraction, transcript, rates);
    const [{ n: asked }] = await sql`select count(*)::int as n from events where ticket_id = ${ticketId} and type = 'question_asked'`;
    const ask = extraction.question && asked < MAX_QUESTIONS ? extraction.question : null;
    await sql`update tickets set extraction = ${sql.json(extraction as never)}, lines = ${sql.json(lines as never)}, office_edited = ${keep},
      language = ${extraction.language}, question = ${ask}, status = ${ask ? "needs_info" : "ready"}, error = null, updated_at = now()
      where id = ${ticketId}`;
    if (ask) await logEvent(ticketId, "question_asked", { question: ask });
    await logEvent(ticketId, keep ? "extracted_kept_edits" : "extracted", { lines: lines.length, problems });
  } catch (e) {
    // Keep the audio and photos; the office can still review and enter lines by hand.
    await sql`update tickets set status = 'failed', error = ${String(e).slice(0, 500)}, updated_at = now() where id = ${ticketId}`;
    await logEvent(ticketId, "pipeline_failed", { error: String(e).slice(0, 500) });
  }
  const [out] = await sql`select id, number, status, question, transcript, lines, extraction, error from tickets where id = ${ticketId}`;
  return out;
}
