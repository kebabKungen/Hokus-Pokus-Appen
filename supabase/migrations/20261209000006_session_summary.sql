-- Sammanställning av ett avslutat pass (för achievements och historik) och
-- markering av personbästa i estimathistoriken.
alter table public.practice_sessions add column summary jsonb;
alter table public.score_estimates add column is_personal_best boolean not null default false;
insert into public.app_config (key, value) values ('include_test_content', '"auto"'::jsonb)
on conflict (key) do nothing;
