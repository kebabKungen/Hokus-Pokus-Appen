'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import type { ChallengeKind, ChallengeView, FriendPerson, FriendsData, LeaderboardPeriod, LeaderboardScope } from '@hpq/core';
import { SECTIONS, SECTION_CODES, type SectionCode } from '@hpq/types';
import { Avatar, TitleTag } from '@/components/Avatar';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

const nameOf = (p: FriendPerson) => p.displayName || p.username;
const msg = (e: unknown) => (e instanceof Error ? e.message : 'Något gick fel');

function timeLeft(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return 'slut';
  const h = Math.floor(ms / 3_600_000);
  return h >= 24 ? `${Math.floor(h / 24)} d ${h % 24} h kvar` : `${h} h kvar`;
}

function FriendsTab({ data, setData }: { data: FriendsData; setData: (d: FriendsData) => void }) {
  const [username, setUsername] = useState('');
  const [busy, setBusy] = useState(false);
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function run(fn: () => Promise<FriendsData>, ok?: string) {
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      setData(await fn());
      if (ok) setInfo(ok);
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <form
        className="card stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          if (username.trim()) void run(() => getApi().sendFriendRequest(username.trim()), 'Förfrågan skickad!').then(() => setUsername(''));
        }}
      >
        <label className="bold" htmlFor="friend-username">Lägg till vän</label>
        <div className="small muted">
          Skriv vännens användarnamn. Ditt är <b>@{data.me.username}</b> (ändras under Inställningar).
        </div>
        <div className="row">
          <input id="friend-username" className="input spacer" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="användarnamn" autoComplete="off" />
          <button className="btn" disabled={busy || !username.trim()}>Skicka</button>
        </div>
        {info && <div className="small" role="status">{info}</div>}
        {error && <div className="small" role="alert" style={{ color: 'var(--c-danger)' }}>{error}</div>}
      </form>

      {data.incoming.length > 0 && (
        <div className="card stack-sm">
          <div className="bold">Vänförfrågningar</div>
          {data.incoming.map((r) => (
            <div key={r.id} className="row between">
              <span>{nameOf(r.person)} <span className="small muted">@{r.person.username}</span></span>
              <span className="row" style={{ gap: 6 }}>
                <button className="btn small" disabled={busy} onClick={() => run(() => getApi().respondFriendRequest(r.id, true), 'Ni är nu vänner!')}>Acceptera</button>
                <button className="btn small secondary" disabled={busy} onClick={() => run(() => getApi().respondFriendRequest(r.id, false))}>Avböj</button>
              </span>
            </div>
          ))}
        </div>
      )}

      {data.cheers.length > 0 && (
        <div className="card stack-sm">
          <div className="bold">🍀 Lyckohälsningar</div>
          {data.cheers.slice(0, 5).map((c, i) => (
            <div key={i} className="small">{nameOf(c.from)} önskade dig lycka till · {new Date(c.date).toLocaleDateString('sv-SE')}</div>
          ))}
        </div>
      )}

      <div className="card stack-sm">
        <div className="bold">Mina vänner ({data.friends.length})</div>
        {data.friends.length === 0 && <div className="small muted">Inga vänner än. Lägg till någon med deras användarnamn.</div>}
        {data.friends.map((f) => (
          <div key={f.userId} className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
            <div className="row" style={{ gap: 10 }}>
              <Avatar person={f} size={40} />
              <div>
              <div className="bold">{nameOf(f)}</div>
              <TitleTag cosmetics={f.cosmetics} />
              <div className="small muted">
                🔥 {f.streak} {f.streak === 1 ? 'dag' : 'dagar'} · ⏱ {f.minutesThisWeek} min i veckan
                {f.lastActiveDate ? ` · senast ${f.lastActiveDate}` : ''}
              </div>
              </div>
            </div>
            <span className="row" style={{ gap: 6 }}>
              <button
                className="btn small"
                disabled={busy || f.cheeredToday}
                onClick={() => run(() => getApi().cheerFriend(f.userId), `Du önskade ${nameOf(f)} lycka till!`)}
              >
                {f.cheeredToday ? '🍀 Skickat' : '🍀 Lycka till'}
              </button>
              <button
                className="btn small ghost"
                disabled={busy}
                onClick={() => {
                  if (confirm(`Ta bort ${nameOf(f)} som vän?`)) void run(() => getApi().removeFriend(f.userId));
                }}
                aria-label={`Ta bort ${nameOf(f)}`}
              >
                ✕
              </button>
            </span>
          </div>
        ))}
      </div>

      {data.outgoing.length > 0 && (
        <div className="card stack-sm">
          <div className="bold">Skickade förfrågningar</div>
          {data.outgoing.map((r) => (
            <div key={r.id} className="small muted">Väntar på {nameOf(r.person)} (@{r.person.username})</div>
          ))}
        </div>
      )}
    </div>
  );
}

function LeaderboardTab() {
  const [period, setPeriod] = useState<LeaderboardPeriod>('week');
  const [scope, setScope] = useState<LeaderboardScope>('friends');
  const { data, error, loading, reload } = useData(() => getApi().getLeaderboard(period, scope), [period, scope]);
  return (
    <div className="card stack-sm">
      <div className="row between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="bold">🏆 Topplista</div>
        <div className="row" role="tablist" aria-label="Vilka" style={{ gap: 6 }}>
          {(['friends', 'global'] as const).map((s) => (
            <button key={s} role="tab" aria-selected={scope === s} className={`btn small ${scope === s ? '' : 'secondary'}`} onClick={() => setScope(s)}>
              {s === 'friends' ? 'Vänner' : 'Alla'}
            </button>
          ))}
        </div>
        <div className="row" role="tablist" aria-label="Period" style={{ gap: 6 }}>
          {(['week', 'month'] as const).map((p) => (
            <button key={p} role="tab" aria-selected={period === p} className={`btn small ${period === p ? '' : 'secondary'}`} onClick={() => setPeriod(p)}>
              {p === 'week' ? 'Veckan' : 'Månaden'}
            </button>
          ))}
        </div>
      </div>
      {loading && !data ? (
        <Loading />
      ) : error || !data ? (
        <ErrorBox message={error ?? ''} retry={reload} />
      ) : (
        <table style={{ width: '100%', borderCollapse: 'collapse' }}>
          <thead>
            <tr className="small muted" style={{ textAlign: 'left' }}>
              <th>#</th>
              <th>Namn</th>
              <th style={{ textAlign: 'right' }}>Minuter</th>
              <th style={{ textAlign: 'right' }}>XP</th>
              <th style={{ textAlign: 'right' }}>Rätt</th>
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.userId} style={{ fontWeight: r.isMe ? 700 : 400, borderTop: '1px solid var(--c-border)' }}>
                <td style={{ padding: '6px 0' }}>{r.rank === 1 ? '🥇' : r.rank === 2 ? '🥈' : r.rank === 3 ? '🥉' : r.rank}</td>
                <td>
                  <span className="row" style={{ gap: 8 }}>
                    <Avatar person={r} size={26} />
                    <span>{nameOf(r)}{r.isMe ? ' (du)' : ''}</span>
                  </span>
                </td>
                <td style={{ textAlign: 'right' }}>{r.minutes}</td>
                <td style={{ textAlign: 'right' }}>{r.xp}</td>
                <td style={{ textAlign: 'right' }}>{r.correct}/{r.answers}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {data && data.scope === 'friends' && data.rows.length < 2 && <div className="small muted">Lägg till vänner för att tävla på topplistan.</div>}
      {data && data.scope === 'global' && (
        <div className="small muted">
          {data.total} deltagare{data.total > 100 ? ' (topp 100 visas)' : ''}.{' '}
          {data.hiddenMe ? 'Du är dold för andra – bara du ser din placering. Ändra i inställningarna.' : 'Du kan dölja dig i inställningarna.'}
        </div>
      )}
    </div>
  );
}

function ChallengeCard({ c, onChange }: { c: ChallengeView; onChange: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const me = c.participants.find((p) => p.isMe);
  const other = c.participants.find((p) => !p.isMe);
  const title = c.kind === 'week_duel' ? '📅 Veckoduell' : `⚡ Samma frågor (${c.questionCount}${c.section ? ` · ${SECTIONS[c.section].label}` : ''})`;
  let status: string;
  if (c.status === 'running') status = timeLeft(c.expiresAt);
  else if (c.status === 'cancelled') status = 'Avbruten';
  else if (c.status === 'expired') status = 'Ingen spelade klart';
  else if (c.draw) status = 'Oavgjort!';
  else status = c.winnerId === me?.userId ? '🏆 Du vann! +50 XP' : `${other ? nameOf(other) : 'Vännen'} vann`;
  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="card stack-sm">
      <div className="row between">
        <span className="bold">{title}</span>
        <span className="small muted">{status}</span>
      </div>
      <div className="small muted">
        {c.kind === 'week_duel'
          ? 'Flest rätta svar på vanliga frågor under sju dagar vinner.'
          : 'Ni svarar på samma frågor. Flest rätt vinner, vid lika vinner den snabbaste.'}
      </div>
      {c.participants.map((p) => (
        <div key={p.userId} className="row between">
          <span>
            {nameOf(p)}
            {p.isMe ? ' (du)' : ''}
            {p.declined ? ' – avböjde' : ''}
          </span>
          <span className="bold">
            {p.score ?? '–'}
            {c.kind === 'same_questions' && p.finished && p.timeSec !== null ? <span className="small muted"> · {p.timeSec} s</span> : null}
            {c.kind === 'same_questions' && !p.finished && !p.declined ? <span className="small muted"> (ej klar)</span> : null}
          </span>
        </div>
      ))}
      <div className="row" style={{ gap: 6 }}>
        {c.canStart && (
          <button
            className="btn small"
            disabled={busy}
            onClick={() =>
              act(async () => {
                const s = await getApi().startChallenge(c.id);
                router.push(s.state === 'completed' ? `/pass/${s.id}/resultat` : `/pass/${s.id}`);
              })
            }
          >
            {c.mySessionId ? 'Fortsätt' : 'Spela'}
          </button>
        )}
        {c.canDecline && (
          <button className="btn small secondary" disabled={busy} onClick={() => act(async () => { await getApi().declineChallenge(c.id); onChange(); })}>
            {c.createdByMe ? 'Avbryt' : 'Avböj'}
          </button>
        )}
      </div>
      {error && <div className="small" role="alert" style={{ color: 'var(--c-danger)' }}>{error}</div>}
    </div>
  );
}

function ChallengesTab({ friends }: { friends: FriendsData['friends'] }) {
  const { data, error, loading, reload } = useData(() => getApi().listChallenges());
  const [friendId, setFriendId] = useState('');
  const [kind, setKind] = useState<ChallengeKind>('week_duel');
  const [section, setSection] = useState<SectionCode | ''>('');
  const [count, setCount] = useState(10);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  async function create() {
    setBusy(true);
    setErr(null);
    try {
      await getApi().createChallenge({ friendId, kind, ...(kind === 'same_questions' ? { section: section || null, count } : {}) });
      reload();
    } catch (e) {
      setErr(msg(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="stack">
      <div className="card stack-sm">
        <div className="bold">⚔️ Utmana en vän</div>
        {friends.length === 0 ? (
          <div className="small muted">Lägg till en vän först.</div>
        ) : (
          <>
            <select className="input" value={friendId} onChange={(e) => setFriendId(e.target.value)} aria-label="Vän">
              <option value="">Välj vän…</option>
              {friends.map((f) => (
                <option key={f.userId} value={f.userId}>{nameOf(f)}</option>
              ))}
            </select>
            <div className="row" role="radiogroup" aria-label="Typ av tävling" style={{ gap: 6 }}>
              {(['week_duel', 'same_questions'] as const).map((k) => (
                <button key={k} role="radio" aria-checked={kind === k} className={`btn small ${kind === k ? '' : 'secondary'}`} onClick={() => setKind(k)}>
                  {k === 'week_duel' ? '📅 Veckoduell' : '⚡ Samma frågor'}
                </button>
              ))}
            </div>
            {kind === 'same_questions' && (
              <div className="row">
                <select className="input spacer" value={section} onChange={(e) => setSection(e.target.value as SectionCode | '')} aria-label="Delprov">
                  <option value="">Blandat</option>
                  {SECTION_CODES.map((s) => (
                    <option key={s} value={s}>{SECTIONS[s].label} – {SECTIONS[s].name}</option>
                  ))}
                </select>
                <select className="input" value={count} onChange={(e) => setCount(Number(e.target.value))} aria-label="Antal frågor">
                  {[5, 10, 15, 20].map((n) => (
                    <option key={n} value={n}>{n} frågor</option>
                  ))}
                </select>
              </div>
            )}
            <button className="btn" disabled={busy || !friendId} onClick={create}>Skicka utmaning</button>
            {err && <div className="small" role="alert" style={{ color: 'var(--c-danger)' }}>{err}</div>}
          </>
        )}
      </div>
      {loading && !data ? (
        <Loading />
      ) : error || !data ? (
        <ErrorBox message={error ?? ''} retry={reload} />
      ) : data.length === 0 ? (
        <div className="small muted">Inga tävlingar än.</div>
      ) : (
        data.map((c) => <ChallengeCard key={c.id} c={c} onChange={reload} />)
      )}
    </div>
  );
}

type Tab = 'friends' | 'leaderboard' | 'challenges';

function Friends() {
  const [tab, setTab] = useState<Tab>('friends');
  const { data, error, loading, reload, setData } = useData(() => getApi().getFriends());
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  const current = data;
  return (
    <div className="stack">
      <TopBar title="Vänner" />
      <div className="row" role="tablist" aria-label="Vänner" style={{ gap: 6 }}>
        {([
          ['friends', '👥 Vänner'],
          ['leaderboard', '🏆 Topplista'],
          ['challenges', '⚔️ Tävlingar'],
        ] as const).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`btn small ${tab === k ? '' : 'secondary'}`} onClick={() => setTab(k)}>
            {label}
            {k === 'friends' && current.incoming.length > 0 ? ` (${current.incoming.length})` : ''}
          </button>
        ))}
      </div>
      {tab === 'friends' && <FriendsTab data={current} setData={setData} />}
      {tab === 'leaderboard' && <LeaderboardTab />}
      {tab === 'challenges' && <ChallengesTab friends={current.friends} />}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Friends />
    </AppShell>
  );
}
