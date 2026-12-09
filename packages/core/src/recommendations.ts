import {
  DEFAULT_EXAM_FORMAT,
  SECTIONS,
  SECTION_CODES,
  type ExamFormat,
  type SectionCode,
} from '@hpq/types';

/**
 * Regelbaserad rekommendationsmotor (MVP).
 *
 * Gränssnittet `RecommendationEngine` gör det möjligt att senare byta till en
 * AI-baserad motor (packages/ai) utan att anropande kod ändras.
 */
export interface SectionSignal {
  section: SectionCode;
  answered: number;
  /** Förväntad andel rätt på ett representativt prov (från scoring). */
  expectedAccuracy: number;
  /** Förändring i andel rätt senaste 30 dagarna jämfört med perioden innan. */
  trend30d: number | null;
  lastPracticedAt: string | null;
}

export interface Recommendation {
  section: SectionCode;
  kind: 'start' | 'potential' | 'stale' | 'maintain';
  title: string;
  message: string;
  suggestedMinutes: number;
  questionCount: number;
  /** Potentiell vinst i antal uppgifter på ett helt prov. */
  potentialItems: number;
}

export interface RecommendationContext {
  signals: SectionSignal[];
  now: Date;
  format?: ExamFormat;
  /** Minuter användaren vill lägga per dag (styr förslaget). */
  minutesPerDay?: number;
}

export interface RecommendationEngine {
  recommend(ctx: RecommendationContext): Recommendation[];
}

const MIN_ANSWERS_PER_SECTION = 10;
const STALE_DAYS = 10;

function questionsForMinutes(section: SectionCode, minutes: number, format: ExamFormat): number {
  return Math.max(3, Math.min(20, Math.round((minutes * 60) / format.secondsPerItem[section])));
}

/** Potentiell vinst: uppgifter på provet × andel som i dag förväntas bli fel. */
export function potentialGain(signal: SectionSignal, format: ExamFormat = DEFAULT_EXAM_FORMAT): number {
  return format.itemsPerExam[signal.section] * (1 - signal.expectedAccuracy);
}

export const ruleBasedEngine: RecommendationEngine = {
  recommend({ signals, now, format = DEFAULT_EXAM_FORMAT, minutesPerDay = 15 }) {
    const out: Recommendation[] = [];
    const bySection = new Map(signals.map((s) => [s.section, s]));
    const all = SECTION_CODES.map(
      (code) =>
        bySection.get(code) ?? {
          section: code,
          answered: 0,
          expectedAccuracy: 0.5,
          trend30d: null,
          lastPracticedAt: null,
        },
    );
    const minutes = minutesPerDay;

    // 1. Delprov med för lite data – störst provvikt först.
    const untrained = all
      .filter((s) => s.answered < MIN_ANSWERS_PER_SECTION)
      .sort((a, b) => format.itemsPerExam[b.section] - format.itemsPerExam[a.section]);
    for (const s of untrained) {
      const info = SECTIONS[s.section];
      out.push({
        section: s.section,
        kind: 'start',
        title: `Kom igång med ${info.label}`,
        message:
          s.answered === 0
            ? `Du har inte tränat ${info.label} (${info.name.toLowerCase()}) än. Några frågor gör ditt HP-estimat betydligt säkrare.`
            : `Du har bara ${s.answered} svar i ${info.label}. Ytterligare frågor gör ditt HP-estimat säkrare.`,
        suggestedMinutes: minutes,
        questionCount: Math.max(MIN_ANSWERS_PER_SECTION - s.answered, 5),
        potentialItems: potentialGain(s, format),
      });
    }

    // 2. Störst utvecklingspotential bland tränade delprov.
    const trained = all.filter((s) => s.answered >= MIN_ANSWERS_PER_SECTION);
    const ranked = [...trained].sort((a, b) => potentialGain(b, format) - potentialGain(a, format));
    const improved = [...trained]
      .filter((s) => (s.trend30d ?? 0) > 0.05)
      .sort((a, b) => (b.trend30d ?? 0) - (a.trend30d ?? 0))[0];
    const top = ranked[0];
    if (top) {
      const info = SECTIONS[top.section];
      const praise =
        improved && improved.section !== top.section
          ? `Du har förbättrat dig inom ${SECTIONS[improved.section].label}, men har fortfarande störst utvecklingspotential inom ${info.label}.`
          : `Du har störst utvecklingspotential inom ${info.label}.`;
      out.push({
        section: top.section,
        kind: 'potential',
        title: `Fokusera på ${info.label}`,
        message: `${praise} Vi rekommenderar ${minutes} minuters ${info.label}-träning idag.`,
        suggestedMinutes: minutes,
        questionCount: questionsForMinutes(top.section, minutes, format),
        potentialItems: potentialGain(top, format),
      });
    }

    // 3. Delprov som inte tränats på länge.
    for (const s of trained) {
      if (!s.lastPracticedAt) continue;
      const days = (now.getTime() - Date.parse(s.lastPracticedAt)) / 86400000;
      if (days >= STALE_DAYS && s.section !== top?.section) {
        const info = SECTIONS[s.section];
        out.push({
          section: s.section,
          kind: 'stale',
          title: `Repetera ${info.label}`,
          message: `Det är ${Math.floor(days)} dagar sedan du tränade ${info.label}. En kort repetition håller kunskapen färsk.`,
          suggestedMinutes: Math.min(10, minutes),
          questionCount: questionsForMinutes(s.section, Math.min(10, minutes), format),
          potentialItems: potentialGain(s, format),
        });
      }
    }

    if (out.length === 0) {
      const s = all[0]!;
      out.push({
        section: s.section,
        kind: 'maintain',
        title: 'Håll formen',
        message: 'Bra jobbat! Fortsätt med en blandad snabbträning.',
        suggestedMinutes: minutes,
        questionCount: 10,
        potentialItems: 0,
      });
    }
    return out;
  },
};

/** Vikter för riktad träning: proportionella mot utvecklingspotential. */
export function targetedWeights(
  signals: SectionSignal[],
  format: ExamFormat = DEFAULT_EXAM_FORMAT,
): Partial<Record<SectionCode, number>> {
  const out: Partial<Record<SectionCode, number>> = {};
  for (const s of signals) {
    // Otränade delprov får hög vikt så att estimatet blir säkrare.
    out[s.section] = s.answered < MIN_ANSWERS_PER_SECTION ? format.itemsPerExam[s.section] * 0.6 : potentialGain(s, format);
  }
  return out;
}

/** Klassificerar styrkor och svagheter relativt användarens eget snitt. */
export function strengthsAndWeaknesses(signals: SectionSignal[]): {
  strengths: SectionCode[];
  weaknesses: SectionCode[];
} {
  const trained = signals.filter((s) => s.answered >= MIN_ANSWERS_PER_SECTION);
  if (trained.length < 2) return { strengths: [], weaknesses: [] };
  const mean = trained.reduce((a, s) => a + s.expectedAccuracy, 0) / trained.length;
  return {
    strengths: trained
      .filter((s) => s.expectedAccuracy >= mean + 0.05)
      .sort((a, b) => b.expectedAccuracy - a.expectedAccuracy)
      .map((s) => s.section),
    weaknesses: trained
      .filter((s) => s.expectedAccuracy <= mean - 0.05)
      .sort((a, b) => a.expectedAccuracy - b.expectedAccuracy)
      .map((s) => s.section),
  };
}
