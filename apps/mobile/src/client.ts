import 'react-native-url-polyfill/auto';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AnswerOutbox, createApiClient, type Api, type KeyValueStore } from '@hpq/core';
import { createPublicClient, type DB } from '@hpq/database';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY ?? '';
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? '';
export const configured = !!(SUPABASE_URL && SUPABASE_ANON_KEY && API_URL);

let sb: DB | null = null;
export function supabase(): DB {
  sb ??= createPublicClient(SUPABASE_URL || 'http://localhost', SUPABASE_ANON_KEY || 'saknas', AsyncStorage);
  return sb;
}

let api: Api | null = null;
export function getApi(): Api {
  api ??= createApiClient({
    baseUrl: API_URL,
    getAccessToken: async () => (await supabase().auth.getSession()).data.session?.access_token ?? null,
  });
  return api;
}

const store: KeyValueStore = {
  getItem: (k) => AsyncStorage.getItem(k),
  setItem: (k, v) => AsyncStorage.setItem(k, v),
  removeItem: (k) => AsyncStorage.removeItem(k),
};
export const outbox = new AnswerOutbox(store);
export const flushOutbox = () => outbox.flush((ev) => getApi().submitAnswers(ev)).catch(() => null);
export { store };
