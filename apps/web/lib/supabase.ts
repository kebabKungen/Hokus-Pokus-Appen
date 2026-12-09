'use client';
import { createPublicClient, type DB } from '@hpq/database';

let client: DB | null = null;
export function supabase(): DB {
  if (!client) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!url || !key) throw new Error('NEXT_PUBLIC_SUPABASE_URL och NEXT_PUBLIC_SUPABASE_ANON_KEY saknas');
    client = createPublicClient(url, key);
  }
  return client;
}
