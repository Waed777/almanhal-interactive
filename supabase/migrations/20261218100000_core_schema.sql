-- =====================================================================
-- Al Manhal Interactive — 01: core schema
-- Safe to re-run: IF NOT EXISTS / CREATE OR REPLACE / ON CONFLICT only.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- Internal schema: NOT exposed through the Supabase API.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;  -- only for the role helpers used inside RLS policies

-- ---------------------------------------------------------------------
-- updated_at helper
-- ---------------------------------------------------------------------
create or replace function private.set_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end $$;

-- ---------------------------------------------------------------------
-- Reference data: school grades
-- ---------------------------------------------------------------------
create table if not exists public.grade_levels (
  code        text primary key check (code ~ '^[A-Z0-9_]{1,12}$'),
  label       text not null,
  stage       text not null check (stage in ('middle', 'secondary')),
  sort_order  int  not null,
  created_at  timestamptz not null default now()
);

insert into public.grade_levels (code, label, stage, sort_order) values
  ('M1', 'الصف الأول المتوسط',  'middle',    1),
  ('M2', 'الصف الثاني المتوسط', 'middle',    2),
  ('M3', 'الصف الثالث المتوسط', 'middle',    3),
  ('S1', 'الصف الأول الثانوي',  'secondary', 4),
  ('S2', 'الصف الثاني الثانوي', 'secondary', 5),
  ('S3', 'الصف الثالث الثانوي', 'secondary', 6)
on conflict (code) do update
  set label = excluded.label, stage = excluded.stage, sort_order = excluded.sort_order;

-- ---------------------------------------------------------------------
-- campaigns (المبادرات)
-- ---------------------------------------------------------------------
create table if not exists public.campaigns (
  id                     uuid primary key default gen_random_uuid(),
  slug                   text not null unique
                           check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) between 3 and 60),
  title                  text not null check (char_length(btrim(title)) between 3 and 120),
  tagline                text check (tagline is null or char_length(tagline) <= 160),
  description            text check (description is null or char_length(description) <= 2000),
  occasion               text check (occasion is null or char_length(occasion) <= 160),
  school_name            text not null default 'متوسطة وثانوية المنهل – مدارس المنهل الأهلية',
  department             text not null default 'النشاط الطلابي',
  organizer_name         text check (organizer_name is null or char_length(organizer_name) <= 120),
  cover_url              text check (cover_url is null or cover_url ~ '^(https://|/)'),
  starts_at              timestamptz,
  ends_at                timestamptz,
  status                 text not null default 'draft' check (status in ('draft', 'active', 'closed', 'archived')),
  registration_open      boolean not null default false,
  allowed_grades         text[] not null default '{}',
  participation_policy   text not null default 'single' check (participation_policy in ('single', 'multiple')),
  max_attempts           int  not null default 1 check (max_attempts between 1 and 10),
  sequential_stations    boolean not null default true,
  certificate_enabled    boolean not null default true,
  certificate_min_score  int  not null default 0 check (certificate_min_score >= 0),
  certificate_upload_url text check (certificate_upload_url is null or certificate_upload_url ~ '^https://'),
  instructions           text[] not null default '{}',
  theme                  jsonb not null default '{}'::jsonb,
  content_version        int  not null default 0,
  created_by             uuid references auth.users (id) on delete set null,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  constraint campaigns_dates_ck check (ends_at is null or starts_at is null or ends_at > starts_at),
  constraint campaigns_policy_ck check (participation_policy = 'multiple' or max_attempts = 1)
);

-- ---------------------------------------------------------------------
-- students (الطالبات) — no accounts and no passwords; one row per campaign
-- ---------------------------------------------------------------------
create table if not exists public.students (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  full_name    text not null check (char_length(full_name) between 5 and 60),
  name_key     text not null check (char_length(name_key) >= 4),
  grade_code   text not null references public.grade_levels (code),
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint students_unique_per_campaign unique (campaign_id, name_key, grade_code)
);
create index if not exists students_campaign_grade_idx on public.students (campaign_id, grade_code);

-- ---------------------------------------------------------------------
-- stations (المحطات)
-- ---------------------------------------------------------------------
create table if not exists public.stations (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  position     int  not null check (position between 1 and 50),
  title        text not null check (char_length(title) between 2 and 80),
  subtitle     text,
  intro        text,
  icon         text,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint stations_position_uk unique (campaign_id, position)
);

-- ---------------------------------------------------------------------
-- challenges (التحديات) — answer_key is never readable by students
-- ---------------------------------------------------------------------
create table if not exists public.challenges (
  id            uuid primary key default gen_random_uuid(),
  campaign_id   uuid not null references public.campaigns (id) on delete cascade,
  station_id    uuid not null references public.stations (id) on delete cascade,
  position      int  not null check (position between 1 and 50),
  kind          text not null check (kind in ('choice', 'true_false', 'order', 'spot_error', 'complete', 'match')),
  skill         text,
  prompt        text not null check (char_length(prompt) between 3 and 500),
  instructions  text,
  payload       jsonb not null default '{}'::jsonb,
  answer_key    jsonb not null,
  explanation   text,
  hint          text,
  points        int  not null check (points between 0 and 1000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  constraint challenges_position_uk unique (station_id, position)
);
create index if not exists challenges_campaign_idx on public.challenges (campaign_id);

-- ---------------------------------------------------------------------
-- rewards (الأوسمة)
-- ---------------------------------------------------------------------
create table if not exists public.rewards (
  id           uuid primary key default gen_random_uuid(),
  campaign_id  uuid not null references public.campaigns (id) on delete cascade,
  code         text not null check (code ~ '^[a-z0-9-]{2,40}$'),
  title        text not null,
  description  text,
  icon         text,
  rule         text not null check (rule in ('station_complete', 'station_perfect', 'campaign_complete', 'score_at_least')),
  station_id   uuid references public.stations (id) on delete cascade,
  threshold    int,
  sort_order   int not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint rewards_code_uk unique (campaign_id, code),
  constraint rewards_station_ck check ((rule in ('station_complete', 'station_perfect')) = (station_id is not null)),
  constraint rewards_threshold_ck check ((rule = 'score_at_least') = (threshold is not null))
);

-- ---------------------------------------------------------------------
-- attempts (المحاولات) — the browser only ever holds the raw token
-- ---------------------------------------------------------------------
create table if not exists public.attempts (
  id                uuid primary key default gen_random_uuid(),
  campaign_id       uuid not null references public.campaigns (id) on delete cascade,
  student_id        uuid not null references public.students (id) on delete cascade,
  attempt_no        int  not null default 1 check (attempt_no >= 1),
  status            text not null default 'in_progress' check (status in ('in_progress', 'completed')),
  score             int  not null default 0 check (score >= 0),
  max_score         int  not null check (max_score >= 0),
  correct_count     int  not null default 0,
  answered_count    int  not null default 0,
  token_hash        text not null unique,
  resume_code_hash  text unique,
  certificate_code  text unique,
  started_at        timestamptz not null default now(),
  last_activity_at  timestamptz not null default now(),
  completed_at      timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  constraint attempts_student_no_uk unique (student_id, attempt_no),
  constraint attempts_completion_ck check ((status = 'completed') = (completed_at is not null))
);
create index if not exists attempts_campaign_status_idx on public.attempts (campaign_id, status);
create index if not exists attempts_student_idx on public.attempts (student_id);

-- ---------------------------------------------------------------------
-- answers (الإجابات) — one per challenge per attempt
-- ---------------------------------------------------------------------
create table if not exists public.answers (
  id              uuid primary key default gen_random_uuid(),
  attempt_id      uuid not null references public.attempts (id) on delete cascade,
  challenge_id    uuid not null references public.challenges (id) on delete cascade,
  response        jsonb not null,
  is_correct      boolean not null,
  points_awarded  int not null check (points_awarded >= 0),
  answered_at     timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  constraint answers_once_uk unique (attempt_id, challenge_id)
);
create index if not exists answers_challenge_idx on public.answers (challenge_id);

-- earned rewards
create table if not exists public.attempt_rewards (
  attempt_id  uuid not null references public.attempts (id) on delete cascade,
  reward_id   uuid not null references public.rewards (id) on delete cascade,
  earned_at   timestamptz not null default now(),
  primary key (attempt_id, reward_id)
);
create index if not exists attempt_rewards_reward_idx on public.attempt_rewards (reward_id);

-- ---------------------------------------------------------------------
-- staff: admin_profiles + invites (Supabase Auth users)
-- ---------------------------------------------------------------------
create table if not exists public.admin_profiles (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  full_name   text,
  role        text not null default 'teacher' check (role in ('admin', 'teacher')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.staff_invites (
  email       text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  role        text not null check (role in ('admin', 'teacher')),
  full_name   text,
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  claimed_at  timestamptz
);

-- ---------------------------------------------------------------------
-- audit log (سجل العمليات الإدارية)
-- ---------------------------------------------------------------------
create table if not exists public.audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  actor_email  text,
  action       text not null,
  entity       text,
  entity_id    text,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists audit_log_created_idx on public.audit_log (created_at desc);

-- ---------------------------------------------------------------------
-- rate limiting buckets (internal)
-- ---------------------------------------------------------------------
create table if not exists private.rate_limits (
  bucket        text not null,
  window_start  timestamptz not null,
  hits          int not null default 0,
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['campaigns', 'students', 'stations', 'challenges', 'rewards', 'attempts', 'admin_profiles'] loop
    execute format('drop trigger if exists set_updated_at on public.%I', t);
    execute format('create trigger set_updated_at before update on public.%I for each row execute function private.set_updated_at()', t);
  end loop;
end $$;
