import { buildAnalysis, type AnalysisAnswer, type AnalysisData } from '@hpq/core';
import { localDateKey } from '@hpq/gamification';
import type { SectionCode } from '@hpq/types';
import { fetchAll, HttpError, type ServerContext } from './context';
import { loadAnswerKeys } from './content';
import { safeTimeZone, todayKey } from './progress';
import { IN_CHUNK } from './chunks';

async function inChunks<T>(
  ids: string[],
  load: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
): Promise<T[]> {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += IN_CHUNK) {
    const { data, error } = await load(ids.slice(i, i + IN_CHUNK));
    if (error) throw new HttpError(500, error.message);
    out.push(...(data ?? []));
  }
  return out;
}

/** GET /analysis – heatmap, felanalys, tidsåtgång och prognos från användarens egna svar (issue #10). */
export async function getAnalysis(ctx: ServerContext, userId: string): Promise<AnalysisData> {
  const { data: profile, error } = await ctx.db.from('profiles').select('timezone, exam_date').eq('id', userId).single();
  if (error || !profile) throw new HttpError(404, 'Profilen hittades inte');
  const tz = safeTimeZone(profile.timezone);
  const today = todayKey(ctx, profile.timezone);

  const [rows, estimates] = await Promise.all([
    fetchAll((from, to) =>
      ctx.db
        .from('practice_answers')
        .select('question_id, question_version, section, is_correct, time_spent_ms, selected_option_id, local_date')
        .eq('user_id', userId)
        .order('answered_at')
        .range(from, to),
    ),
    fetchAll((from, to) =>
      ctx.db
        .from('score_estimates')
        .select('computed_at, total_median')
        .eq('user_id', userId)
        .eq('sufficient', true)
        .order('computed_at')
        .range(from, to),
    ),
  ]);

  const questionIds = [...new Set(rows.map((r) => r.question_id))];
  const [questions, options, keys] = await Promise.all([
    inChunks(questionIds, (c) => ctx.db.from('questions').select('id, passage_id').in('id', c)),
    inChunks(questionIds, (c) => ctx.db.from('question_options').select('id, label').in('question_id', c)),
    loadAnswerKeys(
      ctx,
      rows.map((r) => ({ questionId: r.question_id, version: r.question_version })),
    ),
  ]);
  const hasPassage = new Map(questions.map((q) => [q.id, q.passage_id !== null]));
  const labelOf = new Map(options.map((o) => [o.id, o.label]));

  const answers: AnalysisAnswer[] = rows.map((r) => {
    const correctId = keys.get(`${r.question_id}:${r.question_version}`);
    return {
      questionId: r.question_id,
      section: r.section as SectionCode,
      isCorrect: r.is_correct,
      timeMs: r.time_spent_ms,
      date: r.local_date,
      selectedLabel: r.selected_option_id ? (labelOf.get(r.selected_option_id) ?? null) : null,
      correctLabel: correctId ? (labelOf.get(correctId) ?? null) : null,
      hasPassage: hasPassage.get(r.question_id) ?? false,
    };
  });

  const minutes = new Map<string, number>();
  for (const r of rows) minutes.set(r.local_date, (minutes.get(r.local_date) ?? 0) + r.time_spent_ms / 60000);

  return buildAnalysis({
    answers,
    estimates: estimates.map((e) => ({ date: localDateKey(new Date(e.computed_at), tz), total: Number(e.total_median) })),
    dailyMinutes: [...minutes.entries()].map(([date, m]) => ({ date, minutes: m })),
    examDate: profile.exam_date,
    today,
  });
}
