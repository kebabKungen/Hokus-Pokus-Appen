import { AIClient } from '@hpq/ai';
import { AnthropicProvider } from '@hpq/ai/anthropic';
import { createUserProvider } from '@hpq/ai/providers';
import { createAdminClient } from '@hpq/database';
import { handleApi, parseAllowedEmails, type ServerContext } from '@hpq/server';
import { parseProjectUsage } from '@hpq/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Samma region som databasen (Supabase eu-central-1 = Frankfurt) ger kortast svarstider.
export const preferredRegion = ['fra1'];
// AI-uppgifter skapas med användarens nyckel och kan ta upp till ett par minuter.
export const maxDuration = 300;

let ctx: ServerContext | null = null;
function context(): ServerContext {
  if (!ctx) {
    const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('SUPABASE_URL och SUPABASE_SERVICE_ROLE_KEY måste vara satta');
    ctx = {
      db: createAdminClient(url, key),
      now: () => new Date(),
      allowedEmails: parseAllowedEmails(process.env.ALLOWED_EMAILS),
      // Adminkonton (issue #15). Sätts bara i Vercel, aldrig i repot.
      adminEmails: parseAllowedEmails(process.env.ADMIN_EMAILS),
      ...aiConfig(),
      // Egna AI-nycklar krypteras med en hemlighet som bara finns i serverns miljö.
      userKeySecret: process.env.USER_KEY_ENCRYPTION_SECRET || undefined,
      userAiProvider: createUserProvider,
      // Projektets totala tokenförbrukning (issue #16); uppdateras i Vercel vid varje driftsättning.
      projectUsage: parseProjectUsage(process.env.PROJECT_TOKENS, process.env.PROJECT_TOKENS_UPDATED_AT),
    };
  }
  return ctx;
}

/** AI aktiveras bara när ANTHROPIC_API_KEY finns (endast i serverns miljö). */
function aiConfig(): Pick<ServerContext, 'ai' | 'aiMonthlyBudgetUsd'> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey || process.env.AI_ENABLED === 'false') return {};
  const budget = Number(process.env.AI_MONTHLY_BUDGET_USD ?? '5');
  return {
    ai: new AIClient(new AnthropicProvider({ apiKey, model: process.env.AI_MODEL || undefined }), {
      rateLimitPerMinute: 10,
      maxRetries: 1,
      log: (e) => console.info('[ai]', JSON.stringify(e)),
    }),
    aiMonthlyBudgetUsd: Number.isFinite(budget) && budget >= 0 ? budget : 5,
  };
}

async function handle(req: Request, { params }: { params: Promise<{ path: string[] }> }) {
  const { path } = await params;
  // Personligt bruk: i produktion måste det finnas en lista över tillåtna konton.
  if (process.env.NODE_ENV === 'production' && !parseAllowedEmails(process.env.ALLOWED_EMAILS) && path.join('/') !== 'health') {
    return Response.json({ error: 'Servern saknar ALLOWED_EMAILS (se README)' }, { status: 503 });
  }
  let body: unknown;
  if (req.method !== 'GET' && req.method !== 'DELETE') {
    const text = await req.text();
    if (text.length > 512_000) return Response.json({ error: 'För stor förfrågan' }, { status: 413 });
    try {
      body = text ? JSON.parse(text) : {};
    } catch {
      return Response.json({ error: 'Ogiltig JSON' }, { status: 400 });
    }
  }
  const res = await handleApi(context(), {
    method: req.method,
    path: '/' + path.join('/'),
    authorization: req.headers.get('authorization'),
    body,
  });
  return Response.json(res.body, { status: res.status, headers: { 'Cache-Control': 'no-store' } });
}

export const GET = handle;
export const POST = handle;
export const PATCH = handle;
export const PUT = handle;
export const DELETE = handle;
export function OPTIONS() {
  return new Response(null, { status: 204 });
}
