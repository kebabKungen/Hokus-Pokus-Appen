'use client';
import { useState } from 'react';
import { findProgram, formatHp, programTarget } from '@hpq/types';
import { AdmissionList, ProgramSelect, programLabel } from '@/components/Admission';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

function Admission() {
  const { data: d, error, loading, reload } = useData(() => getApi().getDashboard());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (loading && !d) return <Loading />;
  if (error || !d) return <ErrorBox message={error ?? ''} retry={reload} />;

  async function choose(code: string | null) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const p = await getApi().updateProfile({ targetProgram: code });
      const program = findProgram(code);
      setMsg(program ? `Målet är nu ${formatHp(p.targetScore)} för ${programLabel(program)}.` : 'Inget program valt. Målet ligger kvar.');
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte spara');
    } finally {
      setBusy(false);
    }
  }

  const program = findProgram(d.profile.targetProgram);
  return (
    <div className="stack">
      <TopBar title="Var kan jag komma in?" back="/statistik" />
      <div className="card stack-sm">
        <label className="field" htmlFor="program">
          Program du siktar på – välj program och sedan lärosäte
        </label>
        <ProgramSelect id="program" value={d.profile.targetProgram} onChange={(c) => void choose(c)} clearOnTypeChange={false} />
        <p className="small muted">
          {program
            ? `Gränsen var ${formatHp(program.hpCutoff)}. Ditt mål ${formatHp(d.profile.targetScore)} ger ${
                d.profile.targetScore >= programTarget(program) ? 'en marginal på 0,20' : 'mindre marginal än rekommenderat'
              }.`
            : 'Väljer du ett program sätts målet till gränsen + 0,20, så att du har marginal.'}
        </p>
        {busy && <p className="small muted">Sparar…</p>}
        {msg && (
          <p className="small" role="status">
            {msg}
          </p>
        )}
        {err && <p className="error">{err}</p>}
      </div>
      <AdmissionList e={d.estimate} programCode={d.profile.targetProgram} />
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Admission />
    </AppShell>
  );
}
