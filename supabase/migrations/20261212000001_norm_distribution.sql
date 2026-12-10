-- Issue #5: fördelningen av normerad poäng bland provdeltagarna på riktiga prov
-- (UHR:s normeringstabeller: antal och andel per normerad poäng, medelvärde och
-- standardavvikelse). Ligger i egna tabeller så att en ny import av provet
-- (som skriver om exam_norms) inte raderar dem. Endast servern läser dem.

create table if not exists public.exam_norm_distribution (
  exam_id uuid not null references public.exams (id) on delete cascade,
  part public.exam_part not null,
  normed numeric(3, 2) not null check (normed between 0 and 2),
  test_takers int not null check (test_takers >= 0),
  share numeric(5, 2) not null check (share between 0 and 100),
  primary key (exam_id, part, normed)
);

create table if not exists public.exam_part_stats (
  exam_id uuid not null references public.exams (id) on delete cascade,
  part public.exam_part not null,
  mean numeric(3, 2) not null check (mean between 0 and 2),
  sd numeric(3, 2) not null check (sd > 0 and sd <= 2),
  test_takers int not null check (test_takers > 0),
  updated_at timestamptz not null default now(),
  primary key (exam_id, part)
);

alter table public.exam_norm_distribution enable row level security;
alter table public.exam_part_stats enable row level security;
revoke all on public.exam_norm_distribution from anon, authenticated;
revoke all on public.exam_part_stats from anon, authenticated;
