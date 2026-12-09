'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { SECTIONS, formatHp, type SectionCode } from '@hpq/types';
import type { AchievementUnlock } from '@hpq/types';
import { Mascot } from './Mascot';

export function Bar({ value, kind, label }: { value: number; kind?: 'xp' | 'success' | 'streak'; label?: string }) {
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div className={`bar ${kind ?? ''}`} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
      <span style={{ width: `${pct}%` }} />
    </div>
  );
}

export function Loading() {
  return (
    <div className="stack" aria-busy="true" aria-label="Laddar">
      <div className="skeleton" style={{ height: 140 }} />
      <div className="skeleton" />
      <div className="skeleton" />
    </div>
  );
}

export function ErrorBox({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="card center stack-sm" role="alert">
      <Mascot mood="thinking" size={72} />
      <p className="bold">Något gick fel</p>
      <p className="muted small">{message}</p>
      {retry && (
        <button className="btn secondary" onClick={retry}>
          Försök igen
        </button>
      )}
    </div>
  );
}

export function SectionPill({ section }: { section: SectionCode }) {
  const s = SECTIONS[section];
  return <span className={`pill ${s.part}`}>{s.label}</span>;
}

export function Hp({ value }: { value: number | null | undefined }) {
  return <>{formatHp(value)}</>;
}

export function TopBar({ title, back }: { title?: string; back?: string }) {
  return (
    <div className="topbar">
      {back && (
        <Link href={back} className="btn ghost small" aria-label="Tillbaka">
          ←
        </Link>
      )}
      {title && <h1 style={{ margin: 0, fontSize: 22 }}>{title}</h1>}
    </div>
  );
}

/** Visar upplåsta achievements en i taget. */
export function AchievementToasts({ items }: { items: AchievementUnlock[] }) {
  const [queue, setQueue] = useState<AchievementUnlock[]>([]);
  useEffect(() => {
    if (items.length) setQueue((q) => [...q, ...items]);
  }, [items]);
  useEffect(() => {
    if (!queue.length) return;
    const t = setTimeout(() => setQueue((q) => q.slice(1)), 3200);
    return () => clearTimeout(t);
  }, [queue]);
  const a = queue[0];
  if (!a) return null;
  return (
    <div className="toast row" role="status">
      <span style={{ fontSize: 28 }}>{iconFor(a.icon)}</span>
      <div>
        <div className="xs muted bold">ACHIEVEMENT UPPLÅST</div>
        <div className="bold">{a.title}</div>
      </div>
    </div>
  );
}

const ICONS: Record<string, string> = {
  spark: '✨', stack: '📚', trophy: '🏆', flame: '🔥', star: '⭐', compass: '🧭', scroll: '📜',
  rocket: '🚀', crown: '👑', sun: '☀️', badge: '🎖️',
};
export const iconFor = (name: string) => ICONS[name] ?? '🏅';
