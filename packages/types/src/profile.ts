import { z } from 'zod';

export const PRIVACY_LEVELS = ['private', 'friends', 'public'] as const;
export type PrivacyLevel = (typeof PRIVACY_LEVELS)[number];

export const usernameSchema = z
  .string()
  .min(3, 'Minst 3 tecken')
  .max(24, 'Högst 24 tecken')
  .regex(/^[a-zA-Z0-9_åäöÅÄÖ]+$/, 'Endast bokstäver, siffror och _');

export const targetScoreSchema = z
  .number()
  .min(0.05)
  .max(2)
  .refine((v) => Math.abs(Math.round(v * 20) - v * 20) < 1e-9, 'Målet anges i steg om 0,05');

export const profileUpdateSchema = z.object({
  username: usernameSchema.optional(),
  displayName: z.string().max(40).optional(),
  targetScore: targetScoreSchema.optional(),
  examDate: z.string().date().nullable().optional(),
  dailyGoalQuestions: z.number().int().min(5).max(100).optional(),
  timezone: z.string().min(1).max(64).optional(),
  privacyLevel: z.enum(PRIVACY_LEVELS).optional(),
  hideFromGlobal: z.boolean().optional(),
  onboardingCompleted: z.boolean().optional(),
  theme: z.enum(['system', 'light', 'dark']).optional(),
  remindersEnabled: z.boolean().optional(),
  reminderTime: z.string().regex(/^\d{2}:\d{2}$/).nullable().optional(),
});
export type ProfileUpdate = z.infer<typeof profileUpdateSchema>;

export interface Profile {
  id: string;
  username: string;
  displayName: string | null;
  avatarPath: string | null;
  targetScore: number;
  examDate: string | null;
  dailyGoalQuestions: number;
  timezone: string;
  privacyLevel: PrivacyLevel;
  /** Dold på den globala topplistan (issue #6). */
  hideFromGlobal: boolean;
  onboardingCompleted: boolean;
  theme: 'system' | 'light' | 'dark';
  remindersEnabled: boolean;
  reminderTime: string | null;
  xpTotal: number;
  createdAt: string;
}
