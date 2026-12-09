import { View } from 'react-native';
import { Bar, Card, ErrorView, Loading, Mascot, Row, Screen, T } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

const ICONS: Record<string, string> = {
  spark: '✨', stack: '📚', trophy: '🏆', flame: '🔥', star: '⭐', compass: '🧭', scroll: '📜', rocket: '🚀', crown: '👑', sun: '☀️', badge: '🎖️',
};

export default function Progress() {
  const c = useColors();
  const { data: p, error, loading, reload } = useData(() => getApi().getProgress());
  if (loading && !p) return <Loading />;
  if (!p) return <Screen><ErrorView message={error ?? ''} retry={reload} /></Screen>;
  return (
    <Screen>
      <T size="xxl" bold>Framsteg</T>
      <Card accent>
        <Row>
          <Mascot mood="celebrate" size={64} />
          <View style={{ flex: 1, gap: 6 }}>
            <T size="lg" bold>Nivå {p.level.level} · {p.level.title}</T>
            <Bar value={p.level.progress} color={c.xp} />
            <T size="sm" muted>{p.level.isMax ? 'Högsta nivån!' : `${p.level.xpForNextLevel} XP till nästa nivå`}</T>
          </View>
        </Row>
      </Card>
      <Card>
        <T bold>🔥 Streak: {p.streak.current} dagar (längsta {p.streak.longest})</T>
        <T size="sm" muted>
          {p.streak.activeToday ? 'Dagens streak är säkrad!' : 'Svara på minst 5 frågor idag för att hålla streaken.'}
        </T>
        <T size="sm">🧊 Streak freeze: {p.freezesAvailable}</T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 3 }}>
          {p.calendar.slice(-84).map((d) => (
            <View key={d.date} style={{ width: 18, height: 18, borderRadius: 4, backgroundColor: d.active ? c.streak : d.frozen ? c.quant : c.surfaceMuted }} />
          ))}
        </View>
      </Card>
      <Card>
        <T bold>Achievements ({p.achievements.filter((a) => a.unlockedAt).length}/{p.achievements.length})</T>
        {p.achievements.map((a) => (
          <Row key={a.code} style={{ marginTop: 8, opacity: a.unlockedAt ? 1 : 0.6 }}>
            <View style={{ width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: a.unlockedAt ? c.xpSoft : c.surfaceMuted }}>
              <T size="xl">{ICONS[a.icon] ?? '🏅'}</T>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <T bold>{a.title}</T>
              <T size="sm" muted>{a.description}</T>
              {!a.unlockedAt && <Bar value={a.progress} />}
            </View>
          </Row>
        ))}
      </Card>
    </Screen>
  );
}
