import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import type { AiKeyStatus, AiQuestionOverview, AiSection } from '@hpq/core';
import { SECTIONS } from '@hpq/types';
import { Button, Card, Choice, Pill, Row, T, styles } from '@/components';
import { getApi } from '@/client';
import { useStartSession } from '@/start';
import { useColors } from '@/theme';

/** Inställningar: användarens egen Anthropic-nyckel. Nyckeln visas aldrig igen efter att den sparats. */
export function AiKeyCard() {
  const c = useColors();
  const [status, setStatus] = useState<AiKeyStatus | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi().getAiKey().then(setStatus).catch(() => setStatus(null));
  }, []);
  if (!status) return null;

  async function save() {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      setStatus(await getApi().saveAiKey(key.trim()));
      setKey('');
      setMsg('Nyckeln är kontrollerad och sparad krypterat.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte spara nyckeln');
    } finally {
      setBusy(false);
    }
  }
  function remove() {
    Alert.alert('Ta bort AI-nyckeln?', 'Uppgifter du redan skapat finns kvar.', [
      { text: 'Avbryt', style: 'cancel' },
      {
        text: 'Ta bort',
        style: 'destructive',
        onPress: async () => {
          setStatus(await getApi().deleteAiKey());
          setMsg('Nyckeln är borttagen.');
        },
      },
    ]);
  }
  return (
    <Card>
      <T bold>Egen AI-nyckel</T>
      <T size="sm" muted>
        Med en egen nyckel från Anthropic (Claude) kan du skapa nya övningsuppgifter och få förklaringar. Kostnaden dras från ditt
        eget Anthropic-konto. Nyckeln sparas krypterad och visas aldrig igen.
      </T>
      {!status.available ? (
        <T size="sm" muted>Egna AI-nycklar är inte aktiverade på servern.</T>
      ) : (
        <>
          {status.configured && (
            <Row>
              <Pill>🔑 Sparad (…{status.last4})</Pill>
              <Button variant="ghost" title="Ta bort" disabled={busy} onPress={remove} />
            </Row>
          )}
          <TextInput
            value={key}
            onChangeText={setKey}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={status.configured ? 'Byt till en ny nyckel (sk-ant-…)' : 'sk-ant-…'}
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Anthropic API-nyckel"
            style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.surfaceMuted }}
          />
          <Button variant="secondary" title="Spara nyckel" loading={busy} disabled={key.trim().length < 20} onPress={save} />
        </>
      )}
      {err && <T color={c.danger} bold>{err}</T>}
      {msg && <T bold>{msg}</T>}
    </Card>
  );
}

/** Träna: skapa egna AI-uppgifter och öva på dem. */
export function AiPracticeCard() {
  const c = useColors();
  const { start, busy: starting, error: startError } = useStartSession();
  const [key, setKey] = useState<AiKeyStatus | null>(null);
  const [overview, setOverview] = useState<AiQuestionOverview | null>(null);
  const [section, setSection] = useState<AiSection>('XYZ');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi().getAiKey().then(setKey).catch(() => setKey(null));
    getApi().aiQuestions().then(setOverview).catch(() => setOverview(null));
  }, []);
  if (!key?.available || !overview) return null;

  async function generate() {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await getApi().generateAiQuestions({ section, count: 5 });
      setOverview((o) => (o ? { ...o, bySection: r.bySection, total: Object.values(r.bySection).reduce((a, b) => a + b, 0) } : o));
      setMsg(
        r.created > 0
          ? `${r.created} nya uppgifter skapade${r.rejected ? ` (${r.rejected} förkastades av kontrollen)` : ''}.`
          : `Inga uppgifter klarade kontrollen${r.reasons.length ? ` (${r.reasons.join(', ')})` : ''}. Försök igen.`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte skapa uppgifter');
    } finally {
      setBusy(false);
    }
  }
  const have = overview.bySection[section] ?? 0;
  return (
    <Card>
      <T bold>🤖 AI-övning</T>
      <T size="sm" muted>Egna uppgifter skrivna av AI. Hålls skilda från riktiga prov och räknas inte in i statistik eller poäng.</T>
      <View style={styles.grid}>
        {overview.sections.map((s) => (
          <Choice key={s} label={`${SECTIONS[s].label} (${overview.bySection[s] ?? 0})`} selected={section === s} onPress={() => setSection(s)} style={{ width: '31%' }} />
        ))}
      </View>
      {!key.configured ? (
        <>
          <T size="sm" muted>Lägg in din egen AI-nyckel under Inställningar för att skapa uppgifter.</T>
          <Button variant="ghost" title="Till inställningar" onPress={() => router.push('/installningar')} />
        </>
      ) : (
        <Button variant="secondary" title={busy ? 'Skapar och kontrollerar… (kan ta en minut)' : `Skapa 5 nya ${SECTIONS[section].label}-uppgifter`} loading={busy} onPress={generate} />
      )}
      <Button
        title={`Öva på mina ${SECTIONS[section].label}-uppgifter (${have})`}
        disabled={starting || have === 0}
        onPress={() => start({ mode: 'ai_practice', sections: [section], questionCount: Math.min(10, have) || 1 })}
      />
      {msg && <T bold>{msg}</T>}
      {(err || startError) && <T color={c.danger}>{err ?? startError}</T>}
    </Card>
  );
}

/** Märkning av AI-genererade uppgifter, med möjlighet att rapportera fel. */
export function AiBadge({ questionId }: { questionId: string }) {
  const c = useColors();
  const [done, setDone] = useState(false);
  function report() {
    Alert.alert('Rapportera fel?', 'Uppgiften tas bort ur din AI-övning.', [
      { text: 'Avbryt', style: 'cancel' },
      {
        text: 'Rapportera',
        onPress: () => {
          getApi().reportAiQuestion(questionId).then(() => setDone(true)).catch(() => Alert.alert('Kunde inte rapportera', 'Försök igen.'));
        },
      },
    ]);
  }
  return (
    <View style={{ gap: 4 }}>
      <Pill bg={c.xpSoft}>🤖 AI-genererad – kan innehålla fel</Pill>
      {done ? <T size="xs" muted>Rapporterad – visas inte igen</T> : <Button variant="ghost" title="Rapportera fel" onPress={report} />}
    </View>
  );
}
