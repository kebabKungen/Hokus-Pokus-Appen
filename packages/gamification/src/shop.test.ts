import { describe, expect, it } from 'vitest';
import { SECTION_CODES, type SectionCode } from '@hpq/types';
import {
  checkRequirement,
  COSMETIC_SLOTS,
  defaultItem,
  nextStreakStep,
  SHOP_ITEMS,
  SHOP_SLOTS,
  shopItem,
  streakBonus,
  streakMultiplier,
  type ShopFacts,
} from './shop';

const facts = (p: Partial<ShopFacts> = {}): ShopFacts => ({
  totalAnswers: 0,
  earnedXp: 0,
  longestStreak: 0,
  fullExams: 0,
  bestScore: null,
  percentile: null,
  sections: Object.fromEntries(SECTION_CODES.map((s) => [s, { answers: 0, correct: 0, expectedAccuracy: null }])) as ShopFacts['sections'],
  ...p,
});
const withSection = (s: SectionCode, v: { answers: number; correct: number; expectedAccuracy: number | null }) => {
  const f = facts();
  f.sections[s] = v;
  return f;
};

describe('streakbonus', () => {
  it('följer stegen i issuen', () => {
    expect([0, 1, 4, 5, 9, 10, 29, 30, 365].map(streakMultiplier)).toEqual([1, 1, 1, 1.2, 1.2, 1.5, 1.5, 2, 2]);
  });
  it('ger bonus bara utöver grund-XP', () => {
    expect(streakBonus(10, 1)).toBe(0);
    expect(streakBonus(10, 5)).toBe(2);
    expect(streakBonus(10, 10)).toBe(5);
    expect(streakBonus(10, 30)).toBe(10);
    expect(streakBonus(0, 30)).toBe(0);
  });
  it('visar nästa steg', () => {
    expect(nextStreakStep(0)).toEqual({ days: 5, multiplier: 1.2, daysLeft: 5 });
    expect(nextStreakStep(7)).toEqual({ days: 10, multiplier: 1.5, daysLeft: 3 });
    expect(nextStreakStep(12)).toEqual({ days: 30, multiplier: 2, daysLeft: 18 });
    expect(nextStreakStep(30)).toBeNull();
  });
});

describe('katalog', () => {
  it('har unika, giltiga koder och rimliga priser', () => {
    const codes = SHOP_ITEMS.map((i) => i.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const i of SHOP_ITEMS) {
      expect(i.code).toMatch(/^[a-z0-9-]{1,40}$/);
      expect(SHOP_SLOTS).toContain(i.slot);
      expect(i.price).toBeGreaterThanOrEqual(0);
      if (i.isDefault || i.rare) expect(i.price).toBe(0);
      else expect(i.price).toBeGreaterThan(0);
      if (i.rare) expect(i.requirement).toBeDefined();
    }
  });
  it('har ett gratis standardval för avatar, titel och emote', () => {
    expect(defaultItem('avatar')?.code).toBe('avatar-initial');
    expect(defaultItem('title')?.code).toBe('titel-hp-aspirant');
    expect(defaultItem('emote')?.code).toBe('emote-klapp');
    expect(defaultItem('frame')).toBeUndefined();
    expect(COSMETIC_SLOTS).not.toContain('theme');
  });
  it('innehåller sakerna från issuen', () => {
    for (const c of [
      'ram-brons',
      'ram-silver',
      'ram-guld',
      'ram-diamant',
      'ram-neon',
      'ram-lagerkrans',
      'ram-klubb-18',
      'titel-topp-1',
      'titel-legend',
      'titel-streak-365',
    ]) {
      expect(shopItem(c)).toBeDefined();
    }
    expect(SHOP_ITEMS.filter((i) => i.slot === 'theme')).toHaveLength(6);
    expect(shopItem('finns-inte')).toBeUndefined();
  });
});

describe('krav', () => {
  it('räknar framsteg', () => {
    const r = checkRequirement({ kind: 'answers', min: 1000 }, facts({ totalAnswers: 250 }));
    expect(r).toEqual({ met: false, progress: 0.25, text: '250 av 1 000 svar' });
    expect(checkRequirement({ kind: 'answers', min: 1000 }, facts({ totalAnswers: 1200 })).met).toBe(true);
    expect(checkRequirement(undefined, facts()).met).toBe(true);
  });
  it('kräver både träffsäkerhet och antal svar i delprovet', () => {
    const req = { kind: 'sectionSkill', section: 'KVA', accuracy: 0.8, minAnswers: 150 } as const;
    expect(checkRequirement(req, withSection('KVA', { answers: 100, correct: 90, expectedAccuracy: 0.9 })).met).toBe(false);
    expect(checkRequirement(req, withSection('KVA', { answers: 200, correct: 120, expectedAccuracy: 0.7 })).met).toBe(false);
    const ok = checkRequirement(req, withSection('KVA', { answers: 200, correct: 170, expectedAccuracy: 0.82 }));
    expect(ok.met).toBe(true);
    expect(ok.progress).toBe(1);
  });
  it('1.8+ Club och Topp 1 % jämförs med riktiga provresultat', () => {
    const club = shopItem('ram-klubb-18')!.requirement;
    expect(checkRequirement(club, facts()).text).toBe('Inget resultat ännu');
    expect(checkRequirement(club, facts({ bestScore: 1.75 })).met).toBe(false);
    expect(checkRequirement(club, facts({ bestScore: 1.8 })).met).toBe(true);
    const top = shopItem('titel-topp-1')!.requirement;
    expect(checkRequirement(top, facts({ percentile: null })).met).toBe(false);
    expect(checkRequirement(top, facts({ percentile: 98.9 })).met).toBe(false);
    expect(checkRequirement(top, facts({ percentile: 99.2 })).met).toBe(true);
  });
});
