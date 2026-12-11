'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { MASCOT_LINES, pickLine } from '@hpq/brand';
import { SECTIONS, SESSION_MODE_LABELS, formatDuration } from '@hpq/types';
import { AppShell } from '@/components/AppShell';
import { Bars } from '@/components/Chart';
import { Speech } from '@/components/Mascot';
import { AdmissionSummary } from '@/components/Admission';
import { ScoreCard } from '@/components/ScoreCard';
import { Bar, ErrorBox, Loading } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useStartSession } from '@/lib/start';
import { useData } from '@/lib/use-data';

const WEEKDAYS = ['Mån', 'Tis', 'Ons', 'Tor', 'Fre', 'Lör', 'Sön'];

function Home() {
  const router = useRouter();
  const { data: d, error, loading, reload } = useData(() => getApi().getDashboard());
  const { start, busy, error: startError } = useStartSession();
  useEffect(() => {
    if (d && !d.profile.onboardingCompleted) router.replace('/onboarding');
  }, [d, router]);
  if (loading && !d) return <Loading />;
  if (error || !d) return <ErrorBox message={error ?? ''} retry={reload} />;

  const line = d.streak.atRisk
    ? pickLine(MASCOT_LINES.streakRisk, d.streak.current)
    : d.dailyGoal.completed
      ? pickLine(MASCOT_LINES.goalDone, d.week.answers)
      : pickLine(MASCOT_LINES.welcome, new Date().getDate());
  const rec = d.recommendation;

  return (
    <div className="stack">
      <div className="row between">
        <span className="pill streak" title="Streak">🔥 {d.streak.current}</span>
        <span className="pill" title={`${d.streak.freezesAvailable ?? 0} streak freeze`}>🧊 {d.streak.freezesAvailable ?? 0}</span>
        <span className="pill xp">⚡ {d.profile.xpTotal} XP</span>
        <span className="pill">Nivå {d.level.level}</span>
      </div>
      <Speech mood={d.streak.atRisk ? 'encourage' : 'happy'}>
        {d.profile.displayName || d.profile.username ? `${line}` : line}
      </Speech>

      {d.bank.testDataOnly && (
        <div className="card" style={{ borderColor: 'var(--c-danger)' }}>
          <span className="pill test">TESTDATA</span>{' '}
          <span className="small">
            Frågebanken innehåller bara testfrågor. Importera riktiga prov enligt README för att träna på autentiska frågor.
          </span>
        </div>
      )}

      {d.bank.scarceSections.includes('ELF') && (
        <Link href="/traning#ai-ovning" className="card clickable row" data-testid="elf-scarce">
          <span style={{ fontSize: 24 }}>🇬🇧</span>
          <span className="spacer small">
            <b>{d.bank.bySection.ELF === 0 ? 'ELF saknas i träningen.' : `Bara ${d.bank.bySection.ELF} riktiga ELF-uppgifter.`}</b> UHR får bara
            visa de engelska texterna en vecka efter provet. Skapa egna ELF-texter i AI-övningen.
          </span>
          <span aria-hidden>›</span>
        </Link>
      )}
      <ScoreCard e={d.estimate} target={d.profile.targetScore} />
      <AdmissionSummary e={d.estimate} programCode={d.profile.targetProgram} />

      {d.continueSession && (
        <Link href={`/pass/${d.continueSession.id}`} className="card clickable row">
          <span style={{ fontSize: 28 }}>⏯️</span>
          <div className="spacer">
            <div className="bold">Fortsätt {SESSION_MODE_LABELS[d.continueSession.mode].toLowerCase()}</div>
            <div className="small muted">
              {d.continueSession.answered} av {d.continueSession.total} besvarade
            </div>
          </div>
          <span className="bold" aria-hidden="true">›</span>
        </Link>
      )}

      <div className="card stack-sm">
        <div className="row between">
          <span className="bold">Dagens mål</span>
          <span className="small muted">
            {d.dailyGoal.done}/{d.dailyGoal.target} frågor
          </span>
        </div>
        <Bar value={d.dailyGoal.progress} kind="xp" label="Dagens mål" />
        <div className="row between small muted">
          <span>Veckomål: {d.weeklyGoal.activeDays}/{d.weeklyGoal.target} aktiva dagar</span>
          <span>
            Nivå {d.level.level} · {d.level.title}
          </span>
        </div>
        <Bar value={d.level.progress} label="Framsteg mot nästa nivå" />
      </div>

      <button className="btn block" disabled={busy} onClick={() => start({ mode: 'quick', questionCount: 10 })}>
        ⚡ Snabbträning – 10 frågor
      </button>
      {startError && <p className="error">{startError}</p>}

      {rec && (
        <div className="card stack-sm">
          <div className="muted small bold">REKOMMENDERAT FÖR DIG</div>
          <div className="bold">{rec.title}</div>
          <p className="small">{rec.message}</p>
          <button
            className="btn secondary"
            disabled={busy}
            onClick={() => start({ mode: 'quick', sections: [rec.section], questionCount: rec.questionCount })}
          >
            Träna {SECTIONS[rec.section].label} · {rec.questionCount} frågor
          </button>
        </div>
      )}

      {d.dailyChallenge.available && (
        <div className="card row">
          <span style={{ fontSize: 32 }}>☀️</span>
          <div className="spacer">
            <div className="bold">Dagens utmaning</div>
            <div className="small muted">
              {d.dailyChallenge.completed
                ? `Klar – ${d.dailyChallenge.correct ?? 0}/${d.dailyChallenge.total} rätt`
                : `${d.dailyChallenge.total} frågor, samma för alla idag`}
            </div>
          </div>
          {!d.dailyChallenge.completed && (
            <button className="btn small" disabled={busy} onClick={() => start({ mode: 'daily_challenge' })}>
              Starta
            </button>
          )}
        </div>
      )}

      {d.friendsActivity.length > 0 && (
        <div className="card stack-sm">
          <div className="row between">
            <span className="bold">👥 Från dina vänner</span>
            <Link href="/vanner" className="small">Vänner</Link>
          </div>
          {d.friendsActivity.map((x, i) => (
            <div key={i} className="small">
              {x.kind === 'cheer' ? '🍀' : '⚔️'} <b>{x.from.displayName || x.from.username}</b> {x.text}
            </div>
          ))}
        </div>
      )}

      <div className="card stack-sm">
        <div className="row between">
          <span className="bold">Den här veckan</span>
          <span className="small muted">
            {d.week.answers} frågor · {formatDuration(d.week.timeSec)} · {d.week.xp} XP
          </span>
        </div>
        <Bars data={d.week.days.map((day, i) => ({ label: WEEKDAYS[i]!, value: day.answers }))} />
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Home />
    </AppShell>
  );
}
