-- =============================================================================
-- HP Quest – innehåll: prov, frågor, facit, normering
-- Se DATABASE.md för relationer och designbeslut.
-- =============================================================================

create extension if not exists citext with schema extensions;

create type public.section_code as enum ('ORD', 'LAS', 'MEK', 'ELF', 'XYZ', 'KVA', 'NOG', 'DTK');
create type public.exam_part as enum ('verbal', 'quant');
create type public.provenance as enum ('OFFICIAL', 'ORIGINAL', 'IMPORTED', 'TEST');
create type public.rights_status as enum ('unknown', 'personal_use', 'licensed', 'own');
create type public.media_kind as enum ('image', 'diagram', 'map', 'table');
create type public.answer_key_source as enum ('official_key', 'author', 'verified');

-- Instansens inställningar (t.ex. vilka rättighetsstatusar som får visas).
create table public.app_config (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into public.app_config (key, value) values
  ('visible_rights_statuses', '["personal_use", "licensed", "own"]'::jsonb);

create or replace function public.content_visible(r public.rights_status)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.app_config
    where key = 'visible_rights_statuses' and value ? r::text
  );
$$;

-- Varifrån innehållet kommer.
create table public.content_sources (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('uhr_pdf', 'uhr_web', 'own', 'test', 'other')),
  title text not null,
  url text,
  license_note text,
  retrieved_at date,
  created_at timestamptz not null default now()
);

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references public.content_sources (id) on delete set null,
  kind text not null check (kind in ('json', 'pdf', 'csv', 'manual')),
  file_name text,
  file_hash text,
  parser_version text not null,
  status text not null default 'imported' check (status in ('imported', 'reviewed', 'published', 'rejected')),
  report jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

-- Ett provtillfälle, t.ex. "Högskoleprovet hösten 2024".
create table public.exams (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  label text not null,
  year int not null check (year between 1977 and 2100),
  term text not null check (term in ('var', 'host')),
  exam_date date,
  format_id text not null default 'HP2011',
  provenance public.provenance not null,
  rights_status public.rights_status not null default 'unknown',
  source_id uuid references public.content_sources (id) on delete set null,
  import_batch_id uuid references public.import_batches (id) on delete set null,
  notes text,
  created_at timestamptz not null default now()
);

-- Provpass och delprov inom ett prov.
create table public.exam_sections (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  pass int not null check (pass between 1 and 10),
  part public.exam_part not null,
  section public.section_code not null,
  position int not null default 0,
  is_normed boolean not null default true,
  minutes int not null default 55,
  unique (exam_id, pass, section)
);
create index exam_sections_exam_idx on public.exam_sections (exam_id);

-- Delade texter (LÄS, ELF) och underlag (DTK) – en text, flera frågor.
create table public.passages (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid references public.exams (id) on delete cascade,
  section public.section_code not null,
  title text,
  body text not null,
  source_note text,
  provenance public.provenance not null,
  rights_status public.rights_status not null default 'unknown',
  created_at timestamptz not null default now()
);
create index passages_exam_idx on public.passages (exam_id);

create table public.questions (
  id uuid primary key default gen_random_uuid(),
  version int not null default 1 check (version > 0),
  section public.section_code not null,
  exam_id uuid references public.exams (id) on delete cascade,
  exam_section_id uuid references public.exam_sections (id) on delete set null,
  pass int,
  number int check (number > 0),
  stem text not null,
  -- NOG: påståendena (1) och (2). KVA: kvantitet I och II.
  statements jsonb,
  passage_id uuid references public.passages (id) on delete set null,
  difficulty text check (difficulty in ('easy', 'medium', 'hard')),
  provenance public.provenance not null,
  rights_status public.rights_status not null default 'unknown',
  source_id uuid references public.content_sources (id) on delete set null,
  source_note text,
  import_batch_id uuid references public.import_batches (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- En officiell fråga måste höra till ett prov.
  constraint official_requires_exam check (provenance <> 'OFFICIAL' or (exam_id is not null and source_id is not null))
);
create unique index questions_exam_pass_number_uidx on public.questions (exam_id, pass, number)
  where exam_id is not null and pass is not null and number is not null;
create index questions_section_idx on public.questions (section, rights_status) where is_active;
create index questions_exam_idx on public.questions (exam_id);
create index questions_passage_idx on public.questions (passage_id);

-- Historik över tidigare versioner av en fråga (gamla svar pekar på sin version).
create table public.question_versions (
  question_id uuid not null references public.questions (id) on delete cascade,
  version int not null,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  primary key (question_id, version)
);

create table public.question_options (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  label text not null check (label in ('A', 'B', 'C', 'D', 'E')),
  text text not null,
  position int not null default 0,
  unique (question_id, label)
);
create index question_options_question_idx on public.question_options (question_id);

create table public.question_media (
  id uuid primary key default gen_random_uuid(),
  question_id uuid references public.questions (id) on delete cascade,
  passage_id uuid references public.passages (id) on delete cascade,
  kind public.media_kind not null,
  storage_path text,
  table_data jsonb,
  alt text not null,
  width int,
  height int,
  position int not null default 0,
  constraint media_owner check ((question_id is null) <> (passage_id is null)),
  constraint media_content check (storage_path is not null or table_data is not null)
);
create index question_media_question_idx on public.question_media (question_id);
create index question_media_passage_idx on public.question_media (passage_id);

-- Facit. Separat tabell utan läsrätt för klienter – rättning sker på servern.
create table public.answer_keys (
  question_id uuid not null references public.questions (id) on delete cascade,
  question_version int not null,
  correct_option_id uuid not null references public.question_options (id) on delete cascade,
  source public.answer_key_source not null,
  verified_at timestamptz,
  notes text,
  primary key (question_id, question_version)
);

-- Facit måste peka på ett alternativ i samma fråga.
create or replace function public.check_answer_key_option()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.question_options o
    where o.id = new.correct_option_id and o.question_id = new.question_id
  ) then
    raise exception 'Facit pekar på ett alternativ som inte tillhör frågan %', new.question_id;
  end if;
  return new;
end;
$$;
create trigger answer_keys_option_check
  before insert or update on public.answer_keys
  for each row execute function public.check_answer_key_option();

-- Officiella normeringstabeller per provtillfälle och del.
create table public.exam_norms (
  id uuid primary key default gen_random_uuid(),
  exam_id uuid not null references public.exams (id) on delete cascade,
  part public.exam_part not null,
  raw_min int not null check (raw_min >= 0),
  raw_max int not null,
  normed numeric(3, 2) not null check (normed between 0 and 2),
  source_id uuid references public.content_sources (id) on delete set null,
  check (raw_max >= raw_min),
  unique (exam_id, part, raw_min)
);
create index exam_norms_exam_idx on public.exam_norms (exam_id, part);

-- Empirisk statistik per fråga (kalibrering). Kan alltid räknas om från svaren.
create table public.item_statistics (
  question_id uuid primary key references public.questions (id) on delete cascade,
  responses int not null default 0,
  correct int not null default 0,
  option_counts jsonb not null default '{}'::jsonb,
  b numeric,
  b_sd numeric,
  a numeric,
  model_version text,
  updated_at timestamptz not null default now()
);

-- Versioner av scoring-modellen, så att gamla estimat kan återskapas.
create table public.scoring_models (
  version text primary key,
  description text not null,
  params jsonb not null,
  active_from timestamptz not null default now()
);

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;
create trigger questions_touch before update on public.questions
  for each row execute function public.touch_updated_at();

-- Vy med det som får visas för användare (utan facit).
create view public.published_questions
with (security_invoker = true) as
  select q.*
  from public.questions q
  where q.is_active and public.content_visible(q.rights_status);
