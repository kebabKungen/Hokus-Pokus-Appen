import type { Passage, Question, QuestionMedia, SectionCode } from '@hpq/types';
import type { PoolItem } from '@hpq/question-engine';
import { fetchAll, HttpError, type ServerContext } from './context';

type Rights = 'unknown' | 'personal_use' | 'licensed' | 'own';

export async function visibleRights(ctx: ServerContext): Promise<Rights[]> {
  const { data } = await ctx.db.from('app_config').select('value').eq('key', 'visible_rights_statuses').maybeSingle();
  const v = data?.value;
  return Array.isArray(v) ? (v as Rights[]) : ['personal_use', 'licensed', 'own'];
}

/**
 * Om TEST-data ska ingå i träningen. "auto": bara när inget riktigt innehåll
 * finns i delprovet, så att testdata försvinner när riktiga prov importerats.
 */
async function testPolicy(ctx: ServerContext): Promise<'auto' | 'always' | 'never'> {
  const { data } = await ctx.db.from('app_config').select('value').eq('key', 'include_test_content').maybeSingle();
  const v = data?.value;
  return v === true || v === 'always' ? 'always' : v === false || v === 'never' ? 'never' : 'auto';
}

export async function loadPool(ctx: ServerContext, sections?: SectionCode[]): Promise<PoolItem[]> {
  const rights = await visibleRights(ctx);
  const rows = await fetchAll((from, to) => {
    let q = ctx.db
      .from('questions')
      .select('id, section, passage_id, exam_id, difficulty, number, provenance')
      .eq('is_active', true)
      .in('rights_status', rights)
      .order('id')
      .range(from, to);
    if (sections?.length) q = q.in('section', sections);
    return q;
  });
  const policy = await testPolicy(ctx);
  const realSections = new Set(rows.filter((r) => r.provenance !== 'TEST').map((r) => r.section));
  return rows
    .filter((r) => policy === 'always' || r.provenance !== 'TEST' || (policy === 'auto' && !realSections.has(r.section)))
    .map((r) => ({
      id: r.id,
      section: r.section as SectionCode,
      passageId: r.passage_id,
      examId: r.exam_id,
      difficulty: r.difficulty as PoolItem['difficulty'],
      number: r.number,
    }));
}

async function signMedia(ctx: ServerContext, media: QuestionMedia[]): Promise<QuestionMedia[]> {
  const paths = media.filter((m) => m.path && !m.path.startsWith('http')).map((m) => m.path!);
  if (paths.length === 0) return media;
  const { data } = await ctx.db.storage.from('question-media').createSignedUrls(paths, 60 * 60 * 6);
  const map = new Map((data ?? []).map((d) => [d.path, d.signedUrl]));
  return media.map((m) => (m.path && map.get(m.path) ? { ...m, path: map.get(m.path)! } : m));
}

type MediaRow = {
  id: string;
  kind: string;
  storage_path: string | null;
  table_data: unknown;
  alt: string;
  width: number | null;
  height: number | null;
  position: number;
};

function mapMedia(rows: MediaRow[]): QuestionMedia[] {
  return [...rows]
    .sort((a, b) => a.position - b.position)
    .map((m) => ({
      id: m.id,
      kind: m.kind as QuestionMedia['kind'],
      path: m.storage_path ?? undefined,
      table: (m.table_data as QuestionMedia['table']) ?? undefined,
      alt: m.alt,
      width: m.width ?? undefined,
      height: m.height ?? undefined,
    }));
}

/** Laddar frågor (utan facit) och tillhörande passager i angiven ordning. */
export async function loadQuestions(
  ctx: ServerContext,
  ids: string[],
): Promise<{ questions: Question[]; passages: Passage[] }> {
  if (ids.length === 0) return { questions: [], passages: [] };
  const rows: {
    id: string; version: number; section: string; provenance: string; exam_id: string | null; number: number | null;
    stem: string; statements: unknown; passage_id: string | null; difficulty: string | null; source_note: string | null;
    question_options: { id: string; label: string; text: string; position: number }[];
    question_media: MediaRow[];
  }[] = [];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await ctx.db
      .from('questions')
      .select(
        'id, version, section, provenance, exam_id, number, stem, statements, passage_id, difficulty, source_note, question_options(id, label, text, position), question_media(id, kind, storage_path, table_data, alt, width, height, position)',
      )
      .in('id', ids.slice(i, i + 200));
    if (error) throw new HttpError(500, error.message);
    rows.push(...((data ?? []) as unknown as typeof rows));
  }
  const byId = new Map(rows.map((r) => [r.id, r]));
  const questions: Question[] = [];
  for (const id of ids) {
    const r = byId.get(id);
    if (!r) continue;
    questions.push({
      id: r.id,
      version: r.version,
      section: r.section as SectionCode,
      provenance: r.provenance as Question['provenance'],
      examId: r.exam_id,
      number: r.number,
      stem: r.stem,
      statements: Array.isArray(r.statements) ? (r.statements as string[]) : undefined,
      passageId: r.passage_id,
      options: [...r.question_options]
        .sort((a, b) => a.position - b.position)
        .map((o) => ({ id: o.id, label: o.label as 'A', text: o.text })),
      media: await signMedia(ctx, mapMedia(r.question_media)),
      difficulty: r.difficulty as Question['difficulty'],
      sourceNote: r.provenance === 'TEST' ? 'Testdata – inte en fråga från högskoleprovet' : r.source_note,
    });
  }
  const passageIds = [...new Set(questions.map((q) => q.passageId).filter((x): x is string => !!x))];
  let passages: Passage[] = [];
  if (passageIds.length) {
    const { data, error } = await ctx.db
      .from('passages')
      .select('id, title, body, source_note, question_media(id, kind, storage_path, table_data, alt, width, height, position)')
      .in('id', passageIds);
    if (error) throw new HttpError(500, error.message);
    passages = await Promise.all(
      (data ?? []).map(async (p) => ({
        id: p.id,
        title: p.title ?? undefined,
        body: p.body,
        sourceNote: p.source_note ?? undefined,
        media: await signMedia(ctx, mapMedia(p.question_media as unknown as MediaRow[])),
      })),
    );
  }
  return { questions, passages };
}

/** Facit för (fråga, version). Endast servern läser denna tabell. */
export async function loadAnswerKeys(
  ctx: ServerContext,
  pairs: { questionId: string; version: number }[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(pairs.map((p) => p.questionId))];
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await ctx.db
      .from('answer_keys')
      .select('question_id, question_version, correct_option_id')
      .in('question_id', ids.slice(i, i + 200));
    if (error) throw new HttpError(500, error.message);
    for (const k of data ?? []) out.set(`${k.question_id}:${k.question_version}`, k.correct_option_id);
  }
  return out;
}

export async function bankOverview(ctx: ServerContext) {
  const pool = await loadPool(ctx);
  const bySection = { ORD: 0, LAS: 0, MEK: 0, ELF: 0, XYZ: 0, KVA: 0, NOG: 0, DTK: 0 } as Record<SectionCode, number>;
  for (const q of pool) bySection[q.section]++;
  const { count } = await ctx.db
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .neq('provenance', 'TEST')
    .eq('is_active', true);
  return { total: pool.length, bySection, testDataOnly: (count ?? 0) === 0 };
}
