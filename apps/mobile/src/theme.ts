import { useSyncExternalStore } from 'react';
import { useColorScheme } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { colorsForAppearance, type Appearance, type ColorTokens, type ResolvedAppearance } from '@hpq/ui';

/** Valt utseende (issue #7). Sparas i profilen och cachas lokalt så att appen startar med rätt färger. */
const KEY = 'hpq.appearance';
let current: Appearance | null = null;
const listeners = new Set<() => void>();

const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export function setAppearance(a: Appearance | null): void {
  current = a;
  listeners.forEach((fn) => fn());
  (a ? AsyncStorage.setItem(KEY, JSON.stringify(a)) : AsyncStorage.removeItem(KEY)).catch(() => {});
}

/** Läser det sparade utseendet vid start. */
export async function loadAppearance(): Promise<void> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (raw && !current) {
      current = JSON.parse(raw) as Appearance;
      listeners.forEach((fn) => fn());
    }
  } catch {
    // Ingen cache: standardutseendet används tills profilen har hämtats.
  }
}

export function useAppearance(): Appearance | null {
  return useSyncExternalStore(subscribe, () => current);
}

export function useResolvedAppearance(): ResolvedAppearance {
  const scheme = useColorScheme();
  return colorsForAppearance(useAppearance(), scheme === 'dark' ? 'dark' : 'light');
}

export function useColors(): ColorTokens {
  return useResolvedAppearance().colors;
}
