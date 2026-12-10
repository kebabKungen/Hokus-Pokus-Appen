import { ApiError, GoogleGenAI } from '@google/genai';
import { portableJsonSchema, parseJsonOutput } from '../json-schema';
import { AIError, estimateCost, type GenerateRequest, type GenerateResult, type KeyedAIProvider } from '../provider';

export interface GoogleProviderOptions {
  apiKey: string;
  model: string;
  /** För tester: en färdig klient. */
  client?: Pick<GoogleGenAI, 'models'>;
}

const NON_TEXT = /(embedding|image|imagen|tts|live|audio|veo|aqa|learnlm|robotics|computer-use)/i;

/** Sorteringsnyckel: högre version först, stabila före preview/experimentella. */
function rank(id: string): [number, number] {
  const m = id.match(/gemini-(\d+(?:\.\d+)?)/);
  const version = m ? Number(m[1]) : 0;
  const unstable = /(preview|exp|latest)/i.test(id) ? 1 : 0;
  return [version, -unstable];
}

/**
 * Gemini-adapter (Google Gen AI SDK) för användarens egen nyckel. Svaret begärs
 * som JSON enligt schemat och valideras mot Zod-schemat. Endast på servern.
 */
export class GoogleProvider implements KeyedAIProvider {
  readonly name = 'google';
  private readonly client: Pick<GoogleGenAI, 'models'>;
  private readonly model: string;

  constructor(opts: GoogleProviderOptions) {
    if (typeof window !== 'undefined') throw new Error('GoogleProvider får inte användas i webbläsaren');
    this.client = opts.client ?? new GoogleGenAI({ apiKey: opts.apiKey });
    this.model = opts.model;
  }

  async listModels(): Promise<string[]> {
    try {
      const ids: string[] = [];
      const pager = await this.client.models.list({ config: { pageSize: 100 } });
      for await (const m of pager) {
        const id = (m.name ?? '').replace(/^models\//, '');
        const canGenerate = !m.supportedActions || m.supportedActions.includes('generateContent');
        if (id.startsWith('gemini-') && canGenerate && !NON_TEXT.test(id)) ids.push(id);
        if (ids.length >= 300) break;
      }
      return ids.sort((a, b) => {
        const [va, sa] = rank(a);
        const [vb, sb] = rank(b);
        return vb - va || sb - sa || a.localeCompare(b);
      });
    } catch (err) {
      throw mapError(err, 'Kunde inte kontrollera nyckeln just nu');
    }
  }

  async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
    try {
      const response = await this.client.models.generateContent({
        model: this.model,
        contents: [
          {
            role: 'user',
            parts: [
              ...(req.images ?? []).map((img) => ({ inlineData: { mimeType: img.mediaType, data: img.data } })),
              { text: req.prompt },
            ],
          },
          ...(req.followUp ?? []).map((t) => ({ role: t.role === 'assistant' ? 'model' : 'user', parts: [{ text: t.content }] })),
        ],
        config: {
          systemInstruction: req.system,
          maxOutputTokens: req.maxTokens ?? 16000,
          responseMimeType: 'application/json',
          responseJsonSchema: portableJsonSchema(req.schema),
        },
      });
      const block = response.promptFeedback?.blockReason;
      const finish = response.candidates?.[0]?.finishReason;
      if (block || finish === 'SAFETY' || finish === 'PROHIBITED_CONTENT') {
        throw new AIError('Modellen avböjde förfrågan', 'refused');
      }
      const data = parseJsonOutput(response.text, req.schema);
      if (data === null) throw new AIError('Svaret kunde inte tolkas', 'invalid_output', true);
      const usage = {
        inputTokens: response.usageMetadata?.promptTokenCount ?? 0,
        outputTokens: response.usageMetadata?.candidatesTokenCount ?? 0,
      };
      return { data, model: response.modelVersion ?? this.model, usage, costUsd: estimateCost(this.model, usage) };
    } catch (err) {
      throw mapError(err, 'Okänt fel');
    }
  }
}

function mapError(err: unknown, fallback: string): AIError {
  if (err instanceof AIError) return err;
  if (err instanceof ApiError) {
    // Google svarar 400 "API key not valid" för felaktiga nycklar.
    if (err.status === 401 || err.status === 403 || (err.status === 400 && /api key/i.test(err.message))) {
      return new AIError('API-nyckeln godtas inte av Google', 'invalid_key');
    }
    if (err.status === 429) return new AIError('Leverantören begränsar anropen', 'rate_limited', true);
    if (err.status === 404) return new AIError('Modellen finns inte för den här nyckeln', 'provider_error');
    return new AIError(`AI-leverantörsfel (${err.status}): ${err.message}`, 'provider_error', err.status >= 500);
  }
  return new AIError(err instanceof Error ? err.message : fallback, 'provider_error', true);
}
