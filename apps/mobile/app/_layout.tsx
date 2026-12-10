import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { AuthProvider } from '@/auth';
import { useEffect } from 'react';
import { loadAppearance, useResolvedAppearance } from '@/theme';
import { UpdateBanner } from '@/updates';

export default function RootLayout() {
  const { colors: c, mode } = useResolvedAppearance();
  useEffect(() => {
    void loadAppearance();
  }, []);
  return (
    <SafeAreaProvider>
      <AuthProvider>
        <StatusBar style={mode === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: c.bg } }}>
          <Stack.Screen name="pass/[id]" options={{ gestureEnabled: false }} />
        </Stack>
        <UpdateBanner />
      </AuthProvider>
    </SafeAreaProvider>
  );
}
