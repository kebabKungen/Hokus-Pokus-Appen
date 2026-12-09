import { RELIABILITY_LABELS } from '@hpq/scoring';
import { formatHp, formatHpDelta } from '@hpq/types';
import type { ScoreSummary } from '@hpq/core';
import { Bar } from './ui';

export function ScoreCard({ e, target }: { e: ScoreSummary; target: number }) {
  if (!e.sufficient) {
    return (
      <div className="card accent stack-sm">
        <div className="muted small bold">DITT HP-ESTIMAT</div>
        <div className="big">–,––</div>
        <p className="small">
          Svara på {e.answersNeeded} frågor till så räknar vi fram ditt första estimat.
        </p>
        <Bar value={e.answers / (e.answers + e.answersNeeded)} />
      </div>
    );
  }
  return (
    <div className="card accent stack-sm">
      <div className="row between">
        <div className="muted small bold">DITT HP-ESTIMAT</div>
        <span className="pill" title="Hur säkert estimatet är">Säkerhet: {RELIABILITY_LABELS[e.reliability]}</span>
      </div>
      <div className="row" style={{ alignItems: 'baseline' }}>
        <span className="big">{formatHp(e.total)}</span>
        {e.delta30d !== null && (
          <span className={`bold ${e.delta30d >= 0 ? '' : 'error'}`} style={{ color: e.delta30d >= 0 ? 'var(--c-success)' : undefined }}>
            {formatHpDelta(e.delta30d)} senaste 30 d
          </span>
        )}
      </div>
      <div className="small muted">
        Troligt intervall {formatHp(e.low)}–{formatHp(e.high)} · Verbal {formatHp(e.verbal)} · Kvantitativ {formatHp(e.quant)}
      </div>
      <div className="row small">
        <span className="bold">Mot målet {formatHp(target)}</span>
        <div className="spacer" />
      </div>
      <Bar value={e.total / target} kind="success" label="Framsteg mot målet" />
      <p className="xs muted">Uppskattning – inte ett officiellt HP-resultat.</p>
      {e.normSource === 'provisional' && (
        <p className="xs muted">
          Estimatet använder en provisorisk normering tills officiella normtabeller har importerats.
        </p>
      )}
    </div>
  );
}
