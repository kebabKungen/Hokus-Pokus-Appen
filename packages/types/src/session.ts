import { z } from 'zod';
import { SECTION_CODES } from './sections';
import { questionSchema, passageSchema } from './question';

export const SESSION_MODES = [
  'quick',
  'targeted',
  'timed',
  'full_exam',
  'daily_challenge',
  'challenge',
  'review',
  'ai_practice',
] as const;
export type SessionMode = (typeof SESSION_MODES)[number];

export const SESSION_MODE_LABELS: Record<SessionMode, string> = {
  quick: 'Snabbträning',
  targeted: 'Riktad träning',
  timed: 'Tidsbegränsad träning',
  full_exam: 'Helt prov',
  daily_challenge: 'Dagens utmaning',
  challenge: 'Utmaning',
  review: 'Repetera fel',
  ai_practice: 'AI-övning',
};

export const SESSION_STATES = ['active', 'paused', 'completed', 'abandoned'] as const;
export type SessionState = (typeof SESSION_STATES)[number];

export const sessionConfigSchema = z.object({
  mode: z.enum(SESSION_MODES),
  sections: z.array(z.enum(SECTION_CODES)).min(1).default([...SECTION_CODES]),
  questionCount: z.number().int().min(1).max(200).default(10),
  /** Tidsgräns i sekunder (null = ingen). Sätts av servern för timed/full_exam. */
  timeLimitSec: z.number().int().positive().nullable().default(null),
  /** Direkt feedback efter varje fråga (inte i helt prov). */
  immediateFeedback: z.boolean().default(true),
  /** Endast för full_exam. */
  examId: z.string().nullable().default(null),
  /** Filtrera på egenbedömd svårighet. */
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().default(null),
});
export type SessionConfig = z.infer<typeof sessionConfigSchema>;

/** Indata när användaren startar ett pass (servern fyller i resten). */
export const createSessionInputSchema = z.object({
  mode: z.enum(SESSION_MODES),
  sections: z.array(z.enum(SECTION_CODES)).min(1).optional(),
  questionCount: z.number().int().min(1).max(40).optional(),
  examId: z.string().optional(),
  difficulty: z.enum(['easy', 'medium', 'hard']).optional(),
  /** Tävling mot en vän (läget challenge). */
  challengeId: z.string().uuid().optional(),
  /** Klientgenererat ID – gör att ett pass kan skapas offline och synkas. */
  clientSessionId: z.string().uuid().optional(),
});
export type CreateSessionInput = z.infer<typeof createSessionInputSchema>;

export const sessionItemSchema = z.object({
  position: z.number().int().nonnegative(),
  questionId: z.string(),
  /** Provpass (1-baserat) vid helt prov. */
  pass: z.number().int().positive().optional(),
});
export type SessionItem = z.infer<typeof sessionItemSchema>;

export const sessionPayloadSchema = z.object({
  id: z.string(),
  mode: z.enum(SESSION_MODES),
  state: z.enum(SESSION_STATES),
  config: sessionConfigSchema,
  items: z.array(sessionItemSchema),
  questions: z.array(questionSchema),
  passages: z.array(passageSchema),
  startedAt: z.string(),
  /** Redan besvarade frågor (vid återupptag). */
  answered: z.record(z.string(), z.object({ selectedOptionId: z.string().nullable() })).default({}),
  /** Pass-uppdelning för helt prov. */
  passes: z
    .array(z.object({ pass: z.number(), part: z.enum(['verbal', 'quant']), minutes: z.number() }))
    .optional(),
  /** Sant när alla valda frågor redan besvarats nyligen (frågebanken räcker inte längre). */
  bankExhausted: z.boolean().optional(),
  /** Adaptiv svårighet per delprov (issue #9): frågorna valdes lättare, normala eller svårare. */
  adaptive: z.record(z.string(), z.enum(['easier', 'normal', 'harder'])).optional(),
});
export type SessionPayload = z.infer<typeof sessionPayloadSchema>;

/** Ett svar som klienten skickar. `id` är en idempotensnyckel. */
export const answerEventSchema = z.object({
  id: z.string().uuid(),
  sessionId: z.string(),
  questionId: z.string(),
  questionVersion: z.number().int().positive(),
  selectedOptionId: z.string().nullable(),
  timeSpentMs: z.number().int().nonnegative().max(60 * 60 * 1000),
  answeredAt: z.string().datetime({ offset: true }),
});
export type AnswerEvent = z.infer<typeof answerEventSchema>;

export const submitAnswersInputSchema = z.object({
  answers: z.array(answerEventSchema).min(1).max(200),
});

export interface GradedAnswer {
  id: string;
  questionId: string;
  selectedOptionId: string | null;
  correctOptionId: string;
  isCorrect: boolean;
  xpAwarded: number;
}

export interface SubmitAnswersResult {
  graded: GradedAnswer[];
  xpGained: number;
  newAchievements: AchievementUnlock[];
  /** Extra saldo från streakbonusen (issue #11). Räknas inte till nivå eller topplistor. */
  bonusGained?: number;
  /** Streakbonusens multiplikator när svaren togs emot. */
  streakMultiplier?: number;
}

export interface AchievementUnlock {
  code: string;
  title: string;
  description: string;
  icon: string;
}

export interface SectionResult {
  section: string;
  answered: number;
  correct: number;
}

export interface SessionResult {
  sessionId: string;
  mode: SessionMode;
  answered: number;
  correct: number;
  totalQuestions: number;
  durationSec: number;
  bySection: SectionResult[];
  xpGained: number;
  /** Extra saldo från streakbonusen för passets svar (issue #11). */
  bonusGained?: number;
  newAchievements: AchievementUnlock[];
  /** Officiellt normerat resultat – endast helt autentiskt prov med normtabell. */
  official: {
    rawVerbal: number;
    rawQuant: number;
    normedVerbal: number | null;
    normedQuant: number | null;
    normedTotal: number | null;
  } | null;
  estimateAfter: { total: number | null; delta: number | null } | null;
  review: {
    questionId: string;
    selectedOptionId: string | null;
    correctOptionId: string;
    isCorrect: boolean;
  }[];
}
