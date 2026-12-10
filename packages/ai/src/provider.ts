import type { z } from 'zod';

/**
 * Leverantörsoberoende gränssnitt. Tjänsterna i packages/ai beror bara på detta,
 * så att Claude, OpenAI eller en mock kan bytas utan att tjänsterna ändras.
 *
 * KÖRS ENDAST SERVER-SIDE. API-nycklar får aldrig hamna i klientpaket.
 */
/** Bild som skickas med första användarmeddelandet (base64 utan data:-prefix). */
export interface AiImage {
  mediaType: 'image/png' | 'image/jpeg' | 'image/webp';
  data: string;
}

/** En tur i ett samtal efter det första meddelandet. */
export interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

export interface GenerateRequest<T> {
  /** Uppgiftstyp, används för loggning, kvoter och mock-svar. */
  task: string;
  system: string;
  /** Första användarmeddelandet (sammanhanget). */
  prompt: string;
  /** Bilder som hör till första meddelandet, t.ex. uppgiften som bild. */
  images?: AiImage[];
  /**
   * Fortsättning på samtalet efter första meddelandet. Turerna växlar och börjar
   * med assistenten; sista turen är användarens.
   */
  followUp?: ChatTurn[];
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

/** Leverantör med användarens egen nyckel. */
export interface KeyedAIProvider extends AIProvider {
  /**
   * Listar textmodeller som nyckeln når, nyast först. Fungerar också som
   * nyckelkontroll: en ogiltig nyckel ger AIError('invalid_key'). Kostar inga tokens.
   */
  listModels(): Promise<string[]>;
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
      | 'model_unavailable'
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
