import type { ColorTokens } from './index';

/**
 * Teman (issue #7): färdiga förval plus egen primärfärg och bakgrund på en HSV-skala.
 * Allt räknas fram här och delas av webb och mobil. Kontrasten justeras automatiskt så
 * att text och knappar alltid går att läsa (WCAG AA), oavsett vilka värden man väljer.
 */

/** Nyans 0–360, mättnad 0–100, ljushet (value) 0–100. */
export interface Hsv {
  h: number;
  s: number;
  v: number;
}

export interface Appearance {
  preset: string;
  /** Egen primärfärg; annars förvalets. */
  primary?: Hsv | null;
  /** Egen bakgrund; annars förvalets. */
  background?: Hsv | null;
}

export interface ThemePreset {
  id: string;
  label: string;
  /** Saknas för "standard", som följer ljust/mörkt läge. */
  background?: Hsv;
  primary?: Hsv;
  /** Extra bakgrund för webben (CSS), t.ex. stjärnhimmel. Mobilen använder bakgrundsfärgen. */
  backdrop?: string;
  /** Köps i butiken (issue #11). Koden i butiken är `tema-<id>`. */
  shop?: boolean;
}

const GALAX_BACKDROP = [
  'radial-gradient(1.5px 1.5px at 12% 18%, rgba(255,255,255,.9), transparent 60%)',
  'radial-gradient(1px 1px at 68% 12%, rgba(255,255,255,.8), transparent 60%)',
  'radial-gradient(1.5px 1.5px at 85% 42%, rgba(255,255,255,.7), transparent 60%)',
  'radial-gradient(1px 1px at 32% 64%, rgba(255,255,255,.8), transparent 60%)',
  'radial-gradient(1px 1px at 52% 88%, rgba(255,255,255,.6), transparent 60%)',
  'radial-gradient(1.5px 1.5px at 8% 82%, rgba(255,255,255,.7), transparent 60%)',
  'radial-gradient(60% 45% at 78% 22%, rgba(160,90,255,.28), transparent 70%)',
  'radial-gradient(55% 40% at 18% 75%, rgba(40,140,255,.22), transparent 70%)',
  'linear-gradient(160deg, #120B2E 0%, #0B1026 55%, #050713 100%)',
].join(', ');

export const THEME_PRESETS: readonly ThemePreset[] = [
  { id: 'standard', label: 'Standard' },
  { id: 'gron-vit', label: 'Grön-vit', background: { h: 140, s: 3, v: 99 }, primary: { h: 150, s: 85, v: 52 } },
  { id: 'gron-svart', label: 'Grön-svart', background: { h: 150, s: 25, v: 7 }, primary: { h: 145, s: 75, v: 82 } },
  // AMOLED: helt svart bakgrund, sparar batteri på OLED-skärmar.
  { id: 'amoled', label: 'AMOLED', background: { h: 0, s: 0, v: 0 }, primary: { h: 250, s: 55, v: 100 } },
  { id: 'barnsten', label: 'Bärnsten', background: { h: 38, s: 10, v: 99 }, primary: { h: 28, s: 95, v: 72 } },
  { id: 'galax', label: 'Galax', background: { h: 245, s: 60, v: 11 }, primary: { h: 275, s: 50, v: 98 }, backdrop: GALAX_BACKDROP },
  { id: 'hav', label: 'Hav', background: { h: 200, s: 6, v: 99 }, primary: { h: 200, s: 90, v: 62 } },
  { id: 'midnatt', label: 'Midnatt', background: { h: 220, s: 40, v: 10 }, primary: { h: 205, s: 65, v: 98 } },
  { id: 'solnedgang', label: 'Solnedgång', background: { h: 15, s: 35, v: 12 }, primary: { h: 22, s: 80, v: 98 } },
  { id: 'lavendel', label: 'Lavendel', background: { h: 265, s: 6, v: 99 }, primary: { h: 270, s: 60, v: 70 } },
  // Butikens teman (issue #11).
  { id: 'universitet', label: 'Universitet', background: { h: 40, s: 8, v: 97 }, primary: { h: 220, s: 70, v: 45 }, shop: true },
  { id: 'retro-terminal', label: 'Retro-terminal', background: { h: 120, s: 30, v: 5 }, primary: { h: 120, s: 90, v: 85 }, shop: true },
  { id: 'minimalistisk', label: 'Minimalistisk', background: { h: 0, s: 0, v: 100 }, primary: { h: 0, s: 0, v: 15 }, shop: true },
  { id: 'cyberpunk', label: 'Cyberpunk', background: { h: 280, s: 50, v: 9 }, primary: { h: 320, s: 85, v: 100 }, shop: true },
  { id: 'nattplugg', label: 'Nattplugg', background: { h: 230, s: 30, v: 14 }, primary: { h: 45, s: 70, v: 95 }, shop: true },
  { id: 'bibliotek', label: 'Bibliotek', background: { h: 30, s: 20, v: 94 }, primary: { h: 15, s: 65, v: 45 }, shop: true },
];

/** Butikskoden för ett köpbart tema. */
export const themeItemCode = (presetId: string) => `tema-${presetId}`;

export const presetById = (id: string | undefined | null): ThemePreset => THEME_PRESETS.find((p) => p.id === id) ?? THEME_PRESETS[0]!;

// ---------------------------------------------------------------------------
// Färgmatematik
// ---------------------------------------------------------------------------

const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

export function normalizeHsv(c: Hsv): Hsv {
  return { h: ((Math.round(c.h) % 360) + 360) % 360, s: clamp(Math.round(c.s), 0, 100), v: clamp(Math.round(c.v), 0, 100) };
}

export function hsvToHex(c: Hsv): string {
  const { h, s: s100, v: v100 } = normalizeHsv(c);
  const s = s100 / 100;
  const v = v100 / 100;
  const f = (n: number) => {
    const k = (n + h / 60) % 6;
    return v - v * s * Math.max(0, Math.min(k, 4 - k, 1));
  };
  return `#${[f(5), f(3), f(1)]
    .map((x) =>
      Math.round(x * 255)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

export function hexToHsv(hex: string): Hsv {
  const [r, g, b] = rgb(hex).map((x) => x / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  let h = 0;
  if (d) h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return normalizeHsv({ h: h * 60, s: max ? (d / max) * 100 : 0, v: max * 100 });
}

function rgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1, 7), 16);
  return [n >> 16, (n >> 8) & 255, n & 255];
}

/** Blanda två hex-färger: t = 0 ger a, t = 1 ger b. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return `#${x
    .map((v, i) =>
      Math.round(v + (y[i]! - v) * t)
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')
    .toUpperCase()}`;
}

export function luminance(hex: string): number {
  const c = rgb(hex).map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x! + 0.05) / (y! + 0.05);
}

const WHITE = '#FFFFFF';
const BLACK = '#000000';
const isDarkBackground = (bg: string) => contrast(WHITE, bg) > contrast(BLACK, bg);

/** Flytta färgen stegvis mot `toward` tills villkoret är uppfyllt (eller färgen nått målet). */
function nudge(color: string, toward: string, ok: (c: string) => boolean): string {
  for (let t = 0; t <= 1.0001; t += 0.04) {
    const c = mix(color, toward, Math.min(1, t));
    if (ok(c)) return c;
  }
  return toward;
}

// ---------------------------------------------------------------------------
// Bygg färgtokens
// ---------------------------------------------------------------------------

export interface ResolvedAppearance {
  colors: ColorTokens;
  mode: 'light' | 'dark';
  /** CSS-bakgrund för webben, eller null. */
  backdrop: string | null;
}

/**
 * Räknar fram färgtokens för ett utseende.
 * `systemMode` används bara när bakgrunden inte är vald (förvalet "standard").
 */
export function resolveAppearance(
  appearance: Appearance | null | undefined,
  systemMode: 'light' | 'dark',
  base: { light: ColorTokens; dark: ColorTokens },
): ResolvedAppearance {
  const preset = presetById(appearance?.preset);
  const bgHsv = appearance?.background ?? preset.background;
  const primaryHsv = appearance?.primary ?? preset.primary;
  const backdrop = !appearance?.background && preset.backdrop ? preset.backdrop : null;

  let bg = bgHsv ? hsvToHex(bgHsv) : null;
  const mode: 'light' | 'dark' = bg ? (isDarkBackground(bg) ? 'dark' : 'light') : systemMode;
  const c: ColorTokens = { ...(mode === 'dark' ? base.dark : base.light) };

  if (bg) {
    // Bakgrunden måste ge tydlig kontrast mot brödtexten; annars flyttas den mot svart/vitt.
    bg = nudge(bg, mode === 'dark' ? BLACK : WHITE, (x) => contrast(c.text, x) >= 7);
    c.bg = bg;
    if (mode === 'dark') {
      c.surface = mix(bg, WHITE, 0.07);
      c.bgElevated = c.surface;
      c.surfaceMuted = mix(bg, WHITE, 0.13);
      c.border = mix(bg, WHITE, 0.24);
    } else {
      c.surface = mix(bg, WHITE, 0.75);
      c.bgElevated = c.surface;
      c.surfaceMuted = mix(bg, BLACK, 0.05);
      c.border = mix(bg, BLACK, 0.14);
    }
    c.chartGrid = c.border;
    // Ytor och dämpad text kontrolleras igen mot de nya ytorna.
    for (const k of ['surface', 'surfaceMuted'] as const) {
      c[k] = nudge(c[k], mode === 'dark' ? BLACK : WHITE, (x) => contrast(c.text, x) >= 4.5);
    }
    c.bgElevated = c.surface;
    const worst = (fg: string) => Math.min(contrast(fg, c.surface), contrast(fg, c.bg), contrast(fg, c.surfaceMuted));
    c.textMuted = nudge(c.textMuted, c.text, (x) => worst(x) >= 4.5);
  }

  if (primaryHsv) {
    // Primärfärgen används till knappar och länkar: minst 3:1 mot ytor och bakgrund.
    let p = hsvToHex(primaryHsv);
    p = nudge(p, mode === 'dark' ? WHITE : BLACK, (x) => Math.min(contrast(x, c.surface), contrast(x, c.bg)) >= 3);
    c.primary = p;
    c.primaryPressed = mix(p, BLACK, mode === 'dark' ? 0.3 : 0.22);
    c.primarySoft = mix(p, c.surface, mode === 'dark' ? 0.78 : 0.88);
    c.focus = mode === 'dark' ? mix(p, WHITE, 0.25) : p;
  }
  // Text på primärknapp: vitt eller svart, det som syns bäst (för alla färger ≥ 4,5).
  if (bg || primaryHsv) {
    c.onPrimary = contrast(WHITE, c.primary) >= contrast(BLACK, c.primary) ? WHITE : BLACK;
  }
  return { colors: c, mode, backdrop };
}
