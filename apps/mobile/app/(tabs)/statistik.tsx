import { router } from 'expo-router';
import { View } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';
import { SECTIONS, findProgram, formatDuration, formatHp, formatPercent } from '@hpq/types';
import { Bar, Button, Card, ErrorView, Loading, Row, Screen, SectionPill, T } from '@/components';
import { getApi } from '@/client';
import { AdmissionSummary } from '@/Admission';
import { ScoreCard } from '@/ScoreCard';
import { PopulationCard } from '@/NormalCurve';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

function Chart({ points, target }: { points: { total: number; low: number; high: number }[]; target: number }) {
  const c = useColors();
  if (points.length < 2) return <T size="sm" muted>Grafen visas när du har estimat från minst två dagar.</T>;
  const W = 320;
  const H = 140;
  const x = (i: number) => (i / (points.length - 1)) * W;
  const y = (v: number) => H - (v / 2) * H;
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.total)}`).join(' ');
  const band = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.high)}`).join(' ') + ' ' + [...points].reverse().map((p, i) => `L${x(points.length - 1 - i)},${y(p.low)}`).join(' ') + 'Z';
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      {[0.5, 1, 1.5].map((v) => <Line key={v} x1={0} x2={W} y1={y(v)} y2={y(v)} stroke={c.chartGrid} />)}
      <Line x1={0} x2={W} y1={y(target)} y2={y(target)} stroke={c.xp} strokeDasharray="6 4" strokeWidth={2} />
      <Path d={band} fill={c.primarySoft} />
      <Path d={line} stroke={c.primary} strokeWidth={3} fill="none" />
    </Svg>
  );
}

export default function Stats() {
  const c = useColors();
  const { data, error, loading, reload } = useData(async () => {
    const [stats, profile] = await Promise.all([getApi().getStats(), getApi().getProfile()]);
    return { stats, profile };
  });
  if (loading && !data) return <Loading />;
  if (!data) return <Screen><ErrorView message={error ?? ''} retry={reload} /></Screen>;
  const { stats: s, profile } = data;
  return (
    <Screen>
      <T size="xxl" bold>Statistik</T>
      <ScoreCard e={s.estimate} target={profile.targetScore} />
      <AdmissionSummary e={s.estimate} programCode={profile.targetProgram} />
      <Button variant="secondary" title="🔍 Analys" onPress={() => router.push('/analys')} />
      <PopulationCard population={s.population} program={findProgram(profile.targetProgram)} target={profile.targetScore} />
      <Card>
        <T bold>HP-estimat över tid</T>
        <Chart points={s.history} target={profile.targetScore} />
      </Card>
      <Row>
        <Card style={{ flex: 1 }}><T size="xl" bold>{s.totals.answers}</T><T size="sm" muted>frågor</T></Card>
        <Card style={{ flex: 1 }}><T size="xl" bold>{formatPercent(s.totals.answers ? s.totals.correct / s.totals.answers : null)}</T><T size="sm" muted>rätt</T></Card>
      </Row>
      <Row>
        <Card style={{ flex: 1 }}><T size="lg" bold>{formatDuration(s.totals.timeSec)}</T><T size="sm" muted>tid</T></Card>
        <Card style={{ flex: 1 }}><T size="xl" bold>{s.totals.sessions}</T><T size="sm" muted>pass</T></Card>
      </Row>
      <Card>
        <T bold>Delprov</T>
        {s.sections.map((x) => (
          <View key={x.section} style={{ gap: 4, marginTop: 6 }}>
            <Row>
              <SectionPill section={x.section} />
              <T size="sm" style={{ flex: 1 }}>{SECTIONS[x.section].name}</T>
              <T size="sm" muted>{x.answered} · {formatPercent(x.accuracy)}</T>
            </Row>
            <Bar value={x.expectedAccuracy} color={c.success} />
          </View>
        ))}
      </Card>
      {(s.strengths.length > 0 || s.weaknesses.length > 0) && (
        <Card>
          <T bold>💪 Styrkor: {s.strengths.map((x) => SECTIONS[x].label).join(', ') || '–'}</T>
          <T bold>🎯 Träna på: {s.weaknesses.map((x) => SECTIONS[x].label).join(', ') || '–'}</T>
        </Card>
      )}
      <Card>
        <T bold>Rekord</T>
        <T size="sm">🏅 Bästa estimat: {formatHp(s.records.personalBestEstimate)}</T>
        <T size="sm">🔥 Längsta streak: {s.records.longestStreak} dagar</T>
        <T size="sm">📚 Flest frågor på en dag: {s.records.mostAnswersInDay}</T>
        <T size="sm">📜 Bästa provresultat: {formatHp(s.records.bestOfficialTotal)}</T>
      </Card>
    </Screen>
  );
}
