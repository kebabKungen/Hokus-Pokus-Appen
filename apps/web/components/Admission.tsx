'use client';
import Link from 'next/link';
import type { ScoreSummary } from '@hpq/core';
import {
  ADMISSION_CHANCE_LABELS,
  ADMISSION_PROGRAMS,
  ADMISSION_SOURCE,
  admissionChance,
  admissionOverview,
  findProgram,
  formatHp,
  programTarget,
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

/** Välj program; null = inget program. Programmen sorteras efter namn. */
export function ProgramSelect({ value, onChange, id }: { value: string | null; onChange: (code: string | null) => void; id?: string }) {
  const sorted = [...ADMISSION_PROGRAMS].sort((a, b) => programLabel(a).localeCompare(programLabel(b), 'sv'));
  return (
    <select id={id} className="input" value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Inget program – välj målet själv</option>
      {sorted.map((p) => (
        <option key={p.code} value={p.code}>
          {programLabel(p)} (gräns {formatHp(p.hpCutoff)} → mål {formatHp(programTarget(p))})
        </option>
      ))}
    </select>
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
        <p className="small muted">
          När du har ett HP-estimat ser du här vilka av de {ADMISSION_PROGRAMS.length} populäraste programmen du når.
        </p>
      ) : (
        <p className="small">
          Med <b>{formatHp(score)}</b> når du <b>{reached}</b> av {ADMISSION_PROGRAMS.length} populära program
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

/** Hela listan: alla program med gräns, mål och chans. */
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
      <ul className="stack-sm" style={{ listStyle: 'none', margin: 0, padding: 0 }}>
        {admissionOverview(score).map(({ program: p, chance }) => (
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
                {p.name}
                {p.code === programCode ? ' ⭐' : ''}
              </div>
              <div className="xs muted">
                {p.university} · {p.code} · {p.admittedViaHp} antagna via HP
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
