import { AIError, ExplanationService, explainAnswerV1, type Explanation, type ExplanationCache } from '@hpq/ai';
import type { DataTable, SectionCode } from '@hpq/types';
import { HttpError, type ServerContext } from './context';
import { userAiClient } from './ai-practice';
import { loadAnswerKeys, loadQuestions } from './content';

export interface ExplainResult {
  questionId: string;
  explanation: Explanation;
  cached: boolean;
}

/** Cache i tabellen ai_evaluations (bara servern når den). */
export function dbExplanationCache(ctx: ServerContext, questionId: string, userId: string): ExplanationCache {
  return {
    async get(key) {
      const { data } = await ctx.db
        .from('ai_evaluations')
        .select('output')
        .eq('cache_key', key)
        .eq('status', 'ok')
        .maybeSingle();
      return (data?.output as Explanation | undefined) ?? null;
    },
    async set(key, value, meta) {
      await ctx.db.from('ai_evaluations').upsert(
        {
          cache_key: key,
          question_id: questionId,
          user_id: userId,
          kind: 'explanation',
          prompt_version: `${explainAnswerV1.id}:v${explainAnswerV1.version}`,
          model: meta.model,
          output: value as never,
          cost_usd: meta.costUsd,
          status: 'ok',
        },
        { onConflict: 'cache_key', ignoreDuplicates: true },
      );
    },
  };
}

function tableText(t: DataTable): string {
  const rows = t.rows.map((r) => r.map((c) => (c === null ? '' : String(c))).join(' | '));
  return [t.caption, t.columns.join(' | '), ...rows, t.note].filter(Boolean).join('\n');
}

/**
 * Förklarar en fråga i ett pass. Förklaringen avslöjar facit, så den ges bara
 * när användaren redan svarat på frågan, och i fullprov först efter inlämning.
 */
export async function explainQuestion(
  ctx: ServerContext,
  userId: string,
  sessionId: string,
  questionId: string,
): Promise<ExplainResult> {
  const { data: session } = await ctx.db
    .from('practice_sessions')
    .select('id, mode, state, items')
    .eq('id', sessionId)
    .eq('user_id', userId)
    .maybeSingle();
  if (!session) throw new HttpError(404, 'Passet hittades inte');
  const items = (session.items as { questionId: string }[]) ?? [];
  if (!items.some((i) => i.questionId === questionId)) throw new HttpError(404, 'Frågan ingår inte i passet');

  const { data: answer } = await ctx.db
    .from('practice_answers')
    .select('selected_option_id, question_version')
    .eq('session_id', sessionId)
    .eq('user_id', userId)
    .eq('question_id', questionId)
    .order('answered_at', { ascending: false })
    .limit(1)
    .maybeSingle();
  const finished = session.state === 'completed';
  if (session.mode === 'full_exam' ? !finished : !answer && !finished) {
    throw new HttpError(409, 'Svara på frågan (eller lämna in provet) innan du ber om en förklaring');
  }

  const { questions, passages } = await loadQuestions(ctx, [questionId]);
  const q = questions[0];
  if (!q) throw new HttpError(404, 'Frågan hittades inte');

  // AI-uppgifter har redan en förklaring från när de skapades – ingen ny AI-körning behövs.
  if (q.provenance === 'AI_GENERATED') {
    const { data: key } = await ctx.db
      .from('answer_keys')
      .select('correct_option_id, notes')
      .eq('question_id', questionId)
      .eq('question_version', q.version)
      .maybeSingle();
    const label = q.options.find((o) => o.id === key?.correct_option_id)?.label;
    if (!key || !label) throw new HttpError(500, 'Facit saknas för frågan');
    return {
      questionId,
      cached: true,
      explanation: { correctOptionLabel: label as Explanation['correctOptionLabel'], summary: key.notes ?? 'AI:n gav ingen förklaring.', steps: [], whyOthersAreWrong: [], tip: null },
    };
  }

  // Serverns AI i första hand; annars användarens egen nyckel (då betalar användaren och serverns budget gäller inte).
  const own = ctx.ai ? null : await userAiClient(ctx, userId);
  const ai = ctx.ai ?? own;
  if (!ai) throw new HttpError(503, 'AI-förklaringar är inte aktiverade. Lägg in en egen AI-nyckel under Inställningar.');
  const passage = q.passageId ? passages.find((p) => p.id === q.passageId) : undefined;
  const media = [...(q.media ?? []), ...(passage?.media ?? [])];
  if (media.some((m) => m.kind !== 'table' || !m.table)) {
    throw new HttpError(422, 'Frågan har en figur som AI:n inte kan se, så den kan inte förklaras automatiskt');
  }

  const keys = await loadAnswerKeys(ctx, [{ questionId, version: q.version }]);
  const correctId = keys.get(`${questionId}:${q.version}`);
  const correct = q.options.find((o) => o.id === correctId);
  if (!correct) throw new HttpError(500, 'Facit saknas för frågan');
  const selected = answer?.selected_option_id ? q.options.find((o) => o.id === answer.selected_option_id) : undefined;

  const tables = media.map((m) => tableText(m.table!)).join('\n\n');
  const passageText = [passage?.title, passage?.body, tables].filter(Boolean).join('\n\n') || null;

  if (!own && ctx.aiMonthlyBudgetUsd !== undefined) {
    const now = ctx.now();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)).toISOString();
    const { data: spent } = await ctx.db.from('ai_evaluations').select('cost_usd').gte('created_at', monthStart);
    const total = (spent ?? []).reduce((sum, r) => sum + Number(r.cost_usd), 0);
    if (total >= ctx.aiMonthlyBudgetUsd) {
      // Cachade förklaringar kostar inget och lämnas ut även när budgeten är slut.
      const hit = await dbExplanationCache(ctx, questionId, userId).get(
        ExplanationService.cacheKey(questionId, q.version, selected?.label ?? null),
      );
      if (hit) return { questionId, explanation: hit, cached: true };
      throw new HttpError(429, 'Månadens AI-budget är förbrukad');
    }
  }

  const service = new ExplanationService(ai, dbExplanationCache(ctx, questionId, userId));
  try {
    const { explanation, cached } = await service.explain(questionId, q.version, {
      section: q.section as SectionCode,
      stem: q.stem,
      statements: q.statements,
      passage: passageText,
      options: q.options.map((o) => ({ label: o.label, text: o.text })),
      correctLabel: correct.label,
      selectedLabel: selected?.label ?? null,
    });
    return { questionId, explanation, cached };
  } catch (err) {
    if (err instanceof AIError) {
      if (err.code === 'invalid_key') throw new HttpError(400, 'Din AI-nyckel godtas inte längre. Spara en ny under Inställningar.', { code: err.code });
      const status = err.code === 'rate_limited' || err.code === 'budget_exceeded' ? 429 : err.code === 'disabled' ? 503 : 502;
      throw new HttpError(status, err.message, { code: err.code });
    }
    throw err;
  }
}
