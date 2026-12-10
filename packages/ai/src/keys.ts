import type { AiProviderId } from "@hpq/types";

/** Nyckelformat per leverantör (kontrolleras innan nyckeln provas mot leverantören). */
export const AI_KEY_PATTERNS: Record<AiProviderId, RegExp> = {
  anthropic: /^sk-ant-[\w-]{10,}$/,
  openai: /^sk-(?!ant-)[\w-]{10,}$/,
  // AI Studio ger sedan maj 2026 nycklar som börjar med "AQ."; äldre nycklar börjar med "AIza".
  google: /^(?:AIza[\w-]{20,}|AQ\.[\w.-]{20,})$/,
};

/**
 * Förvald modell per leverantör, i den ordning de prövas mot listan som nyckeln
 * når. Finns ingen av dem väljs den första (nyaste) i listan. Användaren kan
 * alltid byta modell under Inställningar.
 */
const PREFERRED: Record<AiProviderId, RegExp[]> = {
  anthropic: [
    /^claude-opus-5-5$/,
    /^claude-sonnet-5-5$/,
    /^claude-opus/,
    /^claude-sonnet/,
  ],
  // Hoppa över de minsta modellerna som förval: de klarar högskoleprovets resonemang sämre.
  openai: [/^gpt-(?!.*(nano|mini|luna))/],
  // Flash finns på gratisnivån i AI Studio; flaggskeppen kräver ofta betald nivå.
  google: [
    /^gemini-[\d.]+-flash$/,
    /^gemini-.*flash(?!.*(lite|preview|exp))/,
    /^gemini-.*flash(?!.*lite)/,
    /^gemini-(?!.*(lite|nano|preview|exp))/,
    /^gemini-(?!.*(lite|nano))/,
  ],
};

export function pickDefaultModel(
  provider: AiProviderId,
  models: string[],
): string | null {
  for (const re of PREFERRED[provider]) {
    const hit = models.find((m) => re.test(m));
    if (hit) return hit;
  }
  return models[0] ?? null;
}
