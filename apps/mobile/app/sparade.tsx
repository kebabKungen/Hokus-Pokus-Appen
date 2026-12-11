import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import { SECTIONS, SECTION_CODES, type SectionCode } from '@hpq/types';
import type { SavedQuestionItem } from '@hpq/core';
import { Button, Card, ErrorView, Loading, Row, Screen, SectionPill, T } from '@/components';
import { getApi } from '@/client';
import { ExplanationCard } from '@/Explain';
import { QuestionView } from '@/QuestionView';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

const savedDate = (iso: string) => {
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1} ${d.getFullYear()}`;
};

/** En sparad fråga: frågan med facit, sparad förklaring och egen anteckning. */
function SavedCard({ item, onRemoved, onNote }: { item: SavedQuestionItem; onRemoved: () => void; onNote: (note: string | null) => void }) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState(item.note ?? '');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const q = item.question;
  const dirty = note.trim() !== (item.note ?? '');

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : 'Något gick fel', error: true });
    } finally {
      setBusy(false);
    }
  }
  const saveNote = () =>
    run(async () => {
      const next = note.trim() || null;
      await getApi().updateSavedNote(item.questionId, next);
      onNote(next);
      setMsg({ text: 'Anteckningen är sparad' });
    });
  const remove = () =>
    run(async () => {
      await getApi().removeSaved(item.questionId);
      onRemoved();
    });

  const status = item.selectedOptionId === null ? '⚪' : item.selectedOptionId === item.correctOptionId ? '✅' : '❌';
  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Row>
          <T>{status}</T>
          <SectionPill section={q.section} />
          <T size="sm" style={{ flex: 1 }}>
            {q.stem.length > 60 ? `${q.stem.slice(0, 60)}…` : q.stem}
          </T>
          {item.explanation ? <T>✨</T> : null}
        </Row>
      </Pressable>
      {!open && item.note ? (
        <T size="sm" muted>
          📝 {item.note}
        </T>
      ) : null}
      {open && (
        <View style={{ gap: 10 }}>
          <QuestionView
            question={q}
            passage={item.passage ?? undefined}
            selected={item.selectedOptionId}
            onSelect={() => undefined}
            reveal={item.correctOptionId ? { correctOptionId: item.correctOptionId } : null}
            disabled
          />
          {item.explanation ? (
            <ExplanationCard x={item.explanation} />
          ) : (
            <T size="sm" muted>
              Ingen förklaring sparad. Tryck på ✨ Förklara i genomgången efter ett pass och spara igen för att lägga till en.
            </T>
          )}
          <T size="sm" bold>
            Egen anteckning
          </T>
          <TextInput
            value={note}
            onChangeText={setNote}
            multiline
            maxLength={500}
            editable={!busy}
            placeholder="T.ex. vad du ska tänka på nästa gång"
            placeholderTextColor={c.textMuted}
            accessibilityLabel="Egen anteckning"
            style={{
              minHeight: 64,
              borderWidth: 2,
              borderColor: c.border,
              borderRadius: 12,
              padding: 10,
              color: c.text,
              backgroundColor: c.surfaceMuted,
              textAlignVertical: 'top',
            }}
          />
          <Button title="Spara anteckning" disabled={busy || !dirty} onPress={saveNote} />
          <Button variant="ghost" title="Ta bort från sparade" disabled={busy} onPress={remove} />
          <T size="xs" muted>
            Sparad {savedDate(item.savedAt)}
          </T>
          {msg ? (
            <T size="sm" color={msg.error ? c.danger : undefined}>
              {msg.text}
            </T>
          ) : null}
        </View>
      )}
    </Card>
  );
}

export default function SavedScreen() {
  const { data, error, loading, reload, setData } = useData(() => getApi().getSaved());
  const [section, setSection] = useState<SectionCode | null>(null);
  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorView message={error ?? ''} retry={reload} />
      </Screen>
    );

  const present = SECTION_CODES.filter((code) => data.items.some((i) => i.question.section === code));
  const items = section ? data.items.filter((i) => i.question.section === section) : data.items;
  const update = (questionId: string, change: (i: SavedQuestionItem) => SavedQuestionItem | null) =>
    setData({
      items: data.items.map((i) => (i.questionId === questionId ? change(i) : i)).filter((i): i is SavedQuestionItem => i !== null),
    });

  return (
    <Screen>
      <Row>
        <Button variant="secondary" title="← Tillbaka" onPress={() => router.back()} />
      </Row>
      <T size="xxl" bold>
        Sparade frågor
      </T>
      {data.items.length === 0 ? (
        <Card style={{ alignItems: 'center' }}>
          <T size="xxl">🔖</T>
          <T bold center>
            Inga sparade frågor än
          </T>
          <T size="sm" muted center>
            Öppna en fråga i genomgången efter ett pass och tryck på 🔖 Spara. Har du hämtat en AI-förklaring sparas den också.
          </T>
        </Card>
      ) : (
        <>
          <T size="sm" muted>
            {data.items.length} {data.items.length === 1 ? 'sparad fråga' : 'sparade frågor'}. Tryck på en fråga för att se den med facit,
            förklaring och din anteckning.
          </T>
          {present.length > 1 && (
            <Row style={{ flexWrap: 'wrap' }} gap={6}>
              <Button variant={section === null ? 'primary' : 'secondary'} title="Alla" onPress={() => setSection(null)} />
              {present.map((code) => (
                <Button
                  key={code}
                  variant={section === code ? 'primary' : 'secondary'}
                  title={SECTIONS[code].label}
                  onPress={() => setSection(code)}
                />
              ))}
            </Row>
          )}
          {items.map((item) => (
            <SavedCard
              key={item.questionId}
              item={item}
              onRemoved={() => update(item.questionId, () => null)}
              onNote={(note) => update(item.questionId, (i) => ({ ...i, note }))}
            />
          ))}
        </>
      )}
    </Screen>
  );
}
