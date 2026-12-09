import {
  AI_GENERATABLE_SECTIONS,
  AIClient,
  AIError,
  QuestionGenerationService,
  type AiGeneratableSection,
} from '@hpq/ai';
import { z } from 'zod';
import { fetchAll, HttpError, type ServerContext } from './context';
import { open, seal } from './secrets';

/**
 * Egen AI-nyckel och AI-övning.
 *
 * Nyckeln sparas krypterad i user_ai_keys (bara servern når tabellen) och lämnas
 * aldrig ut igen – klienten får bara veta om en nyckel finns och dess fyra sista
 * tecken. AI-uppgifterna tillhör användaren, märks AI_GENERATED och hålls helt
 * skilda från provbanken.
 */

export const saveAiKeySchema = z.object({
  apiKey: z
    .string()
    .trim()
    .min(20, 'Nyckeln är för kort')
    .max(300)
    .regex(/^sk-ant-[\w-]+$/, 'Det ser inte ut som en Anthropic-nyckel (den börjar med sk-ant-)'),
});

export const generateAiQuestionsSchema = z.object({
  section: z.enum(AI_GENERATABLE_SECTIONS),
  count: z.number().int().min(1).max(5).default(5),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
});

export const reportAiQuestionSchema = z.object({ reason: z.string().trim().max(500).optional() });

export interface AiKeyStatus {
  /** Servern kan ta emot egna nycklar (krypteringsnyckel finns). */
  available: boolean;
  configured: boolean;
  provider: 'anthropic' | null;
  last4: string | null;
}

export interface AiQuestionOverview {
  sections: readonly AiGeneratableSection[];
  bySection: Record<AiGeneratableSection, number>;
  total: number;
}

export interface GenerateAiQuestionsResult {
  created: number;
  rejected: number;
  reasons: string[];
  bySection: Record<AiGeneratableSection, number>;
}

const aad = (userId: string) => `user_ai_keys:${userId}`;

/** Max antal genereringar per användare och minut (skyddar användarens egen kostnad). */
const GENERATIONS_PER_MINUTE = 3;
const recentGenerations = new Map<string, number[]>();

function checkGenerationRate(userId: string, now: number) {
  const list = (recentGenerations.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= GENERATIONS_PER_MINUTE) throw new HttpError(429, 'Vänta en stund innan du skapar fler uppgifter');
  list.push(now);
  recentGenerations.set(userId, list);
}

export async function getAiKeyStatus(ctx: ServerContext, userId: string): Promise<AiKeyStatus> {
  const { data } = await ctx.db.from('user_ai_keys').select('provider, last4').eq('user_id', userId).maybeSingle();
  return {
    available: !!ctx.userKeySecret && !!ctx.userAiProvider,
    configured: !!data,
    provider: data ? (data.provider as 'anthropic') : null,
    last4: data?.last4 ?? null,
  };
}

export async function saveAiKey(ctx: ServerContext, userId: string, input: z.infer<typeof saveAiKeySchema>): Promise<AiKeyStatus> {
  if (!ctx.userKeySecret || !ctx.userAiProvider) throw new HttpError(503, 'Egna AI-nycklar är inte aktiverade på servern');
  try {
    await ctx.userAiProvider(input.apiKey).verifyKey();
  } catch (err) {
    if (err instanceof AIError && err.code === 'invalid_key') throw new HttpError(400, 'Anthropic godtog inte nyckeln. Kontrollera att den är rätt kopierad.');
    throw new HttpError(502, 'Kunde inte kontrollera nyckeln just nu. Försök igen om en stund.');
  }
  const sealed = seal(ctx.userKeySecret, input.apiKey, aad(userId));
  const { error } = await ctx.db.from('user_ai_keys').upsert({
    user_id: userId,
    provider: 'anthropic',
    ...sealed,
    last4: input.apiKey.slice(-4),
    updated_at: ctx.now().toISOString(),
  });
  if (error) throw new HttpError(500, 'Kunde inte spara nyckeln');
  return getAiKeyStatus(ctx, userId);
}

export async function deleteAiKey(ctx: ServerContext, userId: string): Promise<AiKeyStatus> {
  await ctx.db.from('user_ai_keys').delete().eq('user_id', userId);
  return getAiKeyStatus(ctx, userId);
}

/** AI-klient med användarens egen nyckel, eller null om ingen nyckel finns. */
export async function userAiClient(ctx: ServerContext, userId: string): Promise<AIClient | null> {
  if (!ctx.userKeySecret || !ctx.userAiProvider) return null;
  const { data } = await ctx.db.from('user_ai_keys').select('ciphertext, iv, tag').eq('user_id', userId).maybeSingle();
  if (!data) return null;
  const apiKey = open(ctx.userKeySecret, data, aad(userId));
  return new AIClient(ctx.userAiProvider(apiKey), { maxRetries: 1, rateLimitPerMinute: 30 });
}

async function countBySection(ctx: ServerContext, userId: string): Promise<Record<AiGeneratableSection, number>> {
  const rows = await fetchAll((from, to) =>
    ctx.db
      .from('questions')
      .select('section')
      .eq('owner_user_id', userId)
      .eq('is_active', true)
      .range(from, to),
  );
  const out = Object.fromEntries(AI_GENERATABLE_SECTIONS.map((s) => [s, 0])) as Record<AiGeneratableSection, number>;
  for (const r of rows) if (r.section in out) out[r.section as AiGeneratableSection]++;
  return out;
}

export async function aiQuestionOverview(ctx: ServerContext, userId: string): Promise<AiQuestionOverview> {
  const bySection = await countBySection(ctx, userId);
  return { sections: AI_GENERATABLE_SECTIONS, bySection, total: Object.values(bySection).reduce((a, b) => a + b, 0) };
}

function aiErrorToHttp(err: unknown): never {
  if (err instanceof AIError) {
    if (err.code === 'invalid_key') throw new HttpError(400, 'Din AI-nyckel godtas inte längre. Spara en ny under Inställningar.', { code: err.code });
    if (err.code === 'rate_limited') throw new HttpError(429, 'Anthropic begränsar anropen just nu. Försök igen om en stund.', { code: err.code });
    throw new HttpError(502, 'AI:n kunde inte skapa uppgifter just nu. Försök igen.', { code: err.code });
  }
  throw err;
}

export async function generateAiQuestions(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof generateAiQuestionsSchema>,
): Promise<GenerateAiQuestionsResult> {
  const ai = await userAiClient(ctx, userId);
  if (!ai) throw new HttpError(400, 'Lägg in din egen AI-nyckel under Inställningar först');
  checkGenerationRate(userId, ctx.now().getTime());

  // Undvik dubbletter: skicka början på användarens senaste uppgifter i delprovet.
  const { data: existing } = await ctx.db
    .from('questions')
    .select('stem')
    .eq('owner_user_id', userId)
    .eq('section', input.section)
    .order('created_at', { ascending: false })
    .limit(40);
  const avoid = (existing ?? []).map((q) => q.stem.replace(/\s+/g, ' ').slice(0, 120));

  let result;
  try {
    result = await new QuestionGenerationService(ai).generate(
      { section: input.section, count: input.count, difficulty: input.difficulty ?? null, avoid },
      userId,
    );
  } catch (err) {
    aiErrorToHttp(err);
  }

  const seen = new Set(avoid.map((s) => s.toLowerCase()));
  let created = 0;
  for (const q of result.accepted) {
    const norm = q.stem.replace(/\s+/g, ' ').slice(0, 120).toLowerCase();
    if (seen.has(norm)) continue;
    seen.add(norm);
    const { data: row, error } = await ctx.db
      .from('questions')
      .insert({
        section: input.section,
        stem: q.stem,
        statements: q.statements.length ? q.statements : null,
        difficulty: q.difficulty,
        provenance: 'AI_GENERATED',
        rights_status: 'own',
        owner_user_id: userId,
        source_note: 'AI-genererad uppgift (din egen AI-nyckel)',
      })
      .select('id')
      .single();
    if (error || !row) throw new HttpError(500, 'Kunde inte spara uppgiften');
    const { data: opts, error: oErr } = await ctx.db
      .from('question_options')
      .insert(q.options.map((o, i) => ({ question_id: row.id, label: o.label, text: o.text, position: i })))
      .select('id, label');
    const correct = opts?.find((o) => o.label === q.correctOptionLabel);
    if (oErr || !correct) {
      await ctx.db.from('questions').delete().eq('id', row.id);
      throw new HttpError(500, 'Kunde inte spara alternativen');
    }
    const { error: kErr } = await ctx.db.from('answer_keys').insert({
      question_id: row.id,
      question_version: 1,
      correct_option_id: correct.id,
      source: 'ai_generated',
      notes: q.explanation,
    });
    if (kErr) {
      await ctx.db.from('questions').delete().eq('id', row.id);
      throw new HttpError(500, 'Kunde inte spara facit');
    }
    created++;
  }
  return {
    created,
    rejected: result.rejected.length,
    reasons: [...new Set(result.rejected.map((r) => r.reason))],
    bySection: await countBySection(ctx, userId),
  };
}

/** Rapporterar en felaktig AI-uppgift och tar bort den ur övningen. */
export async function reportAiQuestion(
  ctx: ServerContext,
  userId: string,
  questionId: string,
  input: z.infer<typeof reportAiQuestionSchema>,
): Promise<{ ok: true }> {
  const { data: q } = await ctx.db.from('questions').select('id').eq('id', questionId).eq('owner_user_id', userId).maybeSingle();
  if (!q) throw new HttpError(404, 'Uppgiften hittades inte');
  await ctx.db
    .from('ai_question_reports')
    .upsert({ user_id: userId, question_id: questionId, reason: input.reason ?? null }, { onConflict: 'user_id,question_id' });
  await ctx.db.from('questions').update({ is_active: false }).eq('id', questionId).eq('owner_user_id', userId);
  return { ok: true };
}
