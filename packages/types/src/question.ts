import { z } from 'zod';
import { SECTION_CODES } from './sections';

/**
 * Proveniens: var en fråga kommer ifrån.
 *  - OFFICIAL  autentisk fråga från ett riktigt högskoleprov, verifierad mot officiellt facit
 *  - ORIGINAL  egenproducerad fråga
 *  - IMPORTED  importerad men ännu inte verifierad
 *  - TEST      testdata för utveckling – får aldrig förväxlas med riktigt innehåll
 *  - AI_GENERATED  skriven av AI med användarens egen nyckel; privat för användaren,
 *                  facit är AI:ns och används bara i AI-övning
 */
export const PROVENANCES = ['OFFICIAL', 'ORIGINAL', 'IMPORTED', 'TEST', 'AI_GENERATED'] as const;
export type Provenance = (typeof PROVENANCES)[number];

/** Proveniens som får förekomma i importfiler (AI-uppgifter skapas bara av servern). */
export const IMPORTABLE_PROVENANCES = ['OFFICIAL', 'ORIGINAL', 'IMPORTED', 'TEST'] as const;

/** Rätt att visa innehållet. Se PLAN.md §1a. */
export const RIGHTS_STATUSES = ['unknown', 'personal_use', 'licensed', 'own'] as const;
export type RightsStatus = (typeof RIGHTS_STATUSES)[number];

export const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E'] as const;
export type OptionLabel = (typeof OPTION_LABELS)[number];

export const DIFFICULTY_LABELS = ['easy', 'medium', 'hard'] as const;
/**
 * Egenbedömd svårighet. Används ENDAST för filtrering i gränssnittet –
 * aldrig som kalibrerad IRT-parameter i scoring-modellen.
 */
export type DifficultyLabel = (typeof DIFFICULTY_LABELS)[number];

export const sectionCodeSchema = z.enum(SECTION_CODES);

export const tableSchema = z.object({
  caption: z.string().optional(),
  columns: z.array(z.string()).min(1),
  rows: z.array(z.array(z.union([z.string(), z.number(), z.null()]))),
  note: z.string().optional(),
});
export type DataTable = z.infer<typeof tableSchema>;

export const mediaSchema = z.object({
  id: z.string(),
  kind: z.enum(['image', 'diagram', 'map', 'table']),
  /** Sökväg i Supabase Storage (bucket `question-media`) eller absolut URL. */
  path: z.string().optional(),
  /** Strukturerad tabell – föredras framför bild av tillgänglighetsskäl. */
  table: tableSchema.optional(),
  alt: z.string(),
  width: z.number().optional(),
  height: z.number().optional(),
});
export type QuestionMedia = z.infer<typeof mediaSchema>;

export const optionSchema = z.object({
  id: z.string(),
  label: z.enum(OPTION_LABELS),
  text: z.string(),
});
export type QuestionOption = z.infer<typeof optionSchema>;

export const passageSchema = z.object({
  id: z.string(),
  title: z.string().optional(),
  /** Text i enkel markdown (stycken, *kursiv*, **fet**). */
  body: z.string(),
  media: z.array(mediaSchema).default([]),
  sourceNote: z.string().optional(),
});
export type Passage = z.infer<typeof passageSchema>;

/** En fråga som den skickas till klienten – innehåller ALDRIG facit. */
export const questionSchema = z.object({
  id: z.string(),
  version: z.number().int().positive(),
  section: sectionCodeSchema,
  provenance: z.enum(PROVENANCES),
  examId: z.string().nullable().optional(),
  number: z.number().int().positive().nullable().optional(),
  stem: z.string(),
  /** NOG: påståendena (1) och (2). KVA: kvantitet I och II. */
  statements: z.array(z.string()).optional(),
  passageId: z.string().nullable().optional(),
  options: z.array(optionSchema).min(2).max(5),
  media: z.array(mediaSchema).default([]),
  difficulty: z.enum(DIFFICULTY_LABELS).nullable().optional(),
  sourceNote: z.string().nullable().optional(),
});
export type Question = z.infer<typeof questionSchema>;

export interface AnswerKey {
  questionId: string;
  questionVersion: number;
  correctOptionId: string;
  source: 'official_key' | 'author' | 'verified';
}
