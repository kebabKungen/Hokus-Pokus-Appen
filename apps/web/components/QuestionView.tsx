'use client';
import { useState } from 'react';
import { SECTIONS, type Passage, type Question, type QuestionMedia } from '@hpq/types';
import { getApi } from '@/lib/api';
import { SectionPill } from './ui';

function Media({ m }: { m: QuestionMedia }) {
  if (m.table) {
    return (
      <div style={{ overflowX: 'auto' }}>
        <table className="data">
          {m.table.caption && <caption className="small bold" style={{ textAlign: 'left', paddingBottom: 4 }}>{m.table.caption}</caption>}
          <thead>
            <tr>{m.table.columns.map((c, i) => <th key={i} scope="col">{c}</th>)}</tr>
          </thead>
          <tbody>
            {m.table.rows.map((r, i) => (
              <tr key={i}>{r.map((c, j) => <td key={j}>{c ?? ''}</td>)}</tr>
            ))}
          </tbody>
        </table>
        {m.table.note && <p className="xs muted">{m.table.note}</p>}
      </div>
    );
  }
  if (!m.path) return null;
  // eslint-disable-next-line @next/next/no-img-element
  // Länka till originalet så att täta tabeller och diagram kan zoomas på mobil.
  return (
    <div className="media">
      <a href={m.path} target="_blank" rel="noopener noreferrer" title="Öppna bilden i full storlek">
        <img src={m.path} alt={m.alt} width={m.width} height={m.height} loading="lazy" />
      </a>
    </div>
  );
}

/** Enkel markdown: stycken, **fet** och *kursiv*. */
function Rich({ text, className }: { text: string; className?: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <div className={className}>
      {parts.map((p, i) =>
        p.startsWith('**') ? <strong key={i}>{p.slice(2, -2)}</strong> : p.startsWith('*') && p.length > 2 ? <em key={i}>{p.slice(1, -1)}</em> : <span key={i}>{p}</span>,
      )}
    </div>
  );
}

export function PassageView({ passage }: { passage: Passage }) {
  const [open, setOpen] = useState(true);
  return (
    <div className="card stack-sm">
      <button className="row between btn ghost small" style={{ padding: 0, minHeight: 0 }} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="bold">{passage.title ?? 'Text'}</span>
        <span aria-hidden="true">{open ? '▴' : '▾'}</span>
      </button>
      {open && (
        <>
          <Rich text={passage.body} className="passage" />
          {passage.media.map((m) => <Media key={m.id} m={m} />)}
          {passage.sourceNote && <p className="xs muted">{passage.sourceNote}</p>}
        </>
      )}
    </div>
  );
}

export type OptionState = 'idle' | 'selected' | 'correct' | 'wrong';

/** Märkning av AI-genererade uppgifter, med möjlighet att rapportera fel. */
function AiBadge({ questionId }: { questionId: string }) {
  const [state, setState] = useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  async function report() {
    const reason = prompt('Vad är fel med uppgiften? (frivilligt)');
    if (reason === null) return;
    setState('busy');
    try {
      await getApi().reportAiQuestion(questionId, reason || undefined);
      setState('done');
    } catch {
      setState('error');
    }
  }
  return (
    <span className="row" style={{ gap: 6 }}>
      <span className="pill ai" title="Skriven av AI med din egen nyckel. Facit är AI:ns och kan vara fel.">🤖 AI-genererad – kan innehålla fel</span>
      {state === 'done' ? (
        <span className="xs muted">Rapporterad – visas inte igen</span>
      ) : (
        <button type="button" className="btn ghost small" disabled={state === 'busy'} onClick={report}>
          {state === 'error' ? 'Försök igen' : 'Rapportera fel'}
        </button>
      )}
    </span>
  );
}

export function QuestionView({
  question,
  passage,
  selected,
  onSelect,
  reveal,
  disabled,
}: {
  question: Question;
  passage?: Passage;
  selected: string | null;
  onSelect: (id: string) => void;
  /** Visa rätt/fel efter rättning. */
  reveal?: { correctOptionId: string } | null;
  disabled?: boolean;
}) {
  const info = SECTIONS[question.section];
  const stateOf = (id: string): OptionState => {
    if (reveal) {
      if (id === reveal.correctOptionId) return 'correct';
      if (id === selected) return 'wrong';
      return 'idle';
    }
    return id === selected ? 'selected' : 'idle';
  };
  return (
    <div className="stack">
      <div className="row wrap">
        <SectionPill section={question.section} />
        <span className="small muted">{info.name}</span>
        <span className="spacer" />
        {question.provenance === 'TEST' && <span className="pill test" title={question.sourceNote ?? ''}>TESTDATA</span>}
        {question.provenance === 'AI_GENERATED' && <AiBadge questionId={question.id} />}
        {question.provenance === 'OFFICIAL' && question.sourceNote && <span className="xs muted">{question.sourceNote}</span>}
      </div>
      {passage && <PassageView passage={passage} />}
      <Rich text={question.stem} className="stem" />
      {question.statements && question.statements.length > 0 && (
        <ol className="stack-sm" style={{ listStyle: 'none', padding: 0, margin: 0 }}>
          {question.statements.map((s, i) => (
            <li key={i} className="card" style={{ padding: 12 }}>
              <span className="bold">
                {question.section === 'KVA' ? `Kvantitet ${i === 0 ? 'I' : 'II'}: ` : `(${i + 1}) `}
              </span>
              {s}
            </li>
          ))}
        </ol>
      )}
      {question.media.map((m) => <Media key={m.id} m={m} />)}
      <div className="stack-sm" role="radiogroup" aria-label="Svarsalternativ">
        {question.options.map((o) => {
          const st = stateOf(o.id);
          return (
            <button
              key={o.id}
              role="radio"
              aria-checked={selected === o.id}
              className={`option ${st}`}
              disabled={disabled}
              onClick={() => onSelect(o.id)}
            >
              <span className="label">{o.label}</span>
              <span style={{ paddingTop: 3 }}>{o.text}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
