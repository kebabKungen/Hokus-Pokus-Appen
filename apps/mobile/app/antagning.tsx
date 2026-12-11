import { router } from 'expo-router';
import { useState } from 'react';
import { findProgram, formatHp, programTarget } from '@hpq/types';
import { Button, Card, ErrorView, Loading, Screen, T } from '@/components';
import { getApi } from '@/client';
import { AdmissionList, ProgramPicker, programLabel } from '@/Admission';
import { useData } from '@/use-data';

export default function AdmissionScreen() {
  const { data: d, error, loading, reload } = useData(() => getApi().getDashboard());
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  if (loading && !d) return <Loading />;
  if (!d)
    return (
      <Screen>
        <ErrorView message={error ?? ''} retry={reload} />
      </Screen>
    );

  async function choose(code: string | null) {
    setBusy(true);
    setMsg(null);
    try {
      const p = await getApi().updateProfile({ targetProgram: code });
      const program = findProgram(code);
      setMsg(program ? `Målet är nu ${formatHp(p.targetScore)} för ${programLabel(program)}.` : 'Inget program valt. Målet ligger kvar.');
      await reload();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Kunde inte spara');
    } finally {
      setBusy(false);
    }
  }

  const program = findProgram(d.profile.targetProgram);
  return (
    <Screen>
      <Button variant="ghost" title="← Tillbaka" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />
      <T size="xxl" bold>
        Var kan jag komma in?
      </T>
      <Card>
        <T bold>Program du siktar på</T>
        <T size="xs" muted>
          Välj program och sedan lärosäte.
        </T>
        <ProgramPicker value={d.profile.targetProgram} onChange={(c) => void choose(c)} />
        <T size="sm" muted>
          {program
            ? `Gränsen var ${formatHp(program.hpCutoff)}. Ditt mål ${formatHp(d.profile.targetScore)} ger ${
                d.profile.targetScore >= programTarget(program) ? 'en marginal på 0,20' : 'mindre marginal än rekommenderat'
              }.`
            : 'Väljer du ett program sätts målet till gränsen + 0,20, så att du har marginal.'}
        </T>
        {busy && (
          <T size="sm" muted>
            Sparar…
          </T>
        )}
        {msg && <T bold>{msg}</T>}
      </Card>
      <AdmissionList e={d.estimate} programCode={d.profile.targetProgram} />
    </Screen>
  );
}
