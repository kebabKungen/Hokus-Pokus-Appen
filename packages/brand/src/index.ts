/**
 * Varumärke på ett ställe. Byt namn, färger, maskot och tonläge här –
 * resten av koden läser härifrån.
 */
export const BRAND = {
  appName: 'HP Quest',
  shortName: 'HP Quest',
  tagline: 'Gör högskoleprovet till ett äventyr',
  mascotName: 'Pokus',
  /** Används för deep links och bundle-id (ändras även i apps/mobile/app.json). */
  slug: 'hp-quest',
  scheme: 'hpquest',
  bundleId: 'se.hpquest.app',
} as const;

/** Grundpalett. Semantiska färger (ljust/mörkt läge) definieras i @hpq/ui. */
export const PALETTE = {
  indigo50: '#EEF0FF',
  indigo100: '#DCE0FF',
  indigo200: '#B9C0FF',
  indigo400: '#7C7CF8',
  indigo500: '#6155F5',
  indigo600: '#4F3FE0',
  indigo700: '#3F2FB8',
  indigo900: '#1E1656',
  violet500: '#9B5CF6',
  sun300: '#FFD45C',
  sun400: '#FFC21A',
  sun500: '#F5A400',
  flame500: '#FF7A1A',
  flame600: '#E85D00',
  mint400: '#34D399',
  mint500: '#10B981',
  mint600: '#059669',
  rose400: '#FB7185',
  rose500: '#F43F5E',
  rose600: '#E11D48',
  sky400: '#38BDF8',
  sky500: '#0EA5E9',
  coral400: '#FF8A65',
  coral500: '#FF6B4A',
  gray0: '#FFFFFF',
  gray50: '#F7F7FB',
  gray100: '#EEEEF5',
  gray200: '#DEDEEA',
  gray300: '#C4C4D4',
  gray400: '#9A9AB0',
  gray500: '#6E6E86',
  gray600: '#4E4E66',
  gray700: '#33334A',
  gray800: '#202033',
  gray850: '#181828',
  gray900: '#11111C',
} as const;

export type MascotMood = 'happy' | 'celebrate' | 'encourage' | 'sleepy' | 'thinking';

/**
 * Maskoten "Pokus": en rund stjärna med trollkarlshatt. Ritas som SVG-vägar
 * (viewBox 0 0 120 120) så att samma data kan renderas på webb (svg) och
 * mobil (react-native-svg).
 */
export interface MascotShape {
  d: string;
  fill: string;
  stroke?: string;
  strokeWidth?: number;
}

const STAR =
  'M60 22 C64 22 66 26 68 31 L73 43 C74 46 76 47 79 47.5 L92 49 C99 50 101 55 96 60 L86 69 C84 71 83 73 83.5 76 L86 89 C87.5 96 83 99 77 95.5 L66 89 C63 87.5 57 87.5 54 89 L43 95.5 C37 99 32.5 96 34 89 L36.5 76 C37 73 36 71 34 69 L24 60 C19 55 21 50 28 49 L41 47.5 C44 47 46 46 47 43 L52 31 C54 26 56 22 60 22 Z';
const HAT = 'M44 30 L62 2 L80 30 C72 34 52 34 44 30 Z';
const HAT_BAND = 'M45 29 C53 33 71 33 79 29 L80 33 C71 37 53 37 44 33 Z';
const HAT_STAR = 'M64 12 L65.5 15.5 L69 16 L66.3 18.3 L67 22 L64 20 L61 22 L61.7 18.3 L59 16 L62.5 15.5 Z';
const CHEEK_L = 'M40 68 a4 3 0 1 0 8 0 a4 3 0 1 0 -8 0 Z';
const CHEEK_R = 'M72 68 a4 3 0 1 0 8 0 a4 3 0 1 0 -8 0 Z';

const EYES: Record<MascotMood, string> = {
  happy: 'M48 58 a4 5 0 1 0 8 0 a4 5 0 1 0 -8 0 Z M64 58 a4 5 0 1 0 8 0 a4 5 0 1 0 -8 0 Z',
  celebrate: 'M47 59 Q52 52 57 59 L55 60 Q52 56 49 60 Z M63 59 Q68 52 73 59 L71 60 Q68 56 65 60 Z',
  encourage: 'M48 58 a4 5 0 1 0 8 0 a4 5 0 1 0 -8 0 Z M64 57 Q68 53 72 57 L71 59 Q68 56 65 59 Z',
  sleepy: 'M47 59 Q52 62 57 59 L57 61 Q52 64 47 61 Z M63 59 Q68 62 73 59 L73 61 Q68 64 63 61 Z',
  thinking: 'M48 58 a4 5 0 1 0 8 0 a4 5 0 1 0 -8 0 Z M65 59 a3.5 3 0 1 0 7 0 a3.5 3 0 1 0 -7 0 Z',
};
const MOUTH: Record<MascotMood, string> = {
  happy: 'M53 68 Q60 75 67 68 Q60 72 53 68 Z',
  celebrate: 'M51 66 Q60 80 69 66 Q60 70 51 66 Z',
  encourage: 'M54 69 Q60 73 66 69 Q60 71 54 69 Z',
  sleepy: 'M57 70 a3 2 0 1 0 6 0 a3 2 0 1 0 -6 0 Z',
  thinking: 'M55 71 Q61 68 66 70 L66 71.5 Q61 70 55 72.5 Z',
};

export function mascotShapes(mood: MascotMood = 'happy'): MascotShape[] {
  return [
    { d: STAR, fill: PALETTE.sun400, stroke: PALETTE.sun500, strokeWidth: 2 },
    { d: HAT, fill: PALETTE.indigo500 },
    { d: HAT_BAND, fill: PALETTE.indigo700 },
    { d: HAT_STAR, fill: PALETTE.sun300 },
    { d: CHEEK_L, fill: PALETTE.coral400 },
    { d: CHEEK_R, fill: PALETTE.coral400 },
    { d: EYES[mood], fill: PALETTE.indigo900 },
    { d: MOUTH[mood], fill: PALETTE.indigo900 },
  ];
}

/** Repliker för maskoten. */
export const MASCOT_LINES = {
  welcome: ['Hej! Redo för dagens träning?', 'Kul att se dig igen!', 'Dags att trolla fram några poäng?'],
  correct: ['Snyggt!', 'Precis rätt!', 'Magiskt!', 'Klockrent!', 'Där satt den!'],
  wrong: ['Nästan! Kolla rätt svar.', 'Det här lär vi oss av.', 'Ingen fara – nästa sitter.'],
  streakRisk: ['Din streak väntar på dig idag!', 'Några frågor räddar din streak.'],
  goalDone: ['Dagens mål är klart!', 'Du är på gång!'],
} as const;

export function pickLine(lines: readonly string[], seed: number): string {
  return lines[Math.abs(Math.floor(seed)) % lines.length]!;
}
