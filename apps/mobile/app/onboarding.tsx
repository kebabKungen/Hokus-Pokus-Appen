import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput, View } from 'react-native';
import { findProgram, formatHp, programTarget } from '@hpq/types';
import { ProgramPicker } from '@/Admission';
import { Bar, Button, Card, Choice, Mascot, Row, Screen, T, styles } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';

const TARGETS = [0.8, 1.0, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0];
const GOALS = [
  { n: 5, label: 'Lugnt' },
  { n: 10, label: 'Lagom' },
  { n: 20, label: 'Seriöst' },
  { n: 40, label: 'Intensivt' },
];

export default function Onboarding() {
  const c = useColors();
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [target, setTarget] = useState(1.5);
  const [program, setProgram] = useState<string | null>(null);
  const [goal, setGoal] = useState(10);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lines = ['Hej! Jag är Pokus. Vad ska jag kalla dig?', 'Vilket resultat siktar du på?', 'Hur mycket vill du träna varje dag?'];

  async function finish() {
    setBusy(true);
    try {
      await getApi().updateProfile({
        ...(username ? { username } : {}),
        targetScore: target,
        ...(program ? { targetProgram: program } : {}),
        dailyGoalQuestions: goal,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Stockholm',
        onboardingCompleted: true,
      });
      router.replace('/hem');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Fel');
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Bar value={(step + 1) / 3} />
      <Row>
        <Mascot mood="celebrate" size={64} />
        <Card style={{ flex: 1 }}><T bold>{lines[step]}</T></Card>
      </Row>
      {step === 0 && (
        <TextInput
          value={username}
          onChangeText={setUsername}
          placeholder="t.ex. trollkarlen_99"
          placeholderTextColor={c.textMuted}
          autoCapitalize="none"
          maxLength={24}
          style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, fontSize: 16, color: c.text, backgroundColor: c.surfaceMuted }}
        />
      )}
      {step === 1 && (
        <View style={{ gap: 8 }}>
          <T bold>Välj ett program – så sätter vi målet åt dig</T>
          <ProgramPicker
            value={program}
            onChange={(code) => {
              setProgram(code);
              const p = findProgram(code);
              if (p) setTarget(programTarget(p));
            }}
          />
          {program && (
            <T size="sm">
              Ditt mål: {formatHp(target)} (gränsen {formatHp(findProgram(program)!.hpCutoff)} + 0,20 i marginal).
            </T>
          )}
          <T size="sm" muted>
            Eller välj målet själv:
          </T>
          <View style={styles.grid}>
            {TARGETS.map((t) => (
              <Choice
                key={t}
                label={formatHp(t)}
                selected={target === t}
                onPress={() => {
                  setTarget(t);
                  setProgram(null);
                }}
                style={{ width: '18%' }}
              />
            ))}
          </View>
        </View>
      )}
      {step === 2 && (
        <View style={{ gap: 8 }}>
          {GOALS.map((g) => (
            <Choice key={g.n} label={g.label} sub={`${g.n} frågor per dag`} selected={goal === g.n} onPress={() => setGoal(g.n)} />
          ))}
        </View>
      )}
      {error && <T color={c.danger}>{error}</T>}
      <Button title={step < 2 ? 'Fortsätt' : 'Börja träna'} loading={busy} onPress={() => (step < 2 ? setStep(step + 1) : finish())} />
      {step > 0 && <Button variant="ghost" title="Tillbaka" onPress={() => setStep(step - 1)} />}
    </Screen>
  );
}
