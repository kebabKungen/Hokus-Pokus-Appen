import type { ImportDocument } from './schema';
import { contentHash, stableUuid } from './ids';

export const PARSER_VERSION = 'hpq-importer@1.0.0';

/**
 * Lägger till deterministiska ID:n, facit-ID och innehållshash så att
 * databasfunktionen import_exam_document kan göra en idempotent import.
 */
export function prepareDocument(doc: ImportDocument, meta: { fileName?: string; fileHash?: string; kind?: string } = {}) {
  const ns = doc.exam?.code ?? `loose:${doc.source.title}`;
  const provenance = doc.exam?.provenance ?? doc.defaults!.provenance;
  const rightsStatus = doc.exam?.rightsStatus ?? doc.defaults!.rightsStatus;
  const passageIds = new Map(doc.passages.map((p) => [p.key, stableUuid(ns, 'passage', p.key)]));

  return {
    format: doc.format,
    meta: { parserVersion: PARSER_VERSION, kind: meta.kind ?? 'json', fileName: meta.fileName, fileHash: meta.fileHash },
    source: { ...doc.source, id: stableUuid('source', doc.source.kind, doc.source.title) },
    exam: doc.exam ? { ...doc.exam, id: stableUuid('exam', doc.exam.code) } : null,
    passes: doc.passes,
    passages: doc.passages.map((p) => ({
      ...p,
      id: passageIds.get(p.key)!,
      provenance,
      rightsStatus,
    })),
    questions: doc.questions.map((q) => {
      const id = stableUuid(ns, 'question', q.key);
      const options = q.options.map((o) => ({ ...o, id: stableUuid(id, 'option', o.label) }));
      const content = {
        section: q.section,
        stem: q.stem,
        statements: q.statements ?? null,
        passageKey: q.passageKey ?? null,
        options: q.options,
        correct: q.correct,
        media: q.media ?? [],
      };
      return {
        id,
        key: q.key,
        section: q.section,
        pass: q.pass ?? null,
        number: q.number ?? null,
        stem: q.stem,
        statements: q.statements ?? null,
        passageId: q.passageKey ? passageIds.get(q.passageKey)! : null,
        options,
        correctOptionId: options.find((o) => o.label === q.correct)!.id,
        keySource: q.keySource,
        difficulty: q.difficulty ?? null,
        media: q.media ?? [],
        sourceNote: q.sourceNote ?? null,
        provenance: q.provenance ?? provenance,
        rightsStatus,
        contentHash: contentHash(content),
      };
    }),
    norms: doc.norms ?? null,
  };
}

export type PreparedDocument = ReturnType<typeof prepareDocument>;

/** SQL som importerar dokumentet (för seed.sql eller manuell körning). */
export function toSql(prepared: PreparedDocument): string {
  const json = JSON.stringify(prepared);
  let tag = 'hpq';
  while (json.includes(`$${tag}$`)) tag += 'x';
  return `select public.import_exam_document($${tag}$${json}$${tag}$::jsonb);\n`;
}
