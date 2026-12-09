import { describe, expect, it } from 'vitest';
import { AIClient } from './middleware';
import { MockProvider } from './adapters/mock';
import { ExplanationService, type ExplanationCache } from './services';
import { AIError } from './provider';
import type { Explanation } from './schemas';

const good: Explanation = {
  correctOptionLabel: 'B',
  summary: 'B är rätt eftersom ...',
  steps: ['Steg 1', 'Steg 2'],
  whyOthersAreWrong: [{ optionLabel: 'A', reason: 'För stort' }],
  tip: null,
};
const input = {
  section: 'XYZ' as const,
  stem: 'Vad är 2+2?',
  options: [{ label: 'A', text: '5' }, { label: 'B', text: '4' }],
  correctLabel: 'B',
  selectedLabel: 'A',
};

function memoryCache(): ExplanationCache & { store: Map<string, Explanation> } {
  const store = new Map<string, Explanation>();
  return { store, get: async (k) => store.get(k) ?? null, set: async (k, v) => void store.set(k, v) };
}

describe('AI-lager', () => {
  it('förklaring cachas per fråga och val', async () => {
    const provider = new MockProvider({ 'explain-answer': good });
    const svc = new ExplanationService(new AIClient(provider), memoryCache());
    const a = await svc.explain('q1', 1, input);
    const b = await svc.explain('q1', 1, input);
    expect(a.cached).toBe(false);
    expect(b.cached).toBe(true);
    expect(provider.calls).toHaveLength(1);
    expect(provider.calls[0]!.prompt).toContain('Facit (korrekt svar): B');
  });

  it('förkastar förklaringar som motsäger facit', async () => {
    const provider = new MockProvider({ 'explain-answer': { ...good, correctOptionLabel: 'A' } });
    const svc = new ExplanationService(new AIClient(provider), memoryCache());
    await expect(svc.explain('q1', 1, input)).rejects.toMatchObject({ code: 'contradicts_answer_key' });
  });

  it('ogiltigt schema ger retries och sedan fel', async () => {
    const provider = new MockProvider({ 'explain-answer': { nonsense: true } });
    const client = new AIClient(provider, { maxRetries: 2, sleep: async () => {} });
    const svc = new ExplanationService(client, memoryCache());
    await expect(svc.explain('q1', 1, input)).rejects.toMatchObject({ code: 'invalid_output' });
    expect(provider.calls).toHaveLength(3);
  });

  it('kill-switch, budget och rate limit', async () => {
    const provider = new MockProvider({ t: { ok: true } });
    const { z } = await import('zod');
    const req = { task: 't', system: '', prompt: '', schema: z.object({ ok: z.boolean() }), subject: 'u1' };
    await expect(new AIClient(provider, { enabled: false }).generate(req)).rejects.toMatchObject({ code: 'disabled' });
    const limited = new AIClient(provider, { rateLimitPerMinute: 1, now: () => 1000 });
    await limited.generate(req);
    await expect(limited.generate(req)).rejects.toBeInstanceOf(AIError);
    await expect(new AIClient(provider, { budgetUsd: 0 }).generate(req)).rejects.toMatchObject({ code: 'budget_exceeded' });
  });

  it('loggar varje anrop', async () => {
    const logs: unknown[] = [];
    const provider = new MockProvider({ 'explain-answer': good });
    const svc = new ExplanationService(new AIClient(provider, { log: (e) => logs.push(e) }), memoryCache());
    await svc.explain('q1', 1, input);
    expect(logs).toHaveLength(1);
  });
});
