'use client';
import { useState } from 'react';
import { SHOP_SLOTS, SLOT_LABELS, type ShopSlot } from '@hpq/gamification';
import type { ShopData, ShopItemView } from '@hpq/core';
import { colorsForAppearance } from '@hpq/ui';
import { AppShell } from '@/components/AppShell';
import { AvatarFace, FrameRing } from '@/components/Avatar';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { applyAppearance } from '@/lib/appearance';
import { useData } from '@/lib/use-data';

const xp = (n: number) => n.toLocaleString('sv-SE');
const mult = (m: number) => `×${String(m).replace('.', ',')}`;

function Preview({ item, initial }: { item: ShopItemView; initial: string }) {
  const v = item.visual;
  switch (item.slot) {
    case 'frame':
      return (
        <FrameRing visual={v} size={48}>
          <AvatarFace initial={initial} size={48} />
        </FrameRing>
      );
    case 'avatar':
      return <AvatarFace visual={v} initial={initial} size={52} />;
    case 'theme': {
      const r = colorsForAppearance({ preset: v.presetId! }, 'light');
      return (
        <span
          style={{
            display: 'flex',
            gap: 4,
            padding: 10,
            borderRadius: 12,
            background: r.backdrop ?? r.colors.bg,
            border: `1px solid ${r.colors.border}`,
          }}
        >
          <span style={{ width: 20, height: 20, borderRadius: 999, background: r.colors.primary }} />
          <span
            style={{ width: 20, height: 20, borderRadius: 999, background: r.colors.surface, border: `1px solid ${r.colors.border}` }}
          />
          <span style={{ color: r.colors.text, fontWeight: 800 }}>Aa</span>
        </span>
      );
    }
    case 'title':
      return (
        <span className="pill" style={item.rare ? { background: 'var(--c-xp-soft)' } : undefined}>
          {item.rare ? '★ ' : ''}
          {item.name}
        </span>
      );
    default:
      return <span style={{ fontSize: 36 }}>{v.emoji?.join(' ')}</span>;
  }
}

function ItemCard({
  item,
  balance,
  initial,
  busy,
  onBuy,
  onEquip,
}: {
  item: ShopItemView;
  balance: number;
  initial: string;
  busy: boolean;
  onBuy: () => void;
  onEquip: () => void;
}) {
  let action: React.ReactNode;
  if (item.equipped)
    action = (
      <span className="small bold" style={{ color: 'var(--c-primary)' }}>
        ✓ Används
      </span>
    );
  else if (item.owned)
    action = (
      <button className="btn small" disabled={busy} onClick={onEquip}>
        Använd
      </button>
    );
  else if (!item.unlocked)
    action = (
      <div className="stack-sm" style={{ width: '100%' }}>
        <div
          className="bar"
          role="progressbar"
          aria-valuenow={Math.round(item.progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Framsteg ${item.name}`}
        >
          <span style={{ width: `${Math.round(item.progress * 100)}%` }} />
        </div>
        <span className="xs muted">🔒 {item.requirementText}</span>
      </div>
    );
  else
    action = (
      <button
        className="btn small"
        disabled={busy || item.price > balance}
        onClick={onBuy}
        title={item.price > balance ? `Du behöver ${xp(item.price - balance)} XP till` : undefined}
      >
        {item.price === 0 ? 'Hämta' : `Köp · ${xp(item.price)} XP`}
      </button>
    );
  return (
    <div className={`card shop-item${item.equipped ? ' equipped' : ''}`} data-code={item.code}>
      <div className="preview">
        <Preview item={item} initial={initial} />
      </div>
      <div className="bold small">{item.name}</div>
      <div className="xs muted">{item.description}</div>
      {item.unlocked && item.requirementText && !item.owned && (
        <div className="xs" style={{ color: 'var(--c-success)' }}>
          ✓ {item.requirementText}
        </div>
      )}
      {action}
    </div>
  );
}

function Shop() {
  const { data, error, loading, reload } = useData(async () => {
    const api = getApi();
    const [shop, profile] = await Promise.all([api.getShop(), api.getProfile()]);
    return { shop, profile };
  });
  const [tab, setTab] = useState<ShopSlot>('frame');
  const [shop, setShop] = useState<ShopData | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  const s = shop ?? data.shop;
  const initial = (data.profile.displayName || data.profile.username)[0]?.toUpperCase() ?? '?';

  async function act(fn: () => Promise<ShopData>, ok: string) {
    setBusy(true);
    setMsg(null);
    try {
      const next = await fn();
      setShop(next);
      setMsg({ text: ok, ok: true });
      return next;
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : 'Något gick fel', ok: false });
      return null;
    } finally {
      setBusy(false);
    }
  }
  const equip = async (item: ShopItemView) => {
    const next = await act(() => getApi().equipItem(item.slot, item.isDefault ? null : item.code), `${item.name} används nu.`);
    if (next && item.slot === 'theme') applyAppearance({ preset: item.visual.presetId! });
  };
  const items = s.items.filter((i) => i.slot === tab);
  const next = s.streak.next;

  return (
    <div className="stack">
      <TopBar title="Butik" back="/profil" />
      <div className="card accent stack-sm">
        <div className="row between">
          <div>
            <div className="small muted">Ditt saldo</div>
            <div className="big" style={{ color: 'var(--c-xp)', fontSize: 30, whiteSpace: 'nowrap' }} data-testid="balance">
              ⚡ {xp(s.balance)} XP
            </div>
          </div>
          <div className="xs muted" style={{ textAlign: 'right' }}>
            Intjänat {xp(s.earned)}
            <br />+ streakbonus {xp(s.bonus)}
            <br />− köpt för {xp(s.spent)}
          </div>
        </div>
        <div className="small">
          🔥 {s.streak.days} {s.streak.days === 1 ? 'dag' : 'dagar'} i rad – svar ger {mult(s.streak.multiplier)} XP till saldot.
          {next && ` ${next.daysLeft} ${next.daysLeft === 1 ? 'dag' : 'dagar'} kvar till ${mult(next.multiplier)}.`}
        </div>
        <div className="xs muted">Köp och bonus påverkar bara saldot. Nivå och topplistor räknas på intjänad XP, så du sjunker aldrig.</div>
      </div>
      <div className="tabs" role="tablist" aria-label="Kategorier">
        {SHOP_SLOTS.map((slot) => (
          <button key={slot} role="tab" aria-selected={tab === slot} onClick={() => setTab(slot)}>
            {SLOT_LABELS[slot]}
          </button>
        ))}
      </div>
      {msg && (
        <div className="small bold" role={msg.ok ? 'status' : 'alert'} style={{ color: msg.ok ? 'var(--c-success)' : 'var(--c-danger)' }}>
          {msg.text}
        </div>
      )}
      <div className="shop-grid" role="tabpanel">
        {items.map((i) => (
          <ItemCard
            key={i.code}
            item={i}
            balance={s.balance}
            initial={initial}
            busy={busy}
            onBuy={() => void act(() => getApi().buyItem(i.code), `Du köpte ${i.name}!`)}
            onEquip={() => void equip(i)}
          />
        ))}
      </div>
      {tab === 'theme' && (
        <div className="small muted">
          Standardtemana och egna färger är gratis under Inställningar. Ett köpt tema kan också justeras där.
        </div>
      )}
      {tab === 'emote' && <div className="small muted">Emoten följer med när du önskar en vän lycka till.</div>}
      {tab === 'animation' && <div className="small muted">Animationen visas på resultatsidan efter varje pass.</div>}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Shop />
    </AppShell>
  );
}
