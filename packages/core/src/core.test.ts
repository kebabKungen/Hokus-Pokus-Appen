import { describe, expect, it, vi } from 'vitest';
import type { AnswerEvent } from '@hpq/types';
import { ruleBasedEngine, strengthsAndWeaknesses, targetedWeights, type SectionSignal } from './recommendations';
import { AnswerOutbox, MemoryStore, uuid } from './outbox';
import { createApiClient, OfflineError, ApiRequestError } from './api-client';
import { adaptiveSummary, progressToTarget } from './summary';

const now = new Date('2026-12-09T10:00:00Z');
const sig = (section: SectionSignal['section'], answered: number, acc: number, trend: number | null = null, last = '2026-12-08T10:00:00Z'): SectionSignal => ({
  section, answered, expectedAccuracy: acc, trend30d: trend, lastPracticedAt: last,
});
const allTrained = (overrides: Partial<Record<string, SectionSignal>> = {}) =>
  (['ORD', 'LAS', 'MEK', 'ELF', 'XYZ', 'KVA', 'NOG', 'DTK'] as const).map((s) => overrides[s] ?? sig(s, 50, 0.7));

describe('rekommendationer', () => {
  it('föreslår otränade delprov först, störst provvikt först', () => {
    const recs = ruleBasedEngine.recommend({ signals: [sig('ORD', 50, 0.8)], now });
    expect(recs[0]!.kind).toBe('start');
    expect(['XYZ', 'DTK']).toContain(recs[0]!.section); // 24 uppgifter var
  });

  it('pekar ut störst utvecklingspotential och berömmer förbättring', () => {
    const recs = ruleBasedEngine.recommend({
      signals: allTrained({ XYZ: sig('XYZ', 50, 0.4), ORD: sig('ORD', 50, 0.75, 0.12) }),
      now,
    });
    const top = recs.find((r) => r.kind === 'potential')!;
    expect(top.section).toBe('XYZ');
    expect(top.message).toContain('förbättrat dig inom ORD');
    expect(top.message).toContain('störst utvecklingspotential inom XYZ');
    expect(top.message).toContain('15 minuters XYZ-träning');
  });

  it('påminner om delprov som inte tränats på länge', () => {
    const recs = ruleBasedEngine.recommend({
      signals: allTrained({ NOG: sig('NOG', 50, 0.9, null, '2026-11-20T10:00:00Z') }),
      now,
    });
    expect(recs.some((r) => r.kind === 'stale' && r.section === 'NOG')).toBe(true);
  });

  it('vikter för riktad träning gynnar svaga delprov', () => {
    const w = targetedWeights([sig('ORD', 50, 0.9), sig('XYZ', 50, 0.5)]);
    expect(w.XYZ!).toBeGreaterThan(w.ORD!);
  });

  it('styrkor och svagheter', () => {
    const r = strengthsAndWeaknesses([sig('ORD', 50, 0.9), sig('XYZ', 50, 0.5), sig('KVA', 50, 0.7)]);
    expect(r).toEqual({ strengths: ['ORD'], weaknesses: ['XYZ'] });
  });
});

describe('outbox', () => {
  const ev = (): AnswerEvent => ({
    id: uuid(), sessionId: 's1', questionId: 'q1', questionVersion: 1,
    selectedOptionId: 'o1', timeSpentMs: 1000, answeredAt: now.toISOString(),
  });

  it('köar, deduplicerar och tömmer', async () => {
    const box = new AnswerOutbox(new MemoryStore());
    const e = ev();
    await box.enqueue(e);
    await box.enqueue(e);
    expect(await box.size()).toBe(1);
    const send = vi.fn(async (events: AnswerEvent[]) => ({ graded: [], xpGained: events.length, newAchievements: [] }));
    const r = await box.flush(send);
    expect(r?.xpGained).toBe(1);
    expect(await box.size()).toBe(0);
  });

  it('behåller svar om sändningen misslyckas', async () => {
    const box = new AnswerOutbox(new MemoryStore());
    await box.enqueue(ev());
    await expect(box.flush(async () => { throw new OfflineError(); })).rejects.toBeInstanceOf(OfflineError);
    expect(await box.size()).toBe(1);
  });

  it('skickar i batchar', async () => {
    const box = new AnswerOutbox(new MemoryStore());
    for (let i = 0; i < 5; i++) await box.enqueue(ev());
    const send = vi.fn(async () => ({ graded: [], xpGained: 0, newAchievements: [] }));
    await box.flush(send, 2);
    expect(send).toHaveBeenCalledTimes(3);
  });
});

describe('api-klient', () => {
  it('skickar bearer-token och tolkar fel', async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
      expect((init?.headers as Record<string, string>).Authorization).toBe('Bearer tok');
      return new Response(JSON.stringify({ error: 'Nej' }), { status: 403 });
    });
    const api = createApiClient({ baseUrl: 'http://x', getAccessToken: async () => 'tok', fetch: fetchMock as unknown as typeof fetch });
    await expect(api.getDashboard()).rejects.toBeInstanceOf(ApiRequestError);
    expect(fetchMock.mock.calls[0]![0]).toBe('http://x/api/dashboard');
  });
  it('nätverksfel blir OfflineError', async () => {
    const api = createApiClient({ baseUrl: '', getAccessToken: async () => null, fetch: (async () => { throw new TypeError('fail'); }) as unknown as typeof fetch });
    await expect(api.getStats()).rejects.toBeInstanceOf(OfflineError);
  });
});

describe('summary', () => {
  it('framsteg mot mål', () => {
    expect(progressToTarget(0.8, 1.6)).toBe(0.5);
    expect(progressToTarget(2, 1.6)).toBe(1);
  });
});

describe('adaptiveSummary (issue #9)', () => {
  it('beskriver anpassningen kort', () => {
    expect(adaptiveSummary(undefined)).toBeNull();
    expect(adaptiveSummary({})).toBeNull();
    expect(adaptiveSummary({ ORD: 'normal' })).toBe('Anpassat efter din nivå');
    expect(adaptiveSummary({ ORD: 'harder', NOG: 'easier', XYZ: 'normal' })).toBe('Anpassat efter din nivå · svårare: ORD · lättare: NOG');
  });
});
