-- =============================================================================
-- HP Quest – Row Level Security
--
-- Modell: klienter (rollen authenticated) får LÄSA sina egna rader och publicerat
-- innehåll. ALLA skrivningar till resultat-, XP- och träningstabeller sker via
-- servern (service_role), som rättar mot facit och räknar XP. Det skyddar mot
-- manipulerad XP och manipulerade resultat.
-- =============================================================================

do $$
declare t text;
begin
  foreach t in array array[
    'app_config','content_sources','import_batches','exams','exam_sections','passages',
    'questions','question_versions','question_options','question_media','answer_keys',
    'exam_norms','item_statistics','scoring_models','profiles','practice_sessions',
    'practice_answers','score_estimates','official_results','user_statistics',
    'xp_transactions','achievements','user_achievements','streaks','streak_days',
    'daily_goals','daily_challenges','friend_requests','friendships','challenges',
    'challenge_participants','leaderboards','ai_evaluations'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    -- Anonyma användare får ingenting.
    execute format('revoke all on public.%I from anon', t);
    -- Inloggade får som utgångsläge bara läsa (policyer avgör vilka rader).
    execute format('revoke insert, update, delete, truncate on public.%I from authenticated', t);
  end loop;
end $$;

revoke all on public.published_questions from anon;

-- ---------------------------------------------------------------------------
-- Innehåll: läsbart för inloggade om rättighetsstatusen får visas.
-- Facit, normtabeller, statistik, importer och historik: ingen klientåtkomst.
-- ---------------------------------------------------------------------------
create policy "exams_read" on public.exams for select to authenticated
  using (public.content_visible(rights_status));

create policy "exam_sections_read" on public.exam_sections for select to authenticated
  using (exists (select 1 from public.exams e where e.id = exam_id and public.content_visible(e.rights_status)));

create policy "passages_read" on public.passages for select to authenticated
  using (public.content_visible(rights_status));

create policy "questions_read" on public.questions for select to authenticated
  using (is_active and public.content_visible(rights_status));

create policy "question_options_read" on public.question_options for select to authenticated
  using (exists (
    select 1 from public.questions q
    where q.id = question_id and q.is_active and public.content_visible(q.rights_status)
  ));

create policy "question_media_read" on public.question_media for select to authenticated
  using (
    exists (select 1 from public.questions q where q.id = question_id and public.content_visible(q.rights_status))
    or exists (select 1 from public.passages p where p.id = passage_id and public.content_visible(p.rights_status))
  );

create policy "content_sources_read" on public.content_sources for select to authenticated using (true);
create policy "achievements_read" on public.achievements for select to authenticated using (true);
create policy "daily_challenges_read" on public.daily_challenges for select to authenticated using (true);
create policy "scoring_models_read" on public.scoring_models for select to authenticated using (true);
-- answer_keys, exam_norms, item_statistics, import_batches, question_versions,
-- app_config, ai_evaluations: inga policyer = ingen klientåtkomst.

-- ---------------------------------------------------------------------------
-- Egen data: läs egna rader.
-- ---------------------------------------------------------------------------
create policy "profiles_read_own" on public.profiles for select to authenticated
  using (id = (select auth.uid()));

-- Profilen får uppdateras direkt, men bara ofarliga kolumner (inte XP eller admin).
grant update (username, display_name, avatar_path, target_score, exam_date, daily_goal_questions,
  timezone, privacy_level, onboarding_completed, theme, reminders_enabled, reminder_time)
  on public.profiles to authenticated;
create policy "profiles_update_own" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

do $$
declare t text;
begin
  foreach t in array array[
    'practice_sessions','practice_answers','score_estimates','official_results',
    'user_statistics','xp_transactions','user_achievements','streaks','streak_days','daily_goals'
  ] loop
    execute format(
      'create policy %I on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t || '_read_own', t
    );
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Socialt (fas 2): läs det som rör en själv. Skrivningar via servern.
-- ---------------------------------------------------------------------------
create policy "friend_requests_read" on public.friend_requests for select to authenticated
  using ((select auth.uid()) in (from_user, to_user));
create policy "friendships_read" on public.friendships for select to authenticated
  using ((select auth.uid()) in (user_a, user_b));
-- Hjälpfunktion (security definer) för att undvika rekursiva policyer.
create or replace function public.is_challenge_participant(cid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.challenge_participants p
    where p.challenge_id = cid and p.user_id = (select auth.uid())
  );
$$;

create policy "challenges_read" on public.challenges for select to authenticated
  using (creator_id = (select auth.uid()) or public.is_challenge_participant(id));
create policy "challenge_participants_read" on public.challenge_participants for select to authenticated
  using (user_id = (select auth.uid()) or public.is_challenge_participant(challenge_id));
create policy "leaderboards_read" on public.leaderboards for select to authenticated using (true);

-- ---------------------------------------------------------------------------
-- Storage: bucket för frågemedia (privat, läsbar för inloggade).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('question-media', 'question-media', false)
on conflict (id) do nothing;

create policy "question_media_objects_read" on storage.objects for select to authenticated
  using (bucket_id = 'question-media');
