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
