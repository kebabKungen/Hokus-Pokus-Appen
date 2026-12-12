'use client';
import { useEffect, useState } from 'react';
import { formatTokens, formatUsageDate, puddleHeight, type ProjectUsage } from '@hpq/types';
import { getApi } from '@/lib/api';

// Hämtas en gång per sidladdning och delas mellan sidorna.
let usage: Promise<ProjectUsage | null> | null = null;
function loadUsage() {
  usage ??= getApi()
    .getProjectUsage()
    .catch(() => {
      usage = null;
      return null;
    });
  return usage;
}

/** Vattenförbrukning (issue #16): en gemensam pöl längst ner som växer med projektets tokenförbrukning. */
export function WaterPuddle() {
  const [u, setU] = useState<ProjectUsage | null>(null);
  useEffect(() => {
    let alive = true;
    void loadUsage().then((v) => alive && setU(v));
    return () => {
      alive = false;
    };
  }, []);
  if (!u || u.tokens === null) return null;
  const height = puddleHeight(u.tokens);
  return (
    <section className="puddle" aria-label="Projektets vattenförbrukning" data-testid="water-puddle">
      <p className="xs muted puddle-caption">
        💧 Projektets förbrukning: <b>{formatTokens(u.tokens)}</b>
        {u.updatedAt ? ` · uppdaterad ${formatUsageDate(u.updatedAt)}` : ''}
      </p>
      <div className="puddle-water" style={{ height }} data-testid="water-puddle-water">
        <svg className="puddle-wave" viewBox="0 0 240 16" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 8 Q 30 0 60 8 T 120 8 T 180 8 T 240 8 V 16 H 0 Z" />
        </svg>
      </div>
    </section>
  );
}
