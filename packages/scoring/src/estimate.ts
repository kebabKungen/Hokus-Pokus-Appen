import {
  DEFAULT_EXAM_FORMAT,
  PARTS,
  SECTIONS,
  SECTIONS_BY_PART,
  SECTION_CODES,
  itemsPerPart,
  type ExamFormat,
  type Part,
  type SectionCode,
} from '@hpq/types';
import { CURRENT_SCORING_MODEL, type ScoringModelConfig } from './config';
import { clamp, effectiveSlope, normalPdf, pCorrect, quantile, roundToStep } from './math';
import { normedContinuous, provisionalNormTable, type NormTable } from './norms';
import { createRng, fnv1a, normal } from './rng';

/** Ett rättat svar som indata till modellen. */
export interface ScoringResponse {
  questionId: string;
  section: SectionCode;
  isCorrect: boolean;
  answeredAt: string | Date;
  timeSpentMs?: number | null;
  /** Svaret gavs under ett helt prov (provlika förhållanden). */
  fromFullExam?: boolean;
}

/** Kalibrerade (eller empiriskt skattade) frågeparametrar. */
export interface ItemParameters {
  b: number;
  bSd: number;
  a?: number;
}

export interface EstimateInput {
  responses: ScoringResponse[];
  now: Date;
  itemParams?: ReadonlyMap<string, ItemParameters>;
  normTables?: NormTable[];
  format?: ExamFormat;
  config?: ScoringModelConfig;
  seed?: number;
}

export type Reliability = 'limited' | 'moderate' | 'high';

export const RELIABILITY_LABELS: Record<Reliability, string> = {
  limited: 'Begränsad',
  moderate: 'Måttlig',
  high: 'Hög',
};

export interface ScoreInterval {
  /** Avrundat till skalans steg (0,05) – visas för användaren. */
  estimate: number;
  /** Oavrundad median – används för trender och jämförelser. */
  median: number;
  low: number;
  high: number;
}

export interface SectionEstimate {
  section: SectionCode;
  answers: number;
  correct: number;
  /** Summa av vikter (recency m.m.). */
  effectiveN: number;
  thetaMean: number;
  thetaSd: number;
  /** Förväntad andel rätt på ett representativt prov. */
  expectedAccuracy: number;
}

export interface HpEstimate {
  modelVersion: string;
  computedAt: string;
  answers: number;
  /** Tillräckligt med data för att visa en siffra. */
  sufficient: boolean;
  answersNeeded: number;
  total: ScoreInterval;
  verbal: ScoreInterval;
  quant: ScoreInterval;
  sections: Record<SectionCode, SectionEstimate>;
  /** 0–1: hur stor del av provets vikt som har tillräckligt med data. */
  coverage: number;
  reliability: Reliability;
  normSource: 'official' | 'provisional';
  inputsHash: string;
}

interface Grid {
  theta: number[];
  step: number;
}

function buildGrid(cfg: ScoringModelConfig): Grid {
  const theta: number[] = [];
  const n = Math.round((cfg.grid.max - cfg.grid.min) / cfg.grid.step);
  for (let i = 0; i <= n; i++) theta.push(cfg.grid.min + i * cfg.grid.step);
  return { theta, step: cfg.grid.step };
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** Vikt för ett svar: recency, misstänkt gissning och provlika förhållanden. */
export function responseWeight(r: ScoringResponse, now: Date, cfg: ScoringModelConfig): number {
  const t = typeof r.answeredAt === 'string' ? Date.parse(r.answeredAt) : r.answeredAt.getTime();
  const ageDays = Math.max(0, (now.getTime() - t) / DAY_MS);
  let w = Math.max(cfg.minRecencyWeight, Math.pow(0.5, ageDays / cfg.recencyHalfLifeDays));
  if (r.timeSpentMs !== null && r.timeSpentMs !== undefined && r.timeSpentMs < cfg.rushedAnswerMs) {
    w *= cfg.rushedAnswerWeight;
  }
  if (r.fromFullExam) w *= cfg.fullExamWeight;
  return w;
}

function sampleIndex(cdf: Float64Array, u: number): number {
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cdf[mid]! < u) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function toCdf(weights: Float64Array): Float64Array {
  const cdf = new Float64Array(weights.length);
  let acc = 0;
  for (let i = 0; i < weights.length; i++) {
    acc += weights[i]!;
    cdf[i] = acc;
  }
  for (let i = 0; i < cdf.length; i++) cdf[i] = cdf[i]! / (acc || 1);
  return cdf;
}

function summarize(values: number[], mass: number, step: number): ScoreInterval {
  const sorted = [...values].sort((a, b) => a - b);
  const median = quantile(sorted, 0.5);
  const lowQ = quantile(sorted, (1 - mass) / 2);
  const highQ = quantile(sorted, (1 + mass) / 2);
  return {
    estimate: roundToStep(median, step),
    median: Math.round(median * 1000) / 1000,
    low: roundToStep(lowQ, step),
    high: roundToStep(highQ, step),
  };
}

/**
 * Löpande HP-estimat (modell v1).
 *
 * Hierarkisk Bayesiansk modell på diskret rutnät:
 *   θ_P ~ N(μ, σ²)                 förmåga per del (verbal/kvant)
 *   θ_s | θ_P ~ N(θ_P, τ²)         förmåga per delprov
 *   P(rätt) = c + (1−c)·σ(a_eff(θ_s − b))   c = 1/antal alternativ (känt)
 *
 * Förväntad råpoäng på ett referensprov räknas om till normerad poäng via
 * officiella normtabeller (eller en provisorisk tabell). Monte Carlo ger
 * både punktestimat och osäkerhetsintervall. Se SCORING.md för detaljer.
 */
export function estimateHp(input: EstimateInput): HpEstimate {
  const cfg = input.config ?? CURRENT_SCORING_MODEL;
  const format = input.format ?? DEFAULT_EXAM_FORMAT;
  const grid = buildGrid(cfg);
  const G = grid.theta.length;
  const responses = input.responses;

  // --- 1. Log-likelihood per delprov på rutnätet -----------------------------
  const logL: Record<SectionCode, Float64Array> = {} as Record<SectionCode, Float64Array>;
  const sectionStats: Record<SectionCode, { n: number; correct: number; eff: number }> =
    {} as Record<SectionCode, { n: number; correct: number; eff: number }>;
  for (const s of SECTION_CODES) {
    logL[s] = new Float64Array(G);
    sectionStats[s] = { n: 0, correct: 0, eff: 0 };
  }

  const defaultA = effectiveSlope(cfg.defaultDiscrimination, cfg.uncalibratedDifficulty.sd);
  for (const r of responses) {
    const w = responseWeight(r, input.now, cfg);
    const c = 1 / SECTIONS[r.section].optionCount;
    const params = input.itemParams?.get(r.questionId);
    const a = params
      ? effectiveSlope(params.a ?? cfg.defaultDiscrimination, params.bSd)
      : defaultA;
    const b = params ? params.b : cfg.uncalibratedDifficulty.mean;
    const arr = logL[r.section];
    for (let j = 0; j < G; j++) {
      const p = clamp(pCorrect(grid.theta[j]!, b, a, c), 1e-9, 1 - 1e-9);
      arr[j] = arr[j]! + w * (r.isCorrect ? Math.log(p) : Math.log(1 - p));
    }
    const st = sectionStats[r.section];
    st.n += 1;
    st.eff += w;
    if (r.isCorrect) st.correct += 1;
  }

  const L: Record<SectionCode, Float64Array> = {} as Record<SectionCode, Float64Array>;
  for (const s of SECTION_CODES) {
    const arr = logL[s];
    let max = -Infinity;
    for (let j = 0; j < G; j++) max = Math.max(max, arr[j]!);
    const out = new Float64Array(G);
    for (let j = 0; j < G; j++) out[j] = Math.exp(arr[j]! - max);
    L[s] = out;
  }

  // --- 2. Kärna θ_s | θ_P och delposteriorer ---------------------------------
  const K: Float64Array[] = [];
  for (let j = 0; j < G; j++) {
    const row = new Float64Array(G);
    for (let k = 0; k < G; k++) {
      row[k] = normalPdf(grid.theta[k]!, grid.theta[j]!, cfg.sectionTau) * grid.step;
    }
    K.push(row);
  }

  const partPost: Record<Part, Float64Array> = {} as Record<Part, Float64Array>;
  const m: Record<SectionCode, Float64Array> = {} as Record<SectionCode, Float64Array>;
  for (const part of PARTS) {
    const logPost = new Float64Array(G);
    for (let j = 0; j < G; j++) {
      logPost[j] = Math.log(normalPdf(grid.theta[j]!, cfg.partPrior.mean, cfg.partPrior.sd));
    }
    for (const s of SECTIONS_BY_PART[part]) {
      const ms = new Float64Array(G);
      const Ls = L[s];
      for (let j = 0; j < G; j++) {
        let acc = 0;
        const row = K[j]!;
        for (let k = 0; k < G; k++) acc += Ls[k]! * row[k]!;
        ms[j] = Math.max(acc, 1e-300);
        logPost[j] = logPost[j]! + Math.log(ms[j]!);
      }
      m[s] = ms;
    }
    let max = -Infinity;
    for (let j = 0; j < G; j++) max = Math.max(max, logPost[j]!);
    const post = new Float64Array(G);
    let sum = 0;
    for (let j = 0; j < G; j++) {
      post[j] = Math.exp(logPost[j]! - max);
      sum += post[j]!;
    }
    for (let j = 0; j < G; j++) post[j] = post[j]! / sum;
    partPost[part] = post;
  }

  // --- 3. Marginella delprovsposteriorer (för visning) -----------------------
  const refA = effectiveSlope(cfg.defaultDiscrimination, cfg.referenceDifficulty.sd);
  const refP = (s: SectionCode, theta: number) =>
    pCorrect(theta, cfg.referenceDifficulty.mean, refA, 1 / SECTIONS[s].optionCount);

  const sections = {} as Record<SectionCode, SectionEstimate>;
  for (const part of PARTS) {
    const post = partPost[part];
    for (const s of SECTIONS_BY_PART[part]) {
      const marg = new Float64Array(G);
      const Ls = L[s];
      const ms = m[s];
      for (let j = 0; j < G; j++) {
        const pj = post[j]!;
        if (pj < 1e-12) continue;
        const row = K[j]!;
        const f = pj / ms[j]!;
        for (let k = 0; k < G; k++) marg[k] = marg[k]! + f * Ls[k]! * row[k]!;
      }
      let sum = 0;
      let mean = 0;
      for (let k = 0; k < G; k++) sum += marg[k]!;
      for (let k = 0; k < G; k++) mean += (marg[k]! / sum) * grid.theta[k]!;
      let v = 0;
      let acc = 0;
      for (let k = 0; k < G; k++) {
        const pk = marg[k]! / sum;
        v += pk * (grid.theta[k]! - mean) ** 2;
        acc += pk * refP(s, grid.theta[k]!);
      }
      const st = sectionStats[s];
      sections[s] = {
        section: s,
        answers: st.n,
        correct: st.correct,
        effectiveN: Math.round(st.eff * 100) / 100,
        thetaMean: Math.round(mean * 1000) / 1000,
        thetaSd: Math.round(Math.sqrt(v) * 1000) / 1000,
        expectedAccuracy: Math.round(acc * 1000) / 1000,
      };
    }
  }

  // --- 4. Monte Carlo: förmåga → råpoäng → normerad poäng --------------------
  const inputsHash = hashInputs(responses, cfg.version);
  const rng = createRng(input.seed ?? fnv1a(inputsHash));
  const official = (input.normTables ?? []).filter((t) => !t.provisional);
  const tablesByPart: Record<Part, NormTable[]> = {
    verbal: official.filter((t) => t.part === 'verbal'),
    quant: official.filter((t) => t.part === 'quant'),
  };
  const fallback: Record<Part, NormTable> = {
    verbal: provisionalNormTable('verbal', itemsPerPart(format, 'verbal')),
    quant: provisionalNormTable('quant', itemsPerPart(format, 'quant')),
  };

  const partCdf: Record<Part, Float64Array> = {
    verbal: toCdf(partPost.verbal),
    quant: toCdf(partPost.quant),
  };
  const condCache = new Map<string, Float64Array>();
  const conditionalCdf = (s: SectionCode, j: number) => {
    const key = `${s}:${j}`;
    let cdf = condCache.get(key);
    if (!cdf) {
      const w = new Float64Array(G);
      const Ls = L[s];
      const row = K[j]!;
      for (let k = 0; k < G; k++) w[k] = Ls[k]! * row[k]!;
      cdf = toCdf(w);
      condCache.set(key, cdf);
    }
    return cdf;
  };

  const draws: Record<Part | 'total', number[]> = { verbal: [], quant: [], total: [] };
  for (let d = 0; d < cfg.draws; d++) {
    const normed: Record<Part, number> = { verbal: 0, quant: 0 };
    for (const part of PARTS) {
      const j = sampleIndex(partCdf[part], rng());
      let raw = 0;
      for (const s of SECTIONS_BY_PART[part]) {
        const k = sampleIndex(conditionalCdf(s, j), rng());
        const theta = grid.theta[k]! + (rng() - 0.5) * grid.step;
        raw += format.itemsPerExam[s] * refP(s, theta);
      }
      const candidates = tablesByPart[part];
      let value: number;
      if (candidates.length > 0) {
        const table = candidates[Math.floor(rng() * candidates.length)]!;
        value = normedContinuous(table, raw);
      } else {
        value = normedContinuous(fallback[part], raw) + normal(rng) * cfg.provisionalNormSd;
      }
      normed[part] = clamp(value, format.scale.min, format.scale.max);
    }
    draws.verbal.push(normed.verbal);
    draws.quant.push(normed.quant);
    draws.total.push((normed.verbal + normed.quant) / 2);
  }

  const step = format.scale.step;
  const total = summarize(draws.total, cfg.intervalMass, step);
  const verbal = summarize(draws.verbal, cfg.intervalMass, step);
  const quant = summarize(draws.quant, cfg.intervalMass, step);

  // --- 5. Täckning och tillförlitlighet --------------------------------------
  const totalItems = itemsPerPart(format, 'verbal') + itemsPerPart(format, 'quant');
  let covered = 0;
  for (const s of SECTION_CODES) {
    covered += format.itemsPerExam[s] * Math.min(1, sectionStats[s].n / cfg.coverageSaturation);
  }
  const coverage = Math.round((covered / totalItems) * 1000) / 1000;
  const width = total.high - total.low;
  const n = responses.length;
  const normSource: HpEstimate['normSource'] =
    tablesByPart.verbal.length > 0 && tablesByPart.quant.length > 0 ? 'official' : 'provisional';
  let reliability = classifyReliability(width, coverage, n, cfg);
  // Utan officiella normtabeller är omräkningen till HP-skalan en approximation –
  // då redovisas aldrig hög tillförlitlighet.
  if (normSource === 'provisional' && reliability === 'high') reliability = 'moderate';

  return {
    modelVersion: cfg.version,
    computedAt: input.now.toISOString(),
    answers: n,
    sufficient: n >= cfg.minAnswersForEstimate,
    answersNeeded: Math.max(0, cfg.minAnswersForEstimate - n),
    total,
    verbal,
    quant,
    sections,
    coverage,
    reliability,
    normSource,
    inputsHash,
  };
}

export function classifyReliability(
  width: number,
  coverage: number,
  answers: number,
  cfg: ScoringModelConfig = CURRENT_SCORING_MODEL,
): Reliability {
  const { high, moderate } = cfg.reliability;
  if (width <= high.maxWidth && coverage >= high.minCoverage && answers >= high.minAnswers) {
    return 'high';
  }
  if (
    width <= moderate.maxWidth &&
    coverage >= moderate.minCoverage &&
    answers >= moderate.minAnswers
  ) {
    return 'moderate';
  }
  return 'limited';
}

function hashInputs(responses: ScoringResponse[], version: string): string {
  const parts = responses
    .map((r) => {
      const t = typeof r.answeredAt === 'string' ? r.answeredAt : r.answeredAt.toISOString();
      return `${r.questionId}|${r.isCorrect ? 1 : 0}|${t}`;
    })
    .sort();
  return `${version}:${responses.length}:${fnv1a(parts.join(';')).toString(16)}`;
}

/** Estimat som det såg ut vid en tidigare tidpunkt (för utveckling över tid). */
export function estimateAt(input: EstimateInput, at: Date): HpEstimate {
  const t = at.getTime();
  return estimateHp({
    ...input,
    now: at,
    responses: input.responses.filter((r) => {
      const rt = typeof r.answeredAt === 'string' ? Date.parse(r.answeredAt) : r.answeredAt.getTime();
      return rt <= t;
    }),
  });
}
