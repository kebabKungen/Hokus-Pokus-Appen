import { SECTIONS, type SectionCode, type SessionMode } from '@hpq/types';

/**
 * XP-regler. Versioneras: varje XP-transaktion sparar `rule_version`.
 *
 * Principer:
 *  - Rätt svar ger mest XP – men bara om svaret inte är ett uppenbart snabbgissande.
 *  - Avtagande avkastning efter ett dagligt tak, så att ren volym inte lönar sig.
 *  - Upprepade frågor inom kort tid ger mindre XP.
 *  - Sessionsbonus kräver att resultatet ligger klart över slumpnivå.
 */
export interface XpRules {
  version: string;
  answerBase: number;
  correctBonus: number;
  minTimeMs: Record<SectionCode, number>;
  dailyAnswerSoftCap: number;
  overCapMultiplier: number;
  repeatWindowDays: number;
  repeatMultiplier: number;
  sessionBase: number;
  sessionPerQuestion: number;
  sessionMinQuestions: number;
  /** Andel rätt som måste överstiga slumpnivån med denna marginal för sessionsbonus. */
  sessionAboveChanceMargin: number;
  fullExamBonus: number;
  dailyChallengeBonus: number;
  dailyGoalBonus: number;
  weeklyGoalBonus: number;
}

export const XP_RULES_V1: XpRules = {
  version: 'xp-v1',
  answerBase: 1,
  correctBonus: 4,
  minTimeMs: { ORD: 2000, LAS: 6000, MEK: 4000, ELF: 6000, XYZ: 5000, KVA: 4000, NOG: 5000, DTK: 6000 },
  dailyAnswerSoftCap: 300,
  overCapMultiplier: 0.5,
  repeatWindowDays: 14,
  repeatMultiplier: 0.5,
  sessionBase: 5,
  sessionPerQuestion: 0.5,
  sessionMinQuestions: 5,
  sessionAboveChanceMargin: 0.1,
  fullExamBonus: 150,
  dailyChallengeBonus: 30,
  dailyGoalBonus: 20,
  weeklyGoalBonus: 50,
};

export const CURRENT_XP_RULES = XP_RULES_V1;

export type XpReason =
  | 'answer'
  | 'session_complete'
  | 'full_exam'
  | 'daily_challenge'
  | 'daily_goal'
  | 'weekly_goal'
  | 'achievement'
  | 'challenge_win';

export interface AnswerXpInput {
  section: SectionCode;
  isCorrect: boolean;
  timeSpentMs: number;
  /** Samma fråga besvarad inom repeatWindowDays. */
  isRepeat: boolean;
  /** XP från svar som redan intjänats samma dag (före detta svar). */
  answerXpToday: number;
}

export interface XpAward {
  amount: number;
  flags: ('rushed' | 'repeat' | 'over_cap')[];
}

export function xpForAnswer(input: AnswerXpInput, rules: XpRules = CURRENT_XP_RULES): XpAward {
  const flags: XpAward['flags'] = [];
  if (input.timeSpentMs < rules.minTimeMs[input.section]) {
    return { amount: 0, flags: ['rushed'] };
  }
  let amount = rules.answerBase + (input.isCorrect ? rules.correctBonus : 0);
  if (input.isRepeat) {
    amount *= rules.repeatMultiplier;
    flags.push('repeat');
  }
  if (input.answerXpToday >= rules.dailyAnswerSoftCap) {
    amount *= rules.overCapMultiplier;
    flags.push('over_cap');
  }
  return { amount: Math.round(amount), flags };
}

export interface SessionXpInput {
  mode: SessionMode;
  answered: number;
  correct: number;
  /** Delprov för de besvarade frågorna – används för att räkna slumpnivå. */
  sections: SectionCode[];
}

/** Förväntad andel rätt vid ren gissning för en uppsättning frågor. */
export function chanceLevel(sections: SectionCode[]): number {
  if (sections.length === 0) return 0.25;
  return sections.reduce((a, s) => a + 1 / SECTIONS[s].optionCount, 0) / sections.length;
}

export function xpForSession(input: SessionXpInput, rules: XpRules = CURRENT_XP_RULES): XpAward {
  if (input.answered < rules.sessionMinQuestions) return { amount: 0, flags: [] };
  const accuracy = input.correct / input.answered;
  if (accuracy < chanceLevel(input.sections) + rules.sessionAboveChanceMargin) {
    return { amount: 0, flags: ['rushed'] };
  }
  let amount = rules.sessionBase + rules.sessionPerQuestion * input.answered;
  if (input.mode === 'full_exam') amount += rules.fullExamBonus;
  if (input.mode === 'daily_challenge') amount += Math.round(rules.dailyChallengeBonus * accuracy);
  return { amount: Math.round(amount), flags: [] };
}
