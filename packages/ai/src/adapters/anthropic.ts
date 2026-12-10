import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { AIError, estimateCost, type GenerateRequest, type GenerateResult, type KeyedAIProvider } from '../provider';

export interface AnthropicProviderOptions {
  /** Läses normalt från ANTHROPIC_API_KEY på servern. */
  apiKey?: string;
  model?: string;
  effort?: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
}

/**
 * Claude-adapter (fas 3). Använder strukturerade svar (output_config.format) så
 * att svaret alltid följer Zod-schemat, och server-side fallback vid avböjanden. Får endast instansieras på servern.
 */
export class AnthropicProvider implements KeyedAIProvider {
  readonly name = 'anthropic';
  private readonly client: Anthropic;
  private readonly model: string;
  private readonly effort: AnthropicProviderOptions['effort'];

  constructor(opts: AnthropicProviderOptions = {}) {
    if (typeof window !== 'undefined') {
      throw new Error('AnthropicProvider får inte användas i webbläsaren');
    }
    this.client = opts.apiKey ? new Anthropic({ apiKey: opts.apiKey }) : new Anthropic();
    this.model = opts.model ?? 'claude-opus-5-5';
    this.effort = opts.effort ?? 'medium';
  }

  /** Listar Claude-modeller som nyckeln når, nyast först (kostar inga tokens). */
  async listModels(): Promise<string[]> {
    try {
      const ids: string[] = [];
      for await (const m of this.client.models.list({ limit: 100 })) {
        if (m.id.startsWith('claude-')) ids.push(m.id);
        if (ids.length >= 100) break;
      }
      return ids;
    } catch (err) {
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new AIError('API-nyckeln godtas inte av Anthropic', 'invalid_key');
      }
      throw new AIError('Kunde inte kontrollera nyckeln just nu', 'provider_error', true);
    }
  }

  async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
    try {
      const response = await this.client.beta.messages.parse({
        model: this.model,
        // Om modellen avböjer (säkerhetsklassificerare) körs samma förfrågan
        // automatiskt på en reservmodell som API:t väljer.
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        max_tokens: req.maxTokens ?? 16000,
        system: [{ type: 'text', text: req.system, cache_control: { type: 'ephemeral' } }],
        messages: [
          {
            role: 'user',
            content: [
              ...(req.images ?? []).map((img) => ({
                type: 'image' as const,
                source: { type: 'base64' as const, media_type: img.mediaType, data: img.data },
              })),
              { type: 'text' as const, text: req.prompt },
            ],
          },
          ...(req.followUp ?? []).map((t) => ({ role: t.role, content: t.content })),
        ],
        output_config: {
          effort: this.effort,
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          format: betaZodOutputFormat(req.schema as any),
        },
      });
      if (response.stop_reason === 'refusal') {
        throw new AIError('Modellen avböjde förfrågan', 'refused');
      }
      if (response.parsed_output === null || response.parsed_output === undefined) {
        throw new AIError('Svaret kunde inte tolkas', 'invalid_output', true);
      }
      const usage = {
        inputTokens: response.usage.input_tokens,
        outputTokens: response.usage.output_tokens,
      };
      return {
        data: response.parsed_output as T,
        model: response.model,
        usage,
        costUsd: estimateCost(this.model, usage),
      };
    } catch (err) {
      if (err instanceof AIError) throw err;
      if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        throw new AIError('API-nyckeln godtas inte av Anthropic', 'invalid_key');
      }
      if (err instanceof Anthropic.RateLimitError) {
        throw new AIError('Leverantören begränsar anropen', 'rate_limited', true);
      }
      if (err instanceof Anthropic.APIError) {
        const retryable = (err.status ?? 500) >= 500;
        throw new AIError(`AI-leverantörsfel (${err.status}): ${err.message}`, 'provider_error', retryable);
      }
      throw new AIError(err instanceof Error ? err.message : 'Okänt fel', 'provider_error', true);
    }
  }
}
