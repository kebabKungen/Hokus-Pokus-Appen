import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, Share, Text, TextInput, View } from 'react-native';
import type { AdminUser } from '@hpq/core';
import { Button, Card, ErrorView, Loading, Pill, Row, Screen, T } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

const when = (iso: string | null) => {
  if (!iso) return 'aldrig';
  const d = new Date(iso);
  return `${d.getDate()}/${d.getMonth() + 1} ${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Bekräftelse innan en ändring, som en Promise. */
function confirm(title: string, message: string, action: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(title, message, [
      { text: 'Avbryt', style: 'cancel', onPress: () => resolve(false) },
      { text: action, style: 'destructive', onPress: () => resolve(true) },
    ]),
  );
}

/** Ett nytt lösenord visas en gång – det sparas inte och kan inte visas igen. */
function PasswordBox({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const c = useColors();
  return (
    <Card accent>
      <T bold>Lösenord för {email}</T>
      <Text selectable style={{ fontSize: 18, fontFamily: 'monospace', color: c.text }}>
        {password}
      </Text>
      <T size="sm">
        Visas bara nu – ge det till personen och stäng. Det sparas inte och kan inte visas igen. Personen kan byta det under Inställningar.
      </T>
      <Row>
        <Button title="Dela" onPress={() => void Share.share({ message: password })} />
        <Button variant="secondary" title="Stäng" onPress={onClose} />
      </Row>
    </Card>
  );
}

function UserRow({ u, busy, onReset, onRemove }: { u: AdminUser; busy: boolean; onReset: () => void; onRemove: () => void }) {
  return (
    <Card>
      <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <T bold style={{ flexShrink: 1 }}>
          {u.email}
        </T>
        <Pill>{u.isAdmin ? '🛡️ Admin' : u.source === 'env' ? 'Vercel' : 'Tillagd här'}</Pill>
      </Row>
      <T size="sm" muted>
        {u.accountExists ? `Senast inloggad: ${when(u.lastSignInAt)}` : u.email.startsWith('@') ? 'Hela domänen' : 'Inget konto än'}
      </T>
      {u.source === 'app' && (
        <Row style={{ flexWrap: 'wrap' }}>
          {u.accountExists && <Button variant="secondary" title="Återställ lösenord" disabled={busy} onPress={onReset} />}
          <Button variant="ghost" title="Ta bort åtkomst" disabled={busy} onPress={onRemove} />
        </Row>
      )}
      {u.source === 'env' && !u.isAdmin && (
        <T size="xs" muted>
          Styrs av ALLOWED_EMAILS i Vercel och ändras där.
        </T>
      )}
    </Card>
  );
}

export default function AdminScreen() {
  const c = useColors();
  const { data, error, loading, reload, setData } = useData(async () => {
    const { isAdmin } = await getApi().adminStatus();
    return isAdmin ? await getApi().adminListUsers() : null;
  });
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null);

  if (loading && data === null && !error) return <Loading />;
  if (error)
    return (
      <Screen>
        <ErrorView message={error} retry={reload} />
      </Screen>
    );

  const back = (
    <Row>
      <Button variant="secondary" title="← Tillbaka" onPress={() => router.back()} />
    </Row>
  );
  if (!data)
    return (
      <Screen>
        {back}
        <Card style={{ alignItems: 'center' }}>
          <T bold>Ingen behörighet</T>
          <T size="sm" muted>
            Adminpanelen är bara för admin.
          </T>
        </Card>
      </Screen>
    );

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : 'Något gick fel', error: true });
    } finally {
      setBusy(false);
    }
  }
  const refresh = async () => setData(await getApi().adminListUsers());
  const add = () =>
    run(async () => {
      const res = await getApi().adminAddUser(email);
      setEmail('');
      setShown(res.password ? { email: res.user.email, password: res.password } : null);
      setMsg({
        text: res.password
          ? `Kontot ${res.user.email} är skapat.`
          : `${res.user.email} har fått tillbaka åtkomsten (samma lösenord som tidigare).`,
      });
      await refresh();
    });
  const reset = (u: AdminUser) =>
    run(async () => {
      if (!(await confirm('Återställ lösenord', `Det gamla lösenordet för ${u.email} slutar fungera och personen loggas ut.`, 'Återställ')))
        return;
      const res = await getApi().adminResetPassword(u.email);
      setShown({ email: res.email, password: res.password });
      setMsg({ text: `Nytt lösenord för ${res.email}.` });
    });
  const remove = (u: AdminUser) =>
    run(async () => {
      if (!(await confirm('Ta bort åtkomst', `${u.email} kan inte längre använda appen. Kontot och dess data finns kvar.`, 'Ta bort')))
        return;
      await getApi().adminRemoveAccess(u.email);
      if (shown?.email === u.email) setShown(null);
      setMsg({ text: `${u.email} har inte längre åtkomst.` });
      await refresh();
    });

  return (
    <Screen>
      {back}
      <T size="xxl" bold>
        Admin
      </T>
      <Card>
        <T bold>Lägg till e-postadress</T>
        <T size="sm" muted>
          Kontot skapas direkt med ett starkt slumpat lösenord (20 tecken) som visas en gång.
        </T>
        <TextInput
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          placeholder="namn@exempel.se"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="E-postadress"
          style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 10, color: c.text, backgroundColor: c.surfaceMuted }}
        />
        <Button title={busy ? 'Arbetar…' : 'Skapa konto'} disabled={busy || !email.trim()} onPress={() => void add()} />
      </Card>
      {msg ? (
        <T size="sm" color={msg.error ? c.danger : undefined}>
          {msg.text}
        </T>
      ) : null}
      {shown && <PasswordBox email={shown.email} password={shown.password} onClose={() => setShown(null)} />}
      <T size="xl" bold>
        Åtkomst ({data.users.length})
      </T>
      {data.users.map((u) => (
        <View key={u.email}>
          <UserRow u={u} busy={busy} onReset={() => void reset(u)} onRemove={() => void remove(u)} />
        </View>
      ))}
    </Screen>
  );
}
