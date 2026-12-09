import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from './generated';

export type { Database, Json } from './generated';
export type DB = SupabaseClient<Database>;
export type Tables<T extends keyof Database['public']['Tables']> = Database['public']['Tables'][T]['Row'];

/**
 * Serverklient med service_role – kringgår RLS. FÅR ENDAST användas på servern
 * (Next.js API-routes, importverktyget). Nyckeln får aldrig nå klienten.
 */
export function createAdminClient(url: string, serviceRoleKey: string): DB {
  if (typeof window !== 'undefined') throw new Error('Adminklienten får inte användas i webbläsaren');
  return createClient<Database>(url, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Klient för webb/mobil med publik (anon) nyckel. RLS gäller. */
export function createPublicClient(
  url: string,
  anonKey: string,
  storage?: { getItem(k: string): Promise<string | null> | string | null; setItem(k: string, v: string): Promise<void> | void; removeItem(k: string): Promise<void> | void },
): DB {
  return createClient<Database>(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: typeof window !== 'undefined', storage },
  });
}
