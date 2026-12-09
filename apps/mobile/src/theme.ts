import { useColorScheme } from 'react-native';
import { colorsFor, type ColorTokens } from '@hpq/ui';

export function useColors(): ColorTokens {
  return colorsFor(useColorScheme() === 'dark' ? 'dark' : 'light');
}
