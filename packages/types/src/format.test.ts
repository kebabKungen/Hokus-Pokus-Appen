import { describe, expect, it } from 'vitest';
import { formatClock, formatHp, formatHpDelta, formatPercent } from './format';
import { HP2011, itemsPerPart } from './exam-format';
import { SECTIONS, SECTION_CODES, SECTIONS_BY_PART } from './sections';

describe('format', () => {
  it('formaterar HP med decimalkomma', () => {
    expect(formatHp(1.25)).toBe('1,25');
    expect(formatHp(null)).toBe('–');
  });
  it('formaterar förändring med tecken', () => {
    expect(formatHpDelta(0.15)).toBe('+0,15');
    expect(formatHpDelta(-0.1)).toBe('−0,10');
    expect(formatHpDelta(0)).toBe('±0,00');
  });
  it('formaterar procent och klocka', () => {
    expect(formatPercent(0.756, 1)).toBe('75,6 %');
    expect(formatClock(65)).toBe('01:05');
  });
});

describe('provformat HP2011', () => {
  it('har 80 uppgifter per del', () => {
    expect(itemsPerPart(HP2011, 'verbal')).toBe(80);
    expect(itemsPerPart(HP2011, 'quant')).toBe(80);
  });
  it('itemsPerExam stämmer med provpassen', () => {
    for (const code of SECTION_CODES) {
      const fromPasses = HP2011.passes
        .flatMap((p) => p.sections)
        .filter((s) => s.section === code)
        .reduce((a, s) => a + s.items, 0);
      expect(HP2011.itemsPerExam[code]).toBe(fromPasses);
    }
  });
  it('riktvärden för tid ryms inom provpassets 55 minuter', () => {
    for (const pass of HP2011.passes) {
      const sec = pass.sections.reduce((a, s) => a + s.items * HP2011.secondsPerItem[s.section], 0);
      expect(sec).toBeLessThanOrEqual(pass.minutes * 60);
    }
  });
  it('delprov tillhör rätt del', () => {
    for (const code of SECTIONS_BY_PART.verbal) expect(SECTIONS[code].part).toBe('verbal');
    for (const code of SECTIONS_BY_PART.quant) expect(SECTIONS[code].part).toBe('quant');
  });
});
