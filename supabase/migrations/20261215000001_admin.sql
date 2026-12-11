-- Issue #15: adminpanel. Adresser som admin har gett åtkomst, utöver ALLOWED_EMAILS i serverns miljö.
-- Bara servern (service role) når tabellen; klienter har inga rättigheter alls.

create table public.allowed_emails (
  email text primary key check (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  added_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.allowed_emails enable row level security;
revoke all on public.allowed_emails from anon, authenticated;
