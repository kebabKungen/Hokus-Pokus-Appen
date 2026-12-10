import OpenAI from 'openai';
import { portableJsonSchema, parseJsonOutput } from '../json-schema';
import { AIError, estimateCost, type GenerateRequest, type GenerateResult, type KeyedAIProvider } from '../provider';

export interface OpenAIProviderOptions {
  apiKey: string;
  model: string;
  /** För tester: en färdig klient. */
  client?: OpenAI;
}

/** Modeller som inte är allmänna textmodeller (ljud, bild, inbäddningar m.m.). */
const NON_TEXT = /(audio|realtime|tts|transcribe|whisper|image|dall-e|embedding|moderation|search|instruct|computer-use|sora)/i;

/**
 * ChatGPT-adapter (OpenAI Responses API) för användarens egen nyckel.
 * Svaret begärs som JSON enligt schemat och valideras sedan mot Zod-schemat.
 * Får endast instansieras på servern.
 */
export class OpenAIProvider implements KeyedAIProvider {
  readonly name = 'openai';
  private readonly client: OpenAI;
  private readonly model: string;

  constructor(opts: OpenAIProviderOptions) {
    if (typeof window !== 'undefined') throw new Error('OpenAIProvider får inte användas i webbläsaren');
    this.client = opts.client ?? new OpenAI({ apiKey: opts.apiKey, maxRetries: 0 });
    this.model = opts.model;
  }

  async listModels(): Promise<string[]> {
    try {
      const list: { id: string; created: number }[] = [];
      for await (const m of this.client.models.list()) {
        if (/^(gpt-|o\d|chatgpt-)/i.test(m.id) && !NON_TEXT.test(m.id)) list.push({ id: m.id, created: m.created });
        if (list.length >= 300) break;
      }
      return list.sort((a, b) => b.created - a.created).map((m) => m.id);
    } catch (err) {
      throw mapError(err, 'Kunde inte kontrollera nyckeln just nu');
    }
  }

  async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
    try {
      const response = await this.client.responses.create({
        model: this.model,
        instructions: req.system,
        max_output_tokens: req.maxTokens ?? 16000,
        input: [
          {
            role: 'user',
            content: [
              { type: 'input_text', text: req.prompt },
              ...(req.images ?? []).map((img) => ({
                type: 'input_image' as const,
                image_url: `data:${img.mediaType};base64,${img.data}`,
                detail: 'auto' as const,
              })),
            ],
          },
          ...(req.followUp ?? []).map((t) => ({ role: t.role, content: t.content })),
        ],
        text: {
          format: { type: 'json_schema', name: 'svar', strict: true, schema: portableJsonSchema(req.schema) },
        },
      });
      const refused = response.output?.some(
        (o) => o.type === 'message' && o.content.some((c) => c.type === 'refusal'),
      );
      if (refused) throw new AIError('Modellen avböjde förfrågan', 'refused');
      const data = parseJsonOutput(response.output_text, req.schema);
      if (data === null) throw new AIError('Svaret kunde inte tolkas', 'invalid_output', true);
      const usage = {
        inputTokens: response.usage?.input_tokens ?? 0,
        outputTokens: response.usage?.output_tokens ?? 0,
      };
      return { data, model: response.model ?? this.model, usage, costUsd: estimateCost(this.model, usage) };
    } catch (err) {
      throw mapError(err, 'Okänt fel');
    }
  }
}

function mapError(err: unknown, fallback: string): AIError {
  if (err instanceof AIError) return err;
  if (err instanceof OpenAI.AuthenticationError || err instanceof OpenAI.PermissionDeniedError) {
    return new AIError('API-nyckeln godtas inte av OpenAI', 'invalid_key');
  }
  if (err instanceof OpenAI.RateLimitError) {
    // 429 betyder hos OpenAI också "slut på krediter" (insufficient_quota).
    const quota = /quota|billing|credit/i.test(err.message);
    return new AIError(quota ? 'OpenAI-kontot saknar krediter' : 'Leverantören begränsar anropen', 'rate_limited', !quota);
  }
  if (err instanceof OpenAI.NotFoundError) {
    return new AIError('Modellen finns inte för den här nyckeln', 'provider_error');
  }
  if (err instanceof OpenAI.APIError) {
    const retryable = (err.status ?? 500) >= 500;
    return new AIError(`AI-leverantörsfel (${err.status}): ${err.message}`, 'provider_error', retryable);
  }
  return new AIError(err instanceof Error ? err.message : fallback, 'provider_error', true);
}
