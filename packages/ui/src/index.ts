import { PALETTE as P } from '@hpq/brand';
import { resolveAppearance, type Appearance, type ResolvedAppearance } from './themes';

export * from './themes';

/**
 * Designtokens. Delas mellan webb (CSS-variabler) och mobil (StyleSheet).
 * Använd alltid semantiska namn i komponenter, aldrig PALETTE direkt.
 */
export interface ColorTokens {
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  textInverse: string;
  primary: string;
  primaryPressed: string;
  primarySoft: string;
  onPrimary: string;
  success: string;
  successSoft: string;
  successShadow: string;
  danger: string;
  dangerSoft: string;
  dangerShadow: string;
  xp: string;
  xpSoft: string;
  streak: string;
  streakSoft: string;
  verbal: string;
  verbalSoft: string;
  quant: string;
  quantSoft: string;
  focus: string;
  chartGrid: string;
}

export const lightColors: ColorTokens = {
  bg: P.gray50,
  bgElevated: P.gray0,
  surface: P.gray0,
  surfaceMuted: P.gray100,
  border: P.gray200,
  text: P.gray900,
  textMuted: P.gray500,
  textInverse: P.gray0,
  primary: P.indigo500,
  primaryPressed: P.indigo700,
  primarySoft: P.indigo50,
  onPrimary: P.gray0,
  success: P.mint500,
  successSoft: '#E7F8F1',
  successShadow: P.mint600,
  danger: P.rose500,
  dangerSoft: '#FFECEF',
  dangerShadow: P.rose600,
  xp: P.sun500,
  xpSoft: '#FFF6DB',
  streak: P.flame500,
  streakSoft: '#FFF0E5',
  verbal: P.sky500,
  verbalSoft: '#E6F6FE',
  quant: P.coral500,
  quantSoft: '#FFEFEA',
  focus: P.indigo400,
  chartGrid: P.gray200,
};

export const darkColors: ColorTokens = {
  bg: P.gray900,
  bgElevated: P.gray850,
  surface: P.gray850,
  surfaceMuted: P.gray800,
  border: P.gray700,
  text: '#F2F2FA',
  textMuted: P.gray400,
  textInverse: P.gray900,
  primary: P.indigo400,
  primaryPressed: P.indigo500,
  primarySoft: '#26224F',
  onPrimary: P.gray0,
  success: P.mint400,
  successSoft: '#123A2E',
  successShadow: P.mint600,
  danger: P.rose400,
  dangerSoft: '#3D1620',
  dangerShadow: P.rose600,
  xp: P.sun400,
  xpSoft: '#3A2E0C',
  streak: P.flame500,
  streakSoft: '#3D2312',
  verbal: P.sky400,
  verbalSoft: '#0F2E3D',
  quant: P.coral400,
  quantSoft: '#3D1F18',
  focus: P.indigo200,
  chartGrid: P.gray700,
};

export const radii = { sm: 8, md: 12, lg: 16, xl: 24, pill: 999 } as const;
export const spacing = { xxs: 2, xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32, xxxl: 48 } as const;
export const fontSizes = { xs: 12, sm: 14, md: 16, lg: 18, xl: 22, xxl: 28, display: 44 } as const;
export const fontWeights = { regular: '400', medium: '600', bold: '700', black: '800' } as const;
export const motion = { fast: 120, normal: 220, slow: 400, spring: { damping: 14, stiffness: 180 } } as const;
/** Höjd på "3D"-kanten under knappar och kort. */
export const pressDepth = 4;

export type ThemeMode = 'light' | 'dark';
export function colorsFor(mode: ThemeMode): ColorTokens {
  return mode === 'dark' ? darkColors : lightColors;
}

/** CSS-variabler för webben: `--c-primary` osv. */
export function cssVariables(colors: ColorTokens): string {
  return Object.entries(colors)
    .map(([k, v]) => `--c-${k.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${v};`)
    .join('\n');
}

export const sectionColor = (part: 'verbal' | 'quant', c: ColorTokens) =>
  part === 'verbal' ? c.verbal : c.quant;

/** Färger för användarens valda utseende (issue #7). Utan val: vanliga ljusa/mörka färger. */
export function colorsForAppearance(appearance: Appearance | null | undefined, systemMode: ThemeMode): ResolvedAppearance {
  return resolveAppearance(appearance, systemMode, { light: lightColors, dark: darkColors });
}
