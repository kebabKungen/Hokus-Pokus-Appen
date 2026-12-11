import { router } from 'expo-router';
import { Alert, Pressable } from 'react-native';
import { SESSION_MODE_LABELS, findProgram, formatHp } from '@hpq/types';
import { Button, Card, ErrorView, Loading, Mascot, Pill, Row, Screen, T } from '@/components';
import { getApi, supabase } from '@/client';
import { useData } from '@/use-data';
import { Avatar, TitleTag } from '@/Avatar';
import { setAppearance } from '@/theme';

export default function Profile() {
  const { data, error, loading, reload } = useData(async () => {
    const [profile, sessions, admin] = await Promise.all([
      getApi().getProfile(),
      getApi().listSessions(),
      getApi().adminStatus().catch(() => ({ isAdmin: false })),
    ]);
    return { profile, sessions, isAdmin: admin.isAdmin };
  });
  if (loading && !data) return <Loading />;
  if (!data) return <Screen><ErrorView message={error ?? ''} retry={reload} /></Screen>;
  const { profile: p, sessions } = data;
  return (
    <Screen>
      <Card style={{ alignItems: 'center' }}>
        {p.cosmetics.avatar || p.cosmetics.frame ? <Avatar person={p} size={80} /> : <Mascot size={90} />}
        <T size="xl" bold>{p.displayName || p.username}</T>
        <TitleTag cosmetics={p.cosmetics} />
        <T size="sm" muted>@{p.username}</T>
        <Row>
          <Pill>🎯 Mål {formatHp(p.targetScore)}{findProgram(p.targetProgram) ? ` · ${findProgram(p.targetProgram)!.name}` : ''}</Pill>
          <Pill>⚡ {p.xpTotal} XP</Pill>
        </Row>
        <Button title="🛍️ Butik" onPress={() => router.push('/butik')} />
        <Button variant="secondary" title="Inställningar" onPress={() => router.push('/installningar')} />
        {data.isAdmin && <Button variant="secondary" title="🛡️ Admin" onPress={() => router.push('/admin')} />}
      </Card>
      <Card>
        <T bold>Senaste passen</T>
        {sessions.length === 0 && <T size="sm" muted>Inga pass än.</T>}
        {sessions.slice(0, 20).map((s) => (
          <Pressable key={s.id} onPress={() => router.push(s.state === 'completed' ? `/resultat/${s.id}` : `/pass/${s.id}`)}>
            <Row style={{ paddingVertical: 6, justifyContent: 'space-between' }}>
              <T size="sm">{SESSION_MODE_LABELS[s.mode]} · {s.startedAt.slice(0, 10)}</T>
              <T size="sm" bold>{s.state === 'abandoned' ? 'Avbrutet' : s.state === 'completed' ? `${s.correct}/${s.answered}` : 'Pågår'}</T>
            </Row>
          </Pressable>
        ))}
      </Card>
      <Button
        variant="ghost"
        title="Logga ut"
        onPress={() =>
          Alert.alert('Logga ut?', undefined, [
            { text: 'Avbryt', style: 'cancel' },
            { text: 'Logga ut', style: 'destructive', onPress: async () => { setAppearance(null); await supabase().auth.signOut(); router.replace('/login'); } },
          ])
        }
      />
    </Screen>
  );
}
