import {
  AI_GENERATABLE_SECTIONS,
  AI_KEY_PATTERNS,
  AIClient,
  AIError,
  ELF_MIN_QUESTIONS,
  pickDefaultModel,
  QuestionGenerationService,
  type AiGeneratableSection,
} from '@hpq/ai';
import { AI_INSTRUCTIONS_MAX, AI_KEY_HINTS, AI_PROVIDER_LABELS, AI_PROVIDERS, type AiProviderId } from '@hpq/types';
import { createHash } from 'node:crypto';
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

export const saveAiKeySchema = z
  .object({
    provider: z.enum(AI_PROVIDERS).default('anthropic'),
    apiKey: z.string().trim().min(20, 'Nyckeln är för kort').max(300),
    model: z.string().trim().min(1).max(100).optional(),
  })
  .superRefine((v, c) => {
    if (!AI_KEY_PATTERNS[v.provider].test(v.apiKey)) {
      c.addIssue({
        code: 'custom',
        path: ['apiKey'],
        message: `Det ser inte ut som en nyckel för ${AI_PROVIDER_LABELS[v.provider]} (den börjar med ${AI_KEY_HINTS[v.provider].prefix})`,
      });
    }
  });

export const setAiModelSchema = z.object({ model: z.string().trim().min(1).max(100) });
export const saveAiInstructionsSchema = z.object({
  instructions: z.string().max(AI_INSTRUCTIONS_MAX, `Högst ${AI_INSTRUCTIONS_MAX} tecken`),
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
  provider: AiProviderId | null;
  model: string | null;
  last4: string | null;
}

export interface AiModelList {
  provider: AiProviderId;
  current: string;
  models: string[];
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

/**
 * Gränsen hålls i minnet per serverinstans. Den skyddar mot dubbelklick och
 * snabba upprepningar; användarens egen leverantör har dessutom sina gränser.
 * Returnerar en funktion som lämnar tillbaka platsen om genereringen misslyckas.
 */
function checkGenerationRate(userId: string, now: number): () => void {
  const list = (recentGenerations.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (list.length >= GENERATIONS_PER_MINUTE) throw new HttpError(429, 'Vänta en stund innan du skapar fler uppgifter');
  list.push(now);
  recentGenerations.set(userId, list);
  return () => {
    const cur = recentGenerations.get(userId) ?? [];
    const i = cur.indexOf(now);
    if (i >= 0) cur.splice(i, 1);
  };
}

export async function getAiKeyStatus(ctx: ServerContext, userId: string): Promise<AiKeyStatus> {
  const { data } = await ctx.db.from('user_ai_keys').select('provider, model, last4').eq('user_id', userId).maybeSingle();
  return {
    available: !!ctx.userKeySecret && !!ctx.userAiProvider,
    configured: !!data,
    provider: data ? (data.provider as AiProviderId) : null,
    model: data ? (data.model ?? defaultModelFor(data.provider as AiProviderId)) : null,
    last4: data?.last4 ?? null,
  };
}

export async function saveAiKey(ctx: ServerContext, userId: string, input: z.infer<typeof saveAiKeySchema>): Promise<AiKeyStatus> {
  if (!ctx.userKeySecret || !ctx.userAiProvider) throw new HttpError(503, 'Egna AI-nycklar är inte aktiverade på servern');
  const label = AI_PROVIDER_LABELS[input.provider];
  let models: string[];
  try {
    // Listan över modeller kostar inga tokens och visar samtidigt att nyckeln fungerar.
    models = await ctx.userAiProvider(input.provider, input.apiKey, input.model ?? '').listModels();
  } catch (err) {
    if (err instanceof AIError && err.code === 'invalid_key') throw new HttpError(400, `${label} godtog inte nyckeln. Kontrollera att den är rätt kopierad.`);
    throw new HttpError(502, 'Kunde inte kontrollera nyckeln just nu. Försök igen om en stund.');
  }
  const model = input.model ?? pickDefaultModel(input.provider, models);
  if (!model) throw new HttpError(400, `Nyckeln når inga textmodeller hos ${label}.`);
  if (models.length > 0 && !models.includes(model)) throw new HttpError(400, `Modellen ${model} finns inte för nyckeln.`);
  const sealed = seal(ctx.userKeySecret, input.apiKey, aad(userId));
  const { error } = await ctx.db.from('user_ai_keys').upsert({
    user_id: userId,
    provider: input.provider,
    model,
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

/** Förval om en äldre nyckel saknar sparad modell (före issue #2 fanns bara Claude). */
function defaultModelFor(provider: AiProviderId): string | null {
  return provider === 'anthropic' ? 'claude-opus-5-5' : null;
}

interface UserAi {
  client: AIClient;
  provider: AiProviderId;
  model: string;
  apiKey: string;
}

async function loadUserAi(ctx: ServerContext, userId: string): Promise<UserAi | null> {
  if (!ctx.userKeySecret || !ctx.userAiProvider) return null;
  const { data } = await ctx.db.from('user_ai_keys').select('provider, model, ciphertext, iv, tag').eq('user_id', userId).maybeSingle();
  if (!data) return null;
  const provider = data.provider as AiProviderId;
  const model = data.model ?? defaultModelFor(provider);
  if (!model) return null;
  const apiKey = open(ctx.userKeySecret, data, aad(userId));
  return { client: new AIClient(ctx.userAiProvider(provider, apiKey, model), { maxRetries: 1 }), provider, model, apiKey };
}

/** AI-klient med användarens egen nyckel, eller null om ingen nyckel finns. */
export async function userAiClient(ctx: ServerContext, userId: string): Promise<AIClient | null> {
  return (await loadUserAi(ctx, userId))?.client ?? null;
}

/**
 * Den AI som ska användas för användaren: serverns om den finns, annars
 * användarens egen nyckel. scope skiljer cachen åt när svaret beror på
 * användaren (egen modell eller egen instruktion).
 */
export async function resolveAi(
  ctx: ServerContext,
  userId: string,
): Promise<{ client: AIClient; own: boolean; instructions: string; scope: string | null; source: string } | null> {
  const instructions = await getAiInstructions(ctx, userId);
  const own = ctx.ai ? null : await loadUserAi(ctx, userId);
  const client = ctx.ai ?? own?.client;
  if (!client) return null;
  const parts = [own ? `${own.provider}/${own.model}` : null, instructions || null].filter(Boolean);
  const scope = parts.length ? createHash('sha256').update(parts.join('\n')).digest('hex').slice(0, 16) : null;
  return { client, own: !!own, instructions, scope, source: own ? `${own.provider}/${own.model}` : 'server' };
}

/** Modeller som den sparade nyckeln når. */
export async function listAiModels(ctx: ServerContext, userId: string): Promise<AiModelList> {
  const ai = await loadUserAi(ctx, userId);
  if (!ai || !ctx.userAiProvider) throw new HttpError(404, 'Ingen AI-nyckel är sparad');
  try {
    const models = await ctx.userAiProvider(ai.provider, ai.apiKey, ai.model).listModels();
    return { provider: ai.provider, current: ai.model, models };
  } catch (err) {
    aiErrorToHttp(err, undefined, `${ai.provider}/${ai.model}`);
  }
}

export async function setAiModel(ctx: ServerContext, userId: string, input: z.infer<typeof setAiModelSchema>): Promise<AiKeyStatus> {
  const { models } = await listAiModels(ctx, userId);
  if (!models.includes(input.model)) throw new HttpError(400, `Modellen ${input.model} finns inte för nyckeln.`);
  const { error } = await ctx.db
    .from('user_ai_keys')
    .update({ model: input.model, updated_at: ctx.now().toISOString() })
    .eq('user_id', userId);
  if (error) throw new HttpError(500, 'Kunde inte spara modellen');
  return getAiKeyStatus(ctx, userId);
}

export async function getAiInstructions(ctx: ServerContext, userId: string): Promise<string> {
  const { data } = await ctx.db.from('user_ai_settings').select('instructions').eq('user_id', userId).maybeSingle();
  return data?.instructions ?? '';
}

export async function saveAiInstructions(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof saveAiInstructionsSchema>,
): Promise<{ instructions: string }> {
  const instructions = input.instructions.trim();
  const { error } = await ctx.db
    .from('user_ai_settings')
    .upsert({ user_id: userId, instructions, updated_at: ctx.now().toISOString() });
  if (error) throw new HttpError(500, 'Kunde inte spara instruktionen');
  return { instructions };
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

/** Gemensam översättning av AI-fel till HTTP-svar med begriplig text. */
/** Tar bort sådant som liknar API-nycklar och kortar texten, så att den kan visas och loggas. */
export function sanitizeProviderMessage(message: string, max = 200): string {
  const clean = message
    .replace(/AIza[\w-]{10,}/g, '[nyckel]')
    .replace(/AQ\.[\w.-]{10,}/g, '[nyckel]')
    .replace(/sk-[\w-]{10,}/g, '[nyckel]')
    .replace(/\s+/g, ' ')
    .trim();
  return clean.length > max ? `${clean.slice(0, max - 1)}…` : clean;
}

export function aiErrorToHttp(err: unknown, fallback = 'AI:n kunde inte svara just nu. Försök igen.', source?: string): never {
  if (err instanceof AIError) {
    // Loggas utan nyckel, prompt eller användardata så att felet syns i serverloggen.
    console.error('[ai-fel]', { source: source ?? 'okänd', code: err.code, message: sanitizeProviderMessage(err.message, 500) });
    if (err.code === 'invalid_key') throw new HttpError(400, 'Din AI-nyckel godtas inte längre. Spara en ny under Inställningar.', { code: err.code });
    if (err.code === 'model_unavailable') throw new HttpError(400, err.message, { code: err.code });
    if (err.code === 'rate_limited') throw new HttpError(429, `${err.message}. Försök igen om en stund.`, { code: err.code });
    if (err.code === 'budget_exceeded') throw new HttpError(429, err.message, { code: err.code });
    if (err.code === 'disabled') throw new HttpError(503, err.message, { code: err.code });
    if (err.code === 'contradicts_answer_key') throw new HttpError(502, 'AI:n gav ett svar som inte stämde med facit, så det visas inte. Försök igen.', { code: err.code });
    if (err.code === 'refused') throw new HttpError(502, 'AI:n avböjde att svara. Försök formulera dig annorlunda.', { code: err.code });
    const reason = sanitizeProviderMessage(err.message);
    throw new HttpError(502, reason ? `${fallback} Orsak: ${reason}` : fallback, { code: err.code });
  }
  throw err;
}

type AcceptedQuestion = Awaited<ReturnType<QuestionGenerationService['generate']>>['accepted'][number];

/** Sparar en godkänd AI-uppgift med alternativ och facit. Returnerar false (och städar) vid fel. */
async function saveAiQuestion(
  ctx: ServerContext,
  userId: string,
  section: AiGeneratableSection,
  q: AcceptedQuestion,
  passageId: string | null,
): Promise<boolean> {
  const { data: row, error } = await ctx.db
    .from('questions')
    .insert({
      section,
      stem: q.stem,
      statements: q.statements.length ? q.statements : null,
      passage_id: passageId,
      difficulty: q.difficulty,
      provenance: 'AI_GENERATED',
      rights_status: 'own',
      owner_user_id: userId,
      source_note: 'AI-genererad uppgift (din egen AI-nyckel)',
    })
    .select('id')
    .single();
  if (error || !row) return false;
  const { data: opts, error: oErr } = await ctx.db
    .from('question_options')
    .insert(q.options.map((o, i) => ({ question_id: row.id, label: o.label, text: o.text, position: i })))
    .select('id, label');
  const correct = opts?.find((o) => o.label === q.correctOptionLabel);
  if (oErr || !correct) {
    await ctx.db.from('questions').delete().eq('id', row.id);
    return false;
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
    return false;
  }
  return true;
}

const norm = (s: string) => s.replace(/\s+/g, ' ').slice(0, 120).toLowerCase();

export async function generateAiQuestions(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof generateAiQuestionsSchema>,
): Promise<GenerateAiQuestionsResult> {
  const ai = await userAiClient(ctx, userId);
  if (!ai) throw new HttpError(400, 'Lägg in din egen AI-nyckel under Inställningar först');
  const instructions = await getAiInstructions(ctx, userId);
  const release = checkGenerationRate(userId, ctx.now().getTime());
  const service = new QuestionGenerationService(ai);
  if (input.section === 'ELF') return generateAiPassage(ctx, userId, input, service, instructions, release);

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
    result = await service.generate({ section: input.section, count: input.count, difficulty: input.difficulty ?? null, avoid }, userId, instructions);
  } catch (err) {
    release();
    aiErrorToHttp(err, 'AI:n kunde inte skapa uppgifter just nu. Försök igen.');
  }

  const seen = new Set(avoid.map((s) => s.toLowerCase()));
  let created = 0;
  let saveFailures = 0;
  for (const q of result.accepted) {
    const key = norm(q.stem);
    if (seen.has(key)) continue;
    seen.add(key);
    if (await saveAiQuestion(ctx, userId, input.section, q, null)) created++;
    else saveFailures++;
  }
  return finishGeneration(ctx, userId, created, saveFailures, result.rejected);
}

/** ELF: en egen engelsk text med 3–4 frågor. Texten sparas bara om minst två frågor kunde sparas. */
async function generateAiPassage(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof generateAiQuestionsSchema>,
  service: QuestionGenerationService,
  instructions: string | null,
  release: () => void,
): Promise<GenerateAiQuestionsResult> {
  // Undvik samma ämnen: titlar och början på användarens senaste texter.
  const { data: existing } = await ctx.db
    .from('passages')
    .select('title, body')
    .eq('owner_user_id', userId)
    .order('created_at', { ascending: false })
    .limit(30);
  const avoid = (existing ?? []).map((p) => `${p.title ?? ''}: ${p.body.replace(/\s+/g, ' ').slice(0, 80)}`);

  let result;
  try {
    result = await service.generatePassage({ questions: 4, difficulty: input.difficulty ?? null, avoid }, userId, instructions);
  } catch (err) {
    release();
    aiErrorToHttp(err, 'AI:n kunde inte skapa en text just nu. Försök igen.');
  }
  if (!result.passage) return finishGeneration(ctx, userId, 0, 0, result.rejected);
  if ((existing ?? []).some((p) => norm(p.title ?? '') === norm(result.passage!.title))) {
    return finishGeneration(ctx, userId, 0, 0, [{ reason: 'samma text finns redan' }]);
  }

  const { data: passage, error } = await ctx.db
    .from('passages')
    .insert({
      section: 'ELF',
      title: result.passage.title,
      body: result.passage.body,
      provenance: 'AI_GENERATED',
      rights_status: 'own',
      owner_user_id: userId,
      source_note: 'AI-genererad text (din egen AI-nyckel)',
    })
    .select('id')
    .single();
  if (error || !passage) throw new HttpError(500, 'Kunde inte spara texten. Försök igen.');
  let created = 0;
  let saveFailures = 0;
  for (const q of result.accepted) {
    if (await saveAiQuestion(ctx, userId, 'ELF', q, passage.id)) created++;
    else saveFailures++;
  }
  if (created < ELF_MIN_QUESTIONS) {
    // En text med för få frågor är inte värd att öva på: ta bort allt.
    await ctx.db.from('questions').delete().eq('passage_id', passage.id).eq('owner_user_id', userId);
    await ctx.db.from('passages').delete().eq('id', passage.id);
    if (saveFailures > 0) throw new HttpError(500, 'Kunde inte spara texten. Försök igen.');
    return finishGeneration(ctx, userId, 0, 0, result.rejected);
  }
  return finishGeneration(ctx, userId, created, saveFailures, result.rejected);
}

async function finishGeneration(
  ctx: ServerContext,
  userId: string,
  created: number,
  saveFailures: number,
  rejected: { reason: string }[],
): Promise<GenerateAiQuestionsResult> {
  // Sparades inget alls trots godkända uppgifter är det ett serverfel, inte ett AI-fel.
  if (created === 0 && saveFailures > 0) throw new HttpError(500, 'Kunde inte spara uppgifterna. Försök igen.');
  const reasons = rejected.map((r) => r.reason);
  if (saveFailures > 0) reasons.push('kunde inte sparas');
  return {
    created,
    rejected: rejected.length + saveFailures,
    reasons: [...new Set(reasons)],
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
  const { error: rErr } = await ctx.db
    .from('ai_question_reports')
    .upsert({ user_id: userId, question_id: questionId, reason: input.reason ?? null }, { onConflict: 'user_id,question_id' });
  if (rErr) throw new HttpError(500, 'Kunde inte spara rapporten');
  const { error: uErr } = await ctx.db.from('questions').update({ is_active: false }).eq('id', questionId).eq('owner_user_id', userId);
  if (uErr) throw new HttpError(500, 'Kunde inte ta bort uppgiften ur övningen');
  return { ok: true };
}
