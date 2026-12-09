import type { AIClient } from './middleware';
import { AIError } from './provider';
import { KVA_FIXED_OPTIONS, NOG_FIXED_OPTIONS } from '@hpq/types';
import {
  explainAnswerV1,
  generateQuestionsV1,
  mistakeAnalysisV1,
  solveQuestionV1,
  studyPlanV1,
  type AiGeneratableSection,
  type ExplainInput,
  type GenerateQuestionsInput,
  type MistakeInput,
  type StudyPlanInput,
} from './prompts';
import {
  blindSolutionSchema,
  explanationSchema,
  generatedBatchSchema,
  type GeneratedQuestion,
  mistakeAnalysisSchema,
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

  static cacheKey(questionId: string, version: number, selectedLabel: string | null): string {
    return `${explainAnswerV1.id}:v${explainAnswerV1.version}:${questionId}:${version}:${selectedLabel ?? '-'}`;
  }

  async explain(
    questionId: string,
    version: number,
    input: ExplainInput,
  ): Promise<{ explanation: Explanation; cached: boolean }> {
    const key = ExplanationService.cacheKey(questionId, version, input.selectedLabel);
    const hit = await this.cache.get(key);
    if (hit) return { explanation: hit, cached: true };
    const res = await this.ai.generate({
      task: 'explain-answer',
      system: explainAnswerV1.system,
      prompt: explainAnswerV1.render(input),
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

const OPTION_COUNT: Record<AiGeneratableSection, number> = { ORD: 5, MEK: 4, XYZ: 4, KVA: 4, NOG: 5 };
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

/**
 * Skapar egna övningsuppgifter med användarens AI-nyckel. Varje uppgift löses en
 * gång till utan facit; bara uppgifter där den blinda lösningen ger samma svar och
 * inte bedöms som tvetydig behålls. Facit är fortfarande AI:ns och märks så.
 */
export class QuestionGenerationService {
  constructor(private readonly ai: AIClient) {}

  async generate(input: GenerateQuestionsInput, subject: string): Promise<GenerationResult> {
    const batch = await this.ai.generate({
      task: 'generate-questions',
      system: generateQuestionsV1.system,
      prompt: generateQuestionsV1.render(input),
      schema: generatedBatchSchema,
      subject,
    });
    let costUsd = batch.costUsd;
    const rejected: GenerationResult['rejected'] = [];
    const candidates: GeneratedQuestion[] = [];
    for (const q of batch.data.questions.slice(0, input.count)) {
      const r = checkGeneratedQuestion(input.section, q);
      if (r.ok) candidates.push(r.question);
      else rejected.push({ stem: q.stem, reason: r.reason });
    }
    const solved = await Promise.allSettled(
      candidates.map((q) =>
        this.ai.generate({
          task: 'solve-question',
          system: solveQuestionV1.system,
          prompt: solveQuestionV1.render({ section: input.section, stem: q.stem, statements: q.statements, options: q.options }),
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
