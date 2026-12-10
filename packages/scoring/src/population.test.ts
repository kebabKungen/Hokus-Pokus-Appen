import { describe, expect, it } from 'vitest';
import { percentileBelow, poolDistributions } from './population';

describe('fördelning bland provdeltagare', () => {
  const a = { mean: 0.5, sd: 0.4, testTakers: 100, rows: [{ normed: 0, testTakers: 50 }, { normed: 1, testTakers: 50 }] };
  const b = { mean: 1.5, sd: 0.4, testTakers: 300, rows: [{ normed: 1, testTakers: 150 }, { normed: 2, testTakers: 150 }] };

  it('slår ihop prov viktat efter antal deltagare', () => {
    const p = poolDistributions([a, b])!;
    expect(p.exams).toBe(2);
    expect(p.testTakers).toBe(400);
    expect(p.bins).toEqual([
      { normed: 0, share: 12.5 },
      { normed: 1, share: 50 },
      { normed: 2, share: 37.5 },
    ]);
    expect(p.mean).toBeCloseTo(1.25);
    // sqrt(0.16 + (100·0.5625 + 300·0.0625)/400) = sqrt(0.16 + 0.1875)
    expect(p.sd).toBeCloseTo(Math.sqrt(0.3475));
  });

  it('saknas data blir det null', () => {
    expect(poolDistributions([])).toBeNull();
    expect(poolDistributions([{ ...a, testTakers: 0 }])).toBeNull();
  });

  it('percentil med mittrang och utan avrundningsfel', () => {
    const { bins } = poolDistributions([a, b])!;
    expect(percentileBelow(bins, 0)).toBeCloseTo(6.25);
    expect(percentileBelow(bins, 1)).toBeCloseTo(37.5);
    expect(percentileBelow(bins, 1.05)).toBeCloseTo(62.5);
    expect(percentileBelow(bins, 2)).toBeCloseTo(81.25);
    expect(percentileBelow([{ normed: 0.7, share: 100 }], 0.7000000001)).toBe(50);
  });
});

describe('zoner', () => {
  it('delar in efter standardavvikelser från snittet', async () => {
    const { populationZone, normalDensity } = await import('./population');
    expect(populationZone(0.3, 0.8, 0.4)).toBe('low');
    expect(populationZone(0.7, 0.8, 0.4)).toBe('below');
    expect(populationZone(0.8, 0.8, 0.4)).toBe('above');
    expect(populationZone(1.3, 0.8, 0.4)).toBe('high');
    expect(normalDensity(0, 0, 1)).toBeCloseTo(0.3989, 4);
  });
});
