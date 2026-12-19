# Tagline

**Extra work, priced and signed the same day.** A foreman records a voice note and photos of extra work on their phone. Tagline turns it into a priced, documented change order request (COR), gets the GC superintendent's signature on the spot, emails the GC a PDF with a one-click approve link, and follows up until it's answered.

**Live:** https://tagline-57z5.onrender.com · foreman app: [/c/demo-riverside](https://tagline-57z5.onrender.com/c/demo-riverside) · office: [/office](https://tagline-57z5.onrender.com/office) (judges: login details in the submission form)

Built for the Fireworks AI Ultra-fast Buildathon (Startup track, open-weight models only). Full product plan: [PRD.md](PRD.md).

## Why

Specialty subcontractors wait an average of **22 days** from a signed field timesheet to a priced change request, then **26 more** to a signed change order. **77%** have written off change-order work as bad debt, and **53%** of GCs cite missing backup when they cut one. Two-thirds of subs still do this on paper. (Dodge Data & Analytics for Clearstory, 2026 Subcontractor Change Order Report.)

## How it works

| Step | What happens | Model |
|---|---|---|
| Transcribe | Voice note (English/Spanish) to text | `openai/whisper-large-v3` (open-weight, Hugging Face Inference) |
| Extract | Labor, materials, equipment, location, who authorized it. **Every line must quote the foreman's words**; quotes not found in the transcript are rejected and the model is re-asked with the errors | Fireworks **Nexus `auto`** router (open models only; logged: served DeepSeek V4.1 Flash) |
| Read photos | One-line factual caption per jobsite photo, used as evidence only, never billed | Nexus `auto` (vision) |
| Ask | If crew size, hours or a quantity is missing, the foreman gets one question and answers by voice (max 2) | Nexus `auto` |
| Price | Quantities × contract rate sheet, material markup, overhead & profit, in integer cents. **Plain code, no LLM** | none |
| Send | PDF (lines, quotes, signed tag, photos, transcript) + email + no-login approve/dispute link. SHA-256 of the PDF recorded with the decision | none |
| Follow up | Reminders on day 3, 7, 14, then escalate to the office | none |

Every model call is logged to `ai_calls` with requested model, **served model** (what Nexus picked), latency, tokens and cost, and shown on each ticket's page.

Failure handling: Fireworks calls retry once, then fall back to a pinned open model (`glm-5p3-flash`). Whisper retries 3× for cold starts. If the pipeline still fails, the audio and photos are kept and the ticket goes to the office as `failed` for manual entry. Uploads are idempotent (the phone retries with the same key after a dropped connection).

## Screens

- `/` landing
- `/c/<capture-token>`: foreman app (mobile web, installable to home screen). Demo: `/c/demo-riverside`
- `/office`: dashboard ($ pending / approved / disputed, field-to-COR time, AI cost per tag) and `/office/t/<id>` review/edit/send
- `/gc/<token>`: GC approval page (no login)

## Run it locally

Requirements: Node 20+, pnpm, a Postgres database (we use Supabase), a Fireworks API key, a Hugging Face token.

```bash
pnpm install
cp .env.example .env.local   # fill in the values
psql "$DATABASE_URL" -f db/schema.sql
psql "$DATABASE_URL" -f db/seed.sql   # demo electrical sub, project, 13-item rate sheet
pnpm dev                      # http://localhost:3000
pnpm test                     # pricing unit tests
```

Database role: the app connects as a dedicated Postgres role through the Supabase pooler (transaction mode, port 6543). RLS is enabled on every table so Supabase's public API exposes nothing.

```sql
create role tagline_app login password '...';
grant usage on schema public to tagline_app;
grant select, insert, update, delete on all tables in schema public to tagline_app;
grant usage on all sequences in schema public to tagline_app;
alter role tagline_app bypassrls;
```

Environment variables (see `.env.example`):

| Var | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string |
| `FIREWORKS_API_KEY` | Fireworks key, used with model `auto` (Nexus router) |
| `HF_TOKEN` | Hugging Face token with Inference Providers permission (Whisper) |
| `APP_URL` | Public base URL, used in links emailed to the GC |
| `OFFICE_PASSWORD` / `OFFICE_USER` | HTTP Basic auth for `/office` and office APIs (user defaults to `office`). Unset = open, for local dev |
| `CRON_SECRET` | Bearer token for `POST /api/cron` (hourly follow-up sweep, scheduled with Supabase `pg_cron` + `pg_net`: `select cron.schedule('tagline-followups', '0 * * * *', $$select net.http_post(url := '<APP_URL>/api/cron', headers := '{"Authorization": "Bearer <CRON_SECRET>"}'::jsonb)$$);`) |
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional. Without a key, emails are stored in the in-app outbox and shown on the ticket page |
| `TAGLINE_MODEL` | Optional. Override `auto` with a pinned model for evals |

## Smoke test

```bash
npx tsx --env-file=.env.local scripts/smoke.mts path/to/voice-note.wav
```

Runs the full AI pipeline against the database and prints the extraction plus each model call (served model, latency, cost). Measured: ~8 s end to end, about $0.005 per field note.

## Limitations

- One shared office login per deployment; no per-user accounts yet.
- Files are stored in Postgres (`bytea`). Fine for voice notes and phone photos; move to object storage at scale.
- The foreman's recording is held in memory and retried on reconnect; closing the tab while offline loses it.
- Pricing supports straight time and overtime; double time, per diem and crew-mix rules are not modeled yet.
