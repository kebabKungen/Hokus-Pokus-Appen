import { describe, expect, it } from 'vitest';
import { handleApi, type ServerContext } from './index';

const ctx = {
  now: () => new Date(),
  db: { auth: { getUser: async () => ({ data: { user: null }, error: { message: 'ogiltig' } }) } },
} as unknown as ServerContext;

describe('router', () => {
  it('health kräver ingen inloggning', async () => {
    expect(await handleApi(ctx, { method: 'GET', path: '/health', authorization: null })).toEqual({ status: 200, body: { ok: true, ai: false } });
  });
  it('okänd sökväg och fel metod', async () => {
    expect((await handleApi(ctx, { method: 'GET', path: '/finns-inte', authorization: null })).status).toBe(404);
    expect((await handleApi(ctx, { method: 'DELETE', path: '/dashboard', authorization: null })).status).toBe(405);
  });
  it('utan token → 401', async () => {
    expect((await handleApi(ctx, { method: 'GET', path: '/dashboard', authorization: null })).status).toBe(401);
    expect((await handleApi(ctx, { method: 'GET', path: '/dashboard', authorization: 'Bearer x' })).status).toBe(401);
  });
});

describe('sparade frågor (issue #14)', () => {
  it('kräver inloggning på alla vägar', async () => {
    const id = '00000000-0000-4000-8000-000000000001';
    for (const [method, path] of [
      ['GET', '/saved'],
      ['GET', '/saved/ids'],
      ['POST', '/saved'],
      ['PATCH', `/saved/${id}`],
      ['DELETE', `/saved/${id}`],
    ] as const) {
      expect((await handleApi(ctx, { method, path, authorization: null })).status).toBe(401);
    }
    expect((await handleApi(ctx, { method: 'PUT', path: '/saved', authorization: null })).status).toBe(405);
  });
  it('validerar indata', async () => {
    const { saveQuestionSchema, updateSavedNoteSchema } = await import('./saved');
    const id = '00000000-0000-4000-8000-000000000001';
    expect(saveQuestionSchema.parse({ sessionId: id, questionId: id })).toEqual({ sessionId: id, questionId: id, withExplanation: false, note: null });
    expect(saveQuestionSchema.safeParse({ sessionId: 'x', questionId: id }).success).toBe(false);
    expect(saveQuestionSchema.parse({ sessionId: id, questionId: id, note: '  bra fråga ' }).note).toBe('bra fråga');
    expect(updateSavedNoteSchema.parse({ note: '   ' }).note).toBeNull();
    expect(updateSavedNoteSchema.parse({}).note).toBeNull();
    expect(updateSavedNoteSchema.safeParse({ note: 'x'.repeat(501) }).success).toBe(false);
  });
});

describe('sanitizeProviderMessage', () => {
  it('tar bort nycklar och kortar texten', async () => {
    const { sanitizeProviderMessage } = await import('./ai-practice');
    const msg = sanitizeProviderMessage('Bad key AIzaSyA1234567890abcdefghij and AQ.Ab8RN6IAbcdefghij-klm and sk-proj-abcdefghijklmnop\n done');
    expect(msg).toBe('Bad key [nyckel] and [nyckel] and [nyckel] done');
    expect(sanitizeProviderMessage('x'.repeat(500))).toHaveLength(200);
  });
});

describe('vattenförbrukning (issue #16)', () => {
  const okDb = { auth: { getUser: async () => ({ data: { user: { id: 'u1', email: 'a@example.com' } }, error: null }) } };
  it('kräver inloggning', async () => {
    expect((await handleApi(ctx, { method: 'GET', path: '/project-usage', authorization: null })).status).toBe(401);
  });
  it('ger projektets siffra, eller null när den inte är satt', async () => {
    const withUsage = { ...ctx, db: okDb, projectUsage: { tokens: 455238075, updatedAt: '2026-12-12' } } as unknown as ServerContext;
    expect(await handleApi(withUsage, { method: 'GET', path: '/project-usage', authorization: 'Bearer t' })).toEqual({
      status: 200,
      body: { tokens: 455238075, updatedAt: '2026-12-12' },
    });
    const without = { ...ctx, db: okDb } as unknown as ServerContext;
    expect(await handleApi(without, { method: 'GET', path: '/project-usage', authorization: 'Bearer t' })).toEqual({
      status: 200,
      body: { tokens: null, updatedAt: null },
    });
  });
});
