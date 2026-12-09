-- =============================================================================
-- HP Quest – förberedda tabeller för fas 2 (socialt) och fas 3 (AI).
-- Inga klientskrivningar; all logik kommer att gå via servern.
-- =============================================================================

create table public.friend_requests (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'declined', 'cancelled')),
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  check (from_user <> to_user),
  unique (from_user, to_user)
);
create index friend_requests_to_idx on public.friend_requests (to_user, status);

-- En rad per vänpar (user_a < user_b) – ingen dubblering.
create table public.friendships (
  user_a uuid not null references public.profiles (id) on delete cascade,
  user_b uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_a, user_b),
  check (user_a < user_b)
);
create index friendships_b_idx on public.friendships (user_b);

create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references public.profiles (id) on delete cascade,
  type text not null default 'async' check (type in ('async', 'realtime')),
  config jsonb not null,
  question_ids uuid[] not null,
  status text not null default 'open' check (status in ('open', 'running', 'finished', 'expired', 'cancelled')),
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

create table public.challenge_participants (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  session_id uuid references public.practice_sessions (id) on delete set null,
  -- Sätts endast av servern efter rättning.
  score int,
  time_ms int,
  finished_at timestamptz,
  primary key (challenge_id, user_id)
);

create table public.leaderboards (
  id uuid primary key default gen_random_uuid(),
  period text not null check (period in ('week', 'month')),
  period_start date not null,
  kind text not null check (kind in ('xp', 'hp_estimate')),
  scope text not null default 'global',
  snapshot jsonb not null,
  computed_at timestamptz not null default now(),
  unique (period, period_start, kind, scope)
);

-- AI-resultat (förklaringar cachas här och delas mellan användare).
create table public.ai_evaluations (
  id uuid primary key default gen_random_uuid(),
  cache_key text unique,
  user_id uuid references public.profiles (id) on delete cascade,
  question_id uuid references public.questions (id) on delete cascade,
  kind text not null,
  prompt_version text not null,
  model text not null,
  output jsonb not null,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  status text not null default 'ok' check (status in ('ok', 'rejected', 'error')),
  created_at timestamptz not null default now()
);
create index ai_evaluations_question_idx on public.ai_evaluations (question_id);
