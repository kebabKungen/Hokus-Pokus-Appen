'use client';
import { useParams } from 'next/navigation';
import { SECTIONS, SECTION_CODES, type SectionCode } from '@hpq/types';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useStartSession } from '@/lib/start';
import { useData } from '@/lib/use-data';

function History() {
  const { section } = useParams<{ section: string }>();
  const code = (SECTION_CODES as readonly string[]).includes(section) ? (section as SectionCode) : 'XYZ';
  const { data, error, loading, reload } = useData(() => getApi().sectionHistory(code), [code]);
  const { start, busy } = useStartSession();
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  return (
    <div className="stack">
      <TopBar title={`${SECTIONS[code].label} – ${SECTIONS[code].name}`} back="/statistik" />
      <button className="btn block" disabled={busy} onClick={() => start({ mode: 'quick', sections: [code], questionCount: 10 })}>
        Träna {SECTIONS[code].label}
      </button>
      {data.length === 0 && <p className="muted center">Inga besvarade frågor i det här delprovet än.</p>}
      {data.map((h, i) => (
        <div key={i} className="card row small">
          <span aria-label={h.isCorrect ? 'Rätt' : 'Fel'}>{h.isCorrect ? '✅' : '❌'}</span>
          <span className="spacer" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{h.stem}</span>
          <span className="muted">{Math.round(h.timeSpentMs / 1000)} s</span>
          <span className="muted">{h.answeredAt.slice(0, 10)}</span>
        </div>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <History />
    </AppShell>
  );
}
