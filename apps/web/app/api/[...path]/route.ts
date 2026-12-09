import { createAdminClient } from '@hpq/database';
import { handleApi, parseAllowedEmails, type ServerContext } from '@hpq/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
// Stockholm – samma region som databasen bör ligga i (kortare svarstider).
export const preferredRegion = ['arn1'];
export const maxDuration = 30;

let ctx: ServerContext | null = null;
function context(): ServerContext {
  if (!ctx) {
    const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('SUPABASE_URL och SUPABASE_SERVICE_ROLE_KEY måste vara satta');
    ctx = { db: createAdminClient(url, key), now: () => new Date(), allowedEmails: parseAllowedEmails(process.env.ALLOWED_EMAILS) };
  }
  return ctx;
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
export const DELETE = handle;
export function OPTIONS() {
  return new Response(null, { status: 204 });
}
