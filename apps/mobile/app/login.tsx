import { router } from 'expo-router';
import { useState } from 'react';
import { TextInput } from 'react-native';
import { BRAND } from '@hpq/brand';
import { Button, Card, Mascot, Screen, T } from '@/components';
import { configured, supabase } from '@/client';
import { useColors } from '@/theme';

export default function Login() {
  const c = useColors();
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const input = { borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, fontSize: 16, color: c.text, backgroundColor: c.surfaceMuted };

  async function submit() {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === 'signup') {
        const { data, error } = await supabase().auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        if (!data.session) setInfo('Kolla din e-post och bekräfta kontot, logga sedan in.');
        else router.replace('/onboarding');
      } else {
        const { error } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace('/hem');
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Något gick fel';
      setError(/invalid login/i.test(msg) ? 'Fel e-post eller lösenord.' : /already registered/i.test(msg) ? 'Kontot finns redan.' : msg);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card style={{ alignItems: 'center', borderWidth: 0, backgroundColor: 'transparent' }}>
        <Mascot mood="celebrate" size={130} />
        <T size="xxl" bold center>{BRAND.appName}</T>
        <T muted center>{BRAND.tagline}</T>
      </Card>
      {!configured && (
        <Card style={{ borderColor: c.danger }}>
          <T size="sm">Appen saknar serveradress. Sätt EXPO_PUBLIC_API_URL, EXPO_PUBLIC_SUPABASE_URL och EXPO_PUBLIC_SUPABASE_ANON_KEY (se README).</T>
        </Card>
      )}
      <T bold>E-post</T>
      <TextInput style={input} autoCapitalize="none" autoComplete="email" keyboardType="email-address" value={email} onChangeText={setEmail} accessibilityLabel="E-post" />
      <T bold>Lösenord</T>
      <TextInput style={input} secureTextEntry autoComplete={mode === 'signup' ? 'new-password' : 'password'} value={password} onChangeText={setPassword} accessibilityLabel="Lösenord" />
      {error && <T color={c.danger} bold>{error}</T>}
      {info && <Card accent><T>{info}</T></Card>}
      <Button title={mode === 'signup' ? 'Skapa konto' : 'Logga in'} loading={busy} disabled={!email || password.length < 8} onPress={submit} />
      <Button
        variant="ghost"
        title={mode === 'signup' ? 'Har du redan ett konto? Logga in' : 'Inget konto? Skapa ett'}
        onPress={() => setMode(mode === 'signup' ? 'login' : 'signup')}
      />
    </Screen>
  );
}
