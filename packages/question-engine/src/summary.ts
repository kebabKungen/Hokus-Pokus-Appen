import { SECTION_CODES, type SectionCode, type SectionResult } from '@hpq/types';

export function summarizeBySection(
  graded: { section: SectionCode; isCorrect: boolean }[],
): SectionResult[] {
  const map = new Map<SectionCode, SectionResult>();
  for (const g of graded) {
    const r = map.get(g.section) ?? { section: g.section, answered: 0, correct: 0 };
    r.answered += 1;
    if (g.isCorrect) r.correct += 1;
    map.set(g.section, r);
  }
  return SECTION_CODES.filter((s) => map.has(s)).map((s) => map.get(s)!);
}
