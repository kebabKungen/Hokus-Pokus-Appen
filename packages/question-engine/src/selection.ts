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
 * Prioritet för en fråga (lägre = bättre):
 *  0 aldrig sedd, 1 fel och inte nyligen, 2 rätt och inte nyligen, 3 nyligen sedd.
 */
function priority(id: string, last: Map<string, HistoryEntry>, now: Date, recentDays: number): number {
  const h = last.get(id);
  if (!h) return 0;
  const age = (now.getTime() - Date.parse(h.answeredAt)) / DAY;
  if (age < recentDays) return 3;
  return h.isCorrect ? 2 : 1;
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j]!, a[i]!];
  }
  return a;
}

/**
 * Väljer frågor för ett träningspass. Frågor som delar en passage (LÄS, ELF, DTK)
 * väljs som en grupp så att användaren inte behöver läsa samma text flera gånger.
 */
export function selectQuestions(input: SelectionInput): string[] {
  const recentDays = input.recentDays ?? 14;
  const last = new Map<string, HistoryEntry>();
  for (const h of input.history) {
    const prev = last.get(h.questionId);
    if (!prev || prev.answeredAt < h.answeredAt) last.set(h.questionId, h);
  }
  const alloc = allocate(input.sections, input.count, input.weights);
  const chosen: string[] = [];

  for (const section of input.sections) {
    let need = alloc[section];
    if (need <= 0) continue;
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
      .map((g) => ({
        g: g.sort((a, b) => (a.number ?? 0) - (b.number ?? 0)),
        p: Math.min(...g.map((q) => priority(q.id, last, input.now, recentDays))),
      }))
      .sort((a, b) => a.p - b.p);

    for (const { g } of ranked) {
      if (need <= 0) break;
      const fresh = g.filter((q) => !chosen.includes(q.id));
      const take = fresh.slice(0, need);
      chosen.push(...take.map((q) => q.id));
      need -= take.length;
    }
  }
  return chosen;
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
