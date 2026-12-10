-- Teman (issue #7): valt förval och egna HSV-färger. Valideras av servern (zod); här bara en grundkontroll.
alter table public.profiles add column appearance jsonb
  check (appearance is null or (jsonb_typeof(appearance) = 'object' and pg_column_size(appearance) < 1024));

grant update (appearance) on public.profiles to authenticated;
