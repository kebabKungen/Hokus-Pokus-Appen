'use client';
import Link from 'next/link';
import { SESSION_MODE_LABELS, findProgram, formatHp } from '@hpq/types';
import { AppShell } from '@/components/AppShell';
import { Mascot } from '@/components/Mascot';
import { Avatar, TitleTag } from '@/components/Avatar';
import { ErrorBox, Loading } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

function ProfileView() {
  const { data, error, loading, reload } = useData(async () => {
    const api = getApi();
    const [profile, sessions, admin] = await Promise.all([
      api.getProfile(),
      api.listSessions(),
      api.adminStatus().catch(() => ({ isAdmin: false })),
    ]);
    return { profile, sessions, isAdmin: admin.isAdmin };
  });
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  const { profile: p, sessions } = data;
  const days = p.examDate ? Math.ceil((Date.parse(p.examDate) - Date.now()) / 86400000) : null;
  return (
    <div className="stack">
      <div className="card center stack-sm">
        <div style={{ display: 'grid', placeItems: 'center' }}>
          {p.cosmetics.avatar || p.cosmetics.frame ? <Avatar person={p} size={88} /> : <Mascot size={96} />}
        </div>
        <h1 style={{ margin: 0 }}>{p.displayName || p.username}</h1>
        <TitleTag cosmetics={p.cosmetics} />
        <div className="muted small">@{p.username} · medlem sedan {p.createdAt.slice(0, 10)}</div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <span className="pill">🎯 Mål {formatHp(p.targetScore)}{findProgram(p.targetProgram) ? ` · ${findProgram(p.targetProgram)!.name}` : ''}</span>
          <span className="pill xp">⚡ {p.xpTotal} XP</span>
          {days !== null && days >= 0 && <span className="pill">📅 {days} dagar kvar</span>}
        </div>
        <div className="row" style={{ justifyContent: 'center' }}>
          <Link href="/butik" className="btn">🛍️ Butik</Link>
          <Link href="/installningar" className="btn secondary">Inställningar</Link>
          {data.isAdmin && <Link href="/admin" className="btn secondary">🛡️ Admin</Link>}
        </div>
      </div>
      <div className="card stack-sm">
        <div className="bold">Senaste passen</div>
        {sessions.length === 0 && <p className="small muted">Inga pass än.</p>}
        {sessions.slice(0, 30).map((s) => (
          <Link
            key={s.id}
            href={s.state === 'completed' ? `/pass/${s.id}/resultat` : `/pass/${s.id}`}
            className="row small"
            style={{ color: 'inherit', textDecoration: 'none', padding: '6px 0', borderBottom: '1px solid var(--c-border)' }}
          >
            <span>{SESSION_MODE_LABELS[s.mode]}</span>
            <span className="muted">{s.startedAt.slice(0, 10)}</span>
            <span className="spacer" />
            <span className="bold">{s.state === 'abandoned' ? 'Avbrutet' : s.state === 'completed' ? `${s.correct}/${s.answered}` : `Pågår ${s.answered}/${s.total}`}</span>
          </Link>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <ProfileView />
    </AppShell>
  );
}
