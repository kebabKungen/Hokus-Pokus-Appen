-- Issue #2: fler AI-leverantörer (Claude, ChatGPT, Gemini), vald modell per nyckel
-- och en egen instruktion för hur AI:n ska bete sig.

alter table public.user_ai_keys drop constraint if exists user_ai_keys_provider_check;
alter table public.user_ai_keys
  add constraint user_ai_keys_provider_check check (provider in ('anthropic', 'openai', 'google'));
alter table public.user_ai_keys add column if not exists model text check (char_length(model) <= 100);

-- Egen AI-instruktion. Ligger i en egen tabell som bara servern når (inte i
-- profiles, som delvis kan läsas av vänner).
create table if not exists public.user_ai_settings (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  instructions text not null default '' check (char_length(instructions) <= 1000),
  updated_at timestamptz not null default now()
);
alter table public.user_ai_settings enable row level security;
revoke all on public.user_ai_settings from anon, authenticated;
