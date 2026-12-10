import { useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { Button, Card, Row, T } from './components';
import { useColors } from './theme';

/**
 * Över-luften-uppdateringar (issue #12). expo-updates letar själv efter en uppdatering vid start
 * (utan att vänta på nätet) och laddar ner den i bakgrunden. Här visas en ruta när den är klar,
 * och versionsinformation i inställningarna. Allt fel fångas: appen kör då vidare på befintlig kod.
 */

/** Ruta överst i appen när en nedladdad uppdatering väntar. */
export function UpdateBanner() {
  const c = useColors();
  const insets = useSafeAreaInsets();
  const { isUpdatePending } = Updates.useUpdates();
  const [hidden, setHidden] = useState(false);
  if (!Updates.isEnabled || !isUpdatePending || hidden) return null;
  return (
    <View
      accessibilityRole="alert"
      style={{
        position: 'absolute',
        top: 0,
        left: 0,
        right: 0,
        zIndex: 10,
        backgroundColor: c.primary,
        paddingTop: insets.top + 8,
        paddingBottom: 10,
        paddingHorizontal: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
      }}
    >
      <T bold color={c.onPrimary} style={{ flex: 1 }}>
        Ny version finns
      </T>
      <Button variant="secondary" title="Starta om" onPress={() => void restart()} />
      <Button variant="ghost" title="Senare" onPress={() => setHidden(true)} />
    </View>
  );
}

async function restart() {
  try {
    await Updates.reloadAsync();
  } catch {
    // Går omstarten inte används uppdateringen i stället nästa gång appen startas.
  }
}

const fmt = (d: Date | null | undefined) =>
  d ? d.toLocaleString('sv-SE', { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }) : '–';

/** Versionsinformation och knapp för att leta efter uppdatering. */
export function VersionCard() {
  const { currentlyRunning, isUpdatePending } = Updates.useUpdates();
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setStatus('Letar efter uppdatering…');
    try {
      const res = await Updates.checkForUpdateAsync();
      if (!res.isAvailable) {
        setStatus('Du har den senaste versionen.');
        return;
      }
      setStatus('Laddar ner…');
      await Updates.fetchUpdateAsync();
      setStatus('Uppdateringen är nedladdad.');
    } catch (e) {
      setStatus(`Kunde inte leta efter uppdatering (${e instanceof Error ? e.message : 'okänt fel'}). Appen fungerar som vanligt.`);
    } finally {
      setBusy(false);
    }
  }

  const runtime = currentlyRunning.runtimeVersion ?? Updates.runtimeVersion;
  return (
    <Card>
      <T bold>📦 Version</T>
      <Row gap={8}>
        <T size="sm" muted style={{ width: 110 }}>
          Appversion
        </T>
        <T size="sm">{Constants.expoConfig?.version ?? '–'}</T>
      </Row>
      <Row gap={8}>
        <T size="sm" muted style={{ width: 110 }}>
          Kod
        </T>
        <T size="sm" style={{ flex: 1 }}>
          {!Updates.isEnabled
            ? 'Utvecklingsläge (uppdateringar av)'
            : currentlyRunning.isEmbeddedLaunch
              ? 'Inbyggd i APK:n'
              : `Uppdatering ${currentlyRunning.updateId?.slice(0, 8) ?? ''} från ${fmt(currentlyRunning.createdAt)}`}
        </T>
      </Row>
      <Row gap={8}>
        <T size="sm" muted style={{ width: 110 }}>
          Kanal
        </T>
        <T size="sm">{currentlyRunning.channel ?? Updates.channel ?? '–'}</T>
      </Row>
      <Row gap={8}>
        <T size="sm" muted style={{ width: 110 }}>
          Native-version
        </T>
        <T size="sm">{runtime ? runtime.slice(0, 12) : '–'}</T>
      </Row>
      {status ? <T size="sm">{status}</T> : null}
      {Updates.isEnabled ? (
        isUpdatePending ? (
          <Button title="Starta om och uppdatera" onPress={() => void restart()} />
        ) : (
          <Button variant="secondary" title="Sök efter uppdatering" loading={busy} disabled={busy} onPress={() => void check()} />
        )
      ) : null}
    </Card>
  );
}
