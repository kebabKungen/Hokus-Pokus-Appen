import { describe, expect, it } from 'vitest';
import { darkColors, lightColors, type ColorTokens } from './index';

function lum(hex: string) {
  const n = parseInt(hex.slice(1), 16);
  const c = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
};

describe.each([['ljust', lightColors], ['mörkt', darkColors]] as [string, ColorTokens][])('kontrast i %s läge (WCAG AA)', (_, c) => {
  it('brödtext mot bakgrund ≥ 4.5', () => {
    expect(ratio(c.text, c.bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(c.text, c.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it('dämpad text ≥ 4.5 mot yta', () => {
    expect(ratio(c.textMuted, c.surface)).toBeGreaterThanOrEqual(4.5);
  });
  it('text på primärknapp ≥ 3 (stor fet text)', () => {
    expect(ratio(c.onPrimary, c.primary)).toBeGreaterThanOrEqual(3);
  });
});
