import { router } from 'expo-router';
import { useState } from 'react';
import { uuid } from '@hpq/core';
import type { CreateSessionInput } from '@hpq/types';
import { getApi } from './client';

export function useStartSession() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start(input: CreateSessionInput) {
    setBusy(true);
    setError(null);
    try {
      const s = await getApi().createSession({ clientSessionId: uuid(), ...input });
      router.push(s.state === 'completed' ? `/resultat/${s.id}` : `/pass/${s.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunde inte starta');
    } finally {
      setBusy(false);
    }
  }
  return { start, busy, error };
}
