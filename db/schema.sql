-- Tagline schema. Postgres (Supabase). Files are stored as bytea: the app only
-- handles short voice notes, phone photos and small PDFs.
-- ponytail: bytea storage, move to object storage past a few GB.

create extension if not exists pgcrypto;

create table if not exists companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  office_email text,           -- gets GC approve/dispute notices
  material_markup_pct numeric not null default 15,
  overhead_profit_pct numeric not null default 10,
  created_at timestamptz not null default now()
);

create table if not exists projects (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  name text not null,
  gc_name text not null,
  gc_pm_name text,
  gc_pm_email text not null,
  contract_no text,
  capture_token text not null unique default encode(gen_random_bytes(12), 'hex'),
  created_at timestamptz not null default now()
);

-- Contract rate sheet. kind: labor (rate_st/rate_ot per hour), material (rate_st per unit), equipment (rate_st per hour)
create table if not exists rate_items (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references companies(id) on delete cascade,
  kind text not null check (kind in ('labor','material','equipment')),
  code text not null,
  label text not null,
  unit text not null,
  rate_st numeric not null,
  rate_ot numeric,
  unique (company_id, code)
);

create table if not exists tickets (
  id uuid primary key default gen_random_uuid(),
  number serial,
  project_id uuid not null references projects(id) on delete cascade,
  foreman_name text,
  status text not null default 'captured'
    check (status in ('captured','needs_info','ready','sent','approved','disputed','failed')),
  transcript text,
  language text,
  extraction jsonb,          -- raw validated model output
  lines jsonb not null default '[]',  -- editable priced line items
  question text,             -- clarifying question for the foreman
  signed_by text,
  signed_at timestamptz,
  signature_media_id uuid,
  idempotency_key text unique,
  office_edited boolean not null default false, -- AI re-runs keep office edits
  gc_note text,              -- note to the GC sent with a revision (AI-drafted after a dispute)
  telegram_chat_id bigint,   -- set when the tag came in through the Telegram bot
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists media (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid references tickets(id) on delete cascade,
  kind text not null check (kind in ('audio','photo','signature','pdf')),
  mime text not null,
  bytes bytea not null,
  caption text,
  created_at timestamptz not null default now()
);

create table if not exists cors (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references tickets(id) on delete cascade,
  number text not null,
  revision int not null default 0,  -- 0 = original, 1+ = resent after a dispute
  superseded_at timestamptz,        -- set when a newer revision replaces this one
  totals jsonb not null,
  pdf_media_id uuid references media(id),
  pdf_sha256 text not null,
  gc_token text not null unique default encode(gen_random_bytes(16), 'hex'),
  sent_at timestamptz not null default now(),
  next_followup_at timestamptz,
  followup_count int not null default 0,
  decision text check (decision in ('approved','disputed')),
  decided_by text,
  decided_at timestamptz,
  decided_ip text,
  dispute_reason text
);

create unique index if not exists cors_one_live_per_ticket on cors(ticket_id) where superseded_at is null;

-- Telegram bot: which project a chat is bound to, and the tag/photos in progress
create table if not exists telegram_chats (
  chat_id bigint primary key,
  project_id uuid not null references projects(id) on delete cascade,
  foreman_name text,
  ticket_id uuid references tickets(id) on delete set null,
  photo_ids uuid[] not null default '{}',
  updated_at timestamptz not null default now()
);

-- Secrets the app can read without a redeploy (e.g. TELEGRAM_BOT_TOKEN). Env vars take precedence.
create table if not exists app_secrets (key text primary key, value text not null, updated_at timestamptz not null default now());

create table if not exists ai_calls (
  id bigserial primary key,
  ticket_id uuid references tickets(id) on delete cascade,
  step text not null,
  provider text not null,
  requested_model text not null,
  served_model text,
  latency_ms int,
  input_tokens int,
  output_tokens int,
  cost_usd numeric,
  ok boolean not null,
  error text,
  created_at timestamptz not null default now()
);

create table if not exists events (
  id bigserial primary key,
  ticket_id uuid references tickets(id) on delete cascade,
  type text not null,
  payload jsonb,
  created_at timestamptz not null default now()
);

create table if not exists emails (
  id bigserial primary key,
  ticket_id uuid references tickets(id) on delete cascade,
  to_email text not null,
  subject text not null,
  html text not null,
  provider_id text,
  status text not null,
  created_at timestamptz not null default now()
);

-- Lock the public API out: the app talks to Postgres directly as tagline_app.
do $$ declare t text; begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;
