'use client';
import { useState } from 'react';
import { getApi } from '@/lib/api';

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
    <div className="stack-sm">
      <div className="row" style={{ flexWrap: 'wrap' }}>
        {saved ? (
          <>
            <button className="btn secondary" disabled={busy} onClick={remove} aria-pressed="true" title="Ta bort från sparade frågor">
              🔖 Sparad ✓
            </button>
            {explained && !withExplanation && (
              <button className="btn ghost" disabled={busy} onClick={save}>
                Spara förklaringen också
              </button>
            )}
          </>
        ) : (
          <button className="btn secondary" disabled={busy} onClick={save} aria-pressed="false">
            {busy ? 'Sparar…' : explained ? '🔖 Spara med förklaring' : '🔖 Spara'}
          </button>
        )}
      </div>
      {error && (
        <p className="small" role="alert" style={{ color: 'var(--c-danger)', margin: 0 }}>
          {error}
        </p>
      )}
    </div>
  );
}
