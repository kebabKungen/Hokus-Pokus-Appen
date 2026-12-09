import { useEffect, useRef, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Animated,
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
import Svg, { Path } from 'react-native-svg';
import { mascotShapes, type MascotMood } from '@hpq/brand';
import { fontSizes, pressDepth, radii, spacing } from '@hpq/ui';
import { SECTIONS, type SectionCode } from '@hpq/types';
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
  const inner = <View style={{ padding: padded ? spacing.lg : 0, gap: spacing.lg, paddingBottom: 48 }}>{children}</View>;
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.bg }} edges={['top', 'left', 'right']}>
      {scroll ? <ScrollView keyboardShouldPersistTaps="handled">{inner}</ScrollView> : inner}
    </SafeAreaView>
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
