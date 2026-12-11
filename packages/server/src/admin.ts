import { z } from 'zod';
import type { AdminAddResult, AdminResetResult, AdminUser, AdminUsersData } from '@hpq/core';
import { HttpError, isAdminEmail, isAllowedEmail, type ServerContext } from './context';

/** Issue #15: adminpanel – ge åtkomst, återställ lösenord och ta bort åtkomst. */

const UPPER = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const LOWER = 'abcdefghijkmnopqrstuvwxyz';
const DIGITS = '23456789';
const SYMBOLS = '!#%*+-=?@_';
/** Utan tecken som lätt förväxlas (0/O, 1/l/I) och utan citattecken och mellanslag. */
export const PASSWORD_ALPHABET = UPPER + LOWER + DIGITS + SYMBOLS;
export const PASSWORD_LENGTH = 20;

/** Ett jämnt fördelat index i [0, n) ur en kryptografisk slumpkälla (rejection sampling). */
function randomIndex(n: number): number {
  const limit = 256 - (256 % n);
  const buf = new Uint8Array(1);
  for (;;) {
    globalThis.crypto.getRandomValues(buf);
    if (buf[0]! < limit) return buf[0]! % n;
  }
}

/**
 * Starkt slumpat lösenord: 20 tecken ur 67 (≈ 121 bitar) med minst en versal,
 * gemen, siffra och symbol. Lösenord som saknar en teckenklass slumpas om, så
 * fördelningen är jämn bland de godkända.
 */
export function generatePassword(length = PASSWORD_LENGTH): string {
  if (length < 8) throw new Error('För kort lösenord');
  for (;;) {
    let pw = '';
    for (let i = 0; i < length; i++) pw += PASSWORD_ALPHABET[randomIndex(PASSWORD_ALPHABET.length)];
    if ([UPPER, LOWER, DIGITS, SYMBOLS].every((set) => [...pw].some((ch) => set.includes(ch)))) return pw;
  }
}

export const adminAddSchema = z.object({
  email: z.string().trim().toLowerCase().max(254, 'För lång e-postadress').pipe(z.email('Ogiltig e-postadress')),
});

interface AuthUser {
  id: string;
  email?: string;
  created_at: string;
  last_sign_in_at?: string | null;
}

/** Alla konton i Supabase Auth, en sida i taget. */
async function listAuthUsers(ctx: ServerContext): Promise<AuthUser[]> {
  const out: AuthUser[] = [];
  for (let page = 1; ; page++) {
    const { data, error } = await ctx.db.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new HttpError(500, error.message);
    out.push(...(data.users as AuthUser[]));
    if (data.users.length < 1000) return out;
  }
}

async function findAuthUser(ctx: ServerContext, email: string): Promise<AuthUser | undefined> {
  return (await listAuthUsers(ctx)).find((u) => u.email?.toLowerCase() === email);
}

async function emailOf(ctx: ServerContext, userId: string): Promise<string | undefined> {
  const { data, error } = await ctx.db.auth.admin.getUserById(userId);
  if (error || !data.user) throw new HttpError(401, 'Ogiltig inloggning');
  return data.user.email?.toLowerCase();
}

/** Kastar 403 om användaren inte är admin. Returnerar adminens e-postadress. */
export async function requireAdmin(ctx: ServerContext, userId: string): Promise<string> {
  const email = await emailOf(ctx, userId);
  if (!email || !isAdminEmail(ctx, email)) throw new HttpError(403, 'Bara admin har tillgång till adminpanelen');
  return email;
}

export async function adminStatus(ctx: ServerContext, userId: string): Promise<{ isAdmin: boolean }> {
  return { isAdmin: isAdminEmail(ctx, await emailOf(ctx, userId)) };
}

/** Tolkar e-postadressen ur sökvägen. */
function emailParam(raw: string): string {
  let email: string;
  try {
    email = decodeURIComponent(raw).trim().toLowerCase();
  } catch {
    throw new HttpError(400, 'Ogiltig e-postadress');
  }
  if (!adminAddSchema.safeParse({ email }).success) throw new HttpError(400, 'Ogiltig e-postadress');
  return email;
}

function toView(
  ctx: ServerContext,
  email: string,
  source: AdminUser['source'],
  addedAt: string | null,
  users: Map<string, AuthUser>,
): AdminUser {
  const u = users.get(email);
  return {
    email,
    source,
    isAdmin: isAdminEmail(ctx, email),
    accountExists: !!u,
    createdAt: u?.created_at ?? null,
    lastSignInAt: u?.last_sign_in_at ?? null,
    addedAt,
  };
}

export async function adminListUsers(ctx: ServerContext, userId: string): Promise<AdminUsersData> {
  await requireAdmin(ctx, userId);
  const { data, error } = await ctx.db.from('allowed_emails').select('email, created_at').order('created_at', { ascending: false });
  if (error) throw new HttpError(500, error.message);
  const users = new Map((await listAuthUsers(ctx)).filter((u) => u.email).map((u) => [u.email!.toLowerCase(), u]));
  const seen = new Set<string>();
  const out: AdminUser[] = [];
  // Admin och ALLOWED_EMAILS först: de styrs i Vercel och kan inte tas bort här.
  for (const email of [...(ctx.adminEmails ?? []), ...(ctx.allowedEmails ?? [])]) {
    if (seen.has(email)) continue;
    seen.add(email);
    out.push(toView(ctx, email, 'env', null, users));
  }
  for (const r of data ?? []) {
    if (seen.has(r.email)) continue;
    seen.add(r.email);
    out.push(toView(ctx, r.email, 'app', r.created_at, users));
  }
  return { users: out };
}

/** Sant om adressen redan har åtkomst via miljön (ALLOWED_EMAILS eller ADMIN_EMAILS). */
function inEnv(ctx: ServerContext, email: string): boolean {
  return isAdminEmail(ctx, email) || (!!ctx.allowedEmails && isAllowedEmail(ctx.allowedEmails, email));
}

/**
 * Ger en adress åtkomst. Finns inget konto skapas det, bekräftat och med ett
 * slumpat lösenord som returneras en gång. Finns kontot redan (t.ex. efter att
 * åtkomsten tagits bort) läggs bara åtkomsten tillbaka.
 */
export async function adminAddUser(ctx: ServerContext, userId: string, input: z.infer<typeof adminAddSchema>): Promise<AdminAddResult> {
  await requireAdmin(ctx, userId);
  const email = input.email;
  if (inEnv(ctx, email)) throw new HttpError(409, 'Adressen har redan åtkomst via inställningarna i Vercel');
  const { data: existing } = await ctx.db.from('allowed_emails').select('email').eq('email', email).maybeSingle();
  if (existing) throw new HttpError(409, 'Adressen har redan åtkomst');

  let password: string | null = null;
  let account = await findAuthUser(ctx, email);
  if (!account) {
    password = generatePassword();
    const { data, error } = await ctx.db.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new HttpError(500, `Kontot kunde inte skapas: ${error?.message ?? 'okänt fel'}`);
    account = data.user as AuthUser;
  }
  const { data: row, error } = await ctx.db.from('allowed_emails').insert({ email, added_by: userId }).select('created_at').single();
  if (error) throw new HttpError(500, error.message);
  return {
    user: toView(ctx, email, 'app', row.created_at, new Map([[email, account]])),
    password,
  };
}

/** Sätter ett nytt slumpat lösenord och returnerar det en gång. */
export async function adminResetPassword(ctx: ServerContext, userId: string, rawEmail: string): Promise<AdminResetResult> {
  const adminEmail = await requireAdmin(ctx, userId);
  const email = emailParam(rawEmail);
  if (email === adminEmail) throw new HttpError(400, 'Byt ditt eget lösenord under Inställningar');
  const { data: listed } = await ctx.db.from('allowed_emails').select('email').eq('email', email).maybeSingle();
  if (!listed && !inEnv(ctx, email)) throw new HttpError(404, 'Adressen har ingen åtkomst');
  const account = await findAuthUser(ctx, email);
  if (!account) throw new HttpError(404, 'Det finns inget konto med den adressen');
  const password = generatePassword();
  const { error } = await ctx.db.auth.admin.updateUserById(account.id, { password });
  if (error) throw new HttpError(500, `Lösenordet kunde inte bytas: ${error.message}`);
  return { email, password };
}

/** Tar bort åtkomsten. Kontot och all data finns kvar; åtkomsten kan läggas tillbaka. */
export async function adminRemoveAccess(ctx: ServerContext, userId: string, rawEmail: string): Promise<{ ok: true }> {
  await requireAdmin(ctx, userId);
  const email = emailParam(rawEmail);
  if (isAdminEmail(ctx, email)) throw new HttpError(400, 'Admin kan inte tas bort');
  if (inEnv(ctx, email)) throw new HttpError(400, 'Adressen styrs av ALLOWED_EMAILS i Vercel och kan inte tas bort här');
  const { data, error } = await ctx.db.from('allowed_emails').delete().eq('email', email).select('email');
  if (error) throw new HttpError(500, error.message);
  if (!data?.length) throw new HttpError(404, 'Adressen har ingen åtkomst');
  return { ok: true };
}
