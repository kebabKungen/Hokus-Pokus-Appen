import { execSync } from 'node:child_process';

/** Läser anslutningsuppgifter till den lokala Supabase-stacken (supabase start). */
export function localEnv() {
  if (process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY && process.env.SUPABASE_SERVICE_ROLE_KEY && process.env.DB_URL) {
    return {
      apiUrl: process.env.SUPABASE_URL,
      anonKey: process.env.SUPABASE_ANON_KEY,
      serviceKey: process.env.SUPABASE_SERVICE_ROLE_KEY,
      dbUrl: process.env.DB_URL,
    };
  }
  const out = execSync('npx supabase status -o json', { cwd: new URL('../..', import.meta.url).pathname, encoding: 'utf8' });
  const json = JSON.parse(out.slice(out.indexOf('{'))) as Record<string, string>;
  return {
    apiUrl: json.API_URL!,
    anonKey: json.ANON_KEY!,
    serviceKey: json.SERVICE_ROLE_KEY!,
    dbUrl: json.DB_URL!,
  };
}
