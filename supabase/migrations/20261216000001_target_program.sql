-- Issue #13: valt program för målsättningen (anmälningskod hos UHR, t.ex. SU-29154).
-- Listan över giltiga koder finns i @hpq/types (ADMISSION_PROGRAMS) och kontrolleras av servern.
alter table public.profiles
  add column target_program text
    check (target_program is null or target_program ~ '^[A-Z]{2,4}-[A-Z0-9]{4,6}$');

grant update (target_program) on public.profiles to authenticated;
