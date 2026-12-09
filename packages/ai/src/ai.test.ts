import { describe, expect, it } from 'vitest';
import { AIClient } from './middleware';
import { MockProvider } from './adapters/mock';
import { checkGeneratedQuestion, ExplanationService, QuestionGenerationService, type ExplanationCache } from './services';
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

describe('AI-genererade uppgifter', () => {
  const xyz = (stem: string, correct: 'A' | 'B' | 'C' | 'D') => ({
    stem,
    statements: [],
    options: ['1', '2', '3', '4'].map((text, i) => ({ label: 'ABCD'[i] as 'A', text })),
    correctOptionLabel: correct,
    explanation: 'Räkna.',
    difficulty: 'easy' as const,
  });

  it('behåller bara uppgifter där den blinda lösningen stämmer', async () => {
    const provider = new MockProvider({
      'generate-questions': { questions: [xyz('Vad är 1+1?', 'B'), xyz('Vad är 2+1?', 'C'), xyz('Vad är 1+3?', 'D')] },
      'solve-question': (req: { prompt: string }) => ({
        reasoning: '…',
        answerLabel: req.prompt.includes('2+1') ? 'A' : req.prompt.includes('1+3') ? 'D' : 'B',
        ambiguous: req.prompt.includes('1+3'),
      }),
    });
    const svc = new QuestionGenerationService(new AIClient(provider));
    const r = await svc.generate({ section: 'XYZ', count: 3, avoid: [] }, 'u1');
    expect(r.accepted.map((q) => q.stem)).toEqual(['Vad är 1+1?']);
    expect(r.rejected.map((q) => q.reason).sort()).toEqual(['kontrollen fick ett annat svar', 'tvetydig enligt kontrollen']);
  });

  it('förkastar fel form och skriver fasta KVA-alternativ', () => {
    const bad = { ...xyz('x', 'A'), options: xyz('x', 'A').options.slice(0, 3) };
    expect(checkGeneratedQuestion('XYZ', bad).ok).toBe(false);
    const kva = {
      ...xyz('Jämför kvantitet I och kvantitet II.', 'C'),
      statements: ['Kvantitet I: 1/2', 'Kvantitet II: 0,5'],
      options: ['större', 'mindre', 'lika', 'vet ej'].map((text, i) => ({ label: 'ABCD'[i] as 'A', text })),
    };
    const r = checkGeneratedQuestion('KVA', kva);
    expect(r.ok && r.question.options[2]!.text).toBe('I är lika med II');
    expect(checkGeneratedQuestion('KVA', { ...kva, statements: [] }).ok).toBe(false);
    expect(checkGeneratedQuestion('MEK', xyz('Utan lucka.', 'A')).ok).toBe(false);
  });
});
