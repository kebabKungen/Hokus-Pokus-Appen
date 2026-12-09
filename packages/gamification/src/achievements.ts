/**
 * Achievements definieras deklarativt: ett mått i ProgressSnapshot och en tröskel.
 * Nya achievements läggs till här (och synkas till tabellen `achievements`) utan
 * att någon annan logik behöver ändras.
 */
export interface ProgressSnapshot {
  totalAnswers: number;
  totalCorrect: number;
  currentStreak: number;
  longestStreak: number;
  completedSessions: number;
  fullExams: number;
  /** Antal pass (≥ 10 frågor, ett delprov) med 100 % rätt. */
  perfectSectionSessions: number;
  /** Antal delprov med minst 10 besvarade frågor. */
  sectionsPracticed: number;
  /** Antal gånger användaren slagit sitt personbästa (estimat eller helt prov). */
  personalBests: number;
  /** 1 om användarens estimat eller provresultat nått målet. */
  targetReached: number;
  dailyChallenges: number;
  level: number;
}

export type AchievementMetric = keyof ProgressSnapshot;

export interface AchievementDefinition {
  code: string;
  title: string;
  description: string;
  /** Ikonnamn – mappas till grafik i brand-/ui-paketet. */
  icon: string;
  metric: AchievementMetric;
  threshold: number;
  xpReward: number;
  hidden?: boolean;
}

export const ACHIEVEMENTS: AchievementDefinition[] = [
  { code: 'first_answer', title: 'Första frågan', description: 'Besvara din första fråga.', icon: 'spark', metric: 'totalAnswers', threshold: 1, xpReward: 5 },
  { code: 'answers_100', title: 'Hundra frågor', description: 'Besvara 100 frågor.', icon: 'stack', metric: 'totalAnswers', threshold: 100, xpReward: 25 },
  { code: 'answers_500', title: 'Femhundra frågor', description: 'Besvara 500 frågor.', icon: 'stack', metric: 'totalAnswers', threshold: 500, xpReward: 50 },
  { code: 'answers_1000', title: 'Tusen frågor', description: 'Besvara 1 000 frågor.', icon: 'trophy', metric: 'totalAnswers', threshold: 1000, xpReward: 100 },
  { code: 'answers_5000', title: 'Frågemaskin', description: 'Besvara 5 000 frågor.', icon: 'trophy', metric: 'totalAnswers', threshold: 5000, xpReward: 250 },
  { code: 'streak_3', title: 'Tre i rad', description: 'Träna tre dagar i rad.', icon: 'flame', metric: 'longestStreak', threshold: 3, xpReward: 10 },
  { code: 'streak_7', title: 'En hel vecka', description: 'Håll en streak i sju dagar.', icon: 'flame', metric: 'longestStreak', threshold: 7, xpReward: 30 },
  { code: 'streak_30', title: 'Månadsmagiker', description: 'Håll en streak i 30 dagar.', icon: 'flame', metric: 'longestStreak', threshold: 30, xpReward: 100 },
  { code: 'streak_100', title: 'Hundra dagar', description: 'Håll en streak i 100 dagar.', icon: 'flame', metric: 'longestStreak', threshold: 100, xpReward: 300 },
  { code: 'perfect_section', title: 'Felfri', description: 'Få 100 % rätt på ett delprovspass med minst 10 frågor.', icon: 'star', metric: 'perfectSectionSessions', threshold: 1, xpReward: 30 },
  { code: 'all_sections', title: 'Allround', description: 'Träna minst 10 frågor i alla åtta delprov.', icon: 'compass', metric: 'sectionsPracticed', threshold: 8, xpReward: 40 },
  { code: 'first_full_exam', title: 'Generalrepetition', description: 'Genomför ditt första fullständiga prov.', icon: 'scroll', metric: 'fullExams', threshold: 1, xpReward: 100 },
  { code: 'full_exams_5', title: 'Provvan', description: 'Genomför fem fullständiga prov.', icon: 'scroll', metric: 'fullExams', threshold: 5, xpReward: 200 },
  { code: 'personal_best', title: 'Nytt personbästa', description: 'Slå ditt tidigare bästa HP-estimat.', icon: 'rocket', metric: 'personalBests', threshold: 1, xpReward: 25 },
  { code: 'target_reached', title: 'Målet nått', description: 'Nå ditt HP-mål.', icon: 'crown', metric: 'targetReached', threshold: 1, xpReward: 200 },
  { code: 'daily_challenge_1', title: 'Dagens hjälte', description: 'Klara en daglig utmaning.', icon: 'sun', metric: 'dailyChallenges', threshold: 1, xpReward: 10 },
  { code: 'daily_challenge_7', title: 'Utmaningsjägare', description: 'Klara sju dagliga utmaningar.', icon: 'sun', metric: 'dailyChallenges', threshold: 7, xpReward: 50 },
  { code: 'level_5', title: 'Nivå 5', description: 'Nå nivå 5.', icon: 'badge', metric: 'level', threshold: 5, xpReward: 0 },
  { code: 'level_10', title: 'Nivå 10', description: 'Nå nivå 10.', icon: 'badge', metric: 'level', threshold: 10, xpReward: 0 },
];

export function achievementByCode(code: string): AchievementDefinition | undefined {
  return ACHIEVEMENTS.find((a) => a.code === code);
}

/** Achievements som uppfylls av snapshot men ännu inte är upplåsta. */
export function evaluateAchievements(
  snapshot: ProgressSnapshot,
  unlocked: Iterable<string>,
  definitions: AchievementDefinition[] = ACHIEVEMENTS,
): AchievementDefinition[] {
  const have = new Set(unlocked);
  return definitions.filter((d) => !have.has(d.code) && snapshot[d.metric] >= d.threshold);
}

/** Framsteg (0–1) mot en achievement, för progressionsvyn. */
export function achievementProgress(def: AchievementDefinition, snapshot: ProgressSnapshot): number {
  return Math.min(1, snapshot[def.metric] / def.threshold);
}
