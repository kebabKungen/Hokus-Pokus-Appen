import { addDays, daysBetween, weekStart } from '@hpq/gamification';
import { CURRENT_SCORING_MODEL } from '@hpq/scoring';
import { DEFAULT_EXAM_FORMAT, SECTION_CODES, type SectionCode } from '@hpq/types';

/**
 * Analys av användarens egna svar (issue #10). Rena funktioner – servern hämtar
 * data och klienterna visar resultatet. Inga siffror hittas på: allt räknas
 * från svaren och HP-estimatets historik, och prognoserna kräver tillräckligt med data.
 */

export interface AnalysisAnswer {
  questionId: string;
  section: SectionCode;
  isCorrect: boolean;
  timeMs: number;
  /** Lokalt datum (YYYY-MM-DD). */
  date: string;
  /** Valt alternativ (A–E), null om inget valdes. */
  selectedLabel: string | null;
  /** Rätt alternativ (A–E), null om facit saknas. */
  correctLabel: string | null;
  /** Hör till en text, tabell eller diagram (passage). */
  hasPassage: boolean;
}

export interface HeatCell {
  weekStart: string;
  answers: number;
  correct: number;
  /** null när veckan saknar svar. */
  accuracy: number | null;
}

export interface Heatmap {
  weeks: string[];
  rows: { section: SectionCode; cells: HeatCell[] }[];
}

/** Fast betydelse för svarsalternativen i KVA och NOG (högskoleprovets format). */
export const OPTION_MEANINGS: Partial<Record<SectionCode, Record<string, string>>> = {
  KVA: {
    A: 'I är större än II',
    B: 'II är större än I',
    C: 'I är lika med II',
    D: 'informationen är otillräcklig',
  },
  NOG: {
    A: '(1) ensamt räcker',
    B: '(2) ensamt räcker',
    C: '(1) och (2) tillsammans',
    D: '(1) och (2) var för sig',
    E: 'inte ens båda tillsammans',
  },
};

export interface Confusion {
  section: SectionCode;
  correctLabel: string;
  chosenLabel: string;
  correctMeaning: string;
  chosenMeaning: string;
  count: number;
  /** Andel av delprovets felsvar med känt facit. */
  share: number;
}

export interface ErrorAnalysis {
  wrong: number;
  /** Felsvar på kortare tid än gränsen för "för snabbt". */
  rushed: number;
  /** Felsvar på mer än 1,5 × provets tid per fråga. */
  slow: number;
  other: number;
  rushedLimitSec: number;
  /** Frågor man svarat fel på minst två gånger (flest först, högst 10). */
  repeated: { questionId: string; section: SectionCode; wrong: number; attempts: number }[];
  passage: { answers: number; correct: number; accuracy: number | null };
  standalone: { answers: number; correct: number; accuracy: number | null };
  /** Vanligaste förväxlingarna i KVA och NOG (högst 5). */
  confusions: Confusion[];
}

export interface SectionTime {
  section: SectionCode;
  answers: number;
  avgSec: number;
  budgetSec: number;
  /** avgSec / budgetSec. Över 1 = långsammare än provets takt. */
  ratio: number;
  avgCorrectSec: number | null;
  avgWrongSec: number | null;
}

export interface AnalysisEstimatePoint {
  date: string;
  total: number;
}

export type Forecast =
  | {
      status: 'ok';
      targetDate: string;
      targetSource: 'profile' | 'default';
      current: number;
      predicted: number;
      low: number;
      high: number;
      /** Trendens förändring per 30 dagar. */
      slopePer30d: number;
      points: number;
    }
  | { status: 'insufficient'; targetDate: string; targetSource: 'profile' | 'default'; reason: string };

export interface StudyScenario {
  minutesPerDay: number;
  hours: number;
  predicted: number;
}

export type StudyPlan =
  | {
      status: 'ok';
      targetDate: string;
      days: number;
      current: number;
      gainPerHour: number;
      practicedHours: number;
      scenarios: StudyScenario[];
    }
  | { status: 'insufficient'; reason: string };

export interface AnalysisData {
  today: string;
  answers: number;
  heatmap: Heatmap;
  errors: ErrorAnalysis;
  time: SectionTime[];
  forecast: Forecast;
  studyPlan: StudyPlan;
}

export const ANALYSIS_LIMITS = {
  weeks: 8,
  slowFactor: 1.5,
  repeatedMin: 2,
  confusionMinErrors: 5,
  confusionMinCount: 3,
  forecastMinPoints: 5,
  forecastMinDays: 14,
  forecastWindowDays: 60,
  forecastHalfLifeDays: 30,
  planMinHours: 3,
  planMinDays: 14,
  defaultHorizonDays: 90,
  /** Ökningstakten halveras för varje så här många poäng över nuvarande nivå. */
  halvingPoints: 0.3,
  /** Tider över så här många gånger budgeten räknas som budgeten × faktorn (paus, glömd flik). */
  timeCapFactor: 5,
} as const;

const ratio = (c: number, n: number) => (n ? c / n : null);
const round2 = (x: number) => Math.round(x * 100) / 100;
const clampScore = (x: number) => Math.min(2, Math.max(0, x));

export function buildHeatmap(answers: AnalysisAnswer[], today: string, weeksBack: number = ANALYSIS_LIMITS.weeks): Heatmap {
  const last = weekStart(today);
  const weeks = Array.from({ length: weeksBack }, (_, i) => addDays(last, -7 * (weeksBack - 1 - i)));
  const index = new Map(weeks.map((w, i) => [w, i]));
  const rows = SECTION_CODES.map((section) => ({
    section,
    cells: weeks.map((w) => ({ weekStart: w, answers: 0, correct: 0, accuracy: null as number | null })),
  }));
  const bySection = new Map(rows.map((r) => [r.section, r]));
  for (const a of answers) {
    const i = index.get(weekStart(a.date));
    if (i === undefined) continue;
    const cell = bySection.get(a.section)!.cells[i]!;
    cell.answers++;
    if (a.isCorrect) cell.correct++;
  }
  for (const r of rows) for (const c of r.cells) c.accuracy = ratio(c.correct, c.answers);
  return { weeks, rows };
}

export function errorAnalysis(answers: AnalysisAnswer[]): ErrorAnalysis {
  const rushedMs = CURRENT_SCORING_MODEL.rushedAnswerMs;
  let wrong = 0;
  let rushed = 0;
  let slow = 0;
  const perQuestion = new Map<string, { section: SectionCode; wrong: number; attempts: number }>();
  const passage = { answers: 0, correct: 0 };
  const standalone = { answers: 0, correct: 0 };
  const labelled = new Map<SectionCode, number>();
  const pairs = new Map<string, number>();

  for (const a of answers) {
    const q = perQuestion.get(a.questionId) ?? { section: a.section, wrong: 0, attempts: 0 };
    q.attempts++;
    const bucket = a.hasPassage ? passage : standalone;
    bucket.answers++;
    if (a.isCorrect) bucket.correct++;
    if (!a.isCorrect) {
      q.wrong++;
      wrong++;
      if (a.timeMs < rushedMs) rushed++;
      else if (a.timeMs > ANALYSIS_LIMITS.slowFactor * DEFAULT_EXAM_FORMAT.secondsPerItem[a.section] * 1000) slow++;
      const meanings = OPTION_MEANINGS[a.section];
      if (meanings && a.selectedLabel && a.correctLabel && meanings[a.selectedLabel] && meanings[a.correctLabel]) {
        labelled.set(a.section, (labelled.get(a.section) ?? 0) + 1);
        const key = `${a.section}|${a.correctLabel}|${a.selectedLabel}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
    perQuestion.set(a.questionId, q);
  }

  const confusions: Confusion[] = [];
  for (const [key, count] of pairs) {
    const [section, correctLabel, chosenLabel] = key.split('|') as [SectionCode, string, string];
    const errors = labelled.get(section) ?? 0;
    if (errors < ANALYSIS_LIMITS.confusionMinErrors || count < ANALYSIS_LIMITS.confusionMinCount) continue;
    const meanings = OPTION_MEANINGS[section]!;
    confusions.push({
      section,
      correctLabel,
      chosenLabel,
      correctMeaning: meanings[correctLabel]!,
      chosenMeaning: meanings[chosenLabel]!,
      count,
      share: count / errors,
    });
  }
  confusions.sort((a, b) => b.count - a.count || a.section.localeCompare(b.section) || a.correctLabel.localeCompare(b.correctLabel));

  const repeated = [...perQuestion.entries()]
    .filter(([, q]) => q.wrong >= ANALYSIS_LIMITS.repeatedMin)
    .map(([questionId, q]) => ({ questionId, ...q }))
    .sort((a, b) => b.wrong - a.wrong || a.questionId.localeCompare(b.questionId))
    .slice(0, 10);

  return {
    wrong,
    rushed,
    slow,
    other: wrong - rushed - slow,
    rushedLimitSec: rushedMs / 1000,
    repeated,
    passage: { ...passage, accuracy: ratio(passage.correct, passage.answers) },
    standalone: { ...standalone, accuracy: ratio(standalone.correct, standalone.answers) },
    confusions: confusions.slice(0, 5),
  };
}

export function timeAnalysis(answers: AnalysisAnswer[]): SectionTime[] {
  const out: SectionTime[] = [];
  for (const section of SECTION_CODES) {
    const budgetSec = DEFAULT_EXAM_FORMAT.secondsPerItem[section];
    const cap = budgetSec * ANALYSIS_LIMITS.timeCapFactor;
    const rows = answers.filter((a) => a.section === section);
    if (!rows.length) continue;
    const sec = (a: AnalysisAnswer) => Math.min(a.timeMs / 1000, cap);
    const avg = (xs: AnalysisAnswer[]) => (xs.length ? xs.reduce((s, a) => s + sec(a), 0) / xs.length : null);
    const avgSec = avg(rows)!;
    out.push({
      section,
      answers: rows.length,
      avgSec: round2(avgSec),
      budgetSec,
      ratio: round2(avgSec / budgetSec),
      avgCorrectSec: nullableRound(avg(rows.filter((a) => a.isCorrect))),
      avgWrongSec: nullableRound(avg(rows.filter((a) => !a.isCorrect))),
    });
  }
  return out.sort((a, b) => b.ratio - a.ratio);
}

function nullableRound(x: number | null): number | null {
  return x === null ? null : round2(x);
}

/** Provdatum för prognosen: profilens om det ligger i framtiden, annars 90 dagar framåt. */
export function analysisTargetDate(examDate: string | null, today: string): { targetDate: string; targetSource: 'profile' | 'default' } {
  if (examDate && daysBetween(today, examDate) > 0) return { targetDate: examDate, targetSource: 'profile' };
  return { targetDate: addDays(today, ANALYSIS_LIMITS.defaultHorizonDays), targetSource: 'default' };
}

/** En punkt per dag (sista värdet), sorterat på datum. */
function dailyLast(points: AnalysisEstimatePoint[]): AnalysisEstimatePoint[] {
  const m = new Map<string, number>();
  for (const p of [...points].sort((a, b) => a.date.localeCompare(b.date))) m.set(p.date, p.total);
  return [...m.entries()].map(([date, total]) => ({ date, total }));
}

/**
 * Viktad linjär trend av HP-estimatet (nyare punkter väger tyngre, halveringstid 30 dagar),
 * förlängd till provdatum. 80 % prognosintervall.
 */
export function forecastScore(
  points: AnalysisEstimatePoint[],
  today: string,
  target: { targetDate: string; targetSource: 'profile' | 'default' },
): Forecast {
  const L = ANALYSIS_LIMITS;
  const pts = dailyLast(points).filter((p) => {
    const age = daysBetween(p.date, today);
    return age >= 0 && age <= L.forecastWindowDays;
  });
  const span = pts.length ? daysBetween(pts[0]!.date, pts[pts.length - 1]!.date) : 0;
  if (pts.length < L.forecastMinPoints || span < L.forecastMinDays) {
    return {
      status: 'insufficient',
      ...target,
      reason: `Prognosen behöver HP-estimat från minst ${L.forecastMinPoints} dagar spridda över minst ${L.forecastMinDays} dagar (du har ${pts.length} dagar över ${span} dagar).`,
    };
  }
  const xs = pts.map((p) => -daysBetween(p.date, today));
  const ys = pts.map((p) => p.total);
  const ws = xs.map((x) => Math.pow(0.5, -x / L.forecastHalfLifeDays));
  const sw = ws.reduce((a, b) => a + b, 0);
  const mx = xs.reduce((a, x, i) => a + ws[i]! * x, 0) / sw;
  const my = ys.reduce((a, y, i) => a + ws[i]! * y, 0) / sw;
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < xs.length; i++) {
    sxx += ws[i]! * (xs[i]! - mx) ** 2;
    sxy += ws[i]! * (xs[i]! - mx) * (ys[i]! - my);
  }
  const slope = sxx > 0 ? sxy / sxx : 0;
  const intercept = my - slope * mx;
  const n = xs.length;
  const nEff = sw ** 2 / ws.reduce((a, w) => a + w * w, 0);
  const rss = xs.reduce((a, x, i) => a + ws[i]! * (ys[i]! - (intercept + slope * x)) ** 2, 0);
  const s2 = (rss / sw) * (n / Math.max(1, n - 2));
  const h = daysBetween(today, target.targetDate);
  const sxxNorm = sxx > 0 ? (sxx * nEff) / sw : Infinity;
  const se = Math.sqrt(s2 * (1 + 1 / nEff + (h - mx) ** 2 / sxxNorm));
  const half = Math.max(0.05, 1.2816 * se);
  const predicted = clampScore(intercept + slope * h);
  return {
    status: 'ok',
    ...target,
    current: round2(ys[ys.length - 1]!),
    predicted: round2(predicted),
    low: round2(clampScore(predicted - half)),
    high: round2(clampScore(predicted + half)),
    slopePer30d: round2(slope * 30),
    points: n,
  };
}

/** Nivå efter h timmars träning med avtagande effekt: takten halveras för varje 0,3 poäng. */
export function diminishingGain(current: number, gainPerHour: number, hours: number): number {
  if (gainPerHour <= 0 || hours <= 0) return current;
  const k = ANALYSIS_LIMITS.halvingPoints / Math.LN2;
  return clampScore(current + k * Math.log(1 + (gainPerHour * hours) / k));
}

/**
 * Poängutveckling vid olika studietakter. Lutningen (poäng per tränad timme) räknas på
 * användarens egen historik: HP-estimatet mot ackumulerad träningstid.
 */
export function studyScenarios(
  points: AnalysisEstimatePoint[],
  dailyMinutes: { date: string; minutes: number }[],
  today: string,
  targetDate: string,
  minutesOptions: number[] = [15, 30, 60],
): StudyPlan {
  const L = ANALYSIS_LIMITS;
  const pts = dailyLast(points).filter((p) => p.date <= today);
  const minutes = [...dailyMinutes].sort((a, b) => a.date.localeCompare(b.date));
  const hoursUntil = (date: string) => minutes.filter((m) => m.date <= date).reduce((a, m) => a + m.minutes, 0) / 60;
  if (pts.length < 2) return { status: 'insufficient', reason: 'Det behövs HP-estimat från minst två dagar.' };
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  const span = daysBetween(first.date, last.date);
  const hs = pts.map((p) => hoursUntil(p.date));
  const practiced = hs[hs.length - 1]! - hs[0]!;
  if (practiced < L.planMinHours || span < L.planMinDays) {
    return {
      status: 'insufficient',
      reason: `Det behövs minst ${L.planMinHours} timmars träning över minst ${L.planMinDays} dagar med HP-estimat (du har ${round2(practiced)} h över ${span} dagar).`,
    };
  }
  // Minsta kvadrat: estimat mot ackumulerad tid.
  const mx = hs.reduce((a, b) => a + b, 0) / hs.length;
  const my = pts.reduce((a, p) => a + p.total, 0) / pts.length;
  let sxx = 0;
  let sxy = 0;
  pts.forEach((p, i) => {
    sxx += (hs[i]! - mx) ** 2;
    sxy += (hs[i]! - mx) * (p.total - my);
  });
  const gainPerHour = sxx > 0 ? sxy / sxx : 0;
  const days = Math.max(0, daysBetween(today, targetDate));
  return {
    status: 'ok',
    targetDate,
    days,
    current: round2(last.total),
    gainPerHour: Math.round(gainPerHour * 1000) / 1000,
    practicedHours: round2(practiced),
    scenarios: minutesOptions.map((m) => {
      const hours = (m * days) / 60;
      return { minutesPerDay: m, hours: round2(hours), predicted: round2(diminishingGain(last.total, gainPerHour, hours)) };
    }),
  };
}

export function buildAnalysis(input: {
  answers: AnalysisAnswer[];
  estimates: AnalysisEstimatePoint[];
  dailyMinutes: { date: string; minutes: number }[];
  examDate: string | null;
  today: string;
}): AnalysisData {
  const target = analysisTargetDate(input.examDate, input.today);
  return {
    today: input.today,
    answers: input.answers.length,
    heatmap: buildHeatmap(input.answers, input.today),
    errors: errorAnalysis(input.answers),
    time: timeAnalysis(input.answers),
    forecast: forecastScore(input.estimates, input.today, target),
    studyPlan: studyScenarios(input.estimates, input.dailyMinutes, input.today, target.targetDate),
  };
}
