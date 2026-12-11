import { z } from 'zod';
import { ADMISSION_PROGRAM_CODES } from './admission';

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

const hsvSchema = z.object({
  h: z.number().int().min(0).max(359),
  s: z.number().int().min(0).max(100),
  v: z.number().int().min(0).max(100),
});

/** Utseende (issue #7): förval och egen primärfärg/bakgrund på HSV-skala. */
export const appearanceSchema = z
  .object({
    preset: z.string().regex(/^[a-z-]{1,32}$/),
    primary: hsvSchema.nullable().optional(),
    background: hsvSchema.nullable().optional(),
  })
  .strict();
export type AppearanceSetting = z.infer<typeof appearanceSchema>;

export const profileUpdateSchema = z.object({
  username: usernameSchema.optional(),
  displayName: z.string().max(40).optional(),
  targetScore: targetScoreSchema.optional(),
  /** Valt program (issue #13). Sätter målet till gränsen + 0,20 om inget mål skickas med. */
  targetProgram: z
    .string()
    .refine((c) => ADMISSION_PROGRAM_CODES.includes(c), 'Okänt program')
    .nullable()
    .optional(),
  examDate: z.string().date().nullable().optional(),
  dailyGoalQuestions: z.number().int().min(5).max(100).optional(),
  timezone: z.string().min(1).max(64).optional(),
  privacyLevel: z.enum(PRIVACY_LEVELS).optional(),
  hideFromGlobal: z.boolean().optional(),
  appearance: appearanceSchema.nullable().optional(),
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
  /** Valt program (anmälningskod), se ADMISSION_PROGRAMS. */
  targetProgram: string | null;
  examDate: string | null;
  dailyGoalQuestions: number;
  timezone: string;
  privacyLevel: PrivacyLevel;
  /** Dold på den globala topplistan (issue #6). */
  hideFromGlobal: boolean;
  /** Valt tema; null = standard (följer ljust/mörkt). */
  appearance: AppearanceSetting | null;
  onboardingCompleted: boolean;
  theme: 'system' | 'light' | 'dark';
  remindersEnabled: boolean;
  reminderTime: string | null;
  xpTotal: number;
  createdAt: string;
  /** Utrustade föremål från butiken (issue #11). Saknas en plats används standardvalet. */
  cosmetics: Cosmetics;
  /** Köpta föremål (butikskoder). */
  ownedItems: string[];
}

/** Utrustade föremål. Koderna finns i @hpq/gamification (SHOP_ITEMS). */
export interface Cosmetics {
  avatar?: string;
  frame?: string;
  title?: string;
  emote?: string;
  animation?: string;
}
