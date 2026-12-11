import { router } from 'expo-router';
import { useState } from 'react';
import { Alert, TextInput, View } from 'react-native';
import type { ChallengeKind, ChallengeView, FriendPerson, FriendsData, LeaderboardPeriod, LeaderboardScope } from '@hpq/core';
import { SECTIONS, SECTION_CODES, type SectionCode } from '@hpq/types';
import { Button, Card, Choice, ErrorView, Loading, Row, Screen, T, styles } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';
import { useData } from '@/use-data';
import { Avatar, TitleTag } from '@/Avatar';

const nameOf = (p: FriendPerson) => p.displayName || p.username;
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Något gick fel');

function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'slut';
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h kvar` : `${h} h kvar`;
}

function FriendsTab({ data, setData }: { data: FriendsData; setData: (d: FriendsData) => void }) {
  const c = useColors();
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  async function run(fn: () => Promise<FriendsData>, ok?: string) {
    setBusy(true);
    setNote(null);
    try {
      setData(await fn());
      if (ok) setNote(ok);
    } catch (e) {
      setNote(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Card>
        <T bold>Lägg till vän</T>
        <T size="sm" muted>Ditt användarnamn: @{data.me.username}</T>
        <TextInput
          value={username}
          onChangeText={setUsername}
          autoCapitalize="none"
          autoCorrect={false}
          placeholder="vännens användarnamn"
          placeholderTextColor={c.textMuted}
          accessibilityLabel="Vännens användarnamn"
          style={{ borderWidth: 2, borderColor: c.border, borderRadius: 12, padding: 12, color: c.text, backgroundColor: c.surfaceMuted }}
        />
        <Button
          title="Skicka förfrågan"
          disabled={busy || !username.trim()}
          onPress={() => run(() => getApi().sendFriendRequest(username.trim()), 'Förfrågan skickad!').then(() => setUsername(''))}
        />
        {note && <T size="sm" bold>{note}</T>}
      </Card>
      {data.incoming.length > 0 && (
        <Card>
          <T bold>Vänförfrågningar</T>
          {data.incoming.map((r) => (
            <View key={r.id} style={{ gap: 6 }}>
              <T>{nameOf(r.person)} <T size="sm" muted>@{r.person.username}</T></T>
              <Row>
                <Button title="Acceptera" disabled={busy} onPress={() => run(() => getApi().respondFriendRequest(r.id, true), 'Ni är nu vänner!')} style={{ flex: 1 }} />
                <Button title="Avböj" variant="secondary" disabled={busy} onPress={() => run(() => getApi().respondFriendRequest(r.id, false))} style={{ flex: 1 }} />
              </Row>
            </View>
          ))}
        </Card>
      )}
      {data.cheers.length > 0 && (
        <Card>
          <T bold>🍀 Lyckohälsningar</T>
          {data.cheers.slice(0, 5).map((x, i) => (
            <T key={i} size="sm">{nameOf(x.from)} önskade dig lycka till</T>
          ))}
        </Card>
      )}
      <Card>
        <T bold>Mina vänner ({data.friends.length})</T>
        {data.friends.length === 0 && <T size="sm" muted>Inga vänner än.</T>}
        {data.friends.map((f) => (
          <View key={f.userId} style={{ gap: 6, marginTop: 6 }}>
            <Row>
              <Avatar person={f} size={36} />
              <View style={{ flex: 1 }}>
                <T bold>{nameOf(f)}</T>
                <TitleTag cosmetics={f.cosmetics} />
              </View>
            </Row>
            <T size="sm" muted>🔥 {f.streak} {f.streak === 1 ? 'dag' : 'dagar'} · ⏱ {f.minutesThisWeek} min i veckan</T>
            <Row>
              <Button
                title={f.cheeredToday ? '🍀 Skickat' : '🍀 Lycka till'}
                disabled={busy || f.cheeredToday}
                onPress={() => run(() => getApi().cheerFriend(f.userId), `Du önskade ${nameOf(f)} lycka till!`)}
                style={{ flex: 1 }}
              />
              <Button
                title="Ta bort"
                variant="ghost"
                disabled={busy}
                onPress={() =>
                  Alert.alert('Ta bort vän?', nameOf(f), [
                    { text: 'Avbryt', style: 'cancel' },
                    { text: 'Ta bort', style: 'destructive', onPress: () => void run(() => getApi().removeFriend(f.userId)) },
                  ])
                }
              />
            </Row>
          </View>
        ))}
      </Card>
      {data.outgoing.length > 0 && (
        <Card>
          <T bold>Skickade förfrågningar</T>
          {data.outgoing.map((r) => <T key={r.id} size="sm" muted>Väntar på {nameOf(r.person)}</T>)}
        </Card>
      )}
    </>
  );
}

function LeaderboardTab() {
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('friends');
  const { data, error, loading, reload } = useData(() => getApi().getLeaderboard(period, scope), [period, scope]);
  return (
    <Card>
      <T bold>🏆 Topplista</T>
      <Row>
        <Choice label="Vänner" selected={scope === 'friends'} onPress={() => setScope('friends')} style={{ flex: 1 }} />
        <Choice label="Alla" selected={scope === 'global'} onPress={() => setScope('global')} style={{ flex: 1 }} />
      </Row>
      <Row>
        <Choice label="Veckan" selected={period === 'week'} onPress={() => setPeriod('week')} style={{ flex: 1 }} />
        <Choice label="Månaden" selected={period === 'month'} onPress={() => setPeriod('month')} style={{ flex: 1 }} />
      </Row>
      {loading && !data ? (
        <Loading />
      ) : !data ? (
        <ErrorView message={error ?? ''} retry={reload} />
      ) : (
        data.rows.map((r) => (
          <Row key={r.userId}>
            <T bold style={{ width: 28 }}>{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : String(r.rank)}</T>
            <Avatar person={r} size={24} />
            <T bold={r.isMe} style={{ flex: 1 }}>{nameOf(r)}{r.isMe ? ' (du)' : ''}</T>
            <T size="sm" muted>{r.minutes} min · {r.xp} XP · {r.correct} rätt</T>
          </Row>
        ))
      )}
      {data && data.scope === 'friends' && data.rows.length < 2 && <T size="sm" muted>Lägg till vänner för att tävla på topplistan.</T>}
      {data && data.scope === 'global' && (
        <T size="sm" muted>
          {data.total} deltagare{data.total > 100 ? ' (topp 100 visas)' : ''}.{' '}
          {data.hiddenMe ? 'Du är dold för andra – bara du ser din placering. Ändra i inställningarna.' : 'Du kan dölja dig i inställningarna.'}
        </T>
      )}
    </Card>
  );
}

function ChallengeCard({ ch, onChange }: { ch: ChallengeView; onChange: () => void }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const me = ch.participants.find((p) => p.isMe);
  const other = ch.participants.find((p) => !p.isMe);
  const title = ch.kind === 'week_duel' ? '📅 Veckoduell' : `⚡ Samma frågor (${ch.questionCount}${ch.section ? ` · ${SECTIONS[ch.section].label}` : ''})`;
  const status =
    ch.status === 'running'
      ? timeLeft(ch.expiresAt)
      : ch.status === 'cancelled'
        ? 'Avbruten'
        : ch.status === 'expired'
          ? 'Ingen spelade klart'
          : ch.draw
            ? 'Oavgjort!'
            : ch.winnerId === me?.userId
              ? '🏆 Du vann! +50 XP'
              : `${other ? nameOf(other) : 'Vännen'} vann`;
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card>
      <Row>
        <T bold style={{ flex: 1 }}>{title}</T>
        <T size="sm" muted>{status}</T>
      </Row>
      {ch.participants.map((p) => (
        <Row key={p.userId}>
          <T style={{ flex: 1 }}>{nameOf(p)}{p.isMe ? ' (du)' : ''}{p.declined ? ' – avböjde' : ''}</T>
          <T bold>
            {p.score ?? '–'}
            {ch.kind === 'same_questions' && p.finished && p.timeSec !== null ? ` · ${p.timeSec} s` : ''}
            {ch.kind === 'same_questions' && !p.finished && !p.declined ? ' (ej klar)' : ''}
          </T>
        </Row>
      ))}
      <Row>
        {ch.canStart && (
          <Button
            title={ch.mySessionId ? 'Fortsätt' : 'Spela'}
            disabled={busy}
            onPress={() =>
              act(async () => {
                const s = await getApi().startChallenge(ch.id);
                router.push(s.state === 'completed' ? `/resultat/${s.id}` : `/pass/${s.id}`);
              })
            }
            style={{ flex: 1 }}
          />
        )}
        {ch.canDecline && (
          <Button
            title={ch.createdByMe ? 'Avbryt' : 'Avböj'}
            variant="secondary"
            disabled={busy}
            onPress={() => act(async () => { await getApi().declineChallenge(ch.id); onChange(); })}
            style={{ flex: 1 }}
          />
        )}
      </Row>
      {err && <T size="sm" bold>{err}</T>}
    </Card>
  );
}

function ChallengesTab({ friends }: { friends: FriendsData['friends'] }) {
  const { data, error, loading, reload } = useData(() => getApi().listChallenges());
  const [friendId, setFriendId] = useState<string | null>(null);
  const [kind, setKind] = useState<ChallengeKind>('week_duel');
  const [section, setSection] = useState<SectionCode | null>(null);
  const [count, setCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function create() {
    if (!friendId) return;
    setBusy(true);
    setErr(null);
    try {
      await getApi().createChallenge({ friendId, kind, ...(kind === 'same_questions' ? { section, count } : {}) });
      reload();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Card>
        <T bold>⚔️ Utmana en vän</T>
        {friends.length === 0 ? (
          <T size="sm" muted>Lägg till en vän först.</T>
        ) : (
          <>
            <View style={styles.grid}>
              {friends.map((f) => <Choice key={f.userId} label={nameOf(f)} selected={friendId === f.userId} onPress={() => setFriendId(f.userId)} style={{ width: '48%' }} />)}
            </View>
            <Row>
              <Choice label="📅 Veckoduell" sub="Flest rätt på 7 dagar" selected={kind === 'week_duel'} onPress={() => setKind('week_duel')} style={{ flex: 1 }} />
              <Choice label="⚡ Samma frågor" sub="Flest rätt, sedan snabbast" selected={kind === 'same_questions'} onPress={() => setKind('same_questions')} style={{ flex: 1 }} />
            </Row>
            {kind === 'same_questions' && (
              <>
                <View style={styles.grid}>
                  <Choice label="Blandat" selected={section === null} onPress={() => setSection(null)} style={{ width: '23%' }} />
                  {SECTION_CODES.map((s) => <Choice key={s} label={SECTIONS[s].label} selected={section === s} onPress={() => setSection(s)} style={{ width: '23%' }} />)}
                </View>
                <View style={styles.grid}>
                  {[5, 10, 15, 20].map((n) => <Choice key={n} label={`${n}`} sub="frågor" selected={count === n} onPress={() => setCount(n)} style={{ width: '23%' }} />)}
                </View>
              </>
            )}
            <Button title="Skicka utmaning" disabled={busy || !friendId} onPress={create} />
            {err && <T size="sm" bold>{err}</T>}
          </>
        )}
      </Card>
      {loading && !data ? (
        <Loading />
      ) : !data ? (
        <ErrorView message={error ?? ''} retry={reload} />
      ) : data.length === 0 ? (
        <T size="sm" muted>Inga tävlingar än.</T>
      ) : (
        data.map((ch) => <ChallengeCard key={ch.id} ch={ch} onChange={reload} />)
      )}
    </>
  );
}

type Tab = 'friends' | 'leaderboard' | 'challenges';

export default function Friends() {
  const [tab, setTab] = useState<Tab>('friends');
  const { data, error, loading, reload, setData } = useData(() => getApi().getFriends());
  if (loading && !data) return <Loading />;
  if (!data) return <Screen><ErrorView message={error ?? ''} retry={reload} /></Screen>;
  return (
    <Screen>
      <T size="xxl" bold>Vänner</T>
      <Row>
        <Choice label={`👥${data.incoming.length ? ` (${data.incoming.length})` : ''}`} sub="Vänner" selected={tab === 'friends'} onPress={() => setTab('friends')} style={{ flex: 1 }} />
        <Choice label="🏆" sub="Topplista" selected={tab === 'leaderboard'} onPress={() => setTab('leaderboard')} style={{ flex: 1 }} />
        <Choice label="⚔️" sub="Tävlingar" selected={tab === 'challenges'} onPress={() => setTab('challenges')} style={{ flex: 1 }} />
      </Row>
      {tab === 'friends' && <FriendsTab data={data} setData={setData} />}
      {tab === 'leaderboard' && <LeaderboardTab />}
      {tab === 'challenges' && <ChallengesTab friends={data.friends} />}
    </Screen>
  );
}
