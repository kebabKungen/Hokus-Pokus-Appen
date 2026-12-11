-- AI-skapade ELF-texter. Texten tillhör den som skapade den, på samma sätt som AI-uppgifter.
-- Passager läses bara via servern (se 20261209000007_content_server_only.sql).
alter table public.passages
  add column owner_user_id uuid references public.profiles (id) on delete cascade;

alter table public.passages
  add constraint passages_ai_generated_has_owner
  check ((provenance = 'AI_GENERATED') = (owner_user_id is not null));

create index passages_owner_idx on public.passages (owner_user_id) where owner_user_id is not null;
