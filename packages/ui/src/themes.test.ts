import { describe, expect, it } from 'vitest';
import {
  colorsForAppearance,
  contrast,
  darkColors,
  hexToHsv,
  hsvToHex,
  lightColors,
  THEME_PRESETS,
  themeItemCode,
  type Appearance,
  type Hsv,
} from './index';

function expectReadable(a: Appearance, mode: 'light' | 'dark' = 'light') {
  const { colors: c } = colorsForAppearance(a, mode);
  const label = JSON.stringify(a);
  // Utan egen bakgrund används standardytorna oförändrade (de testas i contrast.test.ts).
  const customBg = a.background ?? THEME_PRESETS.find((p) => p.id === a.preset)?.background;
  for (const surface of customBg ? [c.bg, c.surface, c.surfaceMuted] : [c.bg, c.surface]) {
    expect(contrast(c.text, surface), `${label} text`).toBeGreaterThanOrEqual(4.5);
    expect(contrast(c.textMuted, surface), `${label} textMuted`).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrast(c.onPrimary, c.primary), `${label} onPrimary`).toBeGreaterThanOrEqual(4.5);
  expect(contrast(c.primary, c.surface), `${label} primary/yta`).toBeGreaterThanOrEqual(3);
  expect(contrast(c.primary, c.bg), `${label} primary/bakgrund`).toBeGreaterThanOrEqual(3);
  for (const v of Object.values(c)) expect(v).toMatch(/^#[0-9A-Fa-f]{6}$/);
}

describe('HSV', () => {
  it('omvandlar åt båda hållen', () => {
    expect(hsvToHex({ h: 0, s: 100, v: 100 })).toBe('#FF0000');
    expect(hsvToHex({ h: 120, s: 100, v: 50 })).toBe('#008000');
    expect(hsvToHex({ h: 0, s: 0, v: 100 })).toBe('#FFFFFF');
    expect(hsvToHex({ h: 360, s: 150, v: -5 })).toBe('#000000');
    // HSV lagras i heltal, så tillbaka blir det högst några enheter ifrån per kanal.
    for (const hex of ['#3E7BFA', '#12B886', '#FF922B', '#7048E8']) {
      const back = hsvToHex(hexToHsv(hex));
      for (const i of [1, 3, 5])
        expect(Math.abs(parseInt(back.slice(i, i + 2), 16) - parseInt(hex.slice(i, i + 2), 16))).toBeLessThanOrEqual(3);
    }
  });
});

describe('teman', () => {
  it('utan val blir allt som förut', () => {
    expect(colorsForAppearance(null, 'light').colors).toEqual(lightColors);
    expect(colorsForAppearance({ preset: 'standard' }, 'dark').colors).toEqual(darkColors);
    expect(colorsForAppearance({ preset: 'finns-inte' }, 'dark').colors).toEqual(darkColors);
  });

  it.each(THEME_PRESETS.filter((p) => p.id !== 'standard').map((p) => [p.label, p.id] as const))('förvalet %s är läsbart', (_, id) => {
    expectReadable({ preset: id }, 'light');
    expectReadable({ preset: id }, 'dark');
  });

  it('AMOLED har helt svart bakgrund', () => {
    const r = colorsForAppearance({ preset: 'amoled' }, 'light');
    expect(r.colors.bg).toBe('#000000');
    expect(r.mode).toBe('dark');
    expect(r.colors.surface).not.toBe('#000000');
  });

  it('ljus eller mörk bakgrund avgör läget', () => {
    expect(colorsForAppearance({ preset: 'gron-svart' }, 'light').mode).toBe('dark');
    expect(colorsForAppearance({ preset: 'gron-vit' }, 'dark').mode).toBe('light');
    expect(colorsForAppearance({ preset: 'galax' }, 'light').backdrop).toContain('gradient');
    expect(colorsForAppearance({ preset: 'galax', background: { h: 0, s: 0, v: 100 } }, 'light').backdrop).toBeNull();
  });

  it('alla HSV-kombinationer ger läsbar text och synliga knappar', () => {
    const grid: Hsv[] = [];
    for (let h = 0; h < 360; h += 30) for (const s of [0, 35, 70, 100]) for (const v of [0, 25, 50, 75, 100]) grid.push({ h, s, v });
    for (const background of grid.filter((_, i) => i % 3 === 0)) {
      for (const primary of grid.filter((_, i) => i % 7 === 0)) expectReadable({ preset: 'standard', background, primary });
    }
    for (const primary of grid) {
      expectReadable({ preset: 'standard', primary }, 'light');
      expectReadable({ preset: 'standard', primary }, 'dark');
    }
  });
});

describe('butikens teman (issue #11)', () => {
  it('varje köpbart förval finns i butiken och tvärtom', async () => {
    const { SHOP_ITEMS } = await import('@hpq/gamification');
    const shopPresets = THEME_PRESETS.filter((p) => p.shop).map((p) => themeItemCode(p.id));
    const shopThemes = SHOP_ITEMS.filter((i) => i.slot === 'theme').map((i) => i.code);
    expect(shopPresets.sort()).toEqual(shopThemes.sort());
    for (const i of SHOP_ITEMS.filter((x) => x.slot === 'theme')) expect(themeItemCode(i.visual.presetId!)).toBe(i.code);
  });
});
