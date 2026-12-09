import type { z } from 'zod';

/**
 * Leverantörsoberoende gränssnitt. Tjänsterna i packages/ai beror bara på detta,
 * så att Claude, OpenAI eller en mock kan bytas utan att tjänsterna ändras.
 *
 * KÖRS ENDAST SERVER-SIDE. API-nycklar får aldrig hamna i klientpaket.
 */
export interface GenerateRequest<T> {
  /** Uppgiftstyp, används för loggning, kvoter och mock-svar. */
  task: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  maxTokens?: number;
  /** Pseudonymiserat användar-ID för kvoter (aldrig e-post/namn). */
  subject?: string;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface GenerateResult<T> {
  data: T;
  model: string;
  usage: TokenUsage;
  costUsd: number;
}

export interface AIProvider {
  readonly name: string;
  generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>>;
}

export class AIError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'invalid_output'
      | 'rate_limited'
      | 'budget_exceeded'
      | 'provider_error'
      | 'refused'
      | 'contradicts_answer_key'
      | 'invalid_key'
      | 'disabled',
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'AIError';
  }
}

/** Pris per miljon tokens (USD). Uppdateras när leverantörernas priser ändras. */
export const PRICING: Record<string, { input: number; output: number }> = {
  'claude-opus-5-5': { input: 4, output: 20 },
  'claude-sonnet-5-5': { input: 2, output: 10 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5 },
  mock: { input: 0, output: 0 },
};

export function estimateCost(model: string, usage: TokenUsage): number {
  const p = PRICING[model] ?? { input: 0, output: 0 };
  return (usage.inputTokens * p.input + usage.outputTokens * p.output) / 1_000_000;
}
