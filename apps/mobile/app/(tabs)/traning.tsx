import { router } from 'expo-router';
import { useState } from 'react';
import { Switch, View } from 'react-native';
import { SECTIONS, SECTIONS_BY_PART, SECTION_CODES, type SectionCode } from '@hpq/types';
import { Button, Card, Choice, Row, Screen, T, styles } from '@/components';
import { AiPracticeCard } from '@/AiPractice';
import { useStartSession } from '@/start';
import { useColors } from '@/theme';

const COUNTS = [5, 10, 20, 40];

export default function Training() {
  const c = useColors();
  const { start, busy, error } = useStartSession();
  const [sections, setSections] = useState<SectionCode[]>(['XYZ']);
  const [count, setCount] = useState(10);
  const [timed, setTimed] = useState(false);
  const toggle = (s: SectionCode) =>
    setSections((cur) => (cur.includes(s) ? (cur.length > 1 ? cur.filter((x) => x !== s) : cur) : [...cur, s]));
  return (
    <Screen>
      <T size="xxl" bold>Träna</T>
      <Card>
        <T bold>⚡ Snabbträning</T>
        <T size="sm" muted>10 blandade frågor, anpassade efter din nivå</T>
        <Button title="Starta" disabled={busy} onPress={() => start({ mode: 'quick', questionCount: 10 })} />
      </Card>
      <Card>
        <T bold>🎯 Riktad träning</T>
        <T size="sm" muted>Fokus på delproven där du kan vinna mest poäng, på rätt nivå</T>
        <Button variant="secondary" title="Starta" disabled={busy} onPress={() => start({ mode: 'targeted', questionCount: 15 })} />
      </Card>
      <Card>
        <T bold>📜 Helt prov</T>
        <T size="sm" muted>Provlika förhållanden med provpass och tid</T>
        <Button variant="secondary" title="Välj prov" onPress={() => router.push('/prov')} />
      </Card>
      {error && <T color={c.danger}>{error}</T>}
      <Card>
        <T bold>🔖 Sparade frågor</T>
        <T size="sm" muted>Frågor och förklaringar du sparat för att gå igenom igen</T>
        <Button variant="secondary" title="Visa sparade" onPress={() => router.push('/sparade')} />
      </Card>
      <AiPracticeCard />
      <Card>
        <T size="lg" bold>Välj delprov</T>
        {(['verbal', 'quant'] as const).map((part) => (
          <View key={part} style={{ gap: 6 }}>
            <T size="xs" bold muted>{part === 'verbal' ? 'VERBAL DEL' : 'KVANTITATIV DEL'}</T>
            <View style={styles.grid}>
              {SECTIONS_BY_PART[part].map((s) => (
                <Choice key={s} label={SECTIONS[s].label} selected={sections.includes(s)} onPress={() => toggle(s)} style={{ width: '23%' }} />
              ))}
            </View>
          </View>
        ))}
        <Row>
          <Button variant="ghost" title="Alla" onPress={() => setSections([...SECTION_CODES])} />
          <Button variant="ghost" title="Verbal" onPress={() => setSections([...SECTIONS_BY_PART.verbal])} />
          <Button variant="ghost" title="Kvant" onPress={() => setSections([...SECTIONS_BY_PART.quant])} />
        </Row>
        <T size="xs" bold muted>ANTAL FRÅGOR</T>
        <View style={styles.grid}>
          {COUNTS.map((n) => (
            <Choice key={n} label={String(n)} selected={count === n} onPress={() => setCount(n)} style={{ width: '23%' }} />
          ))}
        </View>
        <Row style={{ justifyContent: 'space-between' }}>
          <T>Tidsbegränsat (provtakt)</T>
          <Switch value={timed} onValueChange={setTimed} trackColor={{ true: c.primary, false: c.border }} />
        </Row>
        <Button title="Starta" loading={busy} onPress={() => start({ mode: timed ? 'timed' : 'quick', sections, questionCount: count })} />
      </Card>
      <Card>
        <T bold>🔁 Repetera fel</T>
        <T size="sm" muted>Frågor du svarade fel på senast, i delproven du valt ovan</T>
        <Button variant="secondary" title="Repetera" disabled={busy} onPress={() => start({ mode: 'review', sections, questionCount: count })} />
      </Card>
    </Screen>
  );
}
