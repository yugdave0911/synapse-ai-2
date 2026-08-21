-- ============================================================
-- SYNAPSE Knowledge Assistant — Supabase schema
-- Run this once in the Supabase SQL Editor (Dashboard → SQL).
-- ============================================================

-- 1. Documents: one row per uploaded file
create table if not exists documents (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  storage_path text not null,
  mime_type   text,
  size_bytes  bigint,
  status      text not null default 'uploaded',  -- uploaded | processing | ready | error
  error       text,
  chunk_count int default 0,
  created_at  timestamptz not null default now()
);

-- 2. Chunks: searchable pieces of each document's text
create table if not exists chunks (
  id          bigint generated always as identity primary key,
  document_id uuid not null references documents(id) on delete cascade,
  chunk_index int not null,
  content     text not null,
  -- Generated full-text search column (English). This is what powers retrieval.
  fts         tsvector generated always as (to_tsvector('english', content)) stored
);

create index if not exists chunks_fts_idx on chunks using gin (fts);
create index if not exists chunks_doc_idx on chunks (document_id);

-- 3. Retrieval function: returns the most relevant chunks for a question.
--    Uses websearch syntax ("infusion AND schedule") with a plain fallback.
create or replace function match_chunks(query_text text, match_count int default 8)
returns table (
  id bigint,
  document_id uuid,
  document_name text,
  chunk_index int,
  content text,
  rank real
)
language sql stable as $$
  with q as (
    select case
      when websearch_to_tsquery('english', query_text) is not null
        and numnode(websearch_to_tsquery('english', query_text)) > 0
      then websearch_to_tsquery('english', query_text)
      else plainto_tsquery('english', query_text)
    end as tsq
  )
  select c.id, c.document_id, d.name, c.chunk_index, c.content,
         ts_rank(c.fts, q.tsq) as rank
  from chunks c
  join documents d on d.id = c.document_id
  cross join q
  where d.status = 'ready' and c.fts @@ q.tsq
  order by rank desc
  limit match_count;
$$;

-- 4. Realtime: broadcast changes on documents so every open client
--    sees uploads/processing status update live.
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='documents') then
    alter publication supabase_realtime add table documents;
  end if;
end $$;

-- 5. Row Level Security
--    The browser uses the anon key: it may READ the document list and
--    INSERT new document rows + upload files. All processing and chunk
--    access happens server-side with the service-role key (bypasses RLS).
alter table documents enable row level security;
alter table chunks enable row level security;

drop policy if exists "anyone can read documents" on documents;
create policy "anyone can read documents"
  on documents for select using (true);

drop policy if exists "anyone can insert documents" on documents;
create policy "anyone can insert documents"
  on documents for insert with check (true);

drop policy if exists "anyone can delete documents" on documents;
create policy "anyone can delete documents"
  on documents for delete using (true);

-- chunks: no anon policies → only the service role can touch them.

-- 6. Storage bucket for the raw files
insert into storage.buckets (id, name, public)
values ('sources', 'sources', false)
on conflict (id) do nothing;

drop policy if exists "anon can upload sources" on storage.objects;
create policy "anon can upload sources"
  on storage.objects for insert
  with check (bucket_id = 'sources');

drop policy if exists "anon can read sources" on storage.objects;
create policy "anon can read sources"
  on storage.objects for select
  using (bucket_id = 'sources');

drop policy if exists "anon can delete sources" on storage.objects;
create policy "anon can delete sources"
  on storage.objects for delete
  using (bucket_id = 'sources');

-- NOTE: These policies are open (no login required) to keep the starter
-- simple. Before putting any real patient data here, add Supabase Auth
-- and tighten every policy to authenticated users. See README → Security.


-- ============================================================
-- Patient health data — profile, nutrition, exercise
-- Powers the daily trackers and the AI Coach. Single demo patient
-- for now (PATIENT_ID below); the patient_id column makes this
-- multi-patient-ready once Supabase Auth is added.
-- ============================================================

-- 7. Patient profile + goals (one row per patient).
--    The Coach reads this single row for clinical context AND targets.
create table if not exists patient_profile (
  id                  uuid primary key default gen_random_uuid(),
  patient_id          uuid not null unique,
  name                text,
  dob                 text,
  condition           text,
  dmt                 text,          -- current disease-modifying therapy
  diagnosis_date      text,
  last_infusion       text,
  next_infusion       text,
  -- daily / weekly goals
  cal_goal            int  default 2000,
  carb_goal           int  default 250,
  prot_goal           int  default 120,
  fat_goal            int  default 65,
  weekly_exercise_min int  default 150,
  dietary_notes       text,          -- allergies / restrictions the Coach must respect
  updated_at          timestamptz not null default now()
);

-- 8. Daily nutrition log (one row per food item).
create table if not exists nutrition_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null default current_date,  -- patient's LOCAL day (sent by client)
  name        text not null,
  cal         real not null default 0,
  carb        real not null default 0,
  prot        real not null default 0,
  fat         real not null default 0,
  created_at  timestamptz not null default now()
);
create index if not exists nutrition_logs_patient_date_idx on nutrition_logs (patient_id, log_date);

-- 9. Daily exercise log (one row per activity).
create table if not exists exercise_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null default current_date,
  name        text not null,
  type        text,
  dur         real not null default 0,             -- minutes
  intensity   int  not null default 5,             -- 1-10
  created_at  timestamptz not null default now()
);
create index if not exists exercise_logs_patient_date_idx on exercise_logs (patient_id, log_date);

-- Row Level Security — open for the demo, exactly like `documents`.
-- ⚠️ Tighten to `auth.uid()`-scoped policies before any real patient data.
alter table patient_profile enable row level security;
alter table nutrition_logs  enable row level security;
alter table exercise_logs   enable row level security;

drop policy if exists "demo full access profile"   on patient_profile;
drop policy if exists "demo full access nutrition" on nutrition_logs;
drop policy if exists "demo full access exercise"  on exercise_logs;
create policy "demo full access profile"   on patient_profile for all using (true) with check (true);
create policy "demo full access nutrition" on nutrition_logs  for all using (true) with check (true);
create policy "demo full access exercise"  on exercise_logs   for all using (true) with check (true);

-- Live updates for the trackers (optional, mirrors `documents`).
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='nutrition_logs') then
    alter publication supabase_realtime add table nutrition_logs;
  end if;
  if not exists (select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='exercise_logs') then
    alter publication supabase_realtime add table exercise_logs;
  end if;
end $$;

-- Seed the single demo patient. Must match PATIENT_ID in src/lib/patient.js.
insert into patient_profile (
  patient_id, name, dob, condition, dmt, diagnosis_date, last_infusion, next_infusion, dietary_notes
) values (
  '00000000-0000-0000-0000-000000000001',
  'Alex Rivera', '03/14/1998', 'Relapsing-Remitting MS', 'Ocrelizumab (Ocrevus)',
  'April 2022', 'Feb 14, 2026', 'Aug 14, 2026',
  'No known food allergies. Following an anti-inflammatory eating pattern.'
)
on conflict (patient_id) do nothing;


-- ============================================================
-- Smart input-assist metadata (provenance for the monitoring layer)
-- Safe to run on existing tables — columns are added only if missing.
-- ============================================================

-- weight_kg powers the deterministic MET calorie-burn formula.
alter table patient_profile add column if not exists weight_kg int default 70;

-- source: 'database' (USDA / curated preset) | 'llm_estimate' | 'manual'
-- confidence: 'high' | 'medium' | 'low' | 'manual'
alter table nutrition_logs add column if not exists source     text default 'manual';
alter table nutrition_logs add column if not exists confidence text default 'manual';

alter table exercise_logs  add column if not exists source     text default 'manual';
alter table exercise_logs  add column if not exists confidence text default 'manual';
-- A stored, estimated burn (MET-based). When null, the app derives kcal itself.
alter table exercise_logs  add column if not exists kcal       real;


-- ============================================================
-- Wellness / transition tabs (Sleep, Mood, Roadmap, Readiness)
-- One row per day for the trackers; a single progress blob for the roadmap.
-- Read server-side by the AI Coach. Same open-RLS demo posture as the rest.
-- ============================================================

-- Sleep: one row per night.
create table if not exists sleep_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null,
  bedtime     text,
  waketime    text,
  hrs         real,
  quality     text,          -- poor | fair | good | great
  created_at  timestamptz not null default now(),
  unique (patient_id, log_date)
);
create index if not exists sleep_logs_patient_date_idx on sleep_logs (patient_id, log_date);

-- Mood: one row per day.
create table if not exists mood_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null,
  score       int,           -- 1-5
  note        text,
  created_at  timestamptz not null default now(),
  unique (patient_id, log_date)
);
create index if not exists mood_logs_patient_date_idx on mood_logs (patient_id, log_date);

-- Readiness (TRAQ): one assessment row per day.
create table if not exists readiness_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null,
  total       int,           -- 0-120
  scores      jsonb,         -- per-question 0-10
  domains     jsonb,         -- per-domain subtotals
  self_ready  int,           -- 0-10 self-rating (not part of total)
  created_at  timestamptz not null default now(),
  unique (patient_id, log_date)
);
create index if not exists readiness_logs_patient_date_idx on readiness_logs (patient_id, log_date);

-- Roadmap: a single progress blob per patient ({ taskId: true }).
create table if not exists roadmap_progress (
  patient_id  uuid primary key,
  progress    jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

-- Daily-open streak: {date, count} in `progress`, one row per patient so the
-- streak follows the account across devices.
create table if not exists streak_state (
  patient_id  uuid primary key,
  progress    jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

alter table sleep_logs       enable row level security;
alter table mood_logs        enable row level security;
alter table readiness_logs   enable row level security;
alter table roadmap_progress enable row level security;
alter table streak_state     enable row level security;

drop policy if exists "demo full access sleep"     on sleep_logs;
drop policy if exists "demo full access mood"      on mood_logs;
drop policy if exists "demo full access readiness" on readiness_logs;
drop policy if exists "demo full access roadmap"   on roadmap_progress;
drop policy if exists "demo full access streak"    on streak_state;
create policy "demo full access sleep"     on sleep_logs       for all using (true) with check (true);
create policy "demo full access mood"      on mood_logs        for all using (true) with check (true);
create policy "demo full access readiness" on readiness_logs   for all using (true) with check (true);
create policy "demo full access roadmap"   on roadmap_progress for all using (true) with check (true);
create policy "demo full access streak"    on streak_state     for all using (true) with check (true);


-- ============================================================
-- Remaining patient data → Supabase (Symptoms, Calendar, Questions, Resources)
-- The trackers' defaults are seeded client-side on first empty load.
-- ============================================================

-- Symptoms: one row per day; per-symptom 0-4 severities live in `vals` (jsonb).
create table if not exists symptom_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null,
  vals        jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now(),
  unique (patient_id, log_date)
);
create index if not exists symptom_logs_patient_date_idx on symptom_logs (patient_id, log_date);

-- Care-calendar events (multiple per day).
create table if not exists events (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  date        date not null,
  type        text,          -- appt | infusion | imaging | lab
  title       text not null,
  note        text,
  created_at  timestamptz not null default now()
);
create index if not exists events_patient_idx on events (patient_id, date);

-- Questions to ask the provider (a checklist).
create table if not exists provider_questions (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  text        text not null,
  done        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists provider_questions_patient_idx on provider_questions (patient_id);

-- Care-team resource links (filterable, add/delete).
create table if not exists resources (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  title       text not null,
  type        text,          -- pdf | art | vid | link
  tag         text,          -- ms | mogad | nmo | ae | diet | ex | gen
  author      text,
  url         text,
  lang        text,
  created_at  timestamptz not null default now()
);
create index if not exists resources_patient_idx on resources (patient_id);

alter table symptom_logs       enable row level security;
alter table events             enable row level security;
alter table provider_questions enable row level security;
alter table resources          enable row level security;

drop policy if exists "demo full access symptoms"  on symptom_logs;
drop policy if exists "demo full access events"     on events;
drop policy if exists "demo full access questions"  on provider_questions;
drop policy if exists "demo full access resources"  on resources;
create policy "demo full access symptoms"  on symptom_logs       for all using (true) with check (true);
create policy "demo full access events"     on events             for all using (true) with check (true);
create policy "demo full access questions"  on provider_questions for all using (true) with check (true);
create policy "demo full access resources"  on resources          for all using (true) with check (true);


-- ============================================================
-- AUTHENTICATION, ROLES & ROW-LEVEL SECURITY
-- Run after the tables above. Replaces the open demo policies with
-- per-user isolation. Requires Supabase Email auth enabled in the dashboard.
-- ============================================================

-- 1. Profiles: one row per auth user, with role + (for patients) their physician.
create table if not exists profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  role         text not null default 'patient' check (role in ('patient','physician')),
  full_name    text,
  email        text,
  physician_id uuid references profiles(id),
  created_at   timestamptz not null default now()
);
create index if not exists profiles_email_idx on profiles (lower(email));

-- 2. On signup, create the profile (from signUp metadata) and, for patients,
--    resolve their physician by email + seed a blank patient_profile.
create or replace function handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_role text := coalesce(new.raw_user_meta_data->>'role', 'patient');
  v_name text := new.raw_user_meta_data->>'full_name';
  v_phys uuid;
begin
  insert into profiles (id, role, full_name, email)
  values (new.id, v_role, v_name, new.email)
  on conflict (id) do nothing;

  if v_role = 'patient' then
    select id into v_phys from profiles
      where lower(email) = lower(new.raw_user_meta_data->>'physician_email') and role = 'physician'
      limit 1;
    update profiles set physician_id = v_phys where id = new.id;

    insert into patient_profile (patient_id, name, weight_kg)
    values (new.id, v_name, 70)
    on conflict (patient_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users for each row execute function handle_new_user();

-- 3. Let a patient (re)link to a physician by email later (profile edit).
create or replace function link_physician_by_email(p_email text)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_phys uuid;
begin
  select id into v_phys from profiles
    where lower(email) = lower(p_email) and role = 'physician' limit 1;
  if v_phys is not null then
    update profiles set physician_id = v_phys where id = auth.uid() and role = 'patient';
  end if;
  return v_phys;
end;
$$;

-- 4. Documents gain an owner (the publishing physician).
alter table documents add column if not exists physician_id uuid references profiles(id);
create index if not exists documents_physician_idx on documents (physician_id);

-- 5. Grounded retrieval scoped to a physician's documents (extra arg, defaulted
--    so existing callers keep working).
create or replace function match_chunks(query_text text, match_count int default 8, filter_physician uuid default null)
returns table (id bigint, document_id uuid, document_name text, chunk_index int, content text, rank real)
language sql stable as $$
  with q as (
    select case
      when websearch_to_tsquery('english', query_text) is not null
        and numnode(websearch_to_tsquery('english', query_text)) > 0
      then websearch_to_tsquery('english', query_text)
      else plainto_tsquery('english', query_text)
    end as tsq
  )
  select c.id, c.document_id, d.name, c.chunk_index, c.content, ts_rank(c.fts, q.tsq) as rank
  from chunks c
  join documents d on d.id = c.document_id
  cross join q
  where d.status = 'ready' and c.fts @@ q.tsq
    and (filter_physician is null or d.physician_id = filter_physician)
  order by rank desc
  limit match_count;
$$;

-- 6. Profiles RLS (own row only; physician cross-patient reads come next iteration).
alter table profiles enable row level security;
drop policy if exists "own profile select" on profiles;
drop policy if exists "own profile insert" on profiles;
drop policy if exists "own profile update" on profiles;
create policy "own profile select" on profiles for select using (id = auth.uid());
create policy "own profile insert" on profiles for insert with check (id = auth.uid());
create policy "own profile update" on profiles for update using (id = auth.uid()) with check (id = auth.uid());

-- 7. Replace every open demo policy with per-user (auth.uid) isolation.
do $$
declare
  t text;
  tables text[] := array['patient_profile','nutrition_logs','exercise_logs','sleep_logs',
    'mood_logs','readiness_logs','symptom_logs','roadmap_progress','streak_state','events',
    'provider_questions','resources'];
begin
  foreach t in array tables loop
    execute format('drop policy if exists %I on %I', 'owner all ' || t, t);
    execute format($f$create policy %I on %I for all using (patient_id = auth.uid()) with check (patient_id = auth.uid())$f$,
      'owner all ' || t, t);
  end loop;
end $$;

-- Drop the old open policies (idempotent).
drop policy if exists "demo full access profile"   on patient_profile;
drop policy if exists "demo full access nutrition" on nutrition_logs;
drop policy if exists "demo full access exercise"  on exercise_logs;
drop policy if exists "demo full access sleep"     on sleep_logs;
drop policy if exists "demo full access mood"      on mood_logs;
drop policy if exists "demo full access readiness" on readiness_logs;
drop policy if exists "demo full access roadmap"   on roadmap_progress;
drop policy if exists "demo full access streak"    on streak_state;
drop policy if exists "demo full access symptoms"  on symptom_logs;
drop policy if exists "demo full access events"    on events;
drop policy if exists "demo full access questions" on provider_questions;
drop policy if exists "demo full access resources" on resources;

-- 8. Documents: patients READ their physician's docs; only physicians publish.
drop policy if exists "anyone can read documents"   on documents;
drop policy if exists "anyone can insert documents" on documents;
drop policy if exists "anyone can delete documents" on documents;
drop policy if exists "doc read"   on documents;
drop policy if exists "doc insert" on documents;
drop policy if exists "doc delete" on documents;
create policy "doc read" on documents for select using (
  physician_id = auth.uid()
  or physician_id = (select physician_id from profiles where id = auth.uid())
);
create policy "doc insert" on documents for insert with check (
  physician_id = auth.uid()
  and exists (select 1 from profiles where id = auth.uid() and role = 'physician')
);
create policy "doc delete" on documents for delete using (physician_id = auth.uid());

-- 9. Storage (sources bucket): physician-only; the service role bypasses RLS.
drop policy if exists "anon can upload sources" on storage.objects;
drop policy if exists "anon can read sources"   on storage.objects;
drop policy if exists "anon can delete sources" on storage.objects;
drop policy if exists "physician sources all"   on storage.objects;
create policy "physician sources all" on storage.objects for all
  using (bucket_id = 'sources' and exists (select 1 from profiles where id = auth.uid() and role = 'physician'))
  with check (bucket_id = 'sources' and exists (select 1 from profiles where id = auth.uid() and role = 'physician'));

-- ============================================================
-- Emergency / ER details on the patient profile
-- Powers the Emergency tab, which previously shipped HARDCODED demo
-- contacts and a hardcoded medical summary. Those are now per-patient
-- and blank until the patient fills them in — an emergency screen must
-- never show someone else's numbers or another patient's chart.
-- Safe to re-run: columns are added only if missing.
-- ============================================================
alter table patient_profile add column if not exists allergies               text;
alter table patient_profile add column if not exists neurologist_name        text;
alter table patient_profile add column if not exists neuro_phone             text;
alter table patient_profile add column if not exists primary_care_phone      text;
alter table patient_profile add column if not exists infusion_phone          text;
alter table patient_profile add column if not exists emergency_contact_name  text;
alter table patient_profile add column if not exists emergency_contact_phone text;
alter table patient_profile add column if not exists nearest_er              text;

-- The pre-auth demo row carried a fabricated chart (RRMS / Ocrelizumab /
-- "Feb 14, 2026"). Clear it so no real account can inherit those values.
update patient_profile
   set condition = null, dmt = null, diagnosis_date = null,
       last_infusion = null, next_infusion = null, dietary_notes = null
 where patient_id = '00000000-0000-0000-0000-000000000001';


-- ============================================================
-- Trends release: energy tracking, doctor questions, food quality
-- Safe to re-run: columns/tables are created only if missing.
-- ============================================================

-- Energy: one row per day, 0-10 (0 = extreme fatigue, 10 = most energy).
create table if not exists energy_logs (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  log_date    date not null,
  score       int,                    -- 0..10
  note        text,
  created_at  timestamptz not null default now(),
  unique (patient_id, log_date)
);
create index if not exists energy_logs_patient_date_idx on energy_logs (patient_id, log_date);

-- "Ask your doctor": questions/notes a patient wants to raise at a visit.
-- Lives in its own tab; it used to be buried inside the Calendar screen.
create table if not exists doctor_questions (
  id          uuid primary key default gen_random_uuid(),
  patient_id  uuid not null,
  text        text not null,
  tag         text,                   -- symptom | medication | test | lifestyle | other
  asked       boolean not null default false,
  visit_date  date,                   -- the appointment it's queued for
  created_at  timestamptz not null default now()
);
create index if not exists doctor_questions_patient_idx on doctor_questions (patient_id, created_at);

-- Food quality category on each logged food (whole grains, leafy greens, …).
alter table nutrition_logs add column if not exists quality text;

alter table energy_logs      enable row level security;
alter table doctor_questions enable row level security;

drop policy if exists "owner all energy_logs"      on energy_logs;
drop policy if exists "owner all doctor_questions" on doctor_questions;
create policy "owner all energy_logs" on energy_logs
  for all using (patient_id = auth.uid()) with check (patient_id = auth.uid());
create policy "owner all doctor_questions" on doctor_questions
  for all using (patient_id = auth.uid()) with check (patient_id = auth.uid());

-- ============================================================
-- Physician panel: cross-patient READ access.
--
-- This is the "next iteration" the profiles RLS section flagged. A physician
-- can now SELECT the rows of patients linked to them (profiles.physician_id =
-- the physician's uid) — read-only, and only for their own patients. The
-- existing "owner all …" policies are untouched, so a patient still fully owns
-- their data; RLS combines policies with OR, so these simply ADD physician
-- read on top. No policy grants a physician write access to patient data.
--
-- Events carry an optional time-of-day for richer reminders (older rows null).
-- ============================================================
alter table events add column if not exists time text;

-- IMPORTANT: an RLS policy on `profiles` must NOT itself query `profiles`, or
-- Postgres raises "infinite recursion detected in policy" (42P17) and EVERY read
-- of the table fails — including a user reading their own row, which silently
-- drops their role and makes a physician look like a patient. So the linkage
-- check lives in a SECURITY DEFINER function, which reads `profiles` bypassing
-- RLS (no recursion). Marked STABLE so the planner can cache it per statement.
create or replace function is_my_patient(pid uuid)
  returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from profiles where id = pid and physician_id = auth.uid());
$$;

-- Physicians can read the profile rows of their own patients (to list the panel).
-- Plain column compare — no subquery on profiles, so no recursion.
drop policy if exists "physician reads patients" on profiles;
create policy "physician reads patients" on profiles
  for select using (physician_id = auth.uid());

-- The same read grant across every per-patient tracking table, via the helper.
do $$
declare
  t text;
  tables text[] := array['patient_profile','nutrition_logs','exercise_logs','sleep_logs',
    'mood_logs','readiness_logs','symptom_logs','energy_logs','roadmap_progress','streak_state',
    'events','doctor_questions','provider_questions','resources'];
begin
  foreach t in array tables loop
    execute format('drop policy if exists %I on %I', 'physician reads ' || t, t);
    execute format('create policy %I on %I for select using (is_my_patient(patient_id))',
      'physician reads ' || t, t);
  end loop;
end $$;

-- ============================================================
-- Web links as sources. A document can now be a fetched web page instead of an
-- uploaded file: storage_path becomes optional, and a link carries its URL +
-- kind. The ingest function fetches the page, extracts readable text, and chunks
-- it exactly like a file, so the assistant answers from links too. Links also
-- surface as openable cards in Learn → Resources.
-- ============================================================
alter table documents alter column storage_path drop not null;
alter table documents add column if not exists source_url text;
alter table documents add column if not exists kind text not null default 'file';
