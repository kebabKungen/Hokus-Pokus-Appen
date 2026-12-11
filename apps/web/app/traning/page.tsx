'use client';
import Link from 'next/link';
import { useState } from 'react';
import { SECTIONS, SECTION_CODES, SECTIONS_BY_PART, type SectionCode } from '@hpq/types';
import { AiPracticeCard } from '@/components/AiPractice';
import { AppShell } from '@/components/AppShell';
import { TopBar } from '@/components/ui';
import { useStartSession } from '@/lib/start';

const COUNTS = [5, 10, 20, 40];

function Training() {
  const { start, busy, error } = useStartSession();
  const [sections, setSections] = useState<SectionCode[]>(['XYZ']);
  const [count, setCount] = useState(10);
  const [difficulty, setDifficulty] = useState<'' | 'easy' | 'medium' | 'hard'>('');
  const [timed, setTimed] = useState(false);
  const toggle = (s: SectionCode) =>
    setSections((cur) => (cur.includes(s) ? (cur.length > 1 ? cur.filter((x) => x !== s) : cur) : [...cur, s]));

  return (
    <div className="stack">
      <TopBar title="Träna" />
      <div className="grid2">
        <button className="card clickable stack-sm" style={{ textAlign: 'left', font: 'inherit' }} disabled={busy} onClick={() => start({ mode: 'quick', questionCount: 10 })}>
          <span style={{ fontSize: 28 }}>⚡</span>
          <span className="bold">Snabbträning</span>
          <span className="small muted">10 blandade frågor, anpassade efter din nivå</span>
        </button>
        <button className="card clickable stack-sm" style={{ textAlign: 'left', font: 'inherit' }} disabled={busy} onClick={() => start({ mode: 'targeted', questionCount: 15 })}>
          <span style={{ fontSize: 28 }}>🎯</span>
          <span className="bold">Riktad träning</span>
          <span className="small muted">Fokus på svaga delprov, på rätt nivå</span>
        </button>
        <button className="card clickable stack-sm" style={{ textAlign: 'left', font: 'inherit' }} disabled={busy} onClick={() => start({ mode: 'daily_challenge' })}>
          <span style={{ fontSize: 28 }}>☀️</span>
          <span className="bold">Dagens utmaning</span>
          <span className="small muted">10 frågor, samma hela dagen</span>
        </button>
        <button className="card clickable stack-sm" style={{ textAlign: 'left', font: 'inherit' }} disabled={busy} onClick={() => start({ mode: 'review', questionCount: 10, sections })}>
          <span style={{ fontSize: 28 }}>🔁</span>
          <span className="bold">Repetera fel</span>
          <span className="small muted">Frågor du svarade fel på senast, i valda delprov</span>
        </button>
        <Link href="/prov" className="card clickable stack-sm">
          <span style={{ fontSize: 28 }}>📜</span>
          <span className="bold">Helt prov</span>
          <span className="small muted">Provlika förhållanden med tid</span>
        </Link>
      </div>
      {error && <p className="error" role="alert">{error}</p>}

      <Link href="/sparade" className="card clickable row">
        <span className="bold">🔖 Sparade frågor</span>
        <span className="small muted">Frågor och förklaringar du sparat för att gå igenom igen</span>
      </Link>

      <AiPracticeCard />

      <div className="card stack">
        <h2>Välj delprov</h2>
        {(['verbal', 'quant'] as const).map((part) => (
          <div key={part} className="stack-sm">
            <div className="small muted bold">{part === 'verbal' ? 'VERBAL DEL' : 'KVANTITATIV DEL'}</div>
            <div className="grid4">
              {SECTIONS_BY_PART[part].map((s) => (
                <button
                  key={s}
                  className={`option ${sections.includes(s) ? 'selected' : ''}`}
                  style={{ flexDirection: 'column', gap: 2, alignItems: 'center' }}
                  aria-pressed={sections.includes(s)}
                  onClick={() => toggle(s)}
                >
                  <span className="bold">{SECTIONS[s].label}</span>
                  <span className="xs muted center">{SECTIONS[s].name}</span>
                </button>
              ))}
            </div>
          </div>
        ))}
        <div className="row wrap">
          <button className="btn ghost small" onClick={() => setSections([...SECTION_CODES])}>Alla</button>
          <button className="btn ghost small" onClick={() => setSections([...SECTIONS_BY_PART.verbal])}>Verbal</button>
          <button className="btn ghost small" onClick={() => setSections([...SECTIONS_BY_PART.quant])}>Kvantitativ</button>
        </div>
        <div className="stack-sm">
          <div className="small muted bold">ANTAL FRÅGOR</div>
          <div className="grid4">
            {COUNTS.map((c) => (
              <button key={c} className={`option ${count === c ? 'selected' : ''}`} style={{ justifyContent: 'center' }} onClick={() => setCount(c)}>
                {c}
              </button>
            ))}
          </div>
        </div>
        <label className="field">
          Svårighet
          <select className="input" value={difficulty} onChange={(e) => setDifficulty(e.target.value as typeof difficulty)}>
            <option value="">Alla</option>
            <option value="easy">Lätt</option>
            <option value="medium">Medel</option>
            <option value="hard">Svår</option>
          </select>
        </label>
        <label className="row">
          <input type="checkbox" checked={timed} onChange={(e) => setTimed(e.target.checked)} style={{ width: 22, height: 22 }} />
          <span>Tidsbegränsat (provtakt)</span>
        </label>
        <button
          className="btn block"
          disabled={busy}
          onClick={() =>
            start({ mode: timed ? 'timed' : 'quick', sections, questionCount: count, ...(difficulty ? { difficulty } : {}) })
          }
        >
          {busy ? 'Startar…' : 'Starta'}
        </button>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Training />
    </AppShell>
  );
}
