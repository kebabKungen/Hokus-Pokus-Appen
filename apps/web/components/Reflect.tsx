'use client';
import { useEffect, useRef, useState } from 'react';
import type { ReflectionTurn } from '@hpq/core';
import { getApi } from '@/lib/api';

/** Samma gräns som servern (REFLECTION_MAX_TURNS). */
const MAX_TURNS = 12;

/**
 * Reflektera med AI efter ett fel svar: ett kort samtal där AI:n hjälper dig att
 * hitta var resonemanget gick fel. Samtalet sparas inte och påverkar inte XP.
 */
export function Reflect({ sessionId, questionId }: { sessionId: string; questionId: string }) {
  const [turns, setTurns] = useState<ReflectionTurn[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [turns, busy]);

  async function ask(next: ReflectionTurn[]) {
    setBusy(true);
    setError(null);
    try {
      const r = await getApi().reflect(sessionId, questionId, next);
      setTurns([...next, { role: 'assistant', content: r.reply }]);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Något gick fel');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function send(e: React.FormEvent) {
    e.preventDefault();
    const msg = text.trim();
    if (!msg || !turns) return;
    const next: ReflectionTurn[] = [...turns, { role: 'user', content: msg }];
    setTurns(next);
    setText('');
    if (!(await ask(next))) {
      // Ta tillbaka meddelandet så att det kan skickas igen.
      setTurns(turns);
      setText(msg);
    }
  }

  if (!turns) {
    return (
      <div className="stack-sm">
        <button className="btn secondary" disabled={busy} onClick={() => void ask([])}>
          {busy ? 'AI:n tittar på uppgiften…' : '🤔 Reflektera med AI'}
        </button>
        {error && <p className="small" role="alert" style={{ color: 'var(--c-danger)' }}>{error}</p>}
      </div>
    );
  }
  const full = turns.length >= MAX_TURNS;
  return (
    <div className="card stack-sm chat" aria-live="polite">
      <div className="row between">
        <span className="bold">🤔 Reflektera med AI</span>
        <button className="btn ghost small" disabled={busy} onClick={() => setTurns(null)}>Stäng</button>
      </div>
      {turns.map((t, i) => (
        <div key={i} className={`bubble ${t.role === 'assistant' ? 'ai' : 'me'}`}>{t.content}</div>
      ))}
      {busy && <div className="bubble ai muted">Tänker…</div>}
      <div ref={endRef} />
      {full ? (
        <p className="small muted" style={{ margin: 0 }}>Samtalet är slut. Stäng och öppna igen för att börja om.</p>
      ) : (
        <form className="row" onSubmit={send}>
          <input
            className="input spacer"
            value={text}
            maxLength={1500}
            placeholder="Skriv hur du tänkte eller fråga något…"
            aria-label="Ditt meddelande"
            onChange={(e) => setText(e.target.value)}
            disabled={busy}
          />
          <button className="btn small" disabled={busy || !text.trim()}>Skicka</button>
        </form>
      )}
      {error && <p className="small" role="alert" style={{ color: 'var(--c-danger)' }}>{error}</p>}
      <p className="xs muted" style={{ margin: 0 }}>AI:n kan formulera sig fel. Facit är alltid det rätta svaret. Samtalet sparas inte.</p>
    </div>
  );
}
