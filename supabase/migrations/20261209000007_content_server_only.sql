-- =============================================================================
-- Provinnehåll läses bara via servern.
--
-- Appen är för personligt bruk och kan innehålla prov från UHR. Webb- och
-- mobilklienten läser aldrig innehåll direkt från databasen (allt går via /api,
-- som kontrollerar behörighet). Därför tas klienternas läsrätt till innehåll bort,
-- så att ett konto som skapats direkt mot Supabase inte kan läsa frågebanken.
-- =============================================================================

drop policy if exists "exams_read" on public.exams;
drop policy if exists "exam_sections_read" on public.exam_sections;
drop policy if exists "passages_read" on public.passages;
drop policy if exists "questions_read" on public.questions;
drop policy if exists "question_options_read" on public.question_options;
drop policy if exists "question_media_read" on public.question_media;
drop policy if exists "content_sources_read" on public.content_sources;
drop policy if exists "daily_challenges_read" on public.daily_challenges;
drop policy if exists "question_media_objects_read" on storage.objects;

revoke all on public.published_questions from authenticated;
