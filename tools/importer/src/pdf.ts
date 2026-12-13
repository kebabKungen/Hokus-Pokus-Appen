import { readFile } from 'node:fs/promises';
import type { SectionCode } from '@hpq/types';

/**
 * PDF-stöd. Textutvinning ur PDF är aldrig helt pålitlig (layout, diagram,
 * formler), så resultatet är alltid ett UTKAST med proveniens IMPORTED som
 * måste granskas manuellt innan det publiceras. Se tools/importer/README.md.
 */
export async function extractPdfText(path: string): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(await readFile(path));
  const pdf = await pdfjs.getDocument({ data, useSystemFonts: true }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    // Gruppera textbitar på rader via y-koordinaten.
    const lines = new Map<number, { x: number; s: string }[]>();
    for (const item of content.items as { str: string; transform: number[] }[]) {
      if (!item.str?.trim()) continue;
      const y = Math.round(item.transform[5]!);
      const arr = lines.get(y) ?? [];
      arr.push({ x: item.transform[4]!, s: item.str });
      lines.set(y, arr);
    }
    const text = [...lines.entries()]
      .sort((a, b) => b[0] - a[0])
      .map(([, parts]) => parts.sort((a, b) => a.x - b.x).map((p) => p.s).join(' ').replace(/\s+/g, ' ').trim())
      .join('\n');
    pages.push(text);
  }
  return pages;
}

export interface DraftQuestion {
  number: number;
  stem: string;
  options: { label: 'A' | 'B' | 'C' | 'D' | 'E'; text: string }[];
  warnings: string[];
}

const OPTION_RE = /^([A-E])\s+(.+)$/;
const QUESTION_RE = /^(\d{1,2})\.\s*(.*)$/;

/**
 * Heuristisk tolkning av frågor ur utvunnen text: rader som börjar med
 * "N." startar en fråga och rader som börjar med "A "–"E " är alternativ.
 */
export function parseQuestions(text: string, optionCount: 4 | 5): DraftQuestion[] {
  const out: DraftQuestion[] = [];
  let cur: DraftQuestion | null = null;
  const push = () => {
    if (!cur) return;
    if (cur.options.length !== optionCount) {
      cur.warnings.push(`Hittade ${cur.options.length} alternativ, förväntade ${optionCount}`);
    }
    cur.stem = cur.stem.trim();
    out.push(cur);
  };
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const qm = QUESTION_RE.exec(line);
    const om = OPTION_RE.exec(line);
    if (qm && (!cur || Number(qm[1]) === cur.number + 1 || cur.options.length >= 2)) {
      push();
      cur = { number: Number(qm[1]), stem: qm[2] ?? '', options: [], warnings: [] };
    } else if (om && cur) {
      cur.options.push({ label: om[1] as DraftQuestion['options'][number]['label'], text: om[2]!.trim() });
    } else if (cur) {
      if (cur.options.length > 0) {
        const last = cur.options[cur.options.length - 1]!;
        last.text = `${last.text} ${line}`;
      } else {
        cur.stem += (cur.stem ? '\n' : '') + line;
      }
    }
  }
  push();
  return out;
}

/**
 * Tolkar ett facit där varje rad innehåller par av "nummer bokstav",
 * t.ex. "1 B 2 D 3 A". Returnerar nummer → bokstav.
 */
export function parseAnswerKey(text: string): Map<number, 'A' | 'B' | 'C' | 'D' | 'E'> {
  const out = new Map<number, 'A' | 'B' | 'C' | 'D' | 'E'>();
  const re = /(\d{1,2})\s*[.:)]?\s*([A-E])\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) out.set(Number(m[1]), m[2] as 'A');
  return out;
}

/**
 * Tolkar en normeringstabell där varje rad är "råpoäng[–råpoäng] normerad",
 * t.ex. "0–21 0,00" eller "54 1,05".
 */
export function parseNormTable(text: string): { rawMin: number; rawMax: number; normed: number }[] {
  const out: { rawMin: number; rawMax: number; normed: number }[] = [];
  // En rad per intervall: "0 - 17  0.0  1601 …" (UHR 2026) eller "0–21 0,00" (äldre tabeller).
  // Förankrad vid radstart så att kolumnerna med antal och andel inte tolkas som intervall.
  // Normerad poäng 0 kan skrivas "0" utan decimaler (hösten 2016).
  const re = /^\s*(\d{1,2})\s*(?:[–-]\s*(\d{1,2}))?\s+([0-2](?:[,.]\d{1,2})?)(?![\d,.])/gm;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    const rawMin = Number(m[1]);
    out.push({ rawMin, rawMax: m[2] ? Number(m[2]) : rawMin, normed: Number(m[3]!.replace(',', '.')) });
  }
  return out.sort((a, b) => a.rawMin - b.rawMin);
}

export interface NormDistribution {
  /** Antal och andel provdeltagare per normerad poäng (UHR:s normeringstabell). */
  rows: { normed: number; testTakers: number; share: number }[];
  mean: number;
  sd: number;
  testTakers: number;
}

const COUNT = String.raw`\d{1,3}(?:[ \u00a0\u202f]\d{3})+|\d+`;
const toInt = (s: string) => Number(s.replace(/[ \u00a0\u202f]/g, ''));
const toNum = (s: string) => Number(s.replace(',', '.'));

/**
 * Tolkar fördelningen i en normeringstabell från UHR: raderna
 * "råpoäng normerad antal andel kumulativ" samt summa, medelvärde och
 * standardavvikelse. Kastar fel om tabellen inte går ihop.
 */
export function parseNormDistribution(text: string): NormDistribution {
  const rowRe = new RegExp(
    String.raw`^\s*\d{1,2}\s*(?:[–-]\s*\d{1,2})?\s+([0-2][,.]\d{1,2})\s+(${COUNT})\s+(\d{1,3}[,.]\d)\s+(\d{1,3}[,.]\d)\s*$`,
    'gm',
  );
  const rows: NormDistribution['rows'] = [];
  const cumulative: number[] = [];
  let m: RegExpExecArray | null;
  while ((m = rowRe.exec(text))) {
    rows.push({ normed: toNum(m[1]!), testTakers: toInt(m[2]!), share: toNum(m[3]!) });
    cumulative.push(toNum(m[4]!));
  }
  const mean = text.match(/Medelv[äa]rde\s*=\s*([0-2][,.]\d{1,2})/i);
  const sd = text.match(/Standardavvikelse\s*=\s*([0-2][,.]\d{1,2})/i);
  const total = text.match(new RegExp(String.raw`^\s*(${COUNT})\s+100[,.]0\s*$`, 'm'));
  if (!rows.length || !mean || !sd || !total) throw new Error('Normeringstabellen saknar fördelning, medelvärde, standardavvikelse eller summa');
  const testTakers = toInt(total[1]!);
  const sum = rows.reduce((a, r) => a + r.testTakers, 0);
  if (sum !== testTakers) throw new Error(`Antalen summerar till ${sum}, inte ${testTakers}`);
  const shareSum = rows.reduce((a, r) => a + r.share, 0);
  if (Math.abs(shareSum - 100) > 1) throw new Error(`Andelarna summerar till ${shareSum.toFixed(1)} %`);
  if (Math.abs(cumulative.at(-1)! - 100) > 0.05) throw new Error('Den kumulativa andelen slutar inte på 100 %');
  const normed = rows.map((r) => r.normed);
  if (new Set(normed).size !== normed.length || normed.some((v, i) => i > 0 && v <= normed[i - 1]!)) {
    throw new Error('Normerade poäng är inte strikt stigande');
  }
  return { rows, mean: toNum(mean[1]!), sd: toNum(sd[1]!), testTakers };
}

/** Bygger ett importutkast för ett delprov ur tolkade frågor och facit. */
export function draftFromParsed(
  section: SectionCode,
  pass: number,
  questions: DraftQuestion[],
  key: Map<number, string>,
) {
  return questions.map((q) => ({
    key: `p${pass}-${q.number}`,
    section,
    pass,
    number: q.number,
    stem: q.stem,
    options: q.options,
    correct: (key.get(q.number) ?? 'A') as 'A',
    keySource: key.has(q.number) ? ('official_key' as const) : ('author' as const),
    sourceNote: [...q.warnings, key.has(q.number) ? null : 'FACIT SAKNAS – kontrollera'].filter(Boolean).join('; ') || undefined,
  }));
}
