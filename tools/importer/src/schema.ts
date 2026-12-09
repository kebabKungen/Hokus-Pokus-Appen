import { z } from 'zod';
import { SECTION_CODES, mediaSchema, IMPORTABLE_PROVENANCES as PROVENANCES, RIGHTS_STATUSES } from '@hpq/types';

/**
 * Kanoniskt importformat för prov: hpq-exam-import@1.
 * Alla källor (PDF, CSV, manuell inmatning) konverteras till detta format,
 * valideras och laddas sedan in med samma kod. Nya prov = nya filer, ingen kodändring.
 */
const normEntry = z.object({
  rawMin: z.number().int().min(0),
  rawMax: z.number().int().min(0),
  normed: z.number().min(0).max(2),
});

export const importQuestionSchema = z.object({
  key: z.string().min(1),
  section: z.enum(SECTION_CODES),
  pass: z.number().int().positive().nullable().optional(),
  number: z.number().int().positive().nullable().optional(),
  stem: z.string().min(1),
  statements: z.array(z.string()).optional(),
  passageKey: z.string().optional(),
  options: z
    .array(z.object({ label: z.enum(['A', 'B', 'C', 'D', 'E']), text: z.string().min(1) }))
    .min(2)
    .max(5),
  correct: z.enum(['A', 'B', 'C', 'D', 'E']),
  keySource: z.enum(['official_key', 'author', 'verified']),
  difficulty: z.enum(['easy', 'medium', 'hard']).nullable().optional(),
  media: z.array(mediaSchema).optional(),
  sourceNote: z.string().optional(),
  /** Per-fråga-överskrivning av provets proveniens. */
  provenance: z.enum(PROVENANCES).optional(),
});

export const importDocumentSchema = z.object({
  format: z.literal('hpq-exam-import@1'),
  source: z.object({
    kind: z.enum(['uhr_pdf', 'uhr_web', 'own', 'test', 'other']),
    title: z.string().min(1),
    url: z.string().url().nullable().optional(),
    licenseNote: z.string().nullable().optional(),
    retrievedAt: z.string().date().nullable().optional(),
  }),
  exam: z
    .object({
      code: z.string().regex(/^[A-Z0-9-]+$/, 'Provkod: versaler, siffror och bindestreck'),
      label: z.string().min(1),
      year: z.number().int(),
      term: z.enum(['var', 'host']),
      examDate: z.string().date().nullable().optional(),
      provenance: z.enum(PROVENANCES),
      rightsStatus: z.enum(RIGHTS_STATUSES),
      formatId: z.string().default('HP2011'),
      notes: z.string().nullable().optional(),
    })
    .nullable(),
  passes: z
    .array(
      z.object({
        pass: z.number().int().positive(),
        part: z.enum(['verbal', 'quant']),
        sections: z.array(z.enum(SECTION_CODES)).min(1),
        isNormed: z.boolean().default(true),
        minutes: z.number().int().positive().default(55),
      }),
    )
    .default([]),
  passages: z
    .array(
      z.object({
        key: z.string().min(1),
        section: z.enum(SECTION_CODES),
        title: z.string().optional(),
        body: z.string().min(1),
        media: z.array(mediaSchema).optional(),
        sourceNote: z.string().optional(),
      }),
    )
    .default([]),
  questions: z.array(importQuestionSchema).min(1),
  norms: z
    .object({ verbal: z.array(normEntry), quant: z.array(normEntry) })
    .nullable()
    .optional(),
  /** Standard-rättighet för innehåll utan prov (t.ex. lösa frågor). */
  defaults: z
    .object({ provenance: z.enum(PROVENANCES), rightsStatus: z.enum(RIGHTS_STATUSES) })
    .optional(),
});

export type ImportDocument = z.infer<typeof importDocumentSchema>;
export type ImportQuestion = z.infer<typeof importQuestionSchema>;
