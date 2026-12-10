/**
 * Fördelningen av normerad poäng bland provdeltagarna på riktiga prov (UHR:s
 * normeringstabeller). Flera prov slås ihop viktat efter antal deltagare.
 */

export interface ExamDistribution {
  mean: number;
  sd: number;
  testTakers: number;
  /** Antal provdeltagare per normerad poäng. */
  rows: { normed: number; testTakers: number }[];
}

export interface PooledDistribution {
  mean: number;
  sd: number;
  testTakers: number;
  exams: number;
  /** Andel (%) per normerad poäng, stigande. Summerar till 100. */
  bins: { normed: number; share: number }[];
}

const key = (v: number) => Math.round(v * 100);

/** Slår ihop prov: andelar ur de sammanlagda antalen, medelvärde och sd för blandningen. */
export function poolDistributions(exams: ExamDistribution[]): PooledDistribution | null {
  const valid = exams.filter((e) => e.testTakers > 0 && e.rows.length > 0);
  if (!valid.length) return null;
  const counts = new Map<number, number>();
  for (const e of valid) for (const r of e.rows) counts.set(key(r.normed), (counts.get(key(r.normed)) ?? 0) + r.testTakers);
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  if (total <= 0) return null;
  const bins = [...counts.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([k, n]) => ({ normed: k / 100, share: (100 * n) / total }));
  const n = valid.reduce((a, e) => a + e.testTakers, 0);
  const mean = valid.reduce((a, e) => a + e.mean * e.testTakers, 0) / n;
  // Varians för en blandning: medel av (sd² + (medel − totalmedel)²).
  const variance = valid.reduce((a, e) => a + e.testTakers * (e.sd ** 2 + (e.mean - mean) ** 2), 0) / n;
  return { mean, sd: Math.sqrt(variance), testTakers: n, exams: valid.length, bins };
}

/**
 * Andel (%) av provdeltagarna med lägre normerad poäng än `score`. Deltagare med
 * exakt samma poäng räknas till hälften (mittrang).
 */
export function percentileBelow(bins: PooledDistribution['bins'], score: number): number {
  const s = key(score);
  let below = 0;
  for (const b of bins) {
    const k = key(b.normed);
    if (k < s) below += b.share;
    else if (k === s) below += b.share / 2;
  }
  return Math.min(100, Math.max(0, below));
}

/** Färgzon i fördelningen: mer än 1 sd under snittet, under, över, mer än 1 sd över. */
export type PopulationZone = 'low' | 'below' | 'above' | 'high';

export const POPULATION_ZONE_LABELS: Record<PopulationZone, string> = {
  low: 'Långt under snittet',
  below: 'Under snittet',
  above: 'Över snittet',
  high: 'Långt över snittet',
};

export function populationZone(score: number, mean: number, sd: number): PopulationZone {
  const z = (score - mean) / sd;
  if (z < -1) return 'low';
  if (z < 0) return 'below';
  if (z <= 1) return 'above';
  return 'high';
}

/** Normalfördelningens täthet. */
export function normalDensity(x: number, mean: number, sd: number): number {
  return Math.exp(-0.5 * ((x - mean) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));
}
