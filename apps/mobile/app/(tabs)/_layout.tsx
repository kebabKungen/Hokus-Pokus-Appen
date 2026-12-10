import { Redirect, Tabs } from 'expo-router';
import { useEffect } from 'react';
import { Text } from 'react-native';
import { getApi } from '@/client';
import { Loading } from '@/components';
import { useAuth } from '@/auth';
import { setAppearance, useColors } from '@/theme';

const icon = (e: string) => ({ focused }: { focused: boolean }) => <Text style={{ fontSize: 20, lineHeight: 24, opacity: focused ? 1 : 0.6 }}>{e}</Text>;

export default function TabsLayout() {
  const c = useColors();
  const { session, loading } = useAuth();
  // Utseendet följer profilen, så att samma tema gäller på webben och i appen.
  useEffect(() => {
    if (session)
      getApi()
        .getProfile()
        .then((p) => setAppearance(p.appearance))
        .catch(() => {});
  }, [session]);
  if (loading) return <Loading />;
  if (!session) return <Redirect href="/login" />;
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.bgElevated, borderTopColor: c.border, borderTopWidth: 2 },
        tabBarLabelStyle: { fontWeight: '800', fontSize: 11 },
      }}
    >
      <Tabs.Screen name="hem" options={{ title: 'Hem', tabBarIcon: icon('🏠') }} />
      <Tabs.Screen name="traning" options={{ title: 'Träna', tabBarIcon: icon('🎯') }} />
      <Tabs.Screen name="statistik" options={{ title: 'Statistik', tabBarIcon: icon('📈') }} />
      <Tabs.Screen name="framsteg" options={{ title: 'Framsteg', tabBarIcon: icon('🏆') }} />
      <Tabs.Screen name="vanner" options={{ title: 'Vänner', tabBarIcon: icon('👥') }} />
      <Tabs.Screen name="profil" options={{ title: 'Profil', tabBarIcon: icon('🧙') }} />
    </Tabs>
  );
}
