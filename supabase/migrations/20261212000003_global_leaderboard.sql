-- Global topplista (issue #6): alla syns som standard, man kan välja att dölja sig.
-- Topplistan räknas ut av servern med service role; klienter får aldrig läsa andras profiler.
alter table public.profiles add column hide_from_global boolean not null default false;

-- Användaren får ändra sitt eget val direkt (samma mönster som övriga ofarliga kolumner).
grant update (hide_from_global) on public.profiles to authenticated;

create index profiles_global_idx on public.profiles (id) where not hide_from_global;
