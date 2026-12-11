import { describe, expect, it } from 'vitest';
import { ADMISSION_PROGRAMS, ADMISSION_PROGRAM_CODES, admissionChance, admissionOverview, findProgram, programTarget } from './admission';
import { targetScoreSchema } from './profile';

describe('antagningsgränser', () => {
  it('har 20 unika program med giltiga gränser', () => {
    expect(ADMISSION_PROGRAMS).toHaveLength(20);
    expect(new Set(ADMISSION_PROGRAM_CODES).size).toBe(20);
    for (const p of ADMISSION_PROGRAMS) {
      expect(p.code).toMatch(/^[A-Z]{2,4}-[A-Z0-9]{4,6}$/);
      expect(p.hpCutoff).toBeGreaterThan(0);
      expect(p.hpCutoff).toBeLessThanOrEqual(2);
      expect(p.admittedViaHp).toBeGreaterThan(0);
      expect(/[­]/.test(p.name + p.university)).toBe(false);
    }
  });
  it('målet är gränsen + 0,20, högst 2,00 och ett giltigt mål', () => {
    expect(programTarget(findProgram('SU-29154')!)).toBe(1.6);
    expect(programTarget(findProgram('LU-80510')!)).toBe(2);
    expect(programTarget(findProgram('SU-41041')!)).toBe(1.2);
    for (const p of ADMISSION_PROGRAMS) expect(targetScoreSchema.safeParse(programTarget(p)).success).toBe(true);
  });
  it('bedömer chansen mot gränsen', () => {
    const p = findProgram('UU-P2800')!; // 1,50
    expect(admissionChance(1.7, p)).toBe('margin');
    expect(admissionChance(1.69, p)).toBe('in');
    expect(admissionChance(1.5, p)).toBe('in');
    expect(admissionChance(1.35, p)).toBe('close');
    expect(admissionChance(1.34, p)).toBe('out');
  });
  it('hittar inte okända koder', () => {
    expect(findProgram('XX-0000')).toBeNull();
    expect(findProgram(null)).toBeNull();
  });
  it('sorterar översikten med högst gräns först', () => {
    const o = admissionOverview(1.5);
    expect(o[0]!.program.code).toBe('LU-80510');
    expect(o.at(-1)!.program.code).toBe('SU-41041');
    expect(admissionOverview(null).every((x) => x.chance === null)).toBe(true);
  });
});
