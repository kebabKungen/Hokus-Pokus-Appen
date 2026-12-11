/**
 * Antagningsgränser för högskoleprovet (issue #13).
 *
 * Källa: UHR:s antagningsstatistik, HT 2026, urval 2, urvalsgrupp HP – lägsta antagna resultat.
 * Programmen är de 20 som enligt UHR hade flest behöriga sökande i andra urvalet HT 2026.
 * UHR redovisar inget snitt per urvalsgrupp; gränsen (lägsta antagna) är det som avgör om man kommer in.
 */
export const ADMISSION_SOURCE = {
  label: 'UHR antagningsstatistik, HT 2026, urval 2, urvalsgrupp HP (lägsta antagna)',
  url: 'https://www.uhr.se/studier-och-antagning/antagningsstatistik/',
  term: 'HT 2026',
  retrieved: '2026-12-11',
} as const;

/** Marginal ovanpå gränsen som målet sätts till när man väljer ett program. */
export const ADMISSION_MARGIN = 0.2;
/** Inom så här mycket under gränsen räknas man som "nära". */
export const ADMISSION_CLOSE = 0.15;

export interface AdmissionProgram {
  /** Anmälningskod hos UHR, t.ex. SU-29154. */
  code: string;
  name: string;
  university: string;
  /** Lägsta antagna HP-resultat. */
  hpCutoff: number;
  /** Antal antagna i urvalsgruppen HP. */
  admittedViaHp: number;
}

export const ADMISSION_PROGRAMS: readonly AdmissionProgram[] = [
  { code: 'SU-29154', name: 'Juristprogrammet', university: 'Stockholms universitet', hpCutoff: 1.4, admittedViaHp: 116 },
  { code: 'UU-P2800', name: 'Juristprogrammet', university: 'Uppsala universitet', hpCutoff: 1.5, admittedViaHp: 72 },
  { code: 'LU-80300', name: 'Juristprogrammet', university: 'Lunds universitet', hpCutoff: 1.6, admittedViaHp: 59 },
  { code: 'GU-85000', name: 'Juristprogrammet', university: 'Göteborgs universitet', hpCutoff: 1.4, admittedViaHp: 98 },
  { code: 'LU-80415', name: 'Ekonomie kandidatprogram', university: 'Lunds universitet', hpCutoff: 1.5, admittedViaHp: 98 },
  { code: 'UU-P2100', name: 'Ekonomie kandidatprogram', university: 'Uppsala universitet', hpCutoff: 1.5, admittedViaHp: 58 },
  { code: 'UU-P3200', name: 'Läkarprogrammet', university: 'Uppsala universitet', hpCutoff: 1.75, admittedViaHp: 43 },
  { code: 'GU-01001', name: 'Läkarprogrammet', university: 'Göteborgs universitet', hpCutoff: 1.7, admittedViaHp: 60 },
  { code: 'KI-41006', name: 'Läkarprogrammet', university: 'Karolinska institutet', hpCutoff: 1.75, admittedViaHp: 86 },
  { code: 'LU-80510', name: 'Läkarprogrammet', university: 'Lunds universitet', hpCutoff: 1.8, admittedViaHp: 53 },
  { code: 'LIU-50313', name: 'Läkarprogrammet', university: 'Linköpings universitet', hpCutoff: 1.65, admittedViaHp: 52 },
  { code: 'ORU-39601', name: 'Juristprogrammet', university: 'Örebro universitet', hpCutoff: 1.25, admittedViaHp: 79 },
  { code: 'GU-81002', name: 'Ekonomie kandidatprogram', university: 'Göteborgs universitet', hpCutoff: 1.35, admittedViaHp: 98 },
  { code: 'GU-79004', name: 'Socionomprogrammet', university: 'Göteborgs universitet', hpCutoff: 1.05, admittedViaHp: 57 },
  { code: 'UMU-P1308', name: 'Läkarprogrammet', university: 'Umeå universitet', hpCutoff: 1.6, admittedViaHp: 68 },
  { code: 'KI-41010', name: 'Sjuksköterskeprogrammet', university: 'Karolinska institutet', hpCutoff: 1.05, admittedViaHp: 69 },
  { code: 'ORU-89600', name: 'Läkarprogrammet', university: 'Örebro universitet', hpCutoff: 1.65, admittedViaHp: 35 },
  { code: 'SU-31109', name: 'Kandidatprogram i företagsekonomi', university: 'Stockholms universitet', hpCutoff: 1.3, admittedViaHp: 75 },
  { code: 'KAU-80645', name: 'Juristprogrammet', university: 'Karlstads universitet', hpCutoff: 1.25, admittedViaHp: 43 },
  { code: 'SU-41041', name: 'Socionomprogrammet', university: 'Stockholms universitet', hpCutoff: 1.0, admittedViaHp: 69 },
];

export const ADMISSION_PROGRAM_CODES = ADMISSION_PROGRAMS.map((p) => p.code);

export function findProgram(code: string | null | undefined): AdmissionProgram | null {
  return (code && ADMISSION_PROGRAMS.find((p) => p.code === code)) || null;
}

/** Målet för ett program: gränsen + marginal, högst 2,00, i steg om 0,05. */
export function programTarget(p: AdmissionProgram): number {
  return Math.min(2, Math.round((p.hpCutoff + ADMISSION_MARGIN) * 20) / 20);
}

export type AdmissionChance = 'margin' | 'in' | 'close' | 'out';

export const ADMISSION_CHANCE_LABELS: Record<AdmissionChance, string> = {
  margin: 'Med marginal',
  in: 'Precis över',
  close: 'Nära',
  out: 'Inte än',
};

/** Hur ett HP-resultat står sig mot ett programs gräns. */
export function admissionChance(score: number, p: AdmissionProgram): AdmissionChance {
  const d = Math.round((score - p.hpCutoff) * 100) / 100;
  if (d >= ADMISSION_MARGIN) return 'margin';
  if (d >= 0) return 'in';
  if (d >= -ADMISSION_CLOSE) return 'close';
  return 'out';
}

/** Alla program sorterade på gräns (högst först), med chans om ett resultat finns. */
export function admissionOverview(score: number | null): { program: AdmissionProgram; chance: AdmissionChance | null }[] {
  return [...ADMISSION_PROGRAMS]
    .sort((a, b) => b.hpCutoff - a.hpCutoff || a.name.localeCompare(b.name, 'sv') || a.university.localeCompare(b.university, 'sv'))
    .map((program) => ({ program, chance: score === null ? null : admissionChance(score, program) }));
}
