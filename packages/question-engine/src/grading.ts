import type { AnswerKey } from '@hpq/types';

export interface GradeResult {
  isCorrect: boolean;
  correctOptionId: string;
}

/**
 * Rättar ett svar mot facit. Facit är alltid sanningskällan – aldrig AI eller klient.
 * Ett obesvarat svar (null) är fel. Version måste matcha så att en rättad fråga
 * inte rättas mot fel facit.
 */
export function gradeAnswer(
  answer: { questionId: string; questionVersion: number; selectedOptionId: string | null },
  key: AnswerKey,
): GradeResult {
  if (answer.questionId !== key.questionId) {
    throw new Error(`Facit gäller fråga ${key.questionId}, inte ${answer.questionId}`);
  }
  if (answer.questionVersion !== key.questionVersion) {
    throw new Error(
      `Versionskonflikt för fråga ${answer.questionId}: svar v${answer.questionVersion}, facit v${key.questionVersion}`,
    );
  }
  return {
    isCorrect: answer.selectedOptionId !== null && answer.selectedOptionId === key.correctOptionId,
    correctOptionId: key.correctOptionId,
  };
}
