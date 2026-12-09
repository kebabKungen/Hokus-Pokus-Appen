import { addDays } from './dates';

export const STREAK_MILESTONES = [3, 7, 14, 30, 50, 100, 200, 365] as const;

/** Minsta antal besvarade frågor för att en dag ska räknas i streaken. */
export const STREAK_MIN_ANSWERS = 5;

export interface StreakInput {
  /** Dagar (YYYY-MM-DD, användarens tidszon) då streak-kravet uppfylldes. */
  activeDays: Iterable<string>;
  /** Dagar som räddats med streak freeze – bryter inte streaken men räknas inte. */
  frozenDays?: Iterable<string>;
  today: string;
}

export interface StreakState {
  current: number;
  longest: number;
  activeToday: boolean;
  /** Streaken lever men dagens krav är inte uppfyllt än. */
  atRisk: boolean;
  /** Nästa milstolpe och hur många dagar som återstår. */
  nextMilestone: number | null;
}

export function computeStreak(input: StreakInput): StreakState {
  const active = new Set(input.activeDays);
  const frozen = new Set(input.frozenDays ?? []);
  const activeToday = active.has(input.today);

  // Nuvarande streak: räkna bakåt från idag (eller igår om idag inte är klar).
  let cursor = activeToday ? input.today : addDays(input.today, -1);
  let current = 0;
  while (active.has(cursor) || frozen.has(cursor)) {
    if (active.has(cursor)) current++;
    cursor = addDays(cursor, -1);
  }

  // Längsta streak någonsin.
  const all = [...new Set([...active, ...frozen])].sort();
  let longest = 0;
  let run = 0;
  let prev: string | null = null;
  for (const day of all) {
    if (prev && addDays(prev, 1) === day) {
      if (active.has(day)) run++;
    } else {
      run = active.has(day) ? 1 : 0;
    }
    longest = Math.max(longest, run);
    prev = day;
  }

  return {
    current,
    longest: Math.max(longest, current),
    activeToday,
    atRisk: !activeToday && current > 0,
    nextMilestone: STREAK_MILESTONES.find((m) => m > current) ?? null,
  };
}

/** Milstolpar som passerades när streaken gick från `before` till `after`. */
export function milestonesReached(before: number, after: number): number[] {
  return STREAK_MILESTONES.filter((m) => m > before && m <= after);
}
