-- Issue #14: sparade frågor med AI-förklaring och egen anteckning.
-- Bara referenser till frågor sparas (frågetexten finns redan i questions).
-- Alla skrivningar sker via servern (service role); klienter får bara läsa sina egna rader.

create table public.saved_questions (
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  session_id uuid references public.practice_sessions (id) on delete set null,
  selected_option_id uuid references public.question_options (id) on delete set null,
  -- Ögonblicksbild av AI-förklaringen när frågan sparades.
  explanation jsonb check (explanation is null or (jsonb_typeof(explanation) = 'object' and pg_column_size(explanation) < 16384)),
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, question_id)
);
create index saved_questions_user_idx on public.saved_questions (user_id, created_at desc);

alter table public.saved_questions enable row level security;
revoke all on public.saved_questions from anon;
revoke insert, update, delete, truncate on public.saved_questions from authenticated;
create policy saved_questions_read_own on public.saved_questions
  for select to authenticated using (user_id = (select auth.uid()));
