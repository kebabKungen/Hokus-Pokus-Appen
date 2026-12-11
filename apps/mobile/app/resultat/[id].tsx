import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SESSION_MODE_LABELS, formatHp, formatHpDelta, formatPercent, type SectionCode } from '@hpq/types';
import { Bar, Button, Card, ErrorView, Loading, Mascot, Row, Screen, SectionPill, T } from '@/components';
import { getApi } from '@/client';
import type { SavedQuestionIds } from '@hpq/core';
import { Explain, useAiEnabled } from '@/Explain';
import { SaveQuestion } from '@/SaveQuestion';
import { QuestionView } from '@/QuestionView';
import { Reflect } from '@/Reflect';
import { useStartSession } from '@/start';
import { useColors } from '@/theme';
import { useData } from '@/use-data';
import { Celebration } from '@/Avatar';

export default function Result() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { data, error, loading, reload } = useData(async () => {
    const [result, session, profile, saved] = await Promise.all([
      getApi().getSessionResult(id),
      getApi().getSession(id),
      getApi().getProfile().catch(() => null),
      getApi().getSavedIds().catch((): SavedQuestionIds => ({ questionIds: [], withExplanation: [] })),
    ]);
    return { result, session, profile, saved };
  }, [id]);
  const { start, busy } = useStartSession();
  const [open, setOpen] = useState<string | null>(null);
  // Sparade frågor (issue #14): ändringar sedan skärmen laddades, och frågor med hämtad förklaring.
  const [savedNow, setSavedNow] = useState<Record<string, { saved: boolean; withExplanation: boolean }>>({});
  const [explained, setExplained] = useState<Set<string>>(new Set());
  const ai = useAiEnabled();
  if (loading && !data) return <Loading />;
  if (!data) return <Screen><ErrorView message={error ?? ''} retry={reload} /></Screen>;
  const { result: r, session: s } = data;
  const acc = r.answered ? r.correct / r.answered : 0;
  return (
    <View style={{ flex: 1 }}>
    <Screen>
      <View style={{ alignItems: 'center', gap: 6 }}>
        <Mascot mood={acc >= 0.8 ? 'celebrate' : acc >= 0.5 ? 'happy' : 'encourage'} size={110} />
        <T size="xxl" bold center>{acc >= 0.8 ? 'Fantastiskt!' : acc >= 0.5 ? 'Bra jobbat!' : 'Varje fråga gör dig bättre!'}</T>
        <T muted>{SESSION_MODE_LABELS[r.mode]}</T>
      </View>
      <Row>
        <Card style={{ flex: 1, alignItems: 'center' }}><T size="xxl" bold>{r.correct}/{r.answered}</T><T size="sm" muted>rätt ({formatPercent(acc)})</T></Card>
        <Card style={{ flex: 1, alignItems: 'center' }}>
          <T size="xxl" bold color={c.xp}>+{r.xpGained}</T>
          <T size="sm" muted>XP</T>
          {(r.bonusGained ?? 0) > 0 && <T size="xs" bold color={c.streak}>🔥 +{r.bonusGained} streakbonus till butiken</T>}
        </Card>
      </Row>
      {r.official && (
        <Card accent>
          <T bold>Provresultat</T>
          {r.official.normedTotal !== null ? (
            <>
              <T size="display" bold>{formatHp(r.official.normedTotal)}</T>
              <T size="sm">Verbal {formatHp(r.official.normedVerbal)} · Kvantitativ {formatHp(r.official.normedQuant)}</T>
            </>
          ) : (
            <>
              {(['verbal', 'quant'] as const).map((part) => {
                const normed = part === 'verbal' ? r.official!.normedVerbal : r.official!.normedQuant;
                const raw = part === 'verbal' ? r.official!.rawVerbal : r.official!.rawQuant;
                return (
                  <T key={part} size="sm">
                    {part === 'verbal' ? 'Verbal del' : 'Kvantitativ del'}: {normed !== null ? `${formatHp(normed)} normerat (${raw} rätt)` : `${raw} rätt – normeras inte`}
                  </T>
                );
              })}
              <T size="xs" muted>En del normeras bara när alla dess uppgifter finns med. ELF publiceras inte av UHR, så verbal del normeras inte och ingen total räknas fram.</T>
            </>
          )}
        </Card>
      )}
      {r.estimateAfter && (
        <Card>
          <T bold>📈 HP-estimat: {formatHp(r.estimateAfter.total)}</T>
          {r.estimateAfter.delta !== null && <T size="sm" muted>{formatHpDelta(r.estimateAfter.delta)} jämfört med före passet</T>}
        </Card>
      )}
      {r.newAchievements.length > 0 && (
        <Card>
          <T bold>🏆 Nya achievements</T>
          {r.newAchievements.map((a) => <T key={a.code} size="sm">{a.title} – {a.description}</T>)}
        </Card>
      )}
      <Card>
        <T bold>Per delprov</T>
        {r.bySection.map((b) => (
          <Row key={b.section}>
            <SectionPill section={b.section as SectionCode} />
            <View style={{ flex: 1 }}><Bar value={b.answered ? b.correct / b.answered : 0} color={c.success} /></View>
            <T size="sm" bold>{b.correct}/{b.answered}</T>
          </Row>
        ))}
      </Card>
      <T size="xl" bold>Genomgång</T>
      {r.review.map((item, i) => {
        const q = s.questions.find((x) => x.id === item.questionId);
        if (!q) return null;
        const isSaved = savedNow[q.id]?.saved ?? data.saved.questionIds.includes(q.id);
        return (
          <Card key={item.questionId}>
            <Pressable onPress={() => setOpen(open === q.id ? null : q.id)} accessibilityRole="button">
              <Row>
                <T>{item.isCorrect ? '✅' : item.selectedOptionId ? '❌' : '⚪'}</T>
                <T bold>{i + 1}.</T>
                <SectionPill section={q.section} />
                <T size="sm" style={{ flex: 1 }}>{q.stem.length > 60 ? `${q.stem.slice(0, 60)}…` : q.stem}</T>
                {isSaved && <T>🔖</T>}
              </Row>
            </Pressable>
            {open === q.id && (
              <QuestionView
                question={q}
                passage={q.passageId ? s.passages.find((p) => p.id === q.passageId) : undefined}
                selected={item.selectedOptionId}
                onSelect={() => undefined}
                reveal={{ correctOptionId: item.correctOptionId }}
                disabled
              />
            )}
            {open === q.id && ai && (
              <Explain sessionId={s.id} questionId={q.id} onExplained={() => setExplained((cur) => new Set(cur).add(q.id))} />
            )}
            {open === q.id && (
              <SaveQuestion
                sessionId={s.id}
                questionId={q.id}
                saved={isSaved}
                withExplanation={savedNow[q.id]?.withExplanation ?? data.saved.withExplanation.includes(q.id)}
                explained={explained.has(q.id)}
                onChange={(saved, withExplanation) => setSavedNow((cur) => ({ ...cur, [q.id]: { saved, withExplanation } }))}
              />
            )}
            {open === q.id && ai && item.selectedOptionId && !item.isCorrect && q.provenance !== 'AI_GENERATED' && (
              <Reflect key={q.id} sessionId={s.id} questionId={q.id} />
            )}
          </Card>
        );
      })}
      <Button title="Träna igen" loading={busy} onPress={() => start({ mode: 'quick', sections: s.config.sections, questionCount: Math.min(40, s.config.questionCount) })} />
      <Button variant="secondary" title="Till startsidan" onPress={() => router.replace('/hem')} />
    </Screen>
    {r.answered > 0 && <Celebration code={data.profile?.cosmetics.animation} />}
    </View>
  );
}
