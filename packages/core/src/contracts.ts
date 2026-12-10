import type {
  AiProviderId,
  Profile,
  SectionCode,
  SessionMode,
  SessionPayload,
  SessionResult,
  SubmitAnswersResult,
  AchievementUnlock,
  CreateSessionInput,
  AnswerEvent,
  ProfileUpdate,
} from '@hpq/types';
import type { HpEstimate, Reliability } from '@hpq/scoring';
import type { DailyGoalState, LevelInfo, StreakState, WeeklyGoalState } from '@hpq/gamification';
import type { Recommendation } from './recommendations';

/** Delade API-kontrakt mellan server (apps/web/api) och klienter (webb + mobil). */

export interface ScoreSummary {
  total: number;
  low: number;
  high: number;
  verbal: number;
  verbalLow: number;
  verbalHigh: number;
  quant: number;
  quantLow: number;
  quantHigh: number;
  reliability: Reliability;
  sufficient: boolean;
  answersNeeded: number;
  answers: number;
  coverage: number;
  normSource: HpEstimate['normSource'];
  modelVersion: string;
  computedAt: string;
  /** Förändring jämfört med 30 dagar sedan (null om för lite data då). */
  delta30d: number | null;
}

export interface DayActivity {
  date: string;
  answers: number;
  correct: number;
  timeSec: number;
  xp: number;
}

export interface DashboardData {
  profile: Profile;
  estimate: ScoreSummary;
  progressToTarget: number;
  dailyGoal: DailyGoalState;
  weeklyGoal: WeeklyGoalState;
  streak: StreakState & { freezesAvailable: number };
  level: LevelInfo & { title: string };
  recommendation: Recommendation | null;
  week: { days: DayActivity[]; answers: number; correct: number; timeSec: number; xp: number };
  continueSession: { id: string; mode: SessionMode; answered: number; total: number; startedAt: string } | null;
  dailyChallenge: { available: boolean; completed: boolean; correct: number | null; total: number };
  bank: { total: number; bySection: Record<SectionCode, number>; testDataOnly: boolean };
  /** Fas 2 – tom lista i MVP. */
  friendsActivity: never[];
}

export interface SectionStats {
  section: SectionCode;
  answered: number;
  correct: number;
  accuracy: number | null;
  timeSec: number;
  avgTimeSec: number | null;
  thetaMean: number;
  thetaSd: number;
  expectedAccuracy: number;
  /** Andel rätt senaste 30 dagarna minus dagarna 31–60. */
  trend30d: number | null;
  lastPracticedAt: string | null;
}

export interface EstimatePoint {
  date: string;
  total: number;
  low: number;
  high: number;
  verbal: number;
  quant: number;
  answers: number;
}

/** Fördelningen bland provdeltagarna på riktiga prov för en provdel (UHR:s normeringstabeller). */
export interface PopulationPart {
  mean: number;
  sd: number;
  testTakers: number;
  exams: number;
  /** Andel (%) per normerad poäng. */
  bins: { normed: number; share: number }[];
  /** Användarens estimat för delen och dess intervall (null om för lite data). */
  estimate: number | null;
  low: number | null;
  high: number | null;
  /** Andel (%) av provdeltagarna med lägre poäng än estimatet. */
  percentile: number | null;
}

export interface PopulationStats {
  verbal: PopulationPart | null;
  quant: PopulationPart | null;
  /** Proven som ingår, nyast först. */
  examLabels: string[];
}

export interface StatsData {
  estimate: ScoreSummary;
  history: EstimatePoint[];
  sections: SectionStats[];
  byDifficulty: { difficulty: string; answered: number; correct: number }[];
  daily: DayActivity[];
  weekly: { weekStart: string; answers: number; correct: number; timeSec: number; xp: number }[];
  monthly: { month: string; answers: number; correct: number; timeSec: number; xp: number }[];
  totals: { answers: number; correct: number; timeSec: number; sessions: number; xp: number };
  records: {
    personalBestEstimate: number | null;
    personalBestDate: string | null;
    longestStreak: number;
    mostAnswersInDay: number;
    bestOfficialTotal: number | null;
  };
  officialResults: {
    sessionId: string;
    examLabel: string;
    date: string;
    normedVerbal: number | null;
    normedQuant: number | null;
    normedTotal: number | null;
    rawVerbal: number;
    rawQuant: number;
  }[];
  strengths: SectionCode[];
  weaknesses: SectionCode[];
  recommendations: Recommendation[];
  /** Var estimatet hamnar bland provdeltagarna på riktiga prov (null om data saknas). */
  population: PopulationStats | null;
}

export interface AchievementView extends AchievementUnlock {
  unlockedAt: string | null;
  progress: number;
  xpReward: number;
}

export interface ProgressData {
  level: LevelInfo & { title: string };
  streak: StreakState;
  calendar: { date: string; active: boolean; frozen: boolean; answers: number }[];
  achievements: AchievementView[];
  xpHistory: { date: string; xp: number }[];
  freezesAvailable: number;
}

export interface ExamListItem {
  id: string;
  label: string;
  year: number;
  term: string;
  provenance: string;
  questionCount: number;
  hasNorms: boolean;
  attempts: number;
  bestTotal: number | null;
}

export interface SessionHistoryItem {
  id: string;
  mode: SessionMode;
  state: string;
  startedAt: string;
  completedAt: string | null;
  answered: number;
  correct: number;
  total: number;
  sections: SectionCode[];
}

export interface QuestionHistoryItem {
  questionId: string;
  section: SectionCode;
  stem: string;
  answeredAt: string;
  isCorrect: boolean;
  timeSpentMs: number;
}

export interface ApiError {
  error: string;
  details?: unknown;
}

/** AI-förklaring av en fråga. Facit är alltid sanningskällan; AI rättar aldrig. */
export interface QuestionExplanation {
  questionId: string;
  cached: boolean;
  explanation: {
    correctOptionLabel: string;
    summary: string;
    steps: string[];
    whyOthersAreWrong: { optionLabel: string; reason: string }[];
    tip: string | null;
  };
}

/** Status för användarens egen AI-nyckel. Nyckeln själv lämnas aldrig ut. */
export interface AiKeyStatus {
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

/** En tur i reflektionssamtalet efter ett fel svar. */
export interface ReflectionTurn {
  role: 'user' | 'assistant';
  content: string;
}

export type AiSection = 'ORD' | 'MEK' | 'XYZ' | 'KVA' | 'NOG';

export interface AiQuestionOverview {
  sections: AiSection[];
  bySection: Record<AiSection, number>;
  total: number;
}

export interface GenerateAiQuestionsResult {
  created: number;
  rejected: number;
  reasons: string[];
  bySection: Record<AiSection, number>;
}

export interface Api {
  health(): Promise<{ ok: boolean; ai: boolean }>;
  getDashboard(): Promise<DashboardData>;
  getStats(): Promise<StatsData>;
  getProgress(): Promise<ProgressData>;
  getProfile(): Promise<Profile>;
  updateProfile(update: ProfileUpdate): Promise<Profile>;
  createSession(input: CreateSessionInput): Promise<SessionPayload>;
  getSession(id: string): Promise<SessionPayload>;
  submitAnswers(answers: AnswerEvent[]): Promise<SubmitAnswersResult>;
  finishSession(id: string): Promise<SessionResult>;
  abandonSession(id: string): Promise<{ ok: true }>;
  getSessionResult(id: string): Promise<SessionResult>;
  explainQuestion(sessionId: string, questionId: string): Promise<QuestionExplanation>;
  listExams(): Promise<ExamListItem[]>;
  listSessions(): Promise<SessionHistoryItem[]>;
  sectionHistory(section: SectionCode): Promise<QuestionHistoryItem[]>;
  exportData(): Promise<unknown>;
  getAiKey(): Promise<AiKeyStatus>;
  saveAiKey(input: { provider: AiProviderId; apiKey: string; model?: string }): Promise<AiKeyStatus>;
  deleteAiKey(): Promise<AiKeyStatus>;
  listAiModels(): Promise<AiModelList>;
  setAiModel(model: string): Promise<AiKeyStatus>;
  getAiInstructions(): Promise<{ instructions: string }>;
  saveAiInstructions(instructions: string): Promise<{ instructions: string }>;
  /** Nästa svar i reflektionen. messages är tidigare turer (börjar med AI:ns), tom för att starta. */
  reflect(sessionId: string, questionId: string, messages: ReflectionTurn[]): Promise<{ questionId: string; reply: string }>;
  aiQuestions(): Promise<AiQuestionOverview>;
  generateAiQuestions(input: { section: AiSection; count?: number; difficulty?: 'easy' | 'medium' | 'hard' | null }): Promise<GenerateAiQuestionsResult>;
  reportAiQuestion(questionId: string, reason?: string): Promise<{ ok: true }>;
}
