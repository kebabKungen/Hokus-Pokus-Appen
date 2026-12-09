export const sigmoid = (x: number): number => 1 / (1 + Math.exp(-x));

export function logit(p: number): number {
  return Math.log(p / (1 - p));
}

export function clamp(x: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, x));
}

/** Avrundar till närmaste steg (t.ex. 0,05). Halva steg avrundas uppåt. */
export function roundToStep(x: number, step: number): number {
  const r = Math.floor(x / step + 0.5 + 1e-9) * step;
  return Math.round(r * 100) / 100;
}

/**
 * Effektiv lutning när svårigheten b är osäker, b ~ N(mu, s²):
 *   E[σ(a(θ−b))] ≈ σ(a(θ−mu) / sqrt(1 + π a² s² / 8))
 * (probit-approximationen av logistisk-normal-faltningen).
 */
export function effectiveSlope(a: number, bSd: number): number {
  return a / Math.sqrt(1 + (Math.PI * a * a * bSd * bSd) / 8);
}

/** Sannolikhet för rätt svar med känd gissningsparameter c (= 1/antal alternativ). */
export function pCorrect(theta: number, b: number, a: number, c: number): number {
  return c + (1 - c) * sigmoid(a * (theta - b));
}

export function quantile(sorted: number[], q: number): number {
  if (sorted.length === 0) return NaN;
  const pos = (sorted.length - 1) * q;
  const lo = Math.floor(pos);
  const hi = Math.ceil(pos);
  const vlo = sorted[lo]!;
  const vhi = sorted[hi]!;
  return vlo + (vhi - vlo) * (pos - lo);
}

export function normalPdf(x: number, mean: number, sd: number): number {
  const z = (x - mean) / sd;
  return Math.exp(-0.5 * z * z) / (sd * Math.sqrt(2 * Math.PI));
}
