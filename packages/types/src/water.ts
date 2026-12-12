/**
 * Vattenförbrukning (issue #16): en gemensam vattenpöl längst ner på varje sida som växer
 * med projektets totala tokenförbrukning. Siffran sätts i serverns miljö (PROJECT_TOKENS)
 * och uppdateras vid varje driftsättning.
 */
export interface ProjectUsage {
  /** Totalt antal tokens som gått åt i projektet, eller null om siffran inte är satt. */
  tokens: number | null;
  /** Datum (ÅÅÅÅ-MM-DD) då siffran senast uppdaterades. */
  updatedAt: string | null;
}

/** Pölens höjd: minst 24 px, sedan 1 px per miljon tokens, högst 4 000 px. */
export const PUDDLE_MIN_PX = 24;
export const PUDDLE_PX_PER_MILLION = 1;
export const PUDDLE_MAX_PX = 4000;

export function puddleHeight(tokens: number): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return PUDDLE_MIN_PX;
  return Math.round(Math.min(PUDDLE_MAX_PX, PUDDLE_MIN_PX + (tokens / 1_000_000) * PUDDLE_PX_PER_MILLION));
}

const nf = (digits: number) => new Intl.NumberFormat('sv-SE', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** "455 miljoner tokens", "1 miljard tokens", "1,2 miljarder tokens", "12 300 tokens". */
export function formatTokens(tokens: number): string {
  const unit = (value: string, one: string, many: string) => `${value} ${value === '1' ? one : many} tokens`;
  if (tokens >= 999_500_000) return unit(nf(1).format(tokens / 1e9), 'miljard', 'miljarder');
  if (tokens >= 1e6) return unit(nf(tokens >= 1e8 ? 0 : 1).format(tokens / 1e6), 'miljon', 'miljoner');
  return `${nf(0).format(tokens)} tokens`;
}

/** Läser PROJECT_TOKENS och PROJECT_TOKENS_UPDATED_AT. Ogiltiga värden ger null (ingen pöl visas). */
export function parseProjectUsage(rawTokens: string | undefined, rawUpdatedAt?: string): ProjectUsage {
  const t = (rawTokens ?? '').replace(/[\s_]/g, '');
  const tokens = /^\d{1,15}$/.test(t) ? Number(t) : null;
  const d = (rawUpdatedAt ?? '').trim();
  const updatedAt = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null;
  return { tokens, updatedAt: tokens === null ? null : updatedAt };
}

const MONTHS = ['jan', 'feb', 'mars', 'apr', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
/** "2026-12-12" → "12 dec 2026" (utan Intl, så att det blir lika i webben och i mobilen). */
export function formatUsageDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}

/* ---------- Livet i pölen (issue #16): botten, växter, djur och bubblor ---------- */

export type CreatureMotion = 'swim' | 'walk' | 'drift';

export interface SceneCreature {
  id: number;
  emoji: string;
  /** Simmar fram och tillbaka, går längs botten eller driver långsamt och pulserar. */
  motion: CreatureMotion;
  /** Avstånd från vattenytan till djurets överkant, px. */
  top: number;
  /** Storlek (teckenstorlek), px. */
  size: number;
  /** Sekunder för en tur fram och tillbaka. */
  duration: number;
  /** Var i turen djuret börjar, 0–1 (så att de inte simmar i takt). */
  phase: number;
}

export interface SceneDecor {
  id: number;
  kind: 'seaweed' | 'coral' | 'shell' | 'rock';
  /** Vänsterkant i procent av bredden. */
  x: number;
  /** Höjd, px (sjögräs) eller storlek (övrigt). */
  size: number;
}

export interface SceneBubble {
  id: number;
  x: number;
  size: number;
  duration: number;
  phase: number;
}

export interface PuddleScene {
  /** Höjden på sandbotten, px. */
  bottom: number;
  creatures: SceneCreature[];
  decor: SceneDecor[];
  bubbles: SceneBubble[];
}

export const SCENE_MAX_CREATURES = 30;
/** Grundare än så här: bara botten och bubblor, inga djur. */
export const SCENE_MIN_FISH_DEPTH = 60;

/** Liten deterministisk slumpgenerator (mulberry32), så att scenen ser likadan ut varje gång. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SURFACE = ['🐟', '🐠', '🐟', '🪼'];
const MIDDLE = ['🐡', '🐠', '🐢', '🐙', '🦑', '🐟'];
const FLOOR = ['🦀', '🦐'];

/** Scenen för en pöl med en viss höjd. Samma höjd ger alltid samma scen. */
export function puddleScene(height: number, maxCreatures = SCENE_MAX_CREATURES): PuddleScene {
  const h = Math.max(0, Math.round(height));
  const r = rng(16);
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(r() * xs.length)]!;
  const bottom = Math.max(10, Math.min(60, Math.round(h * 0.12)));
  const water = h - bottom;

  const decorCount = h < 40 ? 0 : Math.min(24, 3 + Math.floor(h / 80));
  const decor: SceneDecor[] = Array.from({ length: decorCount }, (_, i) => {
    const kind = (['seaweed', 'seaweed', 'coral', 'shell', 'rock'] as const)[Math.floor(r() * 5)]!;
    const slot = 100 / decorCount;
    const x = Math.round((i * slot + r() * slot * 0.7) * 10) / 10;
    const size = kind === 'seaweed' ? Math.round(Math.min(water * 0.5, 30 + r() * 60)) : Math.round(14 + r() * 10);
    return { id: i, kind, x: Math.min(95, x), size: Math.max(12, size) };
  });

  const count = h < SCENE_MIN_FISH_DEPTH ? 0 : Math.min(maxCreatures, Math.floor((h - 40) / 45));
  const creatures: SceneCreature[] = Array.from({ length: count }, (_, i) => {
    const onFloor = i % 4 === 3;
    if (onFloor) {
      const size = Math.round(18 + r() * 6);
      return {
        id: i,
        emoji: pick(FLOOR),
        motion: 'walk',
        top: Math.max(0, h - bottom - size + 4),
        size,
        duration: Math.round(30 + r() * 30),
        phase: r(),
      };
    }
    const size = Math.round(20 + r() * 14);
    const band = i % 3 === 0 ? 'surface' : 'middle';
    const lo = band === 'surface' ? 16 : water * 0.35;
    const hi = band === 'surface' ? Math.max(lo, water * 0.45) : Math.max(lo, water - size - 8);
    const emoji = pick(band === 'surface' ? SURFACE : MIDDLE);
    return {
      id: i,
      emoji,
      motion: emoji === '🪼' ? 'drift' : 'swim',
      top: Math.round(Math.min(water - size - 4, lo + r() * (hi - lo))),
      size,
      duration: Math.round((emoji === '🪼' ? 40 : 14) + r() * 16),
      phase: r(),
    };
  });

  const bubbleCount = h < 30 ? 0 : Math.min(12, 2 + Math.floor(h / 100));
  const bubbles: SceneBubble[] = Array.from({ length: bubbleCount }, (_, i) => ({
    id: i,
    x: Math.round(5 + r() * 90),
    size: Math.round(4 + r() * 6),
    duration: Math.round((4 + r() * 5) * 10) / 10,
    phase: r(),
  }));

  return { bottom, creatures, decor, bubbles };
}
