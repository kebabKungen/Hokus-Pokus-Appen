import { readFileSync } from 'node:fs';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import pg from 'pg';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { localEnv } from './env';

const env = localEnv();
const db = new pg.Client({ connectionString: env.dbUrl });
const seedSql = readFileSync(new URL('../seed.sql', import.meta.url), 'utf8');

async function newUser(): Promise<{ client: SupabaseClient; id: string }> {
  const client = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
  const email = `test-${Date.now()}-${Math.random().toString(36).slice(2)}@example.com`;
  const { data, error } = await client.auth.signUp({ email, password: 'hemligt-lösenord-123' });
  if (error) throw error;
  return { client, id: data.user!.id };
}

let a: { client: SupabaseClient; id: string };
let b: { client: SupabaseClient; id: string };
let questionId: string;

beforeAll(async () => {
  await db.connect();
  a = await newUser();
  b = await newUser();
  const r = await db.query(`select id from questions where section = 'XYZ' order by number limit 1`);
  questionId = r.rows[0].id;
});

afterAll(async () => {
  await db.query(`delete from auth.users where email like 'test-%@example.com'`);
  await db.end();
});

describe('konton', () => {
  it('skapar profil och streak automatiskt', async () => {
    const p = await db.query('select username, xp_total from profiles where id = $1', [a.id]);
    expect(p.rows[0].username).toMatch(/^user_/);
    expect(p.rows[0].xp_total).toBe(0);
    const s = await db.query('select current from streaks where user_id = $1', [a.id]);
    expect(s.rowCount).toBe(1);
  });
});

describe('RLS – innehåll', () => {
  it('inloggad kan läsa frågor och alternativ', async () => {
    const { data, error } = await a.client.from('questions').select('id, section, question_options(label, text)').limit(5);
    expect(error).toBeNull();
    expect(data!.length).toBe(5);
    expect(data![0]!.question_options.length).toBeGreaterThanOrEqual(4);
  });

  it('facit, normer, statistik och importer är osynliga för klienter', async () => {
    for (const table of ['answer_keys', 'exam_norms', 'item_statistics', 'import_batches', 'question_versions', 'app_config', 'ai_evaluations']) {
      const { data } = await a.client.from(table).select('*').limit(1);
      expect(data ?? [], table).toEqual([]);
    }
  });

  it('anonyma får ingenting', async () => {
    const anon = createClient(env.apiUrl, env.anonKey, { auth: { persistSession: false } });
    const { data } = await anon.from('questions').select('id').limit(1);
    expect(data ?? []).toEqual([]);
  });

  it('innehåll med otillåten rättighetsstatus döljs', async () => {
    await db.query(`update questions set rights_status = 'unknown' where id = $1`, [questionId]);
    const { data } = await a.client.from('questions').select('id').eq('id', questionId);
    expect(data).toEqual([]);
    await db.query(`update questions set rights_status = 'own' where id = $1`, [questionId]);
  });
});

describe('RLS – användardata och manipulation', () => {
  it('klienten kan inte skriva XP, svar, estimat eller streaks', async () => {
    const attempts = [
      a.client.from('xp_transactions').insert({ user_id: a.id, amount: 1000, reason: 'answer', source_type: 'x', source_id: 'x', rule_version: 'x', local_date: '2026-12-09' }),
      a.client.from('streaks').update({ current: 999 }).eq('user_id', a.id),
      a.client.from('score_estimates').insert({ user_id: a.id }),
      a.client.from('practice_sessions').insert({ user_id: a.id, mode: 'quick', config: {}, items: [] }),
      a.client.from('user_achievements').insert({ user_id: a.id, achievement_code: 'x' }),
    ];
    for (const res of await Promise.all(attempts)) expect(res.error).not.toBeNull();
    const s = await db.query('select current from streaks where user_id = $1', [a.id]);
    expect(s.rows[0].current).toBe(0);
  });

  it('profil: får ändra mål men inte XP eller admin', async () => {
    const ok = await a.client.from('profiles').update({ target_score: 1.6 }).eq('id', a.id);
    expect(ok.error).toBeNull();
    const xp = await a.client.from('profiles').update({ xp_total: 99999 }).eq('id', a.id);
    expect(xp.error).not.toBeNull();
    const admin = await a.client.from('profiles').update({ is_admin: true }).eq('id', a.id);
    expect(admin.error).not.toBeNull();
    const p = await db.query('select target_score, xp_total, is_admin from profiles where id = $1', [a.id]);
    expect(Number(p.rows[0].target_score)).toBe(1.6);
    expect(p.rows[0].xp_total).toBe(0);
    expect(p.rows[0].is_admin).toBe(false);
  });

  it('ser inte andras profil eller svar', async () => {
    const { data } = await a.client.from('profiles').select('id').eq('id', b.id);
    expect(data).toEqual([]);
    const other = await b.client.from('profiles').update({ target_score: 0.5 }).eq('id', a.id).select();
    expect(other.data ?? []).toEqual([]);
  });

  it('XP-trigger och idempotens per källa', async () => {
    const insert = `insert into xp_transactions (user_id, amount, reason, source_type, source_id, rule_version, local_date)
      values ($1, 5, 'answer', 'answer', 'same-source', 'xp-v1', current_date) on conflict do nothing`;
    await db.query(insert, [a.id]);
    await db.query(insert, [a.id]);
    const p = await db.query('select xp_total from profiles where id = $1', [a.id]);
    expect(p.rows[0].xp_total).toBe(5);
  });

  it('importfunktionen kan inte anropas av klienter', async () => {
    const { error } = await a.client.rpc('import_exam_document', { doc: {} });
    expect(error).not.toBeNull();
  });
});

describe('import och versionering', () => {
  it('återimport är idempotent', async () => {
    const r = await db.query(seedSql.replace(/^--.*$/gm, ''));
    const report = (Array.isArray(r) ? r[0] : r).rows[0].import_exam_document;
    expect(report).toMatchObject({ created: 0, updated: 0, unchanged: 64 });
  });

  it('ändrat innehåll ger ny version och nytt facit, gamla versionen sparas', async () => {
    const doc = JSON.parse(seedSql.slice(seedSql.indexOf('$hpq$') + 5, seedSql.lastIndexOf('$hpq$')));
    const qid = doc.questions[0].id;
    const count = async (sql: string) => (await db.query(sql, [qid])).rows[0].n as number;
    const before = {
      version: (await db.query('select version from questions where id = $1', [qid])).rows[0].version as number,
      versions: await count('select count(*)::int as n from question_versions where question_id = $1'),
      keys: await count('select count(*)::int as n from answer_keys where question_id = $1'),
    };
    doc.questions[0].stem = doc.questions[0].stem + ' (rättad)';
    doc.questions[0].contentHash = 'changed-hash';
    try {
      const r = await db.query('select public.import_exam_document($1::jsonb) as rep', [JSON.stringify(doc)]);
      expect(r.rows[0].rep).toMatchObject({ updated: 1 });
      const v = await db.query('select version from questions where id = $1', [qid]);
      expect(v.rows[0].version).toBe(before.version + 1);
      expect(await count('select count(*)::int as n from question_versions where question_id = $1')).toBe(before.versions + 1);
      expect(await count('select count(*)::int as n from answer_keys where question_id = $1')).toBe(before.keys + 1);
    } finally {
      // Återställ ursprungsinnehållet (ny version – historiken behålls) så att testet kan köras igen.
      await db.query(seedSql.replace(/^--.*$/gm, ''));
    }
  });

  it('facit måste peka på ett alternativ i samma fråga', async () => {
    const other = await db.query(`select id from question_options where question_id <> $1 limit 1`, [questionId]);
    await expect(
      db.query(`update answer_keys set correct_option_id = $1 where question_id = $2`, [other.rows[0].id, questionId]),
    ).rejects.toThrow(/tillhör/);
  });

  it('statistik-trigger uppdateras vid svar', async () => {
    const s = await db.query(
      `insert into practice_sessions (user_id, mode, config, items) values ($1, 'quick', '{}', '[]') returning id`,
      [a.id],
    );
    const opt = await db.query('select id from question_options where question_id = $1 limit 1', [questionId]);
    await db.query(
      `insert into practice_answers (id, session_id, user_id, question_id, question_version, section, selected_option_id, is_correct, time_spent_ms, answered_at, local_date)
       values (gen_random_uuid(), $1, $2, $3, 1, 'XYZ', $4, true, 30000, now(), current_date)`,
      [s.rows[0].id, a.id, questionId, opt.rows[0].id],
    );
    const st = await db.query('select answers, correct from user_statistics where user_id = $1', [a.id]);
    expect(st.rows[0]).toMatchObject({ answers: 1, correct: 1 });
    const { data } = await a.client.from('practice_answers').select('id');
    expect(data).toHaveLength(1);
    const { data: other } = await b.client.from('practice_answers').select('id');
    expect(other).toEqual([]);
  });
});
