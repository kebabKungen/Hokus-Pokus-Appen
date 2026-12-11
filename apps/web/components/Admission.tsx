'use client';
import Link from 'next/link';
import { useState } from 'react';
import type { ScoreSummary } from '@hpq/core';
import {
  ADMISSION_CHANCE_LABELS,
  ADMISSION_PROGRAMS,
  ADMISSION_SOURCE,
  admissionChance,
  admissionOverview,
  admissionProgramTypes,
  alternativeLabels,
  findProgram,
  formatHp,
  groupedAdmissionOverview,
  programDetail,
  programTarget,
  programsOfType,
  type AdmissionChance,
  type AdmissionProgram,
} from '@hpq/types';

export const CHANCE_COLOR: Record<AdmissionChance, string> = {
  margin: 'var(--c-success)',
  in: 'var(--c-primary)',
  close: 'var(--c-xp)',
  out: 'var(--c-danger)',
};

export const programLabel = (p: AdmissionProgram) => `${p.name}, ${p.university}`;

function ChancePill({ chance }: { chance: AdmissionChance }) {
  return (
    <span className="pill" style={{ background: CHANCE_COLOR[chance], color: '#fff', whiteSpace: 'nowrap' }}>
      {ADMISSION_CHANCE_LABELS[chance]}
    </span>
  );
}

export function SourceNote() {
  return (
    <p className="xs muted">
      Gränser: lägsta antagna HP-resultat enligt{' '}
      <a href={ADMISSION_SOURCE.url} target="_blank" rel="noreferrer">
        {ADMISSION_SOURCE.label}
      </a>
      . Gränserna ändras varje termin – se dem som en riktning, inte en garanti. Målet sätts 0,20 över gränsen för att ge marginal.
    </p>
  );
}

/**
 * Välj program i två steg: först programtyp (t.ex. Läkarprogrammet), sedan lärosäte. null = inget program.
 * clearOnTypeChange: byter man typ nollställs valet tills ett lärosäte är valt (för formulär som sparas med en knapp).
 */
export function ProgramSelect({
  value,
  onChange,
  id,
  clearOnTypeChange = true,
}: {
  value: string | null;
  onChange: (code: string | null) => void;
  id?: string;
  clearOnTypeChange?: boolean;
}) {
  const current = findProgram(value);
  const [type, setType] = useState<string | null>(current?.name ?? null);
  // Följ värdet när det ändras utifrån (t.ex. när man väljer målet själv); behåll typen när vi själva nollställde.
  const [prevValue, setPrevValue] = useState(value);
  const [clearedByTypeChange, setClearedByTypeChange] = useState(false);
  if (value !== prevValue) {
    setPrevValue(value);
    if (current) setType(current.name);
    else if (!clearedByTypeChange) setType(null);
    setClearedByTypeChange(false);
  }
  const alternatives = type ? programsOfType(type) : [];
  const labels = alternativeLabels(alternatives);
  const chosen = current && current.name === type ? current.code : '';

  function chooseType(t: string) {
    if (!t) {
      setType(null);
      onChange(null);
      return;
    }
    setType(t);
    const ps = programsOfType(t);
    if (ps.length === 1) onChange(ps[0]!.code);
    else if (clearOnTypeChange && value !== null) {
      setClearedByTypeChange(true);
      onChange(null);
    }
  }

  return (
    <div className="stack-sm">
      <select id={id} aria-label="Program" className="input" value={type ?? ''} onChange={(e) => chooseType(e.target.value)}>
        <option value="">Inget program – välj målet själv</option>
        {admissionProgramTypes().map((t) => (
          <option key={t.name} value={t.name}>
            {t.name} ({t.count} st, gräns{' '}
            {t.minCutoff === t.maxCutoff ? formatHp(t.minCutoff) : `${formatHp(t.minCutoff)}–${formatHp(t.maxCutoff)}`})
          </option>
        ))}
      </select>
      {type && (
        <select
          id={id ? `${id}-larosate` : undefined}
          aria-label="Lärosäte"
          className="input"
          value={chosen}
          onChange={(e) => e.target.value && onChange(e.target.value)}
        >
          {!chosen && <option value="">Välj lärosäte…</option>}
          {alternatives.map((p) => (
            <option key={p.code} value={p.code}>
              {labels.get(p.code)} (gräns {formatHp(p.hpCutoff)} → mål {formatHp(programTarget(p))})
            </option>
          ))}
        </select>
      )}
      {type && !chosen && <span className="xs muted">Välj lärosäte för att sätta målet.</span>}
    </div>
  );
}

/** Kort sammanfattning för Hem och Statistik: hur många program man når och läget för valt program. */
export function AdmissionSummary({ e, programCode }: { e: ScoreSummary; programCode: string | null }) {
  const program = findProgram(programCode);
  const score = e.sufficient ? e.total : null;
  const overview = admissionOverview(score);
  const reached = overview.filter((o) => o.chance === 'margin' || o.chance === 'in').length;
  const close = overview.filter((o) => o.chance === 'close').length;
  return (
    <Link
      href="/antagning"
      className="card clickable stack-sm"
      style={{ color: 'inherit', textDecoration: 'none' }}
      data-testid="admission-summary"
    >
      <div className="row">
        <span className="bold">🎓 Var kan du komma in?</span>
        <span className="spacer" />
        <span aria-hidden>›</span>
      </div>
      {score === null ? (
        <p className="small muted">När du har ett HP-estimat ser du här vilka av {ADMISSION_PROGRAMS.length} programalternativ du når.</p>
      ) : (
        <p className="small">
          Med <b>{formatHp(score)}</b> når du <b>{reached}</b> av {ADMISSION_PROGRAMS.length} programalternativ
          {close > 0 ? (
            <>
              {' '}
              – och <b>{close}</b> till ligger nära
            </>
          ) : null}
          .
        </p>
      )}
      {program && (
        <div className="row small wrap" style={{ gap: 8 }}>
          <span>
            <b>{programLabel(program)}</b>: gräns {formatHp(program.hpCutoff)}, ditt mål {formatHp(programTarget(program))}
          </span>
          {score !== null && <ChancePill chance={admissionChance(score, program)} />}
        </div>
      )}
    </Link>
  );
}

/** Hela listan: alla program, grupperade per programtyp, med gräns, mål och chans. */
export function AdmissionList({ e, programCode }: { e: ScoreSummary; programCode: string | null }) {
  const score = e.sufficient ? e.total : null;
  return (
    <div className="card stack-sm">
      <div className="bold">Program och gränser</div>
      {score === null ? (
        <p className="small muted">Du har inget HP-estimat än. Gränserna syns ändå, och chansen visas när du har tränat lite.</p>
      ) : (
        <p className="small">
          Jämfört med ditt estimat <b>{formatHp(score)}</b> (troligt intervall {formatHp(e.low)}–{formatHp(e.high)}).
        </p>
      )}
      <div className="stack-sm">
        {groupedAdmissionOverview(score).map((g) => (
          <details
            key={g.name}
            open={g.items.some((o) => o.program.code === programCode)}
            className="stack-sm"
            style={{ borderTop: '1px solid var(--c-border)', paddingTop: 6 }}
            data-testid={`program-group-${g.name}`}
          >
            <summary className="row small" style={{ gap: 8, cursor: 'pointer' }}>
              <span className="bold spacer">
                {g.name}
                {g.items.some((o) => o.program.code === programCode) ? ' ⭐' : ''}
              </span>
              <span className="xs muted" style={{ whiteSpace: 'nowrap' }}>
                {score !== null ? `${g.reached} av ${g.items.length} · ` : `${g.items.length} alt. · `}
                {g.min === g.max ? formatHp(g.min) : `${formatHp(g.min)}–${formatHp(g.max)}`}
              </span>
            </summary>
            <ul className="stack-sm" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {g.items.map(({ program: p, chance }) => (
                <li
                  key={p.code}
                  className="row small"
                  style={{
                    gap: 8,
                    padding: '6px 8px',
                    borderRadius: 10,
                    background: p.code === programCode ? 'var(--c-surface-muted)' : undefined,
                  }}
                  data-testid={`program-${p.code}`}
                >
                  <div className="spacer">
                    <div className="bold">
                      {p.university}
                      {p.code === programCode ? ' ⭐' : ''}
                    </div>
                    <div className="xs muted">
                      {[programDetail(p), p.code, `${p.admittedViaHp} antagna via HP`].filter(Boolean).join(' · ')}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                    <div className="bold">{formatHp(p.hpCutoff)}</div>
                    <div className="xs muted">mål {formatHp(programTarget(p))}</div>
                  </div>
                  {chance && <ChancePill chance={chance} />}
                </li>
              ))}
            </ul>
          </details>
        ))}
      </div>
      <div className="row wrap" style={{ gap: 10 }}>
        {(Object.keys(CHANCE_COLOR) as AdmissionChance[]).map((c) => (
          <span key={c} className="xs muted row" style={{ gap: 4 }}>
            <span style={{ width: 10, height: 10, borderRadius: 3, background: CHANCE_COLOR[c], display: 'inline-block' }} />
            {ADMISSION_CHANCE_LABELS[c]}
            {c === 'margin' ? ' (≥ 0,20 över)' : c === 'in' ? ' (0–0,19 över)' : c === 'close' ? ' (≤ 0,15 under)' : ''}
          </span>
        ))}
      </div>
      <SourceNote />
    </div>
  );
}
