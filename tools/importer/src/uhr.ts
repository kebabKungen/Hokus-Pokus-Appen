/**
 * Sätter ihop ett helt provtillfälle från studera.nu till ett importdokument
 * (hpq-exam-import@1): provhäften, facit och normeringstabeller.
 *
 * - Kvantitativa provpass beskärs till en bild per uppgift (cropQuestions);
 *   DTK-sidor blir passager med figuren som media.
 * - Verbala provpass tolkas till text (verbal.ts). ELF publiceras inte av UHR
 *   och saknas därför; då kortas provpassets tid med ELF:s riktvärde.
 * - Facit och normering tas ur UHR:s egna PDF:er och är källan till rätt svar.
 *
 * Resultatet ska granskas (kontaktark, textutdrag) innan det importeras.
 * Provmaterialet ligger i content/ och får aldrig checkas in.
 */
import { execFile } from 'node:child_process';
import { relative } from 'node:path';
import { promisify } from 'node:util';
import { HP2011, KVA_FIXED_OPTIONS, NOG_FIXED_OPTIONS, SECTIONS, type SectionCode } from '@hpq/types';
import type { ImportDocument, ImportQuestion } from './schema';
import { contactSheet, cropQuestions } from './questions';
import { parseNormTable } from './pdf';
import { optionsOnPage, parseVerbal, readLines, type Line } from './verbal';

const run = promisify(execFile);

type Label = 'A' | 'B' | 'C' | 'D' | 'E';

export interface UhrExamOptions {
  /** Mapp med PDF:erna; beskurna bilder hamnar i undermappar här (pp3/, pp5/ …). */
  dir: string;
  code: string;
  label: string;
  year: number;
  term: 'var' | 'host';
  examDate: string;
  url: string;
  retrievedAt: string;
  passes: { pass: number; part: 'verbal' | 'quant'; pdf: string }[];
  facitPdf: string;
  normVerbalPdf: string;
  normQuantPdf: string;
  dpi?: number;
  /**
   * Manuella rättelser efter granskning, t.ex. ett bindestreck som togs bort vid
   * radbrytning ("Fictionbokhandeln" → "Fiction-bokhandeln"). Varje `from` måste
   * förekomma minst en gång, annars stoppas bygget.
   */
  replacements?: { from: string; to: string }[];
}

export interface UhrBuild {
  doc: ImportDocument;
  /** Saker som ska granskas för hand: avstavningar, avvikelser från formatet. */
  review: string[];
}

export async function pdfLayoutText(pdf: string, page?: number): Promise<string> {
  const args = ['-layout', ...(page ? ['-f', String(page), '-l', String(page)] : []), pdf, '-'];
  return (await run('pdftotext', args, { maxBuffer: 32 * 1024 * 1024 })).stdout;
}

/**
 * Tolkar UHR:s facit: en kolumn per provpass ("Provpass 2 (= DYS 1)" …) och
 * rader med "nummer bokstav" för varje kolumn.
 */
export function parseFacit(text: string): Map<number, Map<number, Label | Label[]>> {
  const header = text.split('\n').find((l) => /Provpass\s+\d+.*Provpass\s+\d+/.test(l));
  if (!header) throw new Error('Hittar ingen rubrikrad med provpassen i facit');
  const passes = [...header.matchAll(/Provpass\s+(\d+)/g)].map((m) => Number(m[1]));
  const out = new Map(passes.map((p) => [p, new Map<number, Label | Label[]>()]));
  for (const line of text.split('\n')) {
    // "33 C, D" = båda svaren godkända (vår 2019).
    const pairs = [...line.matchAll(/(?:^|\s)(\d{1,2})\s+([A-E](?:\s*,\s*[A-E])*)(?=\s|$)/g)];
    if (pairs.length !== passes.length) continue;
    pairs.forEach((m, i) => {
      const key = out.get(passes[i]!)!;
      const n = Number(m[1]);
      if (key.has(n)) throw new Error(`Facit: uppgift ${n} i provpass ${passes[i]} förekommer två gånger`);
      const labels = m[2]!.split(/\s*,\s*/) as Label[];
      key.set(n, labels.length === 1 ? labels[0]! : labels);
    });
  }
  return out;
}

/** Delprov för en uppgift utifrån formatets ordning (XYZ 1–12, KVA 13–22 …). */
export function sectionFor(part: 'verbal' | 'quant', number: number): SectionCode {
  const fmt = HP2011.passes.find((p) => p.part === part)!;
  let end = 0;
  for (const s of fmt.sections) {
    end += s.items;
    if (number <= end) return s.section;
  }
  throw new Error(`Uppgift ${number} ligger utanför formatet för ${part}`);
}

/** Bildens visningsstorlek: 200 dpi-beskärningar visas i ungefär 120 dpi (11 pt ≈ 18 px). */
function displaySize(px: number, dpi: number): number {
  return Math.round((px * 120) / dpi);
}

const IMAGE_STEM: Record<string, string> = {
  XYZ: 'Lös uppgiften i bilden.',
  KVA: 'Jämför kvantitet I och kvantitet II i bilden.',
  NOG: 'Avgör om informationen i påstående (1) och (2) i bilden räcker för att lösa uppgiften.',
  DTK: 'Besvara frågan i bilden med hjälp av underlaget ovan.',
};

const SUPERSCRIPT: Record<string, string> = { '2': '²', '3': '³' };

/**
 * Svarsalternativ som text för en DTK-uppgift, om de går att läsa säkert.
 * Enheter i kvadrat/kubik ("km2") skrivs om till "km²"; finns andra bokstäver
 * direkt följda av siffror (möjlig upphöjd text) används bilden i stället.
 */
/** Figurens rubrik: första raden som inte är sidhuvud ("DTK", "DELPROV DTK – …" i 2013–2018) eller sidnummer. */
export function figureTitle(pageText: string): string {
  return (
    pageText
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !/^(DTK|DELPROV)\b/.test(l) && !/^–\s*\d+\s*–$/.test(l)) ?? 'Underlag'
  );
}

export function safeOptionTexts(opts: { label: string; text: string }[] | null): { label: Label; text: string }[] | null {
  if (!opts) return null;
  const fixed = opts.map((o) => ({
    label: o.label as Label,
    text: o.text
      // "55 procent DTK PROVET ÄR SLUT. FINNS TID ÖVER, …" på sista sidan (2014–2015)
      .replace(/\s*(?:DTK\s+)?PROVET\s*Ä\s*R\s+SLUT\b.*$/, '')
      .replace(/\b(km|dm|cm|mm|m)([23])\b/g, (_, unit: string, n: string) => unit + SUPERSCRIPT[n]),
  }));
  return fixed.some((o) => !o.text || unsafeOptionText(o.text)) ? null : fixed;
}

/**
 * Alternativtext som inte går att lita på: siffra direkt efter bokstav (formler), sidnummer
 * ("–23–"), nästa uppgift ("39. För vilket …"), andra svarsbokstäver ("… D 190 000"), eller flera tal
 * utan rubriker ("50 000 70 000" ur en tabell med två kolumner, hösten 2015).
 */
export function unsafeOptionText(text: string): boolean {
  if (/\p{L}\d/u.test(text) || /–\s*\d+\s*–/.test(text) || /(?:^|\s)\d{1,2}\.\s+\p{Lu}/u.test(text)) return true;
  if (/\s[A-E]\s+[\d\p{Lu}]/u.test(text)) return true;
  if (/^\d[\d ]*$/.test(text)) {
    const groups = text.split(' ');
    if (groups.slice(1).some((g) => g.length !== 3)) return true;
  }
  return false;
}

export async function buildUhrExam(o: UhrExamOptions): Promise<UhrBuild> {
  const dpi = o.dpi ?? 200;
  const review: string[] = [];
  const facit = parseFacit(await pdfLayoutText(o.facitPdf));
  const norms = {
    verbal: parseNormTable(await pdfLayoutText(o.normVerbalPdf)),
    quant: parseNormTable(await pdfLayoutText(o.normQuantPdf)),
  };
  const questions: ImportQuestion[] = [];
  const passages: ImportDocument['passages'] = [];
  const passRows: ImportDocument['passes'] = [];
  const dateText = o.examDate;

  for (const p of o.passes) {
    const key = facit.get(p.pass);
    if (!key) throw new Error(`Facit saknar provpass ${p.pass}`);
    const correct = (n: number): Label => {
      const c = key.get(n);
      if (!c) throw new Error(`Facit saknar provpass ${p.pass} uppgift ${n}`);
      if (Array.isArray(c)) throw new Error(`Provpass ${p.pass} uppgift ${n} har flera rätta svar`);
      return c;
    };
    // Uppgifter där facit godkänner flera svar kan inte lagras (ett rätt alternativ per fråga) och tas inte med.
    const ambiguous = (n: number): boolean => {
      const c = key.get(n);
      if (!Array.isArray(c)) return false;
      review.push(`Provpass ${p.pass} uppgift ${n}: facit godkänner ${c.join(', ')} – utesluten`);
      return true;
    };
    const note = (n: number) => `Högskoleprovet ${dateText}, provpass ${p.pass}, uppgift ${n}`;

    if (p.part === 'quant') {
      const outDir = `${o.dir}/pp${p.pass}`;
      const m = await cropQuestions(p.pdf, outDir, { dpi, figureSection: /DTK/ });
      const textLines: Line[] = await readLines(p.pdf);
      await contactSheet(outDir, m);
      const rel = (f: string) => relative(o.dir, `${outDir}/${f}`);
      for (const fig of m.figures) {
        const text = await pdfLayoutText(p.pdf, fig.page);
        const title = figureTitle(text);
        const first = fig.forQuestions[0]!;
        const last = fig.forQuestions[fig.forQuestions.length - 1]!;
        passages.push({
          key: `p${p.pass}-dtk-${fig.page}`,
          section: 'DTK',
          title,
          body: `Underlag för uppgift ${first}–${last}.`,
          media: [
            {
              id: `p${p.pass}-fig-${fig.page}`,
              kind: 'diagram',
              path: rel(fig.file),
              alt: `${title}: diagram, tabell eller karta ur provhäftet (provpass ${p.pass}, sidan ${fig.page}).`,
              width: displaySize(fig.width, dpi),
              height: displaySize(fig.height, dpi),
            },
          ],
          sourceNote: `Högskoleprovet ${dateText}, provpass ${p.pass}`,
        });
      }
      for (const q of m.questions) {
        if (ambiguous(q.number)) continue;
        const section = sectionFor('quant', q.number);
        const fig = m.figures.find((f) => f.forQuestions.includes(q.number));
        if (section === 'DTK' && !fig) review.push(`Provpass ${p.pass} uppgift ${q.number}: DTK utan figur`);
        const options =
          section === 'KVA'
            ? KVA_FIXED_OPTIONS.map((x) => ({ ...x }))
            : section === 'NOG'
              ? NOG_FIXED_OPTIONS.map((x) => ({ ...x }))
              : ((section === 'DTK' ? safeOptionTexts(optionsOnPage(textLines, q.page, q.number, 4)) : null) ??
                (['A', 'B', 'C', 'D', 'E'] as const)
                  .slice(0, SECTIONS[section].optionCount)
                  .map((label) => ({ label, text: 'Se bilden' })));
        if (section === 'DTK' && options[0]!.text === 'Se bilden') review.push(`Provpass ${p.pass} uppgift ${q.number}: DTK-alternativ som bild`);
        questions.push({
          key: `p${p.pass}-${q.number}`,
          section,
          pass: p.pass,
          number: q.number,
          stem: IMAGE_STEM[section]!,
          passageKey: fig ? `p${p.pass}-dtk-${fig.page}` : undefined,
          options,
          correct: correct(q.number),
          keySource: 'official_key',
          media: [
            {
              id: `p${p.pass}-q${q.number}`,
              kind: 'image',
              path: rel(q.file),
              alt: `Uppgift ${q.number} (${SECTIONS[section].name}) ur provpass ${p.pass}: uppgiftstext och svarsalternativ som bild.`,
              width: displaySize(q.width, dpi),
              height: displaySize(q.height, dpi),
            },
          ],
          sourceNote: note(q.number),
        });
      }
      passRows.push({ pass: p.pass, part: 'quant', sections: ['XYZ', 'KVA', 'NOG', 'DTK'], isNormed: true, minutes: 55 });
    } else {
      const parsed = parseVerbal(await readLines(p.pdf));
      review.push(...parsed.review.map((r) => `Provpass ${p.pass}: ${r}`));
      for (const ps of parsed.passages) {
        passages.push({ key: `p${p.pass}-${ps.key}`, section: 'LAS', title: ps.title, body: ps.body, sourceNote: `Högskoleprovet ${dateText}, provpass ${p.pass}` });
      }
      for (const q of parsed.questions) {
        if (ambiguous(q.number)) continue;
        const expected = sectionFor('verbal', q.number);
        if (expected !== q.section) throw new Error(`Provpass ${p.pass} uppgift ${q.number}: ${q.section}, formatet säger ${expected}`);
        questions.push({
          key: `p${p.pass}-${q.number}`,
          section: q.section,
          pass: p.pass,
          number: q.number,
          stem: q.stem,
          passageKey: q.passageKey ? `p${p.pass}-${q.passageKey}` : undefined,
          options: q.options as ImportQuestion['options'],
          correct: correct(q.number),
          keySource: 'official_key',
          sourceNote: note(q.number),
        });
      }
      const present = [...new Set(parsed.questions.map((q) => q.section))];
      const fmt = HP2011.passes.find((x) => x.part === 'verbal')!;
      const missing = fmt.sections.filter((s) => !(present as string[]).includes(s.section));
      const minutes =
        fmt.minutes - Math.round(missing.reduce((a, s) => a + s.items * HP2011.secondsPerItem[s.section], 0) / 60);
      if (missing.length) review.push(`Provpass ${p.pass}: saknar ${missing.map((s) => s.section).join(', ')} – provtid ${minutes} min`);
      passRows.push({ pass: p.pass, part: 'verbal', sections: present, isNormed: true, minutes });
    }
  }

  const missingSections = passRows.some((r) => r.sections.length < 4);
  const doc: ImportDocument = {
    format: 'hpq-exam-import@1',
    source: {
      kind: 'uhr_pdf',
      title: `Högskoleprovet ${dateText} – provfrågor, facit och normering`,
      url: o.url,
      licenseNote: 'Provmaterial från UHR via studera.nu. Endast för personligt bruk; får inte spridas.',
      retrievedAt: o.retrievedAt,
    },
    exam: {
      code: o.code,
      label: o.label,
      year: o.year,
      term: o.term,
      examDate: o.examDate,
      provenance: 'OFFICIAL',
      rightsStatus: 'personal_use',
      formatId: 'HP2011',
      notes: missingSections
        ? 'ELF (engelsk läsförståelse) publiceras inte av UHR och saknas. Verbal del kan därför inte normeras; kvantitativ del normeras med den officiella tabellen.'
        : null,
    },
    passes: passRows,
    passages,
    questions,
    norms,
  };
  applyReplacements(doc, o.replacements ?? []);
  return { doc, review };
}

/** Tillämpar manuella rättelser på passager, frågor och alternativ. */
function applyReplacements(doc: ImportDocument, list: { from: string; to: string }[]) {
  for (const { from, to } of list) {
    if (!from) throw new Error('En rättelse har tom "from"');
    let hits = 0;
    const fix = (s: string) => {
      const parts = s.split(from);
      hits += parts.length - 1;
      return parts.join(to);
    };
    for (const p of doc.passages ?? []) {
      p.body = fix(p.body);
      if (p.title) p.title = fix(p.title);
    }
    for (const q of doc.questions) {
      q.stem = fix(q.stem);
      if (q.statements) q.statements = q.statements.map(fix);
      for (const o of q.options) o.text = fix(o.text);
    }
    if (hits === 0) throw new Error(`Rättelsen "${from}" finns inte i provet`);
  }
}
