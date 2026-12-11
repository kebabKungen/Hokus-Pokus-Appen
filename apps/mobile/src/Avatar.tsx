import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Dimensions, Easing, StyleSheet, Text, View } from 'react-native';
import { shopItem, type ShopVisual } from '@hpq/gamification';
import type { Cosmetics } from '@hpq/types';
import { T } from '@/components';
import { useColors } from '@/theme';

/** Profilbild med ram från butiken (issue #11). Ritas med vyer och färger – inga bildfiler. */

interface Person {
  username: string;
  displayName?: string | null;
  cosmetics?: Pick<Cosmetics, 'avatar' | 'frame' | 'title'>;
}

export function AvatarFace({ visual, initial, size }: { visual?: ShopVisual; initial: string; size: number }) {
  const c = useColors();
  const emoji = visual?.emoji?.[0];
  const [a, b] = visual?.colors ?? [];
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: emoji ? (a ?? c.primarySoft) : c.primarySoft,
        borderWidth: emoji && b ? Math.max(2, size * 0.06) : 0,
        borderColor: b,
        overflow: 'hidden',
      }}
    >
      <Text style={{ fontSize: size * (emoji ? 0.52 : 0.45), fontWeight: '800', color: c.primary }}>{emoji ?? initial}</Text>
    </View>
  );
}

export function FrameRing({ visual, size, children }: { visual?: ShopVisual; size: number; children: ReactNode }) {
  if (!visual) return <>{children}</>;
  const ring = Math.max(3, Math.round(size * 0.09));
  const colors = visual.colors ?? ['#999'];
  const outer = size + ring * 2;
  return (
    <View
      style={{
        width: outer,
        height: outer,
        borderRadius: outer / 2,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: colors[Math.floor(colors.length / 2)],
        borderWidth: Math.ceil(ring / 2),
        borderColor: colors[0],
        shadowColor: visual.glow ? colors[0] : undefined,
        shadowOpacity: visual.glow ? 0.9 : 0,
        shadowRadius: visual.glow ? ring * 2 : 0,
        elevation: visual.glow ? 8 : 0,
      }}
    >
      {children}
      {visual.emoji?.[0] && (
        <>
          <Text style={{ position: 'absolute', left: -ring, bottom: -ring, fontSize: size * 0.38 }}>{visual.emoji[0]}</Text>
          <Text style={{ position: 'absolute', right: -ring, bottom: -ring, fontSize: size * 0.38, transform: [{ scaleX: -1 }] }}>
            {visual.emoji[0]}
          </Text>
        </>
      )}
      {visual.badge && (
        <View style={{ position: 'absolute', bottom: -ring * 1.5, backgroundColor: colors[0], borderRadius: 999, paddingHorizontal: 5 }}>
          <Text style={{ color: '#fff', fontSize: Math.max(9, size * 0.22), fontWeight: '800' }}>{visual.badge}</Text>
        </View>
      )}
    </View>
  );
}

export function Avatar({ person, size = 36 }: { person: Person; size?: number }) {
  const name = person.displayName || person.username;
  const avatar = shopItem(person.cosmetics?.avatar);
  const frame = shopItem(person.cosmetics?.frame);
  return (
    <FrameRing visual={frame?.slot === 'frame' ? frame.visual : undefined} size={size}>
      <AvatarFace visual={avatar?.slot === 'avatar' ? avatar.visual : undefined} initial={(name[0] ?? '?').toUpperCase()} size={size} />
    </FrameRing>
  );
}

export function TitleTag({ cosmetics }: { cosmetics?: Pick<Cosmetics, 'title'> }) {
  const c = useColors();
  const t = shopItem(cosmetics?.title);
  if (t?.slot !== 'title') return null;
  return (
    <T size="xs" bold color={t.rare ? c.xp : c.textMuted}>
      {t.rare ? '★ ' : ''}
      {t.name}
    </T>
  );
}

/** Emoji som faller över skärmen (köpt animation). Visas inte om "minska rörelse" är på. */
export function Celebration({ code }: { code?: string }) {
  const item = shopItem(code);
  const [show, setShow] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const { width, height } = Dimensions.get('window');
  const pieces = useMemo(
    () =>
      Array.from({ length: 22 }, (_, i) => ({
        e: item?.visual.emoji?.[i % (item?.visual.emoji?.length ?? 1)] ?? '',
        x: ((i * 37) % 100) / 100,
        delay: (i % 7) * 0.05,
        size: 18 + ((i * 7) % 14),
      })),
    [item],
  );
  useEffect(() => {
    if (item?.slot !== 'animation') return;
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((reduce) => {
      if (!alive || reduce) return;
      setShow(true);
      Animated.timing(progress, { toValue: 1, duration: 3000, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(
        () => alive && setShow(false),
      );
    });
    return () => {
      alive = false;
    };
  }, [item, progress]);
  if (!show) return null;
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => (
        <Animated.Text
          key={i}
          style={{
            position: 'absolute',
            left: p.x * (width - 30),
            top: -40,
            fontSize: p.size,
            opacity: progress.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] }),
            transform: [
              {
                translateY: progress.interpolate({
                  inputRange: [0, Math.min(0.9, p.delay + 0.1), 1],
                  outputRange: [0, height * 0.1, height + 80],
                }),
              },
              { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${(i % 2 ? 1 : -1) * 300}deg`] }) },
            ],
          }}
        >
          {p.e}
        </Animated.Text>
      ))}
    </View>
  );
}
