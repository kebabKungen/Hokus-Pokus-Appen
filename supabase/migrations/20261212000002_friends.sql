-- Issue #3: vänner (vänlista, lyckohälsningar), topplista och tävlingar mot vänner.
-- Alla skrivningar sker via servern (service role); klienter får bara läsa det som rör dem.

-- Lyckohälsning till en vän, högst en per vän och dag.
create table if not exists public.friend_cheers (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  local_date date not null,
  created_at timestamptz not null default now(),
  check (from_user <> to_user),
  unique (from_user, to_user, local_date)
);
create index if not exists friend_cheers_to_idx on public.friend_cheers (to_user, created_at desc);
alter table public.friend_cheers enable row level security;
revoke all on public.friend_cheers from anon;
revoke insert, update, delete, truncate on public.friend_cheers from authenticated;
drop policy if exists "friend_cheers_read" on public.friend_cheers;
create policy "friend_cheers_read" on public.friend_cheers for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));

-- En inbjuden vän kan tacka nej till en tävling.
alter table public.challenge_participants add column if not exists declined_at timestamptz;
create index if not exists challenges_creator_idx on public.challenges (creator_id, created_at desc);
create index if not exists challenge_participants_user_idx on public.challenge_participants (user_id);
create index if not exists challenge_participants_session_idx on public.challenge_participants (session_id);
create index if not exists friend_requests_from_idx on public.friend_requests (from_user, status);

-- XP för vunnen tävling.
alter table public.xp_transactions drop constraint if exists xp_transactions_reason_check;
alter table public.xp_transactions add constraint xp_transactions_reason_check check (
  reason in ('answer', 'session_complete', 'full_exam', 'daily_challenge', 'daily_goal', 'weekly_goal',
             'achievement', 'streak_milestone', 'challenge_win')
);
