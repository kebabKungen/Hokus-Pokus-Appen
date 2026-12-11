'use client';
import Link from 'next/link';
import { useState } from 'react';
import { SECTIONS, SECTION_CODES, type SectionCode } from '@hpq/types';
import type { SavedQuestionItem } from '@hpq/core';
import { AppShell } from '@/components/AppShell';
import { ExplanationCard } from '@/components/Explain';
import { QuestionView } from '@/components/QuestionView';
import { ErrorBox, Loading, SectionPill, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

const savedDate = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric' });

/** En sparad fråga: frågan med facit, sparad förklaring och egen anteckning. */
function SavedCard({ item, onRemoved, onNote }: { item: SavedQuestionItem; onRemoved: () => void; onNote: (note: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(item.note ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const q = item.question;
  const dirty = note.trim() !== (item.note ?? '');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : 'Något gick fel', error: true });
    } finally {
      setBusy(false);
    }
  }
  const saveNote = () =>
    run(async () => {
      const next = note.trim() || null;
      await getApi().updateSavedNote(item.questionId, next);
      onNote(next);
      setMsg({ text: 'Anteckningen är sparad' });
    });
  const remove = () =>
    run(async () => {
      await getApi().removeSaved(item.questionId);
      onRemoved();
    });

  const status = item.selectedOptionId === null ? '⚪' : item.selectedOptionId === item.correctOptionId ? '✅' : '❌';
  return (
    <div className="card stack-sm">
      <button
        className="row btn ghost"
        style={{ padding: 0, minHeight: 0, width: '100%', textAlign: 'left' }}
        onClick={() => setOpen(!open)}
        aria-expanded={open}
      >
        <span aria-hidden="true">{status}</span>
        <SectionPill section={q.section} />
        <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>
          {q.stem}
        </span>
        {item.explanation && (
          <span aria-label="Har förklaring" title="Har förklaring">
            ✨
          </span>
        )}
      </button>
      {!open && item.note && (
        <p className="small muted" style={{ margin: 0 }}>
          📝 {item.note}
        </p>
      )}
      {open && (
        <>
          <QuestionView
            question={q}
            passage={item.passage ?? undefined}
            selected={item.selectedOptionId}
            onSelect={() => undefined}
            reveal={item.correctOptionId ? { correctOptionId: item.correctOptionId } : null}
            disabled
          />
          {item.explanation ? (
            <ExplanationCard x={item.explanation} />
          ) : (
            <p className="small muted" style={{ margin: 0 }}>
              Ingen förklaring sparad. Tryck på ✨ Förklara i genomgången efter ett pass och spara igen för att lägga till en.
            </p>
          )}
          <label className="stack-sm">
            <span className="small bold">Egen anteckning</span>
            <textarea
              className="input"
              rows={3}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="T.ex. vad du ska tänka på nästa gång"
            />
          </label>
          <div className="row between" style={{ flexWrap: 'wrap' }}>
            <span className="xs muted">Sparad {savedDate(item.savedAt)}</span>
            <div className="row">
              <button className="btn ghost" disabled={busy} onClick={remove}>
                Ta bort
              </button>
              <button className="btn" disabled={busy || !dirty} onClick={saveNote}>
                Spara anteckning
              </button>
            </div>
          </div>
          {msg && (
            <p
              className="small"
              role={msg.error ? 'alert' : 'status'}
              style={{ margin: 0, color: msg.error ? 'var(--c-danger)' : undefined }}
            >
              {msg.text}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function Saved() {
  const { data, error, loading, reload, setData } = useData(() => getApi().getSaved(), []);
  const [section, setSection] = useState<SectionCode | null>(null);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;

  const present = SECTION_CODES.filter((c) => data.items.some((i) => i.question.section === c));
  const items = section ? data.items.filter((i) => i.question.section === section) : data.items;
  const update = (questionId: string, change: (i: SavedQuestionItem) => SavedQuestionItem | null) =>
    setData({
      items: data.items.map((i) => (i.questionId === questionId ? change(i) : i)).filter((i): i is SavedQuestionItem => i !== null),
    });

  return (
    <div className="stack">
      <TopBar title="Sparade frågor" back="/traning" />
      {data.items.length === 0 ? (
        <div className="card center stack-sm">
          <span style={{ fontSize: 40 }} aria-hidden="true">
            🔖
          </span>
          <p className="bold" style={{ margin: 0 }}>
            Inga sparade frågor än
          </p>
          <p className="small muted" style={{ margin: 0 }}>
            Öppna en fråga i genomgången efter ett pass och tryck på 🔖 Spara. Har du hämtat en AI-förklaring sparas den också.
          </p>
          <Link href="/traning" className="btn">
            Till träningen
          </Link>
        </div>
      ) : (
        <>
          <p className="small muted" style={{ margin: 0 }}>
            {data.items.length} {data.items.length === 1 ? 'sparad fråga' : 'sparade frågor'}. Tryck på en fråga för att se den med facit,
            förklaring och din anteckning.
          </p>
          {present.length > 1 && (
            <div className="row" style={{ flexWrap: 'wrap' }} role="group" aria-label="Filtrera per delprov">
              <button
                className={`btn small ${section === null ? '' : 'secondary'}`}
                aria-pressed={section === null}
                onClick={() => setSection(null)}
              >
                Alla
              </button>
              {present.map((c) => (
                <button
                  key={c}
                  className={`btn small ${section === c ? '' : 'secondary'}`}
                  aria-pressed={section === c}
                  onClick={() => setSection(c)}
                >
                  {SECTIONS[c].label}
                </button>
              ))}
            </div>
          )}
          {items.map((item) => (
            <SavedCard
              key={item.questionId}
              item={item}
              onRemoved={() => update(item.questionId, () => null)}
              onNote={(note) => update(item.questionId, (i) => ({ ...i, note }))}
            />
          ))}
        </>
      )}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Saved />
    </AppShell>
  );
}
