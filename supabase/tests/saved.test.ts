import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient } from '@supabase/supabase-js';
import { createAdminClient } from '@hpq/database';
import { handleApi, type ServerContext } from '@hpq/server';
import { AIClient, MockProvider, type GenerateRequest } from '@hpq/ai';
import type { QuestionExplanation, SavedQuestionItem, SavedQuestionsData } from '@hpq/core';
import type { AnswerEvent, SessionPayload } from '@hpq/types';
import { localEnv } from './env';

const env = localEnv();
const db = new pg.Client({ connectionString: env.dbUrl });
const ctx: ServerContext = { db: createAdminClient(env.apiUrl, env.serviceKey), now: () => new Date() };

interface User {
  id: string;
  token: string;
}
const users: User[] = [];

async function as<T>(u: User, method: string, path: string, body?: unknown, c: ServerContext = ctx): Promise<{ status: number; body: T }> {
  return (await handleApi(c, { method, path, authorization: `Bearer ${u.token}`, body })) as { status: number; body: T };
}

async function keyFor(questionId: string): Promise<string> {
  const r = await db.query('select correct_option_id from answer_keys where question_id = $1', [questionId]);
  return r.rows[0].correct_option_id;
}

/** Svarar på de första `count` frågorna: den första rätt, resten fel. */
async function answer(u: User, s: SessionPayload, count: number): Promise<void> {
  const answers: AnswerEvent[] = [];
  for (const [i, q] of s.questions.slice(0, count).entries()) {
    const right = await keyFor(q.id);
    answers.push({
      id: randomUUID(),
      sessionId: s.id,
      questionId: q.id,
      questionVersion: q.version,
      selectedOptionId: i === 0 ? right : q.options.find((o) => o.id !== right)!.id,
      timeSpentMs: 20000,
      answeredAt: new Date().toISOString(),
    });
  }
  expect((await as(u, 'POST', '/answers', { answers })).status).toBe(200);
}

let session: SessionPayload;

beforeAll(async () => {
  await db.connect();
  for (const tag of ['a', 'b']) {
    const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data, error } = await client.auth.signUp({
      email: `test-srv-saved-${tag}-${Date.now()}@example.com`,
      password: 'hemligt-lösenord-123',
    });
    if (error) throw error;
    users.push({ id: data.user!.id, token: data.session!.access_token });
  }
  const [a] = users as [User];
  const created = await as<SessionPayload>(a, 'POST', '/sessions', { mode: 'quick', questionCount: 3, sections: ['ORD'] });
  expect(created.status).toBe(200);
  session = created.body;
  await answer(a, session, 2);
});

afterAll(async () => {
  await db.query(`delete from ai_evaluations where model = 'mock' and user_id = any($1)`, [users.map((u) => u.id)]);
  await db.query(`delete from auth.users where email like 'test-srv-saved-%@example.com'`);
  await db.end();
});

describe('sparade frågor (issue #14)', () => {
  it('spara och lista: facit, ditt svar och anteckning', async () => {
    const [a] = users as [User];
    expect((await as<SavedQuestionsData>(a, 'GET', '/saved')).body).toEqual({ items: [] });
    const q = session.questions[1]!;
    const saved = await as<SavedQuestionItem>(a, 'POST', '/saved', { sessionId: session.id, questionId: q.id, note: '  Kolla synonymen ' });
    expect(saved.status).toBe(200);
    const right = await keyFor(q.id);
    expect(saved.body).toMatchObject({
      questionId: q.id,
      sessionId: session.id,
      correctOptionId: right,
      note: 'Kolla synonymen',
      explanation: null,
    });
    expect(saved.body.selectedOptionId).not.toBe(right);
    expect(saved.body.question.stem).toBe(q.stem);

    // Att spara igen dubblerar inte och behåller anteckningen.
    expect((await as(a, 'POST', '/saved', { sessionId: session.id, questionId: q.id })).status).toBe(200);
    await as(a, 'POST', '/saved', { sessionId: session.id, questionId: session.questions[0]!.id });
    const list = await as<SavedQuestionsData>(a, 'GET', '/saved');
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.find((i) => i.questionId === q.id)!.note).toBe('Kolla synonymen');
    const first = list.body.items.find((i) => i.questionId === session.questions[0]!.id)!;
    expect(first.selectedOptionId).toBe(first.correctOptionId);
    expect((await as<{ questionIds: string[] }>(a, 'GET', '/saved/ids')).body.questionIds.sort()).toEqual(
      [q.id, session.questions[0]!.id].sort(),
    );
  });

  it('obesvarad fråga, fråga utanför passet och annans pass nekas', async () => {
    const [a, b] = users as [User, User];
    // Frågan är inte besvarad och passet pågår: facit får inte avslöjas.
    expect((await as(a, 'POST', '/saved', { sessionId: session.id, questionId: session.questions[2]!.id })).status).toBe(409);
    expect((await as(a, 'POST', '/saved', { sessionId: session.id, questionId: randomUUID() })).status).toBe(404);
    expect((await as(b, 'POST', '/saved', { sessionId: session.id, questionId: session.questions[0]!.id })).status).toBe(404);
    expect((await as(a, 'POST', '/saved', { sessionId: 'nope', questionId: session.questions[0]!.id })).status).toBe(400);
    expect(
      (await as(a, 'POST', '/saved', { sessionId: session.id, questionId: session.questions[0]!.id, note: 'x'.repeat(501) })).status,
    ).toBe(400);
  });

  it('andra användare ser inte raderna, och klienter kan inte skriva', async () => {
    const [a, b] = users as [User, User];
    expect((await as<SavedQuestionsData>(b, 'GET', '/saved')).body.items).toEqual([]);
    expect((await as(b, 'DELETE', `/saved/${session.questions[1]!.id}`)).status).toBe(200);
    expect((await as(b, 'PATCH', `/saved/${session.questions[1]!.id}`, { note: 'hack' })).status).toBe(404);

    const clientA = createClient(env.apiUrl, env.anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${a.token}` } },
    });
    const clientB = createClient(env.apiUrl, env.anonKey, {
      auth: { persistSession: false },
      global: { headers: { Authorization: `Bearer ${b.token}` } },
    });
    expect((await clientA.from('saved_questions').select('question_id')).data).toHaveLength(2);
    expect((await clientB.from('saved_questions').select('question_id')).data).toEqual([]);
    const ins = await clientB.from('saved_questions').insert({ user_id: b.id, question_id: session.questions[0]!.id });
    expect(ins.error).not.toBeNull();
    await clientA.from('saved_questions').delete().eq('user_id', a.id);
    expect((await as<SavedQuestionsData>(a, 'GET', '/saved')).body.items).toHaveLength(2);
  });

  it('anteckning uppdateras och frågan tas bort', async () => {
    const [a] = users as [User];
    const qid = session.questions[1]!.id;
    expect((await as(a, 'PATCH', `/saved/${qid}`, { note: 'Ny anteckning' })).status).toBe(200);
    let items = (await as<SavedQuestionsData>(a, 'GET', '/saved')).body.items;
    expect(items.find((i) => i.questionId === qid)!.note).toBe('Ny anteckning');
    expect((await as(a, 'PATCH', `/saved/${qid}`, { note: '' })).status).toBe(200);
    items = (await as<SavedQuestionsData>(a, 'GET', '/saved')).body.items;
    expect(items.find((i) => i.questionId === qid)!.note).toBeNull();
    expect((await as(a, 'PATCH', `/saved/${randomUUID()}`, { note: 'x' })).status).toBe(404);
    expect((await as(a, 'PATCH', '/saved/nope', { note: 'x' })).status).toBe(404);

    expect((await as(a, 'DELETE', `/saved/${qid}`)).status).toBe(200);
    expect((await as(a, 'GET', '/saved/ids')).body).toEqual({ questionIds: [session.questions[0]!.id], withExplanation: [] });
    // Att ta bort något som inte finns är ofarligt.
    expect((await as(a, 'DELETE', `/saved/${qid}`)).status).toBe(200);
  });

  it('förklaringen sparas som ögonblicksbild ur cachen, utan ny AI-körning', async () => {
    const [a] = users as [User];
    const q = session.questions[1]!;
    const facit = (req: GenerateRequest<unknown>) => /Facit \(korrekt svar\): ([A-E])/.exec(req.prompt)![1]!;
    const mock = new MockProvider({
      'explain-answer': (req: GenerateRequest<unknown>) => ({
        correctOptionLabel: facit(req),
        summary: 'Sparad förklaring.',
        steps: ['Steg 1'],
        whyOthersAreWrong: [],
        tip: 'Tips',
      }),
    });
    const aiCtx: ServerContext = { ...ctx, ai: new AIClient(mock, { maxRetries: 0 }) };
    const ex = await as<QuestionExplanation>(a, 'POST', `/sessions/${session.id}/explain`, { questionId: q.id }, aiCtx);
    expect(ex.status).toBe(200);
    expect(mock.calls).toHaveLength(1);

    const saved = await as<SavedQuestionItem>(
      a,
      'POST',
      '/saved',
      { sessionId: session.id, questionId: q.id, withExplanation: true },
      aiCtx,
    );
    expect(saved.status).toBe(200);
    expect(mock.calls).toHaveLength(1);
    expect(saved.body.explanation).toMatchObject({ summary: 'Sparad förklaring.', steps: ['Steg 1'], tip: 'Tips' });

    // Ögonblicksbilden finns kvar även utan AI, och skrivs inte över av en sparning utan förklaring.
    expect((await as(a, 'POST', '/saved', { sessionId: session.id, questionId: q.id })).status).toBe(200);
    const items = (await as<SavedQuestionsData>(a, 'GET', '/saved')).body.items;
    expect(items.find((i) => i.questionId === q.id)!.explanation?.summary).toBe('Sparad förklaring.');
    expect((await as(a, 'GET', '/saved/ids')).body).toMatchObject({ withExplanation: [q.id] });
    // Utan AI går det inte att be om en ny förklaring.
    expect(
      (await as(a, 'POST', '/saved', { sessionId: session.id, questionId: session.questions[0]!.id, withExplanation: true })).status,
    ).toBe(503);
  });

  it('ingår i exporten och försvinner med kontot', async () => {
    const [a] = users as [User];
    const exp = await as<{ saved_questions: { question_id: string }[] }>(a, 'GET', '/export');
    expect(exp.body.saved_questions.map((r) => r.question_id).sort()).toEqual([session.questions[0]!.id, session.questions[1]!.id].sort());
    expect((await as(a, 'DELETE', '/account')).status).toBe(200);
    const left = await db.query('select count(*)::int as n from saved_questions where user_id = $1', [a.id]);
    expect(left.rows[0].n).toBe(0);
  });
});
