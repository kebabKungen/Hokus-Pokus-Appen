import { randomBytes, randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@hpq/database';
import { handleApi, isAllowedEmail, parseAllowedEmails, type ServerContext } from '@hpq/server';
import { AIClient, AIError, MockProvider, type GenerateRequest } from '@hpq/ai';
import type { AiKeyStatus, AiQuestionOverview, GenerateAiQuestionsResult, QuestionExplanation } from '@hpq/core';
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

  it('programval sätter målet till gränsen + 0,20 (issue #13)', async () => {
    type P = { targetScore: number; targetProgram: string | null };
    let r = await api<P>('PATCH', '/profile', { targetProgram: 'SU-29154' });
    expect(r.status).toBe(200);
    expect(r.body.targetProgram).toBe('SU-29154');
    expect(r.body.targetScore).toBe(1.6);
    r = await api<P>('PATCH', '/profile', { targetProgram: 'LU-80510' });
    expect(r.body.targetScore).toBe(2);
    // Eget mål vinner över programmets.
    r = await api<P>('PATCH', '/profile', { targetProgram: 'UU-P2800', targetScore: 1.85 });
    expect(r.body.targetScore).toBe(1.85);
    expect((await api('PATCH', '/profile', { targetProgram: 'XX-12345' })).status).toBe(400);
    // Utan program ligger målet kvar.
    r = await api<P>('PATCH', '/profile', { targetProgram: null });
    expect(r.body.targetProgram).toBeNull();
    expect(r.body.targetScore).toBe(1.85);
    r = await api<P>('PATCH', '/profile', { targetScore: 1.5 });
    expect(r.body.targetScore).toBe(1.5);
    // Databasen tillåter bara koder i rätt format.
    await expect(db.query(`update profiles set target_program = 'nonsens' where id = $1`, [userId])).rejects.toMatchObject({ code: '23514' });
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
    // Provlistan: nyast först, även inom ett år med flera vårprov (2022: mars och maj) och höstprov.
    const codes = ['ZZ-2022-03-12', 'ZZ-2022-05-07', 'ZZ-2022-10-23'];
    await db.query(
      `insert into exams (code, label, year, term, exam_date, provenance) values
        ('ZZ-2022-03-12', 'ZZ mars', 2022, 'var', '2022-03-12', 'TEST'),
        ('ZZ-2022-05-07', 'ZZ maj', 2022, 'var', '2022-05-07', 'TEST'),
        ('ZZ-2022-10-23', 'ZZ oktober', 2022, 'host', '2022-10-23', 'TEST')`,
    );
    try {
      const exams = (await api<{ label: string }[]>('GET', '/exams')).body.map((e) => e.label).filter((l) => l.startsWith('ZZ '));
      expect(exams).toEqual(['ZZ oktober', 'ZZ maj', 'ZZ mars']);
    } finally {
      await db.query('delete from exams where code = any($1)', [codes]);
    }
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

    // Frågans bild skickas med till AI:n; går den inte att hämta blir det ett tydligt fel.
    const q = open.body.questions[1]!;
    await answerAll({ ...open.body, questions: [q] });
    await db.query(`insert into question_media (question_id, kind, storage_path, alt) values ($1, 'image', 'x/y.png', 'figur')`, [q.id]);
    try {
      expect((await call(q.id, open.body.id)).status).toBe(502);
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

  it('Repetera fel och besked när frågebanken är slut', async () => {
    // Senare än tidigare tester, så att dessa svar är de senaste.
    clock = new Date(clock.getTime() + 3600000);
    const all = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 40, sections: ['MEK'] });
    expect(all.status).toBe(200);
    await answerAll(all.body, 0.5);
    await api('POST', `/sessions/${all.body.id}/finish`);
    const again = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 3, sections: ['MEK'] });
    expect(again.body.bankExhausted).toBe(true);
    await api('POST', `/sessions/${again.body.id}/abandon`);

    const wrongIds = all.body.questions.slice(Math.round(all.body.questions.length * 0.5)).map((q) => q.id);
    const review = await api<SessionPayload>('POST', '/sessions', { mode: 'review', questionCount: 40, sections: ['MEK'] });
    expect(review.status).toBe(200);
    expect(review.body.questions.map((q) => q.id).sort()).toEqual([...wrongIds].sort());
    expect(review.body.bankExhausted).toBeUndefined();
    await api('POST', `/sessions/${review.body.id}/abandon`);

    // Delprov utan felsvar ger ett tydligt besked.
    const none = await api<{ error: string }>('POST', '/sessions', { mode: 'review', sections: ['ELF'] });
    expect(none.status).toBe(400);
    expect(none.body.error).toMatch(/felsvar/);
  });

  it('egen AI-nyckel: krypterad, aldrig utlämnad, och AI-uppgifter hålls skilda från banken', async () => {
    const goodKey = `sk-ant-test-${randomUUID()}`;
    const seenKeys: string[] = [];
    const xyz = (stem: string, correct: string) => ({
      stem,
      statements: [],
      options: ['1', '2', '3', '4'].map((text, i) => ({ label: 'ABCD'[i], text })),
      correctOptionLabel: correct,
      explanation: `Förklaring till ${stem}`,
      difficulty: 'easy',
    });
    let batch = 0;
    let passages = 0;
    const elfBody = Array.from({ length: 300 }, (_, i) => (i % 50 === 49 ? 'bees.\n\nCity' : 'word')).join(' ');
    const elfQ = (stem: string) => ({
      stem,
      statements: [],
      options: ['one', 'two', 'three', 'four'].map((text, i) => ({ label: 'ABCD'[i], text })),
      correctOptionLabel: 'A',
      explanation: `Förklaring till ${stem}`,
      difficulty: 'medium',
    });
    const provider = (_provider: string, apiKey: string) => {
      seenKeys.push(apiKey);
      const mock = new MockProvider({
        'generate-questions': () => ({
          questions: [xyz(`AI-fråga ${++batch}a?`, 'B'), xyz(`AI-fråga ${batch}b?`, 'C'), xyz(`AI-fråga ${batch}c?`, 'D')],
        }),
        // Första ELF-texten får fyra frågor (en underkänns), andra bara en godkänd och kastas.
        'generate-passage': () => ({
          title: `Rooftop Gardens ${++passages}`,
          body: elfBody,
          questions: passages === 1 ? [elfQ('ELF Q1?'), elfQ('ELF Q2?'), elfQ('ELF Q3?'), elfQ('ELF bad?')] : [elfQ('ELF X1?'), elfQ('ELF bad2?')],
        }),
        // Den blinda lösningen håller med om allt utom c-frågan.
        'solve-question': (req: GenerateRequest<unknown>) => ({
          reasoning: '…',
          answerLabel: /ELF bad/.test(req.prompt)
            ? 'C'
            : /AI-fråga \d+a/.test(req.prompt)
              ? 'B'
              : /AI-fråga \d+b/.test(req.prompt)
                ? 'C'
                : 'A',
          ambiguous: false,
        }),
      });
      return Object.assign(mock, {
        listModels: async () => {
          if (apiKey.startsWith('sk-ant-bad')) throw new AIError('nej', 'invalid_key');
          return ['claude-opus-5-5', 'claude-haiku-5-5'];
        },
      });
    };
    const aiCtx: ServerContext = { ...ctx, userKeySecret: randomBytes(32).toString('base64'), userAiProvider: provider };
    const call = <T>(method: string, path: string, body?: unknown, auth = token) =>
      handleApi(aiCtx, { method, path, authorization: `Bearer ${auth}`, body }) as Promise<{ status: number; body: T }>;

    // Utan krypteringsnyckel på servern går funktionen inte att använda.
    expect((await api<AiKeyStatus>('GET', '/ai-key')).body.available).toBe(false);
    expect((await api('PUT', '/ai-key', { apiKey: goodKey })).status).toBe(503);

    expect((await call<AiKeyStatus>('GET', '/ai-key')).body).toEqual({ available: true, configured: false, provider: null, model: null, last4: null });
    expect((await call('POST', '/ai-questions', { section: 'XYZ' })).status).toBe(400);
    expect((await call('PUT', '/ai-key', { apiKey: 'inte-en-nyckel-alls-123456' })).status).toBe(400);
    expect((await call('PUT', '/ai-key', { apiKey: 'sk-ant-bad-0123456789abcdef' })).status).toBe(400);
    const saved = await call<AiKeyStatus>('PUT', '/ai-key', { apiKey: goodKey });
    expect(saved.body).toEqual({ available: true, configured: true, provider: 'anthropic', model: 'claude-opus-5-5', last4: goodKey.slice(-4) });

    // Bara chiffertext i databasen; nyckeln finns inte i profil eller export.
    const row = await db.query('select ciphertext, iv, tag from user_ai_keys where user_id = $1', [userId]);
    expect(JSON.stringify(row.rows)).not.toContain(goodKey);
    expect(JSON.stringify((await call('GET', '/profile')).body)).not.toContain(goodKey.slice(8));
    expect(JSON.stringify((await call('GET', '/export')).body)).not.toContain(goodKey.slice(8));

    // Skapa uppgifter: c-frågan förkastas av den blinda kontrollen.
    const statsBefore = await db.query(`select coalesce(sum(answers), 0)::int as n from user_statistics where user_id = $1`, [userId]);
    const gen = await call<GenerateAiQuestionsResult>('POST', '/ai-questions', { section: 'XYZ', count: 3 });
    expect(gen.status).toBe(200);
    expect(gen.body.created).toBe(2);
    expect(gen.body.rejected).toBe(1);
    expect(seenKeys.at(-1)).toBe(goodKey);
    const aiRows = await db.query(
      `select q.id, q.provenance, k.source from questions q join answer_keys k on k.question_id = q.id where q.owner_user_id = $1`,
      [userId],
    );
    expect(aiRows.rows).toHaveLength(2);
    expect(aiRows.rows.every((r) => r.provenance === 'AI_GENERATED' && r.source === 'ai_generated')).toBe(true);
    const aiIds = new Set(aiRows.rows.map((r) => r.id as string));

    // Vanlig träning och dagens utmaning innehåller aldrig AI-uppgifter.
    const normal = await call<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 40, sections: ['XYZ'] });
    expect(normal.body.questions.some((q) => aiIds.has(q.id))).toBe(false);
    await call('POST', `/sessions/${normal.body.id}/abandon`);

    // AI-övning: bara egna AI-uppgifter, ingen statistik och ingen XP.
    const practice = await call<SessionPayload>('POST', '/sessions', { mode: 'ai_practice', questionCount: 10, sections: ['XYZ'] });
    expect(practice.status).toBe(200);
    expect(practice.body.questions.map((q) => q.id).sort()).toEqual([...aiIds].sort());
    expect(practice.body.questions.every((q) => q.provenance === 'AI_GENERATED')).toBe(true);
    const graded = await answerAll(practice.body);
    expect(graded.graded.every((g) => g.xpAwarded === 0)).toBe(true);
    const statsAfter = await db.query(`select coalesce(sum(answers), 0)::int as n from user_statistics where user_id = $1`, [userId]);
    expect(statsAfter.rows[0].n).toBe(statsBefore.rows[0].n);

    // Förklaringen sparades när uppgiften skapades – ingen ny AI-körning.
    const q0 = practice.body.questions[0]!;
    const ex = await call<QuestionExplanation>('POST', `/sessions/${practice.body.id}/explain`, { questionId: q0.id });
    expect(ex.status).toBe(200);
    expect(ex.body.explanation.summary).toBe(`Förklaring till ${q0.stem}`);

    // En annan användare ser inte uppgifterna och kan inte rapportera dem.
    const other = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data: o } = await other.auth.signUp({ email: `test-srv-d${Date.now()}@example.com`, password: 'hemligt-lösenord-123' });
    const otherToken = o.session!.access_token;
    expect((await call('POST', '/sessions', { mode: 'ai_practice', sections: ['XYZ'] }, otherToken)).status).toBe(400);
    expect((await call('POST', `/ai-questions/${q0.id}/report`, {}, otherToken)).status).toBe(404);
    expect((await call<AiKeyStatus>('GET', '/ai-key', undefined, otherToken)).body.configured).toBe(false);

    // ELF: en egen text med frågor, bara för ägaren och bara i AI-övningen.
    const elf = await call<GenerateAiQuestionsResult>('POST', '/ai-questions', { section: 'ELF' });
    expect(elf.status).toBe(200);
    expect(elf.body.created).toBe(3);
    expect(elf.body.rejected).toBe(1);
    expect(elf.body.bySection.ELF).toBe(3);
    const elfRows = await db.query(
      `select p.id, p.owner_user_id, p.provenance, count(q.id)::int as n from passages p join questions q on q.passage_id = p.id
       where p.owner_user_id = $1 group by p.id`,
      [userId],
    );
    expect(elfRows.rows).toHaveLength(1);
    expect(elfRows.rows[0]).toMatchObject({ provenance: 'AI_GENERATED', n: 3 });
    // För få godkända frågor: inget sparas.
    const elf2 = await call<GenerateAiQuestionsResult>('POST', '/ai-questions', { section: 'ELF' });
    expect(elf2.body.created).toBe(0);
    expect(elf2.body.reasons).toContain('för få godkända frågor till texten');
    expect((await db.query('select count(*)::int as n from passages where owner_user_id = $1', [userId])).rows[0].n).toBe(1);
    const elfPractice = await call<SessionPayload>('POST', '/sessions', { mode: 'ai_practice', questionCount: 10, sections: ['ELF'] });
    expect(elfPractice.status).toBe(200);
    expect(elfPractice.body.questions).toHaveLength(3);
    expect(elfPractice.body.passages).toHaveLength(1);
    expect(elfPractice.body.passages[0]!.title).toBe('Rooftop Gardens 1');
    await call('POST', `/sessions/${elfPractice.body.id}/abandon`);
    // En AI-text måste ha en ägare.
    await expect(db.query(`insert into passages (section, body, provenance) values ('ELF', 'x', 'AI_GENERATED')`)).rejects.toMatchObject({
      code: '23514',
    });

    // Rapportera fel: uppgiften tas bort ur övningen.
    expect((await call('POST', `/ai-questions/${q0.id}/report`, { reason: 'Fel facit' })).status).toBe(200);
    const overview = await call<AiQuestionOverview>('GET', '/ai-questions');
    expect(overview.body.bySection.XYZ).toBe(1);

    expect((await call<AiKeyStatus>('DELETE', '/ai-key')).body.configured).toBe(false);
    const left = await db.query('select count(*)::int as n from user_ai_keys where user_id = $1', [userId]);
    expect(left.rows[0].n).toBe(0);
  });

  it('fler AI-leverantörer, egen instruktion och reflektion efter fel svar (med bild)', async () => {
    const created: { provider: string; apiKey: string; model: string }[] = [];
    const calls: GenerateRequest<unknown>[] = [];
    const lists: Record<string, string[]> = {
      anthropic: ['claude-opus-5-5'],
      openai: ['gpt-6-nano', 'gpt-6.2-sol', 'gpt-6.1-terra'],
      google: ['gemini-4-pro', 'gemini-4-flash'],
    };
    let reply = { reply: 'Du valde fel. Vad händer om du räknar baklänges?', pointsTo: null as string | null };
    const provider = (p: 'anthropic' | 'openai' | 'google', apiKey: string, model: string) => {
      created.push({ provider: p, apiKey, model });
      const mock = new MockProvider({
        'reflect-on-mistake': () => reply,
        'explain-answer': (req: GenerateRequest<unknown>) => ({
          correctOptionLabel: /Facit \(korrekt svar\): ([A-E])/.exec(req.prompt)![1],
          summary: 'Så här',
          steps: [],
          whyOthersAreWrong: [],
          tip: null,
        }),
      });
      const orig = mock.generate.bind(mock);
      mock.generate = (async (req: GenerateRequest<unknown>) => {
        calls.push(req);
        return orig(req);
      }) as typeof mock.generate;
      return Object.assign(mock, { listModels: async () => lists[p]! });
    };
    const aiCtx: ServerContext = { ...ctx, userKeySecret: randomBytes(32).toString('base64'), userAiProvider: provider };
    const call = <T>(method: string, path: string, body?: unknown) =>
      handleApi(aiCtx, { method, path, authorization: `Bearer ${token}`, body }) as Promise<{ status: number; body: T }>;

    // ChatGPT: formatkontroll per leverantör och förvald modell (inte den minsta).
    const bad = await call<{ error: string }>('PUT', '/ai-key', { provider: 'openai', apiKey: 'sk-ant-api03-abcdefghijklmnop' });
    expect(bad.status).toBe(400);
    expect(bad.body.error).toMatch(/ChatGPT/);
    const oa = await call<AiKeyStatus>('PUT', '/ai-key', { provider: 'openai', apiKey: 'sk-proj-abcdefghijklmnopqrst' });
    expect(oa.body).toMatchObject({ configured: true, provider: 'openai', model: 'gpt-6.2-sol', last4: 'qrst' });
    expect((await call<{ models: string[] }>('GET', '/ai-key/models')).body.models).toEqual(lists.openai);
    expect((await call('PUT', '/ai-key/model', { model: 'gpt-finns-inte' })).status).toBe(400);
    expect((await call<AiKeyStatus>('PUT', '/ai-key/model', { model: 'gpt-6.1-terra' })).body.model).toBe('gpt-6.1-terra');

    // Gemini med vald modell ersätter nyckeln.
    const gm = await call<AiKeyStatus>('PUT', '/ai-key', { provider: 'google', apiKey: 'AIzaSyA1234567890abcdefghijklmn', model: 'gemini-4-flash' });
    expect(gm.body).toMatchObject({ provider: 'google', model: 'gemini-4-flash' });
    const keyRows = await db.query('select provider, model from user_ai_keys where user_id = $1', [userId]);
    expect(keyRows.rows).toEqual([{ provider: 'google', model: 'gemini-4-flash' }]);

    // Egen instruktion: sparas, högst 1000 tecken, lämnas ut i exporten men inte i profilen.
    expect((await call('PUT', '/ai-instructions', { instructions: 'x'.repeat(1001) })).status).toBe(400);
    const instr = 'Förklara kort och använd vardagliga exempel.';
    expect((await call<{ instructions: string }>('PUT', '/ai-instructions', { instructions: `  ${instr} ` })).body.instructions).toBe(instr);
    expect((await call<{ instructions: string }>('GET', '/ai-instructions')).body.instructions).toBe(instr);
    expect(JSON.stringify((await call('GET', '/profile')).body)).not.toContain(instr);
    const exported = (await call<{ ai_settings: { instructions: string }; ai_key: Record<string, unknown> }>('GET', '/export')).body;
    expect(exported.ai_settings.instructions).toBe(instr);
    expect(Object.keys(exported.ai_key).sort()).toEqual(['created_at', 'model', 'provider']);

    // Ett pass med en bildfråga: svara fel på första, rätt på andra, lämna tredje.
    const s = await call<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 3, sections: ['XYZ'] });
    const [q1, q2, q3] = s.body.questions;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const path = `test/${randomUUID()}.png`;
    const up = await ctx.db.storage.from('question-media').upload(path, png, { contentType: 'image/png' });
    expect(up.error).toBeNull();
    await db.query(`insert into question_media (question_id, kind, storage_path, alt, position) values ($1, 'image', $2, 'uppgift', 9)`, [q1!.id, path]);
    const right1 = await keyFor(q1!.id);
    const answers: AnswerEvent[] = [
      { q: q1!, opt: q1!.options.find((o) => o.id !== right1)!.id },
      { q: q2!, opt: await keyFor(q2!.id) },
    ].map(({ q, opt }) => ({
      id: randomUUID(),
      sessionId: s.body.id,
      questionId: q.id,
      questionVersion: q.version,
      selectedOptionId: opt,
      timeSpentMs: 20000,
      answeredAt: clock.toISOString(),
    }));
    expect((await call('POST', '/answers', { answers })).status).toBe(200);

    // Reflektion bara efter fel svar.
    expect((await call('POST', `/sessions/${s.body.id}/reflect`, { questionId: q2!.id })).status).toBe(409);
    expect((await call('POST', `/sessions/${s.body.id}/reflect`, { questionId: q3!.id })).status).toBe(409);
    const xpBefore = await db.query('select xp_total from profiles where id = $1', [userId]);
    const first = await call<{ reply: string }>('POST', `/sessions/${s.body.id}/reflect`, { questionId: q1!.id });
    expect(first.body).toMatchObject({ reply: reply.reply });
    const r1 = calls.at(-1)!;
    expect(r1.task).toBe('reflect-on-mistake');
    expect(r1.images).toEqual([{ mediaType: 'image/png', data: png.toString('base64') }]);
    expect(r1.system).toContain(instr);
    expect(created.at(-1)).toMatchObject({ provider: 'google', model: 'gemini-4-flash' });

    // Andra turen skickar med samtalet; felaktig ordning och för långa samtal nekas.
    const turns = [
      { role: 'assistant', content: first.body.reply },
      { role: 'user', content: 'Jag räknade fel på tecknet.' },
    ];
    expect((await call('POST', `/sessions/${s.body.id}/reflect`, { questionId: q1!.id, messages: turns })).status).toBe(200);
    expect(calls.at(-1)!.followUp).toEqual(turns);
    expect((await call('POST', `/sessions/${s.body.id}/reflect`, { questionId: q1!.id, messages: [turns[1]] })).status).toBe(400);
    const tooLong = Array.from({ length: 14 }, (_, i) => ({ role: i % 2 ? 'user' : 'assistant', content: 'x' }));
    expect((await call('POST', `/sessions/${s.body.id}/reflect`, { questionId: q1!.id, messages: tooLong })).status).toBe(400);

    // Ett svar som pekar ut fel alternativ som rätt visas aldrig.
    const wrongLabel = q1!.options.find((o) => o.id !== right1)!.label;
    reply = { reply: `Rätt svar är ${wrongLabel}.`, pointsTo: null };
    const contra = await call<{ error: string }>('POST', `/sessions/${s.body.id}/reflect`, { questionId: q1!.id });
    expect(contra.status).toBe(502);
    expect(contra.body.error).toMatch(/facit/);

    // Reflektion ger ingen XP.
    const xpAfter = await db.query('select xp_total from profiles where id = $1', [userId]);
    expect(xpAfter.rows[0].xp_total).toBe(xpBefore.rows[0].xp_total);

    // Förklaring av bildfrågan: bilden skickas med och cachen är egen för användarens modell och instruktion.
    const n = calls.length;
    // Andra tester kan redan ha förklarat samma fråga (utan scope); titta bara på rader från det här anropet.
    const t0 = (await db.query('select now() as t')).rows[0].t;
    const ex = await call<QuestionExplanation>('POST', `/sessions/${s.body.id}/explain`, { questionId: q1!.id });
    expect(ex.status).toBe(200);
    expect(calls).toHaveLength(n + 1);
    expect(calls.at(-1)!.images).toHaveLength(1);
    expect(calls.at(-1)!.system).toContain(instr);
    await call('POST', `/sessions/${s.body.id}/explain`, { questionId: q1!.id });
    expect(calls).toHaveLength(n + 1);
    const cacheRows = await db.query(`select cache_key, cost_usd from ai_evaluations where question_id = $1 and kind = 'explanation' and created_at >= $2`, [q1!.id, t0]);
    expect(cacheRows.rows.length).toBeGreaterThan(0);
    expect(cacheRows.rows.every((r) => /:[0-9a-f]{16}$/.test(r.cache_key) && Number(r.cost_usd) === 0)).toBe(true);
    // Med en annan instruktion skapas en ny förklaring.
    await call('PUT', '/ai-instructions', { instructions: 'Var mycket utförlig.' });
    await call('POST', `/sessions/${s.body.id}/explain`, { questionId: q1!.id });
    expect(calls).toHaveLength(n + 2);

    await call('POST', `/sessions/${s.body.id}/abandon`);
    await ctx.db.storage.from('question-media').remove([path]);
    await db.query('delete from question_media where storage_path = $1', [path]);
    await call('DELETE', '/ai-key');
  });

  it('statistiken jämför estimatet med fördelningen bland provdeltagarna', async () => {
    // Testdatabasen: börja utan fördelningsdata.
    await db.query('delete from exam_norm_distribution');
    await db.query('delete from exam_part_stats');
    const before = await api<StatsData>('GET', '/stats');
    expect(before.status).toBe(200);
    expect(before.body.population).toBeNull();
    const exam = (await db.query(`select id from exams limit 1`)).rows[0].id as string;
    // Påhittad fördelning (inget provmaterial).
    for (const [part, mean, rows] of [
      ['verbal', 0.8, [[0, 100], [0.5, 300], [1, 400], [1.5, 150], [2, 50]]],
      ['quant', 1, [[0, 50], [0.5, 200], [1, 500], [1.5, 200], [2, 50]]],
    ] as const) {
      await db.query(`insert into exam_part_stats (exam_id, part, mean, sd, test_takers) values ($1, $2, $3, 0.45, 1000)`, [exam, part, mean]);
      for (const [normed, n] of rows) {
        await db.query(`insert into exam_norm_distribution (exam_id, part, normed, test_takers, share) values ($1, $2, $3, $4, $5)`, [exam, part, normed, n, n / 10]);
      }
    }
    try {
      const after = await api<StatsData>('GET', '/stats');
      const v = after.body.population!.verbal!;
      expect(v.mean).toBeCloseTo(0.8);
      expect(v.testTakers).toBe(1000);
      expect(v.bins.map((b) => b.share)).toEqual([10, 30, 40, 15, 5]);
      expect(after.body.population!.quant!.mean).toBeCloseTo(1);
      if (after.body.estimate.sufficient) {
        expect(v.estimate).toBe(after.body.estimate.verbal);
        expect(v.percentile).toBeGreaterThanOrEqual(0);
        expect(v.percentile).toBeLessThanOrEqual(100);
      } else {
        expect(v.percentile).toBeNull();
      }
      // Klienter kan inte läsa tabellerna direkt.
      const anon = createClient(env.apiUrl, env.anonKey);
      const { data } = await anon.from('exam_part_stats').select('*');
      expect(data ?? []).toHaveLength(0);
    } finally {
      await db.query('delete from exam_norm_distribution where exam_id = $1', [exam]);
      await db.query('delete from exam_part_stats where exam_id = $1', [exam]);
    }
  });

  it('raderar kontot', async () => {
    expect((await api('DELETE', '/account')).status).toBe(200);
    const n = await db.query('select count(*)::int as n from profiles where id = $1', [userId]);
    expect(n.rows[0].n).toBe(0);
  });
});

describe('testdata när riktiga frågor finns (ELF)', () => {
  it('testfrågor försvinner ur träningen så fort banken har riktigt innehåll – även i ELF', async () => {
    // Kontot i föregående block är raderat: logga in ett nytt.
    const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data, error } = await client.auth.signUp({ email: `test-srv-elf${Date.now()}@example.com`, password: 'hemligt-lösenord-123' });
    if (error) throw error;
    token = data.session!.access_token;
    const { rows } = await db.query(
      `insert into questions (section, stem, provenance, rights_status) values ('ORD', 'riktig-testfråga', 'ORIGINAL', 'own') returning id`,
    );
    const qid = rows[0].id as string;
    try {
      const opts = await db.query(
        `insert into question_options (question_id, label, text, position)
         select $1, l, l || '-text', p from unnest(array['A','B','C','D','E']) with ordinality as t(l, p) returning id, label`,
        [qid],
      );
      await db.query(`insert into answer_keys (question_id, question_version, correct_option_id, source) values ($1, 1, $2, 'author')`, [
        qid,
        opts.rows.find((o) => o.label === 'A')!.id,
      ]);
      const quick = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 10 });
      expect(quick.status).toBe(200);
      expect(quick.body.questions.map((q) => q.id)).toEqual([qid]);
      await api('POST', `/sessions/${quick.body.id}/abandon`);
      const elf = await api<{ error: string }>('POST', '/sessions', { mode: 'quick', questionCount: 5, sections: ['ELF'] });
      expect(elf.status).toBe(400);
      expect(elf.body.error).toMatch(/ELF/);
      const dash = await api<{ bank: { testDataOnly: boolean; scarceSections: string[] } }>('GET', '/dashboard');
      expect(dash.body.bank.testDataOnly).toBe(false);
      expect(dash.body.bank.scarceSections).toContain('ELF');
    } finally {
      await db.query('delete from questions where id = $1', [qid]);
    }
    // Utan riktigt innehåll används testdata som förut.
    const back = await api<SessionPayload>('POST', '/sessions', { mode: 'quick', questionCount: 5, sections: ['ELF'] });
    expect(back.status).toBe(200);
    expect(back.body.questions.every((q) => q.provenance === 'TEST')).toBe(true);
  });
});
