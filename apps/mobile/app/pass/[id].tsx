import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, ScrollView, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MASCOT_LINES, pickLine } from '@hpq/brand';
import { adaptiveSummary, OfflineError, uuid } from '@hpq/core';
import { formatClock, type AnswerEvent, type SessionPayload } from '@hpq/types';
import { spacing } from '@hpq/ui';
import { Bar, Button, Card, Choice, ErrorView, Loading, Mascot, Pill, Row, T, styles } from '@/components';
import { getApi, outbox } from '@/client';
import { useAiEnabled } from '@/Explain';
import { QuestionView } from '@/QuestionView';
import { Reflect } from '@/Reflect';
import { useColors } from '@/theme';

const MAX_MS = 60 * 60 * 1000;

function useCountdown(deadline: number | null, onExpire: () => void) {
  const [left, setLeft] = useState<number | null>(null);
  const fired = useRef(false);
  useEffect(() => {
    if (deadline === null) return;
    fired.current = false;
    const tick = () => {
      const l = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      setLeft(l);
      if (l === 0 && !fired.current) {
        fired.current = true;
        onExpire();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline, onExpire]);
  return left;
}

function Practice({ s }: { s: SessionPayload }) {
  const c = useColors();
  const api = getApi();
  const order = useMemo(() => s.items.map((i) => i.questionId).filter((id) => s.questions.some((q) => q.id === id)), [s]);
  const [done, setDone] = useState(() => new Set(Object.keys(s.answered)));
  const [index, setIndex] = useState(() => Math.max(0, order.findIndex((id) => !(id in s.answered))));
  const [selected, setSelected] = useState<string | null>(null);
  const [fb, setFb] = useState<{ ok: boolean; correct: string; xp: number; offline?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [xp, setXp] = useState(0);
  const shownAt = useRef(Date.now());
  const scroll = useRef<ScrollViewInstance>(null);
  const ai = useAiEnabled();
  const q = s.questions.find((x) => x.id === order[index]);

  const finish = useCallback(async () => {
    setBusy(true);
    try {
      await outbox.flush((ev) => api.submitAnswers(ev));
      await api.finishSession(s.id);
      router.replace(`/resultat/${s.id}`);
    } catch (e) {
      setError(e instanceof OfflineError ? 'Du är offline. Svaren är sparade och skickas senare.' : e instanceof Error ? e.message : 'Fel');
      setBusy(false);
    }
  }, [api, s.id]);
  const left = useCountdown(s.config.timeLimitSec ? Date.parse(s.startedAt) + s.config.timeLimitSec * 1000 : null, finish);
  useEffect(() => {
    shownAt.current = Date.now();
    scroll.current?.scrollTo({ y: 0, animated: false });
  }, [index]);

  if (!q || done.size >= order.length) {
    return (
      <View style={{ padding: spacing.xl, gap: spacing.lg, alignItems: 'center' }}>
        <Mascot mood="celebrate" size={120} />
        <T size="xl" bold>Alla frågor besvarade!</T>
        {error && <T color={c.danger}>{error}</T>}
        <Button title="Se resultat" loading={busy} onPress={finish} style={{ alignSelf: 'stretch' }} />
      </View>
    );
  }

  async function check() {
    if (!q || !selected) return;
    setBusy(true);
    setError(null);
    const ev: AnswerEvent = {
      id: uuid(), sessionId: s.id, questionId: q.id, questionVersion: q.version, selectedOptionId: selected,
      timeSpentMs: Math.min(MAX_MS, Date.now() - shownAt.current), answeredAt: new Date().toISOString(),
    };
    try {
      const r = await api.submitAnswers([ev]);
      const g = r.graded[0]!;
      setFb({ ok: g.isCorrect, correct: g.correctOptionId, xp: g.xpAwarded });
      setXp((x) => x + r.xpGained);
      void Haptics.notificationAsync(g.isCorrect ? Haptics.NotificationFeedbackType.Success : Haptics.NotificationFeedbackType.Error);
      if (r.newAchievements.length) Alert.alert('🏆 Achievement upplåst!', r.newAchievements.map((a) => a.title).join('\n'));
    } catch (e) {
      if (e instanceof OfflineError) {
        await outbox.enqueue(ev);
        setFb({ ok: false, correct: '', xp: 0, offline: true });
      } else setError(e instanceof Error ? e.message : 'Fel');
    } finally {
      setBusy(false);
    }
  }
  function next() {
    const nd = new Set(done).add(q!.id);
    setDone(nd);
    setFb(null);
    setSelected(null);
    const n = order.findIndex((id, i) => i > index && !nd.has(id));
    if (n === -1) void finish();
    else setIndex(n);
  }
  function quit() {
    Alert.alert('Avsluta passet?', 'Besvarade frågor sparas.', [
      { text: 'Fortsätt träna', style: 'cancel' },
      {
        text: 'Avsluta',
        style: 'destructive',
        onPress: async () => {
          if (done.size === 0) {
            await api.abandonSession(s.id).catch(() => undefined);
            router.replace('/hem');
          } else await finish();
        },
      },
    ]);
  }

  return (
    <View style={{ flex: 1 }}>
      <Row style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
        <Button variant="ghost" title="✕" onPress={quit} style={{ paddingHorizontal: 8 }} />
        <View style={{ flex: 1 }}><Bar value={done.size / order.length} /></View>
        {left !== null && <Pill bg={left < 60 ? c.dangerSoft : undefined}>⏱ {formatClock(left)}</Pill>}
        {xp > 0 && <Pill bg={c.xpSoft}>+{xp} XP</Pill>}
      </Row>
      <ScrollView ref={scroll} contentContainerStyle={{ padding: spacing.lg, paddingBottom: 32 }}>
        <QuestionView
          question={q}
          passage={q.passageId ? s.passages.find((p) => p.id === q.passageId) : undefined}
          selected={selected}
          onSelect={(id) => !fb && setSelected(id)}
          reveal={fb && !fb.offline ? { correctOptionId: fb.correct } : null}
          disabled={!!fb || busy}
        />
        {error && <T color={c.danger}>{error}</T>}
        {fb && !fb.ok && !fb.offline && ai && q.provenance !== 'AI_GENERATED' && (
          <Reflect key={q.id} sessionId={s.id} questionId={q.id} />
        )}
      </ScrollView>
      {!fb ? (
        <View style={{ padding: spacing.lg }}>
          <Button title="Kontrollera" loading={busy} disabled={!selected} onPress={check} />
        </View>
      ) : (
        <View style={{ padding: spacing.lg, gap: spacing.md, backgroundColor: fb.ok || fb.offline ? c.successSoft : c.dangerSoft, borderTopWidth: 2, borderColor: fb.ok || fb.offline ? c.success : c.danger }}>
          <Row>
            <Mascot mood={fb.ok ? 'celebrate' : 'encourage'} size={48} />
            <View style={{ flex: 1 }}>
              <T size="lg" bold>{fb.offline ? 'Sparat offline' : fb.ok ? pickLine(MASCOT_LINES.correct, index) : pickLine(MASCOT_LINES.wrong, index)}</T>
              {!fb.ok && !fb.offline && <T size="sm">Rätt svar: {q.options.find((o) => o.id === fb.correct)?.label}</T>}
              {fb.offline && <T size="sm">Rättas när du är online.</T>}
            </View>
            {fb.xp > 0 && <Pill bg={c.xpSoft}>+{fb.xp} XP</Pill>}
          </Row>
          <Button title="Fortsätt" variant={fb.ok || fb.offline ? 'success' : 'danger'} onPress={next} />
        </View>
      )}
    </View>
  );
}

interface Draft {
  answers: Record<string, string | null>;
  times: Record<string, number>;
  pass: number;
  passStartedAt: number | null;
}

function Exam({ s }: { s: SessionPayload }) {
  const c = useColors();
  const api = getApi();
  const key = `hpq.exam.${s.id}`;
  const passes = s.passes ?? [{ pass: 1, part: 'verbal' as const, minutes: Math.round((s.config.timeLimitSec ?? 3300) / 60) }];
  const [draft, setDraft] = useState<Draft | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());
  useEffect(() => {
    AsyncStorage.getItem(key).then((raw) =>
      setDraft(raw ? (JSON.parse(raw) as Draft) : { answers: {}, times: {}, pass: passes[0]!.pass, passStartedAt: null }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (draft) void AsyncStorage.setItem(key, JSON.stringify(draft));
  }, [draft, key]);

  const passInfo = passes.find((p) => p.pass === draft?.pass) ?? passes[0]!;
  const passIdx = passes.indexOf(passInfo);
  const items = s.items.filter((i) => (i.pass ?? 1) === passInfo.pass);
  const q = s.questions.find((x) => x.id === items[index]?.questionId);

  const track = useCallback(() => {
    if (!q) return;
    const spent = Date.now() - shownAt.current;
    shownAt.current = Date.now();
    setDraft((d) => d && { ...d, times: { ...d.times, [q.id]: (d.times[q.id] ?? 0) + spent } });
  }, [q]);

  const submitAll = useCallback(async () => {
    if (!draft) return;
    setBusy(true);
    setError(null);
    try {
      const events: AnswerEvent[] = s.items
        .filter((i) => !(i.questionId in s.answered))
        .map((i) => ({
          id: uuid(), sessionId: s.id, questionId: i.questionId,
          questionVersion: s.questions.find((x) => x.id === i.questionId)!.version,
          selectedOptionId: draft.answers[i.questionId] ?? null,
          timeSpentMs: Math.min(MAX_MS, Math.round(draft.times[i.questionId] ?? 0)),
          answeredAt: new Date().toISOString(),
        }));
      for (let i = 0; i < events.length; i += 100) await api.submitAnswers(events.slice(i, i + 100));
      await api.finishSession(s.id);
      await AsyncStorage.removeItem(key);
      router.replace(`/resultat/${s.id}`);
    } catch (e) {
      setError(e instanceof OfflineError ? 'Offline – provet är sparat på telefonen. Försök igen med nät.' : e instanceof Error ? e.message : 'Fel');
      setBusy(false);
    }
  }, [api, draft, key, s]);

  const endPass = useCallback(() => {
    track();
    const nextPass = passes[passIdx + 1];
    if (nextPass) {
      setDraft((d) => d && { ...d, pass: nextPass.pass, passStartedAt: null });
      setIndex(0);
    } else void submitAll();
  }, [passIdx, passes, submitAll, track]);

  const left = useCountdown(draft?.passStartedAt ? draft.passStartedAt + passInfo.minutes * 60000 : null, endPass);
  if (!draft) return <Loading />;

  if (!draft.passStartedAt) {
    return (
      <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.lg, alignItems: 'center' }}>
        <Mascot mood={passIdx === 0 ? 'happy' : 'sleepy'} size={110} />
        <T size="xl" bold>{passIdx === 0 ? 'Redo för provet?' : 'Paus'}</T>
        <Card style={{ alignSelf: 'stretch' }}>
          <T bold>Provpass {passIdx + 1} av {passes.length}</T>
          <T muted>{passInfo.part === 'verbal' ? 'Verbal del' : 'Kvantitativ del'} · {items.length} uppgifter · {passInfo.minutes} min</T>
        </Card>
        <T size="sm" muted center>Rätt och fel visas först när provet är inlämnat. Du kan ändra svar inom provpasset.</T>
        <Button title={`Starta provpass ${passIdx + 1}`} style={{ alignSelf: 'stretch' }} onPress={() => { shownAt.current = Date.now(); setDraft({ ...draft, passStartedAt: Date.now() }); }} />
        {passIdx > 0 && <Button variant="ghost" title="Lämna in hela provet nu" loading={busy} onPress={submitAll} />}
        {error && <T color={c.danger}>{error}</T>}
      </ScrollView>
    );
  }
  if (!q) return <ErrorView message="Frågan kunde inte laddas" />;
  const go = (i: number) => {
    track();
    setIndex(Math.max(0, Math.min(items.length - 1, i)));
  };
  const answered = items.filter((i) => draft.answers[i.questionId]).length;
  return (
    <View style={{ flex: 1 }}>
      <Row style={{ paddingHorizontal: spacing.lg, paddingVertical: spacing.sm }}>
        <T size="sm" bold>Pass {passIdx + 1}/{passes.length}</T>
        <View style={{ flex: 1 }}><Bar value={answered / items.length} /></View>
        {left !== null && <Pill bg={left < 60 ? c.dangerSoft : undefined}>⏱ {formatClock(left)}</Pill>}
      </Row>
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
        <T size="sm" muted>Uppgift {index + 1} av {items.length}</T>
        <QuestionView
          question={q}
          passage={q.passageId ? s.passages.find((p) => p.id === q.passageId) : undefined}
          selected={draft.answers[q.id] ?? null}
          onSelect={(id) => setDraft({ ...draft, answers: { ...draft.answers, [q.id]: draft.answers[q.id] === id ? null : id } })}
        />
        <View style={styles.grid}>
          {items.map((it, i) => (
            <Choice key={it.questionId} label={String(i + 1)} selected={!!draft.answers[it.questionId]} onPress={() => go(i)} style={{ width: 46, padding: 8 }} />
          ))}
        </View>
        {error && <T color={c.danger}>{error}</T>}
      </ScrollView>
      <Row style={{ padding: spacing.lg }}>
        <Button variant="secondary" title="‹" disabled={index === 0} onPress={() => go(index - 1)} />
        <View style={{ flex: 1 }}>
          {index < items.length - 1 ? (
            <Button title="Nästa ›" onPress={() => go(index + 1)} />
          ) : (
            <Button
              variant="success"
              title="Lämna in provpass"
              loading={busy}
              onPress={() => Alert.alert('Lämna in provpasset?', 'Du kan inte gå tillbaka.', [{ text: 'Avbryt', style: 'cancel' }, { text: 'Lämna in', onPress: endPass }])}
            />
          )}
        </View>
      </Row>
    </View>
  );
}

export default function SessionScreen() {
  const c = useColors();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [s, setS] = useState<SessionPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => {
    setError(null);
    getApi()
      .getSession(id)
      .then((r) => {
        if (r.state === 'completed') router.replace(`/resultat/${id}`);
        else setS(r);
      })
      .catch((e) => setError(e instanceof Error ? e.message : 'Fel'));
  }, [id]);
  useEffect(load, [load]);
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }}>
      {s?.bankExhausted && <ExhaustedNote mode={s.mode} />}
      {s && adaptiveSummary(s.adaptive) ? (
        <T size="xs" muted style={{ paddingHorizontal: 16, paddingTop: 4 }}>
          🎚️ {adaptiveSummary(s.adaptive)}
        </T>
      ) : null}
      {error ? <View style={{ padding: 16 }}><ErrorView message={error} retry={load} /></View> : !s ? <Loading /> : s.config.immediateFeedback ? <Practice s={s} /> : <Exam s={s} />}
    </SafeAreaView>
  );
}

/** Visas när alla frågor i valda delprov redan besvarats nyligen. */
function ExhaustedNote({ mode }: { mode: SessionPayload['mode'] }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <View style={{ paddingHorizontal: 16, paddingTop: 8 }}>
      <Card>
        <T size="sm" bold>Du har gjort alla uppgifter i de här delproven nyligen.</T>
        <T size="sm" muted>
          {mode === 'ai_practice'
            ? 'Skapa fler AI-uppgifter under Träna för att få nya.'
            : 'Uppgifterna du får nu är repetition. Vill du ha nya kan du skapa AI-uppgifter under Träna, eller välja fler delprov.'}
        </T>
        <Button variant="ghost" title="Stäng" onPress={() => setOpen(false)} />
      </Card>
    </View>
  );
}
