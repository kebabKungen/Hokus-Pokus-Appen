import { HP2011, SECTIONS, itemsPerPart } from '@hpq/types';
import { validateNormTable } from '@hpq/scoring';
import { importDocumentSchema, type ImportDocument } from './schema';

export interface ValidationReport {
  ok: boolean;
  errors: string[];
  warnings: string[];
  summary: Record<string, number>;
}

/**
 * Validerar ett importdokument: schema, facit, antal alternativ, passager,
 * dubbletter, provstruktur och normeringstabeller.
 */
export function validateDocument(input: unknown): { doc: ImportDocument | null; report: ValidationReport } {
  const errors: string[] = [];
  const warnings: string[] = [];
  const parsed = importDocumentSchema.safeParse(input);
  if (!parsed.success) {
    for (const issue of parsed.error.issues) errors.push(`${issue.path.join('.')}: ${issue.message}`);
    return { doc: null, report: { ok: false, errors, warnings, summary: {} } };
  }
  const doc = parsed.data;
  const summary: Record<string, number> = {};
  const keys = new Set<string>();
  const passageKeys = new Set(doc.passages.map((p) => p.key));
  const positions = new Set<string>();

  if (doc.passages.length !== passageKeys.size) errors.push('Dubbletter bland passage-nycklar');

  for (const q of doc.questions) {
    const where = `fråga ${q.key}`;
    if (keys.has(q.key)) errors.push(`${where}: dubblett av nyckel`);
    keys.add(q.key);
    summary[q.section] = (summary[q.section] ?? 0) + 1;

    const labels = q.options.map((o) => o.label);
    if (new Set(labels).size !== labels.length) errors.push(`${where}: dubbla alternativbokstäver`);
    if (!labels.includes(q.correct)) errors.push(`${where}: facit ${q.correct} finns inte bland alternativen`);
    const expected = SECTIONS[q.section].optionCount;
    if (q.options.length !== expected) {
      warnings.push(`${where}: ${q.options.length} alternativ, ${q.section} har normalt ${expected}`);
    }
    const expectedLabels = ['A', 'B', 'C', 'D', 'E'].slice(0, q.options.length);
    if (labels.join('') !== expectedLabels.join('')) errors.push(`${where}: alternativen ska vara ${expectedLabels.join(', ')} i ordning`);
    if (q.passageKey && !passageKeys.has(q.passageKey)) errors.push(`${where}: okänd passage ${q.passageKey}`);
    // Uppgifter som återges som bild ur provhäftet har påståendena i bilden.
    const asImage = q.media?.some((m) => m.kind === 'image');
    if ((q.section === 'NOG' || q.section === 'KVA') && !asImage && (!q.statements || q.statements.length !== 2)) {
      warnings.push(`${where}: ${q.section} brukar ha två påståenden/kvantiteter`);
    }
    if (doc.exam) {
      if (q.pass == null || q.number == null) errors.push(`${where}: pass och nummer krävs i ett prov`);
      const pos = `${q.pass}:${q.number}`;
      if (positions.has(pos)) errors.push(`${where}: provpass ${q.pass} nummer ${q.number} förekommer flera gånger`);
      positions.add(pos);
      const pass = doc.passes.find((p) => p.pass === q.pass);
      if (!pass) errors.push(`${where}: provpass ${q.pass} saknas i "passes"`);
      else if (!pass.sections.includes(q.section)) errors.push(`${where}: ${q.section} ingår inte i provpass ${q.pass}`);
    }
    const prov = q.provenance ?? doc.exam?.provenance ?? doc.defaults?.provenance;
    if (prov === 'OFFICIAL' && q.keySource !== 'official_key') {
      errors.push(`${where}: OFFICIAL kräver officiellt facit (keySource=official_key)`);
    }
  }

  if (doc.exam) {
    const official = doc.exam.provenance === 'OFFICIAL';
    if (official && doc.source.kind !== 'uhr_pdf' && doc.source.kind !== 'uhr_web') {
      errors.push('OFFICIAL kräver en UHR-källa (source.kind uhr_pdf eller uhr_web)');
    }
    // Kontrollera antal uppgifter för normerade provpass mot formatet.
    if (official) {
      for (const pass of doc.passes.filter((p) => p.isNormed)) {
        const fmt = HP2011.passes.find((p) => p.part === pass.part);
        for (const s of fmt?.sections ?? []) {
          const n = doc.questions.filter((q) => q.pass === pass.pass && q.section === s.section).length;
          if (n !== s.items) warnings.push(`Provpass ${pass.pass}: ${n} ${s.section}-uppgifter, formatet anger ${s.items}`);
        }
      }
    }
    if (doc.norms) {
      for (const part of ['verbal', 'quant'] as const) {
        const v = validateNormTable(
          { id: part, examId: null, part, provisional: false, label: part, entries: doc.norms[part] },
          itemsPerPart(HP2011, part),
        );
        for (const e of v.errors) errors.push(`Normtabell ${part}: ${e}`);
      }
    } else if (official) {
      warnings.push('Normeringstabell saknas – officiellt normerat resultat kan inte räknas fram');
    }
  } else if (!doc.defaults) {
    errors.push('Dokument utan prov måste ange "defaults" (proveniens och rättighetsstatus)');
  }

  summary.questions = doc.questions.length;
  summary.passages = doc.passages.length;
  return { doc, report: { ok: errors.length === 0, errors, warnings, summary } };
}
