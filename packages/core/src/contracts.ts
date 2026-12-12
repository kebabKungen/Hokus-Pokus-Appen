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
  Cosmetics,
  Passage,
  Question,
  ProjectUsage,
} from '@hpq/types';
import type { HpEstimate, Reliability } from '@hpq/scoring';
import type { DailyGoalState, LevelInfo, ShopSlot, ShopVisual, StreakState, WeeklyGoalState } from '@hpq/gamification';
import type { Recommendation } from './recommendations';
import type { AnalysisData } from './analysis';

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
  bank: { total: number; bySection: Record<SectionCode, number>; testDataOnly: boolean; scarceSections: SectionCode[] };
  /** Hälsningar och tävlingshändelser från vänner (senaste dygnen). */
  friendsActivity: FriendActivity[];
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

export type AiSection = 'ORD' | 'MEK' | 'ELF' | 'XYZ' | 'KVA' | 'NOG';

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

// ---------------------------------------------------------------------------
// Vänner, topplista och tävlingar (issue #3)
// ---------------------------------------------------------------------------

export interface FriendPerson {
  userId: string;
  username: string;
  displayName: string | null;
  /** Profilbild, ram och titel från butiken (issue #11). */
  cosmetics?: Pick<Cosmetics, 'avatar' | 'frame' | 'title'>;
}

export interface FriendSummary extends FriendPerson {
  streak: number;
  /** Senaste dag med aktivitet (lokalt datum) eller null. */
  lastActiveDate: string | null;
  minutesThisWeek: number;
  /** Har jag redan hälsat på vännen i dag? */
  cheeredToday: boolean;
  since: string;
}

export interface FriendRequestItem {
  id: string;
  person: FriendPerson;
  createdAt: string;
}

export interface FriendsData {
  friends: FriendSummary[];
  incoming: FriendRequestItem[];
  outgoing: FriendRequestItem[];
  /** Hälsningar till mig de senaste 7 dagarna. */
  cheers: { from: FriendPerson; date: string }[];
  me: FriendPerson;
}

export type LeaderboardPeriod = 'week' | 'month';

export interface LeaderboardRow extends FriendPerson {
  rank: number;
  minutes: number;
  xp: number;
  answers: number;
  correct: number;
  isMe: boolean;
}

export type LeaderboardScope = 'friends' | 'global';

export interface LeaderboardData {
  period: LeaderboardPeriod;
  /** friends: jag och mina vänner. global: alla som inte valt att dölja sig (issue #6). */
  scope: LeaderboardScope;
  /** Antal deltagare totalt (globala listan visar högst 100 rader plus min egen). */
  total: number;
  /** Jag har valt att dölja mig globalt: andra ser mig inte, men jag ser min egen placering. */
  hiddenMe: boolean;
  from: string;
  to: string;
  rows: LeaderboardRow[];
}

export type ChallengeKind = 'week_duel' | 'same_questions';
export type ChallengeStatus = 'running' | 'finished' | 'expired' | 'cancelled';

export interface ChallengeParticipantView extends FriendPerson {
  score: number | null;
  timeSec: number | null;
  finished: boolean;
  declined: boolean;
  isMe: boolean;
}

export interface ChallengeView {
  id: string;
  kind: ChallengeKind;
  status: ChallengeStatus;
  createdAt: string;
  expiresAt: string;
  createdByMe: boolean;
  questionCount: number | null;
  section: SectionCode | null;
  participants: ChallengeParticipantView[];
  /** null = ingen vinnare än (pågår) eller oavgjort när status är finished. */
  winnerId: string | null;
  draw: boolean;
  /** Mitt pass i en samma-frågor-duell, om jag har startat det. */
  mySessionId: string | null;
  canStart: boolean;
  canDecline: boolean;
}

export interface FriendActivity {
  kind: 'cheer' | 'challenge_invite' | 'challenge_result';
  from: FriendPerson;
  at: string;
  challengeId?: string;
  text: string;
}

/** Ett föremål i butiken (issue #11) med användarens status. */
export interface ShopItemView {
  code: string;
  slot: ShopSlot;
  name: string;
  description: string;
  price: number;
  rare: boolean;
  isDefault: boolean;
  visual: ShopVisual;
  owned: boolean;
  equipped: boolean;
  /** Kravet är uppfyllt (eller saknas). */
  unlocked: boolean;
  /** T.ex. "320 av 1 000 svar"; tom när kravet saknas. */
  requirementText: string;
  /** 0–1. */
  progress: number;
}

export interface ShopData {
  /** Det som kan spenderas: intjänat + bonus − spenderat. */
  balance: number;
  /** Intjänad XP (nivå och topplistor). */
  earned: number;
  /** Streakbonus totalt (bara saldo). */
  bonus: number;
  spent: number;
  streak: { days: number; multiplier: number; next: { days: number; multiplier: number; daysLeft: number } | null };
  cosmetics: Cosmetics;
  themePreset: string | null;
  items: ShopItemView[];
}

/** En sparad fråga (issue #14) med facit, ditt svar och sparad förklaring. */
export interface SavedQuestionItem {
  questionId: string;
  sessionId: string | null;
  question: Question;
  passage: Passage | null;
  correctOptionId: string | null;
  selectedOptionId: string | null;
  /** Ögonblicksbild av AI-förklaringen när frågan sparades. */
  explanation: QuestionExplanation['explanation'] | null;
  note: string | null;
  savedAt: string;
}

export interface SavedQuestionsData {
  items: SavedQuestionItem[];
}

export interface SavedQuestionIds {
  questionIds: string[];
  /** Sparade frågor som har en sparad förklaring. */
  withExplanation: string[];
}

export interface SaveQuestionInput {
  sessionId: string;
  questionId: string;
  /** Spara AI-förklaringen (hämtas ur cachen). */
  withExplanation?: boolean;
  note?: string | null;
}

/** En adress med åtkomst i adminpanelen (issue #15). */
export interface AdminUser {
  email: string;
  /** env: ALLOWED_EMAILS/ADMIN_EMAILS i Vercel (kan inte tas bort här). app: tillagd av admin. */
  source: 'env' | 'app';
  isAdmin: boolean;
  accountExists: boolean;
  createdAt: string | null;
  lastSignInAt: string | null;
  /** När admin gav åtkomst (bara source app). */
  addedAt: string | null;
}

export interface AdminUsersData {
  users: AdminUser[];
}

export interface AdminAddResult {
  user: AdminUser;
  /** Startlösenordet – visas en gång. null när kontot redan fanns (åtkomsten lades tillbaka). */
  password: string | null;
}

export interface AdminResetResult {
  email: string;
  /** Det nya lösenordet – visas en gång. */
  password: string;
}

export interface Api {
  health(): Promise<{ ok: boolean; ai: boolean }>;
  /** Projektets gemensamma tokenförbrukning, visas som en vattenpöl (issue #16). */
  getProjectUsage(): Promise<ProjectUsage>;
  getDashboard(): Promise<DashboardData>;
  getStats(): Promise<StatsData>;
  /** Fördjupad analys: heatmap, felanalys, tidsåtgång och prognos (issue #10). */
  getAnalysis(): Promise<AnalysisData>;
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
  getFriends(): Promise<FriendsData>;
  sendFriendRequest(username: string): Promise<FriendsData>;
  respondFriendRequest(id: string, accept: boolean): Promise<FriendsData>;
  removeFriend(userId: string): Promise<FriendsData>;
  cheerFriend(userId: string): Promise<FriendsData>;
  getLeaderboard(period: LeaderboardPeriod, scope?: LeaderboardScope): Promise<LeaderboardData>;
  listChallenges(): Promise<ChallengeView[]>;
  createChallenge(input: { friendId: string; kind: ChallengeKind; section?: SectionCode | null; count?: number }): Promise<ChallengeView>;
  declineChallenge(id: string): Promise<ChallengeView>;
  startChallenge(id: string): Promise<SessionPayload>;
  getShop(): Promise<ShopData>;
  buyItem(code: string): Promise<ShopData>;
  /** code = null återställer standardvalet. */
  equipItem(slot: ShopSlot, code: string | null): Promise<ShopData>;
  getSaved(): Promise<SavedQuestionsData>;
  getSavedIds(): Promise<SavedQuestionIds>;
  saveQuestion(input: SaveQuestionInput): Promise<SavedQuestionItem>;
  updateSavedNote(questionId: string, note: string | null): Promise<{ ok: true }>;
  removeSaved(questionId: string): Promise<{ ok: true }>;
  adminStatus(): Promise<{ isAdmin: boolean }>;
  adminListUsers(): Promise<AdminUsersData>;
  adminAddUser(email: string): Promise<AdminAddResult>;
  adminResetPassword(email: string): Promise<AdminResetResult>;
  adminRemoveAccess(email: string): Promise<{ ok: true }>;
}
