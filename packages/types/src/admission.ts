/**
 * Antagningsgränser för högskoleprovet (issue #13).
 *
 * Källa: UHR:s antagningsstatistik, HT 2026, urval 2, urvalsgrupp HP – lägsta antagna resultat.
 * Utvalda yrkes- och kandidatprogram, alla lärosäten där UHR redovisar en HP-gräns (se admission-data.ts).
 * UHR redovisar inget snitt per urvalsgrupp; gränsen (lägsta antagna) är det som avgör om man kommer in.
 */
import { ADMISSION_DATA } from './admission-data';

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
  /** Programtyp, t.ex. Läkarprogrammet. */
  name: string;
  /** Lärosätets eget namn på utbildningen när det skiljer sig från programtypen. */
  variant?: string;
  university: string;
  /** Studieort enligt UHR. */
  city: string;
  /** Distansutbildning. */
  distance?: boolean;
  /** Lägsta antagna HP-resultat. */
  hpCutoff: number;
  /** Antal antagna i urvalsgruppen HP. */
  admittedViaHp: number;
}

export const ADMISSION_PROGRAMS: readonly AdmissionProgram[] = ADMISSION_DATA;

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

/** Programtyperna i bokstavsordning, med antal lärosäten/alternativ och spannet av gränser. */
export function admissionProgramTypes(): { name: string; count: number; minCutoff: number; maxCutoff: number }[] {
  const byName = new Map<string, AdmissionProgram[]>();
  for (const p of ADMISSION_PROGRAMS) byName.set(p.name, [...(byName.get(p.name) ?? []), p]);
  return [...byName.entries()]
    .map(([name, ps]) => ({
      name,
      count: ps.length,
      minCutoff: Math.min(...ps.map((p) => p.hpCutoff)),
      maxCutoff: Math.max(...ps.map((p) => p.hpCutoff)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, 'sv'));
}

/** Alla alternativ för en programtyp, sorterade på lärosäte och sedan ort. */
export function programsOfType(name: string): AdmissionProgram[] {
  return ADMISSION_PROGRAMS.filter((p) => p.name === name).sort(
    (a, b) =>
      a.university.localeCompare(b.university, 'sv') ||
      a.city.localeCompare(b.city, 'sv') ||
      (a.variant ?? '').localeCompare(b.variant ?? '', 'sv') ||
      a.code.localeCompare(b.code),
  );
}

/** Det som skiljer alternativet från andra på samma lärosäte: inriktning, ort, distans. */
export function programDetail(p: AdmissionProgram): string {
  return [p.variant, p.city, p.distance ? 'distans' : null].filter(Boolean).join(' · ');
}

/** Etikett per alternativ: lärosäte + det som skiljer det från andra på samma lärosäte; koden läggs till om det ändå blir lika. */
export function alternativeLabels(ps: readonly AdmissionProgram[]): Map<string, string> {
  const base = (p: AdmissionProgram) => {
    const same = ps.filter((q) => q.university === p.university).length;
    const detail = same > 1 || p.distance || p.variant ? programDetail(p) : '';
    return detail ? `${p.university} – ${detail}` : p.university;
  };
  const counts = new Map<string, number>();
  for (const p of ps) counts.set(base(p), (counts.get(base(p)) ?? 0) + 1);
  return new Map(ps.map((p) => [p.code, (counts.get(base(p)) ?? 0) > 1 ? `${base(p)} (${p.code})` : base(p)]));
}

/** Alla program sorterade på gräns (högst först), med chans om ett resultat finns. */
export function admissionOverview(score: number | null): { program: AdmissionProgram; chance: AdmissionChance | null }[] {
  return [...ADMISSION_PROGRAMS]
    .sort((a, b) => b.hpCutoff - a.hpCutoff || a.name.localeCompare(b.name, 'sv') || a.university.localeCompare(b.university, 'sv'))
    .map((program) => ({ program, chance: score === null ? null : admissionChance(score, program) }));
}

/** Översikten grupperad per programtyp (bokstavsordning); inom gruppen behålls översiktens ordning (högst gräns först). */
export function groupedAdmissionOverview(score: number | null) {
  const overview = admissionOverview(score);
  return admissionProgramTypes().map((t) => {
    const items = overview.filter((o) => o.program.name === t.name);
    return {
      name: t.name,
      items,
      min: t.minCutoff,
      max: t.maxCutoff,
      reached: items.filter((o) => o.chance === 'margin' || o.chance === 'in').length,
    };
  });
}
