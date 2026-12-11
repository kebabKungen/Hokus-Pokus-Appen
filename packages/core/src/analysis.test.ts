import { describe, expect, it } from 'vitest';
import { addDays } from '@hpq/gamification';
import type { SectionCode } from '@hpq/types';
import {
  analysisTargetDate,
  buildAnalysis,
  buildHeatmap,
  diminishingGain,
  errorAnalysis,
  forecastScore,
  studyScenarios,
  timeAnalysis,
  type AnalysisAnswer,
} from './analysis';

const today = '2026-12-10'; // torsdag
let n = 0;
const ans = (p: Partial<AnalysisAnswer> & { section?: SectionCode }): AnalysisAnswer => ({
  questionId: `q${n++}`,
  section: 'ORD',
  isCorrect: true,
  timeMs: 20000,
  date: today,
  selectedLabel: 'A',
  correctLabel: 'A',
  hasPassage: false,
  ...p,
});

describe('heatmap', () => {
  it('ger 8 måndagsveckor och andel rätt per delprov', () => {
    const h = buildHeatmap(
      [
        ans({ section: 'KVA', isCorrect: true }),
        ans({ section: 'KVA', isCorrect: false }),
        ans({ section: 'KVA', date: '2026-12-07' }),
        ans({ section: 'ORD', date: '2026-11-30' }),
        ans({ section: 'ORD', date: '2026-01-01' }), // utanför fönstret
      ],
      today,
    );
    expect(h.weeks).toHaveLength(8);
    expect(h.weeks[7]).toBe('2026-12-07');
    expect(h.weeks[0]).toBe('2026-10-19');
    const kva = h.rows.find((r) => r.section === 'KVA')!.cells[7]!;
    expect(kva).toMatchObject({ answers: 3, correct: 2 });
    expect(kva.accuracy).toBeCloseTo(2 / 3);
    const ord = h.rows.find((r) => r.section === 'ORD')!;
    expect(ord.cells[6]).toMatchObject({ answers: 1, correct: 1, accuracy: 1 });
    expect(ord.cells[0]!.accuracy).toBeNull();
    expect(h.rows).toHaveLength(8);
  });
});

describe('felanalys', () => {
  it('delar felsvar efter tid och hittar upprepade fel', () => {
    const e = errorAnalysis([
      ans({ questionId: 'x', isCorrect: false, timeMs: 2000 }),
      ans({ questionId: 'x', isCorrect: false, timeMs: 10000 }),
      ans({ questionId: 'x', isCorrect: true }),
      ans({ section: 'ORD', isCorrect: false, timeMs: 60000 }), // > 1,5 × 25 s
      ans({ section: 'LAS', isCorrect: true, hasPassage: true }),
      ans({ section: 'LAS', isCorrect: false, hasPassage: true, timeMs: 100000 }), // < 195 s
    ]);
    expect(e).toMatchObject({ wrong: 4, rushed: 1, slow: 1, other: 2, rushedLimitSec: 4 });
    expect(e.repeated).toEqual([{ questionId: 'x', section: 'ORD', wrong: 2, attempts: 3 }]);
    expect(e.passage).toEqual({ answers: 2, correct: 1, accuracy: 0.5 });
    expect(e.standalone.answers).toBe(4);
  });

  it('visar KVA/NOG-förväxlingar först vid minst 5 felsvar och 3 av samma par', () => {
    const wrongNog = (correctLabel: string, selectedLabel: string) =>
      ans({ section: 'NOG', isCorrect: false, correctLabel, selectedLabel });
    const four = [wrongNog('A', 'C'), wrongNog('A', 'C'), wrongNog('A', 'C'), wrongNog('B', 'E')];
    expect(errorAnalysis(four).confusions).toEqual([]);
    const five = [...four, wrongNog('D', 'C')];
    const c = errorAnalysis(five).confusions;
    expect(c).toHaveLength(1);
    expect(c[0]).toMatchObject({
      section: 'NOG',
      correctLabel: 'A',
      chosenLabel: 'C',
      correctMeaning: '(1) ensamt räcker',
      chosenMeaning: '(1) och (2) tillsammans',
      count: 3,
      share: 0.6,
    });
    // Andra delprov och okänt facit räknas inte.
    expect(errorAnalysis([...four, ans({ section: 'ORD', isCorrect: false, selectedLabel: 'B' })]).confusions).toEqual([]);
    expect(
      errorAnalysis([...four, wrongNog('A', 'C'), ans({ section: 'NOG', isCorrect: false, correctLabel: null })]).confusions[0]!.count,
    ).toBe(4);
  });
});

describe('tidsåtgång', () => {
  it('jämför med provets tid per fråga och sorterar långsammast först', () => {
    const t = timeAnalysis([
      ans({ section: 'ORD', timeMs: 50000, isCorrect: false }), // 2 × 25 s
      ans({ section: 'ORD', timeMs: 10000 }),
      ans({ section: 'KVA', timeMs: 30000 }), // 0,5 × 60 s
      ans({ section: 'KVA', timeMs: 10_000_000 }), // kapas till 5 × 60 s
    ]);
    expect(t.map((x) => x.section)).toEqual(['KVA', 'ORD']);
    const ord = t.find((x) => x.section === 'ORD')!;
    expect(ord).toMatchObject({ answers: 2, avgSec: 30, budgetSec: 25, ratio: 1.2, avgCorrectSec: 10, avgWrongSec: 50 });
    const kva = t.find((x) => x.section === 'KVA')!;
    expect(kva.avgSec).toBe(165);
    expect(kva.avgWrongSec).toBeNull();
  });
});

describe('prognos', () => {
  const series = (days: number, start: number, perDay: number) =>
    Array.from({ length: days }, (_, i) => ({ date: addDays(today, -(days - 1 - i)), total: start + perDay * i }));

  it('väljer profilens provdatum om det ligger i framtiden', () => {
    expect(analysisTargetDate('2027-04-10', today)).toEqual({ targetDate: '2027-04-10', targetSource: 'profile' });
    expect(analysisTargetDate('2026-10-01', today)).toEqual({ targetDate: '2027-03-10', targetSource: 'default' });
    expect(analysisTargetDate(null, today).targetSource).toBe('default');
  });

  it('förlänger en jämn trend', () => {
    const f = forecastScore(series(31, 0.8, 0.01), today, { targetDate: addDays(today, 30), targetSource: 'profile' });
    expect(f.status).toBe('ok');
    if (f.status !== 'ok') return;
    expect(f.current).toBeCloseTo(1.1);
    expect(f.predicted).toBeCloseTo(1.4, 2);
    expect(f.slopePer30d).toBeCloseTo(0.3, 2);
    expect(f.low).toBeLessThan(f.predicted);
    expect(f.high).toBeGreaterThan(f.predicted);
    expect(f.high - f.predicted).toBeGreaterThanOrEqual(0.05 - 1e-9);
  });

  it('begränsas till 0–2', () => {
    const f = forecastScore(series(31, 1.5, 0.05), today, { targetDate: addDays(today, 200), targetSource: 'default' });
    expect(f.status === 'ok' && f.predicted).toBe(2);
  });

  it('säger ifrån vid för lite data', () => {
    const t = { targetDate: addDays(today, 30), targetSource: 'default' as const };
    expect(forecastScore(series(4, 1, 0.01), today, t).status).toBe('insufficient');
    expect(forecastScore(series(10, 1, 0.01), today, t).status).toBe('insufficient'); // 9 dagar
    const old = series(31, 1, 0.01).map((p) => ({ ...p, date: addDays(p.date, -100) }));
    expect(forecastScore(old, today, t).status).toBe('insufficient');
  });
});

describe('studietakt', () => {
  it('avtagande effekt: takten halveras efter 0,3 poäng', () => {
    expect(diminishingGain(1, 0, 100)).toBe(1);
    expect(diminishingGain(1, 0.01, 0)).toBe(1);
    // Small h: nästan linjärt
    expect(diminishingGain(1, 0.01, 1)).toBeCloseTo(1.01, 3);
    // Mycket tid: tak 2,0
    expect(diminishingGain(1.9, 1, 1000)).toBe(2);
    // Den marginella takten vid +0,3 är hälften av starten.
    const k = 0.3 / Math.LN2;
    const h = (k / 0.01) * (Math.exp(0.3 / k) - 1);
    expect(diminishingGain(1, 0.01, h)).toBeCloseTo(1.3, 6);
  });

  it('räknar lutning mot tränad tid och ger tre scenarier', () => {
    const pts = Array.from({ length: 21 }, (_, i) => ({ date: addDays(today, -20 + i), total: 1 + 0.005 * i }));
    // 30 min per dag → 0,5 h per dag → 0,01 poäng per timme.
    const minutes = pts.map((p) => ({ date: p.date, minutes: 30 }));
    const plan = studyScenarios(pts, minutes, today, addDays(today, 60));
    expect(plan.status).toBe('ok');
    if (plan.status !== 'ok') return;
    expect(plan.gainPerHour).toBeCloseTo(0.01, 4);
    expect(plan.practicedHours).toBe(10);
    expect(plan.scenarios.map((s) => s.minutesPerDay)).toEqual([15, 30, 60]);
    expect(plan.scenarios.map((s) => s.hours)).toEqual([15, 30, 60]);
    const [a, b, c] = plan.scenarios.map((s) => s.predicted) as [number, number, number];
    expect(a).toBeGreaterThan(1.1);
    expect(b).toBeGreaterThan(a);
    expect(c).toBeGreaterThan(b);
    expect(c - 1.1).toBeLessThan(0.6); // avtagande: inte 0,6 linjärt
  });

  it('ingen ökning när estimatet inte stigit', () => {
    const pts = Array.from({ length: 21 }, (_, i) => ({ date: addDays(today, -20 + i), total: 1.2 - 0.002 * i }));
    const plan = studyScenarios(
      pts,
      pts.map((p) => ({ date: p.date, minutes: 30 })),
      today,
      addDays(today, 60),
    );
    expect(plan.status === 'ok' && plan.scenarios.every((s) => s.predicted === plan.current)).toBe(true);
  });

  it('kräver minst 3 timmar över 14 dagar', () => {
    const pts = Array.from({ length: 21 }, (_, i) => ({ date: addDays(today, -20 + i), total: 1 }));
    expect(studyScenarios(pts, [{ date: today, minutes: 60 }], today, addDays(today, 60)).status).toBe('insufficient');
    expect(
      studyScenarios(
        pts.slice(-5),
        pts.map((p) => ({ date: p.date, minutes: 120 })),
        today,
        addDays(today, 60),
      ).status,
    ).toBe('insufficient');
    expect(studyScenarios([], [], today, addDays(today, 60)).status).toBe('insufficient');
  });
});

describe('buildAnalysis', () => {
  it('ny användare: tomma värden utan fel', () => {
    const a = buildAnalysis({ answers: [], estimates: [], dailyMinutes: [], examDate: null, today });
    expect(a.answers).toBe(0);
    expect(a.time).toEqual([]);
    expect(a.errors.wrong).toBe(0);
    expect(a.forecast.status).toBe('insufficient');
    expect(a.studyPlan.status).toBe('insufficient');
    expect(a.heatmap.rows.every((r) => r.cells.every((c) => c.accuracy === null))).toBe(true);
  });
});
