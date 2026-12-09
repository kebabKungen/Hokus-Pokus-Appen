'use client';
import { formatHp } from '@hpq/types';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useStartSession } from '@/lib/start';
import { useData } from '@/lib/use-data';

function Exams() {
  const { data, error, loading, reload } = useData(() => getApi().listExams());
  const { start, busy, error: startError } = useStartSession();
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  return (
    <div className="stack">
      <TopBar title="Hela prov" back="/traning" />
      <p className="small muted">
        Gör ett helt högskoleprov under provlika förhållanden: provpass med tidsgräns, inga svar visas förrän du lämnat in.
        Om provets officiella normeringstabell är importerad får du ett normerat resultat.
      </p>
      {startError && <p className="error">{startError}</p>}
      {data.length === 0 && (
        <div className="card center stack-sm">
          <p className="bold">Inga prov importerade än</p>
          <p className="small muted">Ladda ner prov och facit från studera.nu och importera dem lokalt enligt README.</p>
        </div>
      )}
      {data.map((e) => (
        <div key={e.id} className="card stack-sm">
          <div className="row between">
            <span className="bold">{e.label}</span>
            {e.provenance === 'TEST' ? <span className="pill test">TESTDATA</span> : <span className="pill">{e.provenance === 'OFFICIAL' ? 'Officiellt' : e.provenance}</span>}
          </div>
          <div className="small muted">
            {e.questionCount} uppgifter · {e.hasNorms ? 'normeringstabell finns' : 'ingen normeringstabell'} · {e.attempts} försök
            {e.bestTotal !== null && ` · bästa ${formatHp(e.bestTotal)}`}
          </div>
          <button className="btn" disabled={busy || e.questionCount === 0} onClick={() => start({ mode: 'full_exam', examId: e.id })}>
            Starta provet
          </button>
        </div>
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Exams />
    </AppShell>
  );
}
