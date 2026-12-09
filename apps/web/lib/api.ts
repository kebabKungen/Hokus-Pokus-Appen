'use client';
import { AnswerOutbox, createApiClient, type Api, type KeyValueStore } from '@hpq/core';
import { supabase } from './supabase';

let api: Api | null = null;
export function getApi(): Api {
  if (!api) {
    api = createApiClient({
      baseUrl: '',
      getAccessToken: async () => (await supabase().auth.getSession()).data.session?.access_token ?? null,
    });
  }
  return api;
}

const localStore: KeyValueStore = {
  getItem: async (k) => (typeof localStorage === 'undefined' ? null : localStorage.getItem(k)),
  setItem: async (k, v) => localStorage.setItem(k, v),
  removeItem: async (k) => localStorage.removeItem(k),
};

let outbox: AnswerOutbox | null = null;
export function getOutbox(): AnswerOutbox {
  outbox ??= new AnswerOutbox(localStore);
  return outbox;
}

/** Skickar köade svar när nätet är tillbaka. */
export async function flushOutbox() {
  try {
    return await getOutbox().flush((events) => getApi().submitAnswers(events));
  } catch {
    return null;
  }
}
