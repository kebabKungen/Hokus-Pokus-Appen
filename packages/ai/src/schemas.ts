import { z } from 'zod';

/** Förklaring av en fråga. Facit skickas in – AI förklarar, rättar aldrig. */
export const explanationSchema = z.object({
  correctOptionLabel: z.enum(['A', 'B', 'C', 'D', 'E']),
  summary: z.string().min(1).max(600),
  steps: z.array(z.string().min(1).max(400)).max(10),
  whyOthersAreWrong: z
    .array(z.object({ optionLabel: z.enum(['A', 'B', 'C', 'D', 'E']), reason: z.string().max(300) }))
    .max(4),
  tip: z.string().max(300).nullable(),
});
export type Explanation = z.infer<typeof explanationSchema>;

export const mistakeAnalysisSchema = z.object({
  patterns: z
    .array(
      z.object({
        section: z.enum(['ORD', 'LAS', 'MEK', 'ELF', 'XYZ', 'KVA', 'NOG', 'DTK']),
        description: z.string().max(300),
        suggestion: z.string().max(300),
      }),
    )
    .max(6),
  overall: z.string().max(600),
});
export type MistakeAnalysis = z.infer<typeof mistakeAnalysisSchema>;

export const studyPlanSchema = z.object({
  weeks: z
    .array(
      z.object({
        week: z.number().int().min(1),
        focus: z.array(z.enum(['ORD', 'LAS', 'MEK', 'ELF', 'XYZ', 'KVA', 'NOG', 'DTK'])).min(1),
        dailyMinutes: z.number().int().min(5).max(240),
        goals: z.array(z.string().max(200)).max(5),
      }),
    )
    .min(1)
    .max(26),
  rationale: z.string().max(800),
});
export type StudyPlan = z.infer<typeof studyPlanSchema>;

const LABELS = ['A', 'B', 'C', 'D', 'E'] as const;

/**
 * En AI-genererad övningsuppgift. Facit skrivs av AI:n och kontrolleras genom att
 * uppgiften löses en gång till utan facit (se QuestionGenerationService).
 */
export const generatedQuestionSchema = z.object({
  stem: z.string().min(1).max(1200),
  /** KVA: ["Kvantitet I: …", "Kvantitet II: …"]. NOG: ["(1) …", "(2) …"]. Annars tom. */
  statements: z.array(z.string().min(1).max(400)).max(2),
  options: z.array(z.object({ label: z.enum(LABELS), text: z.string().min(1).max(300) })).min(4).max(5),
  correctOptionLabel: z.enum(LABELS),
  explanation: z.string().min(1).max(1200),
  difficulty: z.enum(['easy', 'medium', 'hard']),
});
export type GeneratedQuestion = z.infer<typeof generatedQuestionSchema>;

export const generatedBatchSchema = z.object({
  questions: z.array(generatedQuestionSchema).min(1).max(5),
});
export type GeneratedBatch = z.infer<typeof generatedBatchSchema>;

/** En egen ELF-text med frågor. */
export const generatedPassageSetSchema = z.object({
  title: z.string().min(1).max(120),
  body: z.string().min(400).max(5000),
  questions: z.array(generatedQuestionSchema).min(1).max(5),
});
export type GeneratedPassageSet = z.infer<typeof generatedPassageSetSchema>;

/** Blind lösning: AI:n löser uppgiften utan att se facit. */
export const blindSolutionSchema = z.object({
  reasoning: z.string().max(2000),
  answerLabel: z.enum(LABELS),
  /** Sant om uppgiften är tvetydig eller har fler än ett rimligt svar. */
  ambiguous: z.boolean(),
});
export type BlindSolution = z.infer<typeof blindSolutionSchema>;

/** Ett svar i reflektionssamtalet efter ett fel svar. */
export const reflectionReplySchema = z.object({
  reply: z.string().min(1).max(1500),
  /** Alternativet som svaret pekar ut som rätt, eller null. Måste vara facit om det anges. */
  pointsTo: z.enum(LABELS).nullable(),
});
export type ReflectionReply = z.infer<typeof reflectionReplySchema>;
