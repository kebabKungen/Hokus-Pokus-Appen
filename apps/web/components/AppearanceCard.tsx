'use client';
import { useState } from 'react';
import type { AppearanceSetting } from '@hpq/types';
import Link from 'next/link';
import { colorsForAppearance, hsvToHex, presetById, THEME_PRESETS, themeItemCode, type Hsv } from '@hpq/ui';
import { getApi } from '@/lib/api';
import { applyAppearance } from '@/lib/appearance';

const HUE_GRADIENT = 'linear-gradient(to right, #f00, #ff0, #0f0, #0ff, #00f, #f0f, #f00)';

function HsvSliders({ label, value, onChange }: { label: string; value: Hsv; onChange: (v: Hsv) => void }) {
  const rows: { key: keyof Hsv; name: string; max: number; bg: string }[] = [
    { key: 'h', name: 'Nyans', max: 359, bg: HUE_GRADIENT },
    { key: 's', name: 'Mättnad', max: 100, bg: `linear-gradient(to right, ${hsvToHex({ ...value, s: 0 })}, ${hsvToHex({ ...value, s: 100 })})` },
    { key: 'v', name: 'Ljushet', max: 100, bg: `linear-gradient(to right, #000, ${hsvToHex({ ...value, v: 100 })})` },
  ];
  return (
    <div className="stack-sm">
      <div className="row" style={{ gap: 8, alignItems: 'center' }}>
        <span aria-hidden="true" style={{ width: 22, height: 22, borderRadius: 999, background: hsvToHex(value), border: '2px solid var(--c-border)' }} />
        <span className="small bold">{label}</span>
        <span className="small muted">{hsvToHex(value)}</span>
      </div>
      {rows.map((r) => (
        <label key={r.key} className="small" style={{ display: 'grid', gridTemplateColumns: '70px 1fr 36px', gap: 8, alignItems: 'center' }}>
          {r.name}
          <input
            type="range"
            min={0}
            max={r.max}
            value={value[r.key]}
            aria-label={`${label}: ${r.name}`}
            onChange={(e) => onChange({ ...value, [r.key]: Number(e.target.value) })}
            style={{ width: '100%', accentColor: 'var(--c-text)', background: r.bg, borderRadius: 999, height: 10, appearance: 'none' }}
          />
          <span className="muted" style={{ textAlign: 'right' }}>{value[r.key]}</span>
        </label>
      ))}
    </div>
  );
}

/** Teman (issue #7): förval och egen primärfärg/bakgrund på HSV-skala, med förhandsvisning direkt. */
export function AppearanceCard({ initial, owned = [], onSaved }: { initial: AppearanceSetting | null; owned?: string[]; onSaved?: () => void }) {
  const [a, setA] = useState<AppearanceSetting>(initial ?? { preset: 'standard' });
  const [saved, setSaved] = useState<AppearanceSetting>(initial ?? { preset: 'standard' });
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const update = (next: AppearanceSetting) => {
    setA(next);
    setMsg(null);
    applyAppearance(next);
  };
  const preset = presetById(a.preset);
  // Startvärden när man slår på egna färger: förvalets färger, annars appens vanliga.
  const fallback = (k: 'primary' | 'background'): Hsv => preset[k] ?? (k === 'primary' ? { h: 245, s: 70, v: 95 } : { h: 240, s: 3, v: 98 });

  async function save() {
    setBusy(true);
    try {
      const value = a.preset === 'standard' && !a.primary && !a.background ? null : a;
      await getApi().updateProfile({ appearance: value });
      setSaved(a);
      setMsg('Sparat!');
      onSaved?.();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Kunde inte spara');
    } finally {
      setBusy(false);
    }
  }
  const dirty = JSON.stringify(a) !== JSON.stringify(saved);

  return (
    <div className="card stack-sm">
      <div className="bold">🎨 Utseende</div>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(96px, 1fr))', gap: 8 }} role="radiogroup" aria-label="Tema">
        {THEME_PRESETS.filter((p) => !p.shop || owned.includes(themeItemCode(p.id)) || p.id === initial?.preset).map((p) => {
          const r = colorsForAppearance({ preset: p.id }, 'light');
          const selected = a.preset === p.id;
          return (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => update({ preset: p.id })}
              style={{
                border: `2px solid ${selected ? 'var(--c-primary)' : 'var(--c-border)'}`,
                borderRadius: 14,
                padding: 0,
                overflow: 'hidden',
                cursor: 'pointer',
                background: r.backdrop ?? r.colors.bg,
                color: r.colors.text,
                font: 'inherit',
              }}
            >
              <div style={{ display: 'flex', gap: 4, padding: '10px 8px 6px', justifyContent: 'center' }}>
                <span style={{ width: 18, height: 18, borderRadius: 999, background: r.colors.primary }} />
                <span style={{ width: 18, height: 18, borderRadius: 999, background: r.colors.surface, border: `1px solid ${r.colors.border}` }} />
              </div>
              <div className="small" style={{ padding: '0 6px 8px', fontWeight: selected ? 700 : 500 }}>{p.label}</div>
            </button>
          );
        })}
      </div>
      <label className="row" style={{ gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={!!a.primary} onChange={(e) => update({ ...a, primary: e.target.checked ? fallback('primary') : null })} />
        Egen primärfärg
      </label>
      {a.primary && <HsvSliders label="Primärfärg" value={a.primary} onChange={(v) => update({ ...a, primary: v })} />}
      <label className="row" style={{ gap: 8, alignItems: 'center' }}>
        <input type="checkbox" checked={!!a.background} onChange={(e) => update({ ...a, background: e.target.checked ? fallback('background') : null })} />
        Egen bakgrund
      </label>
      {a.background && <HsvSliders label="Bakgrund" value={a.background} onChange={(v) => update({ ...a, background: v })} />}
      <div className="small muted">
        Kontrasten justeras automatiskt så att text och knappar alltid går att läsa. Fler teman finns i <Link href="/butik">butiken</Link>.
      </div>
      {msg && <div className="small bold" role="status">{msg}</div>}
      <div className="row" style={{ gap: 8 }}>
        <button type="button" className="btn" disabled={busy || !dirty} onClick={save}>Spara utseende</button>
        <button type="button" className="btn secondary" disabled={busy || !dirty} onClick={() => update(saved)}>Ångra</button>
      </div>
    </div>
  );
}
