import { SECTIONS, SECTIONS_BY_PART, type ExamFormat, type Part, type SectionCode } from '@hpq/types';
import { roundToStep } from './math';

/**
 * Normeringstabell för en del (verbal eller kvantitativ) vid ett provtillfälle.
 * Varje rad mappar ett intervall av råpoäng till en normerad poäng.
 */
export interface NormTable {
  id: string;
  examId: string | null;
  part: Part;
  /** true = inte en officiell tabell; används endast som reservlösning. */
  provisional: boolean;
  label: string;
  entries: NormEntry[];
}

export interface NormEntry {
  rawMin: number;
  rawMax: number;
  normed: number;
}

export interface NormValidation {
  ok: boolean;
  errors: string[];
}

/** Kontrollerar att tabellen täcker 0..maxRaw utan luckor/överlapp och är monoton. */
export function validateNormTable(table: NormTable, maxRaw: number): NormValidation {
  const errors: string[] = [];
  const entries = [...table.entries].sort((a, b) => a.rawMin - b.rawMin);
  if (entries.length === 0) errors.push('Tabellen är tom');
  let expected = 0;
  let lastNormed = -Infinity;
  for (const e of entries) {
    if (!Number.isInteger(e.rawMin) || !Number.isInteger(e.rawMax)) {
      errors.push(`Råpoäng måste vara heltal (${e.rawMin}–${e.rawMax})`);
    }
    if (e.rawMin > e.rawMax) errors.push(`Ogiltigt intervall ${e.rawMin}–${e.rawMax}`);
    if (e.rawMin !== expected) {
      errors.push(
        e.rawMin > expected
          ? `Lucka i tabellen: ${expected}–${e.rawMin - 1}`
          : `Överlapp vid råpoäng ${e.rawMin}`,
      );
    }
    if (e.normed < lastNormed) errors.push(`Ej monoton vid råpoäng ${e.rawMin}`);
    if (e.normed < 0 || e.normed > 2) errors.push(`Normerad poäng utanför 0–2: ${e.normed}`);
    lastNormed = e.normed;
    expected = e.rawMax + 1;
  }
  if (expected !== maxRaw + 1) errors.push(`Tabellen täcker inte upp till ${maxRaw}`);
  return { ok: errors.length === 0, errors };
}

/** Officiell tabellslagning för en heltalig råpoäng. */
export function lookupNormed(table: NormTable, raw: number): number {
  const r = Math.round(raw);
  for (const e of table.entries) {
    if (r >= e.rawMin && r <= e.rawMax) return e.normed;
  }
  throw new Error(`Råpoäng ${raw} saknas i normtabell ${table.id}`);
}

/**
 * Kontinuerlig version av tabellen (för estimat): linjär interpolation mellan
 * mittpunkterna av varje intervall. Ger ett jämnt estimat i stället för trappsteg.
 */
export function normedContinuous(table: NormTable, raw: number): number {
  const pts = [...table.entries]
    .sort((a, b) => a.rawMin - b.rawMin)
    .map((e) => ({ x: (e.rawMin + e.rawMax) / 2, y: e.normed }));
  if (pts.length === 0) return 0;
  const first = pts[0]!;
  const last = pts[pts.length - 1]!;
  if (raw <= first.x) return first.y;
  if (raw >= last.x) return last.y;
  for (let i = 1; i < pts.length; i++) {
    const p0 = pts[i - 1]!;
    const p1 = pts[i]!;
    if (raw <= p1.x) {
      const t = (raw - p0.x) / (p1.x - p0.x || 1);
      return p0.y + t * (p1.y - p0.y);
    }
  }
  return last.y;
}

/**
 * Sammanvägt resultat: medelvärdet av de normerade delresultaten, avrundat till
 * skalans steg. Avrundningsregeln är konfigurerbar via formatets `scale.step`.
 * Verifiera mot UHR:s aktuella regel vid import av nya prov.
 */
export function combineParts(verbal: number, quant: number, format: ExamFormat): number {
  return roundToStep((verbal + quant) / 2, format.scale.step);
}

export interface OfficialResult {
  rawVerbal: number;
  rawQuant: number;
  normedVerbal: number | null;
  normedQuant: number | null;
  normedTotal: number | null;
  verbalTableId: string | null;
  quantTableId: string | null;
}

/**
 * Sant om en del (verbal/kvantitativ) innehåller alla uppgifter som formatet
 * föreskriver. Bara då får officiell normering användas: en del utan t.ex. ELF
 * skulle annars jämföras mot en tabell gjord för 80 uppgifter.
 */
export function isCompletePart(sections: SectionCode[], part: Part, format: ExamFormat): boolean {
  for (const sec of SECTIONS_BY_PART[part]) {
    const have = sections.filter((s) => s === sec).length;
    if (have < format.itemsPerExam[sec]) return false;
  }
  return sections.some((s) => SECTIONS[s].part === part);
}

/** Officiellt normerat resultat för ett helt autentiskt prov. */
export function computeOfficialResult(
  rawVerbal: number,
  rawQuant: number,
  tables: { verbal: NormTable | null; quant: NormTable | null },
  format: ExamFormat,
): OfficialResult {
  const usable = (t: NormTable | null) => (t && !t.provisional ? t : null);
  const v = usable(tables.verbal);
  const q = usable(tables.quant);
  const normedVerbal = v ? lookupNormed(v, rawVerbal) : null;
  const normedQuant = q ? lookupNormed(q, rawQuant) : null;
  return {
    rawVerbal,
    rawQuant,
    normedVerbal,
    normedQuant,
    normedTotal:
      normedVerbal !== null && normedQuant !== null
        ? combineParts(normedVerbal, normedQuant, format)
        : null,
    verbalTableId: v?.id ?? null,
    quantTableId: q?.id ?? null,
  };
}

/**
 * PROVISORISK normtabell som används ENDAST när inga officiella tabeller har
 * importerats. Formen är en grov approximation av hur historiska tabeller ser ut
 * (ungefär slumpnivå → 0,00, 76+ rätt → 2,00). Den är märkt `provisional` och ger
 * extra osäkerhet i estimatet. Ersätts automatiskt när officiella tabeller finns.
 */
export function provisionalNormTable(part: Part, maxRaw = 80): NormTable {
  const anchors: [number, number][] = [
    [0, 0],
    [22, 0],
    [30, 0.2],
    [40, 0.6],
    [50, 1.0],
    [60, 1.4],
    [70, 1.75],
    [76, 2.0],
    [maxRaw, 2.0],
  ];
  const entries: NormEntry[] = [];
  for (let raw = 0; raw <= maxRaw; raw++) {
    let y = 2;
    for (let i = 1; i < anchors.length; i++) {
      const [x0, y0] = anchors[i - 1]!;
      const [x1, y1] = anchors[i]!;
      if (raw <= x1) {
        y = y0 + ((raw - x0) / (x1 - x0 || 1)) * (y1 - y0);
        break;
      }
    }
    const normed = roundToStep(y, 0.05);
    const prev = entries[entries.length - 1];
    if (prev && prev.normed === normed) prev.rawMax = raw;
    else entries.push({ rawMin: raw, rawMax: raw, normed });
  }
  return {
    id: `provisional-${part}`,
    examId: null,
    part,
    provisional: true,
    label: 'Provisorisk normering (ingen officiell tabell importerad)',
    entries,
  };
}
