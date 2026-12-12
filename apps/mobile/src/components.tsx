import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Animated,
  Easing,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { mascotShapes, type MascotMood } from '@hpq/brand';
import { fontSizes, pressDepth, radii, spacing } from '@hpq/ui';
import {
  SECTIONS,
  formatTokens,
  formatUsageDate,
  puddleHeight,
  puddleScene,
  type ProjectUsage,
  type SceneBubble,
  type SceneCreature,
  type SceneDecor,
  type SectionCode,
} from '@hpq/types';
import { configured, getApi, supabase } from './client';
import { useColors } from './theme';

export function Mascot({ mood = 'happy', size = 80 }: { mood?: MascotMood; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 120 120" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {mascotShapes(mood).map((s, i) => (
        <Path key={i} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

export function Screen({ children, scroll = true, padded = true }: { children: ReactNode; scroll?: boolean; padded?: boolean }) {
  const c = useColors();
  const inner = (
    <View style={{ padding: padded ? spacing.lg : 0, gap: spacing.lg, paddingBottom: 48 }}>
      {children}
      {scroll && <WaterPuddle />}
    </View>
  );
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
  );
}

// Vattenförbrukning (issue #16): hämtas en gång och delas mellan skärmarna.
let usage: Promise<ProjectUsage | null> | null = null;
async function loadUsage(): Promise<ProjectUsage | null> {
  // Bara inloggade: inloggningsskärmen ska inte göra ett anrop som nekas.
  const { data } = await supabase().auth.getSession();
  if (!data.session) return null;
  usage ??= getApi()
    .getProjectUsage()
    .catch(() => {
      usage = null;
      return null;
    });
  return usage;
}

/** En gemensam vattenpöl längst ner som växer med projektets tokenförbrukning. */
export function WaterPuddle() {
  const [u, setU] = useState<ProjectUsage | null>(null);
  useEffect(() => {
    if (!configured) return;
    let alive = true;
    void loadUsage().then((v) => alive && setU(v));
    return () => {
      alive = false;
    };
  }, []);
  if (!u || u.tokens === null) return null;
  const h = puddleHeight(u.tokens);
  const label = `Projektets förbrukning: ${formatTokens(u.tokens)}`;
  return (
    <View style={{ marginTop: spacing.lg, gap: 6 }} accessibilityLabel={label} testID="water-puddle">
      <T size="xs" muted center>
        💧 {label}
        {u.updatedAt ? ` · uppdaterad ${formatUsageDate(u.updatedAt)}` : ''}
      </T>
      <PuddleWater height={h} />
    </View>
  );
}

/** Ett värde som går 0 → 1 om och om igen (stannar om användaren vill ha minskade rörelser). */
function useLoop(durationMs: number, enabled: boolean): Animated.Value {
  const v = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!enabled) return;
    const anim = Animated.loop(Animated.timing(v, { toValue: 1, duration: durationMs, easing: Easing.linear, useNativeDriver: true }));
    anim.start();
    return () => anim.stop();
  }, [v, durationMs, enabled]);
  return v;
}

const shifted = (v: Animated.Value, phase: number) => Animated.modulo(Animated.add(v, phase), 1);

function useMotionAllowed(): boolean {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => alive && setAllowed(!reduce))
      .catch(() => alive && setAllowed(true));
    return () => {
      alive = false;
    };
  }, []);
  return allowed;
}

/** Vattnet med vågor, sandbotten, växter, djur och bubblor (issue #16). */
function PuddleWater({ height: h }: { height: number }) {
  const [w, setW] = useState(0);
  const motion = useMotionAllowed();
  const scene = puddleScene(h, 14);
  const wave = useLoop(6000, motion);
  const sway = useLoop(5000, motion);
  const bob = useLoop(3000, motion);
  return (
    <View
      style={{ height: h, borderRadius: 20, overflow: 'hidden' }}
      onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))}
      importantForAccessibility="no-hide-descendants"
      accessibilityElementsHidden
    >
      <Svg width="100%" height={h} viewBox={`0 0 240 ${h}`} preserveAspectRatio="none" style={{ position: 'absolute' }}>
        <Defs>
          <LinearGradient id="puddle" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#7fd0f8" />
            <Stop offset="0.3" stopColor="#3a96dc" />
            <Stop offset="1" stopColor="#1f5fa8" />
          </LinearGradient>
          <LinearGradient id="sand" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor="#e8cf94" />
            <Stop offset="1" stopColor="#c9a45f" />
          </LinearGradient>
        </Defs>
        <Path d={`M0 8 Q 30 0 60 8 T 120 8 T 180 8 T 240 8 V ${h} H 0 Z`} fill="url(#puddle)" />
        <Path
          d={`M0 ${h - scene.bottom + 4} Q 20 ${h - scene.bottom - 2} 45 ${h - scene.bottom + 3} T 95 ${h - scene.bottom + 2} T 150 ${
            h - scene.bottom + 4
          } T 200 ${h - scene.bottom + 1} T 240 ${h - scene.bottom + 4} V ${h} H 0 Z`}
          fill="url(#sand)"
        />
      </Svg>
      {w > 0 && (
        <>
          <Animated.View
            style={{
              position: 'absolute',
              top: 2,
              left: 0,
              width: w * 2,
              height: 12,
              transform: [{ translateX: wave.interpolate({ inputRange: [0, 1], outputRange: [0, -w] }) }],
            }}
          >
            <Svg width={w * 2} height={12} viewBox="0 0 480 16" preserveAspectRatio="none">
              <Path d="M0 8 Q 30 0 60 8 T 120 8 T 180 8 T 240 8 T 300 8 T 360 8 T 420 8 T 480 8 V 16 H 0 Z" fill="rgba(255,255,255,0.4)" />
            </Svg>
          </Animated.View>
          {scene.bubbles.map((b) => (
            <Bubble key={`b${b.id}`} b={b} w={w} rise={h - scene.bottom} motion={motion} />
          ))}
          {scene.decor.map((d) => (
            <Decor key={`d${d.id}`} d={d} w={w} bottom={scene.bottom} sway={sway} />
          ))}
          {scene.creatures.map((c) => (
            <Creature key={`c${c.id}`} c={c} w={w} bob={bob} motion={motion} />
          ))}
        </>
      )}
    </View>
  );
}

function Creature({ c, w, bob, motion }: { c: SceneCreature; w: number; bob: Animated.Value; motion: boolean }) {
  const v = useLoop(c.duration * 1000, motion);
  const pos = shifted(v, c.phase);
  const min = c.motion === 'walk' ? w * 0.02 : 0;
  const max = Math.max(min, (c.motion === 'walk' ? w * 0.98 : w) - c.size * 1.2);
  const lift = c.motion === 'drift' ? 10 : c.motion === 'walk' ? 1 : 4;
  const transform = [
    { translateX: pos.interpolate({ inputRange: [0, 0.5, 1], outputRange: [min, max, min] }) },
    { translateY: shifted(bob, c.phase).interpolate({ inputRange: [0, 0.5, 1], outputRange: [-lift, lift, -lift] }) },
    // Emojifiskar tittar åt vänster: spegla dem när de simmar åt höger.
    { scaleX: c.motion === 'swim' ? pos.interpolate({ inputRange: [0, 0.4999, 0.5, 1], outputRange: [-1, -1, 1, 1] }) : 1 },
  ];
  return (
    <Animated.Text style={{ position: 'absolute', left: 0, top: c.top, fontSize: c.size, lineHeight: c.size * 1.2, transform }}>
      {c.emoji}
    </Animated.Text>
  );
}

function Bubble({ b, w, rise, motion }: { b: SceneBubble; w: number; rise: number; motion: boolean }) {
  const pos = shifted(useLoop(b.duration * 1000, motion), b.phase);
  return (
    <Animated.View
      style={{
        position: 'absolute',
        bottom: 12,
        left: (w * b.x) / 100,
        width: b.size,
        height: b.size,
        borderRadius: b.size,
        borderWidth: 1.5,
        borderColor: 'rgba(255,255,255,0.75)',
        backgroundColor: 'rgba(255,255,255,0.15)',
        opacity: motion ? pos.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 0.9, 0.7, 0] }) : 0,
        transform: [{ translateY: pos.interpolate({ inputRange: [0, 1], outputRange: [0, -rise] }) }],
      }}
    />
  );
}

function Decor({ d, w, bottom, sway }: { d: SceneDecor; w: number; bottom: number; sway: Animated.Value }) {
  const left = (w * d.x) / 100;
  const base = Math.round(bottom * 0.45);
  if (d.kind === 'seaweed') {
    const rotate = shifted(sway, (d.id % 3) / 3).interpolate({ inputRange: [0, 0.5, 1], outputRange: ['-7deg', '7deg', '-7deg'] });
    return (
      <Animated.View
        style={{ position: 'absolute', left, bottom: base, width: d.size / 3, height: d.size, transformOrigin: 'bottom', transform: [{ rotate }] }}
      >
        <Svg width={d.size / 3} height={d.size} viewBox="0 0 20 60" preserveAspectRatio="none">
          <Path d="M10 60 C 2 45, 18 35, 9 22 S 14 6, 10 0" stroke="#2f9e5b" strokeWidth={4} strokeLinecap="round" fill="none" />
          <Path d="M12 60 C 18 48, 6 40, 15 28" stroke="#48b873" strokeWidth={3} strokeLinecap="round" fill="none" />
        </Svg>
      </Animated.View>
    );
  }
  return (
    <Text style={{ position: 'absolute', left, bottom: base, fontSize: d.size, lineHeight: d.size * 1.2 }}>
      {d.kind === 'coral' ? '🪸' : d.kind === 'shell' ? '🐚' : '🪨'}
    </Text>
  );
}

export function T({
  children,
  size = 'md',
  bold,
  muted,
  color,
  center,
  style,
}: {
  children: ReactNode;
  size?: keyof typeof fontSizes;
  bold?: boolean;
  muted?: boolean;
  color?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
}) {
  const c = useColors();
  return (
    <Text
      style={[
        { fontSize: fontSizes[size], color: color ?? (muted ? c.textMuted : c.text), fontWeight: bold ? '800' : '400', textAlign: center ? 'center' : 'left' },
        style,
      ]}
    >
      {children}
    </Text>
  );
}

export function Card({ children, accent, style }: { children: ReactNode; accent?: boolean; style?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View
      style={[
        { backgroundColor: accent ? c.primarySoft : c.surface, borderColor: accent ? c.primary : c.border, borderWidth: 2, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.sm },
        style,
      ]}
    >
      {children}
    </View>
  );
}

type Variant = 'primary' | 'secondary' | 'success' | 'danger' | 'ghost';
export function Button({
  title,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: Variant;
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  const v = {
    primary: { bg: c.primary, fg: c.onPrimary, sh: c.primaryPressed },
    secondary: { bg: c.surface, fg: c.primary, sh: c.border },
    success: { bg: c.success, fg: '#fff', sh: c.successShadow },
    danger: { bg: c.danger, fg: '#fff', sh: c.dangerShadow },
    ghost: { bg: 'transparent', fg: c.textMuted, sh: 'transparent' },
  }[variant];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled }}
      disabled={disabled || loading}
      onPress={onPress}
      style={({ pressed }) => [
        {
          backgroundColor: v.bg,
          borderRadius: 14,
          minHeight: 50,
          paddingHorizontal: spacing.xl,
          justifyContent: 'center',
          alignItems: 'center',
          borderWidth: variant === 'secondary' ? 2 : 0,
          borderColor: c.border,
          borderBottomWidth: variant === 'ghost' ? 0 : pressed ? (variant === 'secondary' ? 2 : 0) : pressDepth + (variant === 'secondary' ? 2 : 0),
          borderBottomColor: v.sh,
          transform: [{ translateY: pressed ? pressDepth : 0 }],
          opacity: disabled ? 0.5 : 1,
        },
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={v.fg} />
      ) : (
        <Text style={{ color: v.fg, fontWeight: '800', fontSize: 16, letterSpacing: 0.3, textTransform: variant === 'ghost' ? 'none' : 'uppercase' }}>{title}</Text>
      )}
    </Pressable>
  );
}

export function Bar({ value, color }: { value: number; color?: string }) {
  const c = useColors();
  const w = useRef(new Animated.Value(0)).current;
  const v = Math.max(0, Math.min(1, value));
  useEffect(() => {
    Animated.timing(w, { toValue: v, duration: 400, useNativeDriver: false }).start();
  }, [v, w]);
  return (
    <View style={{ height: 14, borderRadius: 999, backgroundColor: c.surfaceMuted, overflow: 'hidden' }} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: Math.round(v * 100) }}>
      <Animated.View style={{ height: '100%', borderRadius: 999, backgroundColor: color ?? c.primary, width: w.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </View>
  );
}

export function Pill({ children, bg }: { children: ReactNode; bg?: string }) {
  const c = useColors();
  return (
    <View style={{ backgroundColor: bg ?? c.surfaceMuted, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, alignSelf: 'flex-start' }}>
      <Text style={{ fontWeight: '800', fontSize: 13, color: c.text }}>{children}</Text>
    </View>
  );
}

export function SectionPill({ section }: { section: SectionCode }) {
  const c = useColors();
  const s = SECTIONS[section];
  return <Pill bg={s.part === 'verbal' ? c.verbalSoft : c.quantSoft}>{s.label}</Pill>;
}

export function Row({ children, style, gap = spacing.md }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Loading() {
  const c = useColors();
  return (
    <View style={{ flex: 1, padding: 48, alignItems: 'center', justifyContent: 'center', backgroundColor: c.bg }}>
      <ActivityIndicator size="large" color={c.primary} />
    </View>
  );
}

export function ErrorView({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <Card style={{ alignItems: 'center' }}>
      <Mascot mood="thinking" size={72} />
      <T bold>Något gick fel</T>
      <T muted size="sm" center>{message}</T>
      {retry && <Button title="Försök igen" variant="secondary" onPress={retry} />}
    </Card>
  );
}

export function Choice({
  label,
  sub,
  selected,
  onPress,
  style,
}: {
  label: string;
  sub?: string;
  selected?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
}) {
  const c = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected }}
      onPress={onPress}
      style={[
        { borderWidth: 2, borderBottomWidth: 4, borderRadius: 14, padding: 12, alignItems: 'center', backgroundColor: selected ? c.primarySoft : c.surface, borderColor: selected ? c.primary : c.border },
        style,
      ]}
    >
      <T bold color={selected ? c.primary : undefined}>{label}</T>
      {sub ? <T size="xs" muted center>{sub}</T> : null}
    </Pressable>
  );
}

export const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
