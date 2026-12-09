import type { ExamFormat, Part, SectionCode, SessionItem } from '@hpq/types';

export interface ExamQuestionRef {
  id: string;
  section: SectionCode;
  /** Provpass (1-baserat) i originalprovet. */
  pass: number;
  /** Uppgiftsnummer i provpasset. */
  number: number;
}

export interface ExamPassInfo {
  pass: number;
  part: Part;
  minutes: number;
}

export interface ExamPlan {
  items: SessionItem[];
  passes: ExamPassInfo[];
  /** Total tidsgräns i sekunder. */
  timeLimitSec: number;
}

/**
 * Bygger ett helt prov i originalordning. Provpass som saknar frågor hoppas över.
 * Varje provpass har en egen tidsgräns enligt formatet; mellan provpassen får
 * användaren pausa (som vid det riktiga provet).
 */
export function buildExamPlan(
  questions: ExamQuestionRef[],
  passParts: Record<number, Part>,
  format: ExamFormat,
  /** Provpassets tid enligt provet (t.ex. kortare när ELF saknas); annars formatets. */
  passMinutes: Record<number, number> = {},
): ExamPlan {
  const passes = [...new Set(questions.map((q) => q.pass))].sort((a, b) => a - b);
  const items: SessionItem[] = [];
  const info: ExamPassInfo[] = [];
  let pos = 0;
  for (const pass of passes) {
    const qs = questions.filter((q) => q.pass === pass).sort((a, b) => a.number - b.number);
    const part = passParts[pass] ?? (sectionPart(qs[0]!.section));
    const minutes = passMinutes[pass] ?? format.passes.find((p) => p.part === part)?.minutes ?? 55;
    info.push({ pass, part, minutes });
    for (const q of qs) items.push({ position: pos++, questionId: q.id, pass });
  }
  return { items, passes: info, timeLimitSec: info.reduce((a, p) => a + p.minutes * 60, 0) };
}

function sectionPart(section: SectionCode): Part {
  return ['ORD', 'LAS', 'MEK', 'ELF'].includes(section) ? 'verbal' : 'quant';
}

/** Tidsgräns för tidsbegränsad träning: summa av riktvärden per uppgift. */
export function timeLimitFor(sections: SectionCode[], format: ExamFormat): number {
  return sections.reduce((a, s) => a + format.secondsPerItem[s], 0);
}

/** Råpoäng per del från rättade svar (för officiell normering). */
export function rawScores(
  graded: { section: SectionCode; isCorrect: boolean }[],
): Record<Part, number> {
  const out: Record<Part, number> = { verbal: 0, quant: 0 };
  for (const g of graded) if (g.isCorrect) out[sectionPart(g.section)] += 1;
  return out;
}
