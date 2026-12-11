'use client';
import { useEffect, useState } from 'react';
import type { QuestionExplanation } from '@hpq/core';
import { getApi } from '@/lib/api';

let aiEnabled: Promise<boolean> | null = null;
/** Glöm svaret, t.ex. när en AI-nyckel sparas eller tas bort. */
export function resetAiEnabled() {
  aiEnabled = null;
}
/** Frågar servern (en gång tills något ändras) om AI-hjälp är aktiverad: serverns AI eller egen nyckel. */
export function useAiEnabled(): boolean {
  const [on, setOn] = useState(false);
  useEffect(() => {
    aiEnabled ??= Promise.all([getApi().health(), getApi().getAiKey().catch(() => null)]).then(([h, k]) => h.ai || !!k?.configured).catch(() => {
      aiEnabled = null;
      return false;
    });
    let alive = true;
    void aiEnabled.then((v) => alive && setOn(v));
    return () => {
      alive = false;
    };
  }, []);
  return on;
}

export function Explain({
  sessionId,
  questionId,
  onExplained,
}: {
  sessionId: string;
  questionId: string;
  /** Anropas när förklaringen hämtats (t.ex. så att den kan sparas). */
  onExplained?: () => void;
}) {
  const [state, setState] = useState<{ busy: boolean; data?: QuestionExplanation; error?: string }>({ busy: false });
  async function run() {
    setState({ busy: true });
    try {
      setState({ busy: false, data: await getApi().explainQuestion(sessionId, questionId) });
      onExplained?.();
    } catch (e) {
      setState({ busy: false, error: e instanceof Error ? e.message : 'Något gick fel' });
    }
  }
  const x = state.data?.explanation;
  if (x) return <ExplanationCard x={x} />;
  return (
    <div className="stack-sm">
      <button className="btn secondary" disabled={state.busy} onClick={run}>
        {state.busy ? 'Hämtar förklaring…' : '✨ Förklara'}
      </button>
      {state.error && <p className="small" role="alert" style={{ color: 'var(--c-danger)' }}>{state.error}</p>}
    </div>
  );
}

/** Visar en AI-förklaring (hämtad nu eller sparad tidigare). */
export function ExplanationCard({ x }: { x: QuestionExplanation['explanation'] }) {
  return (
    <div className="card stack-sm" aria-live="polite">
      <div className="bold">Förklaring (rätt svar: {x.correctOptionLabel})</div>
      <p style={{ margin: 0 }}>{x.summary}</p>
      {x.steps.length > 0 && (
        <ol style={{ margin: 0, paddingLeft: 20 }}>
          {x.steps.map((s, i) => <li key={i}>{s}</li>)}
        </ol>
      )}
      {x.whyOthersAreWrong.length > 0 && (
        <ul className="small" style={{ margin: 0, paddingLeft: 20 }}>
          {x.whyOthersAreWrong.map((w) => <li key={w.optionLabel}><b>{w.optionLabel}:</b> {w.reason}</li>)}
        </ul>
      )}
      {x.tip && <p className="small" style={{ margin: 0 }}>💡 {x.tip}</p>}
      <p className="xs muted" style={{ margin: 0 }}>AI-genererad förklaring. Facit är alltid det rätta svaret; AI:n kan formulera sig fel.</p>
    </div>
  );
}
