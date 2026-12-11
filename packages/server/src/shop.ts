import { z } from 'zod';
import {
  checkRequirement,
  COSMETIC_SLOTS,
  nextStreakStep,
  SHOP_ITEMS,
  SHOP_SLOTS,
  shopItem,
  streakMultiplier,
  type ShopFacts,
  type ShopSlot,
} from '@hpq/gamification';
import { SECTION_CODES, type Cosmetics, type SectionCode } from '@hpq/types';
import type { ShopData } from '@hpq/core';
import { fetchAll, HttpError, type ServerContext } from './context';
import { latestEstimateRow, rowSections, rowToSummary } from './estimates';
import { loadStreakView, todayKey } from './progress';
import { populationStats } from './views';

/** Butiken (issue #11). Saldo = intjänad XP + streakbonus − köp. Nivå och topplistor påverkas inte. */

export const buyItemSchema = z.object({ code: z.string().min(1).max(40) });
export const equipItemSchema = z.object({
  slot: z.enum(SHOP_SLOTS as [ShopSlot, ...ShopSlot[]]),
  code: z.string().min(1).max(40).nullable(),
});

/** Bara kända koder på rätt plats sparas eller visas. */
export function cleanCosmetics(raw: unknown): Cosmetics {
  const c = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out: Cosmetics = {};
  for (const slot of COSMETIC_SLOTS) {
    const code = c[slot];
    if (typeof code === 'string' && shopItem(code)?.slot === slot) out[slot] = code;
  }
  return out;
}

export async function ownedItems(ctx: ServerContext, userId: string): Promise<string[]> {
  const { data, error } = await ctx.db.from('user_items').select('item_code').eq('user_id', userId);
  if (error) throw new HttpError(500, 'Kunde inte läsa köpta föremål');
  return (data ?? []).map((r) => r.item_code);
}

/** Om ett tema-förval kräver köp och inte ägs. */
export async function assertThemeAllowed(ctx: ServerContext, userId: string, presetId: string | null | undefined): Promise<void> {
  if (!presetId) return;
  const item = SHOP_ITEMS.find((i) => i.slot === 'theme' && i.visual.presetId === presetId);
  if (!item) return;
  if (!(await ownedItems(ctx, userId)).includes(item.code)) throw new HttpError(403, `Temat ${item.name} köps i butiken`);
}

export async function ownsOrDefault(ctx: ServerContext, userId: string, code: string): Promise<boolean> {
  const item = shopItem(code);
  if (!item) return false;
  if (item.isDefault) return true;
  return (await ownedItems(ctx, userId)).includes(code);
}

async function walletSums(ctx: ServerContext, userId: string): Promise<{ bonus: number; spent: number }> {
  const rows = await fetchAll((from, to) => ctx.db.from('wallet_entries').select('amount, kind').eq('user_id', userId).range(from, to));
  let bonus = 0;
  let spent = 0;
  for (const r of rows) {
    if (r.kind === 'streak_bonus') bonus += r.amount;
    else spent -= r.amount;
  }
  return { bonus, spent };
}

async function shopFacts(ctx: ServerContext, userId: string, earnedXp: number, longestStreak: number): Promise<ShopFacts> {
  const [stats, estimates, official, row] = await Promise.all([
    fetchAll((from, to) => ctx.db.from('user_statistics').select('section, answers, correct').eq('user_id', userId).range(from, to)),
    ctx.db
      .from('score_estimates')
      .select('total')
      .eq('user_id', userId)
      .eq('sufficient', true)
      .order('total', { ascending: false })
      .limit(1),
    ctx.db.from('official_results').select('normed_total').eq('user_id', userId),
    // Bara läsning: butiken räknar aldrig om estimatet (det görs när man svarar).
    latestEstimateRow(ctx, userId),
  ]);
  const est = row ? rowSections(row) : null;
  const sections = Object.fromEntries(
    SECTION_CODES.map((s) => {
      const rows = stats.filter((r) => r.section === s);
      return [
        s,
        {
          answers: rows.reduce((a, r) => a + r.answers, 0),
          correct: rows.reduce((a, r) => a + r.correct, 0),
          expectedAccuracy: est?.[s]?.expectedAccuracy ?? null,
        },
      ];
    }),
  ) as ShopFacts['sections'];
  const scores = [
    ...(estimates.data ?? []).map((e) => Number(e.total)),
    ...(official.data ?? []).filter((o) => o.normed_total !== null).map((o) => Number(o.normed_total)),
  ];
  const summary = row ? rowToSummary(row, null) : null;
  let percentile: number | null = null;
  if (summary?.sufficient) {
    const pop = await populationStats(ctx, summary);
    const v = pop?.verbal?.percentile;
    const q = pop?.quant?.percentile;
    // Topp 1 % kräver båda delarna: den lägsta percentilen räknas.
    if (typeof v === 'number' && typeof q === 'number') percentile = Math.min(v, q);
  }
  return {
    totalAnswers: SECTION_CODES.reduce((a, s) => a + sections[s as SectionCode].answers, 0),
    earnedXp,
    longestStreak,
    fullExams: (official.data ?? []).length,
    bestScore: scores.length ? Math.max(...scores) : null,
    percentile,
    sections,
  };
}

export async function getShop(ctx: ServerContext, userId: string): Promise<ShopData> {
  const { data: profile, error } = await ctx.db
    .from('profiles')
    .select('xp_total, cosmetics, appearance, timezone')
    .eq('id', userId)
    .single();
  if (error || !profile) throw new HttpError(404, 'Profilen hittades inte');
  const today = todayKey(ctx, profile.timezone);
  const [streak, owned, wallet] = await Promise.all([loadStreakView(ctx, userId, today), ownedItems(ctx, userId), walletSums(ctx, userId)]);
  const facts = await shopFacts(ctx, userId, profile.xp_total, streak.longest);
  const cosmetics = cleanCosmetics(profile.cosmetics);
  const preset = (profile.appearance as { preset?: string } | null)?.preset ?? null;
  const ownedSet = new Set(owned);
  const items = SHOP_ITEMS.map((i) => {
    const req = checkRequirement(i.requirement, facts);
    const isOwned = !!i.isDefault || ownedSet.has(i.code);
    const equipped =
      i.slot === 'theme'
        ? preset === i.visual.presetId
        : i.isDefault
          ? !cosmetics[i.slot as keyof Cosmetics]
          : cosmetics[i.slot as keyof Cosmetics] === i.code;
    return {
      code: i.code,
      slot: i.slot,
      name: i.name,
      description: i.description,
      price: i.price,
      rare: !!i.rare,
      isDefault: !!i.isDefault,
      visual: i.visual,
      owned: isOwned,
      equipped,
      unlocked: req.met,
      requirementText: req.text,
      progress: req.progress,
    };
  });
  return {
    balance: profile.xp_total + wallet.bonus - wallet.spent,
    earned: profile.xp_total,
    bonus: wallet.bonus,
    spent: wallet.spent,
    streak: { days: streak.current, multiplier: streakMultiplier(streak.current), next: nextStreakStep(streak.current) },
    cosmetics,
    themePreset: preset,
    items,
  };
}

export async function buyItem(ctx: ServerContext, userId: string, code: string): Promise<ShopData> {
  const item = shopItem(code);
  if (!item) throw new HttpError(404, 'Okänt föremål');
  if (item.isDefault) throw new HttpError(409, 'Det här är gratis och redan ditt');
  if (item.requirement) {
    const shop = await getShop(ctx, userId);
    const view = shop.items.find((i) => i.code === code)!;
    if (!view.unlocked) throw new HttpError(403, `Inte upplåst ännu: ${view.requirementText}`);
  }
  const { data: profile } = await ctx.db.from('profiles').select('timezone').eq('id', userId).single();
  const { error } = await ctx.db.rpc('purchase_item', {
    p_user: userId,
    p_code: code,
    p_price: item.price,
    p_date: todayKey(ctx, profile?.timezone ?? 'Europe/Stockholm'),
  });
  if (error) {
    if (error.code === 'P0001') throw new HttpError(409, 'Saldot räcker inte');
    if (error.code === '23505') throw new HttpError(409, 'Du har redan det här');
    throw new HttpError(500, 'Köpet misslyckades');
  }
  return getShop(ctx, userId);
}

export async function equipItem(ctx: ServerContext, userId: string, slot: ShopSlot, code: string | null): Promise<ShopData> {
  if (code !== null) {
    const item = shopItem(code);
    if (!item || item.slot !== slot) throw new HttpError(400, 'Föremålet passar inte här');
    if (!(await ownsOrDefault(ctx, userId, code))) throw new HttpError(403, 'Du äger inte det här ännu');
  }
  if (slot === 'theme') {
    const appearance = code ? { preset: shopItem(code)!.visual.presetId! } : null;
    const { error } = await ctx.db.from('profiles').update({ appearance }).eq('id', userId);
    if (error) throw new HttpError(500, 'Kunde inte byta tema');
    return getShop(ctx, userId);
  }
  const { data, error } = await ctx.db.from('profiles').select('cosmetics').eq('id', userId).single();
  if (error || !data) throw new HttpError(404, 'Profilen hittades inte');
  const next = cleanCosmetics(data.cosmetics);
  const item = shopItem(code);
  if (code === null || item?.isDefault) delete next[slot as keyof Cosmetics];
  else next[slot as keyof Cosmetics] = code;
  const { error: upErr } = await ctx.db
    .from('profiles')
    .update({ cosmetics: { ...next } as Record<string, string> })
    .eq('id', userId);
  if (upErr) throw new HttpError(500, 'Kunde inte spara');
  return getShop(ctx, userId);
}
