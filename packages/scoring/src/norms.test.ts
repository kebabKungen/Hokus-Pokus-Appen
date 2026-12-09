import { describe, expect, it } from 'vitest';
import { DEFAULT_EXAM_FORMAT, HP2011, type SectionCode } from '@hpq/types';
import {
  combineParts,
  isCompletePart,
  computeOfficialResult,
  lookupNormed,
  normedContinuous,
  provisionalNormTable,
  validateNormTable,
  type NormTable,
} from './norms';
import { estimateItemDifficulty } from './calibration';
import { roundToStep } from './math';

const official = (part: 'verbal' | 'quant'): NormTable => ({
  id: `t-${part}`,
  examId: 'e1',
  part,
  provisional: false,
  label: 'TEST-tabell',
  entries: [
    { rawMin: 0, rawMax: 20, normed: 0 },
    { rawMin: 21, rawMax: 40, normed: 0.5 },
    { rawMin: 41, rawMax: 60, normed: 1.0 },
    { rawMin: 61, rawMax: 75, normed: 1.5 },
    { rawMin: 76, rawMax: 80, normed: 2.0 },
  ],
});

describe('normtabeller', () => {
  it('provisorisk tabell är giltig, monoton och täcker 0–80', () => {
    const t = provisionalNormTable('verbal');
    expect(validateNormTable(t, 80)).toEqual({ ok: true, errors: [] });
    expect(lookupNormed(t, 0)).toBe(0);
    expect(lookupNormed(t, 80)).toBe(2);
    expect(t.provisional).toBe(true);
  });

  it('hittar luckor, överlapp och icke-monotonicitet', () => {
    const bad: NormTable = {
      ...official('verbal'),
      entries: [
        { rawMin: 0, rawMax: 10, normed: 0.2 },
        { rawMin: 12, rawMax: 50, normed: 0.1 },
        { rawMin: 50, rawMax: 80, normed: 1 },
      ],
    };
    const v = validateNormTable(bad, 80);
    expect(v.ok).toBe(false);
    expect(v.errors.join(' ')).toMatch(/Lucka/);
    expect(v.errors.join(' ')).toMatch(/Överlapp/);
    expect(v.errors.join(' ')).toMatch(/monoton/);
  });

  it('slår upp heltalig råpoäng och interpolerar kontinuerligt', () => {
    const t = official('verbal');
    expect(lookupNormed(t, 40)).toBe(0.5);
    expect(lookupNormed(t, 41)).toBe(1.0);
    const mid = normedContinuous(t, 40.5);
    expect(mid).toBeGreaterThan(0.5);
    expect(mid).toBeLessThan(1.0);
  });

  it('sammanvägt resultat avrundas till 0,05', () => {
    expect(combineParts(1.25, 1.4, HP2011)).toBe(1.35);
    expect(combineParts(1.0, 1.0, HP2011)).toBe(1.0);
    expect(roundToStep(1.324, 0.05)).toBe(1.3);
  });

  it('officiellt resultat kräver icke-provisoriska tabeller', () => {
    const r = computeOfficialResult(55, 66, { verbal: official('verbal'), quant: official('quant') }, HP2011);
    expect(r).toMatchObject({ normedVerbal: 1.0, normedQuant: 1.5, normedTotal: 1.25 });
    const p = computeOfficialResult(55, 66, { verbal: provisionalNormTable('verbal'), quant: null }, HP2011);
    expect(p.normedTotal).toBeNull();
    expect(p.normedVerbal).toBeNull();
  });
});

describe('empirisk svårighet', () => {
  it('kräver tillräckligt många svar', () => {
    expect(estimateItemDifficulty({ responses: 10, correct: 5, optionCount: 4 })).toBeNull();
  });
  it('svårare frågor får högre b', () => {
    const easy = estimateItemDifficulty({ responses: 200, correct: 180, optionCount: 4 })!;
    const hard = estimateItemDifficulty({ responses: 200, correct: 70, optionCount: 4 })!;
    expect(hard.b).toBeGreaterThan(easy.b);
    expect(hard.bSd).toBeGreaterThan(0);
  });
});

describe('isCompletePart', () => {
  const full = (sec: SectionCode, n: number) => Array.from({ length: n }, () => sec);
  const verbal = [...full('ORD', 20), ...full('LAS', 20), ...full('MEK', 20), ...full('ELF', 20)];
  const quant = [...full('XYZ', 24), ...full('KVA', 20), ...full('NOG', 12), ...full('DTK', 24)];
  it('helt prov är komplett i båda delarna', () => {
    expect(isCompletePart([...verbal, ...quant], 'verbal', DEFAULT_EXAM_FORMAT)).toBe(true);
    expect(isCompletePart([...verbal, ...quant], 'quant', DEFAULT_EXAM_FORMAT)).toBe(true);
  });
  it('prov utan ELF normeras inte verbalt, men kvantitativt', () => {
    const noElf = verbal.filter((s) => s !== 'ELF');
    expect(isCompletePart([...noElf, ...quant], 'verbal', DEFAULT_EXAM_FORMAT)).toBe(false);
    expect(isCompletePart([...noElf, ...quant], 'quant', DEFAULT_EXAM_FORMAT)).toBe(true);
  });
  it('en saknad uppgift räcker för att fälla', () => {
    expect(isCompletePart(quant.slice(1), 'quant', DEFAULT_EXAM_FORMAT)).toBe(false);
    expect(isCompletePart([], 'quant', DEFAULT_EXAM_FORMAT)).toBe(false);
  });
});
