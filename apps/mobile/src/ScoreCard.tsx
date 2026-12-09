import { RELIABILITY_LABELS } from '@hpq/scoring';
import type { ScoreSummary } from '@hpq/core';
import { formatHp, formatHpDelta } from '@hpq/types';
import { Bar, Card, Pill, Row, T } from './components';
import { useColors } from './theme';

export function ScoreCard({ e, target }: { e: ScoreSummary; target: number }) {
  const c = useColors();
  if (!e.sufficient) {
    return (
      <Card accent>
        <T size="sm" bold muted>DITT HP-ESTIMAT</T>
        <T size="display" bold>–,––</T>
        <T size="sm">Svara på {e.answersNeeded} frågor till så räknar vi fram ditt första estimat.</T>
        <Bar value={e.answers / Math.max(1, e.answers + e.answersNeeded)} />
      </Card>
    );
  }
  return (
    <Card accent>
      <Row style={{ justifyContent: 'space-between' }}>
        <T size="sm" bold muted>DITT HP-ESTIMAT</T>
        <Pill>Säkerhet: {RELIABILITY_LABELS[e.reliability]}</Pill>
      </Row>
      <Row style={{ alignItems: 'flex-end' }}>
        <T size="display" bold>{formatHp(e.total)}</T>
        {e.delta30d !== null && (
          <T bold color={e.delta30d >= 0 ? c.success : c.danger}>{formatHpDelta(e.delta30d)} på 30 d</T>
        )}
      </Row>
      <T size="sm" muted>
        Troligt {formatHp(e.low)}–{formatHp(e.high)} · Verbal {formatHp(e.verbal)} · Kvant {formatHp(e.quant)}
      </T>
      <T size="sm" bold>Mot målet {formatHp(target)}</T>
      <Bar value={e.total / target} color={c.success} />
      <T size="xs" muted>Uppskattning – inte ett officiellt HP-resultat.</T>
      {e.normSource === 'provisional' && <T size="xs" muted>Provisorisk normering tills officiella normtabeller importerats.</T>}
    </Card>
  );
}
