'use client';
import { useState } from 'react';
import type { PopulationPart, PopulationStats } from '@hpq/core';
import { normalDensity, percentileBelow, POPULATION_ZONE_LABELS, populationZone, type PopulationZone } from '@hpq/scoring';
import type { AdmissionProgram } from '@hpq/types';

const ZONE_COLOR: Record<PopulationZone, string> = {
  low: 'var(--c-danger)',
  below: 'var(--c-xp)',
  above: 'var(--c-primary)',
  high: 'var(--c-success)',
};

const fmt = (v: number) => v.toFixed(2).replace('.', ',');

/** Fördelningen bland provdeltagarna (staplar = riktiga andelar, kurva = normalfördelning) med estimatet inritat. */
/** Mål och programgräns (issue #13) som ritas in i kurvan. */
interface Goal {
  target: number;
  program: AdmissionProgram | null;
}

function Curve({ p, label, goal }: { p: PopulationPart; label: string; goal?: Goal }) {
  const W = 600;
  const H = 220;
  const pad = { l: 8, r: 8, t: 16, b: 26 };
  const step = p.bins.length > 1 ? Math.min(...p.bins.slice(1).map((b, i) => b.normed - p.bins[i]!.normed)) : 0.1;
  // Kurvan skalas till andel per stapel så att den går att jämföra med staplarna.
  const curveAt = (v: number) => normalDensity(v, p.mean, p.sd) * step * 100;
  const yMax = Math.max(...p.bins.map((b) => b.share), curveAt(p.mean)) * 1.1;
  const x = (v: number) => pad.l + (v / 2) * (W - pad.l - pad.r);
  const y = (share: number) => pad.t + (1 - share / yMax) * (H - pad.t - pad.b);
  const barW = Math.max(2, (step / 2) * (W - pad.l - pad.r) - 3);
  const curve = Array.from({ length: 101 }, (_, i) => (i / 100) * 2)
    .map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(1)},${y(curveAt(v)).toFixed(1)}`)
    .join(' ');
  const est = p.estimate;
  const zone = est === null ? null : populationZone(est, p.mean, p.sd);
  const aria =
    est === null
      ? `${label}: snittet bland provdeltagarna är ${fmt(p.mean)}`
      : `${label}: ditt estimat ${fmt(est)}, snittet ${fmt(p.mean)}, bättre än cirka ${Math.round(p.percentile ?? 0)} procent`;
  return (
    <div className="stack-sm">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={aria}>
        {p.bins.map((b) => (
          <rect
            key={b.normed}
            x={x(b.normed) - barW / 2}
            y={y(b.share)}
            width={barW}
            height={Math.max(0, y(0) - y(b.share))}
            rx={3}
            fill={ZONE_COLOR[populationZone(b.normed, p.mean, p.sd)]}
            opacity={0.55}
          />
        ))}
        <path d={curve} fill="none" stroke="var(--c-text)" strokeWidth={2} opacity={0.7} />
        <line x1={x(p.mean)} x2={x(p.mean)} y1={pad.t} y2={y(0)} stroke="var(--c-text-muted)" strokeDasharray="5 4" strokeWidth={2} />
        <text x={x(p.mean)} y={pad.t - 4} fontSize={11} fill="var(--c-text-muted)" textAnchor="middle">
          snitt {fmt(p.mean)}
        </text>
        {est !== null && p.low !== null && p.high !== null && (
          <g>
            <rect x={x(p.low)} y={pad.t} width={Math.max(2, x(p.high) - x(p.low))} height={y(0) - pad.t} fill="var(--c-text)" opacity={0.08} />
            <line x1={x(est)} x2={x(est)} y1={pad.t} y2={y(0)} stroke="var(--c-text)" strokeWidth={3} />
            <circle cx={x(est)} cy={y(curveAt(est))} r={6} fill={ZONE_COLOR[zone!]} stroke="var(--c-surface)" strokeWidth={2} />
          </g>
        )}
        {goal && (
          <g data-testid="curve-goal">
            <rect x={x(goal.target)} y={pad.t} width={Math.max(0, x(2) - x(goal.target))} height={y(0) - pad.t} fill="var(--c-success)" opacity={0.1} />
            {goal.program && (
              <>
                <line x1={x(goal.program.hpCutoff)} x2={x(goal.program.hpCutoff)} y1={pad.t} y2={y(0)} stroke="var(--c-xp)" strokeDasharray="3 3" strokeWidth={2} />
                <text x={x(goal.program.hpCutoff) - 4} y={pad.t + 26} fontSize={11} fill="var(--c-text-muted)" textAnchor="end">
                  gräns {fmt(goal.program.hpCutoff)}
                </text>
              </>
            )}
            <line x1={x(goal.target)} x2={x(goal.target)} y1={pad.t} y2={y(0)} stroke="var(--c-success)" strokeWidth={2} />
            <text x={x(goal.target) + 4} y={pad.t + 12} fontSize={11} fill="var(--c-success)" textAnchor={goal.target > 1.8 ? 'end' : 'start'} fontWeight={700}>
              mål {fmt(goal.target)}
            </text>
          </g>
        )}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke="var(--c-chart-grid)" />
        {[0, 0.5, 1, 1.5, 2].map((v) => (
          <text key={v} x={x(v)} y={H - 6} fontSize={11} fill="var(--c-text-muted)" textAnchor={v === 0 ? 'start' : v === 2 ? 'end' : 'middle'}>
            {v.toFixed(1).replace('.', ',')}
          </text>
        ))}
      </svg>
      {est !== null && p.percentile !== null ? (
        <p className="small">
          Ditt estimat <b>{fmt(est)}</b> är{' '}
          <b style={{ color: ZONE_COLOR[zone!] }}>{POPULATION_ZONE_LABELS[zone!].toLowerCase()}</b> – bättre än ca{' '}
          <b>{Math.round(p.percentile)} %</b> av provdeltagarna (snitt {fmt(p.mean)}, standardavvikelse {fmt(p.sd)}).
        </p>
      ) : (
        <p className="small muted">Ditt läge visas när du har ett estimat. Snittet bland provdeltagarna är {fmt(p.mean)}.</p>
      )}
      {goal && (
        <p className="small">
          🎯 Målet <b>{fmt(goal.target)}</b>
          {goal.program ? <> ({goal.program.name}, {goal.program.university}: gräns {fmt(goal.program.hpCutoff)} + marginal)</> : null} motsvarar
          att vara bättre än ca <b>{Math.round(percentileBelow(p.bins, goal.target))} %</b> av provdeltagarna på den här delen
          {est !== null ? (
            <>
              {' '}– du ligger{' '}
              <b style={{ color: est >= goal.target ? 'var(--c-success)' : undefined }}>
                {est >= goal.target ? `${fmt(est - goal.target)} över` : `${fmt(goal.target - est)} under`}
              </b>
            </>
          ) : null}
          .
        </p>
      )}
    </div>
  );
}

export function PopulationCard({
  population,
  target,
  program = null,
}: {
  population: PopulationStats | null;
  target?: number;
  program?: AdmissionProgram | null;
}) {
  const parts = (['verbal', 'quant'] as const).filter((k) => population?.[k]);
  const [tab, setTab] = useState<'verbal' | 'quant'>('verbal');
  if (!population || !parts.length) return null;
  const active = parts.includes(tab) ? tab : parts[0]!;
  const p = population[active]!;
  const label = active === 'verbal' ? 'Verbal del' : 'Kvantitativ del';
  return (
    <div className="card stack-sm">
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
        <div className="bold">📊 Du jämfört med provdeltagarna</div>
        <div className="row" role="tablist" aria-label="Provdel" style={{ gap: 6 }}>
          {parts.map((k) => (
            <button
              key={k}
              role="tab"
              aria-selected={active === k}
              className={`btn small ${active === k ? '' : 'secondary'}`}
              onClick={() => setTab(k)}
            >
              {k === 'verbal' ? 'Verbal' : 'Kvant'}
            </button>
          ))}
        </div>
      </div>
      <Curve p={p} label={label} goal={target === undefined ? undefined : { target, program }} />
      <div className="row wrap" style={{ gap: 10 }} aria-hidden>
        {(Object.keys(ZONE_COLOR) as PopulationZone[]).map((z) => (
          <span key={z} className="xs muted row" style={{ gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: ZONE_COLOR[z], display: 'inline-block' }} />
            {POPULATION_ZONE_LABELS[z]}
          </span>
        ))}
      </div>
      <p className="xs muted">
        Staplarna är de riktiga andelarna per normerad poäng och kurvan en normalfördelning med samma snitt och spridning, från UHR:s
        normeringstabeller för {p.exams} prov ({p.testTakers.toLocaleString('sv-SE')} provdeltagare). UHR redovisar fördelningen per provdel,
        inte för totalpoängen.{target !== undefined ? ' HP-resultatet är snittet av delarna, så målet gäller ungefär per del.' : ''}
      </p>
    </div>
  );
}
