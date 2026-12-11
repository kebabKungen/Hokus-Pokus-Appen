import { describe, expect, it } from 'vitest';
import { adminAddSchema, generatePassword, PASSWORD_ALPHABET, PASSWORD_LENGTH } from './admin';
import { handleApi, type ServerContext } from './index';

describe('generatePassword (issue #15)', () => {
  it('20 tecken med alla teckenklasser, bara tillåtna tecken', () => {
    for (let i = 0; i < 200; i++) {
      const pw = generatePassword();
      expect(pw).toHaveLength(PASSWORD_LENGTH);
      expect([...pw].every((ch) => PASSWORD_ALPHABET.includes(ch))).toBe(true);
      expect(pw).toMatch(/[A-Z]/);
      expect(pw).toMatch(/[a-z]/);
      expect(pw).toMatch(/[0-9]/);
      expect(pw).toMatch(/[^A-Za-z0-9]/);
      expect(pw).not.toMatch(/[0O1lI\s'"`\\]/);
    }
  });
  it('unika lösenord och ≈ 121 bitars entropi', () => {
    const set = new Set(Array.from({ length: 1000 }, () => generatePassword()));
    expect(set.size).toBe(1000);
    expect(PASSWORD_ALPHABET).toHaveLength(67);
    expect(new Set(PASSWORD_ALPHABET).size).toBe(67);
    expect(PASSWORD_LENGTH * Math.log2(PASSWORD_ALPHABET.length)).toBeGreaterThan(120);
  });
  it('alla tecken förekommer (ingen skev fördelning som utesluter tecken)', () => {
    const counts = new Map<string, number>();
    for (let i = 0; i < 2000; i++) for (const ch of generatePassword()) counts.set(ch, (counts.get(ch) ?? 0) + 1);
    expect(counts.size).toBe(67);
    // 40 000 tecken / 67 ≈ 597 per tecken; ingen ska ligga långt ifrån.
    for (const n of counts.values()) expect(n).toBeGreaterThan(400);
  });
  it('vägrar korta lösenord', () => {
    expect(() => generatePassword(4)).toThrow();
  });
});

describe('adminAddSchema', () => {
  it('normaliserar och validerar adressen', () => {
    expect(adminAddSchema.parse({ email: '  Ny.Person@Example.COM ' })).toEqual({ email: 'ny.person@example.com' });
    expect(adminAddSchema.safeParse({ email: 'inte-en-adress' }).success).toBe(false);
    expect(adminAddSchema.safeParse({ email: `${'a'.repeat(250)}@x.se` }).success).toBe(false);
  });
});

describe('adminvägar', () => {
  const ctx = {
    now: () => new Date(),
    db: { auth: { getUser: async () => ({ data: { user: null }, error: { message: 'ogiltig' } }) } },
  } as unknown as ServerContext;
  it('kräver inloggning', async () => {
    for (const [method, path] of [
      ['GET', '/admin/me'],
      ['GET', '/admin/users'],
      ['POST', '/admin/users'],
      ['POST', '/admin/users/a%40b.se/reset-password'],
      ['DELETE', '/admin/users/a%40b.se'],
    ] as const) {
      expect((await handleApi(ctx, { method, path, authorization: null })).status).toBe(401);
    }
  });
});
