import { ApiError } from '@google/genai';
import OpenAI from 'openai';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { GoogleProvider } from './adapters/google';
import { OpenAIProvider } from './adapters/openai';
import { portableJsonSchema } from './json-schema';
import { AI_KEY_PATTERNS, pickDefaultModel } from './keys';
import { explanationSchema, generatedBatchSchema } from './schemas';

const schema = z.object({ reply: z.string().min(1).max(50), tags: z.array(z.string()).max(2), tip: z.string().nullable() });
const req = {
  task: 'test',
  system: 'sys',
  prompt: 'hej',
  schema,
  images: [{ mediaType: 'image/png' as const, data: 'AAAA' }],
  followUp: [
    { role: 'assistant' as const, content: 'Hur tänkte du?' },
    { role: 'user' as const, content: 'Jag gissade.' },
  ],
};

async function* iter<T>(items: T[]) {
  for (const i of items) yield i;
}

describe('portableJsonSchema', () => {
  it('tar bort längdgränser men behåller struktur, enum och nullable', () => {
    const js = portableJsonSchema(explanationSchema) as { properties: Record<string, Record<string, unknown>>; required: string[]; additionalProperties: boolean };
    expect(js.additionalProperties).toBe(false);
    expect(js.required.sort()).toEqual(['correctOptionLabel', 'steps', 'summary', 'tip', 'whyOthersAreWrong']);
    expect(js.properties.correctOptionLabel?.enum).toEqual(['A', 'B', 'C', 'D', 'E']);
    const text = JSON.stringify(js);
    for (const kw of ['maxLength', 'minLength', 'maxItems', 'minItems', '$schema']) expect(text).not.toContain(kw);
    expect(text).toContain('null');
  });

  it('klarar nästlade scheman', () => {
    const text = JSON.stringify(portableJsonSchema(generatedBatchSchema));
    expect(text).toContain('"additionalProperties":false');
    expect(text).not.toContain('minItems');
  });
});

describe('nycklar och modellval', () => {
  it('känner igen nyckelformat per leverantör', () => {
    expect(AI_KEY_PATTERNS.anthropic.test('sk-ant-api03-abcdefghijkl')).toBe(true);
    expect(AI_KEY_PATTERNS.openai.test('sk-ant-api03-abcdefghijkl')).toBe(false);
    expect(AI_KEY_PATTERNS.openai.test('sk-proj-abcdefghijklmnop')).toBe(true);
    expect(AI_KEY_PATTERNS.google.test('AIzaSyA1234567890abcdefghijklmn')).toBe(true);
    // Nytt format från Google AI Studio (sedan maj 2026).
    expect(AI_KEY_PATTERNS.google.test('AQ.Ab8RN6IAbcdefghij-klmnop_qrstuvwxyz0123456789')).toBe(true);
    expect(AI_KEY_PATTERNS.google.test('AQ.kort')).toBe(false);
    expect(AI_KEY_PATTERNS.openai.test('AQ.Ab8RN6IAbcdefghij-klmnop_qrstuvwxyz')).toBe(false);
    expect(AI_KEY_PATTERNS.google.test('sk-proj-abcdefghijklmnop')).toBe(false);
  });

  it('väljer en rimlig förvald modell', () => {
    expect(pickDefaultModel('openai', ['gpt-6-nano', 'gpt-6-mini', 'gpt-6.2-sol'])).toBe('gpt-6.2-sol');
    expect(pickDefaultModel('google', ['gemini-4-flash-lite', 'gemini-4-pro-preview', 'gemini-4-pro'])).toBe('gemini-4-pro');
    expect(pickDefaultModel('anthropic', ['claude-haiku-5-5', 'claude-opus-5-5'])).toBe('claude-opus-5-5');
    expect(pickDefaultModel('openai', [])).toBeNull();
  });
});

describe('OpenAIProvider', () => {
  function fake(create: (body: unknown) => unknown, models: { id: string; created: number }[] = []) {
    return {
      responses: { create: async (body: unknown) => create(body) },
      models: { list: () => iter(models) },
    } as unknown as OpenAI;
  }

  it('skickar bild och samtal och validerar svaret', async () => {
    let sent: Record<string, unknown> = {};
    const p = new OpenAIProvider({
      apiKey: 'x',
      model: 'gpt-x',
      client: fake((body) => {
        sent = body as Record<string, unknown>;
        return { output: [], output_text: '{"reply":"Bra!","tags":[],"tip":null}', usage: { input_tokens: 10, output_tokens: 5 }, model: 'gpt-x' };
      }),
    });
    const res = await p.generate(req);
    expect(res.data.reply).toBe('Bra!');
    const input = sent.input as { role: string; content: unknown }[];
    expect(input).toHaveLength(3);
    expect(JSON.stringify(input[0])).toContain('data:image/png;base64,AAAA');
    expect(input[1]).toEqual({ role: 'assistant', content: 'Hur tänkte du?' });
    expect(sent.instructions).toBe('sys');
    expect((sent.text as { format: { strict: boolean } }).format.strict).toBe(true);
  });

  it('svar som inte följer schemat ger invalid_output', async () => {
    const p = new OpenAIProvider({ apiKey: 'x', model: 'm', client: fake(() => ({ output: [], output_text: '{"reply":""}' })) });
    await expect(p.generate(req)).rejects.toMatchObject({ code: 'invalid_output' });
  });

  it('ogiltig nyckel ger invalid_key, slut på krediter ger rate_limited utan omförsök', async () => {
    const auth = new OpenAIProvider({
      apiKey: 'x',
      model: 'm',
      client: fake(() => {
        throw new OpenAI.AuthenticationError(401, undefined, 'bad key', new Headers());
      }),
    });
    await expect(auth.generate(req)).rejects.toMatchObject({ code: 'invalid_key' });
    const quota = new OpenAIProvider({
      apiKey: 'x',
      model: 'm',
      client: fake(() => {
        throw new OpenAI.RateLimitError(429, undefined, 'You exceeded your current quota', new Headers());
      }),
    });
    await expect(quota.generate(req)).rejects.toMatchObject({ code: 'rate_limited', retryable: false });
  });

  it('listar bara textmodeller, nyast först', async () => {
    const p = new OpenAIProvider({
      apiKey: 'x',
      model: 'm',
      client: fake(() => null, [
        { id: 'gpt-5', created: 1 },
        { id: 'gpt-6-realtime', created: 3 },
        { id: 'text-embedding-3', created: 4 },
        { id: 'gpt-6', created: 2 },
      ]),
    });
    expect(await p.listModels()).toEqual(['gpt-6', 'gpt-5']);
  });
});

describe('GoogleProvider', () => {
  function fake(generate: (body: unknown) => unknown, models: { name: string; supportedActions?: string[] }[] = []) {
    return {
      models: { generateContent: async (body: unknown) => generate(body), list: async () => iter(models) },
    } as unknown as ConstructorParameters<typeof GoogleProvider>[0]['client'];
  }

  it('skickar bild som inlineData och assistentturer som model', async () => {
    let sent: Record<string, unknown> = {};
    const p = new GoogleProvider({
      apiKey: 'x',
      model: 'gemini-x',
      client: fake((body) => {
        sent = body as Record<string, unknown>;
        return { text: '```json\n{"reply":"Ok","tags":["a"],"tip":"t"}\n```', usageMetadata: { promptTokenCount: 3, candidatesTokenCount: 2 } };
      }),
    });
    const res = await p.generate(req);
    expect(res.data).toEqual({ reply: 'Ok', tags: ['a'], tip: 't' });
    const contents = sent.contents as { role: string; parts: unknown[] }[];
    expect(contents.map((c) => c.role)).toEqual(['user', 'model', 'user']);
    expect(JSON.stringify(contents[0])).toContain('"inlineData"');
    expect((sent.config as { responseMimeType: string }).responseMimeType).toBe('application/json');
  });

  it('ogiltig nyckel (400 API key not valid) ger invalid_key', async () => {
    const p = new GoogleProvider({
      apiKey: 'x',
      model: 'm',
      client: fake(() => {
        throw new ApiError({ message: 'API key not valid. Please pass a valid API key.', status: 400 });
      }),
    });
    await expect(p.generate(req)).rejects.toMatchObject({ code: 'invalid_key' });
  });

  it('säkerhetsstopp ger refused', async () => {
    const p = new GoogleProvider({ apiKey: 'x', model: 'm', client: fake(() => ({ text: '', candidates: [{ finishReason: 'SAFETY' }] })) });
    await expect(p.generate(req)).rejects.toMatchObject({ code: 'refused' });
  });

  it('listar Gemini-textmodeller, stabila och nyast först', async () => {
    const p = new GoogleProvider({
      apiKey: 'x',
      model: 'm',
      client: fake(() => null, [
        { name: 'models/gemini-3.5-flash', supportedActions: ['generateContent'] },
        { name: 'models/gemini-4-pro-preview', supportedActions: ['generateContent'] },
        { name: 'models/gemini-4-pro', supportedActions: ['generateContent'] },
        { name: 'models/gemini-embedding-2', supportedActions: ['embedContent'] },
        { name: 'models/imagen-4', supportedActions: ['predict'] },
      ]),
    });
    expect(await p.listModels()).toEqual(['gemini-4-pro', 'gemini-4-pro-preview', 'gemini-3.5-flash']);
  });
});
