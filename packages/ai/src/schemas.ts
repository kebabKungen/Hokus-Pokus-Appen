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
