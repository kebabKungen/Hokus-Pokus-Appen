import { z } from 'zod';
import type { QuestionExplanation, SavedQuestionIds, SavedQuestionItem, SavedQuestionsData } from '@hpq/core';
import { fetchAll, HttpError, type ServerContext } from './context';
import { loadAnswerKeys, loadQuestions } from './content';
import { explainQuestion, loadAnsweredQuestion } from './explain';

/** Issue #14: sparade frågor med AI-förklaring och egen anteckning. */

const noteSchema = z
  .string()
  .trim()
  .max(500, 'Anteckningen får vara högst 500 tecken')
  .nullish()
  .transform((v) => (v ? v : null));

export const saveQuestionSchema = z.object({
  sessionId: z.uuid(),
  questionId: z.uuid(),
  withExplanation: z.boolean().optional().default(false),
  note: noteSchema,
});

export const updateSavedNoteSchema = z.object({ note: noteSchema });

const uuidSchema = z.uuid();

function parseQuestionId(id: string): string {
  if (!uuidSchema.safeParse(id).success) throw new HttpError(404, 'Den sparade frågan hittades inte');
  return id;
}

interface SavedRow {
  question_id: string;
  session_id: string | null;
  selected_option_id: string | null;
  explanation: unknown;
  note: string | null;
  created_at: string;
}

const COLUMNS = 'question_id, session_id, selected_option_id, explanation, note, created_at';

/** Bygger svaren med frågor, passager och facit. Frågor som tagits bort hoppas över. */
async function toItems(ctx: ServerContext, rows: SavedRow[]): Promise<SavedQuestionItem[]> {
  if (rows.length === 0) return [];
  const { questions, passages } = await loadQuestions(
    ctx,
    rows.map((r) => r.question_id),
  );
  const keys = await loadAnswerKeys(
    ctx,
    questions.map((q) => ({ questionId: q.id, version: q.version })),
  );
  const items: SavedQuestionItem[] = [];
  for (const r of rows) {
    const q = questions.find((x) => x.id === r.question_id);
    if (!q) continue;
    items.push({
      questionId: q.id,
      sessionId: r.session_id,
      question: q,
      passage: (q.passageId && passages.find((p) => p.id === q.passageId)) || null,
      correctOptionId: keys.get(`${q.id}:${q.version}`) ?? null,
      selectedOptionId: r.selected_option_id,
      explanation: (r.explanation as QuestionExplanation['explanation'] | null) ?? null,
      note: r.note,
      savedAt: r.created_at,
    });
  }
  return items;
}

export async function listSaved(ctx: ServerContext, userId: string): Promise<SavedQuestionsData> {
  const rows = await fetchAll<SavedRow>((from, to) =>
    ctx.db.from('saved_questions').select(COLUMNS).eq('user_id', userId).order('created_at', { ascending: false }).range(from, to),
  );
  return { items: await toItems(ctx, rows) };
}

/** Vilka frågor som är sparade, och vilka av dem som har en sparad förklaring. */
export async function savedIds(ctx: ServerContext, userId: string): Promise<SavedQuestionIds> {
  const rows = await fetchAll<{ question_id: string; has_explanation: boolean }>(
    (from, to) =>
      ctx.db
        .from('saved_questions')
        .select('question_id, has_explanation:explanation->>summary')
        .eq('user_id', userId)
        .order('created_at', { ascending: false })
        .range(from, to) as never,
  );
  return {
    questionIds: rows.map((r) => r.question_id),
    withExplanation: rows.filter((r) => r.has_explanation).map((r) => r.question_id),
  };
}

/**
 * Sparar en fråga ur ett pass. Samma regel som för förklaringar: frågan måste vara
 * besvarad (eller provet inlämnat), så att facit bara visas när det redan får visas.
 * Att spara igen uppdaterar raden; en befintlig förklaring eller anteckning behålls
 * om den nya saknas.
 */
export async function saveQuestion(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof saveQuestionSchema>,
): Promise<SavedQuestionItem> {
  const a = await loadAnsweredQuestion(ctx, userId, input.sessionId, input.questionId);
  const selectedOptionId = a.selectedLabel ? (a.question.options.find((o) => o.label === a.selectedLabel)?.id ?? null) : null;
  // Knappen visas bara när förklaringen redan hämtats, så detta blir en cacheträff.
  const explanation = input.withExplanation ? (await explainQuestion(ctx, userId, input.sessionId, input.questionId)).explanation : null;

  const { data: existing } = await ctx.db
    .from('saved_questions')
    .select('explanation, note')
    .eq('user_id', userId)
    .eq('question_id', input.questionId)
    .maybeSingle();

  const { error } = await ctx.db.from('saved_questions').upsert(
    {
      user_id: userId,
      question_id: input.questionId,
      session_id: input.sessionId,
      selected_option_id: selectedOptionId,
      explanation: (explanation ?? existing?.explanation ?? null) as never,
      note: input.note ?? existing?.note ?? null,
      updated_at: ctx.now().toISOString(),
    },
    { onConflict: 'user_id,question_id' },
  );
  if (error) throw new HttpError(500, error.message);
  const rows = await fetchAll<SavedRow>((from, to) =>
    ctx.db.from('saved_questions').select(COLUMNS).eq('user_id', userId).eq('question_id', input.questionId).range(from, to),
  );
  const [item] = await toItems(ctx, rows);
  if (!item) throw new HttpError(404, 'Frågan hittades inte');
  return item;
}

export async function updateSavedNote(ctx: ServerContext, userId: string, questionId: string, note: string | null): Promise<{ ok: true }> {
  const { data, error } = await ctx.db
    .from('saved_questions')
    .update({ note, updated_at: ctx.now().toISOString() })
    .eq('user_id', userId)
    .eq('question_id', parseQuestionId(questionId))
    .select('question_id');
  if (error) throw new HttpError(500, error.message);
  if (!data?.length) throw new HttpError(404, 'Den sparade frågan hittades inte');
  return { ok: true };
}

export async function removeSaved(ctx: ServerContext, userId: string, questionId: string): Promise<{ ok: true }> {
  const { error } = await ctx.db.from('saved_questions').delete().eq('user_id', userId).eq('question_id', parseQuestionId(questionId));
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}
