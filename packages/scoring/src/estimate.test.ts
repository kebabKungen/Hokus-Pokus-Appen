import { describe, expect, it } from 'vitest';
import { HP2011, SECTIONS, SECTION_CODES, type SectionCode } from '@hpq/types';
import { estimateAt, estimateHp, type ScoringResponse } from './estimate';
import { SCORING_MODEL_V1 } from './config';
import { effectiveSlope, pCorrect } from './math';
import { normedContinuous, provisionalNormTable, type NormTable } from './norms';
import { createRng } from './rng';

const NOW = new Date('2026-12-01T12:00:00Z');
const cfg = { ...SCORING_MODEL_V1, draws: 800 };

function responses(
  section: SectionCode,
  correct: number,
  wrong: number,
  daysAgo = 1,
  idPrefix = 'q',
): ScoringResponse[] {
  const at = new Date(NOW.getTime() - daysAgo * 86400000).toISOString();
  const out: ScoringResponse[] = [];
  for (let i = 0; i < correct; i++)
    out.push({ questionId: `${idPrefix}-${section}-c${i}`, section, isCorrect: true, answeredAt: at, timeSpentMs: 40000 });
  for (let i = 0; i < wrong; i++)
    out.push({ questionId: `${idPrefix}-${section}-w${i}`, section, isCorrect: false, answeredAt: at, timeSpentMs: 40000 });
  return out;
}

function allSections(fracCorrect: number, perSection: number, daysAgo = 1, prefix = 'q') {
  return SECTION_CODES.flatMap((s) => {
    const c = Math.round(perSection * fracCorrect);
    return responses(s, c, perSection - c, daysAgo, prefix);
  });
}

describe('estimateHp – grundbeteende', () => {
  it('utan data: prior, brett intervall, begränsad tillförlitlighet', () => {
    const e = estimateHp({ responses: [], now: NOW, config: cfg });
    expect(e.sufficient).toBe(false);
    expect(e.answersNeeded).toBe(cfg.minAnswersForEstimate);
    expect(e.reliability).toBe('limited');
    expect(e.coverage).toBe(0);
    expect(e.total.high - e.total.low).toBeGreaterThan(0.5);
    expect(e.normSource).toBe('provisional');
  });

  it('är deterministiskt för samma indata', () => {
    const r = allSections(0.6, 10);
    const a = estimateHp({ responses: r, now: NOW, config: cfg });
    const b = estimateHp({ responses: r, now: NOW, config: cfg });
    expect(a).toEqual(b);
  });

  it('fler rätt ger högre estimat (monotonicitet)', () => {
    const levels = [0.3, 0.5, 0.7, 0.9].map(
      (f) => estimateHp({ responses: allSections(f, 20), now: NOW, config: cfg }).total.median,
    );
    for (let i = 1; i < levels.length; i++) expect(levels[i]!).toBeGreaterThan(levels[i - 1]!);
  });

  it('shrinkage: 5 av 5 rätt ger inte toppresultat', () => {
    const e = estimateHp({ responses: responses('XYZ', 5, 0), now: NOW, config: cfg });
    expect(e.total.estimate).toBeLessThan(1.5);
    expect(e.sufficient).toBe(false);
  });

  it('många rätt överallt ger nära maxpoäng, många fel nära botten', () => {
    const top = estimateHp({ responses: allSections(1, 40), now: NOW, config: cfg });
    const bottom = estimateHp({ responses: allSections(0.2, 40), now: NOW, config: cfg });
    expect(top.total.estimate).toBeGreaterThanOrEqual(1.8);
    expect(bottom.total.estimate).toBeLessThanOrEqual(0.3);
  });

  it('osäkerheten minskar med mer data', () => {
    const small = estimateHp({ responses: allSections(0.6, 5), now: NOW, config: cfg });
    const large = estimateHp({ responses: allSections(0.6, 60), now: NOW, config: cfg });
    expect(large.total.high - large.total.low).toBeLessThan(small.total.high - small.total.low);
  });

  it('otränade delprov ger lägre täckning och bredare intervall', () => {
    const verbalOnly = ['ORD', 'LAS', 'MEK', 'ELF'].flatMap((s) =>
      responses(s as SectionCode, 24, 16),
    );
    const everything = allSections(0.6, 40);
    const a = estimateHp({ responses: verbalOnly, now: NOW, config: cfg });
    const b = estimateHp({ responses: everything, now: NOW, config: cfg });
    expect(a.coverage).toBeLessThan(b.coverage);
    expect(a.quant.high - a.quant.low).toBeGreaterThan(b.quant.high - b.quant.low);
  });

  it('nyare svar väger tyngre än gamla (recency)', () => {
    const improving = [
      ...allSections(0.3, 20, 120, 'old'),
      ...allSections(0.8, 20, 1, 'new'),
    ];
    const declining = [
      ...allSections(0.8, 20, 120, 'old'),
      ...allSections(0.3, 20, 1, 'new'),
    ];
    const up = estimateHp({ responses: improving, now: NOW, config: cfg });
    const down = estimateHp({ responses: declining, now: NOW, config: cfg });
    expect(up.total.median).toBeGreaterThan(down.total.median + 0.2);
  });

  it('snabba gissningar väger mindre', () => {
    const at = NOW.toISOString();
    const rushedRight: ScoringResponse[] = Array.from({ length: 30 }, (_, i) => ({
      questionId: `r${i}`, section: 'KVA', isCorrect: true, answeredAt: at, timeSpentMs: 1000,
    }));
    const carefulRight = rushedRight.map((r) => ({ ...r, timeSpentMs: 40000 }));
    const a = estimateHp({ responses: rushedRight, now: NOW, config: cfg });
    const b = estimateHp({ responses: carefulRight, now: NOW, config: cfg });
    expect(a.sections.KVA.effectiveN).toBeLessThan(b.sections.KVA.effectiveN);
    expect(a.sections.KVA.thetaMean).toBeLessThan(b.sections.KVA.thetaMean);
  });

  it('styrka i ett delprov sprids delvis till övriga i samma del (hierarki)', () => {
    const e = estimateHp({ responses: responses('ORD', 38, 2), now: NOW, config: cfg });
    expect(e.sections.LAS.thetaMean).toBeGreaterThan(0.05);
    expect(e.sections.XYZ.thetaMean).toBeCloseTo(0, 1);
    expect(e.sections.ORD.thetaMean).toBeGreaterThan(e.sections.LAS.thetaMean);
  });

  it('intervallet innehåller estimatet och ligger inom skalan', () => {
    const e = estimateHp({ responses: allSections(0.55, 15), now: NOW, config: cfg });
    for (const s of [e.total, e.verbal, e.quant]) {
      expect(s.low).toBeLessThanOrEqual(s.estimate);
      expect(s.high).toBeGreaterThanOrEqual(s.estimate);
      expect(s.low).toBeGreaterThanOrEqual(0);
      expect(s.high).toBeLessThanOrEqual(2);
      expect(Math.round(s.estimate * 20)).toBeCloseTo(s.estimate * 20, 6);
    }
  });

  it('tillförlitligheten stiger med mycket och brett underlag', () => {
    const e = estimateHp({ responses: allSections(0.65, 60), now: NOW, config: cfg });
    expect(e.coverage).toBe(1);
    expect(e.reliability).toBe('moderate');
  });

  it('hög tillförlitlighet kräver officiella normtabeller', () => {
    const official = (part: 'verbal' | 'quant') => ({ ...provisionalNormTable(part), id: part, provisional: false });
    const e = estimateHp({
      responses: allSections(0.65, 60),
      now: NOW,
      config: cfg,
      normTables: [official('verbal'), official('quant')],
    });
    expect(e.reliability).toBe('high');
  });

  it('estimateAt ignorerar svar efter tidpunkten', () => {
    const r = [...allSections(0.3, 10, 40, 'old'), ...allSections(0.9, 10, 1, 'new')];
    const then = estimateAt({ responses: r, now: NOW, config: cfg }, new Date(NOW.getTime() - 30 * 86400000));
    expect(then.answers).toBe(80);
    const now = estimateHp({ responses: r, now: NOW, config: cfg });
    expect(now.total.median).toBeGreaterThan(then.total.median);
  });
});

describe('estimateHp – normtabeller', () => {
  function shiftedTable(part: 'verbal' | 'quant', shift: number): NormTable {
    const base = provisionalNormTable(part);
    return {
      ...base,
      id: `official-${part}-${shift}`,
      provisional: false,
      examId: 'exam-x',
      entries: base.entries.map((e) => ({
        ...e,
        normed: Math.min(2, Math.max(0, Math.round((e.normed + shift) * 20) / 20)),
      })),
    };
  }

  it('använder officiella tabeller när de finns', () => {
    const r = allSections(0.6, 20);
    const prov = estimateHp({ responses: r, now: NOW, config: cfg });
    const generous = estimateHp({
      responses: r,
      now: NOW,
      config: cfg,
      normTables: [shiftedTable('verbal', 0.3), shiftedTable('quant', 0.3)],
    });
    expect(generous.normSource).toBe('official');
    expect(generous.total.median).toBeGreaterThan(prov.total.median + 0.15);
  });
});

describe('estimateHp – simulering med känd förmåga', () => {
  /**
   * Syntetiska användare med känd förmåga θ svarar på frågor enligt modellens egen
   * svarsmodell (svårigheter dragna från referensfördelningen). Vi kontrollerar att
   * estimatet hamnar nära det "sanna" värdet och att 80 %-intervallet täcker det
   * sanna värdet i rimlig andel av fallen. Detta testar intern konsistens –
   * inte att modellen stämmer mot riktiga HP-resultat (se SCORING.md).
   */
  it('har låg bias och rimlig intervalltäckning', () => {
    const rng = createRng(42);
    const a = SCORING_MODEL_V1.defaultDiscrimination;
    const refA = effectiveSlope(a, SCORING_MODEL_V1.referenceDifficulty.sd);
    const table = provisionalNormTable('verbal');
    let covered = 0;
    let absErr = 0;
    const users = 24;
    for (let u = 0; u < users; u++) {
      const theta = -1.5 + (3 * u) / (users - 1);
      const res: ScoringResponse[] = [];
      for (const s of SECTION_CODES) {
        const c = 1 / SECTIONS[s].optionCount;
        for (let i = 0; i < 30; i++) {
          const b = SCORING_MODEL_V1.uncalibratedDifficulty.mean + gauss(rng) * SCORING_MODEL_V1.uncalibratedDifficulty.sd;
          const p = pCorrect(theta, b, a, c);
          res.push({ questionId: `u${u}-${s}-${i}`, section: s, isCorrect: rng() < p, answeredAt: NOW.toISOString(), timeSpentMs: 30000 });
        }
      }
      // Sant värde: förväntad råpoäng på referensprovet → normerad poäng.
      let rawV = 0;
      for (const s of ['ORD', 'LAS', 'MEK', 'ELF'] as const) {
        rawV += HP2011.itemsPerExam[s] * pCorrect(theta, SCORING_MODEL_V1.referenceDifficulty.mean, refA, 1 / SECTIONS[s].optionCount);
      }
      const trueVerbal = normedContinuous(table, rawV);
      const e = estimateHp({ responses: res, now: NOW, config: { ...cfg, provisionalNormSd: 0 } });
      absErr += Math.abs(e.verbal.median - trueVerbal);
      if (e.verbal.low - 0.05 <= trueVerbal && trueVerbal <= e.verbal.high + 0.05) covered++;
    }
    expect(absErr / users).toBeLessThan(0.15);
    expect(covered / users).toBeGreaterThanOrEqual(0.7);
  });
});

function gauss(rng: () => number) {
  let u = 0;
  while (u === 0) u = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * rng());
}
