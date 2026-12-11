import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@hpq/database';
import { handleApi, type ServerContext } from '@hpq/server';
import type { FriendsData, LeaderboardData, ShopData } from '@hpq/core';
import type { AnswerEvent, Profile, SessionPayload, SubmitAnswersResult } from '@hpq/types';
import { localEnv } from './env';

const env = localEnv();
const db = new pg.Client({ connectionString: env.dbUrl });
const ctx: ServerContext = { db: createAdminClient(env.apiUrl, env.serviceKey), now: () => new Date() };

interface User {
  id: string;
  token: string;
}
const users: User[] = [];

async function as<T>(u: User, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  return (await handleApi(ctx, { method, path, authorization: `Bearer ${u.token}`, body })) as { status: number; body: T };
}
const giveXp = (u: User, amount: number) =>
  db.query(
    `insert into xp_transactions (user_id, amount, reason, source_type, source_id, rule_version, local_date)
     values ($1, $2, 'achievement', 'test', $3, 'test', current_date)`,
    [u.id, amount, randomUUID()],
  );
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/Stockholm' });

beforeAll(async () => {
  await db.connect();
  for (const tag of ['a', 'b']) {
    const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data, error } = await client.auth.signUp({
      email: `test-srv-shop-${tag}-${Date.now()}@example.com`,
      password: 'hemligt-lösenord-123',
    });
    if (error) throw error;
    await db.query('update profiles set username = $2 where id = $1', [data.user!.id, `butik_${tag}${Date.now().toString().slice(-6)}`]);
    users.push({ id: data.user!.id, token: data.session!.access_token });
  }
});

afterAll(async () => {
  await db.query(`delete from auth.users where email like 'test-srv-shop-%@example.com'`);
  await db.end();
});

describe('butik (issue #11)', () => {
  it('ny användare: saldo 0, standardval utrustade', async () => {
    const [a] = users as [User];
    const res = await as<ShopData>(a, 'GET', '/shop');
    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ balance: 0, earned: 0, bonus: 0, spent: 0, cosmetics: {}, themePreset: null });
    expect(res.body.streak).toMatchObject({ days: 0, multiplier: 1 });
    const avatar = res.body.items.find((i) => i.code === 'avatar-initial')!;
    expect(avatar).toMatchObject({ owned: true, equipped: true, price: 0 });
    expect(res.body.items.find((i) => i.code === 'ram-brons')).toMatchObject({ owned: false, equipped: false, unlocked: true });
    expect(res.body.items.find((i) => i.code === 'titel-topp-1')).toMatchObject({ unlocked: false, rare: true });
  });

  it('köp drar från saldot men inte från intjänad XP, nivå eller topplistan', async () => {
    const [a] = users as [User];
    expect((await as(a, 'POST', '/shop/buy', { code: 'ram-brons' })).status).toBe(409);
    await giveXp(a, 1000);
    const lbBefore = (await as<LeaderboardData>(a, 'GET', '/leaderboard/week')).body.rows.find((r) => r.userId === a.id)!;
    const bought = await as<ShopData>(a, 'POST', '/shop/buy', { code: 'ram-silver' });
    expect(bought.status).toBe(200);
    expect(bought.body).toMatchObject({ balance: 200, earned: 1000, spent: 800 });
    expect(bought.body.items.find((i) => i.code === 'ram-silver')).toMatchObject({ owned: true, equipped: false });
    const profile = await as<Profile>(a, 'GET', '/profile');
    expect(profile.body.xpTotal).toBe(1000);
    expect(profile.body.ownedItems).toEqual(['ram-silver']);
    const lbAfter = (await as<LeaderboardData>(a, 'GET', '/leaderboard/week')).body.rows.find((r) => r.userId === a.id)!;
    expect(lbAfter.xp).toBe(lbBefore.xp);
    // Saldot räcker inte, redan ägd, okänd kod och gratis standard.
    expect((await as<{ error: string }>(a, 'POST', '/shop/buy', { code: 'ram-guld' })).status).toBe(409);
    expect((await as(a, 'POST', '/shop/buy', { code: 'ram-silver' })).status).toBe(409);
    expect((await as(a, 'POST', '/shop/buy', { code: 'finns-inte' })).status).toBe(404);
    expect((await as(a, 'POST', '/shop/buy', { code: 'avatar-initial' })).status).toBe(409);
    // Krav som inte är uppfyllt.
    await giveXp(a, 5000);
    expect((await as(a, 'POST', '/shop/buy', { code: 'ram-klubb-18' })).status).toBe(403);
    expect((await as(a, 'POST', '/shop/buy', { code: 'titel-flitens-mastare' })).status).toBe(403);
  });

  it('parallella köp spenderar inte samma saldo två gånger', async () => {
    const [, b] = users as [User, User];
    await giveXp(b, 1000);
    const results = await Promise.all([
      as(b, 'POST', '/shop/buy', { code: 'ram-silver' }),
      as(b, 'POST', '/shop/buy', { code: 'ram-silver' }),
      as(b, 'POST', '/shop/buy', { code: 'avatar-lejon' }),
      as(b, 'POST', '/shop/buy', { code: 'avatar-drake' }),
    ]);
    const shop = (await as<ShopData>(b, 'GET', '/shop')).body;
    expect(shop.balance).toBeGreaterThanOrEqual(0);
    expect(shop.balance).toBe(1000 - shop.spent);
    const owned = (await db.query('select item_code, price from user_items where user_id = $1', [b.id])).rows as {
      item_code: string;
      price: number;
    }[];
    expect(owned.reduce((s, r) => s + r.price, 0)).toBe(shop.spent);
    expect(owned.filter((r) => r.item_code === 'ram-silver').length).toBeLessThanOrEqual(1);
    expect(results.filter((r) => r.status === 200).length).toBe(owned.length);
    expect(shop.spent).toBeLessThanOrEqual(1000);
  });

  it('utrustning kräver ägande; temat kräver köp', async () => {
    const [a] = users as [User];
    expect((await as(a, 'POST', '/shop/equip', { slot: 'frame', code: 'ram-guld' })).status).toBe(403);
    expect((await as(a, 'POST', '/shop/equip', { slot: 'avatar', code: 'ram-silver' })).status).toBe(400);
    const eq = await as<ShopData>(a, 'POST', '/shop/equip', { slot: 'frame', code: 'ram-silver' });
    expect(eq.status).toBe(200);
    expect(eq.body.cosmetics).toEqual({ frame: 'ram-silver' });
    expect(eq.body.items.find((i) => i.code === 'ram-silver')!.equipped).toBe(true);
    // Standardval tar bort platsen.
    expect((await as<ShopData>(a, 'POST', '/shop/equip', { slot: 'avatar', code: 'avatar-initial' })).body.cosmetics).toEqual({
      frame: 'ram-silver',
    });
    // Temat: inte köpt → 403, både via butiken och profilen.
    expect((await as(a, 'POST', '/shop/equip', { slot: 'theme', code: 'tema-cyberpunk' })).status).toBe(403);
    expect((await as(a, 'PATCH', '/profile', { appearance: { preset: 'cyberpunk' } })).status).toBe(403);
    expect((await as(a, 'PATCH', '/profile', { appearance: { preset: 'galax' } })).status).toBe(200);
    expect((await as(a, 'POST', '/shop/buy', { code: 'tema-cyberpunk' })).status).toBe(200);
    const th = await as<ShopData>(a, 'POST', '/shop/equip', { slot: 'theme', code: 'tema-cyberpunk' });
    expect(th.body.themePreset).toBe('cyberpunk');
    expect((await as<Profile>(a, 'GET', '/profile')).body.appearance).toEqual({ preset: 'cyberpunk' });
    expect((await as(a, 'PATCH', '/profile', { appearance: { preset: 'cyberpunk', primary: { h: 10, s: 50, v: 90 } } })).status).toBe(200);
  });

  it('andra ser ram och emote; klienten kan inte skriva själv', async () => {
    const [a, b] = users as [User, User];
    await db.query(
      `insert into friendships (user_a, user_b) values (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid)) on conflict do nothing`,
      [a.id, b.id],
    );
    await as(a, 'POST', '/shop/buy', { code: 'emote-eld' });
    expect((await as(a, 'POST', '/shop/equip', { slot: 'emote', code: 'emote-eld' })).status).toBe(200);
    expect((await as(a, 'POST', `/friends/${b.id}/cheer`)).status).toBe(200);
    const friends = (await as<FriendsData>(b, 'GET', '/friends')).body;
    const fa = friends.friends.find((f) => f.userId === a.id)!;
    expect(fa.cosmetics).toEqual({ frame: 'ram-silver' });
    const dash = (await as<{ friendsActivity: { kind: string; text: string }[] }>(b, 'GET', '/dashboard')).body;
    expect(dash.friendsActivity.some((x) => x.kind === 'cheer' && x.text.startsWith('🔥'))).toBe(true);

    const authed = createClient(env.apiUrl, env.anonKey, {
      global: { headers: { Authorization: `Bearer ${a.token}` } },
      auth: { persistSession: false },
    });
    const w = await authed
      .from('wallet_entries')
      .insert({ user_id: a.id, amount: 99999, kind: 'streak_bonus', source_id: 'fusk', local_date: today() });
    expect(w.error).not.toBeNull();
    const ui = await authed.from('user_items').insert({ user_id: a.id, item_code: 'ram-diamant', price: 0 });
    expect(ui.error).not.toBeNull();
    const pr = await authed
      .from('profiles')
      .update({ cosmetics: { frame: 'ram-diamant' } })
      .eq('id', a.id)
      .select('cosmetics');
    expect(pr.error !== null || (pr.data ?? []).length === 0).toBe(true);
    const rpc = await authed.rpc('purchase_item', { p_user: a.id, p_code: 'ram-diamant', p_price: 0, p_date: today() });
    expect(rpc.error).not.toBeNull();
    // Egna rader går att läsa, andras inte.
    const items = await authed.from('user_items').select('user_id');
    expect((items.data ?? []).length).toBeGreaterThan(0);
    expect((items.data ?? []).every((r) => r.user_id === a.id)).toBe(true);
    const others = await authed.from('wallet_entries').select('user_id');
    expect((others.data ?? []).every((r) => r.user_id === a.id)).toBe(true);
    expect((await db.query(`select cosmetics from profiles where id = $1`, [a.id])).rows[0].cosmetics.frame).toBe('ram-silver');
  });

  it('streakbonus ges en gång per svar och bara till saldot', async () => {
    const [a] = users as [User];
    // 9 dagars streak före i dag → i dag dag 10 = ×1,5.
    const t = today();
    for (let i = 1; i <= 9; i++) {
      await db.query(
        `insert into streak_days (user_id, date, answers, active) values ($1, ($2::date - $3::int), 5, true) on conflict (user_id, date) do update set active = true`,
        [a.id, t, i],
      );
    }
    const s = (await as<SessionPayload>(a, 'POST', '/sessions', { mode: 'quick', questionCount: 5 })).body;
    const answers: AnswerEvent[] = [];
    for (const q of s.questions) {
      const key = (await db.query('select correct_option_id from answer_keys where question_id = $1', [q.id])).rows[0].correct_option_id;
      answers.push({
        id: randomUUID(),
        sessionId: s.id,
        questionId: q.id,
        questionVersion: q.version,
        selectedOptionId: key,
        timeSpentMs: 30000,
        answeredAt: new Date().toISOString(),
      });
    }
    const before = (await as<ShopData>(a, 'GET', '/shop')).body;
    const res = await as<SubmitAnswersResult>(a, 'POST', '/answers', { answers });
    expect(res.status).toBe(200);
    expect(res.body.streakMultiplier).toBe(1.5);
    const answerXp = (
      await db.query(
        `select coalesce(sum(amount),0)::int as n from xp_transactions where user_id = $1 and reason = 'answer' and source_id = any($2)`,
        [a.id, answers.map((x) => x.id)],
      )
    ).rows[0].n as number;
    expect(answerXp).toBeGreaterThan(0);
    expect(res.body.bonusGained).toBe(
      (await db.query(`select coalesce(sum(amount),0)::int as n from wallet_entries where user_id = $1 and kind = 'streak_bonus'`, [a.id]))
        .rows[0].n,
    );
    expect(res.body.bonusGained!).toBeGreaterThan(0);
    expect(res.body.bonusGained!).toBeLessThanOrEqual(Math.ceil(answerXp * 0.5) + answers.length);
    // Samma svar igen ger ingen ny bonus.
    const again = await as<SubmitAnswersResult>(a, 'POST', '/answers', { answers });
    expect(again.body.bonusGained ?? 0).toBe(0);
    const after = (await as<ShopData>(a, 'GET', '/shop')).body;
    expect(after.bonus - before.bonus).toBe(res.body.bonusGained);
    expect(after.earned - before.earned).toBe(res.body.xpGained);
    // Bonusen finns inte i xp_transactions.
    expect(
      (await db.query(`select count(*)::int as n from xp_transactions where user_id = $1 and source_type = 'streak_bonus'`, [a.id])).rows[0]
        .n,
    ).toBe(0);
  });
});
