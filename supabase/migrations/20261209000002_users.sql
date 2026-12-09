-- =============================================================================
-- HP Quest – användare, träning, resultat, gamification
-- Principer: svar och XP är append-only; aggregat kan alltid återskapas.
-- =============================================================================

create type public.session_mode as enum ('quick', 'targeted', 'timed', 'full_exam', 'daily_challenge', 'challenge');
create type public.session_state as enum ('active', 'paused', 'completed', 'abandoned');
create type public.privacy_level as enum ('private', 'friends', 'public');

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext not null unique
    check (char_length(username) between 3 and 24 and username ~ '^[a-zA-Z0-9_åäöÅÄÖ]+$'),
  display_name text check (char_length(display_name) <= 40),
  avatar_path text,
  target_score numeric(3, 2) not null default 1.50 check (target_score between 0.05 and 2.00),
  exam_date date,
  daily_goal_questions int not null default 10 check (daily_goal_questions between 5 and 100),
  timezone text not null default 'Europe/Stockholm',
  privacy_level public.privacy_level not null default 'private',
  onboarding_completed boolean not null default false,
  theme text not null default 'system' check (theme in ('system', 'light', 'dark')),
  reminders_enabled boolean not null default false,
  reminder_time text check (reminder_time ~ '^\d{2}:\d{2}$'),
  -- Cache av sum(xp_transactions.amount); underhålls av trigger, aldrig av klienten.
  xp_total int not null default 0,
  is_admin boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- Skapar en profil automatiskt när ett konto registreras.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, username)
  values (new.id, 'user_' || substr(replace(new.id::text, '-', ''), 1, 10))
  on conflict (id) do nothing;
  insert into public.streaks (user_id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

create table public.practice_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  mode public.session_mode not null,
  state public.session_state not null default 'active',
  config jsonb not null,
  -- [{position, questionId, pass}] – frågelistan låses när passet skapas.
  items jsonb not null,
  exam_id uuid references public.exams (id) on delete set null,
  -- Autosparade, ännu ej inlämnade svar (helt prov).
  draft jsonb not null default '{}'::jsonb,
  started_at timestamptz not null default now(),
  completed_at timestamptz,
  last_activity_at timestamptz not null default now(),
  -- Optimistisk låsning vid autosparning från flera enheter.
  version int not null default 1,
  active_device text,
  client_session_id uuid unique,
  daily_challenge_date date
);
create index practice_sessions_user_idx on public.practice_sessions (user_id, started_at desc);
create index practice_sessions_active_idx on public.practice_sessions (user_id) where state in ('active', 'paused');
-- En daglig utmaning per användare och dag.
create unique index practice_sessions_daily_uidx on public.practice_sessions (user_id, daily_challenge_date)
  where daily_challenge_date is not null;

-- Svar: oföränderliga händelser. id genereras av klienten (idempotensnyckel).
create table public.practice_answers (
  id uuid primary key,
  session_id uuid not null references public.practice_sessions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  question_version int not null,
  -- Denormaliserat (oföränderligt) för snabb statistik.
  section public.section_code not null,
  selected_option_id uuid references public.question_options (id) on delete set null,
  is_correct boolean not null,
  time_spent_ms int not null check (time_spent_ms >= 0),
  -- Klientens tidpunkt, begränsad till [passets start, mottagandet].
  answered_at timestamptz not null,
  received_at timestamptz not null default now(),
  -- Datum i användarens tidszon (för streak och dagliga mål).
  local_date date not null,
  unique (session_id, question_id)
);
create index practice_answers_user_time_idx on public.practice_answers (user_id, answered_at desc);
create index practice_answers_user_section_idx on public.practice_answers (user_id, section, answered_at desc);
create index practice_answers_user_question_idx on public.practice_answers (user_id, question_id, answered_at desc);
create index practice_answers_question_idx on public.practice_answers (question_id);

-- Löpande HP-estimat. Ett nytt rad per beräkning; gamla rader bevaras.
create table public.score_estimates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  model_version text not null,
  total numeric(3, 2) not null,
  total_low numeric(3, 2) not null,
  total_high numeric(3, 2) not null,
  total_median numeric(5, 3) not null,
  verbal numeric(3, 2) not null,
  verbal_low numeric(3, 2) not null,
  verbal_high numeric(3, 2) not null,
  quant numeric(3, 2) not null,
  quant_low numeric(3, 2) not null,
  quant_high numeric(3, 2) not null,
  reliability text not null check (reliability in ('limited', 'moderate', 'high')),
  coverage numeric(4, 3) not null,
  answers int not null,
  sufficient boolean not null,
  sections jsonb not null,
  norm_source text not null check (norm_source in ('official', 'provisional')),
  inputs_hash text not null,
  computed_at timestamptz not null default now(),
  unique (user_id, model_version, inputs_hash)
);
create index score_estimates_user_idx on public.score_estimates (user_id, computed_at desc);

-- Officiellt normerade resultat från hela autentiska prov.
create table public.official_results (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid not null unique references public.practice_sessions (id) on delete cascade,
  exam_id uuid not null references public.exams (id) on delete cascade,
  raw_verbal int not null,
  raw_quant int not null,
  normed_verbal numeric(3, 2),
  normed_quant numeric(3, 2),
  normed_total numeric(3, 2),
  created_at timestamptz not null default now()
);
create index official_results_user_idx on public.official_results (user_id, created_at desc);

-- Daglig statistik per delprov – underhålls av trigger, kan återskapas från svaren.
create table public.user_statistics (
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  section public.section_code not null,
  answers int not null default 0,
  correct int not null default 0,
  time_ms bigint not null default 0,
  primary key (user_id, date, section)
);

create or replace function public.on_answer_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.user_statistics (user_id, date, section, answers, correct, time_ms)
  values (new.user_id, new.local_date, new.section, 1, case when new.is_correct then 1 else 0 end, new.time_spent_ms)
  on conflict (user_id, date, section) do update set
    answers = public.user_statistics.answers + 1,
    correct = public.user_statistics.correct + excluded.correct,
    time_ms = public.user_statistics.time_ms + excluded.time_ms;

  insert into public.item_statistics (question_id, responses, correct)
  values (new.question_id, 1, case when new.is_correct then 1 else 0 end)
  on conflict (question_id) do update set
    responses = public.item_statistics.responses + 1,
    correct = public.item_statistics.correct + excluded.correct,
    updated_at = now();
  return new;
end;
$$;
create trigger practice_answers_after_insert
  after insert on public.practice_answers
  for each row execute function public.on_answer_inserted();

-- XP: append-only. Samma händelse kan aldrig ge XP två gånger.
create table public.xp_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount int not null check (amount >= 0),
  reason text not null check (reason in ('answer', 'session_complete', 'full_exam', 'daily_challenge', 'daily_goal', 'weekly_goal', 'achievement', 'streak_milestone')),
  source_type text not null,
  source_id text not null,
  rule_version text not null,
  local_date date not null,
  created_at timestamptz not null default now(),
  unique (user_id, reason, source_id)
);
create index xp_transactions_user_idx on public.xp_transactions (user_id, created_at desc);
create index xp_transactions_user_date_idx on public.xp_transactions (user_id, local_date);

create or replace function public.on_xp_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set xp_total = xp_total + new.amount where id = new.user_id;
  return new;
end;
$$;
create trigger xp_transactions_after_insert
  after insert on public.xp_transactions
  for each row execute function public.on_xp_inserted();

create table public.achievements (
  code text primary key,
  title text not null,
  description text not null,
  icon text not null,
  metric text not null,
  threshold numeric not null,
  xp_reward int not null default 0,
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.user_achievements (
  user_id uuid not null references public.profiles (id) on delete cascade,
  achievement_code text not null references public.achievements (code) on delete cascade,
  unlocked_at timestamptz not null default now(),
  context jsonb not null default '{}'::jsonb,
  primary key (user_id, achievement_code)
);

create table public.streaks (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  current int not null default 0,
  longest int not null default 0,
  last_active_date date,
  freezes_available int not null default 1 check (freezes_available between 0 and 5),
  updated_at timestamptz not null default now()
);

-- Kalendern: en rad per dag med aktivitet eller använd freeze.
create table public.streak_days (
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  answers int not null default 0,
  active boolean not null default false,
  frozen boolean not null default false,
  primary key (user_id, date)
);

create table public.daily_goals (
  user_id uuid not null references public.profiles (id) on delete cascade,
  date date not null,
  target int not null,
  progress int not null default 0,
  completed_at timestamptz,
  primary key (user_id, date)
);

-- Samma frågor för alla användare under ett datum.
create table public.daily_challenges (
  date date primary key,
  question_ids uuid[] not null,
  created_at timestamptz not null default now()
);

-- Profiltrigger på auth.users skapas sist (streaks måste finnas).
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
