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

describe('sanitizeProviderMessage', () => {
  it('tar bort nycklar och kortar texten', async () => {
    const { sanitizeProviderMessage } = await import('./ai-practice');
    const msg = sanitizeProviderMessage('Bad key AIzaSyA1234567890abcdefghij and AQ.Ab8RN6IAbcdefghij-klm and sk-proj-abcdefghijklmnop\n done');
    expect(msg).toBe('Bad key [nyckel] and [nyckel] and [nyckel] done');
    expect(sanitizeProviderMessage('x'.repeat(500))).toHaveLength(200);
  });
});
