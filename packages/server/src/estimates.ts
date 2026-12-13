import type { SectionCode } from '@hpq/types';
import {
  CURRENT_SCORING_MODEL,
  estimateHp,
  type HpEstimate,
  type ItemParameters,
  type NormTable,
  type ScoringResponse,
  type SectionEstimate,
} from '@hpq/scoring';
import type { ScoreSummary } from '@hpq/core';
import type { Tables } from '@hpq/database';
import { fetchAll, HttpError, type ServerContext } from './context';
import { IN_CHUNK } from './chunks';

type EstimateRow = Tables<'score_estimates'>;

export async function loadNormTables(ctx: ServerContext): Promise<NormTable[]> {
  const rows = await fetchAll((from, to) =>
    ctx.db.from('exam_norms').select('exam_id, part, raw_min, raw_max, normed').order('exam_id').order('raw_min').range(from, to),
  );
  const tables = new Map<string, NormTable>();
  for (const r of rows) {
    const id = `${r.exam_id}:${r.part}`;
    const t = tables.get(id) ?? {
      id,
      examId: r.exam_id,
      part: r.part as NormTable['part'],
      provisional: false,
      label: id,
      entries: [],
    };
    t.entries.push({ rawMin: r.raw_min, rawMax: r.raw_max, normed: Number(r.normed) });
    tables.set(id, t);
  }
  return [...tables.values()];
}

export async function loadItemParams(ctx: ServerContext, ids: string[]): Promise<Map<string, ItemParameters>> {
  const out = new Map<string, ItemParameters>();
  const unique = [...new Set(ids)];
  for (let i = 0; i < unique.length; i += IN_CHUNK) {
    const { data, error } = await ctx.db
      .from('item_statistics')
      .select('question_id, b, b_sd, a')
      .in('question_id', unique.slice(i, i + IN_CHUNK))
      .not('b', 'is', null);
    if (error) throw new HttpError(500, error.message);
    for (const r of data ?? []) {
      out.set(r.question_id, {
        b: Number(r.b),
        bSd: r.b_sd === null ? 0.5 : Number(r.b_sd),
        a: r.a === null ? undefined : Number(r.a),
      });
    }
  }
  return out;
}

export async function loadScoringResponses(ctx: ServerContext, userId: string): Promise<ScoringResponse[]> {
  const rows = await fetchAll((from, to) =>
    ctx.db
      .from('practice_answers')
      .select('question_id, section, is_correct, answered_at, time_spent_ms, practice_sessions(mode)')
      .eq('user_id', userId)
      .order('answered_at')
      .range(from, to),
  );
  // AI-övning räknas inte in i poänguppskattningen.
  return rows.filter((r) => (r.practice_sessions as { mode: string } | null)?.mode !== 'ai_practice').map((r) => ({
    questionId: r.question_id,
    section: r.section as SectionCode,
    isCorrect: r.is_correct,
    answeredAt: r.answered_at,
    timeSpentMs: r.time_spent_ms,
    fromFullExam: (r.practice_sessions as { mode: string } | null)?.mode === 'full_exam',
  }));
}

export async function computeEstimate(ctx: ServerContext, userId: string, at?: Date): Promise<HpEstimate> {
  const responses = await loadScoringResponses(ctx, userId);
  const now = at ?? ctx.now();
  const scoped = at ? responses.filter((r) => Date.parse(String(r.answeredAt)) <= at.getTime()) : responses;
  const [itemParams, normTables] = await Promise.all([
    loadItemParams(ctx, scoped.map((r) => r.questionId)),
    loadNormTables(ctx),
  ]);
  return estimateHp({ responses: scoped, now, itemParams, normTables });
}

export async function latestEstimateRow(ctx: ServerContext, userId: string): Promise<EstimateRow | null> {
  const { data, error } = await ctx.db
    .from('score_estimates')
    .select('*')
    .eq('user_id', userId)
    .order('computed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  return data;
}

/**
 * Räknar om och sparar estimatet om indata ändrats. Markerar personbästa när
 * ett tillräckligt säkert estimat överträffar alla tidigare.
 */
export async function recomputeEstimate(
  ctx: ServerContext,
  userId: string,
): Promise<{ estimate: HpEstimate; row: EstimateRow; personalBest: boolean; previous: EstimateRow | null }> {
  const estimate = await computeEstimate(ctx, userId);
  const previous = await latestEstimateRow(ctx, userId);
  if (previous && previous.inputs_hash === estimate.inputsHash && previous.model_version === estimate.modelVersion) {
    return { estimate, row: previous, personalBest: false, previous };
  }
  let personalBest = false;
  if (estimate.sufficient) {
    const { data: best } = await ctx.db
      .from('score_estimates')
      .select('total_median')
      .eq('user_id', userId)
      .eq('sufficient', true)
      .order('total_median', { ascending: false })
      .limit(1)
      .maybeSingle();
    personalBest = !!best && estimate.total.median > Number(best.total_median) + 1e-6;
  }
  const { data, error } = await ctx.db
    .from('score_estimates')
    .insert({
      user_id: userId,
      model_version: estimate.modelVersion,
      total: estimate.total.estimate,
      total_low: estimate.total.low,
      total_high: estimate.total.high,
      total_median: Math.round(estimate.total.median * 1000) / 1000,
      verbal: estimate.verbal.estimate,
      verbal_low: estimate.verbal.low,
      verbal_high: estimate.verbal.high,
      quant: estimate.quant.estimate,
      quant_low: estimate.quant.low,
      quant_high: estimate.quant.high,
      reliability: estimate.reliability,
      coverage: Math.round(estimate.coverage * 1000) / 1000,
      answers: estimate.answers,
      sufficient: estimate.sufficient,
      sections: estimate.sections as never,
      norm_source: estimate.normSource,
      inputs_hash: estimate.inputsHash,
      computed_at: estimate.computedAt,
      is_personal_best: personalBest,
    })
    .select('*')
    .single();
  if (error) throw new HttpError(500, error.message);
  return { estimate, row: data, personalBest, previous };
}

/** Sparat estimat; räknas fram om inget finns. */
export async function currentEstimateRow(ctx: ServerContext, userId: string): Promise<EstimateRow> {
  return (await latestEstimateRow(ctx, userId)) ?? (await recomputeEstimate(ctx, userId)).row;
}

export function rowSections(row: EstimateRow): Record<SectionCode, SectionEstimate> {
  return row.sections as unknown as Record<SectionCode, SectionEstimate>;
}

export async function delta30d(ctx: ServerContext, row: EstimateRow): Promise<number | null> {
  if (!row.sufficient) return null;
  const cutoff = new Date(Date.parse(row.computed_at) - 30 * 86400000).toISOString();
  const { data } = await ctx.db
    .from('score_estimates')
    .select('total_median')
    .eq('user_id', row.user_id)
    .eq('sufficient', true)
    .lte('computed_at', cutoff)
    .order('computed_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return null;
  return Math.round((Number(row.total_median) - Number(data.total_median)) * 100) / 100;
}

export function rowToSummary(row: EstimateRow, delta: number | null): ScoreSummary {
  const answersNeeded = Math.max(0, CURRENT_SCORING_MODEL.minAnswersForEstimate - row.answers);
  return {
    total: Number(row.total),
    low: Number(row.total_low),
    high: Number(row.total_high),
    verbal: Number(row.verbal),
    verbalLow: Number(row.verbal_low),
    verbalHigh: Number(row.verbal_high),
    quant: Number(row.quant),
    quantLow: Number(row.quant_low),
    quantHigh: Number(row.quant_high),
    reliability: row.reliability as ScoreSummary['reliability'],
    sufficient: row.sufficient,
    answersNeeded: row.sufficient ? 0 : answersNeeded,
    answers: row.answers,
    coverage: Number(row.coverage),
    normSource: row.norm_source as ScoreSummary['normSource'],
    modelVersion: row.model_version,
    computedAt: row.computed_at,
    delta30d: delta,
  };
}
