/**
 * Nivåkurva: total XP som krävs för att nå nivå n är round(base · (n−1)^exp).
 * Snabba första nivåer, sedan en jämn men avtagande takt.
 */
export interface LevelCurve {
  base: number;
  exponent: number;
  maxLevel: number;
}

export const LEVEL_CURVE: LevelCurve = { base: 50, exponent: 1.6, maxLevel: 100 };

export function totalXpForLevel(level: number, curve: LevelCurve = LEVEL_CURVE): number {
  if (level <= 1) return 0;
  return Math.round(curve.base * Math.pow(level - 1, curve.exponent));
}

export interface LevelInfo {
  level: number;
  xpTotal: number;
  xpIntoLevel: number;
  xpForNextLevel: number;
  /** 0–1 framsteg mot nästa nivå. */
  progress: number;
  isMax: boolean;
}

export function levelForXp(xpTotal: number, curve: LevelCurve = LEVEL_CURVE): LevelInfo {
  const xp = Math.max(0, Math.floor(xpTotal));
  let level = 1;
  while (level < curve.maxLevel && totalXpForLevel(level + 1, curve) <= xp) level++;
  const isMax = level >= curve.maxLevel;
  const start = totalXpForLevel(level, curve);
  const next = isMax ? start : totalXpForLevel(level + 1, curve);
  const span = Math.max(1, next - start);
  return {
    level,
    xpTotal: xp,
    xpIntoLevel: xp - start,
    xpForNextLevel: isMax ? 0 : next - xp,
    progress: isMax ? 1 : (xp - start) / span,
    isMax,
  };
}

/** Titlar per nivåintervall – ren presentation, kan bytas i brand-paketet. */
export function levelTitle(level: number): string {
  if (level >= 40) return 'Stormagiker';
  if (level >= 25) return 'Mästare';
  if (level >= 15) return 'Trollkarl';
  if (level >= 8) return 'Lärling';
  if (level >= 3) return 'Novis';
  return 'Nybörjare';
}
