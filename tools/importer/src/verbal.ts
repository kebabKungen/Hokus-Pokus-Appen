/**
 * Textutvinning ur verbala provpass (ORD, LÄS, MEK) från studera.nu.
 *
 * Provhäftena är sättda i InDesign med två spalter (LÄS, ORD) eller en
 * spalt (MEK). Texten hämtas med poppler (`pdftotext -bbox-layout`), som
 * till skillnad från pdfjs behåller alla bindestreck och grupperar kursiv
 * text på rätt rad. Rader sorteras per spalt, avstavningar slås ihop och
 * uppgifterna delas upp i frågor med svarsalternativ. Resultatet ska alltid
 * granskas mot den renderade sidan innan import – se tools/importer/README.md.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);

export interface Line {
  page: number;
  col: 0 | 1;
  y: number; // radens nederkant, punkter från MediaBox-överkant
  x0: number; // vänsterkant relativt spaltens vänsterkant
  block: number; // popplers textblock (rubriker ligger i egna block)
  text: string;
}

const SHY = '­';
const INDD_SLUG = /\.indd\s+\d+\b/;
// Tryckeriets tidsstämpel längst ner på sidan ("2017-01-18 08:49:20", 2017–2018).
export const PRINT_STAMP = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(?::\d{2})?$/;
// "FORTSÄTT PÅ NÄSTA SIDA »" (versaler 2017, gemener 2018) hör inte till uppgiften.
export const CONTINUE_NOTE = /^fortsätt på nästa sida\s*»?$/i;

/**
 * Sätter ihop popplers ord på en rad. Glappet mellan orden avgör om det är ett mellanslag:
 * poppler delar ibland ett ord ("f|yllda" 0,52 pt, "s|amma" 0,1 pt) och tät utslutning ger
 * smala mellanslag ("Fotografer och" 1,1 pt, "för. Vi" 0,41 pt). Därför (punkter):
 * - framför skiljetecken ("_____,", "istäcke...") krävs ≥ 1,1,
 * - efter skiljetecken ("rundgång”. Vad") räcker ≥ 0,35,
 * - annars ≥ 0,55.
 * Rader där mjukt bindestreck (U+00AD) står i stället för mellanslag (vår 2023, vår 2019:
 * "fräscha­tag.­Sen­flera") får mellanslag i stället.
 */
export function joinWords(words: { x0: number; x1: number; text: string }[]): string {
  let text = '';
  let prev: { x1: number; text: string } | null = null;
  words.forEach((w, i) => {
    // Ett ensamt mjukt bindestreck ligger ofta ovanpå grannbokstaven ("f" "­" "örhärskande") och
    // påverkar inte mellanslagen; glappet mäts från ordet före. Först eller sist på raden behålls det
    // som ett eget ord ("h" + "\u00ad ämmar", "lyssna \u00ad" + "\u00adpå"), så att radskarvarna blir rätt.
    if (prev && i < words.length - 1 && /^\u00ad+$/.test(w.text)) {
      text += w.text;
      return;
    }
    if (prev) {
      const gap = w.x0 - prev.x1;
      const min = /^[.,;:!?…)\]”’]/.test(w.text) ? 1.1 : /[.,;:!?…)\]”’]$/.test(prev.text) ? 0.35 : 0.55;
      if (gap >= min) text += ' ';
    }
    text += w.text;
    prev = w;
  });
  const shyBetween = (text.match(/[^\s\u00ad]\u00ad[^\s\u00ad]/g) ?? []).length;
  if (shyBetween >= 3 || (shyBetween >= 2 && !text.includes(' '))) text = text.replace(/\u00ad/g, ' ');
  return text.replace(/\s+/g, ' ').trim();
}

function decode(s: string): string {
  return s
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&');
}

/** Läser alla rader i en pdf, sorterade per sida, spalt och höjd. */
export async function readLines(pdfPath: string): Promise<Line[]> {
  const { stdout } = await run('pdftotext', ['-bbox-layout', pdfPath, '-'], { maxBuffer: 64 * 1024 * 1024 });
  const lines: Line[] = [];
  const pages = stdout.split(/<page /).slice(1);
  let block = 0;
  pages.forEach((pageXml, i) => {
    const width = Number(/width="([\d.]+)"/.exec(pageXml)![1]);
    const mid = width / 2;
    const pageLines: Omit<Line, 'x0'>[] & { xMin: number }[] = [];
    for (const blockXml of pageXml.split(/<block /).slice(1)) {
      block++;
      for (const m of blockXml.matchAll(/<line xMin="([\d.]+)" yMin="([\d.]+)" xMax="[\d.]+" yMax="([\d.]+)">([\s\S]*?)<\/line>/g)) {
        const words = [...m[4]!.matchAll(/<word xMin="([\d.]+)" yMin="[\d.]+" xMax="([\d.]+)"[^>]*>([\s\S]*?)<\/word>/g)].map((w) => ({
          x0: Number(w[1]),
          x1: Number(w[2]),
          text: decode(w[3]!),
        }));
        const text = joinWords(words);
        // Tryckeriets märkrad ("Reg 17 A Version 3 gm.indd 3") hör inte till provet.
        if (!text || INDD_SLUG.test(text) || PRINT_STAMP.test(text) || CONTINUE_NOTE.test(text)) continue;
        const xMin = Number(m[1]);
        pageLines.push({ page: i + 1, col: xMin < mid - 5 ? 0 : 1, y: Number(m[3]), yMin: Number(m[2]), block, text, xMin } as never);
      }
    }
    // En ensam punkt i en punktlista kan ha annan radhöjd än texten (hösten 2021: yMax 22 pt för högt);
    // yMin stämmer. Punkten sätts framför raden den hör till.
    const pl = pageLines as unknown as { col: number; yMin: number; xMin: number; text: string }[];
    for (const b of pl.filter((l) => l.text === '•')) {
      const item = pl.find((l) => l !== b && l.col === b.col && l.xMin > b.xMin && Math.abs(l.yMin - b.yMin) < 3);
      if (!item) continue;
      item.text = `• ${item.text}`;
      pl.splice(pl.indexOf(b), 1);
    }
    // spaltens vänsterkant = minsta xMin bland spaltens rader
    for (const col of [0, 1] as const) {
      const inCol = (pageLines as unknown as (Line & { xMin: number })[]).filter((l) => l.col === col);
      if (!inCol.length) continue;
      // sidhuvud och sidfot räknas inte (de står utanför spaltens vänsterkant)
      const content = inCol.filter((l) => l.y > 80 && !/^–\s*\d+\s*–$/.test(l.text));
      const left = Math.min(...(content.length ? content : inCol).map((l) => l.xMin));
      for (const l of inCol) {
        lines.push({ page: l.page, col, y: Math.round(l.y * 10) / 10, x0: Math.round((l.xMin - left) * 10) / 10, block: l.block, text: l.text });
      }
    }
  });
  lines.sort((a, b) => a.page - b.page || a.col - b.col || a.y - b.y || a.x0 - b.x0);
  // Poppler delar ibland en rad i två (t.ex. "och n" + "­ äringsväv"): slå ihop rader på samma höjd.
  const merged: Line[] = [];
  for (const l of lines) {
    const prev = merged[merged.length - 1];
    if (prev && prev.page === l.page && prev.col === l.col && Math.abs(prev.y - l.y) < 1.5) prev.text = `${prev.text} ${l.text}`;
    else merged.push({ ...l });
  }
  return merged;
}

/**
 * Rättar InDesigns mjuka bindestreck (U+00AD) mitt i rader, där kerning
 * gett mellanslag inne i ord: "f ­ örhärskande", "­A frika", "miljö­t jänst",
 * "per­-" (radslut). Varje ändring loggas i `fixes` för granskning.
 */
export function fixSoftHyphens(text: string, fixes: string[] = []): string {
  let s = text;
  const log = (re: RegExp, to: string) => {
    s = s.replace(re, (...m) => {
      const res = to.replace(/\$(\d)/g, (_, n: string) => String(m[Number(n)]));
      fixes.push(`${JSON.stringify(m[0])} → ${JSON.stringify(res)}`);
      return res;
    });
  };
  // "X ­ Y" → "XY"
  log(/(\S) ­ (\S)/gu, '$1$2');
  // "­t illräckligt" → "tillräckligt" (inte ensamma ordet i/å/ö)
  log(/­([^\P{L}iåöIÅÖ]) (\p{Ll})/gu, '$1$2');
  // "per­-" vid radslut = mjukt bindestreck
  log(/­-$/gu, '­');
  return s;
}

/**
 * Slår ihop rader till löptext. Avstavning vid radslut:
 * - mjukt bindestreck (U+00AD) tas bort och orden förenas,
 * - vanligt bindestreck efter gemen följt av gemen förenas utan streck
 *   ("sko-" + "lan" → "skolan"), utom framför "och"/"eller"/"samt"/"som"
 *   ("fisk- och") och efter versal/siffra ("SO-" + "ämnena"),
 * - annars behålls strecket och orden förenas utan mellanslag.
 * Alla sammanslagningar med vanligt bindestreck returneras i `joins` för
 * manuell granskning, eftersom "Facebook-" + "konton" inte kan avgöras.
 */
export function joinLines(texts: string[], joins: string[] = []): string {
  let out = '';
  for (const raw of texts) {
    const t = raw.trim();
    if (!out) {
      out = t;
      continue;
    }
    if (out.endsWith(SHY)) {
      out = out.slice(0, -1) + t.replace(/^­/, '');
    } else if (/-$/.test(out) && !/\s-$/.test(out)) {
      const before = out.slice(0, -1);
      const nextWord = t.split(' ')[0] ?? '';
      const prevChar = before.slice(-1);
      const stem = before.split(' ').at(-1) ?? '';
      // Bindestrecket hör till ordet i "icke-invasiv". Andra fall rättas med `replacements` i provets konfiguration.
      const keep = /^icke$/i.test(stem.replace(/^[^\p{L}]+/u, ''));
      if (/^(och|eller|samt|som|till|men)$/.test(nextWord)) out = `${out} ${t}`;
      else if (!keep && /\p{Ll}/u.test(prevChar) && /^\p{Ll}/u.test(t)) {
        joins.push(`${lastWord(out)}|${nextWord} → ${lastWord(before)}${nextWord}`);
        out = before + t;
      } else {
        joins.push(`${lastWord(out)}|${nextWord} → ${lastWord(out)}${nextWord}`);
        out = out + t;
      }
    } else out = `${out} ${t}`;
  }
  return out.replace(new RegExp(SHY, 'g'), '').replace(/\s+/g, ' ').trim();
}

function lastWord(s: string): string {
  return s.split(' ').pop() ?? '';
}

export interface VerbalQuestion {
  number: number;
  section: 'ORD' | 'LAS' | 'MEK';
  stem: string;
  options: { label: string; text: string }[];
  passageKey?: string;
}

export interface VerbalPassage {
  key: string;
  title: string;
  body: string; // stycken åtskilda av tom rad
  questions: number[];
}

export interface VerbalParse {
  questions: VerbalQuestion[];
  passages: VerbalPassage[];
  /** Avstavningar med vanligt bindestreck och rättade mjuka bindestreck – granska alla. */
  review: string[];
}

// Äldre häften (t.ex. 2017) skriver "DELPROV ORD – ORDFÖRSTÅELSE".
const SECTION_HEADER = /^(?:DELPROV )?(ORD – Ordförståelse|Svensk läsförståelse – LÄS|LÄS – Läsförståelse|LÄS|MEK – Meningskomplettering|MEK|ELF.*)$/i;
const PAGE_FOOTER = /^–\s*\d+\s*–$/;

/**
 * Ordförklaring ("polletterat kolli = bagage …"): termen är högst fyra ord och bara bokstäver,
 * så att löptext med likhetstecken ("hög = 63", "2x = 2 • x") inte tolkas som förklaring.
 */
export function isGloss(text: string): boolean {
  const i = text.indexOf(' = ');
  if (i < 0) return false;
  const term = text.slice(0, i);
  return /^\p{L}[\p{L}\s’'-]*$/u.test(term) && term.split(' ').length <= 4;
}
const QUESTION = /^(\d{1,2})\.\s+(.*)$/;
const OPTION = /^([A-E])\s+(.*)$/;

/** Tar bort mellanslag som poppler lägger mellan luckor och skiljetecken: "_____ ," → "_____,". */
export function tidy(text: string): string {
  return text.replace(/_ (?=[,.;:?!”)])/g, '_').replace(/”_/g, '”_').replace(/\s+/g, ' ').trim();
}

type Section = VerbalQuestion['section'];

function pageSection(lines: Line[]): Section | 'ELF' | null {
  for (const l of lines) {
    if (l.y > 80 || !SECTION_HEADER.test(l.text)) continue;
    // 2018 skriver rubriken med gemener (kapitäler): "delprov läs – läsförståelse".
    const text = l.text.toUpperCase().replace(/^DELPROV /, '');
    if (text.startsWith('ORD')) return 'ORD';
    if (text.includes('LÄS')) return 'LAS';
    if (text.startsWith('MEK')) return 'MEK';
    if (text.startsWith('ELF')) return 'ELF';
  }
  return null;
}

/**
 * Delar upp ett verbalt provpass i frågor och LÄS-texter.
 * `lines` kommer från readLines. Varje sida får sitt delprov från
 * sidhuvudet (som kan stå i höger spalt); sidor utan känt delprov
 * (försättsblad, BLANKSIDA, ELF) hoppas över. På LÄS-sidor står texten
 * ovanför rubriken "Uppgifter" och frågorna under den, i båda spalterna,
 * så sidan läses som: text vänster, text höger, frågor vänster, frågor höger.
 */
export function parseVerbal(lines: Line[]): VerbalParse {
  const review: string[] = [];
  const questions: VerbalQuestion[] = [];
  const passages: VerbalPassage[] = [];
  // bullet = punktens vänsterkant, för punktlistor
  type Para = { kind: 'p' | 'byline' | 'head' | 'gloss'; lines: string[]; bullet?: number };
  let passage: { title: string; paras: Para[]; questions: number[] } | null = null;
  let current: { q: VerbalQuestion; stem: string[]; opt: string[] | null } | null = null;
  let lasMode: 'text' | 'questions' = 'text';

  const finishQuestion = () => {
    if (!current) return;
    if (current.opt) current.q.options[current.q.options.length - 1]!.text = tidy(joinLines(current.opt, review));
    current.q.stem = tidy(joinLines(current.stem, review));
    questions.push(current.q);
    current = null;
  };
  const finishPassage = () => {
    if (!passage) return;
    let body = '';
    passage.paras.forEach((p, i) => {
      const text = tidy(p.kind === 'byline' ? p.lines.join(' ') : joinLines(p.lines, review));
      if (!text) return;
      const prevGloss = i > 0 && passage!.paras[i - 1]!.kind === 'gloss' && p.kind === 'gloss';
      body += body ? (prevGloss ? '\n' : '\n\n') + text : text;
    });
    passages.push({ key: `las-${passages.length + 1}`, title: tidy(passage.title), body, questions: passage.questions });
    passage = null;
  };

  const questionLine = (section: Section, l: Line) => {
    const qm = QUESTION.exec(l.text);
    const om = OPTION.exec(l.text);
    if (qm && (!current || current.opt) && l.x0 < 5) {
      finishQuestion();
      current = { q: { number: Number(qm[1]), section, stem: '', options: [] }, stem: [qm[2]!], opt: null };
      if (section === 'LAS') {
        if (!passage) throw new Error(`LÄS-fråga ${qm[1]} utan text`);
        current.q.passageKey = `las-${passages.length + 1}`;
        passage.questions.push(current.q.number);
      }
    } else if (om && current && l.x0 < 5 && om[1] === String.fromCharCode(65 + current.q.options.length)) {
      if (current.opt) current.q.options[current.q.options.length - 1]!.text = tidy(joinLines(current.opt, review));
      current.q.options.push({ label: om[1]!, text: '' });
      current.opt = [om[2]!];
    } else if (current) (current.opt ?? current.stem).push(l.text);
    else review.push(`OKÄND RAD s${l.page}: ${l.text}`);
  };

  const textLine = (l: Line, prev: Line | null) => {
    if (!passage) {
      passage = { title: l.text, paras: [], questions: [] };
      return;
    }
    const sameCol = prev && prev.page === l.page && prev.col === l.col;
    const gap = sameCol ? l.y - prev!.y : 0;
    const last = passage.paras[passage.paras.length - 1];
    if (/^[A-ZÅÄÖ0-9 ]+$/.test(l.text) && l.text.length < 30) passage.paras.push({ kind: 'head', lines: [l.text] });
    else if (l.x0 > 60) {
      // författarrad (högerställd)
      if (last?.kind === 'byline' && sameCol && gap < 20) last.lines.push(l.text);
      else passage.paras.push({ kind: 'byline', lines: [l.text] });
    } else if (l.x0 < 5 && isGloss(l.text)) {
      // ordförklaring ("polletterat kolli = bagage …"): egen rad, termen i fetstil
      const [term, ...rest] = l.text.split(' = ');
      passage.paras.push({ kind: 'gloss', lines: [`**${term}** = ${rest.join(' = ')}`] });
    } else if (l.text.startsWith('• ')) passage.paras.push({ kind: 'p', lines: [l.text], bullet: l.x0 });
    else if (last?.bullet !== undefined && sameCol && gap <= 20) {
      // Fortsättning på en punkt. Hängande indrag (hösten 2021: punkt och text på x18) gör att en rad
      // längre till vänster är nytt stycke; en indragen rad efter avslutad mening är ett nytt stycke (våren 2017).
      const newPara = l.x0 < last.bullet - 5 || (l.x0 > last.bullet + 5 && /[.!?”]$/.test(last.lines.at(-1)!));
      if (newPara) passage.paras.push({ kind: 'p', lines: [l.text] });
      else last.lines.push(l.text);
    } else if (!last || (last.kind !== 'p' && last.kind !== 'gloss') || l.x0 > 5 || gap > 20) passage.paras.push({ kind: 'p', lines: [l.text] });
    else last.lines.push(l.text);
  };

  const pages = [...new Set(lines.map((l) => l.page))].sort((a, b) => a - b);
  let prevSection: Section | null = null;
  for (const page of pages) {
    const all = lines
      .filter((l) => l.page === page)
      .map((l) => ({ ...l, text: fixSoftHyphens(l.text, review) }));
    // En LÄS-text kan fortsätta på en sida utan sidhuvud (t.ex. hösten 2023, s. 6–7).
    const section: Section | 'ELF' | null = pageSection(all) ?? (prevSection === 'LAS' && !all.some((l) => /BLANKSIDA/i.test(l.text)) ? 'LAS' : null);
    const body = all.filter((l) => !(l.y <= 80 && SECTION_HEADER.test(l.text)) && !PAGE_FOOTER.test(l.text));
    if (section === null || section === 'ELF') continue;
    if (section !== prevSection) {
      finishQuestion();
      finishPassage();
      lasMode = 'text';
      prevSection = section;
    }
    if (section !== 'LAS') {
      for (const l of body) questionLine(section, l);
      continue;
    }
    const heading = body.find((l) => l.text === 'Uppgifter');
    const above = heading ? body.filter((l) => l.y < heading.y) : body;
    const below = heading ? body.filter((l) => l.y > heading.y) : [];
    if (above.length && lasMode === 'questions') {
      // ny text efter föregående texts uppgifter
      finishQuestion();
      finishPassage();
      lasMode = 'text';
    }
    let prev: Line | null = null;
    for (const l of above) {
      if (lasMode === 'text') textLine(l, prev);
      else questionLine(section, l);
      prev = l;
    }
    if (heading) lasMode = 'questions';
    for (const l of below) questionLine(section, l);
  }
  finishQuestion();
  finishPassage();
  questions.sort((a, b) => a.number - b.number);
  return { questions, passages, review };
}

/**
 * Läser svarsalternativen (text) till uppgift `number` på en given sida, t.ex.
 * DTK-uppgifter vars alternativ är vanlig text ("45 minuter"). Returnerar null
 * om uppgiften eller exakt `count` alternativ inte hittas – då används bilden.
 */
export function optionsOnPage(lines: Line[], page: number, number: number, count: number): { label: string; text: string }[] | null {
  const onPage = lines.filter((l) => l.page === page);
  const startIdx = onPage.findIndex((l) => new RegExp(`^${number}\\.\\s`).test(l.text));
  if (startIdx < 0) return null;
  const col = onPage[startIdx]!.col;
  const rest = onPage.slice(startIdx + 1).filter((l) => l.col === col);
  const opts: { label: string; lines: string[] }[] = [];
  for (const l of rest) {
    if (QUESTION.test(l.text) || PAGE_FOOTER.test(l.text)) break;
    const om = OPTION.exec(l.text);
    if (om && om[1] === String.fromCharCode(65 + opts.length)) opts.push({ label: om[1]!, lines: [om[2]!] });
    else if (opts.length) opts[opts.length - 1]!.lines.push(l.text);
    if (opts.length > count) return null;
  }
  if (opts.length !== count) return null;
  return opts.map((o) => ({ label: o.label, text: tidy(joinLines(o.lines.map((t) => fixSoftHyphens(t)))) }));
}
