# Tagline: PRD and build plan

> Working name. **Tagline turns a foreman's 30-second voice note into a priced, documented change order request that reaches the general contractor the same day, then follows up until it's signed.**

**Buildathon:** Fireworks Ultra-fast Buildathon, Startup track, **Open-weight only** category
**Deadline:** Sun Dec 20, 2026, 8:59 PM PST (Mon Dec 21, 04:59 UTC)
**Builder:** solo
**Status:** v0.1, Dec 18, 2026

**180-character pitch (for the submission form):**
> Subcontractors lose money on extra work that never gets billed. Tagline turns a foreman's voice note + photos into a priced change order sent to the GC the same day.

---

## 1. The problem

Specialty subcontractors (electricians, plumbers, HVAC, drywall, concrete) do extra work on almost every job: "while you're here, move that outlet". It gets agreed verbally in the field. Getting paid for it takes a chain of steps, and every step leaks money:

| Step | What happens today | Evidence |
|---|---|---|
| Field capture | Paper time-and-materials (T&M) tag, filled in late, or never | 2/3 of specialty contractors still use paper T&M tags[^cs] |
| Field tag → priced request | Office staff re-key the tag and price it in spreadsheets | **22 days average** from signed tag to priced change order request (COR); over a third take 3+ weeks[^cs] |
| Request → signed change order | Emailed PDF, no tracking, back-and-forth revisions | **26 more days on average**; over half of CORs need 2+ revision cycles[^cs] |
| Payment | GC cuts or rejects the amount | GCs reduce payment mainly for disputed pricing (66%) and **insufficient backup documentation (53%)**[^cs] |
| Outcome | Work done, never paid | **77% of specialty contractors have written off change-order work as bad debt**; 83% say the process hurts cash flow[^cs] |

97% of subcontractors sometimes start extra work before it's approved, and 42% do so more than half the time.[^cs] The documentation therefore happens after the fact, from memory, which is exactly when backup is weakest.

**The core insight:** the information needed to get paid exists in the foreman's head at 3 PM on the day of the work. It's gone by the time the office prices the job three weeks later. Tagline captures it while it's fresh, in the format the foreman will actually use (talking), and does all the paperwork from there.

## 2. Who it's for

**Ideal customer:** US specialty subcontractor, 10–150 field employees, $2M–$40M revenue, still on paper or spreadsheets for T&M and change orders, and no Procore seat (or Procore only because a GC requires it).

| Persona | Job to be done | What they need from Tagline |
|---|---|---|
| **Foreman** (user in the field) | Get the crew's extra work on record without paperwork | Push a button, talk in English or Spanish, snap photos, hand the phone to the GC superintendent to sign. Under 60 seconds. Works with bad signal. |
| **Project manager / office manager** (reviewer) | Turn tags into priced CORs the GC can't argue with | A review queue where every line item cites the foreman's own words. Prices from the contract rate sheet. One click to send. |
| **GC project manager** (recipient, *not a customer*) | Approve or dispute quickly | An email with a link. No login, no app, no account. Approve with a typed name, or dispute with a reason. |
| **Owner** (buyer) | Cash flow | Dashboard: $ pending, $ approved, days to submit, days to approve. |

**Adoption barrier we deliberately remove:** the GC never has to sign up. Tools that need both sides on a platform stall. Tagline works with the GC's existing inbox.

## 3. Competition and positioning

| Player | What they do | Gap Tagline fills |
|---|---|---|
| Clearstory | Change-order network for GCs and subs; recently shipped a "voice note → priced COR" agent[^csagent] | Enterprise sales motion, GC-collaborative network. Tagline is self-serve for the subcontractor still on paper. |
| Procore / Raken / Fieldwire | Broad project management with T&M modules | Heavy, per-seat, built for the GC side |
| Scope Conductor, Skoper, ontime, Planmit | Newer voice/text change-order tools | Validates demand. Tagline's edge is traceable pricing (every $ tied to a quote and a contract rate), a GC signature collected in the field, and automatic follow-up until signed. |

**Positioning:** *"The fastest way for a paper-based subcontractor to get paid for extra work. No app for the GC, no setup for the foreman."*

## 4. Value and ROI (assumptions stated)

Example customer: an electrical subcontractor doing **$5M/yr**.

| Assumption | Value | Basis |
|---|---|---|
| Change-order volume as % of revenue | 10% → **$500K/yr** | Assumption; confirm with pilot |
| Share of that value lost (never billed, written off, cut for missing backup) | 8% → **$40K/yr** | Assumption, consistent with 77% having written off CO work[^cs] |
| Share of losses Tagline recovers (same-day capture, field signature, attached backup) | 50% → **$20K/yr** | Target; measure in pilot |
| Office time per COR: today vs. with Tagline | 45 min → 5 min review | Assumption; measure in pilot |
| Days from work to submitted COR | 22 → **< 1** | Product design goal |

At **$199/month per company** (up to 5 foremen), the payback is about **8× in recovered revenue alone**. That's before office time and the cash-flow effect of submitting 3 weeks earlier.

**Unit cost (open-weight on Fireworks):** about 1 minute of audio at $0.0015/min for Whisper v3,[^whisper] plus a few thousand tokens of extraction and photo reading. **Target: under $0.05 of inference per change order**, logged per COR and shown in the app.

## 5. Product scope

### 5.1 User flow (MVP)

```
Foreman (phone)                 Tagline                          Office PM (web)           GC PM (email)
───────────────                 ───────                          ───────────────           ─────────────
Tap ● record, talk,  ──upload──▶ 1 Transcribe (Whisper v3)
snap 1–5 photos                  2 Extract line items (Nexus auto)
                                 3 Read photos (Kimi vision)
                                 4 Missing info? ──question──▶ foreman answers by voice
                                 5 Price (code × rate sheet)
GC super signs tag  ◀─T&M tag──  6 Draft T&M tag + COR
on foreman's phone                                  ──queue──▶ Review, edit, Send ─────▶ Email + PDF + link
                                 7 Follow up day 3/7/14  ◀─────────────────────────────── Approve / Dispute
                                 8 Dashboard: $ pending / approved / aging
```

### 5.2 Requirements

**P0: must ship by Sunday**
1. **Company setup:** create a company and a project (GC name, GC PM email, contract #). Upload or enter a **rate sheet**: labor classes with straight-time/overtime/double-time rates, material markup %, equipment rates, overhead & profit %.
2. **Foreman capture (mobile web app, installable on Android/iOS home screen):** a per-project link, a record button using the `MediaRecorder` API, photo capture (`<input type="file" accept="image/*" capture>`), and submit. The recording is kept locally until the server confirms the upload, so bad signal never loses a tag.
3. **AI pipeline:** transcription → structured extraction → photo evidence → validation → deterministic pricing (section 6).
4. **Clarifying question:** if a required field is missing (e.g., labor class, hours), the foreman gets one short question and can answer by voice. No silent guessing.
5. **Field signature:** the GC superintendent signs the T&M tag on the foreman's phone (canvas signature, name, timestamp, GPS if allowed).
6. **Office review queue:** each line item shows the foreman's **quote** next to it, the rate it used and the math. The PM can edit, then approve to send.
7. **COR PDF + email to the GC:** cover letter, line items, totals, signed T&M tag, photos, transcript excerpt. Sent via Resend with a **signed approval link**.
8. **GC approval page (no login):** view the COR, then **Approve** (typed name) or **Dispute** (reason). Records timestamp, IP and a SHA-256 hash of the PDF.
9. **Follow-ups:** automatic reminder emails at day 3, 7 and 14 until a response; they stop on approve or dispute. A "simulate +3 days" control for the demo.
10. **Dashboard:** $ pending, $ approved, $ disputed, average days to submit and to approve, an aging list, and the inference cost per COR.

**P1: if time allows (Saturday night onward)**
- **Messaging intake via Photon or WhatsApp:** the foreman sends a voice note to a phone number instead of opening the web app. *Timebox to 1 hour*: Photon is iMessage-first, and receiving voice notes and photos from Android phones isn't documented.[^photon]
- Rate sheet extraction from an uploaded contract PDF (LLM extracts → human confirms).
- Spanish-language T&M tag and cover letter.
- CSV export for accounting.

**Out of scope for v1:** Procore/QuickBooks/Foundation sync, multi-tier approvals, schedule-of-values updates, lien waivers, native mobile apps.

## 6. AI design

| Step | Model (all Fireworks-hosted open weights) | Output | Guardrail |
|---|---|---|---|
| Transcribe | `whisper-v3` (audio API) | Transcript + detected language | Retry once; if it still fails, keep the audio and flag for manual entry |
| Extract | **Nexus `auto`** (open-only: routes across Kimi / GLM / DeepSeek) | JSON matching a zod schema: work description, location, date, authorized_by, labor lines (class, workers, hours, ST/OT), materials (item, qty, unit), equipment | **Every line item must include a `source_quote` that appears verbatim in the transcript**, otherwise it's rejected and re-asked. Rejects invalid JSON and retries with the validation error. |
| Photo evidence | `kimi-k3p1-pro` (vision), or `auto` if it accepts images (to verify on day 1) | Caption per photo, readable material labels and quantities, before/after | Photos are only used to *support or question* line items; they never add billable items on their own |
| Clarify | Nexus `auto` | One short question in the foreman's language | Asks at most two questions, then goes to the office with fields flagged |
| Price | **Plain TypeScript, no LLM** | Line totals, subtotal, markup, O&P, total | Unknown labor class or material → flagged, never invented. Unit tested. |
| COR narrative | Nexus `auto` | 2–3 sentence scope description for the cover letter | Must not contain numbers that aren't in the priced line items |

**Why this split:** LLMs are good at turning messy speech into structure. They aren't trustworthy at arithmetic or contract rates. GCs reject change orders for disputed pricing and missing backup,[^cs] so every dollar has to trace back to a quote and a contract rate.

**Observability:** every model call logs `requested_model`, `served_model` (the `model` field Nexus returns), latency, tokens and cost. The ticket detail page shows which model handled which step. That makes Nexus routing visible in the demo.

**Failure handling (judges look for this):**
- Bad signal → the recording is kept on the device until upload succeeds.
- Model timeout or 5xx → retry with backoff; then fall back to a pinned model ID (`glm-5p3`).
- Invalid JSON or a quote missing from the transcript → automatic retry with the error fed back; then flag for the office.
- Mumbled or partial notes → a clarifying question instead of a guess.
- Email bounce → shown on the dashboard; the follow-up pauses.
- Duplicate submission → upload uses an idempotency key.

## 7. Architecture and stack

```mermaid
flowchart LR
  F[Foreman phone<br/>mobile web app] -->|audio + photos| API[Next.js route handlers<br/>on Render]
  API --> ST[(Supabase Storage)]
  API --> W[Fireworks Whisper v3]
  API --> N[Fireworks API<br/>Nexus auto, open-only]
  API --> V[Kimi K3.1 vision]
  API --> DB[(Supabase Postgres)]
  API --> PDF[react-pdf]
  API --> R[Resend email]
  R --> GC[GC approval page<br/>signed link]
  CRON[Supabase pg_cron<br/>every 15 min] -->|POST /api/cron/followups| API
  O[Office PM<br/>dashboard] --> API
```

| Layer | Choice | Why |
|---|---|---|
| App | **Next.js 16 + TypeScript + Tailwind** | One codebase for the foreman app, office dashboard, GC page and API. You've shipped this stack before. |
| Database, file storage, login | **Supabase** (Postgres, Storage, Auth with magic links, row-level security) | One service instead of three; private buckets with signed URLs for photos and audio |
| Hosting | **Render** web service (`next build && next start`) | Runs Next.js as a normal Node server, so file uploads, long AI calls and `react-pdf` all work unchanged. Cloudflare Workers would need the OpenNext adapter and has runtime limits. Use the Starter plan, not the free one, so the demo isn't hit by a cold start. |
| Scheduled follow-ups | **Supabase `pg_cron` + `pg_net`** calling `/api/cron/followups` with a secret | No extra service. Follow-up state lives in a `next_followup_at` column. |
| LLM / speech-to-text | **Fireworks**: Nexus `auto` (open-only), `whisper-v3`, Kimi vision | Required (Nexus); fits the open-weight category; low cost |
| PDF | `@react-pdf/renderer` | Generates PDFs on the server without a headless browser |
| Email | **Resend** | Simple API. *Free tier only sends to your own address until a domain is verified*, so verify one or use your own inbox as the "GC" in the demo. |
| Validation | `zod` | One schema for LLM output, API inputs and types |
| Tests / evals | `vitest` for pricing; `tsx eval/run.ts` for the AI pipeline | |
| Coding agent | **`nexus claude`** with model set to **Nexus Auto** | Required. Its usage feeds the Analytics and Savings screenshots. |

**Environment variables:** `FIREWORKS_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `APP_URL`, `CRON_SECRET`, `LINK_SIGNING_SECRET`. A `.env.example` is committed; real values never are.

### Data model

```
companies(id, name, markup_material_pct, overhead_profit_pct)
users(id, company_id, role: office|foreman, name, email, phone)
projects(id, company_id, name, gc_name, gc_pm_email, contract_no, capture_token)
rate_items(id, company_id, kind: labor|material|equipment, code, label, unit, rate_st, rate_ot, rate_dt)
tickets(id, project_id, foreman_id, status: captured|transcribed|extracted|needs_info|ready|sent|approved|disputed,
        audio_path, transcript, language, field_signature_path, signed_by, signed_at, gps, idempotency_key)
ticket_photos(id, ticket_id, path, caption, evidence_json)
line_items(id, ticket_id, kind, rate_item_id, description, qty, unit, hours_st, hours_ot, unit_rate, total, source_quote, flagged)
cors(id, ticket_id, number, subtotal, markup, op, total, pdf_path, pdf_sha256, sent_at, next_followup_at, followup_count,
     gc_decision, gc_decided_by, gc_decided_at, gc_ip, dispute_reason)
ai_calls(id, ticket_id, step, requested_model, served_model, latency_ms, input_tokens, output_tokens, audio_seconds, cost_usd, ok, error)
events(id, ticket_id, type, payload, created_at)   -- audit trail
```

## 8. Evaluation (reproducible, in the repo)

**Dataset:** `eval/cases/*.json` plus audio, about **25 field notes recorded by real people** (you, the pilot foreman, friends). No synthetic voices.

| Slice | Count | What it tests |
|---|---|---|
| Clean English | 8 | Baseline |
| Spanish / Spanglish | 6 | Bilingual crews |
| Jobsite noise (recorded outside or with noise playing) | 5 | Transcription robustness |
| Missing info (no hours, vague crew) | 4 | Clarifying question fires instead of guessing |
| Tricky units/overtime ("two guys, six to two thirty, then OT till four") | 2 | Hours math and straight-time/overtime split |

Each case has a hand-written answer key: line items, quantities, hours and the expected total under a fixed test rate sheet.

**Metrics** (`pnpm eval` → `eval/results.md`):
- Line-item precision/recall (match by kind + rate code)
- Quantity/hours exact-match rate
- **Priced total error** (median and p90 absolute %)
- Clarifying-question accuracy (fires when it should, stays silent when it shouldn't)
- Source-quote validity rate
- Latency p50/p90 from upload to ready
- **Cost per COR**, broken down by `served_model`
- **Nexus comparison:** the same eval run on `auto` vs. pinned `glm-5p3` vs. pinned `kimi-k3p1-pro`, comparing accuracy, cost and latency. This is the concrete evidence for the "favorite Nexus feature" line.

**Targets:** ≥90% line-item recall, ≥95% source-quote validity, median total error ≤3%, under 20 seconds from upload to ready, under $0.05 per COR.

## 9. Market readiness: making it usable tomorrow

1. **Pilot subcontractor (you know one):** before Saturday noon, get (a) their real labor rates (redact if needed), (b) one recent change order they lost or got cut, and (c) 3–5 voice notes from a foreman describing real extra work.
2. **Re-create the lost change order** with Tagline as the demo's live example: "This was a $3,400 change they never billed. Here it is, priced and signed, in 90 seconds."
3. **Record a short clip** of the foreman or PM using it, or their honest reaction, for the video.
4. **Onboarding in under 10 minutes:** enter rates → create project → text the foreman the capture link. Nothing for the GC to set up.
5. **It fits their current workflow:** the output is the same thing they produce today (an emailed PDF with backup), just same-day and complete. Nothing has to be migrated.
6. **Live URL** on Render, plus a seeded demo company so judges can try it without signing up.

## 10. Security and privacy

- Supabase row-level security: users only see their own company's data.
- Storage buckets are private; photos and PDFs are served through short-lived signed URLs.
- GC approval links are HMAC-signed tokens scoped to one COR that expire after 30 days. An approval is final; a second click shows the decision.
- Audit log of every state change, with a hash of the PDF the GC approved.
- No secrets in the repo; `.env.example` only. The demo uses redacted pilot data.
- **Limitation to disclose:** the typed-name approval is a record of assent, not a certified e-signature. A DocuSign or Dropbox Sign integration is on the roadmap.

## 11. Build plan (2.5 days)

> Cut line: if behind schedule, drop P1 entirely, then drop the Kimi photo step (photos still attach as backup, just without AI captions).

### Fri Dec 18: foundation (tonight)
- [ ] Register on HackerSquad, claim the Nexus Pass, run `nexus login`, launch with `nexus claude`, set the model to **Nexus Auto**, and restrict providers to Fireworks (open-only)
- [ ] Create a Fireworks API key (`fw_...`), a Supabase project, a Resend account, and a Render account
- [ ] Create the GitHub repo (public); scaffold Next.js 16 + Tailwind + Supabase; write `.env.example`
- [ ] **Day-1 checks:** a `curl` call to `auto` with JSON output; Whisper v3 on an Android `.webm`/`.m4a` file; does `auto` accept images (if not, call Kimi directly)
- [ ] Database schema migration + seed (demo company, rate sheet, project)
- [ ] Pricing module + vitest (the only part with real unit tests)
- [ ] Message the pilot subcontractor: ask for rates, one lost change order, and foreman voice notes

### Sat Dec 19: the core loop
- [ ] Foreman capture page: record, photos, local retry, submit
- [ ] Pipeline: transcribe → extract (with source quotes) → validate → clarify → price; logs every AI call
- [ ] Field signature screen
- [ ] Office review queue + ticket detail (quotes, math, served model)
- [ ] COR PDF + Resend email + GC approval page
- [ ] Follow-up endpoint + `pg_cron` + "simulate +3 days" button
- [ ] Record the eval audio (with the pilot's notes) and write the answer keys
- [ ] Deploy to Render; test the full flow on a real Android phone at a real outdoor location
- [ ] (Evening, timeboxed) Photon/WhatsApp intake

### Sun Dec 20: proof and polish (submit by 6 PM PST, buffer until 8:59 PM)
- [ ] Run `pnpm eval` on auto vs. pinned models → `eval/results.md`
- [ ] Dashboard numbers; seeded demo data
- [ ] README: problem, setup, env vars, models, how to run evals, results, limitations, which parts were built during the event, AI-assistance disclosure
- [ ] Screenshots: Nexus **Analytics → Usage** and **Savings**, with Account ID visible and keys/email/billing hidden
- [ ] Record the demo video (one take, about 4 min, your voice)
- [ ] Submit on HackerSquad: name, 180-char pitch, repo, live URL, video, Nexus ID + usage note, screenshots, socials → "I'm ready to submit" → Submit

## 12. Demo video script (about 4:00)

| Time | Beat |
|---|---|
| 0:00–0:35 | **Problem.** "77% of subcontractors have written off change-order work. It takes 22 days just to price a field tag." Show a paper T&M tag. |
| 0:35–1:00 | **Who and why now.** Foremen talk, they don't type. Introduce the pilot subcontractor (clip or quote). |
| 1:00–2:30 | **Live run.** On an Android phone: record a real note (including some Spanish), snap a photo → clarifying question → super signs → office review shows quotes, rates and math → send → GC email → approve → dashboard updates. |
| 2:30–3:15 | **Engineering.** Pricing done in code, not the LLM; source quotes; failure handling (airplane-mode upload retry); eval table; cost per COR. |
| 3:15–3:45 | **Nexus.** Built with `nexus claude` on Auto; the app calls `auto` at runtime; show the served-model log and the auto-vs-pinned eval. "My favorite feature about Fireworks Nexus is…" with a specific example. |
| 3:45–4:00 | **Market.** Pricing, pilot next steps, the GC needs no login. Close. |

## 13. Go-to-market (post-buildathon)

- **Pricing:** Starter $199/mo (5 foremen) · Pro $499/mo (25 foremen, CSV/accounting export) · or 2% of approved change-order value recovered through Tagline, for subs who want no upfront cost.
- **Channels:** trade associations (IEC, ABC, PHCC, SMACNA chapters), supply-house counters (electrical and plumbing distributors), construction CPAs and bookkeepers, and GCs who want cleaner change orders from their subs.
- **Wedge → expansion:** change orders → daily reports → delay/back-charge defense → lien-waiver tracking → accounting sync.

## 14. Risks and open questions

| Risk | Mitigation |
|---|---|
| `auto` doesn't accept image input | Call Kimi vision directly for photos; `auto` handles text steps |
| Whisper struggles with jobsite noise or heavy Spanglish | Noise slice in the evals; the clarifying question covers gaps; the office always reviews before anything is sent |
| GCs ignore emailed links | Follow-ups; the PDF itself is a standard COR the GC can process the usual way |
| Resend free tier only sends to your own address | Verify a domain, or use your own inbox as the GC in the demo |
| Render free plan cold starts | Use the Starter plan during judging |
| Photon intake doesn't work on Android | Timeboxed P1; the mobile web app is the core channel |
| Legal weight of typed-name approval | Disclosed; e-signature integration on the roadmap |

---

[^cs]: Dodge Construction Network survey commissioned by Clearstory, *The State of Change Orders in 2026: Subcontractor Report*, https://www.clearstory.build/construction-blog/2026-sc-change-order-report (vendor-commissioned; sample size not published).
[^csagent]: Clearstory, "Voice Note to Priced COR", https://www.clearstory.build/construction-blog/tm-tag-agent-and-cor-pricing-agent-now-available
[^whisper]: Fireworks, Whisper V3 model page, https://app.fireworks.ai/models/fireworks/whisper-v3
[^photon]: Photon Spectrum docs, https://photon.codes/docs/spectrum-ts/introduction
