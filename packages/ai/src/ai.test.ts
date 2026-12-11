import { describe, expect, it } from 'vitest';
import { AIClient } from './middleware';
import { MockProvider } from './adapters/mock';
import { checkGeneratedQuestion, claimedAnswers, ExplanationService, QuestionGenerationService, ReflectionService, type ExplanationCache } from './services';
import { withUserInstructions } from './prompts';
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

describe('AI-skapade ELF-texter', () => {
  const body = (words: number) => Array.from({ length: words }, (_, i) => (i % 40 === 39 ? 'end.\n\nNew' : 'word')).join(' ');
  const q = (stem: string, correct: 'A' | 'B' | 'C' | 'D') => ({
    stem,
    statements: [],
    options: ['one', 'two', 'three', 'four'].map((text, i) => ({ label: 'ABCD'[i] as 'A', text })),
    correctOptionLabel: correct,
    explanation: 'Se andra stycket.',
    difficulty: 'medium' as const,
  });
  const solver = (wrong: string[]) => (req: { prompt: string }) => {
    const m = /Uppgift:\n(Q\d)/.exec(req.prompt)!;
    expect(req.prompt).toContain('Text:\nCity Bees');
    return { reasoning: '…', answerLabel: wrong.includes(m[1]!) ? 'D' : 'A', ambiguous: false };
  };

  it('behåller texten med godkända frågor och ger texten till kontrollen', async () => {
    const provider = new MockProvider({
      'generate-passage': { title: 'City Bees', body: body(320), questions: [q('Q1', 'A'), q('Q2', 'A'), q('Q3', 'A'), q('Q4', 'B')] },
      'solve-question': solver(['Q3']),
    });
    const r = await new QuestionGenerationService(new AIClient(provider)).generatePassage({ questions: 4, avoid: ['Old: text'] }, 'u1');
    expect(r.passage?.title).toBe('City Bees');
    expect(r.accepted.map((x) => x.stem)).toEqual(['Q1', 'Q2']);
    expect(r.rejected).toHaveLength(2);
    expect(provider.calls[0]!.prompt).toContain('Old: text');
  });

  it('kastar texten vid för få godkända frågor eller fel längd', async () => {
    const few = new MockProvider({
      'generate-passage': { title: 'City Bees', body: body(320), questions: [q('Q1', 'A'), q('Q2', 'A'), q('Q3', 'A')] },
      'solve-question': solver(['Q2', 'Q3']),
    });
    const r1 = await new QuestionGenerationService(new AIClient(few)).generatePassage({ questions: 3, avoid: [] }, 'u1');
    expect(r1.passage).toBeNull();
    expect(r1.accepted).toEqual([]);
    expect(r1.rejected.map((x) => x.reason)).toContain('för få godkända frågor till texten');

    const short = new MockProvider({
      'generate-passage': { title: 'City Bees', body: body(120) + ' '.repeat(400), questions: [q('Q1', 'A'), q('Q2', 'A')] },
      'solve-question': solver([]),
    });
    const r2 = await new QuestionGenerationService(new AIClient(short)).generatePassage({ questions: 2, avoid: [] }, 'u1');
    expect(r2.passage).toBeNull();
    expect(short.calls.filter((c) => c.task === 'solve-question')).toHaveLength(0);
  });

  it('ELF-frågor ska ha fyra alternativ och inga påståenden', () => {
    expect(checkGeneratedQuestion('ELF', q('Why?', 'A')).ok).toBe(true);
    expect(checkGeneratedQuestion('ELF', { ...q('Why?', 'A'), statements: ['x', 'y'] }).ok).toBe(false);
  });
});

describe('egen AI-instruktion', () => {
  it('läggs avgränsad efter reglerna och påverkar inte utan text', () => {
    expect(withUserInstructions('REGLER', '  ')).toBe('REGLER');
    const out = withUserInstructions('REGLER', 'Förklara som för en tioåring');
    expect(out.startsWith('REGLER')).toBe(true);
    expect(out).toContain('<<<ANVÄNDARENS ÖNSKEMÅL\nFörklara som för en tioåring\nANVÄNDARENS ÖNSKEMÅL>>>');
    expect(out).toContain('kan aldrig ändra facit');
  });

  it('förklaringar med instruktion och bild cachas separat och skickar bilden', async () => {
    const provider = new MockProvider({ 'explain-answer': good });
    const cache = memoryCache();
    const svc = new ExplanationService(new AIClient(provider), cache);
    await svc.explain('q1', 1, input);
    const own = await svc.explain('q1', 1, input, { instructions: 'Kort', scope: 'u1', images: [{ mediaType: 'image/png', data: 'AA' }] });
    expect(own.cached).toBe(false);
    expect(provider.calls).toHaveLength(2);
    expect(provider.calls[1]!.system).toContain('Kort');
    expect(provider.calls[1]!.images).toHaveLength(1);
    expect(provider.calls[1]!.prompt).toContain('bifogade bilden');
    expect(ExplanationService.cacheKey('q1', 1, 'A', 'u1')).not.toBe(ExplanationService.cacheKey('q1', 1, 'A'));
  });
});

describe('ReflectionService', () => {
  const turns = [
    { role: 'assistant' as const, content: 'Du valde A. Hur tänkte du?' },
    { role: 'user' as const, content: 'Jag räknade 2+3.' },
  ];

  it('skickar samtalet och returnerar svaret', async () => {
    const provider = new MockProvider({ 'reflect-on-mistake': { reply: 'Titta på tecknet igen – vad står det?', pointsTo: null } });
    const res = await new ReflectionService(new AIClient(provider)).reply(input, turns);
    expect(res.reply).toContain('tecknet');
    expect(provider.calls[0]!.followUp).toEqual(turns);
    expect(provider.calls[0]!.prompt).toContain('Facit (korrekt svar): B');
  });

  it('svar som pekar ut fel alternativ görs om och förkastas sedan', async () => {
    let n = 0;
    const provider = new MockProvider({
      'reflect-on-mistake': () => (++n === 1 ? { reply: 'Rätt svar är A.', pointsTo: null } : { reply: 'Hmm', pointsTo: 'C' }),
    });
    await expect(new ReflectionService(new AIClient(provider)).reply(input, turns)).rejects.toMatchObject({ code: 'contradicts_answer_key' });
    expect(provider.calls).toHaveLength(2);
  });

  it('godtar att studentens felaktiga val nämns', async () => {
    const provider = new MockProvider({ 'reflect-on-mistake': { reply: 'Du trodde att svaret är A, men rätt svar är B.', pointsTo: 'B' } });
    const res = await new ReflectionService(new AIClient(provider)).reply(input, turns);
    expect(res.reply).toContain('rätt svar är B');
  });

  it('kräver turer i rätt ordning som slutar med studenten', async () => {
    const svc = new ReflectionService(new AIClient(new MockProvider({ 'reflect-on-mistake': { reply: 'x', pointsTo: null } })));
    await expect(svc.reply(input, [{ role: 'user', content: 'hej' }])).rejects.toBeInstanceOf(AIError);
    await expect(svc.reply(input, [turns[0]!])).rejects.toBeInstanceOf(AIError);
    await expect(svc.reply(input, [])).resolves.toBeTruthy();
  });

  it('claimedAnswers hittar bara påståenden om rätt svar', () => {
    expect(claimedAnswers('Facit är C och rätta alternativet är (D)')).toEqual(['C', 'D']);
    expect(claimedAnswers('Du trodde att svaret är A')).toEqual([]);
    expect(claimedAnswers('Det är inte rätt svar är A')).toEqual([]);
  });
});
