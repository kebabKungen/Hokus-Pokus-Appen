import type { AIClient } from './middleware';
import { AIError } from './provider';
import {
  explainAnswerV1,
  mistakeAnalysisV1,
  studyPlanV1,
  type ExplainInput,
  type MistakeInput,
  type StudyPlanInput,
} from './prompts';
import {
  explanationSchema,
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
