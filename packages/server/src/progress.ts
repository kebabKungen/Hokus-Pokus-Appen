import {
  ACHIEVEMENTS,
  CURRENT_XP_RULES,
  STREAK_MIN_ANSWERS,
  WEEKLY_GOAL_ACTIVE_DAYS,
  addDays,
  computeStreak,
  daysBetween,
  evaluateAchievements,
  levelForXp,
  localDateKey,
  streakBonus,
  weekStart,
  type ProgressSnapshot,
  type StreakState,
  type XpReason,
} from '@hpq/gamification';
import type { AchievementUnlock, SectionResult } from '@hpq/types';
import { fetchAll, HttpError, type ServerContext } from './context';

export const MAX_FREEZES = 3;

export interface ProfileRow {
  id: string;
  timezone: string;
  daily_goal_questions: number;
  target_score: number;
  xp_total: number;
}

export async function loadProfileRow(ctx: ServerContext, userId: string): Promise<ProfileRow> {
  const { data, error } = await ctx.db
    .from('profiles')
    .select('id, timezone, daily_goal_questions, target_score, xp_total')
    .eq('id', userId)
    .single();
  if (error || !data) throw new HttpError(404, 'Profilen hittades inte');
  return { ...data, target_score: Number(data.target_score) };
}

export function safeTimeZone(tz: string): string {
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz });
    return tz;
  } catch {
    return 'Europe/Stockholm';
  }
}

export function todayKey(ctx: ServerContext, tz: string): string {
  return localDateKey(ctx.now(), safeTimeZone(tz));
}

/** Idempotent XP: unik per (användare, orsak, källa). Returnerar faktiskt tilldelad XP. */
export async function awardXp(
  ctx: ServerContext,
  userId: string,
  entries: { amount: number; reason: XpReason; sourceType: string; sourceId: string; localDate: string }[],
): Promise<number> {
  return (await awardXpRows(ctx, userId, entries)).reduce((a, r) => a + r.amount, 0);
}

/** Som awardXp men returnerar de rader som faktiskt lades till (redan givna hoppas över). */
export async function awardXpRows(
  ctx: ServerContext,
  userId: string,
  entries: { amount: number; reason: XpReason; sourceType: string; sourceId: string; localDate: string }[],
): Promise<{ sourceId: string; amount: number }[]> {
  const rows = entries
    .filter((e) => e.amount > 0)
    .map((e) => ({
      user_id: userId,
      amount: Math.round(e.amount),
      reason: e.reason,
      source_type: e.sourceType,
      source_id: e.sourceId,
      rule_version: CURRENT_XP_RULES.version,
      local_date: e.localDate,
    }));
  if (rows.length === 0) return [];
  const { data, error } = await ctx.db
    .from('xp_transactions')
    .upsert(rows, { onConflict: 'user_id,reason,source_id', ignoreDuplicates: true })
    .select('amount, source_id');
  if (error) throw new HttpError(500, error.message);
  return (data ?? []).map((r) => ({ sourceId: r.source_id, amount: r.amount }));
}

/**
 * Streakbonus (issue #11): extra saldo för XP från svar, efter streakens längd i dag.
 * Hamnar bara i wallet_entries – aldrig i xp_transactions, så nivå och topplistor påverkas inte.
 */
export async function awardStreakBonus(
  ctx: ServerContext,
  userId: string,
  streakDays: number,
  answerXp: { sourceId: string; amount: number; localDate: string }[],
): Promise<number> {
  const rows = answerXp
    .map((a) => ({ ...a, bonus: streakBonus(a.amount, streakDays) }))
    .filter((a) => a.bonus > 0)
    .map((a) => ({ user_id: userId, amount: a.bonus, kind: 'streak_bonus', source_id: a.sourceId, local_date: a.localDate }));
  if (!rows.length) return 0;
  const { data, error } = await ctx.db
    .from('wallet_entries')
    .upsert(rows, { onConflict: 'user_id,kind,source_id', ignoreDuplicates: true })
    .select('amount');
  if (error) throw new HttpError(500, error.message);
  return (data ?? []).reduce((a, r) => a + r.amount, 0);
}

let achievementsSynced = false;
/** Synkar achievement-definitionerna i koden till tabellen. */
export async function syncAchievements(ctx: ServerContext): Promise<void> {
  if (achievementsSynced) return;
  const { error } = await ctx.db.from('achievements').upsert(
    ACHIEVEMENTS.map((a) => ({
      code: a.code,
      title: a.title,
      description: a.description,
      icon: a.icon,
      metric: a.metric,
      threshold: a.threshold,
      xp_reward: a.xpReward,
      hidden: a.hidden ?? false,
    })),
    { onConflict: 'code' },
  );
  if (error) throw new HttpError(500, error.message);
  achievementsSynced = true;
}

export interface StreakView extends StreakState {
  freezesAvailable: number;
}

export async function loadStreakView(ctx: ServerContext, userId: string, today: string): Promise<StreakView> {
  const days = await fetchAll((from, to) =>
    ctx.db.from('streak_days').select('date, active, frozen').eq('user_id', userId).order('date').range(from, to),
  );
  const { data: streak } = await ctx.db.from('streaks').select('freezes_available').eq('user_id', userId).maybeSingle();
  const state = computeStreak({
    activeDays: days.filter((d) => d.active).map((d) => d.date),
    frozenDays: days.filter((d) => d.frozen).map((d) => d.date),
    today,
  });
  return { ...state, freezesAvailable: streak?.freezes_available ?? 0 };
}

/**
 * Uppdaterar streak-kalender, dagsmål och veckomål efter nya svar.
 * Körs på servern – klienten kan aldrig själv sätta streak eller XP.
 */
export async function updateActivity(
  ctx: ServerContext,
  profile: ProfileRow,
  dates: string[],
): Promise<{ xp: number; milestones: number[] }> {
  const userId = profile.id;
  let xp = 0;
  const { data: before } = await ctx.db.from('streaks').select('*').eq('user_id', userId).maybeSingle();
  const prevCurrent = before?.current ?? 0;
  let freezes = before?.freezes_available ?? 1;

  for (const date of [...new Set(dates)].sort()) {
    const { data: stats } = await ctx.db
      .from('user_statistics')
      .select('answers')
      .eq('user_id', userId)
      .eq('date', date);
    const answers = (stats ?? []).reduce((a, r) => a + r.answers, 0);
    const active = answers >= STREAK_MIN_ANSWERS;

    // Freeze: om dagen blir aktiv och det finns ett glapp sedan förra aktiva dagen.
    if (active) {
      const { data: prevDay } = await ctx.db
        .from('streak_days')
        .select('date')
        .eq('user_id', userId)
        .or('active.eq.true,frozen.eq.true')
        .lt('date', date)
        .order('date', { ascending: false })
        .limit(1)
        .maybeSingle();
      if (prevDay) {
        const gap = daysBetween(prevDay.date, date) - 1;
        const { data: already } = await ctx.db
          .from('streak_days')
          .select('active')
          .eq('user_id', userId)
          .eq('date', date)
          .maybeSingle();
        if (!already?.active && gap >= 1 && gap <= freezes) {
          const frozenRows = Array.from({ length: gap }, (_, i) => ({
            user_id: userId,
            date: addDays(prevDay.date, i + 1),
            frozen: true,
          }));
          await ctx.db.from('streak_days').upsert(frozenRows, { onConflict: 'user_id,date' });
          freezes -= gap;
        }
      }
    }
    const { error } = await ctx.db
      .from('streak_days')
      .upsert({ user_id: userId, date, answers, active }, { onConflict: 'user_id,date' });
    if (error) throw new HttpError(500, error.message);

    // Dagsmål.
    const target = profile.daily_goal_questions;
    const { data: goal } = await ctx.db
      .from('daily_goals')
      .select('completed_at')
      .eq('user_id', userId)
      .eq('date', date)
      .maybeSingle();
    const completedNow = answers >= target && !goal?.completed_at;
    await ctx.db.from('daily_goals').upsert(
      {
        user_id: userId,
        date,
        target,
        progress: answers,
        completed_at: goal?.completed_at ?? (answers >= target ? ctx.now().toISOString() : null),
      },
      { onConflict: 'user_id,date' },
    );
    if (completedNow) {
      xp += await awardXp(ctx, userId, [
        { amount: CURRENT_XP_RULES.dailyGoalBonus, reason: 'daily_goal', sourceType: 'date', sourceId: date, localDate: date },
      ]);
    }

    // Veckomål: aktiva dagar i ISO-veckan. Ger XP och en streak freeze.
    const ws = weekStart(date);
    const { count } = await ctx.db
      .from('streak_days')
      .select('date', { count: 'exact', head: true })
      .eq('user_id', userId)
      .eq('active', true)
      .gte('date', ws)
      .lte('date', addDays(ws, 6));
    if ((count ?? 0) >= WEEKLY_GOAL_ACTIVE_DAYS) {
      const gained = await awardXp(ctx, userId, [
        { amount: CURRENT_XP_RULES.weeklyGoalBonus, reason: 'weekly_goal', sourceType: 'week', sourceId: ws, localDate: date },
      ]);
      if (gained > 0) {
        xp += gained;
        freezes = Math.min(MAX_FREEZES, freezes + 1);
      }
    }
  }

  const today = todayKey(ctx, profile.timezone);
  const view = await loadStreakView(ctx, userId, today);
  const { data: last } = await ctx.db
    .from('streak_days')
    .select('date')
    .eq('user_id', userId)
    .eq('active', true)
    .order('date', { ascending: false })
    .limit(1)
    .maybeSingle();
  await ctx.db.from('streaks').upsert(
    {
      user_id: userId,
      current: view.current,
      longest: Math.max(view.longest, before?.longest ?? 0),
      last_active_date: last?.date ?? null,
      freezes_available: Math.max(0, Math.min(5, freezes)),
      updated_at: ctx.now().toISOString(),
    },
    { onConflict: 'user_id' },
  );
  const milestones = [3, 7, 14, 30, 50, 100, 200, 365].filter((m) => m > prevCurrent && m <= view.current);
  return { xp, milestones };
}

export async function progressSnapshot(ctx: ServerContext, userId: string): Promise<ProgressSnapshot> {
  const [stats, sessions, streak, profile, pbs, latest] = await Promise.all([
    fetchAll((from, to) =>
      ctx.db.from('user_statistics').select('section, answers, correct').eq('user_id', userId).range(from, to),
    ),
    fetchAll((from, to) =>
      ctx.db
        .from('practice_sessions')
        .select('mode, summary')
        .eq('user_id', userId)
        .eq('state', 'completed')
        // AI-övning ger varken XP eller prestationer.
        .neq('mode', 'ai_practice')
        .range(from, to),
    ),
    ctx.db.from('streaks').select('current, longest').eq('user_id', userId).maybeSingle(),
    loadProfileRow(ctx, userId),
    ctx.db.from('score_estimates').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('is_personal_best', true),
    ctx.db
      .from('score_estimates')
      .select('total, sufficient')
      .eq('user_id', userId)
      .order('computed_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  const bySection = new Map<string, number>();
  let totalAnswers = 0;
  let totalCorrect = 0;
  for (const s of stats) {
    totalAnswers += s.answers;
    totalCorrect += s.correct;
    bySection.set(s.section, (bySection.get(s.section) ?? 0) + s.answers);
  }
  const { data: official } = await ctx.db
    .from('official_results')
    .select('normed_total')
    .eq('user_id', userId)
    .not('normed_total', 'is', null)
    .order('normed_total', { ascending: false })
    .limit(1)
    .maybeSingle();
  const perfect = sessions.filter((s) => {
    const sum = s.summary as { bySection?: SectionResult[] } | null;
    const by = sum?.bySection ?? [];
    return by.length === 1 && by[0]!.answered >= 10 && by[0]!.correct === by[0]!.answered;
  }).length;
  const estimateReached = !!latest.data?.sufficient && Number(latest.data.total) >= profile.target_score;
  const officialReached = !!official && Number(official.normed_total) >= profile.target_score;
  return {
    totalAnswers,
    totalCorrect,
    currentStreak: streak.data?.current ?? 0,
    longestStreak: streak.data?.longest ?? 0,
    completedSessions: sessions.length,
    fullExams: sessions.filter((s) => s.mode === 'full_exam').length,
    perfectSectionSessions: perfect,
    sectionsPracticed: [...bySection.values()].filter((n) => n >= 10).length,
    personalBests: pbs.count ?? 0,
    targetReached: estimateReached || officialReached ? 1 : 0,
    dailyChallenges: sessions.filter((s) => s.mode === 'daily_challenge').length,
    level: levelForXp(profile.xp_total).level,
  };
}

/** Låser upp nya achievements (och deras XP). Upprepas om XP-belöningen ger ny nivå. */
export async function unlockAchievements(
  ctx: ServerContext,
  userId: string,
  localDate: string,
): Promise<{ unlocked: AchievementUnlock[]; xp: number }> {
  await syncAchievements(ctx);
  const unlocked: AchievementUnlock[] = [];
  let xp = 0;
  for (let round = 0; round < 3; round++) {
    const snapshot = await progressSnapshot(ctx, userId);
    const { data: have } = await ctx.db.from('user_achievements').select('achievement_code').eq('user_id', userId);
    const fresh = evaluateAchievements(snapshot, (have ?? []).map((h) => h.achievement_code));
    if (fresh.length === 0) break;
    const { data: inserted, error } = await ctx.db
      .from('user_achievements')
      .upsert(
        fresh.map((a) => ({ user_id: userId, achievement_code: a.code, context: { snapshot } as never })),
        { onConflict: 'user_id,achievement_code', ignoreDuplicates: true },
      )
      .select('achievement_code');
    if (error) throw new HttpError(500, error.message);
    const codes = new Set((inserted ?? []).map((r) => r.achievement_code));
    const newly = fresh.filter((a) => codes.has(a.code));
    unlocked.push(...newly.map((a) => ({ code: a.code, title: a.title, description: a.description, icon: a.icon })));
    xp += await awardXp(
      ctx,
      userId,
      newly.map((a) => ({ amount: a.xpReward, reason: 'achievement' as const, sourceType: 'achievement', sourceId: a.code, localDate })),
    );
    if (!newly.some((a) => a.xpReward > 0)) break;
  }
  return { unlocked, xp };
}
