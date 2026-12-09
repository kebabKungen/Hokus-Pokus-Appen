import type { Part, SectionCode } from './sections';

/**
 * Provformatet lagras som versionerad data i stället för att hårdkodas i logiken,
 * eftersom UHR kan ändra antal uppgifter, tider och provpass.
 *
 * HP2011 beskriver formatet som gällt sedan hösten 2011: varje provpass har 40 uppgifter
 * och 55 minuter. Ett provtillfälle har två normerade verbala och två normerade
 * kvantitativa provpass (80 uppgifter per del) plus ett onormerat utprövningspass.
 *
 * Riktvärdena för tid per uppgift är vägledande fördelningar av provpassets tid och
 * används för tidsbegränsad träning – de är inte officiella tidsgränser per delprov.
 * Verifiera mot UHR:s aktuella provbeskrivning innan formatet ändras.
 */
export interface ExamPassFormat {
  part: Part;
  minutes: number;
  sections: { section: SectionCode; items: number }[];
}

export interface ExamFormat {
  id: string;
  description: string;
  passes: ExamPassFormat[];
  /** Normerade uppgifter per delprov på ett helt provtillfälle. */
  itemsPerExam: Record<SectionCode, number>;
  /** Riktvärde i sekunder per uppgift vid tidsbegränsad träning. */
  secondsPerItem: Record<SectionCode, number>;
  /** Normerad skala. */
  scale: { min: number; max: number; step: number };
}

const VERBAL_PASS: ExamPassFormat = {
  part: 'verbal',
  minutes: 55,
  sections: [
    { section: 'ORD', items: 10 },
    { section: 'LAS', items: 10 },
    { section: 'MEK', items: 10 },
    { section: 'ELF', items: 10 },
  ],
};

const QUANT_PASS: ExamPassFormat = {
  part: 'quant',
  minutes: 55,
  sections: [
    { section: 'XYZ', items: 12 },
    { section: 'KVA', items: 10 },
    { section: 'NOG', items: 6 },
    { section: 'DTK', items: 12 },
  ],
};

export const HP2011: ExamFormat = {
  id: 'HP2011',
  description: 'Högskoleprovet från hösten 2011: 4 normerade provpass à 40 uppgifter/55 min.',
  passes: [VERBAL_PASS, QUANT_PASS, VERBAL_PASS, QUANT_PASS],
  itemsPerExam: { ORD: 20, LAS: 20, MEK: 20, ELF: 20, XYZ: 24, KVA: 20, NOG: 12, DTK: 24 },
  secondsPerItem: { ORD: 25, LAS: 130, MEK: 45, ELF: 130, XYZ: 75, KVA: 60, NOG: 100, DTK: 100 },
  scale: { min: 0, max: 2, step: 0.05 },
};

export const DEFAULT_EXAM_FORMAT = HP2011;

export function itemsPerPart(format: ExamFormat, part: Part): number {
  return format.passes
    .filter((p) => p.part === part)
    .reduce((sum, p) => sum + p.sections.reduce((s, x) => s + x.items, 0), 0);
}
