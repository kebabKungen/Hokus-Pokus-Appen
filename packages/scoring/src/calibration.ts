import { CURRENT_SCORING_MODEL, type ScoringModelConfig } from './config';
import { clamp, effectiveSlope, logit } from './math';
import type { ItemParameters } from './estimate';

export interface ItemStatistics {
  responses: number;
  correct: number;
  optionCount: number;
}

/**
 * Enkel empirisk skattning av en frågas svårighet från andel rätt, under
 * antagandet att de som svarat har förmåga θ ~ N(0, 1).
 *
 * Detta är INTE en full IRT-kalibrering – det är ett första steg som används
 * först när en fråga har tillräckligt många svar. Returnerar null annars.
 * (Vid personligt bruk kommer få frågor nå gränsen; officiella helprov och
 * deras normtabeller är då den viktigaste förankringen.)
 */
export function estimateItemDifficulty(
  stats: ItemStatistics,
  cfg: ScoringModelConfig = CURRENT_SCORING_MODEL,
): ItemParameters | null {
  if (stats.responses < cfg.minResponsesForCalibration) return null;
  const c = 1 / stats.optionCount;
  const a = cfg.defaultDiscrimination;
  const aPop = effectiveSlope(a, 1);
  // Laplace-utjämning och korrigering för gissning.
  const p = (stats.correct + 0.5) / (stats.responses + 1);
  const pAdj = clamp((p - c) / (1 - c), 0.02, 0.98);
  const b = -logit(pAdj) / aPop;
  const seP = Math.sqrt((p * (1 - p)) / stats.responses);
  const dbdp = 1 / ((1 - c) * aPop * pAdj * (1 - pAdj));
  return { b, bSd: Math.min(cfg.uncalibratedDifficulty.sd, Math.max(0.1, seP * dbdp)), a };
}
