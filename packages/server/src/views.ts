import {
  SECTION_CODES,
  findProgram,
  profileUpdateSchema,
  programTarget,
  type Profile,
  type ProfileUpdate,
  type SectionCode,
  type SessionItem,
  type SessionMode,
} from '@hpq/types';
import {
  ACHIEVEMENTS,
  achievementProgress,
  addDays,
  dailyGoalState,
  levelForXp,
  levelTitle,
  weekStart,
  weeklyGoalState,
} from '@hpq/gamification';
import {
  progressToTarget,
  ruleBasedEngine,
  strengthsAndWeaknesses,
  type DashboardData,
  type DayActivity,
  type ExamListItem,
  type ProgressData,
  type QuestionHistoryItem,
  type SessionHistoryItem,
  type PopulationPart,
  type PopulationStats,
  type StatsData,
} from '@hpq/core';
import { percentileBelow, poolDistributions, type ExamDistribution } from '@hpq/scoring';
import type { Tables } from '@hpq/database';
import { fetchAll, HttpError, type ServerContext } from './context';
import { bankOverview } from './content';
import { currentEstimateRow, delta30d, rowSections, rowToSummary } from './estimates';
import { loadProfileRow, loadStreakView, progressSnapshot, syncAchievements, todayKey } from './progress';
import { sectionSignals } from './sessions';
import { friendActivity } from './challenges';
import { assertThemeAllowed, cleanCosmetics, ownedItems } from './shop';

function mapProfile(p: Tables<'profiles'>, owned: string[]): Profile {
  return {
    id: p.id,
    username: p.username,
    displayName: p.display_name,
    avatarPath: p.avatar_path,
    targetScore: Number(p.target_score),
    targetProgram: p.target_program,
    examDate: p.exam_date,
    dailyGoalQuestions: p.daily_goal_questions,
    timezone: p.timezone,
    privacyLevel: p.privacy_level as Profile['privacyLevel'],
    hideFromGlobal: p.hide_from_global,
    appearance: (p.appearance as Profile['appearance']) ?? null,
    onboardingCompleted: p.onboarding_completed,
    theme: p.theme as Profile['theme'],
    remindersEnabled: p.reminders_enabled,
    reminderTime: p.reminder_time,
    xpTotal: p.xp_total,
    createdAt: p.created_at,
    cosmetics: cleanCosmetics(p.cosmetics),
    ownedItems: owned,
  };
}

export async function getProfile(ctx: ServerContext, userId: string): Promise<Profile> {
  const { data, error } = await ctx.db.from('profiles').select('*').eq('id', userId).single();
  if (error || !data) throw new HttpError(404, 'Profilen hittades inte');
  return mapProfile(data, await ownedItems(ctx, userId));
}

export async function updateProfile(ctx: ServerContext, userId: string, input: ProfileUpdate): Promise<Profile> {
  const u = profileUpdateSchema.parse(input);
  if (u.timezone) {
    try {
      new Intl.DateTimeFormat('en', { timeZone: u.timezone });
    } catch {
      throw new HttpError(400, 'Okänd tidszon');
    }
  }
  const patch: Partial<Tables<'profiles'>> = {};
  if (u.username !== undefined) patch.username = u.username;
  if (u.displayName !== undefined) patch.display_name = u.displayName;
  if (u.targetScore !== undefined) patch.target_score = u.targetScore;
  if (u.targetProgram !== undefined) {
    patch.target_program = u.targetProgram;
    // Utan eget mål blir målet programmets gräns + marginal.
    const program = findProgram(u.targetProgram);
    if (program && u.targetScore === undefined) patch.target_score = programTarget(program);
  }
  if (u.examDate !== undefined) patch.exam_date = u.examDate;
  if (u.dailyGoalQuestions !== undefined) patch.daily_goal_questions = u.dailyGoalQuestions;
  if (u.timezone !== undefined) patch.timezone = u.timezone;
  if (u.privacyLevel !== undefined) patch.privacy_level = u.privacyLevel;
  if (u.hideFromGlobal !== undefined) patch.hide_from_global = u.hideFromGlobal;
  if (u.appearance !== undefined) {
    await assertThemeAllowed(ctx, userId, u.appearance?.preset);
    patch.appearance = u.appearance;
  }
  if (u.onboardingCompleted !== undefined) patch.onboarding_completed = u.onboardingCompleted;
  if (u.theme !== undefined) patch.theme = u.theme;
  if (u.remindersEnabled !== undefined) patch.reminders_enabled = u.remindersEnabled;
  if (u.reminderTime !== undefined) patch.reminder_time = u.reminderTime;
  const { data, error } = await ctx.db.from('profiles').update(patch).eq('id', userId).select('*').single();
  if (error) {
    if (error.code === '23505') throw new HttpError(409, 'Användarnamnet är upptaget');
    throw new HttpError(400, error.message);
  }
  return mapProfile(data, await ownedItems(ctx, userId));
}

async function dailyActivity(ctx: ServerContext, userId: string, fromDate?: string): Promise<DayActivity[]> {
  const stats = await fetchAll((from, to) => {
    let q = ctx.db.from('user_statistics').select('date, answers, correct, time_ms').eq('user_id', userId);
    if (fromDate) q = q.gte('date', fromDate);
    return q.order('date').range(from, to);
  });
  const xp = await fetchAll((from, to) => {
    let q = ctx.db.from('xp_transactions').select('local_date, amount').eq('user_id', userId);
    if (fromDate) q = q.gte('local_date', fromDate);
    return q.range(from, to);
  });
  const map = new Map<string, DayActivity>();
  const get = (date: string) => {
    const d = map.get(date) ?? { date, answers: 0, correct: 0, timeSec: 0, xp: 0 };
    map.set(date, d);
    return d;
  };
  for (const s of stats) {
    const d = get(s.date);
    d.answers += s.answers;
    d.correct += s.correct;
    d.timeSec += Math.round(Number(s.time_ms) / 1000);
  }
  for (const x of xp) get(x.local_date).xp += x.amount;
  return [...map.values()].sort((a, b) => a.date.localeCompare(b.date));
}

export async function getDashboard(ctx: ServerContext, userId: string): Promise<DashboardData> {
  const profile = await getProfile(ctx, userId);
  const today = todayKey(ctx, profile.timezone);
  const ws = weekStart(today);
  const [row, streak, days, signals, bank, active, daily] = await Promise.all([
    currentEstimateRow(ctx, userId),
    loadStreakView(ctx, userId, today),
    dailyActivity(ctx, userId, ws),
    sectionSignals(ctx, userId),
    bankOverview(ctx),
    ctx.db
      .from('practice_sessions')
      .select('id, mode, items, started_at')
      .eq('user_id', userId)
      .in('state', ['active', 'paused'])
      .neq('mode', 'daily_challenge')
      .order('last_activity_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    ctx.db
      .from('practice_sessions')
      .select('state, summary')
      .eq('user_id', userId)
      .eq('daily_challenge_date', today)
      .maybeSingle(),
  ]);
  const estimate = rowToSummary(row, await delta30d(ctx, row));
  const todayAct = days.find((d) => d.date === today);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(ws, i);
    return days.find((d) => d.date === date) ?? { date, answers: 0, correct: 0, timeSec: 0, xp: 0 };
  });
  const { count: activeDays } = await ctx.db
    .from('streak_days')
    .select('date', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('active', true)
    .gte('date', ws)
    .lte('date', addDays(ws, 6));
  let continueSession: DashboardData['continueSession'] = null;
  if (active.data) {
    const { count } = await ctx.db
      .from('practice_answers')
      .select('id', { count: 'exact', head: true })
      .eq('session_id', active.data.id);
    const total = (active.data.items as SessionItem[]).length;
    if ((count ?? 0) < total) {
      continueSession = {
        id: active.data.id,
        mode: active.data.mode as SessionMode,
        answered: count ?? 0,
        total,
        startedAt: active.data.started_at,
      };
    }
  }
  const dc = daily.data;
  const dcSummary = dc?.summary as { correct?: number } | null;
  const level = levelForXp(profile.xpTotal);
  return {
    profile,
    estimate,
    progressToTarget: estimate.sufficient ? progressToTarget(estimate.total, profile.targetScore) : 0,
    dailyGoal: dailyGoalState(todayAct?.answers ?? 0, profile.dailyGoalQuestions),
    weeklyGoal: weeklyGoalState(activeDays ?? 0),
    streak,
    level: { ...level, title: levelTitle(level.level) },
    recommendation: ruleBasedEngine.recommend({ signals, now: ctx.now() })[0] ?? null,
    week: {
      days: weekDays,
      answers: weekDays.reduce((a, d) => a + d.answers, 0),
      correct: weekDays.reduce((a, d) => a + d.correct, 0),
      timeSec: weekDays.reduce((a, d) => a + d.timeSec, 0),
      xp: weekDays.reduce((a, d) => a + d.xp, 0),
    },
    continueSession,
    dailyChallenge: {
      available: bank.total > 0,
      completed: dc?.state === 'completed',
      correct: dc?.state === 'completed' ? (dcSummary?.correct ?? null) : null,
      total: 10,
    },
    bank,
    friendsActivity: await friendActivity(ctx, userId),
  };
}

export async function getStats(ctx: ServerContext, userId: string): Promise<StatsData> {
  const profile = await loadProfileRow(ctx, userId);
  const row = await currentEstimateRow(ctx, userId);
  const estimate = rowToSummary(row, await delta30d(ctx, row));
  const sectionsEst = rowSections(row);
  const [daily, statsRows, estimates, sessions, official, answers, signals] = await Promise.all([
    dailyActivity(ctx, userId),
    fetchAll((from, to) =>
      ctx.db.from('user_statistics').select('date, section, answers, correct, time_ms').eq('user_id', userId).range(from, to),
    ),
    fetchAll((from, to) =>
      ctx.db
        .from('score_estimates')
        .select('computed_at, total, total_low, total_high, verbal, quant, answers, sufficient, total_median, is_personal_best')
        .eq('user_id', userId)
        .order('computed_at')
        .range(from, to),
    ),
    ctx.db.from('practice_sessions').select('id', { count: 'exact', head: true }).eq('user_id', userId).eq('state', 'completed'),
    ctx.db
      .from('official_results')
      .select('session_id, created_at, normed_verbal, normed_quant, normed_total, raw_verbal, raw_quant, exams(label)')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    fetchAll((from, to) =>
      ctx.db.from('practice_answers').select('question_id, is_correct, questions!inner(difficulty)').eq('user_id', userId).is('questions.owner_user_id', null).range(from, to),
    ),
    sectionSignals(ctx, userId),
  ]);
  const population = await populationStats(ctx, estimate);
  const streak = await loadStreakView(ctx, userId, todayKey(ctx, profile.timezone));

  // En punkt per dag (sista estimatet den dagen), endast tillräckliga estimat.
  const byDay = new Map<string, (typeof estimates)[number]>();
  for (const e of estimates) if (e.sufficient) byDay.set(e.computed_at.slice(0, 10), e);
  const history = [...byDay.entries()].map(([date, e]) => ({
    date,
    total: Number(e.total),
    low: Number(e.total_low),
    high: Number(e.total_high),
    verbal: Number(e.verbal),
    quant: Number(e.quant),
    answers: e.answers,
  }));

  const sections = SECTION_CODES.map((section) => {
    const rows = statsRows.filter((r) => r.section === section);
    const answered = rows.reduce((a, r) => a + r.answers, 0);
    const correct = rows.reduce((a, r) => a + r.correct, 0);
    const timeSec = Math.round(rows.reduce((a, r) => a + Number(r.time_ms), 0) / 1000);
    const est = sectionsEst?.[section];
    const sig = signals.find((s) => s.section === section)!;
    return {
      section,
      answered,
      correct,
      accuracy: answered ? correct / answered : null,
      timeSec,
      avgTimeSec: answered ? timeSec / answered : null,
      thetaMean: est?.thetaMean ?? 0,
      thetaSd: est?.thetaSd ?? 1,
      expectedAccuracy: est?.expectedAccuracy ?? 0.5,
      trend30d: sig.trend30d,
      lastPracticedAt: sig.lastPracticedAt,
    };
  });

  const diff = new Map<string, { answered: number; correct: number }>();
  for (const a of answers) {
    const d = (a.questions as { difficulty: string | null } | null)?.difficulty ?? 'okänd';
    const v = diff.get(d) ?? { answered: 0, correct: 0 };
    v.answered++;
    if (a.is_correct) v.correct++;
    diff.set(d, v);
  }

  const group = (keyOf: (date: string) => string) => {
    const m = new Map<string, { answers: number; correct: number; timeSec: number; xp: number }>();
    for (const d of daily) {
      const k = keyOf(d.date);
      const v = m.get(k) ?? { answers: 0, correct: 0, timeSec: 0, xp: 0 };
      v.answers += d.answers;
      v.correct += d.correct;
      v.timeSec += d.timeSec;
      v.xp += d.xp;
      m.set(k, v);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b));
  };
  const best = estimates.filter((e) => e.sufficient).sort((a, b) => Number(b.total_median) - Number(a.total_median))[0];
  const off = official.data ?? [];
  const { strengths, weaknesses } = strengthsAndWeaknesses(signals);
  return {
    estimate,
    history,
    sections,
    byDifficulty: [...diff.entries()].map(([difficulty, v]) => ({ difficulty, ...v })),
    daily,
    weekly: group(weekStart).map(([weekStart, v]) => ({ weekStart, ...v })),
    monthly: group((d) => d.slice(0, 7)).map(([month, v]) => ({ month, ...v })),
    totals: {
      answers: daily.reduce((a, d) => a + d.answers, 0),
      correct: daily.reduce((a, d) => a + d.correct, 0),
      timeSec: daily.reduce((a, d) => a + d.timeSec, 0),
      sessions: sessions.count ?? 0,
      xp: daily.reduce((a, d) => a + d.xp, 0),
    },
    records: {
      personalBestEstimate: best ? Number(best.total) : null,
      personalBestDate: best ? best.computed_at : null,
      longestStreak: streak.longest,
      mostAnswersInDay: daily.reduce((m, d) => Math.max(m, d.answers), 0),
      bestOfficialTotal: off.reduce<number | null>((m, o) => (o.normed_total === null ? m : Math.max(m ?? 0, Number(o.normed_total))), null),
    },
    officialResults: off.map((o) => ({
      sessionId: o.session_id,
      examLabel: (o.exams as { label: string } | null)?.label ?? 'Prov',
      date: o.created_at,
      normedVerbal: o.normed_verbal === null ? null : Number(o.normed_verbal),
      normedQuant: o.normed_quant === null ? null : Number(o.normed_quant),
      normedTotal: o.normed_total === null ? null : Number(o.normed_total),
      rawVerbal: o.raw_verbal,
      rawQuant: o.raw_quant,
    })),
    strengths,
    weaknesses,
    recommendations: ruleBasedEngine.recommend({ signals, now: ctx.now() }),
    population,
  };
}

/** Fördelningen bland provdeltagarna på de officiella prov som har normeringsstatistik. */
export async function populationStats(
  ctx: ServerContext,
  estimate: Pick<StatsData['estimate'], 'sufficient' | 'verbal' | 'verbalLow' | 'verbalHigh' | 'quant' | 'quantLow' | 'quantHigh'>,
): Promise<PopulationStats | null> {
  const [stats, dist] = await Promise.all([
    ctx.db.from('exam_part_stats').select('exam_id, part, mean, sd, test_takers, exams!inner(label, exam_date)'),
    fetchAll((from, to) => ctx.db.from('exam_norm_distribution').select('exam_id, part, normed, test_takers').range(from, to)),
  ]);
  if (stats.error) throw new HttpError(500, 'Kunde inte läsa normeringsstatistik');
  const rows = stats.data ?? [];
  if (!rows.length) return null;
  const part = (p: 'verbal' | 'quant', est: number, low: number, high: number): PopulationPart | null => {
    const exams: ExamDistribution[] = rows
      .filter((r) => r.part === p)
      .map((r) => ({
        mean: Number(r.mean),
        sd: Number(r.sd),
        testTakers: r.test_takers,
        rows: dist.filter((d) => d.exam_id === r.exam_id && d.part === p).map((d) => ({ normed: Number(d.normed), testTakers: d.test_takers })),
      }));
    const pooled = poolDistributions(exams);
    if (!pooled) return null;
    const has = estimate.sufficient;
    return {
      ...pooled,
      estimate: has ? est : null,
      low: has ? low : null,
      high: has ? high : null,
      percentile: has ? percentileBelow(pooled.bins, est) : null,
    };
  };
  const labels = [...new Map(rows.map((r) => [r.exam_id, r.exams as unknown as { label: string; exam_date: string | null }])).values()]
    .sort((a, b) => (b.exam_date ?? '').localeCompare(a.exam_date ?? ''))
    .map((e) => e.label);
  return {
    verbal: part('verbal', estimate.verbal, estimate.verbalLow, estimate.verbalHigh),
    quant: part('quant', estimate.quant, estimate.quantLow, estimate.quantHigh),
    examLabels: labels,
  };
}

export async function getProgress(ctx: ServerContext, userId: string): Promise<ProgressData> {
  await syncAchievements(ctx);
  const profile = await loadProfileRow(ctx, userId);
  const today = todayKey(ctx, profile.timezone);
  const [streak, snapshot, unlocked, days, xp] = await Promise.all([
    loadStreakView(ctx, userId, today),
    progressSnapshot(ctx, userId),
    ctx.db.from('user_achievements').select('achievement_code, unlocked_at').eq('user_id', userId),
    ctx.db
      .from('streak_days')
      .select('date, active, frozen, answers')
      .eq('user_id', userId)
      .gte('date', addDays(today, -120))
      .order('date'),
    dailyActivity(ctx, userId, addDays(today, -90)),
  ]);
  const level = levelForXp(profile.xp_total);
  const at = new Map((unlocked.data ?? []).map((u) => [u.achievement_code, u.unlocked_at]));
  const dayMap = new Map((days.data ?? []).map((d) => [d.date, d]));
  return {
    level: { ...level, title: levelTitle(level.level) },
    streak,
    calendar: Array.from({ length: 120 }, (_, i) => {
      const date = addDays(today, i - 119);
      const d = dayMap.get(date);
      return { date, active: d?.active ?? false, frozen: d?.frozen ?? false, answers: d?.answers ?? 0 };
    }),
    achievements: ACHIEVEMENTS.filter((a) => !a.hidden || at.has(a.code)).map((a) => ({
      code: a.code,
      title: a.title,
      description: a.description,
      icon: a.icon,
      unlockedAt: at.get(a.code) ?? null,
      progress: at.has(a.code) ? 1 : achievementProgress(a, snapshot),
      xpReward: a.xpReward,
    })),
    xpHistory: xp.map((d) => ({ date: d.date, xp: d.xp })),
    freezesAvailable: streak.freezesAvailable,
  };
}

export async function listExams(ctx: ServerContext, userId: string): Promise<ExamListItem[]> {
  const { data: exams, error } = await ctx.db
    .from('exams')
    .select('id, label, year, term, provenance, questions(count), exam_norms(count)')
    .order('year', { ascending: false })
    // Senaste provtillfället först inom året (term i bokstavsordning sätter våren före hösten).
    .order('exam_date', { ascending: false, nullsFirst: false })
    .order('term', { ascending: false });
  if (error) throw new HttpError(500, error.message);
  const { data: attempts } = await ctx.db
    .from('practice_sessions')
    .select('exam_id, state, official_results(normed_total)')
    .eq('user_id', userId)
    .eq('mode', 'full_exam');
  return (exams ?? []).map((e) => {
    const mine = (attempts ?? []).filter((a) => a.exam_id === e.id && a.state === 'completed');
    const totals = mine
      .flatMap((a) => (a.official_results as unknown as { normed_total: number | null }[] | { normed_total: number | null } | null) ?? [])
      .flat()
      .map((r) => (r as { normed_total: number | null }).normed_total)
      .filter((x): x is number => x !== null)
      .map(Number);
    return {
      id: e.id,
      label: e.label,
      year: e.year,
      term: e.term,
      provenance: e.provenance,
      questionCount: (e.questions as unknown as { count: number }[])[0]?.count ?? 0,
      hasNorms: ((e.exam_norms as unknown as { count: number }[])[0]?.count ?? 0) > 0,
      attempts: mine.length,
      bestTotal: totals.length ? Math.max(...totals) : null,
    };
  });
}

export async function listSessions(ctx: ServerContext, userId: string): Promise<SessionHistoryItem[]> {
  const { data, error } = await ctx.db
    .from('practice_sessions')
    .select('id, mode, state, started_at, completed_at, items, config, practice_answers(is_correct)')
    .eq('user_id', userId)
    .order('started_at', { ascending: false })
    .limit(100);
  if (error) throw new HttpError(500, error.message);
  return (data ?? []).map((s) => {
    const ans = (s.practice_answers ?? []) as { is_correct: boolean }[];
    return {
      id: s.id,
      mode: s.mode as SessionMode,
      state: s.state,
      startedAt: s.started_at,
      completedAt: s.completed_at,
      answered: ans.length,
      correct: ans.filter((a) => a.is_correct).length,
      total: (s.items as SessionItem[]).length,
      sections: ((s.config as { sections?: SectionCode[] }).sections ?? []) as SectionCode[],
    };
  });
}

export async function sectionHistory(ctx: ServerContext, userId: string, section: SectionCode): Promise<QuestionHistoryItem[]> {
  if (!SECTION_CODES.includes(section)) throw new HttpError(400, 'Okänt delprov');
  const { data, error } = await ctx.db
    .from('practice_answers')
    .select('question_id, section, answered_at, is_correct, time_spent_ms, questions!inner(stem)')
    .eq('user_id', userId)
    .eq('section', section)
    // AI-uppgifter hålls skilda från provhistoriken.
    .is('questions.owner_user_id', null)
    .order('answered_at', { ascending: false })
    .limit(200);
  if (error) throw new HttpError(500, error.message);
  return (data ?? []).map((a) => ({
    questionId: a.question_id,
    section: a.section as SectionCode,
    stem: (a.questions as { stem: string } | null)?.stem ?? '',
    answeredAt: a.answered_at,
    isCorrect: a.is_correct,
    timeSpentMs: a.time_spent_ms,
  }));
}

/** All användardata (GDPR-export). Innehåller inte frågetexter eller facit. */
export async function exportData(ctx: ServerContext, userId: string): Promise<unknown> {
  const tables = [
    'practice_sessions',
    'practice_answers',
    'score_estimates',
    'official_results',
    'xp_transactions',
    'user_achievements',
    'streak_days',
    'daily_goals',
    'saved_questions',
  ] as const;
  const out: Record<string, unknown> = {
    exportedAt: ctx.now().toISOString(),
    profile: await getProfile(ctx, userId),
  };
  for (const t of tables) {
    out[t] = await fetchAll((from, to) => ctx.db.from(t).select('*').eq('user_id', userId).range(from, to));
  }
  const { data: streak } = await ctx.db.from('streaks').select('*').eq('user_id', userId).maybeSingle();
  out.streaks = streak;
  // Den egna AI-instruktionen är användarens data. Nyckeln lämnas aldrig ut, bara vilken leverantör och modell.
  const { data: aiSettings } = await ctx.db.from('user_ai_settings').select('instructions, updated_at').eq('user_id', userId).maybeSingle();
  out.ai_settings = aiSettings;
  const { data: aiKey } = await ctx.db.from('user_ai_keys').select('provider, model, created_at').eq('user_id', userId).maybeSingle();
  out.ai_key = aiKey;
  return out;
}

/** Raderar kontot och all data (kaskad från auth.users). */
export async function deleteAccount(ctx: ServerContext, userId: string): Promise<{ ok: true }> {
  const { error } = await ctx.db.auth.admin.deleteUser(userId);
  if (error) throw new HttpError(500, error.message);
  return { ok: true };
}
