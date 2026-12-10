import { describe, expect, it } from 'vitest';
import { HP2011 } from '@hpq/types';
import { gradeAnswer } from './grading';
import {
  adaptiveLevel,
  allocate,
  itemDifficulty,
  selectDailyChallenge,
  selectQuestions,
  selectQuestionsDetailed,
  type PoolItem,
} from './selection';
import { buildExamPlan, rawScores, timeLimitFor } from './exam';
import { summarizeBySection } from './summary';

function rng(seed = 1) {
  let a = seed;
  return () => {
    a = (a * 1664525 + 1013904223) % 4294967296;
    return a / 4294967296;
  };
}

describe('rättning', () => {
  const key = { questionId: 'q1', questionVersion: 1, correctOptionId: 'o2', source: 'official_key' as const };
  it('rätt, fel och obesvarat', () => {
    expect(gradeAnswer({ questionId: 'q1', questionVersion: 1, selectedOptionId: 'o2' }, key).isCorrect).toBe(true);
    expect(gradeAnswer({ questionId: 'q1', questionVersion: 1, selectedOptionId: 'o1' }, key).isCorrect).toBe(false);
    expect(gradeAnswer({ questionId: 'q1', questionVersion: 1, selectedOptionId: null }, key).isCorrect).toBe(false);
  });
  it('vägrar fel fråga eller fel version', () => {
    expect(() => gradeAnswer({ questionId: 'q2', questionVersion: 1, selectedOptionId: 'o2' }, key)).toThrow();
    expect(() => gradeAnswer({ questionId: 'q1', questionVersion: 2, selectedOptionId: 'o2' }, key)).toThrow(/Versionskonflikt/);
  });
});

describe('fördelning', () => {
  it('jämn fördelning summerar till count', () => {
    const a = allocate(['ORD', 'XYZ', 'KVA'], 10);
    expect(Object.values(a).reduce((x, y) => x + y, 0)).toBe(10);
  });
  it('vikter styr fördelningen', () => {
    const a = allocate(['ORD', 'XYZ'], 10, { ORD: 1, XYZ: 4 });
    expect(a).toEqual({ ORD: 2, XYZ: 8 });
  });
  it('nollvikter faller tillbaka på jämn fördelning', () => {
    expect(allocate(['ORD', 'XYZ'], 4, { ORD: 0, XYZ: 0 })).toEqual({ ORD: 2, XYZ: 2 });
  });
});

describe('urval', () => {
  const pool: PoolItem[] = [
    ...Array.from({ length: 10 }, (_, i) => ({ id: `ord${i}`, section: 'ORD' as const })),
    ...Array.from({ length: 6 }, (_, i) => ({ id: `las${i}`, section: 'LAS' as const, passageId: i < 3 ? 'pA' : 'pB', number: i })),
  ];
  const now = new Date('2026-12-01T00:00:00Z');

  it('väljer rätt antal från rätt delprov utan dubbletter', () => {
    const ids = selectQuestions({ pool, sections: ['ORD'], count: 5, history: [], now, rng: rng() });
    expect(ids).toHaveLength(5);
    expect(new Set(ids).size).toBe(5);
    expect(ids.every((id) => id.startsWith('ord'))).toBe(true);
  });

  it('föredrar osedda frågor framför nyligen besvarade', () => {
    const history = Array.from({ length: 8 }, (_, i) => ({ questionId: `ord${i}`, answeredAt: '2026-11-30T00:00:00Z', isCorrect: true }));
    const ids = selectQuestions({ pool, sections: ['ORD'], count: 2, history, now, rng: rng() });
    expect(ids.sort()).toEqual(['ord8', 'ord9']);
  });

  it('föredrar tidigare fel framför tidigare rätt', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({ questionId: `ord${i}`, answeredAt: '2026-10-01T00:00:00Z', isCorrect: i !== 4 }));
    const ids = selectQuestions({ pool, sections: ['ORD'], count: 1, history, now, rng: rng() });
    expect(ids).toEqual(['ord4']);
  });

  it('håller ihop frågor som delar passage', () => {
    const ids = selectQuestions({ pool, sections: ['LAS'], count: 3, history: [], now, rng: rng(7) });
    const passages = new Set(ids.map((id) => (Number(id.slice(3)) < 3 ? 'pA' : 'pB')));
    expect(passages.size).toBe(1);
  });

  it('återanvänder frågor när banken tar slut', () => {
    const history = pool.map((q) => ({ questionId: q.id, answeredAt: '2026-11-30T00:00:00Z', isCorrect: true }));
    const ids = selectQuestions({ pool, sections: ['ORD'], count: 3, history, now, rng: rng() });
    expect(ids).toHaveLength(3);
  });

  it('bland nyligen sedda väljs den som sågs längst bort först', () => {
    const history = Array.from({ length: 10 }, (_, i) => ({
      questionId: `ord${i}`,
      answeredAt: new Date(now.getTime() - (i + 1) * 3600000).toISOString(),
      isCorrect: true,
    }));
    const r = selectQuestionsDetailed({ pool, sections: ['ORD'], count: 3, history, now, rng: rng() });
    expect(r.ids.sort()).toEqual(['ord7', 'ord8', 'ord9']);
    expect(r.exhausted).toBe(true);
  });

  it('markerar inte banken som slut när det finns osedda frågor', () => {
    const history = [{ questionId: 'ord0', answeredAt: '2026-11-30T00:00:00Z', isCorrect: true }];
    expect(selectQuestionsDetailed({ pool, sections: ['ORD'], count: 3, history, now, rng: rng() }).exhausted).toBe(false);
  });

  it('fyller upp underskott från andra valda delprov', () => {
    const small: PoolItem[] = [
      { id: 'xyz0', section: 'XYZ' },
      ...Array.from({ length: 10 }, (_, i) => ({ id: `kva${i}`, section: 'KVA' as const })),
    ];
    const ids = selectQuestions({ pool: small, sections: ['XYZ', 'KVA'], count: 8, history: [], now, rng: rng() });
    expect(ids).toHaveLength(8);
    expect(ids).toContain('xyz0');
    expect(new Set(ids).size).toBe(8);
  });

  it('faller tillbaka på alla svårighetsgrader när vald grad saknas', () => {
    const graded: PoolItem[] = [
      { id: 'a', section: 'ORD', difficulty: 'easy' },
      { id: 'b', section: 'ORD', difficulty: 'easy' },
    ];
    expect(selectQuestions({ pool: graded, sections: ['ORD'], count: 2, history: [], now, rng: rng(), difficulty: 'hard' })).toHaveLength(2);
    expect(selectQuestions({ pool: graded, sections: ['ORD'], count: 1, history: [], now, rng: rng(), difficulty: 'easy' })).toHaveLength(1);
  });

  it('daglig utmaning är deterministisk per datum', () => {
    const hash = (s: string) => [...s].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
    const a = selectDailyChallenge(pool, '2026-12-01', 5, rng, hash);
    const b = selectDailyChallenge(pool, '2026-12-01', 5, rng, hash);
    const c = selectDailyChallenge(pool, '2026-12-02', 5, rng, hash);
    expect(a).toEqual(b);
    expect(a).not.toEqual(c);
    expect(a.every((id) => id.startsWith('ord'))).toBe(true);
  });
});

describe('helt prov', () => {
  it('bygger provpass i ordning med tidsgränser', () => {
    const qs = [
      { id: 'b', section: 'ORD' as const, pass: 1, number: 2 },
      { id: 'a', section: 'ORD' as const, pass: 1, number: 1 },
      { id: 'c', section: 'XYZ' as const, pass: 2, number: 1 },
    ];
    const plan = buildExamPlan(qs, { 1: 'verbal', 2: 'quant' }, HP2011);
    expect(plan.items.map((i) => i.questionId)).toEqual(['a', 'b', 'c']);
    expect(plan.passes).toHaveLength(2);
    expect(plan.timeLimitSec).toBe(2 * 55 * 60);
  });
  it('använder provets egen provpasstid (verbalt pass utan ELF)', () => {
    const qs = [
      { id: 'a', section: 'ORD' as const, pass: 2, number: 1 },
      { id: 'b', section: 'XYZ' as const, pass: 3, number: 1 },
    ];
    const plan = buildExamPlan(qs, { 2: 'verbal', 3: 'quant' }, HP2011, { 2: 33 });
    expect(plan.passes).toEqual([
      { pass: 2, part: 'verbal', minutes: 33 },
      { pass: 3, part: 'quant', minutes: 55 },
    ]);
    expect(plan.timeLimitSec).toBe((33 + 55) * 60);
  });
  it('råpoäng per del och tidsgräns för träning', () => {
    expect(rawScores([
      { section: 'ORD', isCorrect: true },
      { section: 'XYZ', isCorrect: true },
      { section: 'XYZ', isCorrect: false },
    ])).toEqual({ verbal: 1, quant: 1 });
    expect(timeLimitFor(['ORD', 'XYZ'], HP2011)).toBe(25 + 75);
  });
  it('sammanställning per delprov i standardordning', () => {
    expect(summarizeBySection([
      { section: 'XYZ', isCorrect: true },
      { section: 'ORD', isCorrect: false },
    ])).toEqual([
      { section: 'ORD', answered: 1, correct: 0 },
      { section: 'XYZ', answered: 1, correct: 1 },
    ]);
  });
});

describe('adaptiv svårighet (issue #9)', () => {
  // 21 ORD-frågor med kalibrerad svårighet -2,0 … 2,0 i steg om 0,2.
  const pool: PoolItem[] = Array.from({ length: 21 }, (_, i) => ({ id: `q${i}`, section: 'ORD' as const }));
  const itemB = new Map(pool.map((q, i) => [q.id, Math.round((-2 + i * 0.2) * 10) / 10]));
  const now = new Date('2026-12-01T00:00:00Z');
  const pick = (theta: number, level: 'easier' | 'normal' | 'harder', history: { questionId: string; answeredAt: string; isCorrect: boolean }[] = []) =>
    selectQuestions({ pool, sections: ['ORD'], count: 3, history, now, rng: rng(3), adaptive: { theta: { ORD: theta }, itemB, level: { ORD: level } } }).map(
      (id) => itemB.get(id)!,
    );
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('väljer frågor nära önskad svårighet', () => {
    // θ = 0,6, normal → önskat b = 0,0.
    expect(pick(0.6, 'normal').sort()).toEqual([-0.2, 0, 0.2]);
  });

  it('svårare när det går bra, lättare när det går tungt', () => {
    expect(mean(pick(0.5, 'harder'))).toBeGreaterThan(mean(pick(0.5, 'normal')));
    expect(mean(pick(0.5, 'easier'))).toBeLessThan(mean(pick(0.5, 'normal')));
    // Högre förmåga ger svårare frågor.
    expect(mean(pick(1.5, 'normal'))).toBeGreaterThan(mean(pick(-0.5, 'normal')));
  });

  it('osedda frågor går fortfarande före nyligen besvarade', () => {
    const history = ['q9', 'q10', 'q11'].map((questionId) => ({ questionId, answeredAt: '2026-11-30T00:00:00Z', isCorrect: true }));
    expect(pick(0.6, 'normal', history)).not.toContain(0);
  });

  it('utan nivådata för delprovet blir urvalet som förut', () => {
    const plain = selectQuestions({ pool, sections: ['ORD'], count: 5, history: [], now, rng: rng(9) });
    const adaptive = selectQuestions({
      pool,
      sections: ['ORD'],
      count: 5,
      history: [],
      now,
      rng: rng(9),
      adaptive: { theta: { XYZ: 1 }, itemB, level: {} },
    });
    expect(adaptive).toEqual(plain);
  });

  it('nivå från de senaste svaren', () => {
    expect(adaptiveLevel([true, true, true])).toBe('normal'); // för få svar
    expect(adaptiveLevel(Array(10).fill(true))).toBe('harder');
    expect(adaptiveLevel([...Array(5).fill(true), ...Array(5).fill(false)])).toBe('easier');
    expect(adaptiveLevel([...Array(7).fill(true), ...Array(3).fill(false)])).toBe('normal');
    // Bara de 20 senaste räknas.
    expect(adaptiveLevel([...Array(30).fill(false), ...Array(20).fill(true)])).toBe('harder');
  });

  it('svårighet: kalibrerad, annars etikett, annars provsnitt', () => {
    const b = new Map([['x', 1.7]]);
    expect(itemDifficulty({ id: 'x', section: 'ORD', difficulty: 'easy' }, b)).toBe(1.7);
    expect(itemDifficulty({ id: 'y', section: 'ORD', difficulty: 'hard' }, b)).toBe(1.3);
    expect(itemDifficulty({ id: 'z', section: 'ORD' }, b)).toBe(0.3);
  });
});
