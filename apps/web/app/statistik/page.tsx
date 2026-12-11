'use client';
import Link from 'next/link';
import { DEFAULT_EXAM_FORMAT, SECTIONS, findProgram, formatDuration, formatHp, formatPercent } from '@hpq/types';
import { AppShell } from '@/components/AppShell';
import { Bars, EstimateChart } from '@/components/Chart';
import { AdmissionSummary } from '@/components/Admission';
import { ScoreCard } from '@/components/ScoreCard';
import { PopulationCard } from '@/components/NormalCurve';
import { Bar, ErrorBox, Loading, SectionPill, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

const DIFF: Record<string, string> = { easy: 'Lätt', medium: 'Medel', hard: 'Svår', okänd: 'Ej angiven' };

function Stats() {
  const { data, error, loading, reload } = useData(async () => {
    const api = getApi();
    const [stats, profile] = await Promise.all([api.getStats(), api.getProfile()]);
    return { stats, profile };
  });
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  const { stats: s, profile } = data;
  const last14 = s.daily.slice(-14);
  return (
    <div className="stack">
      <TopBar title="Statistik" />
      <ScoreCard e={s.estimate} target={profile.targetScore} />
      <AdmissionSummary e={s.estimate} programCode={profile.targetProgram} />
      <Link href="/statistik/analys" className="card clickable row">
        <span className="bold">🔍 Analys</span>
        <span className="small muted">Heatmap, felmönster, tidsåtgång och prognos</span>
        <span className="spacer" />
        <span>›</span>
      </Link>
      <PopulationCard population={s.population} program={findProgram(profile.targetProgram)} target={profile.targetScore} />
      <div className="card stack-sm">
        <div className="bold">HP-estimat över tid</div>
        <EstimateChart points={s.history} target={profile.targetScore} />
      </div>
      <div className="grid2">
        <div className="card"><div className="big" style={{ fontSize: 30 }}>{s.totals.answers}</div><div className="small muted">frågor</div></div>
        <div className="card"><div className="big" style={{ fontSize: 30 }}>{formatPercent(s.totals.answers ? s.totals.correct / s.totals.answers : null)}</div><div className="small muted">andel rätt</div></div>
        <div className="card"><div className="big" style={{ fontSize: 30 }}>{formatDuration(s.totals.timeSec)}</div><div className="small muted">träningstid</div></div>
        <div className="card"><div className="big" style={{ fontSize: 30 }}>{s.totals.sessions}</div><div className="small muted">avslutade pass</div></div>
      </div>
      {(s.strengths.length > 0 || s.weaknesses.length > 0) && (
        <div className="grid2">
          <div className="card stack-sm"><div className="bold">💪 Styrkor</div><div className="row wrap">{s.strengths.map((x) => <SectionPill key={x} section={x} />)}{!s.strengths.length && <span className="small muted">–</span>}</div></div>
          <div className="card stack-sm"><div className="bold">🎯 Att träna på</div><div className="row wrap">{s.weaknesses.map((x) => <SectionPill key={x} section={x} />)}{!s.weaknesses.length && <span className="small muted">–</span>}</div></div>
        </div>
      )}
      <div className="card stack">
        <div className="bold">Delprov</div>
        {s.sections.map((x) => (
          <Link key={x.section} href={`/statistik/${x.section}`} className="stack-sm" style={{ textDecoration: 'none', color: 'inherit' }}>
            <div className="row">
              <SectionPill section={x.section} />
              <span className="small">{SECTIONS[x.section].name}</span>
              <span className="spacer" />
              <span className="small muted">{x.answered} svar · {formatPercent(x.accuracy)}</span>
              {x.trend30d !== null && <span className="small bold" style={{ color: x.trend30d >= 0 ? 'var(--c-success)' : 'var(--c-danger)' }}>{x.trend30d >= 0 ? '▲' : '▼'}</span>}
            </div>
            <Bar value={x.expectedAccuracy} kind="success" label={`Förväntad andel rätt ${SECTIONS[x.section].name}`} />
            <div className="xs muted">
              Förväntat {formatPercent(x.expectedAccuracy)} rätt på provet{x.avgTimeSec !== null ? ` · ${Math.round(x.avgTimeSec)} s/fråga (riktvärde ${DEFAULT_EXAM_FORMAT.secondsPerItem[x.section]} s)` : ''}
            </div>
          </Link>
        ))}
      </div>
      <div className="card stack-sm">
        <div className="bold">Senaste 14 dagarna</div>
        <Bars data={last14.map((d) => ({ label: d.date.slice(8), value: d.answers }))} />
      </div>
      {s.byDifficulty.length > 0 && (
        <div className="card stack-sm">
          <div className="bold">Per svårighetsgrad</div>
          {s.byDifficulty.map((d) => (
            <div key={d.difficulty} className="row small">
              <span style={{ width: 90 }}>{DIFF[d.difficulty] ?? d.difficulty}</span>
              <div className="spacer"><Bar value={d.answered ? d.correct / d.answered : 0} kind="success" /></div>
              <span>{d.correct}/{d.answered}</span>
            </div>
          ))}
        </div>
      )}
      <div className="card stack-sm">
        <div className="bold">Rekord</div>
        <div className="small">🏅 Bästa estimat: {formatHp(s.records.personalBestEstimate)}</div>
        <div className="small">🔥 Längsta streak: {s.records.longestStreak} dagar</div>
        <div className="small">📚 Flest frågor på en dag: {s.records.mostAnswersInDay}</div>
        <div className="small">📜 Bästa provresultat: {formatHp(s.records.bestOfficialTotal)}</div>
      </div>
      {s.officialResults.length > 0 && (
        <div className="card stack-sm">
          <div className="bold">Genomförda prov</div>
          {s.officialResults.map((o) => (
            <Link key={o.sessionId} href={`/pass/${o.sessionId}/resultat`} className="row small" style={{ color: 'inherit' }}>
              <span>{o.examLabel}</span><span className="spacer" />
              <span className="bold">{o.normedTotal !== null ? formatHp(o.normedTotal) : `${o.rawVerbal + o.rawQuant} rätt`}</span>
            </Link>
          ))}
        </div>
      )}
      <Link href="/statistik/metod" className="small center">Hur räknas HP-estimatet?</Link>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Stats />
    </AppShell>
  );
}
