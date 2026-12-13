import type { Passage, Question, QuestionMedia, SectionCode } from '@hpq/types';
import type { PoolItem } from '@hpq/question-engine';
import { fetchAll, HttpError, type ServerContext } from './context';
import { IN_CHUNK } from './chunks';

type Rights = 'unknown' | 'personal_use' | 'licensed' | 'own';

export async function visibleRights(ctx: ServerContext): Promise<Rights[]> {
  const { data } = await ctx.db.from('app_config').select('value').eq('key', 'visible_rights_statuses').maybeSingle();
  const v = data?.value;
  return Array.isArray(v) ? (v as Rights[]) : ['personal_use', 'licensed', 'own'];
}

/**
 * Om TEST-data ska ingå i träningen. "auto": bara när banken saknar riktigt
 * innehåll helt (ny installation), så att testdata försvinner när riktiga prov
 * importerats – även i delprov som saknar riktiga frågor, som ELF.
 */
async function testPolicy(ctx: ServerContext): Promise<'auto' | 'always' | 'never'> {
  const { data } = await ctx.db.from('app_config').select('value').eq('key', 'include_test_content').maybeSingle();
  const v = data?.value;
  return v === true || v === 'always' ? 'always' : v === false || v === 'never' ? 'never' : 'auto';
}

/** Finns det någon riktig (inte TEST, inte AI) aktiv fråga i banken? */
async function hasRealContent(ctx: ServerContext, rights: Rights[]): Promise<boolean> {
  const { count, error } = await ctx.db
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .neq('provenance', 'TEST')
    .is('owner_user_id', null)
    .eq('is_active', true)
    .in('rights_status', rights);
  if (error) throw new HttpError(500, 'Kunde inte läsa frågebanken');
  return (count ?? 0) > 0;
}

export async function loadPool(ctx: ServerContext, sections?: SectionCode[]): Promise<PoolItem[]> {
  const rights = await visibleRights(ctx);
  const rows = await fetchAll((from, to) => {
    let q = ctx.db
      .from('questions')
      .select('id, section, passage_id, exam_id, difficulty, number, provenance')
      .eq('is_active', true)
      .in('rights_status', rights)
      .is('owner_user_id', null)
      .order('id')
      .range(from, to);
    if (sections?.length) q = q.in('section', sections);
    return q;
  });
  const policy = await testPolicy(ctx);
  const includeTest = policy === 'always' || (policy === 'auto' && !(await hasRealContent(ctx, rights)));
  return rows
    .filter((r) => includeTest || r.provenance !== 'TEST')
    .map((r) => ({
      id: r.id,
      section: r.section as SectionCode,
      passageId: r.passage_id,
      examId: r.exam_id,
      difficulty: r.difficulty as PoolItem['difficulty'],
      number: r.number,
    }));
}

/** Användarens egna AI-genererade uppgifter (bara för AI-övning). */
export async function loadOwnAiPool(ctx: ServerContext, userId: string, sections?: SectionCode[]): Promise<PoolItem[]> {
  const rows = await fetchAll((from, to) => {
    let q = ctx.db
      .from('questions')
      .select('id, section, difficulty, passage_id')
      .eq('owner_user_id', userId)
      .eq('provenance', 'AI_GENERATED')
      .eq('is_active', true)
      .order('id')
      .range(from, to);
    if (sections?.length) q = q.in('section', sections);
    return q;
  });
  return rows.map((r) => ({
    id: r.id,
    section: r.section as SectionCode,
    passageId: r.passage_id,
    difficulty: r.difficulty as PoolItem['difficulty'],
  }));
}

/**
 * Signerar alla lagrade mediafiler i ett svep (i omgångar om 100) i stället
 * för ett anrop per fråga – ett helt prov har annars ~90 anrop i följd.
 */
async function signAll(ctx: ServerContext, lists: QuestionMedia[][]): Promise<QuestionMedia[][]> {
  const paths = [...new Set(lists.flat().filter((m) => m.path && !m.path.startsWith('http')).map((m) => m.path!))];
  if (paths.length === 0) return lists;
  const map = new Map<string, string>();
  const chunks: string[][] = [];
  for (let i = 0; i < paths.length; i += 100) chunks.push(paths.slice(i, i + 100));
  await Promise.all(
    chunks.map(async (chunk) => {
      const { data, error } = await ctx.db.storage.from('question-media').createSignedUrls(chunk, 60 * 60 * 6);
      // Ett lagringsfel ska inte stoppa passet; bilden visas då inte.
      if (error) console.error('Kunde inte signera media:', error.message);
      for (const d of data ?? []) if (d.path && d.signedUrl) map.set(d.path, d.signedUrl);
    }),
  );
  return lists.map((media) => media.map((m) => (m.path && map.get(m.path) ? { ...m, path: map.get(m.path)! } : m)));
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
  /** false: behåll lagringssökvägar (t.ex. för att hämta bilderna till AI:n) i stället för signerade länkar. */
  opts: { sign?: boolean } = {},
): Promise<{ questions: Question[]; passages: Passage[] }> {
  if (ids.length === 0) return { questions: [], passages: [] };
  const rows: {
    id: string; version: number; section: string; provenance: string; exam_id: string | null; number: number | null;
    stem: string; statements: unknown; passage_id: string | null; difficulty: string | null; source_note: string | null;
    question_options: { id: string; label: string; text: string; position: number }[];
    question_media: MediaRow[];
  }[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await ctx.db
      .from('questions')
      .select(
        'id, version, section, provenance, exam_id, number, stem, statements, passage_id, difficulty, source_note, question_options(id, label, text, position), question_media(id, kind, storage_path, table_data, alt, width, height, position)',
      )
      .in('id', ids.slice(i, i + IN_CHUNK));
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
      media: mapMedia(r.question_media),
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
    passages = (data ?? []).map((p) => ({
      id: p.id,
      title: p.title ?? undefined,
      body: p.body,
      sourceNote: p.source_note ?? undefined,
      media: mapMedia(p.question_media as unknown as MediaRow[]),
    }));
  }
  if (opts.sign === false) return { questions, passages };
  const signed = await signAll(ctx, [...questions.map((q) => q.media), ...passages.map((p) => p.media)]);
  questions.forEach((q, i) => (q.media = signed[i]!));
  passages.forEach((p, i) => (p.media = signed[questions.length + i]!));
  return { questions, passages };
}

/** Facit för (fråga, version). Endast servern läser denna tabell. */
export async function loadAnswerKeys(
  ctx: ServerContext,
  pairs: { questionId: string; version: number }[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const ids = [...new Set(pairs.map((p) => p.questionId))];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await ctx.db
      .from('answer_keys')
      .select('question_id, question_version, correct_option_id')
      .in('question_id', ids.slice(i, i + IN_CHUNK));
    if (error) throw new HttpError(500, error.message);
    for (const k of data ?? []) out.set(`${k.question_id}:${k.question_version}`, k.correct_option_id);
  }
  return out;
}

/** Färre riktiga frågor än så i ett delprov och appen föreslår AI-övning (de upprepas snabbt). */
export const SCARCE_SECTION_LIMIT = 40;

export async function bankOverview(ctx: ServerContext) {
  const pool = await loadPool(ctx);
  const bySection = { ORD: 0, LAS: 0, MEK: 0, ELF: 0, XYZ: 0, KVA: 0, NOG: 0, DTK: 0 } as Record<SectionCode, number>;
  for (const q of pool) bySection[q.section]++;
  const { count } = await ctx.db
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .neq('provenance', 'TEST')
    .is('owner_user_id', null)
    .eq('is_active', true);
  const testDataOnly = (count ?? 0) === 0;
  // Delprov med få riktiga frågor (t.ex. ELF, som UHR bara får visa en vecka efter provet).
  const scarceSections = testDataOnly ? [] : (Object.keys(bySection) as SectionCode[]).filter((s) => bySection[s] < SCARCE_SECTION_LIMIT);
  return { total: pool.length, bySection, testDataOnly, scarceSections };
}

const IMAGE_TYPES: Record<string, 'image/png' | 'image/jpeg' | 'image/webp'> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
};
const MAX_AI_IMAGES = 4;
const MAX_AI_IMAGE_BYTES = 4 * 1024 * 1024;

/**
 * Hämtar frågans bilder (uppgift, figur, diagram) från lagringen som base64, så
 * att AI:n kan läsa uppgifter som bara finns som bild. Tabeller skickas som text
 * i stället och hoppas över här. Kastar om en bild inte går att hämta.
 */
export async function loadMediaImages(
  ctx: ServerContext,
  media: QuestionMedia[],
): Promise<{ mediaType: 'image/png' | 'image/jpeg' | 'image/webp'; data: string }[]> {
  const images = media.filter((m) => m.kind !== 'table' && m.path).slice(0, MAX_AI_IMAGES);
  return Promise.all(
    images.map(async (m) => {
      const ext = m.path!.split('.').pop()?.toLowerCase() ?? '';
      const mediaType = IMAGE_TYPES[ext];
      if (!mediaType) throw new HttpError(422, 'Frågan har en bild i ett format som AI:n inte kan läsa');
      const { data, error } = await ctx.db.storage.from('question-media').download(m.path!);
      if (error || !data) throw new HttpError(502, 'Kunde inte hämta frågans bild');
      const buf = Buffer.from(await data.arrayBuffer());
      if (buf.byteLength > MAX_AI_IMAGE_BYTES) throw new HttpError(422, 'Frågans bild är för stor för AI:n');
      return { mediaType, data: buf.toString('base64') };
    }),
  );
}
