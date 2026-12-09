import { describe, expect, it } from 'vitest';
import { chanceLevel, xpForAnswer, xpForSession, XP_RULES_V1 } from './xp';
import { levelForXp, totalXpForLevel } from './levels';
import { computeStreak, milestonesReached } from './streak';
import { ACHIEVEMENTS, evaluateAchievements, type ProgressSnapshot } from './achievements';
import { addDays, daysBetween, localDateKey, weekStart } from './dates';
import { dailyGoalState, weeklyGoalState } from './goals';

describe('XP för svar', () => {
  const base = { section: 'XYZ' as const, timeSpentMs: 30000, isRepeat: false, answerXpToday: 0 };
  it('rätt svar ger mer än fel svar', () => {
    expect(xpForAnswer({ ...base, isCorrect: true }).amount).toBe(5);
    expect(xpForAnswer({ ...base, isCorrect: false }).amount).toBe(1);
  });
  it('snabbgissningar ger 0 XP', () => {
    const r = xpForAnswer({ ...base, isCorrect: true, timeSpentMs: 800 });
    expect(r).toEqual({ amount: 0, flags: ['rushed'] });
  });
  it('upprepade frågor och dagligt tak ger avtagande XP', () => {
    expect(xpForAnswer({ ...base, isCorrect: true, isRepeat: true }).amount).toBeLessThan(5);
    const capped = xpForAnswer({ ...base, isCorrect: true, answerXpToday: XP_RULES_V1.dailyAnswerSoftCap });
    expect(capped.amount).toBeLessThan(5);
    expect(capped.flags).toContain('over_cap');
  });
  it('ren gissning lönar sig inte: förväntad XP för gissning < för kunskap', () => {
    // Gissare: svarar på 1 s → 0 XP. Gissare som väntar: 25 % rätt.
    const guesser = 0.25 * xpForAnswer({ ...base, isCorrect: true }).amount + 0.75 * xpForAnswer({ ...base, isCorrect: false }).amount;
    const knower = 0.8 * 5 + 0.2 * 1;
    expect(knower).toBeGreaterThan(guesser * 2);
  });
});

describe('XP för pass', () => {
  it('kräver resultat över slumpnivå', () => {
    expect(xpForSession({ mode: 'quick', answered: 10, correct: 3, sections: Array(10).fill('XYZ') }).amount).toBe(0);
    expect(xpForSession({ mode: 'quick', answered: 10, correct: 7, sections: Array(10).fill('XYZ') }).amount).toBe(10);
  });
  it('helt prov ger stor bonus', () => {
    const r = xpForSession({ mode: 'full_exam', answered: 160, correct: 100, sections: Array(160).fill('XYZ') });
    expect(r.amount).toBe(5 + 80 + 150);
  });
  it('för korta pass ger ingen bonus', () => {
    expect(xpForSession({ mode: 'quick', answered: 3, correct: 3, sections: ['ORD', 'ORD', 'ORD'] }).amount).toBe(0);
  });
  it('slumpnivå tar hänsyn till antal alternativ', () => {
    expect(chanceLevel(['ORD', 'XYZ'])).toBeCloseTo((0.2 + 0.25) / 2);
  });
});

describe('nivåer', () => {
  it('nivå 1 vid 0 XP och växande krav', () => {
    expect(levelForXp(0).level).toBe(1);
    expect(totalXpForLevel(2)).toBe(50);
    for (let l = 2; l < 50; l++) {
      expect(totalXpForLevel(l + 1) - totalXpForLevel(l)).toBeGreaterThanOrEqual(totalXpForLevel(l) - totalXpForLevel(l - 1));
    }
  });
  it('räknar framsteg inom nivå', () => {
    const info = levelForXp(100);
    expect(info.level).toBe(2);
    expect(info.progress).toBeGreaterThan(0);
    expect(info.progress).toBeLessThan(1);
    expect(info.xpForNextLevel).toBe(totalXpForLevel(3) - 100);
  });
});

describe('streaks', () => {
  const days = (start: string, n: number) => Array.from({ length: n }, (_, i) => addDays(start, i));
  it('räknar sammanhängande dagar fram till idag', () => {
    const s = computeStreak({ activeDays: days('2026-12-01', 5), today: '2026-12-05' });
    expect(s).toMatchObject({ current: 5, activeToday: true, atRisk: false, nextMilestone: 7 });
  });
  it('streaken lever under dagen men är i fara', () => {
    const s = computeStreak({ activeDays: days('2026-12-01', 4), today: '2026-12-05' });
    expect(s).toMatchObject({ current: 4, activeToday: false, atRisk: true });
  });
  it('bryts efter en missad dag', () => {
    const s = computeStreak({ activeDays: days('2026-12-01', 3), today: '2026-12-05' });
    expect(s.current).toBe(0);
    expect(s.longest).toBe(3);
  });
  it('freeze överbryggar en dag utan att räknas', () => {
    const s = computeStreak({
      activeDays: ['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05'],
      frozenDays: ['2026-12-03'],
      today: '2026-12-05',
    });
    expect(s.current).toBe(4);
    expect(s.longest).toBe(4);
  });
  it('milstolpar', () => {
    expect(milestonesReached(6, 7)).toEqual([7]);
    expect(milestonesReached(2, 14)).toEqual([3, 7, 14]);
  });
});

describe('datum och tidszon', () => {
  it('lokalt datum beror på tidszon', () => {
    const d = new Date('2026-12-05T23:30:00Z');
    expect(localDateKey(d, 'UTC')).toBe('2026-12-05');
    expect(localDateKey(d, 'Europe/Stockholm')).toBe('2026-12-06');
  });
  it('datumaritmetik och veckostart', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-01', '2026-12-08')).toBe(7);
    expect(weekStart('2026-12-09')).toBe('2026-12-07'); // onsdag → måndag
    expect(weekStart('2026-12-13')).toBe('2026-12-07'); // söndag → måndag
  });
});

describe('mål', () => {
  it('dagligt och veckomål', () => {
    expect(dailyGoalState(7, 10)).toMatchObject({ completed: false, progress: 0.7 });
    expect(dailyGoalState(12, 10).progress).toBe(1);
    expect(weeklyGoalState(5).completed).toBe(true);
  });
});

describe('achievements', () => {
  const empty: ProgressSnapshot = {
    totalAnswers: 0, totalCorrect: 0, currentStreak: 0, longestStreak: 0, completedSessions: 0,
    fullExams: 0, perfectSectionSessions: 0, sectionsPracticed: 0, personalBests: 0,
    targetReached: 0, dailyChallenges: 0, level: 1,
  };
  it('låser upp nya men inte redan upplåsta', () => {
    const snap = { ...empty, totalAnswers: 120, longestStreak: 7 };
    const codes = evaluateAchievements(snap, ['first_answer']).map((a) => a.code);
    expect(codes).toEqual(expect.arrayContaining(['answers_100', 'streak_3', 'streak_7']));
    expect(codes).not.toContain('first_answer');
    expect(codes).not.toContain('answers_500');
  });
  it('har unika koder', () => {
    expect(new Set(ACHIEVEMENTS.map((a) => a.code)).size).toBe(ACHIEVEMENTS.length);
  });
});
