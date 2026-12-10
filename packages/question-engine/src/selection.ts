import type { DifficultyLabel, SectionCode } from '@hpq/types';

export interface PoolItem {
  id: string;
  section: SectionCode;
  passageId?: string | null;
  examId?: string | null;
  difficulty?: DifficultyLabel | null;
  /** Ordning inom passage (frågenummer). */
  number?: number | null;
}

export interface HistoryEntry {
  questionId: string;
  answeredAt: string;
  isCorrect: boolean;
}

export interface SelectionInput {
  pool: PoolItem[];
  sections: SectionCode[];
  count: number;
  history: HistoryEntry[];
  now: Date;
  rng: () => number;
  /** Vikter per delprov (riktad träning). Saknas → jämn fördelning. */
  weights?: Partial<Record<SectionCode, number>>;
  difficulty?: DifficultyLabel | null;
  /** Frågor besvarade inom så många dagar undviks om möjligt. */
  recentDays?: number;
  /** Anpassa svårigheten efter användarens nivå (issue #9). */
  adaptive?: AdaptiveInput;
}

// ---------------------------------------------------------------------------
// Adaptiv svårighet (issue #9)
// ---------------------------------------------------------------------------

/** Svårare när det går bra, lättare när det går tungt. */
export type AdaptiveLevel = 'easier' | 'normal' | 'harder';

export interface AdaptiveInput {
  /** Förmåga per delprov på samma skala som frågornas svårighet b (från HP-estimatet). */
  theta: Partial<Record<SectionCode, number>>;
  /** Kalibrerad svårighet b per fråga, där den finns. */
  itemB: Map<string, number>;
  /** Nivå per delprov, från de senaste svaren (se adaptiveLevel). */
  level: Partial<Record<SectionCode, AdaptiveLevel>>;
}

/** Svårighet för frågor som saknar kalibrering men har en etikett. Samma skala som estimatet (provsnitt ≈ 0,3). */
export const DIFFICULTY_LABEL_B: Record<DifficultyLabel, number> = { easy: -0.7, medium: 0.3, hard: 1.3 };
/** Okänd svårighet: antas vara som provet i genomsnitt. */
export const UNKNOWN_B = 0.3;
/**
 * Önskad svårighet = förmåga + förskjutning. normal ≈ 2 av 3 rätt (bra inlärning),
 * easier ≈ 4 av 5 rätt, harder ≈ hälften rätt.
 */
export const LEVEL_SHIFT: Record<AdaptiveLevel, number> = { easier: -1.2, normal: -0.6, harder: 0 };
/** Så många av de senaste svaren i ett delprov avgör nivån. */
export const ADAPTIVE_WINDOW = 20;
const ADAPTIVE_MIN_ANSWERS = 8;

export function itemDifficulty(q: PoolItem, itemB: Map<string, number>): number {
  return itemB.get(q.id) ?? (q.difficulty ? DIFFICULTY_LABEL_B[q.difficulty] : UNKNOWN_B);
}

/** Nivå från de senaste svaren i ett delprov (nyast sist): minst 80 % rätt → svårare, högst 50 % → lättare. */
export function adaptiveLevel(recent: boolean[]): AdaptiveLevel {
  const window = recent.slice(-ADAPTIVE_WINDOW);
  if (window.length < ADAPTIVE_MIN_ANSWERS) return 'normal';
  const acc = window.filter(Boolean).length / window.length;
  return acc >= 0.8 ? 'harder' : acc <= 0.5 ? 'easier' : 'normal';
}

/** Hur långt en fråga ligger från önskad svårighet (lägre = bättre), eller null utan nivådata. */
function fitFor(q: PoolItem, a: AdaptiveInput | undefined): number | null {
  const theta = a?.theta[q.section];
  if (!a || theta === undefined) return null;
  const target = theta + LEVEL_SHIFT[a.level[q.section] ?? 'normal'];
  return Math.abs(itemDifficulty(q, a.itemB) - target);
}

const DAY = 86400000;

/** Fördelar `count` på delprov enligt vikter (största-rest-metoden). */
export function allocate(
  sections: SectionCode[],
  count: number,
  weights?: Partial<Record<SectionCode, number>>,
): Record<SectionCode, number> {
  let w = sections.map((s) => Math.max(0, weights?.[s] ?? 1));
  if (w.every((x) => x === 0)) w = w.map(() => 1);
  const total = w.reduce((a, b) => a + b, 0);
  const exact = w.map((x) => (x / total) * count);
  const floor = exact.map(Math.floor);
  let rest = count - floor.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => ({ i, r: x - Math.floor(x) })).sort((a, b) => b.r - a.r);
  for (const { i } of order) {
    if (rest <= 0) break;
    floor[i]! += 1;
    rest--;
  }
  const out = {} as Record<SectionCode, number>;
  sections.forEach((s, i) => (out[s] = floor[i]!));
  return out;
}

/**
 * Prioritet för en fråga: 0 aldrig sedd, 1 fel och inte nyligen, 2 rätt och inte nyligen,
 * 3 nyligen sedd. `age` (ms sedan senaste svaret) avgör ordningen bland nyligen sedda:
 * den som sågs längst bort kommer först.
 */
function rank(id: string, last: Map<string, HistoryEntry>, now: Date, recentDays: number): { p: number; age: number } {
  const h = last.get(id);
  if (!h) return { p: 0, age: Infinity };
  const age = now.getTime() - Date.parse(h.answeredAt);
  if (age < recentDays * DAY) return { p: 3, age };
  return { p: h.isCorrect ? 2 : 1, age };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

export interface SelectionResult {
  ids: string[];
  /** Sant när alla valda frågor redan besvarats nyligen, dvs. banken är slut för valda delprov. */
  exhausted: boolean;
}

interface RankedGroup {
  g: PoolItem[];
  p: number;
  age: number;
  /** Avstånd till önskad svårighet (adaptivt), annars 0. */
  fit: number;
}

/**
 * Lägre prioritet först; bland nyligen sedda den som sågs längst bort först.
 * Inom samma prioritet: närmast önskad svårighet först (adaptivt). Lika → slumpad ordning.
 */
const byRank = (a: RankedGroup, b: RankedGroup) => a.p - b.p || (a.p === 3 ? b.age - a.age : a.fit - b.fit);

/**
 * Väljer frågor för ett träningspass. Frågor som delar en passage (LÄS, ELF, DTK)
 * väljs som en grupp så att användaren inte behöver läsa samma text flera gånger.
 * Har ett delprov för få frågor fylls resten på från de andra valda delproven.
 */
export function selectQuestionsDetailed(input: SelectionInput): SelectionResult {
  const recentDays = input.recentDays ?? 14;
  const last = new Map<string, HistoryEntry>();
  for (const h of input.history) {
    const prev = last.get(h.questionId);
    if (!prev || prev.answeredAt < h.answeredAt) last.set(h.questionId, h);
  }
  const alloc = allocate(input.sections, input.count, input.weights);
  const chosen = new Set<string>();
  const priorities = new Map<string, number>();
  const leftovers: RankedGroup[] = [];

  const take = (r: RankedGroup, need: number): number => {
    const fresh = r.g.filter((q) => !chosen.has(q.id)).slice(0, need);
    for (const q of fresh) chosen.add(q.id);
    return fresh.length;
  };

  for (const section of input.sections) {
    let items = input.pool.filter((q) => q.section === section);
    if (input.difficulty) {
      const filtered = items.filter((q) => q.difficulty === input.difficulty);
      if (filtered.length > 0) items = filtered;
    }
    // Gruppera på passage.
    const groups = new Map<string, PoolItem[]>();
    for (const q of items) {
      const key = q.passageId ? `p:${q.passageId}` : `q:${q.id}`;
      const g = groups.get(key) ?? [];
      g.push(q);
      groups.set(key, g);
    }
    const ranked = shuffle([...groups.values()], input.rng)
      .map((g): RankedGroup => {
        const rs = g.map((q) => {
          const r = rank(q.id, last, input.now, recentDays);
          priorities.set(q.id, r.p);
          return r;
        });
        // Gruppens prioritet är dess bästa fråga, så en passage med osedda frågor väljs.
        const best = rs.reduce((a, b) => (b.p < a.p || (b.p === a.p && b.age > a.age) ? b : a));
        // En passage bedöms på sina frågors genomsnittliga avstånd till önskad svårighet.
        const fits = g.map((q) => fitFor(q, input.adaptive)).filter((f): f is number => f !== null);
        const fit = fits.length ? fits.reduce((x, y) => x + y, 0) / fits.length : 0;
        return { g: g.sort((a, b) => (a.number ?? 0) - (b.number ?? 0)), p: best.p, age: best.age, fit };
      })
      .sort(byRank);

    let need = alloc[section];
    for (const r of ranked) {
      if (need > 0) need -= take(r, need);
      if (r.g.some((q) => !chosen.has(q.id))) leftovers.push(r);
    }
  }

  // Underskott: fyll på från övriga delprov, bästa prioritet först.
  let missing = input.count - chosen.size;
  if (missing > 0) {
    for (const r of leftovers.sort(byRank)) {
      if (missing <= 0) break;
      missing -= take(r, missing);
    }
  }
  const ids = [...chosen];
  return { ids, exhausted: ids.length > 0 && ids.every((id) => priorities.get(id) === 3) };
}

export function selectQuestions(input: SelectionInput): string[] {
  return selectQuestionsDetailed(input).ids;
}

/** Daglig utmaning: samma frågor för alla under ett datum (deterministiskt seed). */
export function selectDailyChallenge(
  pool: PoolItem[],
  dateKey: string,
  count: number,
  rngFactory: (seed: number) => () => number,
  hash: (s: string) => number,
): string[] {
  const rng = rngFactory(hash(`daily:${dateKey}`));
  // Endast fristående frågor så att utmaningen blir kort.
  const standalone = pool.filter((q) => !q.passageId).sort((a, b) => a.id.localeCompare(b.id));
  return shuffle(standalone, rng)
    .slice(0, count)
    .map((q) => q.id);
}
