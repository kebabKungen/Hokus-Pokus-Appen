import type { HpEstimate } from '@hpq/scoring';
import type { ScoreSummary } from './contracts';

/** Komprimerar ett fullständigt estimat till det som visas i klienterna. */
export function toScoreSummary(e: HpEstimate, delta30d: number | null): ScoreSummary {
  return {
    total: e.total.estimate,
    low: e.total.low,
    high: e.total.high,
    verbal: e.verbal.estimate,
    verbalLow: e.verbal.low,
    verbalHigh: e.verbal.high,
    quant: e.quant.estimate,
    quantLow: e.quant.low,
    quantHigh: e.quant.high,
    reliability: e.reliability,
    sufficient: e.sufficient,
    answersNeeded: e.answersNeeded,
    answers: e.answers,
    coverage: e.coverage,
    normSource: e.normSource,
    modelVersion: e.modelVersion,
    computedAt: e.computedAt,
    delta30d,
  };
}

/** Framsteg mot målet: andel av vägen från 0 till målet (0–1). */
export function progressToTarget(estimate: number, target: number): number {
  if (target <= 0) return 1;
  return Math.max(0, Math.min(1, estimate / target));
}
