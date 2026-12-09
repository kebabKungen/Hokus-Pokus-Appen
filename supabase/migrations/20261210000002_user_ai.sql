-- =============================================================================
-- Egen AI-nyckel och AI-genererade uppgifter.
--
-- AI-uppgifter tillhör den som skapade dem (owner_user_id) och hålls helt skilda
-- från provbanken: de används bara i AI-övning och räknas aldrig in i statistik,
-- poänguppskattning eller dagens utmaning. Facit skrivs av AI:n och är märkt
-- 'ai_generated'.
-- =============================================================================

alter table public.questions
  add column owner_user_id uuid references public.profiles (id) on delete cascade;

alter table public.questions
  add constraint ai_generated_has_owner
  check ((provenance = 'AI_GENERATED') = (owner_user_id is not null));

create index questions_owner_idx on public.questions (owner_user_id, section) where owner_user_id is not null;

-- Användarens egen AI-nyckel, krypterad med AES-256-GCM på servern.
-- Ingen policy: bara servern (service role) kommer åt tabellen.
create table public.user_ai_keys (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  provider text not null default 'anthropic' check (provider in ('anthropic')),
  ciphertext text not null,
  iv text not null,
  tag text not null,
  last4 text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.user_ai_keys enable row level security;
revoke all on public.user_ai_keys from anon, authenticated;

-- Rapporter om felaktiga AI-uppgifter.
create table public.ai_question_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  unique (user_id, question_id)
);
alter table public.ai_question_reports enable row level security;
revoke all on public.ai_question_reports from anon, authenticated;

-- Svar på AI-uppgifter räknas inte in i statistiken.
create or replace function public.on_answer_inserted()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.questions q where q.id = new.question_id and q.owner_user_id is not null) then
    return new;
  end if;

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
