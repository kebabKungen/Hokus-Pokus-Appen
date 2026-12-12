import { router } from 'expo-router';
import { useEffect } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MASCOT_LINES, pickLine } from '@hpq/brand';
import { SECTIONS, SESSION_MODE_LABELS } from '@hpq/types';
import { spacing } from '@hpq/ui';
import { Bar, Button, Card, ErrorView, Loading, Mascot, Pill, Row, T, WaterPuddle } from '@/components';
import { getApi } from '@/client';
import { AdmissionSummary } from '@/Admission';
import { ScoreCard } from '@/ScoreCard';
import { useStartSession } from '@/start';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

const DAYS = ['M', 'T', 'O', 'T', 'F', 'L', 'S'];

export default function Home() {
  const c = useColors();
  const { data: d, error, loading, reload } = useData(() => getApi().getDashboard());
  const { start, busy, error: startError } = useStartSession();
  useEffect(() => {
    if (d && !d.profile.onboardingCompleted) router.replace('/onboarding');
  }, [d]);
  if (loading && !d) return <Loading />;
  const content = !d ? (
    <ErrorView message={error ?? ''} retry={reload} />
  ) : (
    <>
      <Row style={{ justifyContent: 'space-between' }}>
        <Pill bg={c.streakSoft}>🔥 {d.streak.current}</Pill>
        <Pill>🧊 {d.streak.freezesAvailable}</Pill>
        <Pill bg={c.xpSoft}>⚡ {d.profile.xpTotal} XP</Pill>
        <Pill>Nivå {d.level.level}</Pill>
      </Row>
      <Row>
        <Mascot mood={d.streak.atRisk ? 'encourage' : 'happy'} size={64} />
        <Card style={{ flex: 1 }}>
          <T bold>
            {d.streak.atRisk
              ? pickLine(MASCOT_LINES.streakRisk, d.streak.current)
              : d.dailyGoal.completed
                ? pickLine(MASCOT_LINES.goalDone, 1)
                : pickLine(MASCOT_LINES.welcome, new Date().getDate())}
          </T>
        </Card>
      </Row>
      {d.bank.testDataOnly && (
        <Card style={{ borderColor: c.danger }}>
          <T size="sm">⚠️ Frågebanken innehåller bara testfrågor. Importera riktiga prov enligt README.</T>
        </Card>
      )}
      {d.bank.scarceSections.includes('ELF') && (
        <Card>
          <T size="sm">
            🇬🇧 {d.bank.bySection.ELF === 0 ? 'ELF saknas i träningen.' : `Bara ${d.bank.bySection.ELF} riktiga ELF-uppgifter.`} UHR får bara visa de engelska texterna en vecka efter provet. Skapa egna ELF-texter i AI-övningen.
          </T>
          <Button variant="secondary" title="Till AI-övningen" onPress={() => router.push('/traning')} />
        </Card>
      )}
      <ScoreCard e={d.estimate} target={d.profile.targetScore} />
      <AdmissionSummary e={d.estimate} programCode={d.profile.targetProgram} />
      {d.continueSession && (
        <Card>
          <T bold>Fortsätt {SESSION_MODE_LABELS[d.continueSession.mode].toLowerCase()}</T>
          <T size="sm" muted>{d.continueSession.answered} av {d.continueSession.total} besvarade</T>
          <Button variant="secondary" title="Fortsätt" onPress={() => router.push(`/pass/${d.continueSession!.id}`)} />
        </Card>
      )}
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold>Dagens mål</T>
          <T size="sm" muted>{d.dailyGoal.done}/{d.dailyGoal.target} frågor</T>
        </Row>
        <Bar value={d.dailyGoal.progress} color={c.xp} />
        <Row style={{ justifyContent: 'space-between' }}>
          <T size="sm" muted>Veckomål {d.weeklyGoal.activeDays}/{d.weeklyGoal.target} dagar</T>
          <T size="sm" muted>{d.level.title}</T>
        </Row>
        <Bar value={d.level.progress} />
      </Card>
      <Button title="⚡ Snabbträning – 10 frågor" loading={busy} onPress={() => start({ mode: 'quick', questionCount: 10 })} />
      {startError && <T color={c.danger}>{startError}</T>}
      {d.recommendation && (
        <Card>
          <T size="sm" bold muted>REKOMMENDERAT FÖR DIG</T>
          <T bold>{d.recommendation.title}</T>
          <T size="sm">{d.recommendation.message}</T>
          <Button
            variant="secondary"
            title={`Träna ${SECTIONS[d.recommendation.section].label}`}
            disabled={busy}
            onPress={() => start({ mode: 'quick', sections: [d.recommendation!.section], questionCount: d.recommendation!.questionCount })}
          />
        </Card>
      )}
      {d.dailyChallenge.available && (
        <Card>
          <T bold>☀️ Dagens utmaning</T>
          <T size="sm" muted>
            {d.dailyChallenge.completed ? `Klar – ${d.dailyChallenge.correct ?? 0}/${d.dailyChallenge.total} rätt` : `${d.dailyChallenge.total} frågor, samma hela dagen`}
          </T>
          {!d.dailyChallenge.completed && <Button title="Starta" disabled={busy} onPress={() => start({ mode: 'daily_challenge' })} />}
        </Card>
      )}
      {d.friendsActivity.length > 0 && (
        <Card>
          <T bold>👥 Från dina vänner</T>
          {d.friendsActivity.map((x, i) => (
            <T key={i} size="sm">
              {x.kind === 'cheer' ? '🍀' : '⚔️'} {x.from.displayName || x.from.username} {x.text}
            </T>
          ))}
          <Button variant="secondary" title="Till vänner" onPress={() => router.push('/vanner')} />
        </Card>
      )}
      <Card>
        <T bold>Den här veckan · {d.week.answers} frågor</T>
        <Row style={{ alignItems: 'flex-end', height: 80 }} gap={6}>
          {d.week.days.map((day, i) => {
            const max = Math.max(1, ...d.week.days.map((x) => x.answers));
            return (
              <View key={day.date} style={{ flex: 1, alignItems: 'center', gap: 4, justifyContent: 'flex-end', height: '100%' }}>
                <View style={{ width: '100%', borderRadius: 6, backgroundColor: day.answers ? c.primary : c.surfaceMuted, height: `${Math.max(6, (day.answers / max) * 75)}%` }} />
                <T size="xs" muted>{DAYS[i]}</T>
              </View>
            );
          })}
        </Row>
      </Card>
    </>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} refreshControl={<RefreshControl refreshing={loading} onRefresh={reload} />}>
        {content}
        <WaterPuddle />
      </ScrollView>
    </SafeAreaView>
  );
}
