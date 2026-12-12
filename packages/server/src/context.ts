import type { AIClient, KeyedAIProvider } from '@hpq/ai';
import type { AiProviderId, ProjectUsage } from '@hpq/types';
import type { DB } from '@hpq/database';

export interface ServerContext {
  db: DB;
  now: () => Date;
  /**
   * E-postadresser som får använda API:t (gemener). Appen är för personligt
   * bruk: andra konton nekas även om de lyckas registrera sig. Saknas listan
   * släpps alla inloggade in (endast för lokal utveckling och tester).
   */
  allowedEmails?: string[];
  /** Adminkonton (gemener, ADMIN_EMAILS). Admin har alltid åtkomst och når adminpanelen (issue #15). */
  adminEmails?: string[];
  /** AI-klient (budget, kvoter). Saknas den är AI-funktionerna avstängda. */
  ai?: AIClient;
  /** Månadsbudget för AI i USD (summeras från ai_evaluations). */
  aiMonthlyBudgetUsd?: number;
  /** Hemlighet (32 byte base64) som krypterar användarnas egna AI-nycklar. */
  userKeySecret?: string;
  /** Skapar en AI-leverantör med användarens egen nyckel. Saknas den kan egna nycklar inte användas. */
  userAiProvider?: (provider: AiProviderId, apiKey: string, model: string) => KeyedAIProvider;
  /** Projektets totala tokenförbrukning (PROJECT_TOKENS), visas som en vattenpöl (issue #16). */
  projectUsage?: ProjectUsage;
}

/** Exakt adress, eller hel domän om posten börjar med "@" (t.ex. "@example.com"). */
export function isAllowedEmail(allowed: string[], email: string | undefined | null): boolean {
  const e = (email ?? '').toLowerCase();
  if (!e.includes('@')) return false;
  return allowed.some((a) => (a.startsWith('@') ? e.endsWith(a) : e === a));
}

/** Tolkar ALLOWED_EMAILS ("a@x.se, b@y.se") till en lista i gemener. */
export function parseAllowedEmails(value: string | undefined | null): string[] | undefined {
  const list = (value ?? '')
    .split(/[,;\s]+/)
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  return list.length ? list : undefined;
}

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'HttpError';
  }
}

export function assertOk<T>(res: { data: T; error: { message: string } | null }, what: string): NonNullable<T> {
  if (res.error) throw new HttpError(500, `${what}: ${res.error.message}`);
  if (res.data === null || res.data === undefined) throw new HttpError(404, `${what} hittades inte`);
  return res.data as NonNullable<T>;
}

/** Hämtar alla rader i omgångar (PostgREST begränsar antal rader per svar). */
export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await page(from, from + pageSize - 1);
    if (error) throw new HttpError(500, error.message);
    out.push(...(data ?? []));
    if (!data || data.length < pageSize) return out;
  }
}

/** Verifierar en Supabase-JWT och returnerar användarens ID. */
export async function authenticate(ctx: ServerContext, authorization: string | null | undefined): Promise<string> {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : null;
  if (!token) throw new HttpError(401, 'Inte inloggad');
  const { data, error } = await ctx.db.auth.getUser(token);
  if (error || !data.user) throw new HttpError(401, 'Ogiltig eller utgången inloggning');
  if (ctx.allowedEmails && !(await hasAccess(ctx, data.user.email))) {
    throw new HttpError(403, 'Det här kontot har inte behörighet till appen');
  }
  return data.user.id;
}

/** Sant om adressen är admin (ADMIN_EMAILS). */
export function isAdminEmail(ctx: ServerContext, email: string | undefined | null): boolean {
  return !!ctx.adminEmails && isAllowedEmail(ctx.adminEmails, email);
}

/**
 * Åtkomst: adressen finns i ALLOWED_EMAILS, är admin eller har lagts till av admin
 * (tabellen allowed_emails). Tabellen slås bara upp när miljön inte räcker.
 */
export async function hasAccess(ctx: ServerContext, email: string | undefined | null): Promise<boolean> {
  if (!ctx.allowedEmails) return true;
  if (isAllowedEmail(ctx.allowedEmails, email) || isAdminEmail(ctx, email)) return true;
  const e = (email ?? '').toLowerCase();
  if (!e.includes('@')) return false;
  const { data, error } = await ctx.db.from('allowed_emails').select('email').eq('email', e).maybeSingle();
  if (error) throw new HttpError(500, error.message);
  return !!data;
}
