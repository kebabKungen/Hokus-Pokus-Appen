import { router } from 'expo-router';
import { formatHp } from '@hpq/types';
import { Button, Card, ErrorView, Loading, Screen, T } from '@/components';
import { getApi } from '@/client';
import { useStartSession } from '@/start';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

export default function Exams() {
  const c = useColors();
  const { data, error, loading, reload } = useData(() => getApi().listExams());
  const { start, busy, error: startError } = useStartSession();
  if (loading && !data) return <Loading />;
  return (
    <Screen>
      <Button variant="ghost" title="← Tillbaka" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />
      <T size="xxl" bold>Hela prov</T>
      <T size="sm" muted>Provpass med tidsgräns. Svar visas först när du lämnat in. Med officiell normeringstabell får du ett normerat resultat.</T>
      {!data && <ErrorView message={error ?? ''} retry={reload} />}
      {startError && <T color={c.danger}>{startError}</T>}
      {data?.length === 0 && <Card><T>Inga prov importerade än. Se README för hur du importerar prov från studera.nu.</T></Card>}
      {data?.map((e) => (
        <Card key={e.id}>
          <T bold>{e.label}{e.provenance === 'TEST' ? ' (testdata)' : ''}</T>
          <T size="sm" muted>
            {e.questionCount} uppgifter · {e.hasNorms ? 'normtabell finns' : 'ingen normtabell'} · {e.attempts} försök{e.bestTotal !== null ? ` · bästa ${formatHp(e.bestTotal)}` : ''}
          </T>
          <Button title="Starta provet" disabled={busy || e.questionCount === 0} onPress={() => start({ mode: 'full_exam', examId: e.id })} />
        </Card>
      ))}
    </Screen>
  );
}
