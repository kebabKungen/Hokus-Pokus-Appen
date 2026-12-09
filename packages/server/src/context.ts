import type { DB } from '@hpq/database';

export interface ServerContext {
  db: DB;
  now: () => Date;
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
  return data.user.id;
}
