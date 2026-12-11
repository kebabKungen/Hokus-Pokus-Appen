import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { QuestionExplanation } from '@hpq/core';
import { Button, T } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';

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
  const c = useColors();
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
  if (!x) {
    return (
      <View style={{ gap: 6 }}>
        <Button variant="secondary" title={state.busy ? 'Hämtar förklaring…' : '✨ Förklara'} loading={state.busy} onPress={run} />
        {state.error ? <T size="sm" color={c.danger}>{state.error}</T> : null}
      </View>
    );
  }
  return <ExplanationCard x={x} />;
}

/** Visar en AI-förklaring (hämtad nu eller sparad tidigare). */
export function ExplanationCard({ x }: { x: QuestionExplanation['explanation'] }) {
  const c = useColors();
  return (
    <View style={{ gap: 6, padding: 12, borderRadius: 12, backgroundColor: c.surfaceMuted }} accessibilityLiveRegion="polite">
      <T bold>Förklaring (rätt svar: {x.correctOptionLabel})</T>
      <T>{x.summary}</T>
      {x.steps.map((s, i) => <T key={i}>{i + 1}. {s}</T>)}
      {x.whyOthersAreWrong.map((w) => <T key={w.optionLabel} size="sm">{w.optionLabel}: {w.reason}</T>)}
      {x.tip ? <T size="sm">💡 {x.tip}</T> : null}
      <T size="sm" muted>AI-genererad förklaring. Facit är alltid det rätta svaret; AI:n kan formulera sig fel.</T>
    </View>
  );
}
