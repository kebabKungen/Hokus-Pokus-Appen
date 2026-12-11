import { SECTIONS, type SectionCode } from '@hpq/types';

/**
 * Butiken (issue #11). XP-saldot = intjänad XP + streakbonus − köp.
 * Nivå och topplistor räknas bara på intjänad XP och påverkas aldrig av butiken.
 * Allt är kodritat (färger, gradienter och emoji) – inga bildfiler.
 */

export type ShopSlot = 'frame' | 'avatar' | 'title' | 'emote' | 'animation' | 'theme';
export const SHOP_SLOTS: readonly ShopSlot[] = ['frame', 'avatar', 'title', 'theme', 'emote', 'animation'];
/** Platser som sparas i profiles.cosmetics (teman sparas i appearance). */
export type CosmeticSlot = Exclude<ShopSlot, 'theme'>;
export const COSMETIC_SLOTS: readonly CosmeticSlot[] = ['frame', 'avatar', 'title', 'emote', 'animation'];
export type Cosmetics = Partial<Record<CosmeticSlot, string>>;

export const SLOT_LABELS: Record<ShopSlot, string> = {
  frame: 'Profilramar',
  avatar: 'Profilbilder',
  title: 'Titlar',
  theme: 'Teman',
  emote: 'Emotes',
  animation: 'Animationer',
};

/** Fakta om användaren som kraven prövas mot. Räknas av servern. */
export interface ShopFacts {
  totalAnswers: number;
  earnedXp: number;
  longestStreak: number;
  fullExams: number;
  /** Bästa resultat: tillräckligt HP-estimat eller officiellt provresultat (null om inget finns). */
  bestScore: number | null;
  /** Percentil bland riktiga provdeltagare för det nuvarande estimatet (0–100), null om estimatet inte räcker. */
  percentile: number | null;
  sections: Record<SectionCode, { answers: number; correct: number; expectedAccuracy: number | null }>;
}

export type Requirement =
  | { kind: 'answers'; min: number }
  | { kind: 'sectionAnswers'; section: SectionCode; min: number }
  | { kind: 'sectionCorrect'; section: SectionCode; min: number }
  | { kind: 'sectionSkill'; section: SectionCode; accuracy: number; minAnswers: number }
  | { kind: 'fullExams'; min: number }
  | { kind: 'bestScore'; min: number }
  | { kind: 'percentile'; min: number }
  | { kind: 'longestStreak'; min: number }
  | { kind: 'earnedXp'; min: number };

export interface ShopVisual {
  /** Emoji för avatar, emote, ram-märke eller animation. */
  emoji?: string[];
  /** Färger (gradient) för ram eller avatar. */
  colors?: string[];
  /** Lysande kant (neon, diamant). */
  glow?: boolean;
  /** Litet märke på ramen, t.ex. "1.8+". */
  badge?: string;
  /** Temats förval i @hpq/ui. */
  presetId?: string;
}

export interface ShopItem {
  code: string;
  slot: ShopSlot;
  name: string;
  description: string;
  price: number;
  requirement?: Requirement;
  rare?: boolean;
  /** Gratis och alltid ägd (standardvalet). */
  isDefault?: boolean;
  visual: ShopVisual;
}

const frame = (code: string, name: string, price: number, visual: ShopVisual, extra: Partial<ShopItem> = {}): ShopItem => ({
  code: `ram-${code}`,
  slot: 'frame',
  name,
  description: `Profilram: ${name.toLowerCase()}.`,
  price,
  visual,
  ...extra,
});
const avatar = (code: string, name: string, emoji: string, colors: [string, string], price: number): ShopItem => ({
  code: `avatar-${code}`,
  slot: 'avatar',
  name,
  description: `Profilbild: ${name.toLowerCase()}.`,
  price,
  visual: { emoji: [emoji], colors },
});
const title = (code: string, name: string, description: string, requirement?: Requirement, extra: Partial<ShopItem> = {}): ShopItem => ({
  code: `titel-${code}`,
  slot: 'title',
  name,
  description,
  price: extra.rare || extra.isDefault ? 0 : 100,
  requirement,
  visual: {},
  ...extra,
});
const skill = (section: SectionCode, accuracy: number, minAnswers: number): Requirement => ({
  kind: 'sectionSkill',
  section,
  accuracy,
  minAnswers,
});
const theme = (presetId: string, name: string, description: string): ShopItem => ({
  code: `tema-${presetId}`,
  slot: 'theme',
  name,
  description,
  price: 1000,
  visual: { presetId },
});
const emote = (code: string, name: string, emoji: string, price = 150, extra: Partial<ShopItem> = {}): ShopItem => ({
  code: `emote-${code}`,
  slot: 'emote',
  name,
  description: `Skickas med "Heja" till vänner.`,
  price,
  visual: { emoji: [emoji] },
  ...extra,
});
const animation = (code: string, name: string, emoji: string[]): ShopItem => ({
  code: `anim-${code}`,
  slot: 'animation',
  name,
  description: 'Firar på resultatsidan efter ett pass.',
  price: 600,
  visual: { emoji },
});

export const SHOP_ITEMS: readonly ShopItem[] = [
  frame('brons', 'Brons', 300, { colors: ['#E0A060', '#CD7F32', '#8C5A2B'] }),
  frame('silver', 'Silver', 800, { colors: ['#F4F6F8', '#C0C6CE', '#8E98A4'] }),
  frame('neon', 'Neon', 1500, { colors: ['#00F0FF', '#FF2BD6'], glow: true }),
  frame('guld', 'Guld', 2000, { colors: ['#FFE680', '#FFC21A', '#C99700'] }),
  frame('lagerkrans', 'Akademisk lagerkrans', 3000, { colors: ['#9CCC65', '#3E8E41'], emoji: ['🌿'] }),
  frame('diamant', 'Diamant', 5000, { colors: ['#E0F7FF', '#7FDBFF', '#5AC8FA', '#B388FF'], glow: true }),
  frame(
    'klubb-18',
    '1.8+ Club',
    1000,
    { colors: ['#7C4DFF', '#FFD54A'], badge: '1.8+' },
    { requirement: { kind: 'bestScore', min: 1.8 }, description: 'För dig som nått 1,8 på HP-estimatet eller ett riktigt prov.' },
  ),

  { code: 'avatar-initial', slot: 'avatar', name: 'Initial', description: 'Din första bokstav.', price: 0, isDefault: true, visual: {} },
  avatar('uggla', 'Uggla', '🦉', ['#8D6E63', '#4E342E'], 200),
  avatar('bocker', 'Böcker', '📚', ['#FFB74D', '#E65100'], 200),
  avatar('hjarna', 'Hjärna', '🧠', ['#F48FB1', '#AD1457'], 200),
  avatar('raket', 'Raket', '🚀', ['#64B5F6', '#1A237E'], 200),
  avatar('rav', 'Räv', '🦊', ['#FFAB40', '#BF360C'], 200),
  avatar('panda', 'Panda', '🐼', ['#E0E0E0', '#424242'], 200),
  avatar('blackfisk', 'Bläckfisk', '🐙', ['#BA68C8', '#4A148C'], 300),
  avatar('stjarna', 'Stjärna', '🌟', ['#FFF176', '#F9A825'], 300),
  avatar('provror', 'Provrör', '🧪', ['#80CBC4', '#00695C'], 300),
  avatar('lejon', 'Lejon', '🦁', ['#FFD54F', '#E65100'], 500),
  avatar('drake', 'Drake', '🐉', ['#81C784', '#1B5E20'], 500),
  avatar('student', 'Studentmössa', '🎓', ['#90A4AE', '#263238'], 500),

  title('hp-aspirant', 'HP-aspirant', 'Alla börjar här.', undefined, { isDefault: true }),
  title('flitens-mastare', 'Flitens mästare', 'Svara på 1 000 frågor.', { kind: 'answers', min: 1000 }),
  title('ord-novis', 'ORD-novis', 'Svara på 50 ORD-frågor.', { kind: 'sectionAnswers', section: 'ORD', min: 50 }),
  title('ord-guru', 'ORD-guru', 'Minst 85 % förväntat rätt i ORD (minst 200 svar).', skill('ORD', 0.85, 200)),
  title('synonymjagare', 'Synonymjägare', 'Svara rätt på 500 ORD-frågor.', { kind: 'sectionCorrect', section: 'ORD', min: 500 }),
  title('kva-specialist', 'KVA-specialist', 'Minst 80 % förväntat rätt i KVA (minst 150 svar).', skill('KVA', 0.8, 150)),
  title('logikmastare', 'Logikmästare', 'Minst 80 % förväntat rätt i NOG (minst 150 svar).', skill('NOG', 0.8, 150)),
  title('elf-expert', 'ELF-expert', 'Minst 80 % förväntat rätt i ELF (minst 150 svar).', skill('ELF', 0.8, 150)),
  title('statistikninja', 'Statistikninja', 'Minst 80 % förväntat rätt i DTK (minst 150 svar).', skill('DTK', 0.8, 150)),
  title('provveteran', 'Provveteran', 'Gör 5 hela prov.', { kind: 'fullExams', min: 5 }),
  title('2-0-jagare', '2.0-jägare', 'Nå 1,9 på HP-estimatet eller ett riktigt prov.', { kind: 'bestScore', min: 1.9 }),
  title(
    'topp-1',
    'Topp 1 %',
    'Bättre än 99 % av provdeltagarna på riktiga prov, på både verbal och kvantitativ del.',
    { kind: 'percentile', min: 99 },
    { rare: true },
  ),
  title('streak-365', '365 dagars streak', 'Plugga 365 dagar i rad.', { kind: 'longestStreak', min: 365 }, { rare: true }),
  title('legend', 'Legend', 'Tjäna 50 000 XP.', { kind: 'earnedXp', min: 50000 }, { rare: true }),

  theme('universitet', 'Universitet', 'Pergament och akademiskt blått.'),
  theme('retro-terminal', 'Retro-terminal', 'Grön text på svart skärm.'),
  theme('minimalistisk', 'Minimalistisk', 'Svart på vitt, inget mer.'),
  theme('cyberpunk', 'Cyberpunk', 'Neonrosa i mörkret.'),
  theme('nattplugg', 'Nattplugg', 'Mörkblått med varmt lampljus.'),
  theme('bibliotek', 'Bibliotek', 'Gammalt papper och läderband.'),

  emote('klapp', 'Applåd', '👏', 0, { isDefault: true }),
  emote('eld', 'Eld', '🔥'),
  emote('styrka', 'Styrka', '💪'),
  emote('fest', 'Fest', '🎉'),
  emote('hjarna', 'Hjärna', '🧠'),
  emote('krona', 'Krona', '👑'),
  emote('raket', 'Raket', '🚀'),

  animation('stjarnregn', 'Stjärnregn', ['⭐', '✨', '🌟']),
  animation('konfetti', 'Konfetti', ['🎉', '🎊', '✨']),
  animation('fyrverkeri', 'Fyrverkeri', ['🎆', '🎇', '✨']),
];

const BY_CODE = new Map(SHOP_ITEMS.map((i) => [i.code, i]));
export const shopItem = (code: string | null | undefined): ShopItem | undefined => (code ? BY_CODE.get(code) : undefined);
export const defaultItem = (slot: ShopSlot): ShopItem | undefined => SHOP_ITEMS.find((i) => i.slot === slot && i.isDefault);

export interface RequirementStatus {
  met: boolean;
  /** 0–1. */
  progress: number;
  /** T.ex. "320 av 1 000 svar". */
  text: string;
}

const fmt = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const dec = (n: number) => n.toFixed(2).replace('.', ',');
const ratio = (have: number, need: number) => Math.max(0, Math.min(1, need > 0 ? have / need : 1));

export function checkRequirement(req: Requirement | undefined, f: ShopFacts): RequirementStatus {
  if (!req) return { met: true, progress: 1, text: '' };
  const count = (have: number, need: number, unit: string) => ({
    met: have >= need,
    progress: ratio(have, need),
    text: `${fmt(Math.min(have, need))} av ${fmt(need)} ${unit}`,
  });
  switch (req.kind) {
    case 'answers':
      return count(f.totalAnswers, req.min, 'svar');
    case 'sectionAnswers':
      return count(f.sections[req.section].answers, req.min, `${SECTIONS[req.section].label}-svar`);
    case 'sectionCorrect':
      return count(f.sections[req.section].correct, req.min, `rätt i ${SECTIONS[req.section].label}`);
    case 'sectionSkill': {
      const s = f.sections[req.section];
      const acc = s.expectedAccuracy ?? 0;
      const met = s.answers >= req.minAnswers && acc >= req.accuracy;
      const progress = Math.min(ratio(s.answers, req.minAnswers), ratio(acc, req.accuracy));
      return {
        met,
        progress,
        text: `${Math.round(acc * 100)} % av ${Math.round(req.accuracy * 100)} %, ${fmt(Math.min(s.answers, req.minAnswers))} av ${fmt(req.minAnswers)} svar`,
      };
    }
    case 'fullExams':
      return count(f.fullExams, req.min, 'hela prov');
    case 'longestStreak':
      return count(f.longestStreak, req.min, 'dagar');
    case 'earnedXp':
      return count(f.earnedXp, req.min, 'XP');
    case 'bestScore': {
      const have = f.bestScore ?? 0;
      return {
        met: have >= req.min,
        progress: ratio(have, req.min),
        text: f.bestScore === null ? 'Inget resultat ännu' : `Bästa ${dec(have)} av ${dec(req.min)}`,
      };
    }
    case 'percentile': {
      const have = f.percentile ?? 0;
      return {
        met: f.percentile !== null && have >= req.min,
        progress: ratio(have, req.min),
        text: f.percentile === null ? 'HP-estimatet räcker inte ännu' : `Bättre än ${Math.floor(have)} % av ${req.min} %`,
      };
    }
  }
}

/** Streakbonus på XP för svar: ×1 dag 1–4, ×1,2 från dag 5, ×1,5 från dag 10, ×2 från dag 30. */
export const STREAK_STEPS: readonly { days: number; multiplier: number }[] = [
  { days: 30, multiplier: 2 },
  { days: 10, multiplier: 1.5 },
  { days: 5, multiplier: 1.2 },
];

export function streakMultiplier(streakDays: number): number {
  return STREAK_STEPS.find((s) => streakDays >= s.days)?.multiplier ?? 1;
}

/** Nästa steg i streakbonusen, null när högsta steget är nått. */
export function nextStreakStep(streakDays: number): { days: number; multiplier: number; daysLeft: number } | null {
  const next = [...STREAK_STEPS].reverse().find((s) => streakDays < s.days);
  return next ? { ...next, daysLeft: next.days - streakDays } : null;
}

/** Bonus till saldot för en XP-summa (bara saldot – inte nivå eller topplistor). */
export function streakBonus(xp: number, streakDays: number): number {
  return Math.round(xp * (streakMultiplier(streakDays) - 1));
}
