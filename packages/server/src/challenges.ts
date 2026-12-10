import { z } from 'zod';
import { SECTION_CODES, type SectionCode, type SessionPayload } from '@hpq/types';
import { createRng, fnv1a } from '@hpq/scoring';
import type { ChallengeKind, ChallengeStatus, ChallengeView, FriendActivity } from '@hpq/core';
import { HttpError, type ServerContext } from './context';
import { loadPool } from './content';
import { assertFriend, peopleById } from './friends';
import { awardXp, loadProfileRow, todayKey } from './progress';
import { createSession } from './sessions';

export const CHALLENGE_DAYS = 7;
export const CHALLENGE_WIN_XP = 50;
/** Högst så här många pågående tävlingar mellan två vänner. */
const MAX_RUNNING_PER_PAIR = 3;

export const createChallengeSchema = z.object({
  friendId: z.uuid('Välj en vän'),
  kind: z.enum(['week_duel', 'same_questions']),
  section: z.enum(SECTION_CODES).nullable().optional(),
  count: z.number().int().min(5, 'Minst 5 frågor').max(20, 'Högst 20 frågor').optional(),
});

interface ChallengeConfig {
  kind: ChallengeKind;
  section?: SectionCode | null;
  count?: number;
}

interface ChallengeRow {
  id: string;
  creator_id: string;
  config: unknown;
  question_ids: string[];
  status: string;
  expires_at: string | null;
  created_at: string;
}

interface ParticipantRow {
  challenge_id: string;
  user_id: string;
  session_id: string | null;
  score: number | null;
  time_ms: number | null;
  finished_at: string | null;
  declined_at: string | null;
}

const cfg = (row: ChallengeRow) => row.config as ChallengeConfig;

/** Antal rätta svar på bankens frågor under perioden (veckoduell). */
async function correctBetween(ctx: ServerContext, userId: string, from: string, to: string): Promise<number> {
  const { count, error } = await ctx.db
    .from('practice_answers')
    .select('id, questions!inner(owner_user_id)', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_correct', true)
    .gte('answered_at', from)
    .lt('answered_at', to)
    .is('questions.owner_user_id', null);
  if (error) throw new HttpError(500, 'Kunde inte räkna poäng');
  return count ?? 0;
}

/** Vinnare: flest poäng; i en samma-frågor-duell avgör kortast tid vid lika poäng. */
export function decideWinner(
  kind: ChallengeKind,
  parts: { userId: string; score: number | null; timeMs: number | null; finished: boolean }[],
): { winnerId: string | null; draw: boolean } {
  const scored = parts.filter((p) => (kind === 'week_duel' || p.finished) && p.score !== null);
  if (!scored.length) return { winnerId: null, draw: false };
  const best = Math.max(...scored.map((p) => p.score!));
  let top = scored.filter((p) => p.score === best);
  if (top.length > 1 && kind === 'same_questions') {
    const fastest = Math.min(...top.map((p) => p.timeMs ?? Number.MAX_SAFE_INTEGER));
    top = top.filter((p) => (p.timeMs ?? Number.MAX_SAFE_INTEGER) === fastest);
  }
  return top.length === 1 ? { winnerId: top[0]!.userId, draw: false } : { winnerId: null, draw: true };
}

/**
 * Avgör en tävling när den läses: nekad → avbruten, utgången veckoduell → poäng
 * sparas och vinnaren får XP, samma-frågor-duell klar när alla spelat (eller
 * när tiden gått ut). Idempotent – XP delas ut högst en gång.
 */
async function settle(
  ctx: ServerContext,
  ch: ChallengeRow,
  parts: ParticipantRow[],
): Promise<{ status: ChallengeStatus; parts: ParticipantRow[] }> {
  let status = ch.status as ChallengeStatus | 'open';
  if (status === 'open') status = 'running';
  if (status !== 'running') return { status, parts };
  const now = ctx.now();
  const expires = new Date(ch.expires_at ?? ch.created_at);
  const kind = cfg(ch).kind;
  let next: ChallengeStatus = 'running';

  if (parts.some((p) => p.declined_at)) {
    next = 'cancelled';
  } else if (kind === 'week_duel') {
    if (now >= expires) {
      for (const p of parts) {
        p.score = await correctBetween(ctx, p.user_id, ch.created_at, expires.toISOString());
        await ctx.db
          .from('challenge_participants')
          .update({ score: p.score, finished_at: expires.toISOString() })
          .match({ challenge_id: ch.id, user_id: p.user_id });
        p.finished_at = expires.toISOString();
      }
      next = 'finished';
    }
  } else if (parts.every((p) => p.finished_at)) {
    next = 'finished';
  } else if (now >= expires) {
    next = parts.some((p) => p.finished_at) ? 'finished' : 'expired';
  }

  if (next === 'running') return { status: 'running', parts };
  await ctx.db.from('challenges').update({ status: next }).eq('id', ch.id).in('status', ['open', 'running']);
  if (next === 'finished') {
    const { winnerId } = decideWinner(
      kind,
      parts.map((p) => ({ userId: p.user_id, score: p.score, timeMs: p.time_ms, finished: !!p.finished_at })),
    );
    if (winnerId) {
      const profile = await loadProfileRow(ctx, winnerId);
      await awardXp(ctx, winnerId, [
        {
          amount: CHALLENGE_WIN_XP,
          reason: 'challenge_win',
          sourceType: 'challenge',
          sourceId: ch.id,
          localDate: todayKey(ctx, profile.timezone),
        },
      ]);
    }
  }
  return { status: next, parts };
}

async function loadChallenges(ctx: ServerContext, ids: string[]) {
  if (!ids.length) return { rows: [] as ChallengeRow[], parts: [] as ParticipantRow[] };
  const [ch, pa] = await Promise.all([
    ctx.db.from('challenges').select('id, creator_id, config, question_ids, status, expires_at, created_at').in('id', ids),
    ctx.db
      .from('challenge_participants')
      .select('challenge_id, user_id, session_id, score, time_ms, finished_at, declined_at')
      .in('challenge_id', ids),
  ]);
  if (ch.error || pa.error) throw new HttpError(500, 'Kunde inte läsa tävlingar');
  return { rows: (ch.data ?? []) as ChallengeRow[], parts: (pa.data ?? []) as ParticipantRow[] };
}

async function views(ctx: ServerContext, userId: string, ids: string[]): Promise<ChallengeView[]> {
  const { rows, parts } = await loadChallenges(ctx, ids);
  const people = await peopleById(
    ctx,
    parts.map((p) => p.user_id),
  );
  const now = ctx.now();
  const out: ChallengeView[] = [];
  for (const row of rows) {
    const settled = await settle(
      ctx,
      row,
      parts.filter((p) => p.challenge_id === row.id),
    );
    const c = cfg(row);
    const mine = settled.parts.find((p) => p.user_id === userId);
    // Pågående veckoduell: visa ställningen just nu.
    const live =
      c.kind === 'week_duel' && settled.status === 'running'
        ? await Promise.all(
            settled.parts.map((p) => correctBetween(ctx, p.user_id, row.created_at, new Date(now.getTime() + 1).toISOString())),
          )
        : null;
    const participants = settled.parts.map((p, i) => {
      const person = people.get(p.user_id);
      return {
        userId: p.user_id,
        username: person?.username ?? 'okänd',
        displayName: person?.displayName ?? null,
        score: live ? live[i]! : p.score,
        timeSec: p.time_ms === null ? null : Math.round(p.time_ms / 1000),
        finished: !!p.finished_at,
        declined: !!p.declined_at,
        isMe: p.user_id === userId,
      };
    });
    participants.sort((a, b) => Number(b.isMe) - Number(a.isMe));
    const result =
      settled.status === 'finished'
        ? decideWinner(
            c.kind,
            settled.parts.map((p) => ({ userId: p.user_id, score: p.score, timeMs: p.time_ms, finished: !!p.finished_at })),
          )
        : { winnerId: null, draw: false };
    const running = settled.status === 'running';
    out.push({
      id: row.id,
      kind: c.kind,
      status: settled.status,
      createdAt: row.created_at,
      expiresAt: row.expires_at ?? row.created_at,
      createdByMe: row.creator_id === userId,
      questionCount: c.kind === 'same_questions' ? row.question_ids.length : null,
      section: c.section ?? null,
      participants,
      winnerId: result.winnerId,
      draw: result.draw,
      mySessionId: mine?.session_id ?? null,
      canStart: running && c.kind === 'same_questions' && !!mine && !mine.finished_at,
      canDecline: running && !!mine && !mine.finished_at && !mine.session_id,
    });
  }
  const order = (v: ChallengeView) => (v.status === 'running' ? 0 : 1);
  return out.sort((a, b) => order(a) - order(b) || b.createdAt.localeCompare(a.createdAt));
}

async function myChallengeIds(ctx: ServerContext, userId: string, limit = 40): Promise<string[]> {
  const { data, error } = await ctx.db
    .from('challenge_participants')
    .select('challenge_id, challenges!inner(created_at)')
    .eq('user_id', userId);
  if (error) throw new HttpError(500, 'Kunde inte läsa tävlingar');
  return (data ?? [])
    .sort((a, b) =>
      ((b.challenges as unknown as { created_at: string }).created_at ?? '').localeCompare(
        (a.challenges as unknown as { created_at: string }).created_at ?? '',
      ),
    )
    .slice(0, limit)
    .map((r) => r.challenge_id);
}

export async function listChallenges(ctx: ServerContext, userId: string): Promise<ChallengeView[]> {
  return views(ctx, userId, await myChallengeIds(ctx, userId));
}

async function oneView(ctx: ServerContext, userId: string, id: string): Promise<ChallengeView> {
  const [v] = await views(ctx, userId, [id]);
  if (!v || !v.participants.some((p) => p.isMe)) throw new HttpError(404, 'Tävlingen hittades inte');
  return v;
}

export async function createChallenge(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof createChallengeSchema>,
): Promise<ChallengeView> {
  if (input.friendId === userId) throw new HttpError(400, 'Du kan inte utmana dig själv');
  await assertFriend(ctx, userId, input.friendId);
  // Begränsa antalet pågående tävlingar mellan samma par.
  const running = (await listChallenges(ctx, userId)).filter(
    (c) => c.status === 'running' && c.participants.some((p) => p.userId === input.friendId),
  );
  if (running.length >= MAX_RUNNING_PER_PAIR) throw new HttpError(409, `Ni har redan ${MAX_RUNNING_PER_PAIR} pågående tävlingar`);

  const now = ctx.now();
  let questionIds: string[] = [];
  const config: ChallengeConfig = { kind: input.kind };
  if (input.kind === 'same_questions') {
    const count = input.count ?? 10;
    const pool = await loadPool(ctx, input.section ? [input.section] : undefined);
    if (pool.length < count) throw new HttpError(400, 'Det finns för få frågor för en sådan tävling');
    const rng = createRng(fnv1a(`${userId}:${input.friendId}:${now.toISOString()}`));
    const shuffled = [...pool];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j]!, shuffled[i]!];
    }
    questionIds = shuffled.slice(0, count).map((q) => q.id);
    config.count = count;
    config.section = input.section ?? null;
  }
  const { data, error } = await ctx.db
    .from('challenges')
    .insert({
      creator_id: userId,
      type: 'async',
      config: config as never,
      question_ids: questionIds,
      status: 'running',
      created_at: now.toISOString(),
      expires_at: new Date(now.getTime() + CHALLENGE_DAYS * 86_400_000).toISOString(),
    })
    .select('id')
    .single();
  if (error || !data) throw new HttpError(500, 'Kunde inte skapa tävlingen');
  const { error: pErr } = await ctx.db.from('challenge_participants').insert([
    { challenge_id: data.id, user_id: userId },
    { challenge_id: data.id, user_id: input.friendId },
  ]);
  if (pErr) {
    await ctx.db.from('challenges').delete().eq('id', data.id);
    throw new HttpError(500, 'Kunde inte skapa tävlingen');
  }
  return oneView(ctx, userId, data.id);
}

export async function declineChallenge(ctx: ServerContext, userId: string, id: string): Promise<ChallengeView> {
  const v = await oneView(ctx, userId, id);
  if (!v.canDecline) throw new HttpError(409, 'Tävlingen kan inte avböjas nu');
  await ctx.db
    .from('challenge_participants')
    .update({ declined_at: ctx.now().toISOString() })
    .match({ challenge_id: id, user_id: userId })
    .is('finished_at', null);
  return oneView(ctx, userId, id);
}

export async function startChallenge(ctx: ServerContext, userId: string, id: string): Promise<SessionPayload> {
  const v = await oneView(ctx, userId, id);
  if (v.kind !== 'same_questions') throw new HttpError(400, 'Veckoduellen spelas med vanliga pass');
  if (!v.canStart) throw new HttpError(409, 'Tävlingen kan inte spelas nu');
  return createSession(ctx, userId, { mode: 'challenge', challengeId: id });
}

/** Frågorna i en samma-frågor-duell för en deltagare (anropas när passet skapas). */
export async function challengeQuestionIds(
  ctx: ServerContext,
  userId: string,
  id: string,
): Promise<{ questionIds: string[]; sessionId: string | null }> {
  const v = await oneView(ctx, userId, id);
  if (v.kind !== 'same_questions' || v.status !== 'running') throw new HttpError(409, 'Tävlingen kan inte spelas nu');
  const me = v.participants.find((p) => p.isMe)!;
  if (me.declined || me.finished) throw new HttpError(409, 'Du har redan spelat klart eller avböjt');
  const { data } = await ctx.db.from('challenges').select('question_ids').eq('id', id).single();
  return { questionIds: data?.question_ids ?? [], sessionId: v.mySessionId };
}

/** Händelser till startsidan: hälsningar och nya utmaningar de senaste tre dygnen. */
export async function friendActivity(ctx: ServerContext, userId: string): Promise<FriendActivity[]> {
  const since = new Date(ctx.now().getTime() - 3 * 86_400_000).toISOString();
  const [cheers, invites] = await Promise.all([
    ctx.db.from('friend_cheers').select('from_user, created_at').eq('to_user', userId).gte('created_at', since),
    ctx.db
      .from('challenge_participants')
      .select('challenge_id, declined_at, finished_at, challenges!inner(creator_id, config, status, created_at)')
      .eq('user_id', userId)
      .neq('challenges.creator_id', userId)
      .gte('challenges.created_at', since),
  ]);
  const inv = (invites.data ?? []).map((r) => ({
    ...r,
    ch: r.challenges as unknown as { creator_id: string; config: ChallengeConfig; status: string; created_at: string },
  }));
  const people = await peopleById(ctx, [...(cheers.data ?? []).map((c) => c.from_user), ...inv.map((r) => r.ch.creator_id)]);
  const who = (id: string) => {
    const p = people.get(id);
    return { userId: id, username: p?.username ?? 'okänd', displayName: p?.displayName ?? null };
  };
  const items: FriendActivity[] = [
    ...(cheers.data ?? []).map((c) => ({
      kind: 'cheer' as const,
      from: who(c.from_user),
      at: c.created_at,
      text: 'önskade dig lycka till!',
    })),
    ...inv
      .filter((r) => !r.declined_at && !r.finished_at && ['open', 'running'].includes(r.ch.status))
      .map((r) => ({
        kind: 'challenge_invite' as const,
        from: who(r.ch.creator_id),
        at: r.ch.created_at,
        challengeId: r.challenge_id,
        text: r.ch.config.kind === 'week_duel' ? 'utmanade dig till en veckoduell' : 'utmanade dig på samma frågor',
      })),
  ];
  return items.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
}
