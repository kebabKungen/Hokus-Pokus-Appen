import {
  DEFAULT_EXAM_FORMAT,
  SECTION_CODES,
  sessionConfigSchema,
  type AchievementUnlock,
  type AnswerEvent,
  type CreateSessionInput,
  type GradedAnswer,
  type Part,
  type SectionCode,
  type SessionConfig,
  type SessionItem,
  type SessionPayload,
  type SessionResult,
  type SubmitAnswersResult,
} from '@hpq/types';
import {
  adaptiveLevel,
  buildExamPlan,
  rawScores,
  selectDailyChallenge,
  selectQuestionsDetailed,
  summarizeBySection,
  timeLimitFor,
  type AdaptiveInput,
  type AdaptiveLevel,
  type ExamPassInfo,
  type HistoryEntry,
  type PoolItem,
} from '@hpq/question-engine';
import { localDateKey, streakMultiplier, xpForAnswer, xpForSession, type XpReason } from '@hpq/gamification';
import { computeOfficialResult, createRng, isCompletePart, fnv1a, type NormTable } from '@hpq/scoring';
import { targetedWeights, type SectionSignal } from '@hpq/core';
import { fetchAll, HttpError, type ServerContext } from './context';
import { challengeQuestionIds } from './challenges';
import { loadAnswerKeys, loadOwnAiPool, loadPool, loadQuestions } from './content';
import { computeEstimate, latestEstimateRow, loadItemParams, recomputeEstimate, rowSections } from './estimates';
import {
  awardStreakBonus,
  awardXp,
  awardXpRows,
  loadProfileRow,
  loadStreakView,
  safeTimeZone,
  todayKey,
  unlockAchievements,
  updateActivity,
  type ProfileRow,
} from './progress';

const DAILY_CHALLENGE_SIZE = 10;
const DAY = 86400000;

type SessionRow = {
  id: string;
  user_id: string;
  mode: string;
  state: string;
  config: unknown;
  items: unknown;
  exam_id: string | null;
  started_at: string;
  completed_at: string | null;
  summary: unknown;
  daily_challenge_date: string | null;
};

type StoredConfig = SessionConfig & {
  passes?: ExamPassInfo[];
  bankExhausted?: boolean;
  adaptive?: Partial<Record<SectionCode, AdaptiveLevel>>;
};

async function loadSessionRow(ctx: ServerContext, userId: string, id: string): Promise<SessionRow> {
  const { data, error } = await ctx.db
    .from('practice_sessions')
    .select('id, user_id, mode, state, config, items, exam_id, started_at, completed_at, summary, daily_challenge_date')
    .eq('id', id)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw new HttpError(500, error.message);
  if (!data) throw new HttpError(404, 'Passet hittades inte');
  return data;
}

export async function sectionSignals(ctx: ServerContext, userId: string): Promise<SectionSignal[]> {
  const row = await latestEstimateRow(ctx, userId);
  const sections = row ? rowSections(row) : null;
  const stats = await fetchAll((from, to) =>
    ctx.db.from('user_statistics').select('date, section, answers, correct').eq('user_id', userId).range(from, to),
  );
  const today = new Date(ctx.now().getTime()).toISOString().slice(0, 10);
  const d30 = new Date(ctx.now().getTime() - 30 * DAY).toISOString().slice(0, 10);
  const d60 = new Date(ctx.now().getTime() - 60 * DAY).toISOString().slice(0, 10);
  return SECTION_CODES.map((section) => {
    const s = stats.filter((r) => r.section === section);
    const recent = s.filter((r) => r.date > d30 && r.date <= today);
    const prior = s.filter((r) => r.date > d60 && r.date <= d30);
    const acc = (rows: typeof s) => {
      const n = rows.reduce((a, r) => a + r.answers, 0);
      return n >= 10 ? rows.reduce((a, r) => a + r.correct, 0) / n : null;
    };
    const a1 = acc(recent);
    const a0 = acc(prior);
    const last = s.filter((r) => r.answers > 0).map((r) => r.date).sort().at(-1) ?? null;
    return {
      section,
      answered: s.reduce((a, r) => a + r.answers, 0),
      expectedAccuracy: sections?.[section]?.expectedAccuracy ?? 0.5,
      trend30d: a1 !== null && a0 !== null ? a1 - a0 : null,
      lastPracticedAt: last ? `${last}T12:00:00Z` : null,
    };
  });
}

async function examPlan(ctx: ServerContext, examId: string) {
  const { data: exam } = await ctx.db.from('exams').select('id, provenance').eq('id', examId).maybeSingle();
  if (!exam) throw new HttpError(404, 'Provet hittades inte');
  const pool = await loadPool(ctx);
  const allowed = new Set(pool.map((p) => p.id));
  const { data: qs, error } = await ctx.db
    .from('questions')
    .select('id, section, pass, number')
    .eq('exam_id', examId)
    .eq('is_active', true);
  if (error) throw new HttpError(500, error.message);
  const refs = (qs ?? [])
    .filter((q) => allowed.has(q.id) && q.pass !== null && q.number !== null)
    .map((q) => ({ id: q.id, section: q.section as SectionCode, pass: q.pass!, number: q.number! }));
  if (refs.length === 0) throw new HttpError(400, 'Provet saknar frågor som får visas');
  const { data: secs } = await ctx.db.from('exam_sections').select('pass, part, minutes').eq('exam_id', examId);
  const passParts: Record<number, Part> = {};
  const passMinutes: Record<number, number> = {};
  for (const s of secs ?? []) {
    passParts[s.pass] = s.part as Part;
    passMinutes[s.pass] = s.minutes;
  }
  return buildExamPlan(refs, passParts, DEFAULT_EXAM_FORMAT, passMinutes);
}

/** Hela svarshistoriken: urvalet behöver veta vilka frågor som aldrig setts. */
async function answerHistory(ctx: ServerContext, userId: string) {
  return fetchAll((from, to) =>
    ctx.db
      .from('practice_answers')
      .select('question_id, answered_at, is_correct')
      .eq('user_id', userId)
      .order('answered_at')
      .range(from, to),
  ).then((rows) => rows.map((r) => ({ questionId: r.question_id, answeredAt: r.answered_at, isCorrect: r.is_correct })));
}

/** Frågor där användarens senaste svar var fel. */
function latestWrong(history: { questionId: string; answeredAt: string; isCorrect: boolean }[]): Set<string> {
  const last = new Map<string, { answeredAt: string; isCorrect: boolean }>();
  for (const h of history) {
    const prev = last.get(h.questionId);
    if (!prev || prev.answeredAt <= h.answeredAt) last.set(h.questionId, h);
  }
  return new Set([...last].filter(([, h]) => !h.isCorrect).map(([id]) => id));
}

async function dailyChallengeIds(ctx: ServerContext, date: string): Promise<string[]> {
  const { data } = await ctx.db.from('daily_challenges').select('question_ids').eq('date', date).maybeSingle();
  if (data) return data.question_ids;
  const pool = await loadPool(ctx);
  const ids = selectDailyChallenge(pool, date, DAILY_CHALLENGE_SIZE, createRng, fnv1a);
  if (ids.length === 0) throw new HttpError(400, 'Frågebanken är tom');
  await ctx.db.from('daily_challenges').upsert({ date, question_ids: ids }, { onConflict: 'date', ignoreDuplicates: true });
  const { data: stored } = await ctx.db.from('daily_challenges').select('question_ids').eq('date', date).single();
  return stored?.question_ids ?? ids;
}

/** Lägen där frågorna anpassas efter användarens nivå (issue #9). */
const ADAPTIVE_MODES = new Set(['quick', 'targeted', 'timed']);

/**
 * Underlag för adaptivt urval: förmåga per delprov från HP-modellen (räknas på alla svar hittills,
 * så att den aldrig är inaktuell), nivå från de senaste svaren och frågornas kalibrerade svårighet.
 * Delprov utan egna svar väljs som förut.
 */
async function adaptiveInput(
  ctx: ServerContext,
  userId: string,
  pool: PoolItem[],
  history: HistoryEntry[],
  sections: SectionCode[],
): Promise<AdaptiveInput | undefined> {
  if (history.length === 0) return undefined;
  const est = (await computeEstimate(ctx, userId)).sections;
  const sectionOf = new Map(pool.map((q) => [q.id, q.section]));
  const recent: Partial<Record<SectionCode, boolean[]>> = {};
  for (const h of [...history].sort((a, b) => a.answeredAt.localeCompare(b.answeredAt))) {
    const s = sectionOf.get(h.questionId);
    if (s) (recent[s] ??= []).push(h.isCorrect);
  }
  const theta: AdaptiveInput['theta'] = {};
  const level: AdaptiveInput['level'] = {};
  for (const s of sections) {
    const e = est[s];
    if (!e || e.answers === 0 || !Number.isFinite(e.thetaMean)) continue;
    theta[s] = e.thetaMean;
    level[s] = adaptiveLevel(recent[s] ?? []);
  }
  if (Object.keys(theta).length === 0) return undefined;
  const params = await loadItemParams(ctx, pool.map((q) => q.id));
  return { theta, level, itemB: new Map([...params].map(([id, p]) => [id, p.b])) };
}

export async function createSession(ctx: ServerContext, userId: string, input: CreateSessionInput): Promise<SessionPayload> {
  if (input.clientSessionId) {
    const { data } = await ctx.db
      .from('practice_sessions')
      .select('id')
      .eq('client_session_id', input.clientSessionId)
      .eq('user_id', userId)
      .maybeSingle();
    if (data) return getSession(ctx, userId, data.id);
  }
  const profile = await loadProfileRow(ctx, userId);
  const sections = input.sections?.length ? input.sections : [...SECTION_CODES];
  const count = input.questionCount ?? 10;
  let items: SessionItem[] = [];
  let examId: string | null = null;
  let timeLimitSec: number | null = null;
  let immediateFeedback = true;
  let passes: ExamPassInfo[] | undefined;
  let dailyDate: string | null = null;
  let bankExhausted = false;
  let adaptive: AdaptiveInput | undefined;

  switch (input.mode) {
    case 'full_exam': {
      if (!input.examId) throw new HttpError(400, 'examId krävs för helt prov');
      const plan = await examPlan(ctx, input.examId);
      items = plan.items;
      passes = plan.passes;
      timeLimitSec = plan.timeLimitSec;
      immediateFeedback = false;
      examId = input.examId;
      break;
    }
    case 'daily_challenge': {
      dailyDate = todayKey(ctx, profile.timezone);
      const { data: existing } = await ctx.db
        .from('practice_sessions')
        .select('id')
        .eq('user_id', userId)
        .eq('daily_challenge_date', dailyDate)
        .maybeSingle();
      if (existing) return getSession(ctx, userId, existing.id);
      const ids = await dailyChallengeIds(ctx, dailyDate);
      items = ids.map((questionId, position) => ({ position, questionId }));
      break;
    }
    case 'challenge': {
      if (!input.challengeId) throw new HttpError(400, 'challengeId krävs för en tävling');
      const ch = await challengeQuestionIds(ctx, userId, input.challengeId);
      if (ch.sessionId) {
        const existing = await loadSessionRow(ctx, userId, ch.sessionId);
        if (existing.state === 'abandoned') throw new HttpError(409, 'Du har avbrutit ditt tävlingspass');
        return getSession(ctx, userId, ch.sessionId);
      }
      items = ch.questionIds.map((questionId, position) => ({ position, questionId }));
      break;
    }
    default: {
      const isAi = input.mode === 'ai_practice';
      let pool = isAi ? await loadOwnAiPool(ctx, userId, sections) : await loadPool(ctx, sections);
      if (pool.length === 0) {
        throw new HttpError(
          400,
          isAi
            ? 'Du har inga AI-uppgifter i valda delprov än. Skapa några först.'
            : sections.every((s) => s === 'ELF')
              ? 'Det finns inga ELF-uppgifter än – UHR får bara visa de engelska texterna en vecka efter provet. Skapa egna ELF-texter i AI-övningen.'
              : 'Det finns inga frågor för valda delprov ännu',
        );
      }
      const history = await answerHistory(ctx, userId);
      if (input.mode === 'review') {
        const wrong = latestWrong(history);
        pool = pool.filter((q) => wrong.has(q.id));
        if (pool.length === 0) throw new HttpError(400, 'Du har inga felsvar att repetera i valda delprov. Bra jobbat!');
      }
      const weights = input.mode === 'targeted' ? targetedWeights(await sectionSignals(ctx, userId)) : undefined;
      // Adaptiv svårighet, utom när användaren själv valt svårighetsgrad.
      if (ADAPTIVE_MODES.has(input.mode) && !input.difficulty) adaptive = await adaptiveInput(ctx, userId, pool, history, sections);
      const picked = selectQuestionsDetailed({
        pool,
        sections,
        count,
        history,
        now: ctx.now(),
        rng: createRng(fnv1a(`${userId}:${ctx.now().toISOString()}`)),
        weights,
        difficulty: input.difficulty ?? null,
        adaptive,
      });
      const ids = picked.ids;
      bankExhausted = picked.exhausted && input.mode !== 'review';
      items = ids.map((questionId, position) => ({ position, questionId }));
      if (input.mode === 'timed') {
        const secs = ids.map((id) => pool.find((p) => p.id === id)!.section);
        timeLimitSec = timeLimitFor(secs, DEFAULT_EXAM_FORMAT);
      }
    }
  }
  if (items.length === 0) throw new HttpError(400, 'Inga frågor kunde väljas');

  const config: StoredConfig = {
    ...sessionConfigSchema.parse({
      mode: input.mode,
      sections,
      questionCount: items.length,
      timeLimitSec,
      immediateFeedback,
      examId,
      difficulty: input.difficulty ?? null,
    }),
    passes,
    ...(bankExhausted ? { bankExhausted } : {}),
    ...(adaptive ? { adaptive: adaptive.level } : {}),
  };
  const { data, error } = await ctx.db
    .from('practice_sessions')
    .insert({
      user_id: userId,
      mode: input.mode,
      config: config as never,
      items: items as never,
      exam_id: examId,
      client_session_id: input.clientSessionId ?? null,
      daily_challenge_date: dailyDate,
      started_at: ctx.now().toISOString(),
      last_activity_at: ctx.now().toISOString(),
    })
    .select('id')
    .single();
  if (error) {
    // Kapplöpning: dagens utmaning eller samma klient-ID skapades parallellt.
    if (error.code === '23505') {
      const q = ctx.db.from('practice_sessions').select('id').eq('user_id', userId);
      const { data: again } = input.clientSessionId
        ? await q.eq('client_session_id', input.clientSessionId).maybeSingle()
        : await q.eq('daily_challenge_date', dailyDate ?? '').maybeSingle();
      if (again) return getSession(ctx, userId, again.id);
    }
    throw new HttpError(500, error.message);
  }
  if (input.mode === 'challenge' && input.challengeId) {
    // Kopplar passet till tävlingen; finns redan ett pass (parallellt anrop) används det.
    const { data: linked } = await ctx.db
      .from('challenge_participants')
      .update({ session_id: data.id })
      .match({ challenge_id: input.challengeId, user_id: userId })
      .is('session_id', null)
      .select('session_id');
    if (!linked?.length) {
      await ctx.db.from('practice_sessions').update({ state: 'abandoned' }).eq('id', data.id);
      const ch = await challengeQuestionIds(ctx, userId, input.challengeId);
      if (ch.sessionId) return getSession(ctx, userId, ch.sessionId);
    }
  }
  return getSession(ctx, userId, data.id);
}

export async function getSession(ctx: ServerContext, userId: string, id: string): Promise<SessionPayload> {
  const row = await loadSessionRow(ctx, userId, id);
  const items = row.items as SessionItem[];
  const { questions, passages } = await loadQuestions(ctx, items.map((i) => i.questionId));
  const { data: answers } = await ctx.db
    .from('practice_answers')
    .select('question_id, selected_option_id')
    .eq('session_id', id);
  const { passes, bankExhausted, adaptive, ...config } = row.config as StoredConfig;
  return {
    id: row.id,
    mode: row.mode as SessionPayload['mode'],
    state: row.state as SessionPayload['state'],
    config: sessionConfigSchema.parse(config),
    items,
    questions,
    passages,
    startedAt: row.started_at,
    answered: Object.fromEntries((answers ?? []).map((a) => [a.question_id, { selectedOptionId: a.selected_option_id }])),
    passes,
    ...(bankExhausted ? { bankExhausted } : {}),
    ...(adaptive ? { adaptive } : {}),
  };
}

/**
 * Tar emot svar (idempotent på svarets UUID), rättar mot facit och delar ut XP.
 * Under ett helt prov döljs rättningen tills provet är avslutat.
 */
export async function submitAnswers(ctx: ServerContext, userId: string, answers: AnswerEvent[]): Promise<SubmitAnswersResult> {
  const profile = await loadProfileRow(ctx, userId);
  const tz = safeTimeZone(profile.timezone);
  const sessionIds = [...new Set(answers.map((a) => a.sessionId))];
  const { data: sessions, error: sErr } = await ctx.db
    .from('practice_sessions')
    .select('id, mode, state, items, config')
    .eq('user_id', userId)
    .in('id', sessionIds);
  if (sErr) throw new HttpError(400, 'Ogiltigt pass-ID');
  const sessionById = new Map((sessions ?? []).map((s) => [s.id, s]));

  // Redan mottagna svar (samma ID eller samma fråga i samma pass) → returnera tidigare rättning.
  const { data: existing } = await ctx.db
    .from('practice_answers')
    .select('id, session_id, question_id, selected_option_id, is_correct, question_version')
    .eq('user_id', userId)
    .in('session_id', sessionIds);
  const existingByKey = new Map((existing ?? []).map((e) => [`${e.session_id}:${e.question_id}`, e]));
  const existingIds = new Set((existing ?? []).map((e) => e.id));

  const questionIds = [...new Set(answers.map((a) => a.questionId))];
  const keys = await loadAnswerKeys(
    ctx,
    answers.map((a) => ({ questionId: a.questionId, version: a.questionVersion })),
  );
  const { data: qrows } = await ctx.db.from('questions').select('id, section, version').in('id', questionIds);
  const qById = new Map((qrows ?? []).map((q) => [q.id, q]));
  const { data: opts } = await ctx.db.from('question_options').select('id, question_id').in('question_id', questionIds);
  const optionOwner = new Map((opts ?? []).map((o) => [o.id, o.question_id]));

  // Underlag för XP: upprepningar och dagens svars-XP.
  const since = new Date(ctx.now().getTime() - 14 * DAY).toISOString();
  const { data: recent } = await ctx.db
    .from('practice_answers')
    .select('question_id, session_id')
    .eq('user_id', userId)
    .in('question_id', questionIds)
    .gte('answered_at', since);
  const recentSet = new Set((recent ?? []).map((r) => `${r.question_id}`));
  const xpToday = new Map<string, number>();

  const graded: GradedAnswer[] = [];
  const toInsert: {
    id: string; session_id: string; user_id: string; question_id: string; question_version: number; section: SectionCode;
    selected_option_id: string | null; is_correct: boolean; time_spent_ms: number; answered_at: string; local_date: string;
  }[] = [];
  const xpEntries: { amount: number; reason: XpReason; sourceType: string; sourceId: string; localDate: string }[] = [];
  const hidden = (sessionId: string) => sessionById.get(sessionId)?.mode === 'full_exam';
  const now = ctx.now();

  for (const a of answers) {
    const session = sessionById.get(a.sessionId);
    if (!session) throw new HttpError(404, `Passet ${a.sessionId} hittades inte`);
    const prev = existingByKey.get(`${a.sessionId}:${a.questionId}`);
    if (prev || existingIds.has(a.id)) {
      const p = prev ?? (existing ?? []).find((e) => e.id === a.id)!;
      const key = keys.get(`${p.question_id}:${p.question_version}`) ?? '';
      graded.push(mask(hidden(a.sessionId), {
        id: p.id, questionId: p.question_id, selectedOptionId: p.selected_option_id, correctOptionId: key, isCorrect: p.is_correct, xpAwarded: 0,
      }));
      continue;
    }
    if (session.state === 'completed' || session.state === 'abandoned') {
      throw new HttpError(409, 'Passet är redan avslutat');
    }
    if (!(session.items as SessionItem[]).some((i) => i.questionId === a.questionId)) {
      throw new HttpError(400, 'Frågan ingår inte i passet');
    }
    const q = qById.get(a.questionId);
    if (!q) throw new HttpError(404, 'Frågan hittades inte');
    if (a.selectedOptionId !== null && optionOwner.get(a.selectedOptionId) !== a.questionId) {
      throw new HttpError(400, 'Ogiltigt svarsalternativ');
    }
    const correct = keys.get(`${a.questionId}:${a.questionVersion}`);
    if (!correct) throw new HttpError(409, `Facit saknas för fråga ${a.questionId} version ${a.questionVersion}`);
    const isCorrect = a.selectedOptionId !== null && a.selectedOptionId === correct;
    // Svarstid i framtiden accepteras inte – klientens klocka kan gå fel.
    const answeredAt = Math.min(Date.parse(a.answeredAt), now.getTime());
    const localDate = localDateKey(new Date(answeredAt), tz);
    const section = q.section as SectionCode;

    if (!xpToday.has(localDate)) {
      const { data: xpRows } = await ctx.db
        .from('xp_transactions')
        .select('amount')
        .eq('user_id', userId)
        .eq('reason', 'answer')
        .eq('local_date', localDate);
      xpToday.set(localDate, (xpRows ?? []).reduce((s, r) => s + r.amount, 0));
    }
    const award = xpForAnswer({
      section,
      isCorrect,
      timeSpentMs: a.timeSpentMs,
      isRepeat: recentSet.has(a.questionId),
      answerXpToday: xpToday.get(localDate)!,
    });
    // AI-övning ger ingen XP: uppgifterna är inte prövade mot officiellt facit.
    if (session.mode === 'ai_practice') award.amount = 0;
    xpToday.set(localDate, xpToday.get(localDate)! + award.amount);
    recentSet.add(a.questionId);
    existingByKey.set(`${a.sessionId}:${a.questionId}`, {
      id: a.id, session_id: a.sessionId, question_id: a.questionId, selected_option_id: a.selectedOptionId, is_correct: isCorrect, question_version: a.questionVersion,
    });
    toInsert.push({
      id: a.id, session_id: a.sessionId, user_id: userId, question_id: a.questionId, question_version: a.questionVersion, section,
      selected_option_id: a.selectedOptionId, is_correct: isCorrect, time_spent_ms: a.timeSpentMs,
      answered_at: new Date(answeredAt).toISOString(), local_date: localDate,
    });
    xpEntries.push({ amount: award.amount, reason: 'answer', sourceType: 'answer', sourceId: a.id, localDate });
    graded.push(mask(hidden(a.sessionId), {
      id: a.id, questionId: a.questionId, selectedOptionId: a.selectedOptionId, correctOptionId: correct, isCorrect, xpAwarded: award.amount,
    }));
  }

  let xpGained = 0;
  let bonusGained = 0;
  let multiplier = 1;
  let newAchievements: AchievementUnlock[] = [];
  if (toInsert.length > 0) {
    const { error } = await ctx.db.from('practice_answers').upsert(toInsert, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw new HttpError(500, error.message);
    const awarded = await awardXpRows(ctx, userId, xpEntries);
    xpGained += awarded.reduce((a, r) => a + r.amount, 0);
    await ctx.db
      .from('practice_sessions')
      .update({ last_activity_at: now.toISOString(), state: 'active' })
      .in('id', [...new Set(toInsert.map((r) => r.session_id))])
      .in('state', ['active', 'paused']);
    const activity = await updateActivity(ctx, profile, toInsert.map((r) => r.local_date));
    xpGained += activity.xp;
    // Streakbonus till saldot (issue #11), efter dagens aktivitet så att streaken är aktuell.
    const streakDays = (await loadStreakView(ctx, userId, todayKey(ctx, profile.timezone))).current;
    multiplier = streakMultiplier(streakDays);
    const dateOf = new Map(xpEntries.map((e) => [e.sourceId, e.localDate]));
    bonusGained = await awardStreakBonus(
      ctx,
      userId,
      streakDays,
      awarded.map((a) => ({ ...a, localDate: dateOf.get(a.sourceId) ?? todayKey(ctx, profile.timezone) })),
    );
    const ach = await unlockAchievements(ctx, userId, todayKey(ctx, profile.timezone));
    xpGained += ach.xp;
    newAchievements = ach.unlocked;
  }
  return { graded, xpGained, newAchievements, bonusGained, streakMultiplier: multiplier };
}

function mask(hide: boolean, g: GradedAnswer): GradedAnswer {
  return hide ? { ...g, correctOptionId: '', isCorrect: false } : g;
}

async function officialFor(ctx: ServerContext, row: SessionRow, graded: { section: SectionCode; isCorrect: boolean }[], items: SessionItem[]) {
  if (row.mode !== 'full_exam' || !row.exam_id) return null;
  const { data: exam } = await ctx.db.from('exams').select('provenance').eq('id', row.exam_id).single();
  const raw = rawScores(graded);
  const { data: qs } = await ctx.db
    .from('questions')
    .select('id, provenance, section')
    .in('id', items.map((i) => i.questionId));
  const authentic = exam?.provenance === 'OFFICIAL' && (qs ?? []).every((q) => q.provenance === 'OFFICIAL');
  const { data: norms } = await ctx.db
    .from('exam_norms')
    .select('part, raw_min, raw_max, normed')
    .eq('exam_id', row.exam_id)
    .order('raw_min');
  // En del normeras bara om provet innehåller alla dess uppgifter. Saknas t.ex.
  // ELF (UHR publicerar inte de engelska texterna) skulle råpoängen annars
  // slås upp i en tabell gjord för 80 uppgifter och ge ett felaktigt resultat.
  const qSection = new Map((qs ?? []).map((q) => [q.id, q.section as SectionCode]));
  const sections = items.map((i) => qSection.get(i.questionId)).filter((x): x is SectionCode => !!x);
  const fullPart = (part: Part) => isCompletePart(sections, part, DEFAULT_EXAM_FORMAT);
  const table = (part: Part): NormTable | null => {
    const entries = (norms ?? []).filter((n) => n.part === part);
    if (!authentic || entries.length === 0 || !fullPart(part)) return null;
    return {
      id: `${row.exam_id}:${part}`,
      examId: row.exam_id,
      part,
      provisional: false,
      label: part,
      entries: entries.map((e) => ({ rawMin: e.raw_min, rawMax: e.raw_max, normed: Number(e.normed) })),
    };
  };
  const res = computeOfficialResult(raw.verbal, raw.quant, { verbal: table('verbal'), quant: table('quant') }, DEFAULT_EXAM_FORMAT);
  return {
    rawVerbal: res.rawVerbal,
    rawQuant: res.rawQuant,
    normedVerbal: res.normedVerbal,
    normedQuant: res.normedQuant,
    normedTotal: res.normedTotal,
  };
}

export async function finishSession(ctx: ServerContext, userId: string, id: string): Promise<SessionResult> {
  const row = await loadSessionRow(ctx, userId, id);
  if (row.state === 'completed' && row.summary) return row.summary as SessionResult;
  if (row.state === 'abandoned') throw new HttpError(409, 'Passet är avbrutet');
  const profile: ProfileRow = await loadProfileRow(ctx, userId);
  const items = row.items as SessionItem[];
  const { data: answers, error } = await ctx.db
    .from('practice_answers')
    .select('id, question_id, question_version, section, selected_option_id, is_correct, time_spent_ms')
    .eq('session_id', id);
  if (error) throw new HttpError(500, error.message);
  const ans = answers ?? [];

  // Helt prov: obesvarade uppgifter räknas som fel, precis som på provet.
  const answeredIds = new Set(ans.map((a) => a.question_id));
  const unanswered = items.filter((i) => !answeredIds.has(i.questionId));
  const { data: qmeta } = await ctx.db.from('questions').select('id, section, version').in('id', items.map((i) => i.questionId));
  const sectionOf = new Map((qmeta ?? []).map((q) => [q.id, q.section as SectionCode]));
  const graded = ans.map((a) => ({ section: a.section as SectionCode, isCorrect: a.is_correct }));
  const gradedForExam =
    row.mode === 'full_exam'
      ? [...graded, ...unanswered.map((u) => ({ section: sectionOf.get(u.questionId)!, isCorrect: false }))]
      : graded;

  const official = await officialFor(ctx, row, gradedForExam, items);
  if (official && row.exam_id) {
    await ctx.db.from('official_results').upsert(
      {
        user_id: userId,
        session_id: id,
        exam_id: row.exam_id,
        raw_verbal: official.rawVerbal,
        raw_quant: official.rawQuant,
        normed_verbal: official.normedVerbal,
        normed_quant: official.normedQuant,
        normed_total: official.normedTotal,
      },
      { onConflict: 'session_id' },
    );
  }

  const completedAt = ctx.now();
  const { data: updated } = await ctx.db
    .from('practice_sessions')
    .update({ state: 'completed', completed_at: completedAt.toISOString(), last_activity_at: completedAt.toISOString() })
    .eq('id', id)
    .in('state', ['active', 'paused'])
    .select('id');
  if (!updated?.length) {
    const again = await loadSessionRow(ctx, userId, id);
    if (again.summary) return again.summary as SessionResult;
  }

  const localDate = todayKey(ctx, profile.timezone);
  const correct = ans.filter((a) => a.is_correct).length;
  if (row.mode === 'challenge') {
    // Resultatet i tävlingen: rätt svar och total tid (obesvarade räknas som fel).
    await ctx.db
      .from('challenge_participants')
      .update({ score: correct, time_ms: ans.reduce((s, a) => s + a.time_spent_ms, 0), finished_at: completedAt.toISOString() })
      .match({ session_id: id, user_id: userId })
      .is('finished_at', null);
  }
  const sessionXp = xpForSession({
    mode: row.mode as SessionResult['mode'],
    answered: ans.length,
    correct,
    sections: ans.map((a) => a.section as SectionCode),
  });
  const reason: XpReason =
    row.mode === 'full_exam' ? 'full_exam' : row.mode === 'daily_challenge' ? 'daily_challenge' : 'session_complete';
  let xpGained = await awardXp(ctx, userId, [
    { amount: row.mode === 'ai_practice' ? 0 : sessionXp.amount, reason, sourceType: 'session', sourceId: id, localDate },
  ]);
  const answerXp = ans.length
    ? await ctx.db.from('xp_transactions').select('amount').eq('user_id', userId).eq('reason', 'answer').in('source_id', ans.map((a) => a.id))
    : { data: [] as { amount: number }[] };
  xpGained += (answerXp.data ?? []).reduce((s, r) => s + r.amount, 0);
  // Streakbonus för passets svar (issue #11) – bara saldo, inte XP.
  const bonusRows = ans.length
    ? await ctx.db.from('wallet_entries').select('amount').eq('user_id', userId).eq('kind', 'streak_bonus').in('source_id', ans.map((a) => a.id))
    : { data: [] as { amount: number }[] };
  const bonusGained = (bonusRows.data ?? []).reduce((s, r) => s + r.amount, 0);

  const before = await latestEstimateRow(ctx, userId);
  const after = await recomputeEstimate(ctx, userId);
  const bySection = summarizeBySection(ans.map((a) => ({ section: a.section as SectionCode, isCorrect: a.is_correct })));
  const keys = await loadAnswerKeys(ctx, ans.map((a) => ({ questionId: a.question_id, version: a.question_version })));
  const qVersion = new Map((qmeta ?? []).map((q) => [q.id, q.version]));
  const unansweredKeys = await loadAnswerKeys(ctx, unanswered.map((u) => ({ questionId: u.questionId, version: qVersion.get(u.questionId) ?? 1 })));
  const ansByQ = new Map(ans.map((a) => [a.question_id, a]));
  const review = items.map((i) => {
    const a = ansByQ.get(i.questionId);
    return a
      ? { questionId: i.questionId, selectedOptionId: a.selected_option_id, correctOptionId: keys.get(`${a.question_id}:${a.question_version}`) ?? '', isCorrect: a.is_correct }
      : { questionId: i.questionId, selectedOptionId: null, correctOptionId: unansweredKeys.get(`${i.questionId}:${qVersion.get(i.questionId) ?? 1}`) ?? '', isCorrect: false };
  });

  // Summering sparas innan achievements så att "felfritt pass" räknas.
  const partial: SessionResult = {
    sessionId: id,
    mode: row.mode as SessionResult['mode'],
    answered: ans.length,
    correct,
    totalQuestions: items.length,
    durationSec: Math.round(ans.reduce((s, a) => s + a.time_spent_ms, 0) / 1000),
    bySection,
    xpGained,
    bonusGained,
    newAchievements: [],
    official,
    estimateAfter: after.estimate.sufficient
      ? {
          total: after.estimate.total.estimate,
          delta: before?.sufficient ? Math.round((after.estimate.total.median - Number(before.total_median)) * 100) / 100 : null,
        }
      : null,
    review,
  };
  await ctx.db.from('practice_sessions').update({ summary: partial as never }).eq('id', id);
  const ach = await unlockAchievements(ctx, userId, localDate);
  const result: SessionResult = { ...partial, xpGained: xpGained + ach.xp, newAchievements: ach.unlocked };
  await ctx.db.from('practice_sessions').update({ summary: result as never }).eq('id', id);
  return result;
}

export async function abandonSession(ctx: ServerContext, userId: string, id: string): Promise<{ ok: true }> {
  await loadSessionRow(ctx, userId, id);
  await ctx.db
    .from('practice_sessions')
    .update({ state: 'abandoned', last_activity_at: ctx.now().toISOString() })
    .eq('id', id)
    .in('state', ['active', 'paused']);
  return { ok: true };
}

export async function getSessionResult(ctx: ServerContext, userId: string, id: string): Promise<SessionResult> {
  const row = await loadSessionRow(ctx, userId, id);
  if (row.state !== 'completed' || !row.summary) throw new HttpError(409, 'Passet är inte avslutat');
  return row.summary as SessionResult;
}
