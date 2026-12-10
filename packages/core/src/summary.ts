import type { HpEstimate } from '@hpq/scoring';
import { SECTIONS, type SectionCode } from '@hpq/types';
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

/**
 * Kort text om hur passets frågor anpassats (issue #9), t.ex.
 * "Anpassat efter din nivå · svårare: ORD, LÄS · lättare: NOG". null när passet inte är adaptivt.
 */
export function adaptiveSummary(adaptive: Partial<Record<string, 'easier' | 'normal' | 'harder'>> | undefined): string | null {
  if (!adaptive || Object.keys(adaptive).length === 0) return null;
  const label = (code: string) => SECTIONS[code as SectionCode]?.label ?? code;
  const of = (l: 'easier' | 'harder') =>
    Object.entries(adaptive)
      .filter(([, v]) => v === l)
      .map(([k]) => label(k));
  const harder = of('harder');
  const easier = of('easier');
  return [
    'Anpassat efter din nivå',
    harder.length ? `svårare: ${harder.join(', ')}` : null,
    easier.length ? `lättare: ${easier.join(', ')}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}
