# Tagline

**Extra work, priced and signed the same day.** A foreman records a voice note and photos of extra work on their phone. Tagline turns it into a priced, documented change order request (COR), gets the GC superintendent's signature on the spot, emails the GC a PDF with a one-click approve link, and follows up until it's answered.

**Live:** https://tagline-57z5.onrender.com · foreman app: [/c/demo-riverside](https://tagline-57z5.onrender.com/c/demo-riverside) · office: [/office](https://tagline-57z5.onrender.com/office) (judges: login details in the submission form)

![Landing: a voice note becomes a priced, approved change order](docs/landing.png)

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
| Dispute reply | When a GC disputes, **Revise & resend** drafts a reply from the evidence on file (on-site signature, who directed the work, photo captions, the foreman's own words). The office edits lines and note, and Tagline sends **COR-003 Rev 1**; the old GC link redirects to the new one | Nexus `auto` |
| Rate sheet import | Snap a photo of the contract's rate schedule (or paste it); the AI lists every rate, the office unchecks anything wrong and saves | Nexus `auto` (vision) |

Every model call is logged to `ai_calls` with requested model, **served model** (what Nexus picked), latency, tokens and cost, and shown on each ticket's page.

Failure handling: Fireworks calls retry once, then fall back to a pinned open model (`glm-5p3-flash`). An empty reply counts as a failure: in testing, `auto` sometimes routed photo captions to a reasoning model that spent a 300-token budget thinking and returned nothing, so captions now get 1,500 tokens and empty answers are retried. Whisper retries 3× for cold starts. If the pipeline still fails, the audio and photos are kept and the ticket goes to the office as `failed` for manual entry. Uploads are idempotent (the phone retries with the same key after a dropped connection).

## Screens

| Who | URL | What they do |
|---|---|---|
| Foreman (phone) | `/c/<project-link>` · demo: `/c/demo-riverside` | Tap record, talk, add photos, answer one question if asked, hand the phone to the GC super to sign. Installable to the home screen. |
| Office | `/office` | See what needs review, what's waiting on the GC, and what's approved. Open a tag, fix anything highlighted, press **Send**. |
| Office | `/office/settings` | Add projects (each gets a foreman link to text out), edit the rate sheet, markup and overhead, and the email that gets approve/dispute notices. |
| GC | `/gc/<token>` (from the email) | One amount, **Approve** or **Dispute**. No account. |

<p>
<img src="docs/foreman.png" width="24%" alt="Foreman: one button to record">
<img src="docs/gc.png" width="24%" alt="GC: approve or dispute">
<img src="docs/revise.png" width="49%" alt="Office: revise a disputed change order with an AI-drafted reply">
</p>

![Office dashboard](docs/office.png)

**Telegram (optional):** set `TELEGRAM_BOT_TOKEN` and foremen can tap **Use Telegram instead** on their link. They send a voice note and photos in the chat, get the priced tag back, reply to any question there, and tap **Get it signed** to collect the GC super's signature. When the office sends it, and when the GC approves or disputes, the foreman gets a message.

**Try it without a mic:** the foreman page has **No mic? Try a sample note**, which loads a real 11-second note and runs the full pipeline.

Design rule: each screen has one main action; details (transcript, history, AI model log, markup breakdown) are behind expandable sections.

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
| `RESEND_API_KEY`, `EMAIL_FROM` | Optional. Without a key, emails are stored in the in-app outbox and shown on the ticket page. With Resend's shared `onboarding@resend.dev` sender, mail only reaches the Resend account owner; verify a domain to email real GCs |
| `TAGLINE_MODEL` | Optional. Override `auto` with a pinned model |
| `TELEGRAM_BOT_TOKEN` | Optional. Token from @BotFather (or a row in the `app_secrets` table). The webhook is registered on startup (needs an https `APP_URL` or Render's `RENDER_EXTERNAL_URL`) |

## Smoke test and demo data

```bash
npx tsx --env-file=.env.local scripts/smoke.mts path/to/voice-note.wav
npx tsx --env-file=.env.local scripts/seed-demo.mts https://tagline-57z5.onrender.com <office-password>
```

`smoke.mts` runs the full AI pipeline against the database and prints the extraction plus each model call (served model, latency, cost). Measured: ~8 s end to end, under $0.01 per field note.

`seed-demo.mts` wipes all tickets and pushes the voice notes in `eval/audio/` (synthesized with Windows speech) through the **live** pipeline, then signs, sends, approves and disputes some of them, so the dashboard shows every state (numbering restarts at COR-001).

## Evaluation

`eval/cases.json` holds 10 hand-labeled field notes: English, Spanish, Spanglish, overtime from time ranges, a 10-hour day (8 ST + 2 OT), equipment, an item that is not on the rate sheet, reused material that must **not** be billed, and two notes with missing crew/hours where the app **must** ask the foreman. `eval/run.mts` runs each case 3× per model through the app's real extraction code (same prompt, validation and retry) and scores it.

```bash
npx tsx --env-file=.env.local eval/run.mts 3   # writes eval/results.json
```

A case is **perfect** only if every expected line has the right rate code and quantity/hours, nothing extra is billed, and the ask/don't-ask decision is right. Results (2026-12-19, 30 runs per model):

| Model | Served by Fireworks | Perfect | Line accuracy | Extra lines | Ask accuracy | Same total every run | p50 latency | Cost / note |
|---|---|---|---|---|---|---|---|---|
| **Nexus `auto`** (production) | DeepSeek V4.1 Flash ultrafast, GLM 5.3 | **28/30** | 100% | 0 | 93% | 10/10 | **1.6 s** | $0.0013 |
| deepseek-v4p1-flash | same | 30/30 | 100% | 0 | 100% | 10/10 | 4.1 s | $0.0008 |
| glm-5p3 | same | 27/30 | 100% | 0 | 90% | 10/10 | 1.4 s | $0.0012 |
| kimi-k3 | same | 30/30 | 100% | 0 | 100% | 10/10 | 7.3 s | $0.0133 |
| gpt-oss-120b | same | 30/30 | 100% | 0 | 100% | 10/10 | 2.5 s | not reported |

What the eval changed: the first run (`eval/results-v1.json`) had `auto` at **24/30** with 3 billed extra lines. Models were asking the foreman about dates, box types and prices, and mapping "6 boxes" to "not on the rate sheet". The prompt now says to map generic names when there is exactly one matching rate item, and to ask **only** when crew, hours or a quantity is missing. `auto` went to 28/30 with zero billing errors. The two remaining misses are one ambiguous note ("4 square boxes": quantity 4, or 4-inch?), where GLM asks a clarifying question. That costs the foreman one tap and never produces a wrong amount.

Why `auto` in production: it is 2.6× faster than pinned DeepSeek at the same line accuracy, and the foreman is standing on a jobsite waiting. Pricing correctness does not depend on the model: quantities are validated against quotes from the transcript, and money is computed in code (`src/lib/pricing.test.ts`).

## Limitations

- One shared office login per deployment; no per-user accounts yet.
- Files are stored in Postgres (`bytea`). Fine for voice notes and phone photos; move to object storage at scale.
- Offline: a note recorded with no signal is kept in the phone's IndexedDB and sent automatically when the link is reopened online. Background sync while the tab is closed is not implemented.
- Abuse: each foreman link is capped at 30 tags per hour and 5-minute notes; links are unguessable but not tied to a person.
- Pricing supports straight time and overtime; double time, per diem and crew-mix rules are not modeled yet.
