import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import type { AiKeyStatus, AiQuestionOverview, AiSection } from '@hpq/core';
import { AI_INSTRUCTIONS_MAX, AI_KEY_HINTS, AI_PROVIDER_LABELS, AI_PROVIDERS, SECTIONS, type AiProviderId } from '@hpq/types';
import { Button, Card, Choice, Pill, Row, T, styles } from '@/components';
import { getApi } from '@/client';
import { resetAiEnabled } from '@/Explain';
import { useStartSession } from '@/start';
import { useColors } from '@/theme';

/** Inställningar: användarens egen AI-nyckel (Claude, ChatGPT eller Gemini). Nyckeln visas aldrig igen efter att den sparats. */
export function AiKeyCard() {
  const c = useColors();
  const [status, setStatus] = useState<AiKeyStatus | null>(null);
  const [provider, setProvider] = useState<AiProviderId>('anthropic');
  const [key, setKey] = useState('');
  const [models, setModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi()
      .getAiKey()
      .then((s) => {
        setStatus(s);
        if (s.provider) setProvider(s.provider);
      })
      .catch(() => setStatus(null));
  }, []);
  if (!status) return null;

  async function run(action: () => Promise<AiKeyStatus>, ok: string) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      setStatus(await action());
      resetAiEnabled();
      setMsg(ok);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Något gick fel');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save() {
    if (await run(() => getApi().saveAiKey({ provider, apiKey: key.trim() }), 'Nyckeln är kontrollerad och sparad krypterat.')) {
      setKey('');
      setModels(null);
    }
  }
  function remove() {
    Alert.alert('Ta bort AI-nyckeln?', 'Uppgifter du redan skapat finns kvar.', [
      { text: 'Avbryt', style: 'cancel' },
      {
        text: 'Ta bort',
        style: 'destructive',
        onPress: async () => {
          if (await run(() => getApi().deleteAiKey(), 'Nyckeln är borttagen.')) setModels(null);
        },
      },
    ]);
  }
  async function loadModels() {
    setBusy(true);
    setErr(null);
    try {
      setModels((await getApi().listAiModels()).models);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte hämta modellerna');
    } finally {
      setBusy(false);
    }
  }
  const hint = AI_KEY_HINTS[provider];
  return (
    <Card>
      <T bold>Egen AI-nyckel</T>
      <T size="sm" muted>
        Med en egen nyckel från Anthropic (Claude), OpenAI (ChatGPT) eller Google (Gemini) kan du skapa nya övningsuppgifter,
        få förklaringar och reflektera med AI efter fel svar. Kostnaden dras från ditt eget konto hos leverantören. Nyckeln
        sparas krypterad och visas aldrig igen.
      </T>
      {!status.available ? (
        <T size="sm" muted>Egna AI-nycklar är inte aktiverade på servern.</T>
      ) : (
        <>
          {status.configured && status.provider && (
            <View style={{ gap: 8 }}>
              <Row>
                <Pill>🔑 {AI_PROVIDER_LABELS[status.provider]} · …{status.last4}</Pill>
                <Button variant="ghost" title="Ta bort" disabled={busy} onPress={remove} />
              </Row>
              <T size="sm">Modell: <T size="sm" bold>{status.model}</T></T>
              {models ? (
                <View style={{ gap: 6 }}>
                  {models.slice(0, 12).map((m) => (
                    <Choice
                      key={m}
                      label={m}
                      selected={status.model === m}
                      onPress={() => void run(() => getApi().setAiModel(m), `Modellen är bytt till ${m}.`)}
                    />
                  ))}
                </View>
              ) : (
                <Button variant="ghost" title="Byt modell" disabled={busy} onPress={loadModels} />
              )}
            </View>
          )}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {AI_PROVIDERS.map((p) => (
              <Choice key={p} label={AI_PROVIDER_LABELS[p]} selected={provider === p} onPress={() => setProvider(p)} style={{ width: '48%' }} />
            ))}
          </View>
          <TextInput
            value={key}
            onChangeText={setKey}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={`${status.configured ? 'Byt till en ny nyckel' : 'Nyckel'} (${hint.prefix}…)`}
            placeholderTextColor={c.textMuted}
            accessibilityLabel={`API-nyckel för ${AI_PROVIDER_LABELS[provider]}`}
            style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.surfaceMuted }}
          />
          <T size="xs" muted>Skapa en nyckel på {hint.where}. Den förvalda modellen kan bytas efteråt.</T>
          <Button variant="secondary" title="Spara nyckel" loading={busy} disabled={key.trim().length < 20} onPress={save} />
        </>
      )}
      {err && <T color={c.danger} bold>{err}</T>}
      {msg && <T bold>{msg}</T>}
    </Card>
  );
}

/** Inställningar: hur användarens AI ska bete sig (gäller förklaringar, reflektion och AI-uppgifter). */
export function AiInstructionsCard() {
  const c = useColors();
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi()
      .getAiInstructions()
      .then((r) => {
        setText(r.instructions);
        setSaved(r.instructions);
      })
      .catch(() => setText(null));
  }, []);
  if (text === null) return null;
  async function save() {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await getApi().saveAiInstructions(text ?? '');
      setText(r.instructions);
      setSaved(r.instructions);
      setMsg(r.instructions ? 'Sparat. AI:n följer dina önskemål från och med nu.' : 'Instruktionen är borttagen.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte spara');
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <T bold>Din AI</T>
      <T size="sm" muted>
        Beskriv hur AI:n ska förklara och prata med dig. Det gäller förklaringar, reflektion och AI-uppgifter. Facit ändras aldrig
        av det du skriver här.
      </T>
      <TextInput
        value={text}
        onChangeText={setText}
        multiline
        maxLength={AI_INSTRUCTIONS_MAX}
        placeholder="T.ex. Förklara kort och använd vardagliga exempel. Ställ en fråga i taget."
        placeholderTextColor={c.textMuted}
        accessibilityLabel="Din AI-instruktion"
        style={{ minHeight: 96, textAlignVertical: 'top', borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.surfaceMuted }}
      />
      <T size="xs" muted>{text.length}/{AI_INSTRUCTIONS_MAX}</T>
      <Button variant="secondary" title="Spara" loading={busy} disabled={text.trim() === saved} onPress={save} />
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
          ? section === 'ELF'
            ? `En ny ELF-text med ${r.created} frågor skapad${r.rejected ? ` (${r.rejected} frågor förkastades av kontrollen)` : ''}.`
            : `${r.created} nya uppgifter skapade${r.rejected ? ` (${r.rejected} förkastades av kontrollen)` : ''}.`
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
        <Button variant="secondary" title={busy ? 'Skapar och kontrollerar… (kan ta en minut)' : section === 'ELF' ? 'Skapa en ny ELF-text med frågor' : `Skapa 5 nya ${SECTIONS[section].label}-uppgifter`} loading={busy} onPress={generate} />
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
