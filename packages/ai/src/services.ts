import type { AIClient } from './middleware';
import { AIError, type AiImage, type ChatTurn } from './provider';
import { KVA_FIXED_OPTIONS, NOG_FIXED_OPTIONS } from '@hpq/types';
import {
  explainAnswerV2,
  generatePassageV1,
  generateQuestionsV1,
  reflectOnMistakeV1,
  withUserInstructions,
  mistakeAnalysisV1,
  solveQuestionV1,
  studyPlanV1,
  type AiGeneratableSection,
  type ExplainInput,
  type GeneratePassageInput,
  type GenerateQuestionsInput,
  type MistakeInput,
  type ReflectInput,
  type StudyPlanInput,
} from './prompts';
import {
  blindSolutionSchema,
  explanationSchema,
  generatedBatchSchema,
  generatedPassageSetSchema,
  type GeneratedQuestion,
  mistakeAnalysisSchema,
  reflectionReplySchema,
  studyPlanSchema,
  type Explanation,
  type MistakeAnalysis,
  type StudyPlan,
} from './schemas';

/** Cache för förklaringar. Lagras i tabellen ai_evaluations på servern. */
export interface ExplanationCache {
  get(key: string): Promise<Explanation | null>;
  set(key: string, value: Explanation, meta: { model: string; costUsd: number }): Promise<void>;
}

/**
 * Förklaringar är oberoende av användaren och cachas per (fråga, version,
 * valt alternativ, promptversion) – kostnaden skalar med antal frågor, inte
 * antal användare.
 */
export class ExplanationService {
  constructor(
    private readonly ai: AIClient,
    private readonly cache: ExplanationCache,
  ) {}

  /**
   * scope skiljer cachen åt när svaret beror på användaren (egen instruktion
   * eller egen modell). Utan scope delas förklaringen mellan alla.
   */
  static cacheKey(questionId: string, version: number, selectedLabel: string | null, scope?: string | null): string {
    const base = `${explainAnswerV2.id}:v${explainAnswerV2.version}:${questionId}:${version}:${selectedLabel ?? '-'}`;
    return scope ? `${base}:${scope}` : base;
  }

  async explain(
    questionId: string,
    version: number,
    input: ExplainInput,
    opts: { images?: AiImage[]; instructions?: string | null; scope?: string | null } = {},
  ): Promise<{ explanation: Explanation; cached: boolean }> {
    const key = ExplanationService.cacheKey(questionId, version, input.selectedLabel, opts.scope);
    const hit = await this.cache.get(key);
    if (hit) return { explanation: hit, cached: true };
    const images = opts.images?.length ? opts.images : undefined;
    const res = await this.ai.generate({
      task: 'explain-answer',
      system: withUserInstructions(explainAnswerV2.system, opts.instructions),
      prompt: explainAnswerV2.render({ ...input, hasImages: !!images }),
      images,
      schema: explanationSchema,
    });
    // Facit är sanningskällan: ett svar som pekar på annat alternativ förkastas.
    if (res.data.correctOptionLabel !== input.correctLabel) {
      throw new AIError('AI-förklaringen motsäger facit och förkastades', 'contradicts_answer_key');
    }
    await this.cache.set(key, res.data, { model: res.model, costUsd: res.costUsd });
    return { explanation: res.data, cached: false };
  }
}

export class AnalysisService {
  constructor(private readonly ai: AIClient) {}

  analyzeMistakes(input: MistakeInput, subject: string): Promise<MistakeAnalysis> {
    return this.ai
      .generate({
        task: 'mistake-analysis',
        system: mistakeAnalysisV1.system,
        prompt: mistakeAnalysisV1.render(input),
        schema: mistakeAnalysisSchema,
        subject,
      })
      .then((r) => r.data);
  }

  studyPlan(input: StudyPlanInput, subject: string): Promise<StudyPlan> {
    return this.ai
      .generate({
        task: 'study-plan',
        system: studyPlanV1.system,
        prompt: studyPlanV1.render(input),
        schema: studyPlanSchema,
        subject,
      })
      .then((r) => r.data);
  }
}

const OPTION_COUNT: Record<AiGeneratableSection, number> = { ORD: 5, MEK: 4, ELF: 4, XYZ: 4, KVA: 4, NOG: 5 };
const FIXED: Partial<Record<AiGeneratableSection, readonly { label: string; text: string }[]>> = {
  KVA: KVA_FIXED_OPTIONS,
  NOG: NOG_FIXED_OPTIONS,
};

/**
 * Kontrollerar formen på en genererad uppgift och returnerar en normaliserad kopia,
 * eller en anledning till att den förkastas.
 */
export function checkGeneratedQuestion(
  section: AiGeneratableSection,
  q: GeneratedQuestion,
): { ok: true; question: GeneratedQuestion } | { ok: false; reason: string } {
  const labels = 'ABCDE'.slice(0, OPTION_COUNT[section]).split('');
  if (q.options.length !== labels.length || q.options.some((o, i) => o.label !== labels[i])) {
    return { ok: false, reason: 'fel antal eller ordning på alternativen' };
  }
  if (!labels.includes(q.correctOptionLabel)) return { ok: false, reason: 'facit pekar inte på ett alternativ' };
  const texts = q.options.map((o) => o.text.trim().toLowerCase());
  if (new Set(texts).size !== texts.length) return { ok: false, reason: 'dubbletter bland alternativen' };
  const needsStatements = section === 'KVA' || section === 'NOG';
  if (needsStatements !== (q.statements.length === 2) || (!needsStatements && q.statements.length > 0)) {
    return { ok: false, reason: 'fel antal påståenden/kvantiteter' };
  }
  if (section === 'NOG' && !(q.statements[0]!.startsWith('(1)') && q.statements[1]!.startsWith('(2)'))) {
    return { ok: false, reason: 'påståendena ska börja med (1) och (2)' };
  }
  if (section === 'KVA' && !(/^Kvantitet I\b/.test(q.statements[0]!) && /^Kvantitet II\b/.test(q.statements[1]!))) {
    return { ok: false, reason: 'kvantiteterna ska heta Kvantitet I och II' };
  }
  if (section === 'MEK' && !q.stem.includes('_')) return { ok: false, reason: 'MEK-uppgiften saknar lucka' };
  const fixed = FIXED[section];
  // Fasta alternativ i KVA och NOG skrivs alltid med provets ordalydelse.
  const options = fixed ? fixed.map((o) => ({ label: o.label as GeneratedQuestion['correctOptionLabel'], text: o.text })) : q.options;
  return { ok: true, question: { ...q, stem: q.stem.trim(), options } };
}

export interface GenerationResult {
  accepted: GeneratedQuestion[];
  rejected: { stem: string; reason: string }[];
  costUsd: number;
}

/** Ord i en text (för längdkontrollen av ELF-texter). */
export const wordCount = (text: string) => text.split(/\s+/).filter(Boolean).length;
/** Godkänd längd på en ELF-text i ord (prompten ber om 300–450). */
export const ELF_WORDS = { min: 220, max: 650 } as const;
/** Färre godkända frågor än så och texten kastas. */
export const ELF_MIN_QUESTIONS = 2;

export interface PassageGenerationResult extends GenerationResult {
  /** null om texten underkändes (för kort/lång eller för få godkända frågor). */
  passage: { title: string; body: string } | null;
}

/**
 * Skapar egna övningsuppgifter med användarens AI-nyckel. Varje uppgift löses en
 * gång till utan facit; bara uppgifter där den blinda lösningen ger samma svar och
 * inte bedöms som tvetydig behålls. Facit är fortfarande AI:ns och märks så.
 */
export class QuestionGenerationService {
  constructor(private readonly ai: AIClient) {}

  async generate(input: GenerateQuestionsInput, subject: string, instructions?: string | null): Promise<GenerationResult> {
    const batch = await this.ai.generate({
      task: 'generate-questions',
      // Användarens önskemål påverkar bara skrivandet; den blinda kontrollen nedan är oberoende av dem.
      system: withUserInstructions(generateQuestionsV1.system, instructions),
      prompt: generateQuestionsV1.render(input),
      schema: generatedBatchSchema,
      subject,
    });
    const r = await this.verify(input.section, batch.data.questions.slice(0, input.count), null, subject);
    return { ...r, costUsd: r.costUsd + batch.costUsd };
  }

  /**
   * Skapar en egen ELF-text med frågor. Varje fråga kontrolleras blint mot texten;
   * texten behålls bara om den har rimlig längd och minst ELF_MIN_QUESTIONS godkända frågor.
   */
  async generatePassage(input: GeneratePassageInput, subject: string, instructions?: string | null): Promise<PassageGenerationResult> {
    const set = await this.ai.generate({
      task: 'generate-passage',
      system: withUserInstructions(generatePassageV1.system, instructions),
      prompt: generatePassageV1.render(input),
      schema: generatedPassageSetSchema,
      subject,
    });
    const passage = { title: set.data.title.trim(), body: set.data.body.trim() };
    const words = wordCount(passage.body);
    if (words < ELF_WORDS.min || words > ELF_WORDS.max) {
      return {
        passage: null,
        accepted: [],
        rejected: set.data.questions.map((q) => ({ stem: q.stem, reason: 'texten hade fel längd' })),
        costUsd: set.costUsd,
      };
    }
    const r = await this.verify('ELF', set.data.questions.slice(0, input.questions), passage, subject);
    const costUsd = r.costUsd + set.costUsd;
    if (r.accepted.length < ELF_MIN_QUESTIONS) {
      return {
        passage: null,
        accepted: [],
        rejected: [...r.rejected, ...r.accepted.map((q) => ({ stem: q.stem, reason: 'för få godkända frågor till texten' }))],
        costUsd,
      };
    }
    return { ...r, passage, costUsd };
  }

  /** Formkontroll och blind lösning (utan facit) av varje uppgift. */
  private async verify(
    section: AiGeneratableSection,
    questions: GeneratedQuestion[],
    passage: { title: string; body: string } | null,
    subject: string,
  ): Promise<GenerationResult> {
    let costUsd = 0;
    const rejected: GenerationResult['rejected'] = [];
    const candidates: GeneratedQuestion[] = [];
    for (const q of questions) {
      const r = checkGeneratedQuestion(section, q);
      if (r.ok) candidates.push(r.question);
      else rejected.push({ stem: q.stem, reason: r.reason });
    }
    const solved = await Promise.allSettled(
      candidates.map((q) =>
        this.ai.generate({
          task: 'solve-question',
          system: solveQuestionV1.system,
          prompt: solveQuestionV1.render({ section, passage, stem: q.stem, statements: q.statements, options: q.options }),
          schema: blindSolutionSchema,
          subject,
        }),
      ),
    );
    const accepted: GeneratedQuestion[] = [];
    solved.forEach((res, i) => {
      const q = candidates[i]!;
      if (res.status === 'rejected') {
        rejected.push({ stem: q.stem, reason: 'kontrollen kunde inte köras' });
        return;
      }
      costUsd += res.value.costUsd;
      if (res.value.data.ambiguous) rejected.push({ stem: q.stem, reason: 'tvetydig enligt kontrollen' });
      else if (res.value.data.answerLabel !== q.correctOptionLabel) rejected.push({ stem: q.stem, reason: 'kontrollen fick ett annat svar' });
      else accepted.push(q);
    });
    return { accepted, rejected, costUsd };
  }
}

/** Högsta antal turer i ett reflektionssamtal (utöver första meddelandet). */
export const REFLECTION_MAX_TURNS = 12;

// Bara uttryck som påstår vad som är RÄTT ("rätt svar är B", "facit är B").
// "Du trodde att svaret är B" ska inte räknas.
const CLAIMED_ANSWER = /(?:(?<!inte\s)rätt(?:a)?\s+(?:svar|alternativ)(?:et)?|facit|korrekt(?:a)?\s+(?:svar|alternativ)(?:et)?)\s+(?:är|blir)\s+(?:alternativ\s+)?\(?([A-E])\b/gi;

/** Alternativ som texten påstår är rätt, t.ex. "rätt svar är B". */
export function claimedAnswers(text: string): string[] {
  return [...text.matchAll(CLAIMED_ANSWER)].map((m) => m[1]!.toUpperCase());
}

/**
 * Reflektion efter fel svar. Samtalet sparas inte; klienten skickar med de
 * tidigare turerna. Ett svar som pekar ut ett annat alternativ än facit som rätt
 * förkastas och görs om en gång.
 */
export class ReflectionService {
  constructor(private readonly ai: AIClient) {}

  async reply(
    input: ReflectInput,
    turns: ChatTurn[],
    opts: { images?: AiImage[]; instructions?: string | null; subject?: string } = {},
  ): Promise<{ reply: string; model: string; costUsd: number }> {
    if (turns.length > REFLECTION_MAX_TURNS) throw new AIError('Samtalet är för långt', 'invalid_output');
    turns.forEach((t, i) => {
      const expected = i % 2 === 0 ? 'assistant' : 'user';
      if (t.role !== expected) throw new AIError('Samtalets turer är i fel ordning', 'invalid_output');
    });
    if (turns.length > 0 && turns[turns.length - 1]!.role !== 'user') {
      throw new AIError('Samtalet måste sluta med studentens meddelande', 'invalid_output');
    }
    const images = opts.images?.length ? opts.images : undefined;
    let costUsd = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      const res = await this.ai.generate({
        task: 'reflect-on-mistake',
        system: withUserInstructions(reflectOnMistakeV1.system, opts.instructions),
        prompt: reflectOnMistakeV1.render({ ...input, hasImages: !!images }),
        images,
        followUp: turns,
        schema: reflectionReplySchema,
        maxTokens: 16000,
        subject: opts.subject,
      });
      costUsd += res.costUsd;
      const claims = claimedAnswers(res.data.reply);
      const wrong = (res.data.pointsTo && res.data.pointsTo !== input.correctLabel) || claims.some((c) => c !== input.correctLabel);
      if (!wrong) return { reply: res.data.reply, model: res.model, costUsd };
    }
    throw new AIError('AI-svaret motsäger facit och förkastades', 'contradicts_answer_key');
  }
}
