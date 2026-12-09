import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@hpq/database';
import { handleApi, isAllowedEmail, parseAllowedEmails, type ServerContext } from '@hpq/server';
import { AIClient, MockProvider, type GenerateRequest } from '@hpq/ai';
import type { QuestionExplanation } from '@hpq/core';
import type { AnswerEvent, SessionPayload, SessionResult, SubmitAnswersResult } from '@hpq/types';
import type { DashboardData, ProgressData, StatsData } from '@hpq/core';
import { localEnv } from './env';

const env = localEnv();
const db = new pg.Client({ connectionString: env.dbUrl });
let clock = new Date();
const ctx: ServerContext = { db: createAdminClient(env.apiUrl, env.serviceKey), now: () => clock };
let token: string;
let userId: string;

async function api<T>(method: string, path: string, body?: unknown, auth = true): Promise<{ status: number; body: T }> {
  const res = await handleApi(ctx, { method, path, authorization: auth ? `Bearer ${token}` : null, body });
  return res as { status: number; body: T };
}

async function keyFor(questionId: string): Promise<string> {
  const r = await db.query('select correct_option_id from answer_keys where question_id = $1', [questionId]);
  return r.rows[0].correct_option_id;
}

/** Besvarar alla frågor i ett pass; `correctShare` styr andel rätt. */
async function answerAll(s: SessionPayload, correctShare = 1): Promise<SubmitAnswersResult> {
  const answers: AnswerEvent[] = [];
  for (const [i, q] of s.questions.entries()) {
    const right = await keyFor(q.id);
    const wrong = q.options.find((o) => o.id !== right)!.id;
    answers.push({
      id: randomUUID(),
      sessionId: s.id,
      questionId: q.id,
      questionVersion: q.version,
      selectedOptionId: i < Math.round(s.questions.length * correctShare) ? right : wrong,
      timeSpentMs: 30000,
      answeredAt: clock.toISOString(),
    });
  }
  const res = await api<SubmitAnswersResult>('POST', '/answers', { answers });
  expect(res.status).toBe(200);
  return res.body;
}

beforeAll(async () => {
  await db.connect();
  const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
  const email = `test-srv-${Date.now()}@example.com`;
  const { data, error } = await client.auth.signUp({ email, password: 'hemligt-lösenord-123' });
  if (error) throw error;
  token = data.session!.access_token;
  userId = data.user!.id;
});

afterAll(async () => {
  await db.query(`delete from auth.users where email like 'test-srv-%@example.com'`);
  await db.query(`delete from daily_challenges`);
  await db.query(`delete from ai_evaluations where model = 'mock'`);
  await db.end();
});

describe('API', () => {
  it('kräver inloggning', async () => {
    expect((await api('GET', '/dashboard', undefined, false)).status).toBe(401);
    const bad = await handleApi(ctx, { method: 'GET', path: '/dashboard', authorization: 'Bearer skräp' });
    expect(bad.status).toBe(401);
  });

  it('validerar indata', async () => {
    const r = await api<{ error: string }>('POST', '/sessions', { mode: 'nonsens' });
    expect(r.status).toBe(400);
    expect((await api('GET', '/okand')).status).toBe(404);
    expect((await api('GET', '/sessions/inte-ett-id')).status).toBe(404);
  });

  it('dashboard för ny användare', async () => {
    const r = await api<DashboardData>('GET', '/dashboard');
    expect(r.status).toBe(200);
    expect(r.body.estimate.sufficient).toBe(false);
    expect(r.body.streak.current).toBe(0);
    expect(r.body.bank.testDataOnly).toBe(true);
    expect(r.body.bank.total).toBeGreaterThan(50);
    expect(r.body.recommendation).not.toBeNull();
  });

  it('uppdaterar profil', async () => {
    const r = await api<{ targetScore: number; username: string }>('PATCH', '/profile', { targetScore: 1.5, username: 'magikern', onboardingCompleted: true });
    expect(r.status).toBe(200);
    expect(r.body.targetScore).toBe(1.5);
    expect((await api('PATCH', '/profile', { targetScore: 1.53 })).status).toBe(400);
  });

  let session: SessionPayload;
  it('skapar snabbträning utan facit', async () => {
    const r = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 8, sections: ['XYZ', 'ORD'] });
    expect(r.status).toBe(200);
    session = r.body;
    expect(session.items).toHaveLength(8);
    expect(session.questions).toHaveLength(8);
    expect(JSON.stringify(session)).not.toMatch(/correct/i);
    expect(session.questions.every((q) => q.provenance === 'TEST')).toBe(true);
  });

  it('rättar svar, ger XP och är idempotent', async () => {
    const q = session.questions[0]!;
    const right = await keyFor(q.id);
    const ev: AnswerEvent = {
      id: randomUUID(), sessionId: session.id, questionId: q.id, questionVersion: q.version,
      selectedOptionId: right, timeSpentMs: 20000, answeredAt: clock.toISOString(),
    };
    const first = await api<SubmitAnswersResult>('POST', '/answers', { answers: [ev] });
    expect(first.status).toBe(200);
    expect(first.body.graded[0]!.isCorrect).toBe(true);
    expect(first.body.graded[0]!.xpAwarded).toBe(5);
    expect(first.body.newAchievements.map((a) => a.code)).toContain('first_answer');
    const again = await api<SubmitAnswersResult>('POST', '/answers', { answers: [ev] });
    expect(again.body.graded[0]!.xpAwarded).toBe(0);
    expect(again.body.xpGained).toBe(0);
    const n = await db.query('select count(*)::int as n from practice_answers where user_id = $1', [userId]);
    expect(n.rows[0].n).toBe(1);
  });

  it('avvisar ogiltiga svar', async () => {
    const q = session.questions[1]!;
    const other = session.questions[2]!.options[0]!.id;
    const r = await api('POST', '/answers', {
      answers: [{ id: randomUUID(), sessionId: session.id, questionId: q.id, questionVersion: q.version, selectedOptionId: other, timeSpentMs: 1000, answeredAt: clock.toISOString() }],
    });
    expect(r.status).toBe(400);
  });

  it('snabba gissningar ger ingen XP', async () => {
    const q = session.questions[1]!;
    const r = await api<SubmitAnswersResult>('POST', '/answers', {
      answers: [{ id: randomUUID(), sessionId: session.id, questionId: q.id, questionVersion: q.version, selectedOptionId: await keyFor(q.id), timeSpentMs: 300, answeredAt: clock.toISOString() }],
    });
    expect(r.body.graded[0]!.xpAwarded).toBe(0);
  });

  it('avslutar pass med resultat, XP och streak', async () => {
    const rest = { ...session, questions: session.questions.slice(2) };
    await answerAll(rest, 1);
    const fin = await api<SessionResult>('POST', `/sessions/${session.id}/finish`);
    expect(fin.status).toBe(200);
    expect(fin.body.answered).toBe(8);
    expect(fin.body.correct).toBe(8);
    expect(fin.body.review).toHaveLength(8);
    expect(fin.body.official).toBeNull();
    const again = await api<SessionResult>('POST', `/sessions/${session.id}/finish`);
    expect(again.body).toEqual(fin.body);
    const res = await api<SessionResult>('GET', `/sessions/${session.id}/result`);
    expect(res.body.correct).toBe(8);
    const late = await api('POST', '/answers', {
      answers: [{ id: randomUUID(), sessionId: session.id, questionId: session.questions[0]!.id, questionVersion: 1, selectedOptionId: null, timeSpentMs: 1, answeredAt: clock.toISOString() }],
    });
    expect(late.status).toBe(200); // samma fråga → tidigare rättning returneras
    const dash = await api<DashboardData>('GET', '/dashboard');
    expect(dash.body.streak.current).toBe(1);
    expect(dash.body.dailyGoal.done).toBe(8);
    expect(dash.body.profile.xpTotal).toBeGreaterThan(30);
  });

  it('streak över flera dagar och freeze', async () => {
    for (const offset of [1, 3]) {
      clock = new Date(Date.now() + offset * 86400000);
      const s = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 6 });
      await answerAll(s.body, 0.7);
      await api('POST', `/sessions/${s.body.id}/finish`);
    }
    const p = await api<ProgressData>('GET', '/progress');
    // Dag 0, 1, (2 räddad av freeze), 3 → streak 3.
    expect(p.body.streak.current).toBe(3);
    expect(p.body.calendar.some((d) => d.frozen)).toBe(true);
    expect(p.body.freezesAvailable).toBe(0);
    expect(p.body.achievements.find((a) => a.code === 'streak_3')!.unlockedAt).not.toBeNull();
  });

  it('daglig utmaning är samma pass vid andra försöket', async () => {
    const a = await api<SessionPayload>('POST', '/sessions', { mode: 'daily_challenge' });
    const b = await api<SessionPayload>('POST', '/sessions', { mode: 'daily_challenge' });
    expect(a.status).toBe(200);
    expect(b.body.id).toBe(a.body.id);
    expect(a.body.items.length).toBe(10);
  });

  it('klientgenererat pass-ID är idempotent', async () => {
    const clientSessionId = randomUUID();
    const a = await api<SessionPayload>('POST', '/sessions', { mode: 'targeted', questionCount: 5, clientSessionId });
    const b = await api<SessionPayload>('POST', '/sessions', { mode: 'targeted', questionCount: 5, clientSessionId });
    expect(b.body.id).toBe(a.body.id);
    expect((await api('POST', `/sessions/${a.body.id}/abandon`)).status).toBe(200);
    expect((await api('POST', `/sessions/${a.body.id}/finish`)).status).toBe(409);
  });

  it('HP-estimat blir tillräckligt efter tillräckligt många svar', async () => {
    const s = await api<SessionPayload>('POST', '/sessions', { mode: 'timed', questionCount: 30 });
    expect(s.body.config.timeLimitSec).toBeGreaterThan(0);
    await answerAll(s.body, 0.75);
    const fin = await api<SessionResult>('POST', `/sessions/${s.body.id}/finish`);
    expect(fin.body.estimateAfter?.total).toBeGreaterThan(0);
    const stats = await api<StatsData>('GET', '/stats');
    expect(stats.status).toBe(200);
    expect(stats.body.estimate.sufficient).toBe(true);
    expect(stats.body.estimate.normSource).toBe('provisional');
    expect(stats.body.history.length).toBeGreaterThan(0);
    expect(stats.body.totals.answers).toBeGreaterThan(40);
    expect(stats.body.sections.find((x) => x.section === 'XYZ')!.answered).toBeGreaterThan(0);
  });

  it('listor, historik och export', async () => {
    expect((await api<unknown[]>('GET', '/sessions')).body.length).toBeGreaterThan(3);
    expect((await api<unknown[]>('GET', '/exams')).status).toBe(200);
    const h = await api<{ stem: string }[]>('GET', '/history/XYZ');
    expect(h.body.length).toBeGreaterThan(0);
    const ex = await api<Record<string, unknown[]>>('GET', '/export');
    expect(ex.body.practice_answers!.length).toBeGreaterThan(40);
    expect(JSON.stringify(ex.body)).not.toMatch(/correct_option_id/);
  });

  it('en annan användare kan inte läsa passet', async () => {
    const other = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data } = await other.auth.signUp({ email: `test-srv-b${Date.now()}@example.com`, password: 'hemligt-lösenord-123' });
    const r = await handleApi(ctx, { method: 'GET', path: `/sessions/${session.id}`, authorization: `Bearer ${data.session!.access_token}` });
    expect(r.status).toBe(404);
  });

  it('ALLOWED_EMAILS: andra konton nekas (403), tillåtna släpps in', async () => {
    const other = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const email = `test-srv-c${Date.now()}@example.com`;
    const { data } = await other.auth.signUp({ email, password: 'hemligt-lösenord-123' });
    const auth = `Bearer ${data.session!.access_token}`;
    const locked: ServerContext = { ...ctx, allowedEmails: parseAllowedEmails('nagon.annan@example.com') };
    expect((await handleApi(locked, { method: 'GET', path: '/profile', authorization: auth })).status).toBe(403);
    const open: ServerContext = { ...ctx, allowedEmails: parseAllowedEmails(` X@y.se, ${email.toUpperCase()} `) };
    expect((await handleApi(open, { method: 'GET', path: '/profile', authorization: auth })).status).toBe(200);
    expect(parseAllowedEmails('  ')).toBeUndefined();
    const domain: ServerContext = { ...ctx, allowedEmails: parseAllowedEmails('@EXAMPLE.com') };
    expect((await handleApi(domain, { method: 'GET', path: '/profile', authorization: auth })).status).toBe(200);
    expect(isAllowedEmail(['@example.com'], 'x@evil-example.com')).toBe(false);
    expect(isAllowedEmail(['a@b.se'], null)).toBe(false);
  });

  it('AI-förklaring: bara efter svar, följer facit och cachas', async () => {
    const auth = `Bearer ${token}`;
    const qid = session.questions[2]!.id;
    const path = `/sessions/${session.id}/explain`;
    // Avstängt utan AI-klient.
    expect((await handleApi(ctx, { method: 'POST', path, authorization: auth, body: { questionId: qid } })).status).toBe(503);

    const facit = (req: GenerateRequest<unknown>) => /Facit \(korrekt svar\): ([A-E])/.exec(req.prompt)![1]!;
    let lie = false;
    const mock = new MockProvider({
      'explain-answer': (req) => ({
        correctOptionLabel: lie ? (facit(req) === 'A' ? 'B' : 'A') : facit(req),
        summary: 'Så här löser du uppgiften.',
        steps: ['Steg 1'],
        whyOthersAreWrong: [],
        tip: null,
      }),
    });
    const aiCtx: ServerContext = { ...ctx, ai: new AIClient(mock, { maxRetries: 0 }) };
    const call = (questionId: string, sid = session.id) =>
      handleApi(aiCtx, { method: 'POST', path: `/sessions/${sid}/explain`, authorization: auth, body: { questionId } });

    // Facit från databasen styr; AI:ns etikett måste stämma.
    lie = true;
    expect((await call(qid)).status).toBe(502);
    lie = false;
    const first = await call(qid);
    expect(first.status).toBe(200);
    const body = first.body as QuestionExplanation;
    const right = await keyFor(qid);
    const label = session.questions[2]!.options.find((o) => o.id === right)!.label;
    expect(body.explanation.correctOptionLabel).toBe(label);
    expect(body.cached).toBe(false);
    const again = await call(qid);
    expect((again.body as QuestionExplanation).cached).toBe(true);
    expect(mock.calls).toHaveLength(2);

    // Fråga som inte ingår i passet, ogiltigt id.
    expect((await call(randomUUID())).status).toBe(404);
    expect((await call('nope')).status).toBe(400);

    // Pågående pass: obesvarad fråga får ingen förklaring (den skulle avslöja facit).
    const open = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 3, sections: ['ORD'] });
    expect((await call(open.body.questions[0]!.id, open.body.id)).status).toBe(409);

    // Frågor med bild kan AI:n inte se.
    const q = open.body.questions[1]!;
    await answerAll({ ...open.body, questions: [q] });
    await db.query(`insert into question_media (question_id, kind, storage_path, alt) values ($1, 'image', 'x/y.png', 'figur')`, [q.id]);
    try {
      expect((await call(q.id, open.body.id)).status).toBe(422);
    } finally {
      await db.query(`delete from question_media where question_id = $1`, [q.id]);
    }

    // Månadsbudget: slut på budget ger 429 för nya förklaringar, cache lämnas ut.
    const broke: ServerContext = { ...aiCtx, aiMonthlyBudgetUsd: 0 };
    const cachedRes = await handleApi(broke, { method: 'POST', path, authorization: auth, body: { questionId: qid } });
    expect(cachedRes.status).toBe(200);
    const fresh = await handleApi(broke, { method: 'POST', path, authorization: auth, body: { questionId: session.questions[3]!.id } });
    expect(fresh.status).toBe(429);
  });

  it('raderar kontot', async () => {
    expect((await api('DELETE', '/account')).status).toBe(200);
    const n = await db.query('select count(*)::int as n from profiles where id = $1', [userId]);
    expect(n.rows[0].n).toBe(0);
  });
});
