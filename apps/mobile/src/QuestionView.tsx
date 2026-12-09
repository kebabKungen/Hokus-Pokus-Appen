import { useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { AiBadge } from '@/AiPractice';
import { SECTIONS, type Passage, type Question, type QuestionMedia } from '@hpq/types';
import { radii, spacing } from '@hpq/ui';
import { Card, Pill, Row, SectionPill, T } from './components';
import { useColors } from './theme';

function Media({ m }: { m: QuestionMedia }) {
  const c = useColors();
  if (m.table) {
    return (
      <ScrollView horizontal>
        <View>
          {m.table.caption ? <T size="sm" bold>{m.table.caption}</T> : null}
          {[m.table.columns, ...m.table.rows].map((r, i) => (
            <View key={i} style={{ flexDirection: 'row' }}>
              {r.map((cell, j) => (
                <Text
                  key={j}
                  style={{ minWidth: 80, padding: 6, borderWidth: 1, borderColor: c.border, color: c.text, fontWeight: i === 0 ? '800' : '400', backgroundColor: i === 0 ? c.surfaceMuted : undefined }}
                >
                  {cell ?? ''}
                </Text>
              ))}
            </View>
          ))}
          {m.table.note ? <T size="xs" muted>{m.table.note}</T> : null}
        </View>
      </ScrollView>
    );
  }
  if (!m.path) return null;
  const ratio = m.width && m.height ? m.width / m.height : 1.4;
  // Tryck för att öppna bilden i full storlek (zoombar) – täta DTK-tabeller blir annars svårlästa.
  const uri = m.path;
  return (
    <Pressable onPress={() => void Linking.openURL(uri)} accessibilityRole="imagebutton" accessibilityLabel={m.alt} accessibilityHint="Öppnar bilden i full storlek">
      <Image source={{ uri }} style={{ width: '100%', maxWidth: m.width, aspectRatio: ratio, borderRadius: 8, backgroundColor: '#fff' }} resizeMode="contain" />
    </Pressable>
  );
}

/** Enkel markdown: **fet** och *kursiv*. */
export function Rich({ text, size = 16, weight = '400' }: { text: string; size?: number; weight?: '400' | '600' }) {
  const c = useColors();
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
  return (
    <Text style={{ fontSize: size, color: c.text, fontWeight: weight, lineHeight: size * 1.45 }}>
      {parts.map((p, i) =>
        p.startsWith('**') ? <Text key={i} style={{ fontWeight: '800' }}>{p.slice(2, -2)}</Text> : p.startsWith('*') && p.length > 2 ? <Text key={i} style={{ fontStyle: 'italic' }}>{p.slice(1, -1)}</Text> : p,
      )}
    </Text>
  );
}

function PassageView({ passage }: { passage: Passage }) {
  const [open, setOpen] = useState(true);
  return (
    <Card>
      <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <T bold>{passage.title ?? 'Text'}</T>
          <T muted>{open ? '▴' : '▾'}</T>
        </Row>
      </Pressable>
      {open && (
        <>
          <Rich text={passage.body} size={15} />
          {passage.media.map((m) => <Media key={m.id} m={m} />)}
          {passage.sourceNote ? <T size="xs" muted>{passage.sourceNote}</T> : null}
        </>
      )}
    </Card>
  );
}

export function QuestionView({
  question,
  passage,
  selected,
  onSelect,
  reveal,
  disabled,
}: {
  question: Question;
  passage?: Passage;
  selected: string | null;
  onSelect: (id: string) => void;
  reveal?: { correctOptionId: string } | null;
  disabled?: boolean;
}) {
  const c = useColors();
  return (
    <View style={{ gap: spacing.lg }}>
      <Row>
        <SectionPill section={question.section} />
        <T size="sm" muted style={{ flex: 1 }}>{SECTIONS[question.section].name}</T>
        {question.provenance === 'TEST' && <Pill bg={c.dangerSoft}>TESTDATA</Pill>}
      </Row>
      {question.provenance === 'AI_GENERATED' && <AiBadge questionId={question.id} />}
      {passage && <PassageView passage={passage} />}
      <Rich text={question.stem} size={18} weight="600" />
      {question.statements?.map((s, i) => (
        <Card key={i} style={{ padding: 12 }}>
          <Text style={{ color: c.text, fontSize: 15 }}>
            <Text style={{ fontWeight: '800' }}>{question.section === 'KVA' ? `Kvantitet ${i === 0 ? 'I' : 'II'}: ` : `(${i + 1}) `}</Text>
            {s}
          </Text>
        </Card>
      ))}
      {question.media.map((m) => <Media key={m.id} m={m} />)}
      <View style={{ gap: spacing.sm }} accessibilityRole="radiogroup">
        {question.options.map((o) => {
          const state = reveal
            ? o.id === reveal.correctOptionId
              ? 'correct'
              : o.id === selected
                ? 'wrong'
                : 'idle'
            : o.id === selected
              ? 'selected'
              : 'idle';
          const col = state === 'correct' ? c.success : state === 'wrong' ? c.danger : state === 'selected' ? c.primary : c.border;
          const bg = state === 'correct' ? c.successSoft : state === 'wrong' ? c.dangerSoft : state === 'selected' ? c.primarySoft : c.surface;
          return (
            <Pressable
              key={o.id}
              disabled={disabled}
              onPress={() => onSelect(o.id)}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected === o.id }}
              style={({ pressed }) => ({
                flexDirection: 'row',
                gap: 12,
                alignItems: 'flex-start',
                padding: 14,
                borderRadius: radii.md + 2,
                borderWidth: 2,
                borderBottomWidth: pressed ? 2 : 4,
                borderColor: col,
                backgroundColor: bg,
                transform: [{ translateY: pressed ? 2 : 0 }],
              })}
            >
              <View style={{ width: 30, height: 30, borderRadius: 8, borderWidth: 2, borderColor: col, alignItems: 'center', justifyContent: 'center' }}>
                <Text style={{ fontWeight: '800', color: state === 'idle' ? c.text : col }}>{o.label}</Text>
              </View>
              <Text style={{ flex: 1, color: c.text, fontSize: 16, paddingTop: 3 }}>{o.text}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}
