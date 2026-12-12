/**
 * Vattenförbrukning (issue #16): en gemensam vattenpöl längst ner på varje sida som växer
 * med projektets totala tokenförbrukning. Siffran sätts i serverns miljö (PROJECT_TOKENS)
 * och uppdateras vid varje driftsättning.
 */
export interface ProjectUsage {
  /** Totalt antal tokens som gått åt i projektet, eller null om siffran inte är satt. */
  tokens: number | null;
  /** Datum (ÅÅÅÅ-MM-DD) då siffran senast uppdaterades. */
  updatedAt: string | null;
}

/** Pölens höjd: minst 24 px, sedan 1 px per miljon tokens, högst 4 000 px. */
export const PUDDLE_MIN_PX = 24;
export const PUDDLE_PX_PER_MILLION = 1;
export const PUDDLE_MAX_PX = 4000;

export function puddleHeight(tokens: number): number {
  if (!Number.isFinite(tokens) || tokens <= 0) return PUDDLE_MIN_PX;
  return Math.round(Math.min(PUDDLE_MAX_PX, PUDDLE_MIN_PX + (tokens / 1_000_000) * PUDDLE_PX_PER_MILLION));
}

const nf = (digits: number) => new Intl.NumberFormat('sv-SE', { maximumFractionDigits: digits, minimumFractionDigits: 0 });

/** "455 miljoner tokens", "1 miljard tokens", "1,2 miljarder tokens", "12 300 tokens". */
export function formatTokens(tokens: number): string {
  const unit = (value: string, one: string, many: string) => `${value} ${value === '1' ? one : many} tokens`;
  if (tokens >= 999_500_000) return unit(nf(1).format(tokens / 1e9), 'miljard', 'miljarder');
  if (tokens >= 1e6) return unit(nf(tokens >= 1e8 ? 0 : 1).format(tokens / 1e6), 'miljon', 'miljoner');
  return `${nf(0).format(tokens)} tokens`;
}

/** Läser PROJECT_TOKENS och PROJECT_TOKENS_UPDATED_AT. Ogiltiga värden ger null (ingen pöl visas). */
export function parseProjectUsage(rawTokens: string | undefined, rawUpdatedAt?: string): ProjectUsage {
  const t = (rawTokens ?? '').replace(/[\s_]/g, '');
  const tokens = /^\d{1,15}$/.test(t) ? Number(t) : null;
  const d = (rawUpdatedAt ?? '').trim();
  const updatedAt = /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) ? d : null;
  return { tokens, updatedAt: tokens === null ? null : updatedAt };
}

const MONTHS = ['jan', 'feb', 'mars', 'apr', 'maj', 'juni', 'juli', 'aug', 'sep', 'okt', 'nov', 'dec'];
/** "2026-12-12" → "12 dec 2026" (utan Intl, så att det blir lika i webben och i mobilen). */
export function formatUsageDate(d: string): string {
  const [y, m, day] = d.split('-').map(Number);
  return `${day} ${MONTHS[(m ?? 1) - 1]} ${y}`;
}
