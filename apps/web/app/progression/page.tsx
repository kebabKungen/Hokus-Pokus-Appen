'use client';
import Link from 'next/link';
import { AppShell } from '@/components/AppShell';
import { Bars } from '@/components/Chart';
import { Mascot } from '@/components/Mascot';
import { Bar, ErrorBox, Loading, TopBar, iconFor } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

function Progress() {
  const { data: p, error, loading, reload } = useData(() => getApi().getProgress());
  if (loading && !p) return <Loading />;
  if (error || !p) return <ErrorBox message={error ?? ''} retry={reload} />;
  const unlocked = p.achievements.filter((a) => a.unlockedAt).length;
  const last30 = p.xpHistory.slice(-30);
  return (
    <div className="stack">
      <TopBar title="Framsteg" />
      <Link href="/butik" className="card clickable row">
        <span className="bold">🛍️ Butik</span>
        <span className="small muted">Ramar, profilbilder, titlar och teman för din XP</span>
        <span className="spacer" />
        <span>›</span>
      </Link>
      <div className="card accent row">
        <Mascot mood="celebrate" size={72} />
        <div className="spacer stack-sm">
          <div className="bold" style={{ fontSize: 22 }}>Nivå {p.level.level} · {p.level.title}</div>
          <Bar value={p.level.progress} kind="xp" label="Framsteg mot nästa nivå" />
          <div className="small muted">{p.level.isMax ? 'Högsta nivån!' : `${p.level.xpForNextLevel} XP till nivå ${p.level.level + 1}`} · totalt {p.level.xpTotal} XP</div>
        </div>
      </div>
      <div className="card stack-sm">
        <div className="row between">
          <span className="bold">🔥 Streak: {p.streak.current} {p.streak.current === 1 ? 'dag' : 'dagar'}</span>
          <span className="small muted">Längsta: {p.streak.longest}</span>
        </div>
        <div className="small muted">
          {p.streak.activeToday ? 'Dagens streak är säkrad!' : p.streak.atRisk ? 'Svara på minst 5 frågor idag för att behålla streaken.' : 'Svara på minst 5 frågor för att starta en streak.'}
          {p.streak.nextMilestone && ` Nästa milstolpe: ${p.streak.nextMilestone} dagar.`}
        </div>
        <div className="small">🧊 Streak freeze: {p.freezesAvailable} (räddar automatiskt en missad dag – du får en ny när du klarar veckomålet)</div>
        <div className="cal" aria-label="Aktivitet senaste 120 dagarna">
          {p.calendar.map((d) => (
            <span key={d.date} className={d.active ? 'on' : d.frozen ? 'frozen' : ''} title={`${d.date}: ${d.answers} frågor`} />
          ))}
        </div>
      </div>
      <div className="card stack-sm">
        <div className="bold">XP senaste 30 dagarna</div>
        <Bars data={last30.map((d) => ({ label: d.date.slice(8), value: d.xp }))} />
      </div>
      <div className="card stack">
        <div className="bold">Achievements ({unlocked}/{p.achievements.length})</div>
        {p.achievements.map((a) => (
          <div key={a.code} className={`ach ${a.unlockedAt ? 'unlocked' : ''}`}>
            <span className="badge" aria-hidden="true">{iconFor(a.icon)}</span>
            <div className="spacer stack-sm" style={{ gap: 2 }}>
              <div className="row between"><span className="bold">{a.title}</span>{a.xpReward > 0 && <span className="xs muted">+{a.xpReward} XP</span>}</div>
              <div className="small muted">{a.description}</div>
              {!a.unlockedAt && <Bar value={a.progress} label={`Framsteg ${a.title}`} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Progress />
    </AppShell>
  );
}
