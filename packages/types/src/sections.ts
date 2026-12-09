/**
 * Högskoleprovets åtta delprov.
 *
 * Koderna används som nycklar i databasen (enum `section_code`) och i all logik.
 * `LAS` är ASCII-varianten av LÄS – `label` är det som visas för användaren.
 */
export const SECTION_CODES = ['ORD', 'LAS', 'MEK', 'ELF', 'XYZ', 'KVA', 'NOG', 'DTK'] as const;
export type SectionCode = (typeof SECTION_CODES)[number];

export const PARTS = ['verbal', 'quant'] as const;
export type Part = (typeof PARTS)[number];

export interface SectionInfo {
  code: SectionCode;
  /** Visningsnamn, t.ex. "LÄS". */
  label: string;
  name: string;
  part: Part;
  /** Antal svarsalternativ i delprovet (styr gissningssannolikheten 1/k). */
  optionCount: 4 | 5;
  /** Kort beskrivning för träningsvyn. */
  description: string;
}

export const SECTIONS: Record<SectionCode, SectionInfo> = {
  ORD: {
    code: 'ORD',
    label: 'ORD',
    name: 'Ordförståelse',
    part: 'verbal',
    optionCount: 5,
    description: 'Välj det alternativ som bäst motsvarar ordets betydelse.',
  },
  LAS: {
    code: 'LAS',
    label: 'LÄS',
    name: 'Svensk läsförståelse',
    part: 'verbal',
    optionCount: 4,
    description: 'Läs texten och besvara frågorna om innehållet.',
  },
  MEK: {
    code: 'MEK',
    label: 'MEK',
    name: 'Meningskomplettering',
    part: 'verbal',
    optionCount: 4,
    description: 'Välj de ord som passar bäst i luckorna.',
  },
  ELF: {
    code: 'ELF',
    label: 'ELF',
    name: 'Engelsk läsförståelse',
    part: 'verbal',
    optionCount: 4,
    description: 'Read the text and answer the questions.',
  },
  XYZ: {
    code: 'XYZ',
    label: 'XYZ',
    name: 'Matematisk problemlösning',
    part: 'quant',
    optionCount: 4,
    description: 'Lös uppgiften och välj rätt svar.',
  },
  KVA: {
    code: 'KVA',
    label: 'KVA',
    name: 'Kvantitativa jämförelser',
    part: 'quant',
    optionCount: 4,
    description: 'Jämför kvantitet I med kvantitet II.',
  },
  NOG: {
    code: 'NOG',
    label: 'NOG',
    name: 'Kvantitativa resonemang',
    part: 'quant',
    optionCount: 5,
    description: 'Avgör om informationen räcker för att besvara frågan.',
  },
  DTK: {
    code: 'DTK',
    label: 'DTK',
    name: 'Diagram, tabeller och kartor',
    part: 'quant',
    optionCount: 4,
    description: 'Tolka diagram, tabeller och kartor.',
  },
};

export const SECTIONS_BY_PART: Record<Part, SectionCode[]> = {
  verbal: ['ORD', 'LAS', 'MEK', 'ELF'],
  quant: ['XYZ', 'KVA', 'NOG', 'DTK'],
};

export const PART_LABELS: Record<Part, string> = {
  verbal: 'Verbal del',
  quant: 'Kvantitativ del',
};

export function isSectionCode(value: unknown): value is SectionCode {
  return typeof value === 'string' && (SECTION_CODES as readonly string[]).includes(value);
}

export function partOf(section: SectionCode): Part {
  return SECTIONS[section].part;
}

/** Fasta svarsalternativ i KVA (samma i alla uppgifter). */
export const KVA_FIXED_OPTIONS = [
  { label: 'A', text: 'I är större än II' },
  { label: 'B', text: 'II är större än I' },
  { label: 'C', text: 'I är lika med II' },
  { label: 'D', text: 'informationen är otillräcklig' },
] as const;

/** Fasta svarsalternativ i NOG (samma i alla uppgifter). */
export const NOG_FIXED_OPTIONS = [
  { label: 'A', text: 'i (1) men ej i (2)' },
  { label: 'B', text: 'i (2) men ej i (1)' },
  { label: 'C', text: 'i (1) tillsammans med (2)' },
  { label: 'D', text: 'i (1) och (2) var för sig' },
  { label: 'E', text: 'ej genom de båda påståendena' },
] as const;
