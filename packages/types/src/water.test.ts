import { describe, expect, it } from 'vitest';
import {
  PUDDLE_MAX_PX,
  PUDDLE_MIN_PX,
  SCENE_MAX_CREATURES,
  formatTokens,
  formatUsageDate,
  parseProjectUsage,
  puddleHeight,
  puddleScene,
} from './water';

const sp = (s: string) => s.replace(/ /g, ' ');

describe('vattenpölen', () => {
  it('växer med 1 px per miljon tokens mellan min och max', () => {
    expect(puddleHeight(0)).toBe(PUDDLE_MIN_PX);
    expect(puddleHeight(-5)).toBe(PUDDLE_MIN_PX);
    expect(puddleHeight(Number.NaN)).toBe(PUDDLE_MIN_PX);
    expect(puddleHeight(455_238_075)).toBe(479);
    expect(puddleHeight(1e9)).toBe(1024);
    expect(puddleHeight(1e13)).toBe(PUDDLE_MAX_PX);
    expect(puddleHeight(2e8)).toBeGreaterThan(puddleHeight(1e8));
  });
  it('skriver tokens på svenska', () => {
    expect(sp(formatTokens(12_300))).toBe('12 300 tokens');
    expect(formatTokens(1_000_000)).toBe('1 miljon tokens');
    expect(formatTokens(2_500_000)).toBe('2,5 miljoner tokens');
    expect(formatTokens(455_238_075)).toBe('455 miljoner tokens');
    expect(formatTokens(1_000_000_000)).toBe('1 miljard tokens');
    expect(formatTokens(1_240_000_000)).toBe('1,2 miljarder tokens');
  });
  it('skriver datumet kort på svenska', () => {
    expect(formatUsageDate('2026-12-12')).toBe('12 dec 2026');
    expect(formatUsageDate('2027-03-01')).toBe('1 mars 2027');
  });
  it('läser miljövariablerna och avvisar ogiltiga värden', () => {
    expect(parseProjectUsage('455238075', '2026-12-12')).toEqual({ tokens: 455238075, updatedAt: '2026-12-12' });
    expect(parseProjectUsage(' 455_238_075 ')).toEqual({ tokens: 455238075, updatedAt: null });
    expect(parseProjectUsage('455238075', 'igår')).toEqual({ tokens: 455238075, updatedAt: null });
    expect(parseProjectUsage(undefined, '2026-12-12')).toEqual({ tokens: null, updatedAt: null });
    expect(parseProjectUsage('-1')).toEqual({ tokens: null, updatedAt: null });
    expect(parseProjectUsage('1e9')).toEqual({ tokens: null, updatedAt: null });
    expect(parseProjectUsage('')).toEqual({ tokens: null, updatedAt: null });
  });
});

describe('livet i pölen', () => {
  it('är deterministiskt', () => {
    expect(puddleScene(485)).toEqual(puddleScene(485));
  });
  it('en liten pöl har botten och bubblor men inga djur', () => {
    const s = puddleScene(PUDDLE_MIN_PX);
    expect(s.creatures).toHaveLength(0);
    expect(s.bottom).toBeGreaterThanOrEqual(10);
    expect(puddleScene(59).creatures).toHaveLength(0);
  });
  it('fler djur ju större pöl, men högst taket', () => {
    expect(puddleScene(485).creatures.length).toBe(9);
    expect(puddleScene(1000).creatures.length).toBeGreaterThan(puddleScene(485).creatures.length);
    expect(puddleScene(PUDDLE_MAX_PX).creatures.length).toBe(SCENE_MAX_CREATURES);
    expect(puddleScene(PUDDLE_MAX_PX, 14).creatures.length).toBe(14);
  });
  it('har fiskar, bottendjur och växter, och allt ligger i vattnet', () => {
    for (const h of [80, 200, 485, 1200, PUDDLE_MAX_PX]) {
      const s = puddleScene(h);
      for (const c of s.creatures) {
        expect(c.top).toBeGreaterThanOrEqual(0);
        expect(c.top + c.size).toBeLessThanOrEqual(h);
        if (c.motion !== 'walk') expect(c.top + c.size).toBeLessThanOrEqual(h - s.bottom);
        expect(c.phase).toBeGreaterThanOrEqual(0);
        expect(c.phase).toBeLessThan(1);
        expect(c.duration).toBeGreaterThan(0);
      }
      for (const d of s.decor) {
        expect(d.x).toBeGreaterThanOrEqual(0);
        expect(d.x).toBeLessThanOrEqual(95);
      }
    }
    const s = puddleScene(485);
    expect(s.creatures.some((c) => c.motion === 'walk')).toBe(true);
    expect(s.creatures.some((c) => c.motion === 'swim')).toBe(true);
    expect(s.decor.length).toBeGreaterThan(3);
    expect(s.bubbles.length).toBeGreaterThan(2);
  });
});
