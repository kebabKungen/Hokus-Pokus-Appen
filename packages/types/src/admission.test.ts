import { describe, expect, it } from 'vitest';
import {
  ADMISSION_PROGRAMS,
  ADMISSION_PROGRAM_CODES,
  admissionChance,
  admissionOverview,
  admissionProgramTypes,
  alternativeLabels,
  findProgram,
  groupedAdmissionOverview,
  programDetail,
  programTarget,
  programsOfType,
} from './admission';
import { targetScoreSchema } from './profile';

describe('antagningsgränser', () => {
  it('har unika program med giltiga gränser', () => {
    expect(ADMISSION_PROGRAMS.length).toBe(194);
    expect(new Set(ADMISSION_PROGRAM_CODES).size).toBe(ADMISSION_PROGRAMS.length);
    for (const p of ADMISSION_PROGRAMS) {
      expect(p.code).toMatch(/^[A-Z]{2,4}-[A-Z0-9]{4,6}$/);
      expect(p.hpCutoff).toBeGreaterThan(0);
      expect(p.hpCutoff).toBeLessThanOrEqual(2);
      expect(p.admittedViaHp).toBeGreaterThan(0);
      expect(/[\u00ad]/.test(p.name + p.university + (p.variant ?? '') + p.city)).toBe(false);
      expect(p.city.length).toBeGreaterThan(0);
    }
  });
  it('behåller alla koder från första versionen med samma gräns', () => {
    const first: [string, number][] = [
      ['SU-29154', 1.4],
      ['UU-P2800', 1.5],
      ['LU-80300', 1.6],
      ['GU-85000', 1.4],
      ['LU-80415', 1.5],
      ['UU-P2100', 1.5],
      ['UU-P3200', 1.75],
      ['GU-01001', 1.7],
      ['KI-41006', 1.75],
      ['LU-80510', 1.8],
      ['LIU-50313', 1.65],
      ['ORU-39601', 1.25],
      ['GU-81002', 1.35],
      ['GU-79004', 1.05],
      ['UMU-P1308', 1.6],
      ['KI-41010', 1.05],
      ['ORU-89600', 1.65],
      ['SU-31109', 1.3],
      ['KAU-80645', 1.25],
      ['SU-41041', 1.0],
    ];
    for (const [code, cutoff] of first) expect(findProgram(code)?.hpCutoff).toBe(cutoff);
  });
  it('grupperar på programtyp och listar lärosätena för en typ', () => {
    const types = admissionProgramTypes();
    expect(types.reduce((n, t) => n + t.count, 0)).toBe(ADMISSION_PROGRAMS.length);
    const lakare = types.find((t) => t.name === 'Läkarprogrammet')!;
    expect(lakare).toEqual({ name: 'Läkarprogrammet', count: 7, minCutoff: 1.6, maxCutoff: 1.8 });
    const unis = programsOfType('Läkarprogrammet').map((p) => p.university);
    expect(unis).toContain('Linköpings universitet');
    expect(unis).toContain('Umeå universitet');
    expect(unis).toEqual([...unis].sort((a, b) => a.localeCompare(b, 'sv')));
    expect(programsOfType('Finns inte')).toEqual([]);
  });
  it('skiljer alternativ på samma lärosäte åt med inriktning, ort och distans', () => {
    for (const t of admissionProgramTypes()) {
      const ps = programsOfType(t.name);
      const labels = ps.map((p) => `${p.university}|${programDetail(p)}|${p.code}`);
      expect(new Set(labels).size).toBe(ps.length);
    }
    expect(programDetail(findProgram('HIG-19328')!)).toBe('Visby · distans');
    expect(programDetail(findProgram('UMU-P1208')!)).toBe('Psykologprogrammet med inriktning mot idrott · Umeå');
  });
  it('ger unika etiketter per lärosäte och visar bara detaljer när de behövs', () => {
    for (const t of admissionProgramTypes()) {
      const labels = [...alternativeLabels(programsOfType(t.name)).values()];
      expect(new Set(labels).size).toBe(labels.length);
    }
    const lakare = alternativeLabels(programsOfType('Läkarprogrammet'));
    expect(lakare.get('LIU-50313')).toBe('Linköpings universitet');
    const soc = alternativeLabels(programsOfType('Socionomprogrammet'));
    expect(soc.get('HIG-19328')).toBe('Högskolan i Gävle – Visby · distans');
    const ek = alternativeLabels(programsOfType('Ekonomie kandidatprogram'));
    expect(ek.get('GU-81001')).toBe('Göteborgs universitet – Göteborg (GU-81001)');
    expect(ek.get('GU-81002')).toBe('Göteborgs universitet – Göteborg (GU-81002)');
  });
  it('grupperar översikten och räknar program man når', () => {
    const g = groupedAdmissionOverview(1.7);
    expect(g.reduce((n, x) => n + x.items.length, 0)).toBe(ADMISSION_PROGRAMS.length);
    const lakare = g.find((x) => x.name === 'Läkarprogrammet')!;
    expect(lakare.items[0]!.program.code).toBe('LU-80510');
    expect(lakare.reached).toBe(4); // GU 1,70, LIU 1,65, ORU 1,65, UMU 1,60
    expect(groupedAdmissionOverview(null).every((x) => x.reached === 0)).toBe(true);
  });
  it('målet är gränsen + 0,20, högst 2,00 och ett giltigt mål', () => {
    expect(programTarget(findProgram('SU-29154')!)).toBe(1.6);
    expect(programTarget(findProgram('LU-80510')!)).toBe(2);
    expect(programTarget(findProgram('SU-41041')!)).toBe(1.2);
    for (const p of ADMISSION_PROGRAMS) expect(targetScoreSchema.safeParse(programTarget(p)).success).toBe(true);
  });
  it('bedömer chansen mot gränsen', () => {
    const p = findProgram('UU-P2800')!; // 1,50
    expect(admissionChance(1.7, p)).toBe('margin');
    expect(admissionChance(1.69, p)).toBe('in');
    expect(admissionChance(1.5, p)).toBe('in');
    expect(admissionChance(1.35, p)).toBe('close');
    expect(admissionChance(1.34, p)).toBe('out');
  });
  it('hittar inte okända koder', () => {
    expect(findProgram('XX-0000')).toBeNull();
    expect(findProgram(null)).toBeNull();
  });
  it('sorterar översikten med högst gräns först', () => {
    const o = admissionOverview(1.5);
    expect(o[0]!.program.code).toBe('LU-80510');
    expect(o.at(-1)!.program.hpCutoff).toBe(Math.min(...ADMISSION_PROGRAMS.map((p) => p.hpCutoff)));
    expect(admissionOverview(null).every((x) => x.chance === null)).toBe(true);
  });
});
