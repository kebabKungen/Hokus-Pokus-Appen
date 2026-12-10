import { useState } from 'react';
import { TextInput, View } from 'react-native';
import type { ReflectionTurn } from '@hpq/core';
import { spacing } from '@hpq/ui';
import { Button, Row, T } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';

/** Samma gräns som servern (REFLECTION_MAX_TURNS). */
const MAX_TURNS = 12;

/**
 * Reflektera med AI efter ett fel svar: ett kort samtal där AI:n hjälper dig att
 * hitta var resonemanget gick fel. Samtalet sparas inte och påverkar inte XP.
 */
export function Reflect({ sessionId, questionId }: { sessionId: string; questionId: string }) {
  const c = useColors();
  const [turns, setTurns] = useState<ReflectionTurn[] | null>(null);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(next: ReflectionTurn[]) {
    setBusy(true);
    setError(null);
    try {
      const r = await getApi().reflect(sessionId, questionId, next);
      setTurns([...next, { role: 'assistant', content: r.reply }]);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Något gick fel');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function send() {
    const msg = text.trim();
    if (!msg || !turns) return;
    const next: ReflectionTurn[] = [...turns, { role: 'user', content: msg }];
    setTurns(next);
    setText('');
    if (!(await ask(next))) {
      setTurns(turns);
      setText(msg);
    }
  }

  if (!turns) {
    return (
      <View style={{ gap: 6, marginTop: spacing.md }}>
        <Button variant="secondary" title="🤔 Reflektera med AI" loading={busy} onPress={() => void ask([])} />
        {error && <T size="sm" color={c.danger}>{error}</T>}
      </View>
    );
  }
  const full = turns.length >= MAX_TURNS;
  return (
    <View style={{ gap: 8, marginTop: spacing.md, padding: spacing.md, borderWidth: 2, borderColor: c.border, borderRadius: 16, backgroundColor: c.surface }}>
      <Row>
        <T bold style={{ flex: 1 }}>🤔 Reflektera med AI</T>
        <Button variant="ghost" title="Stäng" disabled={busy} onPress={() => setTurns(null)} />
      </Row>
      {turns.map((t, i) => (
        <View
          key={i}
          style={{
            alignSelf: t.role === 'assistant' ? 'flex-start' : 'flex-end',
            maxWidth: '88%',
            padding: 10,
            borderRadius: 14,
            backgroundColor: t.role === 'assistant' ? c.surfaceMuted : c.primarySoft,
          }}
        >
          <T size="sm">{t.content}</T>
        </View>
      ))}
      {busy && <T size="sm" muted>Tänker…</T>}
      {full ? (
        <T size="sm" muted>Samtalet är slut. Stäng och öppna igen för att börja om.</T>
      ) : (
        <View style={{ gap: 6 }}>
          <TextInput
            value={text}
            onChangeText={setText}
            multiline
            maxLength={1500}
            editable={!busy}
            placeholder="Skriv hur du tänkte eller fråga något…"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Ditt meddelande"
            style={{ minHeight: 44, borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 10, color: c.text, backgroundColor: c.surfaceMuted }}
          />
          <Button title="Skicka" disabled={busy || !text.trim()} onPress={send} />
        </View>
      )}
      {error && <T size="sm" color={c.danger}>{error}</T>}
      <T size="xs" muted>AI:n kan formulera sig fel. Facit är alltid det rätta svaret. Samtalet sparas inte.</T>
    </View>
  );
}
