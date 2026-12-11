import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { SHOP_SLOTS, SLOT_LABELS, type ShopSlot } from '@hpq/gamification';
import type { ShopData, ShopItemView } from '@hpq/core';
import { colorsForAppearance } from '@hpq/ui';
import { Bar, Button, Card, ErrorView, Loading, Row, Screen, T } from '@/components';
import { AvatarFace, FrameRing } from '@/Avatar';
import { getApi } from '@/client';
import { setAppearance, useColors } from '@/theme';
import { useData } from '@/use-data';

const xp = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const mult = (m: number) => `×${String(m).replace('.', ',')}`;

function Preview({ item, initial }: { item: ShopItemView; initial: string }) {
  const v = item.visual;
  if (item.slot === 'frame')
    return (
      <FrameRing visual={v} size={44}>
        <AvatarFace initial={initial} size={44} />
      </FrameRing>
    );
  if (item.slot === 'avatar') return <AvatarFace visual={v} initial={initial} size={48} />;
  if (item.slot === 'theme') {
    const r = colorsForAppearance({ preset: v.presetId! }, 'light');
    return (
      <Row gap={4} style={{ padding: 8, borderRadius: 12, backgroundColor: r.colors.bg, borderWidth: 1, borderColor: r.colors.border }}>
        <View style={{ width: 18, height: 18, borderRadius: 9, backgroundColor: r.colors.primary }} />
        <View
          style={{
            width: 18,
            height: 18,
            borderRadius: 9,
            backgroundColor: r.colors.surface,
            borderWidth: 1,
            borderColor: r.colors.border,
          }}
        />
        <T bold color={r.colors.text}>
          Aa
        </T>
      </Row>
    );
  }
  if (item.slot === 'title')
    return (
      <T bold>
        {item.rare ? '★ ' : ''}
        {item.name}
      </T>
    );
  return <T size="xxl">{v.emoji?.join(' ')}</T>;
}

export default function ShopScreen() {
  const c = useColors();
  const { data, error, loading, reload } = useData(async () => {
    const [shop, profile] = await Promise.all([getApi().getShop(), getApi().getProfile()]);
    return { shop, profile };
  });
  const [tab, setTab] = useState<ShopSlot>('frame');
  const [shop, setShop] = useState<ShopData | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok: boolean } | null>(null);
  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorView message={error ?? ''} retry={reload} />
      </Screen>
    );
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
  async function equip(item: ShopItemView) {
    const next = await act(() => getApi().equipItem(item.slot, item.isDefault ? null : item.code), `${item.name} används nu.`);
    if (next && item.slot === 'theme') setAppearance({ preset: item.visual.presetId! });
  }
  const next = s.streak.next;

  return (
    <Screen>
      <Row>
        <Button variant="secondary" title="← Tillbaka" onPress={() => router.back()} />
      </Row>
      <T size="xxl" bold>
        Butik
      </T>
      <Card accent>
        <T size="sm" muted>
          Ditt saldo
        </T>
        <T size="xl" bold color={c.xp}>
          ⚡ {xp(s.balance)} XP
        </T>
        <T size="xs" muted>
          Intjänat {xp(s.earned)} + streakbonus {xp(s.bonus)} − köpt för {xp(s.spent)}
        </T>
        <T size="sm">
          🔥 {s.streak.days} {s.streak.days === 1 ? 'dag' : 'dagar'} i rad – svar ger {mult(s.streak.multiplier)} XP till saldot.
          {next ? ` ${next.daysLeft} ${next.daysLeft === 1 ? 'dag' : 'dagar'} kvar till ${mult(next.multiplier)}.` : ''}
        </T>
        <T size="xs" muted>
          Köp och bonus påverkar bara saldot. Nivå och topplistor räknas på intjänad XP.
        </T>
      </Card>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {SHOP_SLOTS.map((slot) => (
          <Pressable
            key={slot}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === slot }}
            onPress={() => setTab(slot)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 6,
              borderRadius: 999,
              borderWidth: 2,
              borderColor: tab === slot ? c.primary : c.border,
              backgroundColor: tab === slot ? c.primary : c.surface,
            }}
          >
            <T size="sm" bold color={tab === slot ? c.onPrimary : c.text}>
              {SLOT_LABELS[slot]}
            </T>
          </Pressable>
        ))}
      </Row>
      {msg && (
        <T size="sm" bold color={msg.ok ? c.success : c.danger}>
          {msg.text}
        </T>
      )}
      {s.items
        .filter((i) => i.slot === tab)
        .map((i) => (
          <Card key={i.code} accent={i.equipped}>
            <Row>
              <View style={{ width: 70, alignItems: 'center' }}>
                <Preview item={i} initial={initial} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <T bold>{i.name}</T>
                <T size="xs" muted>
                  {i.description}
                </T>
                {!i.unlocked && (
                  <>
                    <Bar value={i.progress} color={c.primary} />
                    <T size="xs" muted>
                      🔒 {i.requirementText}
                    </T>
                  </>
                )}
              </View>
            </Row>
            {i.equipped ? (
              <T size="sm" bold color={c.primary}>
                ✓ Används
              </T>
            ) : i.owned ? (
              <Button title="Använd" disabled={busy} onPress={() => void equip(i)} />
            ) : i.unlocked ? (
              <Button
                title={i.price === 0 ? 'Hämta' : `Köp · ${xp(i.price)} XP`}
                disabled={busy || i.price > s.balance}
                onPress={() => void act(() => getApi().buyItem(i.code), `Du köpte ${i.name}!`)}
              />
            ) : null}
          </Card>
        ))}
    </Screen>
  );
}
