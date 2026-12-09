-- =============================================================================
-- HP Quest – import av prov i kanoniskt format (hpq-exam-import@1).
--
-- Dokumentet valideras och förses med deterministiska UUID:n av tools/importer
-- innan det skickas hit. Funktionen är idempotent: samma dokument kan importeras
-- flera gånger. Ändrat frågeinnehåll ger en ny version av frågan; den gamla
-- sparas i question_versions och gamla svar behåller sin version.
-- Endast service_role får köra funktionen.
-- =============================================================================

create or replace function public.import_exam_document(doc jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_source_id uuid := (doc #>> '{source,id}')::uuid;
  v_exam_id uuid := (doc #>> '{exam,id}')::uuid;
  v_batch_id uuid := gen_random_uuid();
  v_rights public.rights_status;
  v_prov public.provenance;
  q jsonb;
  o jsonb;
  m jsonb;
  p jsonb;
  pass_row jsonb;
  sec text;
  pos int;
  existing record;
  v_version int;
  created int := 0;
  updated int := 0;
  unchanged int := 0;
begin
  if doc ->> 'format' <> 'hpq-exam-import@1' then
    raise exception 'Okänt importformat: %', doc ->> 'format';
  end if;

  insert into public.content_sources (id, kind, title, url, license_note, retrieved_at)
  values (
    v_source_id, doc #>> '{source,kind}', doc #>> '{source,title}', doc #>> '{source,url}',
    doc #>> '{source,licenseNote}', (doc #>> '{source,retrievedAt}')::date
  )
  on conflict (id) do update set title = excluded.title, url = excluded.url, license_note = excluded.license_note;

  insert into public.import_batches (id, source_id, kind, file_name, file_hash, parser_version, report)
  values (
    v_batch_id, v_source_id, coalesce(doc #>> '{meta,kind}', 'json'), doc #>> '{meta,fileName}',
    doc #>> '{meta,fileHash}', coalesce(doc #>> '{meta,parserVersion}', 'unknown'), coalesce(doc -> 'meta', '{}'::jsonb)
  );

  if v_exam_id is not null then
    v_rights := (doc #>> '{exam,rightsStatus}')::public.rights_status;
    v_prov := (doc #>> '{exam,provenance}')::public.provenance;
    insert into public.exams (id, code, label, year, term, exam_date, format_id, provenance, rights_status, source_id, import_batch_id, notes)
    values (
      v_exam_id, doc #>> '{exam,code}', doc #>> '{exam,label}', (doc #>> '{exam,year}')::int,
      doc #>> '{exam,term}', (doc #>> '{exam,examDate}')::date, coalesce(doc #>> '{exam,formatId}', 'HP2011'),
      v_prov, v_rights, v_source_id, v_batch_id, doc #>> '{exam,notes}'
    )
    on conflict (id) do update set
      label = excluded.label, exam_date = excluded.exam_date, provenance = excluded.provenance,
      rights_status = excluded.rights_status, notes = excluded.notes, import_batch_id = excluded.import_batch_id;

    for pass_row in select * from jsonb_array_elements(coalesce(doc -> 'passes', '[]'::jsonb)) loop
      pos := 0;
      for sec in select * from jsonb_array_elements_text(pass_row -> 'sections') loop
        insert into public.exam_sections (exam_id, pass, part, section, position, is_normed, minutes)
        values (
          v_exam_id, (pass_row ->> 'pass')::int, (pass_row ->> 'part')::public.exam_part,
          sec::public.section_code, pos, coalesce((pass_row ->> 'isNormed')::boolean, true),
          coalesce((pass_row ->> 'minutes')::int, 55)
        )
        on conflict (exam_id, pass, section) do update set
          part = excluded.part, position = excluded.position, is_normed = excluded.is_normed, minutes = excluded.minutes;
        pos := pos + 1;
      end loop;
    end loop;
  end if;

  for p in select * from jsonb_array_elements(coalesce(doc -> 'passages', '[]'::jsonb)) loop
    insert into public.passages (id, exam_id, section, title, body, source_note, provenance, rights_status)
    values (
      (p ->> 'id')::uuid, v_exam_id, (p ->> 'section')::public.section_code, p ->> 'title', p ->> 'body',
      p ->> 'sourceNote', (p ->> 'provenance')::public.provenance, (p ->> 'rightsStatus')::public.rights_status
    )
    on conflict (id) do update set
      title = excluded.title, body = excluded.body, source_note = excluded.source_note,
      provenance = excluded.provenance, rights_status = excluded.rights_status;
    delete from public.question_media where passage_id = (p ->> 'id')::uuid;
    pos := 0;
    for m in select * from jsonb_array_elements(coalesce(p -> 'media', '[]'::jsonb)) loop
      insert into public.question_media (passage_id, kind, storage_path, table_data, alt, width, height, position)
      values ((p ->> 'id')::uuid, (m ->> 'kind')::public.media_kind, m ->> 'path', m -> 'table', m ->> 'alt',
        (m ->> 'width')::int, (m ->> 'height')::int, pos);
      pos := pos + 1;
    end loop;
  end loop;

  for q in select * from jsonb_array_elements(doc -> 'questions') loop
    select id, version into existing
    from public.questions where id = (q ->> 'id')::uuid;

    if not found then
      v_version := 1;
      insert into public.questions (
        id, version, section, exam_id, exam_section_id, pass, number, stem, statements, passage_id,
        difficulty, provenance, rights_status, source_id, source_note, import_batch_id
      ) values (
        (q ->> 'id')::uuid, 1, (q ->> 'section')::public.section_code, v_exam_id,
        (select es.id from public.exam_sections es where es.exam_id = v_exam_id
           and es.pass = (q ->> 'pass')::int and es.section = (q ->> 'section')::public.section_code),
        (q ->> 'pass')::int, (q ->> 'number')::int, q ->> 'stem', q -> 'statements',
        (q ->> 'passageId')::uuid, q ->> 'difficulty', (q ->> 'provenance')::public.provenance,
        (q ->> 'rightsStatus')::public.rights_status, v_source_id, q ->> 'sourceNote', v_batch_id
      );
      created := created + 1;
    elsif exists (
      select 1 from public.question_versions qv
      where qv.question_id = existing.id and qv.version = existing.version
        and qv.snapshot ->> 'contentHash' = q ->> 'contentHash'
    ) then
      v_version := existing.version;
      -- Innehållet är oförändrat; uppdatera endast metadata.
      update public.questions set
        provenance = (q ->> 'provenance')::public.provenance,
        rights_status = (q ->> 'rightsStatus')::public.rights_status,
        difficulty = q ->> 'difficulty', source_note = q ->> 'sourceNote', is_active = true
      where id = existing.id;
      unchanged := unchanged + 1;
    else
      v_version := existing.version + 1;
      update public.questions set
        version = v_version, section = (q ->> 'section')::public.section_code, stem = q ->> 'stem',
        statements = q -> 'statements', passage_id = (q ->> 'passageId')::uuid,
        difficulty = q ->> 'difficulty', provenance = (q ->> 'provenance')::public.provenance,
        rights_status = (q ->> 'rightsStatus')::public.rights_status, source_note = q ->> 'sourceNote',
        import_batch_id = v_batch_id, is_active = true
      where id = existing.id;
      updated := updated + 1;
    end if;

    -- Alternativ har stabila ID:n per (fråga, bokstav); texten kan uppdateras.
    pos := 0;
    for o in select * from jsonb_array_elements(q -> 'options') loop
      insert into public.question_options (id, question_id, label, text, position)
      values ((o ->> 'id')::uuid, (q ->> 'id')::uuid, o ->> 'label', o ->> 'text', pos)
      on conflict (id) do update set text = excluded.text, position = excluded.position;
      pos := pos + 1;
    end loop;
    delete from public.question_options qo
    where qo.question_id = (q ->> 'id')::uuid
      and not exists (select 1 from jsonb_array_elements(q -> 'options') x where (x ->> 'id')::uuid = qo.id);

    insert into public.answer_keys (question_id, question_version, correct_option_id, source, verified_at)
    values (
      (q ->> 'id')::uuid, v_version, (q ->> 'correctOptionId')::uuid,
      (q ->> 'keySource')::public.answer_key_source,
      case when q ->> 'keySource' in ('official_key', 'verified') then now() end
    )
    on conflict (question_id, question_version) do update set
      correct_option_id = excluded.correct_option_id, source = excluded.source;

    delete from public.question_media where question_id = (q ->> 'id')::uuid;
    pos := 0;
    for m in select * from jsonb_array_elements(coalesce(q -> 'media', '[]'::jsonb)) loop
      insert into public.question_media (question_id, kind, storage_path, table_data, alt, width, height, position)
      values ((q ->> 'id')::uuid, (m ->> 'kind')::public.media_kind, m ->> 'path', m -> 'table', m ->> 'alt',
        (m ->> 'width')::int, (m ->> 'height')::int, pos);
      pos := pos + 1;
    end loop;

    insert into public.question_versions (question_id, version, snapshot)
    values ((q ->> 'id')::uuid, v_version, q)
    on conflict (question_id, version) do update set snapshot = excluded.snapshot;
  end loop;

  if v_exam_id is not null and doc -> 'norms' is not null and jsonb_typeof(doc -> 'norms') = 'object' then
    delete from public.exam_norms where exam_id = v_exam_id;
    insert into public.exam_norms (exam_id, part, raw_min, raw_max, normed, source_id)
    select v_exam_id, part.key::public.exam_part, (e ->> 'rawMin')::int, (e ->> 'rawMax')::int,
      (e ->> 'normed')::numeric, v_source_id
    from jsonb_each(doc -> 'norms') as part, jsonb_array_elements(part.value) as e;
  end if;

  update public.import_batches set report = report || jsonb_build_object(
    'created', created, 'updated', updated, 'unchanged', unchanged
  ) where id = v_batch_id;

  return jsonb_build_object(
    'batchId', v_batch_id, 'examId', v_exam_id,
    'created', created, 'updated', updated, 'unchanged', unchanged
  );
end;
$$;

revoke execute on function public.import_exam_document(jsonb) from public, anon, authenticated;
grant execute on function public.import_exam_document(jsonb) to service_role;

-- Achievements-definitionerna synkas från packages/gamification av servern vid start,
-- men grunddata läggs in här så att databasen är komplett direkt efter migration.
insert into public.scoring_models (version, description, params) values
  ('hp-estimate-v1.0', 'Hierarkisk Bayesiansk grid-modell med känd gissningsparameter. Se SCORING.md.', '{}'::jsonb)
on conflict do nothing;
