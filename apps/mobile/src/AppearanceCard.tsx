import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { AppearanceSetting } from '@hpq/types';
import { colorsForAppearance, hsvToHex, normalizeHsv, presetById, THEME_PRESETS, themeItemCode, type Hsv } from '@hpq/ui';
import { getApi } from './client';
import { Button, Card, Row, T, styles } from './components';
import { setAppearance, useColors } from './theme';

const STEPS: { key: keyof Hsv; name: string; step: number }[] = [
  { key: 'h', name: 'Nyans', step: 15 },
  { key: 's', name: 'Mättnad', step: 10 },
  { key: 'v', name: 'Ljushet', step: 10 },
];

function Stepper({ label, value, onChange }: { label: string; value: Hsv; onChange: (v: Hsv) => void }) {
  const c = useColors();
  const change = (key: keyof Hsv, delta: number) => {
    const next = { ...value, [key]: value[key] + delta };
    // Nyansen går runt; mättnad och ljushet stannar vid 0–100.
    onChange(key === 'h' ? normalizeHsv(next) : { ...next, [key]: Math.min(100, Math.max(0, next[key])) });
  };
  return (
    <View style={{ gap: 6 }}>
      <Row gap={8} style={{ alignItems: 'center' }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: hsvToHex(value), borderWidth: 2, borderColor: c.border }} />
        <T bold>{label}</T>
        <T size="xs" muted>{hsvToHex(value)}</T>
      </Row>
      {STEPS.map((s) => (
        <Row key={s.key} gap={8} style={{ alignItems: 'center' }}>
          <T size="sm" style={{ width: 70 }}>{s.name}</T>
          <Button variant="secondary" title="−" onPress={() => change(s.key, -s.step)} style={{ paddingHorizontal: 14 }} />
          <T bold style={{ width: 40, textAlign: 'center' }}>{String(value[s.key])}</T>
          <Button variant="secondary" title="+" onPress={() => change(s.key, s.step)} style={{ paddingHorizontal: 14 }} />
        </Row>
      ))}
    </View>
  );
}

/** Teman (issue #7): förval och egen primärfärg/bakgrund (HSV). Visas direkt; sparas i profilen. */
export function AppearanceCard({ initial, owned = [] }: { initial: AppearanceSetting | null; owned?: string[] }) {
  const c = useColors();
  const [a, setA] = useState<AppearanceSetting>(initial ?? { preset: 'standard' });
  const [saved, setSaved] = useState<AppearanceSetting>(initial ?? { preset: 'standard' });
  const [msg, setMsg] = useState<string | null>(null);
  const update = (next: AppearanceSetting) => {
    setA(next);
    setMsg(null);
    setAppearance(next);
  };
  const preset = presetById(a.preset);
  const fallback = (k: 'primary' | 'background'): Hsv => preset[k] ?? (k === 'primary' ? { h: 245, s: 70, v: 95 } : { h: 240, s: 3, v: 98 });
  async function save() {
    try {
      const value = a.preset === 'standard' && !a.primary && !a.background ? null : a;
      await getApi().updateProfile({ appearance: value });
      setSaved(a);
      setMsg('Sparat!');
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Kunde inte spara');
    }
  }
  const dirty = JSON.stringify(a) !== JSON.stringify(saved);
  return (
    <Card>
      <T bold>🎨 Utseende</T>
      <View style={styles.grid}>
        {THEME_PRESETS.filter((p) => !p.shop || owned.includes(themeItemCode(p.id)) || p.id === initial?.preset).map((p) => {
          const r = colorsForAppearance({ preset: p.id }, 'light');
          const selected = a.preset === p.id;
          return (
            <Pressable
              key={p.id}
              accessibilityRole="radio"
              accessibilityState={{ checked: selected }}
              accessibilityLabel={`Tema ${p.label}`}
              onPress={() => update({ preset: p.id })}
              style={{ width: '31%', borderRadius: 14, borderWidth: 2, borderColor: selected ? c.primary : c.border, backgroundColor: r.colors.bg, paddingVertical: 8, alignItems: 'center', gap: 4 }}
            >
              <View style={{ flexDirection: 'row', gap: 4 }}>
                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: r.colors.primary }} />
                <View style={{ width: 16, height: 16, borderRadius: 8, backgroundColor: r.colors.surface, borderWidth: 1, borderColor: r.colors.border }} />
              </View>
              <T size="xs" bold={selected} color={r.colors.text}>{p.label}</T>
            </Pressable>
          );
        })}
      </View>
      <Button variant="secondary" title={a.primary ? 'Ta bort egen primärfärg' : 'Egen primärfärg'} onPress={() => update({ ...a, primary: a.primary ? null : fallback('primary') })} />
      {a.primary ? <Stepper label="Primärfärg" value={a.primary} onChange={(v) => update({ ...a, primary: v })} /> : null}
      <Button variant="secondary" title={a.background ? 'Ta bort egen bakgrund' : 'Egen bakgrund'} onPress={() => update({ ...a, background: a.background ? null : fallback('background') })} />
      {a.background ? <Stepper label="Bakgrund" value={a.background} onChange={(v) => update({ ...a, background: v })} /> : null}
      <T size="xs" muted>Kontrasten justeras automatiskt så att text och knappar alltid går att läsa. Fler teman finns i butiken (Profil → Butik).</T>
      {msg ? <T bold>{msg}</T> : null}
      <Row gap={8}>
        <Button title="Spara utseende" disabled={!dirty} onPress={save} style={{ flex: 1 }} />
        <Button variant="ghost" title="Ångra" disabled={!dirty} onPress={() => update(saved)} />
      </Row>
    </Card>
  );
}
