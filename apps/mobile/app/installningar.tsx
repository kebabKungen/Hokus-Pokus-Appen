import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import { findProgram, formatHp, programTarget } from '@hpq/types';
import { ProgramPicker } from '@/Admission';
import { Button, Card, Choice, ErrorView, Loading, Screen, T, styles } from '@/components';
import { API_URL, getApi, supabase } from '@/client';
import { AiInstructionsCard, AiKeyCard } from '@/AiPractice';
import { AppearanceCard } from '@/AppearanceCard';
import { VersionCard } from '@/updates';
import { setAppearance, useColors } from '@/theme';
import { useData } from '@/use-data';

const TARGETS = [0.8, 1.0, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0];
const GOALS = [5, 10, 20, 40];

export default function Settings() {
  const c = useColors();
  const { data: p, error, loading, reload } = useData(() => getApi().getProfile());
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [target, setTarget] = useState(1.5);
  const [program, setProgram] = useState<string | null>(null);
  const [goal, setGoal] = useState(10);
  const [showGlobal, setShowGlobal] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    if (p) {
      setUsername(p.username);
      setDisplayName(p.displayName ?? '');
      setTarget(p.targetScore);
      setProgram(p.targetProgram);
      setGoal(p.dailyGoalQuestions);
      setShowGlobal(!p.hideFromGlobal);
    }
  }, [p]);
  if (loading && !p) return <Loading />;
  if (!p) return <Screen><ErrorView message={error ?? ''} retry={reload} /></Screen>;

  async function save() {
    setMsg(null);
    try {
      await getApi().updateProfile({ username, displayName: displayName.trim(), targetScore: target, targetProgram: program, dailyGoalQuestions: goal, hideFromGlobal: !showGlobal });
      setMsg('Sparat!');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Fel');
    }
  }
  function remove() {
    Alert.alert('Radera konto?', 'All din data tas bort permanent.', [
      { text: 'Avbryt', style: 'cancel' },
      {
        text: 'Radera',
        style: 'destructive',
        onPress: async () => {
          const token = (await supabase().auth.getSession()).data.session?.access_token;
          await fetch(`${API_URL}/api/account`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
          setAppearance(null);
          await supabase().auth.signOut();
          router.replace('/login');
        },
      },
    ]);
  }
  return (
    <Screen>
      <Button variant="ghost" title="← Tillbaka" onPress={() => router.back()} style={{ alignSelf: 'flex-start' }} />
      <T size="xxl" bold>Inställningar</T>
      <Card>
        <T bold>Användarnamn</T>
        <TextInput value={username} onChangeText={setUsername} autoCapitalize="none" style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.surfaceMuted }} />
        <T bold>Visningsnamn</T>
        <T size="xs" muted>Det namn dina vänner ser.</T>
        <TextInput value={displayName} onChangeText={setDisplayName} maxLength={40} accessibilityLabel="Visningsnamn" style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.surfaceMuted }} />
        <T bold>Program du siktar på</T>
        <T size="xs" muted>Målet sätts till programmets antagningsgräns + 0,20.</T>
        <ProgramPicker
          value={program}
          onChange={(code) => {
            setProgram(code);
            const pr = findProgram(code);
            if (pr) setTarget(programTarget(pr));
          }}
        />
        <Button variant="ghost" title="Var kan jag komma in? ›" onPress={() => router.push('/antagning')} style={{ alignSelf: 'flex-start' }} />
        <T bold>Målpoäng {formatHp(target)}</T>
        <View style={styles.grid}>
          {TARGETS.map((t) => <Choice key={t} label={formatHp(t)} selected={target === t} onPress={() => setTarget(t)} style={{ width: '18%' }} />)}
        </View>
        <T bold>Dagligt mål</T>
        <View style={styles.grid}>
          {GOALS.map((g) => <Choice key={g} label={String(g)} selected={goal === g} onPress={() => setGoal(g)} style={{ width: '23%' }} />)}
        </View>
        <T bold>Global topplista</T>
        <T size="xs" muted>Andra ser då ditt namn, minuter, XP och rätt svar. Aldrig e-post.</T>
        <View style={styles.grid}>
          <Choice label="Visa mig" selected={showGlobal} onPress={() => setShowGlobal(true)} style={{ width: '48%' }} />
          <Choice label="Dölj mig" selected={!showGlobal} onPress={() => setShowGlobal(false)} style={{ width: '48%' }} />
        </View>
        {msg && <T bold>{msg}</T>}
        <Button title="Spara" onPress={save} />
      </Card>
      <AppearanceCard initial={p.appearance} owned={p.ownedItems} />
      <AiKeyCard />
      <AiInstructionsCard />
      <VersionCard />
      <Button variant="danger" title="Radera konto" onPress={remove} />
    </Screen>
  );
}
