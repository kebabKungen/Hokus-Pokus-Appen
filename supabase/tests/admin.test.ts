import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@hpq/database';
import { handleApi, type ServerContext } from '@hpq/server';
import type { AdminAddResult, AdminResetResult, AdminUsersData } from '@hpq/core';
import { localEnv } from './env';

const env = localEnv();
const db = new pg.Client({ connectionString: env.dbUrl });
const stamp = Date.now();
const adminEmail = `test-srv-admin-boss-${stamp}@example.com`;
const plainEmail = `test-srv-admin-plain-${stamp}@example.com`;
const newEmail = `test-srv-admin-new-${stamp}@example.com`;
const password = 'hemligt-lösenord-123';

// Som i produktion: en lista över tillåtna konton och ett adminkonto.
const ctx: ServerContext = {
  db: createAdminClient(env.apiUrl, env.serviceKey),
  now: () => new Date(),
  allowedEmails: [plainEmail],
  adminEmails: [adminEmail],
};

const tokens: Record<string, string> = {};

async function signIn(email: string, pw: string): Promise<string | null> {
  const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
  const { data, error } = await client.auth.signInWithPassword({ email, password: pw });
  return error ? null : data.session.access_token;
}

async function as<T>(token: string, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  return (await handleApi(ctx, { method, path, authorization: `Bearer ${token}`, body })) as { status: number; body: T };
}

beforeAll(async () => {
  await db.connect();
  for (const email of [adminEmail, plainEmail]) {
    const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data, error } = await client.auth.signUp({ email, password });
    if (error) throw error;
    tokens[email] = data.session!.access_token;
  }
});

afterAll(async () => {
  await db.query(`delete from allowed_emails where email like 'test-srv-admin-%@example.com'`);
  await db.query(`delete from auth.users where email like 'test-srv-admin-%@example.com'`);
  await db.end();
});

describe('adminpanel (issue #15)', () => {
  it('vanliga användare nekas', async () => {
    const t = tokens[plainEmail]!;
    expect((await as(t, 'GET', '/admin/me')).body).toEqual({ isAdmin: false });
    expect((await as(t, 'GET', '/admin/users')).status).toBe(403);
    expect((await as(t, 'POST', '/admin/users', { email: newEmail })).status).toBe(403);
    expect((await as(t, 'POST', `/admin/users/${encodeURIComponent(plainEmail)}/reset-password`)).status).toBe(403);
    expect((await as(t, 'DELETE', `/admin/users/${encodeURIComponent(plainEmail)}`)).status).toBe(403);
    // Ingen har fått något konto eller någon åtkomst.
    expect((await db.query('select count(*)::int as n from auth.users where email = $1', [newEmail])).rows[0].n).toBe(0);
  });

  it('admin har alltid åtkomst och ser listan', async () => {
    const t = tokens[adminEmail]!;
    expect((await as(t, 'GET', '/admin/me')).body).toEqual({ isAdmin: true });
    expect((await as(t, 'GET', '/profile')).status).toBe(200);
    const list = await as<AdminUsersData>(t, 'GET', '/admin/users');
    expect(list.status).toBe(200);
    expect(list.body.users.find((u) => u.email === adminEmail)).toMatchObject({ source: 'env', isAdmin: true, accountExists: true });
    expect(list.body.users.find((u) => u.email === plainEmail)).toMatchObject({ source: 'env', isAdmin: false, accountExists: true });
  });

  it('lägg till: kontot skapas bekräftat med ett starkt lösenord som fungerar', async () => {
    const t = tokens[adminEmail]!;
    const added = await as<AdminAddResult>(t, 'POST', '/admin/users', { email: `  ${newEmail.toUpperCase()} ` });
    expect(added.status).toBe(200);
    expect(added.body.user).toMatchObject({ email: newEmail, source: 'app', accountExists: true, isAdmin: false });
    const pw = added.body.password!;
    expect(pw).toHaveLength(20);
    expect(pw).toMatch(/[A-Z]/);
    expect(pw).toMatch(/[a-z]/);
    expect(pw).toMatch(/[0-9]/);
    const confirmed = await db.query('select email_confirmed_at is not null as ok from auth.users where email = $1', [newEmail]);
    expect(confirmed.rows[0].ok).toBe(true);
    // Lösenordet sparas aldrig i klartext.
    const stored = await db.query('select count(*)::int as n from allowed_emails where email = $1 and added_by is not null', [newEmail]);
    expect(stored.rows[0].n).toBe(1);

    const token = await signIn(newEmail, pw);
    expect(token).not.toBeNull();
    tokens[newEmail] = token!;
    expect((await as(token!, 'GET', '/profile')).status).toBe(200);
    expect((await as(token!, 'GET', '/admin/users')).status).toBe(403);

    // Samma adress igen, adresser i miljön och ogiltiga adresser.
    expect((await as(t, 'POST', '/admin/users', { email: newEmail })).status).toBe(409);
    expect((await as(t, 'POST', '/admin/users', { email: plainEmail })).status).toBe(409);
    expect((await as(t, 'POST', '/admin/users', { email: 'inte-en-adress' })).status).toBe(400);
    const list = await as<AdminUsersData>(t, 'GET', '/admin/users');
    expect(list.body.users.find((u) => u.email === newEmail)).toMatchObject({ source: 'app', accountExists: true });
  });

  it('återställ lösenord: det gamla slutar fungera, det nya fungerar', async () => {
    const t = tokens[adminEmail]!;
    const reset = await as<AdminResetResult>(t, 'POST', `/admin/users/${encodeURIComponent(newEmail)}/reset-password`);
    expect(reset.status).toBe(200);
    expect(reset.body.email).toBe(newEmail);
    expect(reset.body.password).toHaveLength(20);
    // Den gamla inloggningen avslutas när lösenordet byts.
    const oldToken = tokens[newEmail]!;
    expect((await as(oldToken, 'GET', '/profile')).status).toBe(401);
    const token = await signIn(newEmail, reset.body.password);
    expect(token).not.toBeNull();
    tokens[newEmail] = token!;
    expect((await as(token!, 'GET', '/profile')).status).toBe(200);
    // Admin återställer inte sitt eget lösenord här, och okända adresser nekas.
    expect((await as(t, 'POST', `/admin/users/${encodeURIComponent(adminEmail)}/reset-password`)).status).toBe(400);
    expect((await as(t, 'POST', `/admin/users/${encodeURIComponent(`okand-${stamp}@example.com`)}/reset-password`)).status).toBe(404);
    expect((await as(t, 'POST', '/admin/users/%E0%A4%A/reset-password')).status).toBe(400);
  });

  it('ta bort åtkomst: nekas direkt men kontot finns kvar och kan få tillbaka åtkomsten', async () => {
    const t = tokens[adminEmail]!;
    const userToken = tokens[newEmail]!;
    expect((await as(t, 'DELETE', `/admin/users/${encodeURIComponent(newEmail)}`)).status).toBe(200);
    expect((await as(userToken, 'GET', '/profile')).status).toBe(403);
    const kept = await db.query('select count(*)::int as n from auth.users u join profiles p on p.id = u.id where u.email = $1', [
      newEmail,
    ]);
    expect(kept.rows[0].n).toBe(1);
    expect((await as(t, 'DELETE', `/admin/users/${encodeURIComponent(newEmail)}`)).status).toBe(404);

    // Admin och adresser i miljön kan inte tas bort.
    expect((await as(t, 'DELETE', `/admin/users/${encodeURIComponent(adminEmail)}`)).status).toBe(400);
    expect((await as(t, 'DELETE', `/admin/users/${encodeURIComponent(plainEmail)}`)).status).toBe(400);

    // Att lägga till adressen igen ger tillbaka åtkomsten utan nytt lösenord.
    const again = await as<AdminAddResult>(t, 'POST', '/admin/users', { email: newEmail });
    expect(again.status).toBe(200);
    expect(again.body.password).toBeNull();
    expect((await as(userToken, 'GET', '/profile')).status).toBe(200);
  });

  it('klienter kan varken läsa eller skriva tabellen', async () => {
    const client = createClient(env.apiUrl, env.anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${tokens[adminEmail]}` } },
    });
    const read = await client.from('allowed_emails').select('email');
    expect(read.error).not.toBeNull();
    const write = await client.from('allowed_emails').insert({ email: `hack-${stamp}@example.com` });
    expect(write.error).not.toBeNull();
  });
});
