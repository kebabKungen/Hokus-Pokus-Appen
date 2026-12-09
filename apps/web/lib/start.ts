'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { CreateSessionInput } from '@hpq/types';
import { getApi } from './api';

export function useStartSession() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function start(input: CreateSessionInput) {
    setBusy(true);
    setError(null);
    try {
      const s = await getApi().createSession(input);
      router.push(s.state === 'completed' ? `/pass/${s.id}/resultat` : `/pass/${s.id}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Kunde inte starta passet');
      setBusy(false);
    }
  }
  return { start, busy, error };
}
