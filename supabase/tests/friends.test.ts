import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@hpq/database';
import { decideWinner, handleApi, type ServerContext } from '@hpq/server';
import type { AnalysisData, ChallengeView, DashboardData, FriendsData, LeaderboardData } from '@hpq/core';
import type { AnswerEvent, SessionPayload, SessionResult } from '@hpq/types';
import { localEnv } from './env';

const env = localEnv();
const db = new pg.Client({ connectionString: env.dbUrl });
let clock = new Date();
const ctx: ServerContext = { db: createAdminClient(env.apiUrl, env.serviceKey), now: () => clock };

interface User {
  id: string;
  token: string;
  username: string;
}
const users: User[] = [];

async function as<T>(u: User, method: string, path: string, body?: unknown): Promise<{ status: number; body: T }> {
  return (await handleApi(ctx, { method, path, authorization: `Bearer ${u.token}`, body })) as { status: number; body: T };
}

async function answer(u: User, s: SessionPayload, correct: number, timeMs = 20000) {
  const answers: AnswerEvent[] = [];
  for (const [i, q] of s.questions.entries()) {
    const key = (await db.query('select correct_option_id from answer_keys where question_id = $1', [q.id])).rows[0].correct_option_id;
    answers.push({
      id: randomUUID(),
      sessionId: s.id,
      questionId: q.id,
      questionVersion: q.version,
      selectedOptionId: i < correct ? key : q.options.find((o) => o.id !== key)!.id,
      timeSpentMs: timeMs,
      answeredAt: clock.toISOString(),
    });
  }
  expect((await as(u, 'POST', '/answers', { answers })).status).toBe(200);
}

beforeAll(async () => {
  await db.connect();
  for (const tag of ['a', 'b', 'c']) {
    const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data, error } = await client.auth.signUp({ email: `test-srv-friend-${tag}-${Date.now()}@example.com`, password: 'hemligt-lösenord-123' });
    if (error) throw error;
    const username = `vän_${tag}${Date.now().toString().slice(-6)}`;
    await db.query('update profiles set username = $2, display_name = $3 where id = $1', [data.user!.id, username, `Vän ${tag.toUpperCase()}`]);
    users.push({ id: data.user!.id, token: data.session!.access_token, username });
  }
});

afterAll(async () => {
  await db.query(`delete from auth.users where email like 'test-srv-friend-%@example.com'`);
  await db.end();
});

describe('vänner', () => {
  it('förfrågan, accept, avböj, ömsesidig förfrågan och hälsning', async () => {
    const [a, b, c] = users as [User, User, User];
    expect((await as(a, 'POST', '/friends/requests', { username: 'finns_inte_alls' })).status).toBe(404);
    expect((await as(a, 'POST', '/friends/requests', { username: a.username })).status).toBe(400);

    // A → B, B accepterar (användarnamnet är skiftlägesokänsligt och kan ha @).
    const sent = await as<FriendsData>(a, 'POST', '/friends/requests', { username: `@${b.username.toUpperCase()}` });
    expect(sent.status).toBe(200);
    expect(sent.body.outgoing.map((r) => r.person.userId)).toEqual([b.id]);
    const inbox = await as<FriendsData>(b, 'GET', '/friends');
    expect(inbox.body.incoming).toHaveLength(1);
    // A kan inte svara på B:s inkorg.
    expect((await as(a, 'POST', `/friends/requests/${inbox.body.incoming[0]!.id}/accept`)).status).toBe(404);
    const accepted = await as<FriendsData>(b, 'POST', `/friends/requests/${inbox.body.incoming[0]!.id}/accept`);
    expect(accepted.body.friends.map((f) => f.userId)).toEqual([a.id]);
    expect(accepted.body.friends[0]!.displayName).toBe('Vän A');
    expect((await as(a, 'POST', '/friends/requests', { username: b.username })).status).toBe(409);

    // C → A avböjs; A → C blir sedan en ny förfrågan, och C:s nya förfrågan gör dem till vänner direkt.
    await as(c, 'POST', '/friends/requests', { username: a.username });
    const reqId = (await as<FriendsData>(a, 'GET', '/friends')).body.incoming[0]!.id;
    expect((await as<FriendsData>(a, 'POST', `/friends/requests/${reqId}/decline`)).body.friends).toHaveLength(1);
    await as(a, 'POST', '/friends/requests', { username: c.username });
    const mutual = await as<FriendsData>(c, 'POST', '/friends/requests', { username: a.username });
    expect(mutual.body.friends.map((f) => f.userId)).toEqual([a.id]);

    // B och C är inte vänner: ingen hälsning, ingen tävling, ingen topplisterad.
    expect((await as(b, 'POST', `/friends/${c.id}/cheer`)).status).toBe(404);
    expect((await as(b, 'POST', '/challenges', { friendId: c.id, kind: 'week_duel' })).status).toBe(404);
    const lbB = await as<LeaderboardData>(b, 'GET', '/leaderboard/week');
    expect(lbB.body.rows.map((r) => r.userId).sort()).toEqual([a.id, b.id].sort());

    // Hälsning: en per dag, syns för mottagaren och på startsidan.
    const cheered = await as<FriendsData>(b, 'POST', `/friends/${a.id}/cheer`);
    expect(cheered.body.friends.find((f) => f.userId === a.id)!.cheeredToday).toBe(true);
    expect((await as(b, 'POST', `/friends/${a.id}/cheer`)).status).toBe(409);
    expect((await as<FriendsData>(a, 'GET', '/friends')).body.cheers.map((x) => x.from.userId)).toEqual([b.id]);
    const dash = await as<DashboardData>(a, 'GET', '/dashboard');
    expect(dash.body.friendsActivity.some((x) => x.kind === 'cheer' && x.from.userId === b.id)).toBe(true);

    // Ogiltigt ID ger 404, inte 500.
    expect((await as(a, 'POST', '/friends/inte-ett-id/cheer')).status).toBe(404);
    // Klienter kan inte läsa andras hälsningar direkt.
    const anon = createClient(env.apiUrl, env.anonKey);
    expect((await anon.from('friend_cheers').select('*')).data ?? []).toHaveLength(0);
  });

  it('topplistan räknar minuter, svar och XP för mig och mina vänner', async () => {
    const [a, b] = users as [User, User];
    const s = await as<SessionPayload>(a, 'POST', '/sessions', { mode: 'quick', questionCount: 3 });
    await answer(a, s.body, 2, 60_000);
    const lb = await as<LeaderboardData>(b, 'GET', '/leaderboard/week');
    const rowA = lb.body.rows.find((r) => r.userId === a.id)!;
    expect(rowA.minutes).toBe(3);
    expect(rowA.answers).toBe(3);
    expect(rowA.correct).toBe(2);
    expect(rowA.xp).toBeGreaterThan(0);
    expect(lb.body.rows[0]!.userId).toBe(a.id);
    expect(lb.body.rows[0]!.rank).toBe(1);
    expect(lb.body.rows.find((r) => r.userId === b.id)!.isMe).toBe(true);
    await as(a, 'POST', `/sessions/${s.body.id}/finish`);
    const friendsOfB = await as<FriendsData>(b, 'GET', '/friends');
    expect(friendsOfB.body.friends.find((f) => f.userId === a.id)!.minutesThisWeek).toBe(3);
  });

  it('global topplista: alla syns utan att vara vänner, man kan dölja sig (issue #6)', async () => {
    const [a, b, c] = users as [User, User, User];
    // B och C är inte vänner, men C ser B och A globalt. A har pluggat 3 minuter (testet ovan).
    const lbC = await as<LeaderboardData>(c, 'GET', '/leaderboard/global/week');
    expect(lbC.status).toBe(200);
    expect(lbC.body.scope).toBe('global');
    expect(lbC.body.hiddenMe).toBe(false);
    const ids = lbC.body.rows.map((r) => r.userId);
    for (const u of [a, b, c]) expect(ids).toContain(u.id);
    expect(lbC.body.total).toBeGreaterThanOrEqual(3);
    const rowA = lbC.body.rows.find((r) => r.userId === a.id)!;
    expect(rowA.minutes).toBe(3);
    expect(rowA.rank).toBeLessThan(lbC.body.rows.find((r) => r.userId === b.id)!.rank);
    expect(lbC.body.rows.filter((r) => r.isMe).map((r) => r.userId)).toEqual([c.id]);
    // Rangordningen är sorterad och bara namn lämnas ut, aldrig e-post.
    const ranks = lbC.body.rows.map((r) => r.rank);
    expect([...ranks].sort((x, y) => x - y)).toEqual(ranks);
    expect(JSON.stringify(lbC.body)).not.toContain('@example.com');
    expect(Object.keys(rowA).sort()).toEqual(['answers', 'correct', 'cosmetics', 'displayName', 'isMe', 'minutes', 'rank', 'username', 'userId', 'xp'].sort());

    // C döljer sig: B ser inte C längre, men C ser sin egen placering och vänlistan påverkas inte.
    const patched = await as<{ hideFromGlobal: boolean }>(c, 'PATCH', '/profile', { hideFromGlobal: true });
    expect(patched.status).toBe(200);
    expect(patched.body.hideFromGlobal).toBe(true);
    expect((await as<LeaderboardData>(b, 'GET', '/leaderboard/global/week')).body.rows.map((r) => r.userId)).not.toContain(c.id);
    const own = await as<LeaderboardData>(c, 'GET', '/leaderboard/global/month');
    expect(own.body.hiddenMe).toBe(true);
    expect(own.body.rows.find((r) => r.isMe)?.userId).toBe(c.id);
    expect((await as<LeaderboardData>(a, 'GET', '/leaderboard/week')).body.rows.map((r) => r.userId)).toContain(c.id);

    // Synlig igen.
    await as(c, 'PATCH', '/profile', { hideFromGlobal: false });
    expect((await as<LeaderboardData>(b, 'GET', '/leaderboard/global/week')).body.rows.map((r) => r.userId)).toContain(c.id);
    // Vänlistan har scope friends; okänd period ger 404.
    expect((await as<LeaderboardData>(b, 'GET', '/leaderboard/week')).body.scope).toBe('friends');
    expect((await as(b, 'GET', '/leaderboard/global/year')).status).toBe(404);
    // Klienter kan inte läsa andras profiler direkt.
    const client = createClient(env.apiUrl, env.anonKey, { global: { headers: { Authorization: `Bearer ${b.token}` } } });
    expect(((await client.from('profiles').select('id')).data ?? []).map((r) => r.id)).toEqual([b.id]);
  });

  it('samma frågor: båda spelar, flest rätt vinner, XP en gång', async () => {
    const [a, b] = users as [User, User];
    const created = await as<ChallengeView>(a, 'POST', '/challenges', { friendId: b.id, kind: 'same_questions', count: 5 });
    expect(created.status).toBe(200);
    expect(created.body.questionCount).toBe(5);
    const id = created.body.id;
    // B ser inbjudan på startsidan.
    expect((await as<DashboardData>(b, 'GET', '/dashboard')).body.friendsActivity.some((x) => x.challengeId === id)).toBe(true);

    const sa = await as<SessionPayload>(a, 'POST', `/challenges/${id}/start`);
    const sb = await as<SessionPayload>(b, 'POST', `/challenges/${id}/start`);
    expect(sa.body.mode).toBe('challenge');
    expect(sa.body.questions.map((q) => q.id)).toEqual(sb.body.questions.map((q) => q.id));
    // Att starta igen ger samma pass.
    expect((await as<SessionPayload>(a, 'POST', `/challenges/${id}/start`)).body.id).toBe(sa.body.id);
    // Efter start kan man inte avböja.
    expect((await as(a, 'POST', `/challenges/${id}/decline`)).status).toBe(409);

    await answer(a, sa.body, 4);
    await as<SessionResult>(a, 'POST', `/sessions/${sa.body.id}/finish`);
    let view = (await as<ChallengeView[]>(a, 'GET', '/challenges')).body.find((c) => c.id === id)!;
    expect(view.status).toBe('running');
    expect(view.participants.find((p) => p.isMe)!.score).toBe(4);

    await answer(b, sb.body, 3);
    await as<SessionResult>(b, 'POST', `/sessions/${sb.body.id}/finish`);
    const xpBefore = (await db.query(`select coalesce(sum(amount),0)::int as n from xp_transactions where user_id = $1 and reason = 'challenge_win'`, [a.id])).rows[0].n;
    view = (await as<ChallengeView[]>(b, 'GET', '/challenges')).body.find((c) => c.id === id)!;
    expect(view.status).toBe('finished');
    expect(view.winnerId).toBe(a.id);
    // Läses igen: ingen extra XP.
    await as(a, 'GET', '/challenges');
    const xpAfter = (await db.query(`select coalesce(sum(amount),0)::int as n from xp_transactions where user_id = $1 and reason = 'challenge_win'`, [a.id])).rows[0].n;
    expect(xpAfter).toBe(50);
    expect(xpBefore).toBe(0);
  });

  it('veckoduell: ställning under veckan, avgörs när veckan gått, och kan avböjas', async () => {
    const [a, , c] = users as [User, User, User];
    const start = new Date();
    clock = start;
    const duel = await as<ChallengeView>(a, 'POST', '/challenges', { friendId: c.id, kind: 'week_duel' });
    expect(duel.body.status).toBe('running');
    expect((await as(a, 'POST', `/challenges/${duel.body.id}/start`)).status).toBe(400);

    clock = new Date(start.getTime() + 60 * 60 * 1000);
    const sc = await as<SessionPayload>(c, 'POST', '/sessions', { mode: 'quick', questionCount: 3 });
    await answer(c, sc.body, 3);
    const mid = (await as<ChallengeView[]>(a, 'GET', '/challenges')).body.find((x) => x.id === duel.body.id)!;
    expect(mid.participants.find((p) => p.userId === c.id)!.score).toBe(3);
    expect(mid.participants.find((p) => p.userId === a.id)!.score).toBe(0);

    clock = new Date(start.getTime() + 8 * 86_400_000);
    const done = (await as<ChallengeView[]>(c, 'GET', '/challenges')).body.find((x) => x.id === duel.body.id)!;
    expect(done.status).toBe('finished');
    expect(done.winnerId).toBe(c.id);
    const xp = (await db.query(`select count(*)::int as n from xp_transactions where user_id = $1 and reason = 'challenge_win' and source_id = $2`, [c.id, duel.body.id])).rows[0].n;
    expect(xp).toBe(1);

    // En ny duell som C avböjer blir avbruten.
    const second = await as<ChallengeView>(a, 'POST', '/challenges', { friendId: c.id, kind: 'week_duel' });
    const declined = await as<ChallengeView>(c, 'POST', `/challenges/${second.body.id}/decline`);
    expect(declined.body.status).toBe('cancelled');
    expect(declined.body.winnerId).toBeNull();
    clock = new Date();
  });

  it('vinnarregler', () => {
    expect(decideWinner('same_questions', [
      { userId: 'a', score: 5, timeMs: 1000, finished: true },
      { userId: 'b', score: 5, timeMs: 900, finished: true },
    ])).toEqual({ winnerId: 'b', draw: false });
    expect(decideWinner('same_questions', [
      { userId: 'a', score: 5, timeMs: 1000, finished: true },
      { userId: 'b', score: 5, timeMs: 1000, finished: true },
    ])).toEqual({ winnerId: null, draw: true });
    expect(decideWinner('week_duel', [
      { userId: 'a', score: 2, timeMs: null, finished: true },
      { userId: 'b', score: 2, timeMs: null, finished: true },
    ])).toEqual({ winnerId: null, draw: true });
    // Den som inte spelat klart när tiden gått ut förlorar.
    expect(decideWinner('same_questions', [
      { userId: 'a', score: 1, timeMs: 1000, finished: true },
      { userId: 'b', score: null, timeMs: null, finished: false },
    ])).toEqual({ winnerId: 'a', draw: false });
  });
});

describe('utseende (issue #7)', () => {
  it('sparas i profilen, valideras och kan återställas', async () => {
    const [a] = users as [User];
    const galax = { preset: 'galax', primary: { h: 120, s: 80, v: 90 }, background: null };
    const saved = await as<{ appearance: unknown }>(a, 'PATCH', '/profile', { appearance: galax });
    expect(saved.status).toBe(200);
    expect(saved.body.appearance).toEqual(galax);
    expect((await as<{ appearance: unknown }>(a, 'GET', '/profile')).body.appearance).toEqual(galax);
    // Ogiltiga värden stoppas.
    for (const bad of [
      { preset: 'galax', primary: { h: 400, s: 10, v: 10 } },
      { preset: 'Galax!' },
      { preset: 'galax', extra: 'x' },
      { preset: 'galax', background: { h: 1, s: 1 } },
    ]) {
      expect((await as(a, 'PATCH', '/profile', { appearance: bad })).status).toBe(400);
    }
    expect((await as<{ appearance: unknown }>(a, 'GET', '/profile')).body.appearance).toEqual(galax);
    // null = standard.
    expect((await as<{ appearance: unknown }>(a, 'PATCH', '/profile', { appearance: null })).body.appearance).toBeNull();
  });
});

describe('adaptiv träning (issue #9)', () => {
  it('pass anpassas efter nivån i delprov med egna svar, men inte vid vald svårighet', async () => {
    const [a] = users as [User];
    // A har svarat och avslutat pass i testerna ovan, så ett estimat finns.
    const answered = (
      await db.query(
        `select distinct section from practice_answers pa join practice_sessions ps on ps.id = pa.session_id where pa.user_id = $1 and ps.mode <> 'ai_practice'`,
        [a.id],
      )
    ).rows.map((r) => r.section as string);
    expect(answered.length).toBeGreaterThan(0);
    const quick = await as<SessionPayload>(a, 'POST', '/sessions', { mode: 'quick', questionCount: 5 });
    expect(quick.status).toBe(200);
    expect(quick.body.adaptive).toBeDefined();
    const levels = Object.entries(quick.body.adaptive!);
    expect(levels.length).toBeGreaterThan(0);
    for (const [section, level] of levels) {
      expect(answered).toContain(section);
      expect(['easier', 'normal', 'harder']).toContain(level);
    }
    // Sparas och visas igen när passet hämtas.
    expect((await as<SessionPayload>(a, 'GET', `/sessions/${quick.body.id}`)).body.adaptive).toEqual(quick.body.adaptive);
    // Egen svårighetsgrad och repetition är inte adaptiva.
    expect((await as<SessionPayload>(a, 'POST', '/sessions', { mode: 'quick', questionCount: 5, difficulty: 'easy' })).body.adaptive).toBeUndefined();
    // En ny användare utan svar får vanligt urval.
    const fresh = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data } = await fresh.auth.signUp({ email: `test-srv-friend-ny-${Date.now()}@example.com`, password: 'hemligt-lösenord-123' });
    const n: User = { id: data.user!.id, token: data.session!.access_token, username: 'ny' };
    const s = await as<SessionPayload>(n, 'POST', '/sessions', { mode: 'quick', questionCount: 5 });
    expect(s.status).toBe(200);
    expect(s.body.adaptive).toBeUndefined();
  });
});

describe('analys (issue #10)', () => {
  it('räknar från användarens egna svar', async () => {
    const [a] = users as [User];
    const res = await as<AnalysisData>(a, 'GET', '/analysis');
    expect(res.status).toBe(200);
    const x = res.body;
    const rows = (
      await db.query(
        `select pa.is_correct, pa.time_spent_ms, q.passage_id is not null as has_passage
         from practice_answers pa join questions q on q.id = pa.question_id where pa.user_id = $1`,
        [a.id],
      )
    ).rows as { is_correct: boolean; time_spent_ms: number; has_passage: boolean }[];
    expect(rows.length).toBeGreaterThan(0);
    expect(x.answers).toBe(rows.length);
    expect(x.errors.wrong).toBe(rows.filter((r) => !r.is_correct).length);
    expect(x.errors.rushed + x.errors.slow + x.errors.other).toBe(x.errors.wrong);
    expect(x.errors.passage.answers).toBe(rows.filter((r) => r.has_passage).length);
    expect(x.errors.passage.answers + x.errors.standalone.answers).toBe(rows.length);
    // Heatmapen täcker 8 veckor och alla svar ligger i fönstret (testklockan är nära nu).
    expect(x.heatmap.weeks).toHaveLength(8);
    const inMap = x.heatmap.rows.reduce((s, r) => s + r.cells.reduce((t, c) => t + c.answers, 0), 0);
    expect(inMap).toBe(rows.length);
    expect(x.time.reduce((s, t) => s + t.answers, 0)).toBe(rows.length);
    for (const t of x.time) expect(t.budgetSec).toBeGreaterThan(0);
    // För kort historik för prognos.
    expect(['ok', 'insufficient']).toContain(x.forecast.status);
    expect(x.studyPlan.status).toBe('insufficient');
  });

  it('ny användare får tomma värden', async () => {
    const fresh = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data } = await fresh.auth.signUp({ email: `test-srv-friend-analys-${Date.now()}@example.com`, password: 'hemligt-lösenord-123' });
    const n: User = { id: data.user!.id, token: data.session!.access_token, username: 'analys' };
    const res = await as<AnalysisData>(n, 'GET', '/analysis');
    expect(res.status).toBe(200);
    expect(res.body.answers).toBe(0);
    expect(res.body.time).toEqual([]);
    expect(res.body.forecast.status).toBe('insufficient');
    expect(res.body.heatmap.rows.every((r) => r.cells.every((c) => c.accuracy === null))).toBe(true);
    expect((await handleApi(ctx, { method: 'GET', path: '/analysis', authorization: null })).status).toBe(401);
  });
});
