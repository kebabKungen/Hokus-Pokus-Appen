import { z } from 'zod';
import { usernameSchema } from '@hpq/types';
import { defaultItem, shopItem, weekStart } from '@hpq/gamification';
import type { FriendPerson, FriendsData, FriendSummary, LeaderboardData, LeaderboardPeriod, LeaderboardRow } from '@hpq/core';
import { fetchAll, HttpError, type ServerContext } from './context';
import { loadProfileRow, loadStreakView, todayKey } from './progress';

/** Vänskap lagras en gång per par med user_a < user_b. */
export const pairOf = (x: string, y: string): { user_a: string; user_b: string } =>
  x < y ? { user_a: x, user_b: y } : { user_a: y, user_b: x };

export const friendRequestSchema = z.object({
  username: z.string().trim().min(1, 'Skriv ett användarnamn').max(24, 'Användarnamnet är för långt'),
});

export async function friendIds(ctx: ServerContext, userId: string): Promise<string[]> {
  const { data, error } = await ctx.db.from('friendships').select('user_a, user_b').or(`user_a.eq.${userId},user_b.eq.${userId}`);
  if (error) throw new HttpError(500, 'Kunde inte läsa vänlistan');
  return (data ?? []).map((r) => (r.user_a === userId ? r.user_b : r.user_a));
}

export async function assertFriend(ctx: ServerContext, userId: string, otherId: string): Promise<void> {
  const { data } = await ctx.db.from('friendships').select('user_a').match(pairOf(userId, otherId)).maybeSingle();
  if (!data) throw new HttpError(404, 'Ni är inte vänner');
}

/** Namn för en lista användare (bara användarnamn och visningsnamn lämnas ut). */
/** Det andra får se: profilbild, ram och titel (bara kända butikskoder). */
export function publicCosmetics(raw: unknown): NonNullable<FriendPerson['cosmetics']> {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: NonNullable<FriendPerson['cosmetics']> = {};
  for (const slot of ['avatar', 'frame', 'title'] as const) {
    const code = c[slot];
    if (typeof code === 'string' && shopItem(code)?.slot === slot) out[slot] = code;
  }
  return out;
}

/** Emoji för en emote-kod (standard 👏). */
export function emoteEmoji(code: string | null | undefined): string {
  const item = shopItem(code);
  return (item?.slot === 'emote' ? item : defaultItem('emote'))?.visual.emoji?.[0] ?? '👏';
}

export async function peopleById(ctx: ServerContext, ids: string[]): Promise<Map<string, FriendPerson & { timezone: string }>> {
  const unique = [...new Set(ids)];
  if (!unique.length) return new Map();
  const { data, error } = await ctx.db.from('profiles').select('id, username, display_name, timezone, cosmetics').in('id', unique);
  if (error) throw new HttpError(500, 'Kunde inte läsa profiler');
  return new Map(
    (data ?? []).map((p) => [
      p.id,
      { userId: p.id, username: p.username, displayName: p.display_name, timezone: p.timezone, cosmetics: publicCosmetics(p.cosmetics) },
    ]),
  );
}

export const person = (p: (FriendPerson & { timezone?: string }) | undefined, id: string): FriendPerson =>
  p
    ? { userId: p.userId, username: p.username, displayName: p.displayName, cosmetics: p.cosmetics ?? {} }
    : { userId: id, username: 'okänd', displayName: null, cosmetics: {} };

export async function getFriends(ctx: ServerContext, userId: string): Promise<FriendsData> {
  const me = await loadProfileRow(ctx, userId);
  const today = todayKey(ctx, me.timezone);
  const [ids, friendships, incoming, outgoing, cheersIn, cheersOut] = await Promise.all([
    friendIds(ctx, userId),
    ctx.db.from('friendships').select('user_a, user_b, created_at').or(`user_a.eq.${userId},user_b.eq.${userId}`),
    ctx.db.from('friend_requests').select('id, from_user, created_at').eq('to_user', userId).eq('status', 'pending').order('created_at'),
    ctx.db.from('friend_requests').select('id, to_user, created_at').eq('from_user', userId).eq('status', 'pending').order('created_at'),
    ctx.db
      .from('friend_cheers')
      .select('from_user, created_at')
      .eq('to_user', userId)
      .gte('created_at', new Date(ctx.now().getTime() - 7 * 86_400_000).toISOString())
      .order('created_at', { ascending: false }),
    ctx.db.from('friend_cheers').select('to_user').eq('from_user', userId).eq('local_date', today),
  ]);
  const people = await peopleById(ctx, [
    userId,
    ...ids,
    ...(incoming.data ?? []).map((r) => r.from_user),
    ...(outgoing.data ?? []).map((r) => r.to_user),
    ...(cheersIn.data ?? []).map((r) => r.from_user),
  ]);
  const since = new Map((friendships.data ?? []).map((f) => [f.user_a === userId ? f.user_b : f.user_a, f.created_at]));
  const cheered = new Set((cheersOut.data ?? []).map((c) => c.to_user));

  // Veckans minuter räknas från måndag i respektive väns egen tidszon.
  const friends: FriendSummary[] = await Promise.all(
    ids.map(async (id) => {
      const p = people.get(id);
      const friendToday = todayKey(ctx, p?.timezone ?? 'Europe/Stockholm');
      const [streak, stats, last] = await Promise.all([
        loadStreakView(ctx, id, friendToday),
        ctx.db.from('user_statistics').select('time_ms').eq('user_id', id).gte('date', weekStart(friendToday)).lte('date', friendToday),
        ctx.db
          .from('streak_days')
          .select('date')
          .eq('user_id', id)
          .eq('active', true)
          .order('date', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      const ms = (stats.data ?? []).reduce((a, r) => a + Number(r.time_ms), 0);
      return {
        ...person(p, id),
        streak: streak.current,
        lastActiveDate: last.data?.date ?? null,
        minutesThisWeek: Math.round(ms / 60_000),
        cheeredToday: cheered.has(id),
        since: since.get(id) ?? '',
      };
    }),
  );
  friends.sort((a, b) => b.streak - a.streak || (a.displayName ?? a.username).localeCompare(b.displayName ?? b.username, 'sv'));
  return {
    me: person(people.get(userId), userId),
    friends,
    incoming: (incoming.data ?? []).map((r) => ({
      id: r.id,
      person: person(people.get(r.from_user), r.from_user),
      createdAt: r.created_at,
    })),
    outgoing: (outgoing.data ?? []).map((r) => ({ id: r.id, person: person(people.get(r.to_user), r.to_user), createdAt: r.created_at })),
    cheers: (cheersIn.data ?? []).map((c) => ({ from: person(people.get(c.from_user), c.from_user), date: c.created_at })),
  };
}

async function makeFriends(ctx: ServerContext, x: string, y: string) {
  const { error } = await ctx.db.from('friendships').upsert(pairOf(x, y), { onConflict: 'user_a,user_b', ignoreDuplicates: true });
  if (error) throw new HttpError(500, 'Kunde inte spara vänskapen');
}

export async function sendFriendRequest(
  ctx: ServerContext,
  userId: string,
  input: z.infer<typeof friendRequestSchema>,
): Promise<FriendsData> {
  const username = input.username.replace(/^@/, '');
  if (!usernameSchema.safeParse(username).success) throw new HttpError(404, 'Hittade ingen användare med det användarnamnet');
  // citext: skiftlägesokänslig exakt jämförelse. Ingen sökning på delar av namn.
  const { data: target } = await ctx.db.from('profiles').select('id').eq('username', username).maybeSingle();
  if (!target) throw new HttpError(404, 'Hittade ingen användare med det användarnamnet');
  if (target.id === userId) throw new HttpError(400, 'Du kan inte bli vän med dig själv');
  const { data: already } = await ctx.db.from('friendships').select('user_a').match(pairOf(userId, target.id)).maybeSingle();
  if (already) throw new HttpError(409, 'Ni är redan vänner');

  const now = ctx.now().toISOString();
  // Har den andra redan frågat mig blir vi vänner direkt.
  const { data: reverse } = await ctx.db
    .from('friend_requests')
    .select('id')
    .eq('from_user', target.id)
    .eq('to_user', userId)
    .eq('status', 'pending')
    .maybeSingle();
  if (reverse) {
    await ctx.db.from('friend_requests').update({ status: 'accepted', responded_at: now }).eq('id', reverse.id);
    await makeFriends(ctx, userId, target.id);
    return getFriends(ctx, userId);
  }
  const { data: mine } = await ctx.db
    .from('friend_requests')
    .select('id, status')
    .eq('from_user', userId)
    .eq('to_user', target.id)
    .maybeSingle();
  if (mine) {
    if (mine.status !== 'pending') {
      await ctx.db.from('friend_requests').update({ status: 'pending', created_at: now, responded_at: null }).eq('id', mine.id);
    }
  } else {
    const { error } = await ctx.db.from('friend_requests').insert({ from_user: userId, to_user: target.id, created_at: now });
    if (error && error.code !== '23505') throw new HttpError(500, 'Kunde inte skicka förfrågan');
  }
  return getFriends(ctx, userId);
}

export async function respondFriendRequest(ctx: ServerContext, userId: string, requestId: string, accept: boolean): Promise<FriendsData> {
  const { data: req } = await ctx.db
    .from('friend_requests')
    .select('id, from_user, status')
    .eq('id', requestId)
    .eq('to_user', userId)
    .maybeSingle();
  if (!req) throw new HttpError(404, 'Förfrågan hittades inte');
  if (req.status === 'pending') {
    const { data: changed } = await ctx.db
      .from('friend_requests')
      .update({ status: accept ? 'accepted' : 'declined', responded_at: ctx.now().toISOString() })
      .eq('id', req.id)
      .eq('status', 'pending')
      .select('id');
    if (accept && changed?.length) await makeFriends(ctx, userId, req.from_user);
  }
  return getFriends(ctx, userId);
}

export async function removeFriend(ctx: ServerContext, userId: string, otherId: string): Promise<FriendsData> {
  await assertFriend(ctx, userId, otherId);
  const { error } = await ctx.db.from('friendships').delete().match(pairOf(userId, otherId));
  if (error) throw new HttpError(500, 'Kunde inte ta bort vännen');
  // Gamla förfrågningar markeras så att man kan bli vänner igen senare.
  await ctx.db
    .from('friend_requests')
    .update({ status: 'cancelled', responded_at: ctx.now().toISOString() })
    .or(`and(from_user.eq.${userId},to_user.eq.${otherId}),and(from_user.eq.${otherId},to_user.eq.${userId})`);
  return getFriends(ctx, userId);
}

export async function cheerFriend(ctx: ServerContext, userId: string, otherId: string): Promise<FriendsData> {
  await assertFriend(ctx, userId, otherId);
  const me = await loadProfileRow(ctx, userId);
  // Den utrustade emoten följer med hälsningen (issue #11).
  const { data: cos } = await ctx.db.from('profiles').select('cosmetics').eq('id', userId).single();
  const emote = (cos?.cosmetics as { emote?: unknown } | null)?.emote;
  const { error } = await ctx.db.from('friend_cheers').insert({
    from_user: userId,
    to_user: otherId,
    local_date: todayKey(ctx, me.timezone),
    created_at: ctx.now().toISOString(),
    emote: typeof emote === 'string' && shopItem(emote)?.slot === 'emote' ? emote : null,
  });
  if (error?.code === '23505') throw new HttpError(409, 'Du har redan önskat lycka till i dag');
  if (error) throw new HttpError(500, 'Kunde inte skicka hälsningen');
  return getFriends(ctx, userId);
}

export type LeaderboardScope = 'friends' | 'global';

/** Högst så många rader i den globala listan; min egen rad läggs alltid till. */
export const GLOBAL_LEADERBOARD_LIMIT = 100;

/**
 * Topplista under perioden: pluggade minuter, XP, svar och rätt svar.
 * friends: jag och mina vänner. global: alla som inte valt att dölja sig, plus jag själv.
 * Bara användarnamn och visningsnamn lämnas ut.
 */
export async function getLeaderboard(
  ctx: ServerContext,
  userId: string,
  period: LeaderboardPeriod,
  scope: LeaderboardScope = 'friends',
): Promise<LeaderboardData> {
  const me = await loadProfileRow(ctx, userId);
  const today = todayKey(ctx, me.timezone);
  const from = period === 'week' ? weekStart(today) : `${today.slice(0, 7)}-01`;
  let ids: string[];
  let hiddenMe = false;
  if (scope === 'global') {
    const [visible, mine] = await Promise.all([
      fetchAll((a, b) => ctx.db.from('profiles').select('id').eq('hide_from_global', false).order('id').range(a, b)),
      ctx.db.from('profiles').select('hide_from_global').eq('id', userId).single(),
    ]);
    hiddenMe = mine.data?.hide_from_global ?? false;
    ids = [...new Set([userId, ...visible.map((r) => r.id)])];
  } else {
    ids = [userId, ...(await friendIds(ctx, userId))];
  }
  const idSet = new Set(ids);
  // Globalt kan listan bli lång: läs hela perioden och filtrera här i stället för en jättelång in()-lista.
  const byUser = <T extends { user_id: string }>(rows: T[]) => rows.filter((r) => idSet.has(r.user_id));
  const [people, stats, xp] = await Promise.all([
    peopleById(ctx, ids),
    fetchAll((a, b) => {
      const q = ctx.db.from('user_statistics').select('user_id, answers, correct, time_ms').gte('date', from).lte('date', today);
      return (scope === 'global' ? q : q.in('user_id', ids)).order('user_id').order('date').range(a, b);
    }).then(byUser),
    fetchAll((a, b) => {
      const q = ctx.db.from('xp_transactions').select('id, user_id, amount').gte('local_date', from).lte('local_date', today);
      return (scope === 'global' ? q : q.in('user_id', ids)).order('id').range(a, b);
    }).then(byUser),
  ]);
  const sums = new Map(ids.map((id) => [id, { minutesMs: 0, answers: 0, correct: 0, xp: 0 }]));
  for (const r of stats) {
    const t = sums.get(r.user_id)!;
    t.minutesMs += Number(r.time_ms);
    t.answers += r.answers;
    t.correct += r.correct;
  }
  for (const r of xp) sums.get(r.user_id)!.xp += r.amount;
  const rows: Omit<LeaderboardRow, 'rank'>[] = ids.map((id) => {
    const t = sums.get(id)!;
    return {
      ...person(people.get(id), id),
      minutes: Math.round(t.minutesMs / 60_000),
      answers: t.answers,
      correct: t.correct,
      xp: t.xp,
      isMe: id === userId,
    };
  });
  rows.sort((a, b) => b.minutes - a.minutes || b.xp - a.xp || b.correct - a.correct || a.username.localeCompare(b.username));
  // Lika resultat delar placering.
  let rank = 0;
  const ranked = rows.map((r, i) => {
    const prev = rows[i - 1];
    if (!prev || prev.minutes !== r.minutes || prev.xp !== r.xp || prev.correct !== r.correct) rank = i + 1;
    return { ...r, rank };
  });
  const shown = scope === 'global' ? ranked.filter((r, i) => i < GLOBAL_LEADERBOARD_LIMIT || r.isMe) : ranked;
  return { period, scope, from, to: today, total: ranked.length, hiddenMe, rows: shown };
}
