import { useState } from 'react';
import { View } from 'react-native';
import { Button, Row, T } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';

/** Spara-knapp för en fråga i genomgången (issue #14). */
export function SaveQuestion({
  sessionId,
  questionId,
  saved,
  withExplanation,
  explained,
  onChange,
}: {
  sessionId: string;
  questionId: string;
  saved: boolean;
  /** Den sparade frågan har redan en förklaring. */
  withExplanation: boolean;
  /** En förklaring har hämtats och kan sparas med. */
  explained: boolean;
  onChange: (saved: boolean, withExplanation: boolean) => void;
}) {
  const c = useColors();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Något gick fel');
    } finally {
      setBusy(false);
    }
  }
  const save = () =>
    run(async () => {
      const item = await getApi().saveQuestion({ sessionId, questionId, withExplanation: explained });
      onChange(true, item.explanation !== null);
    });
  const remove = () =>
    run(async () => {
      await getApi().removeSaved(questionId);
      onChange(false, false);
    });

  return (
    <View style={{ gap: 6 }}>
      {saved ? (
        <Row style={{ flexWrap: 'wrap' }}>
          <Button variant="secondary" title="🔖 Sparad ✓ (ta bort)" disabled={busy} onPress={remove} />
          {explained && !withExplanation && <Button variant="ghost" title="Spara förklaringen också" disabled={busy} onPress={save} />}
        </Row>
      ) : (
        <Button
          variant="secondary"
          title={busy ? 'Sparar…' : explained ? '🔖 Spara med förklaring' : '🔖 Spara'}
          loading={busy}
          onPress={save}
        />
      )}
      {error ? (
        <T size="sm" color={c.danger}>
          {error}
        </T>
      ) : null}
    </View>
  );
}
