import { useState } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Line, Path, Rect, Text as SvgText } from 'react-native-svg';
import type { PopulationPart, PopulationStats } from '@hpq/core';
import { normalDensity, POPULATION_ZONE_LABELS, populationZone, type PopulationZone } from '@hpq/scoring';
import type { ColorTokens } from '@hpq/ui';
import { Button, Card, Row, T } from '@/components';
import { useColors } from '@/theme';

const fmt = (v: number) => v.toFixed(2).replace('.', ',');
const ZONES: PopulationZone[] = ['low', 'below', 'above', 'high'];
const zoneColor = (z: PopulationZone, c: ColorTokens) => ({ low: c.danger, below: c.xp, above: c.primary, high: c.success })[z];

function Curve({ p, c }: { p: PopulationPart; c: ColorTokens }) {
  const W = 320;
  const H = 150;
  const pad = { l: 4, r: 4, t: 14, b: 18 };
  const step = p.bins.length > 1 ? Math.min(...p.bins.slice(1).map((b, i) => b.normed - p.bins[i]!.normed)) : 0.1;
  const curveAt = (v: number) => normalDensity(v, p.mean, p.sd) * step * 100;
  const yMax = Math.max(...p.bins.map((b) => b.share), curveAt(p.mean)) * 1.1;
  const x = (v: number) => pad.l + (v / 2) * (W - pad.l - pad.r);
  const y = (share: number) => pad.t + (1 - share / yMax) * (H - pad.t - pad.b);
  const barW = Math.max(2, (step / 2) * (W - pad.l - pad.r) - 2);
  const curve = Array.from({ length: 81 }, (_, i) => (i / 80) * 2)
    .map((v, i) => `${i ? 'L' : 'M'}${x(v).toFixed(1)},${y(curveAt(v)).toFixed(1)}`)
    .join(' ');
  const est = p.estimate;
  return (
    <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`}>
      {p.bins.map((b) => (
        <Rect
          key={b.normed}
          x={x(b.normed) - barW / 2}
          y={y(b.share)}
          width={barW}
          height={Math.max(0, y(0) - y(b.share))}
          rx={2}
          fill={zoneColor(populationZone(b.normed, p.mean, p.sd), c)}
          opacity={0.55}
        />
      ))}
      <Path d={curve} stroke={c.text} strokeWidth={2} fill="none" opacity={0.7} />
      <Line x1={x(p.mean)} x2={x(p.mean)} y1={pad.t} y2={y(0)} stroke={c.textMuted} strokeDasharray="4 3" strokeWidth={2} />
      <SvgText x={x(p.mean)} y={pad.t - 3} fontSize={10} fill={c.textMuted} textAnchor="middle">
        {`snitt ${fmt(p.mean)}`}
      </SvgText>
      {est !== null && p.low !== null && p.high !== null && (
        <>
          <Rect x={x(p.low)} y={pad.t} width={Math.max(2, x(p.high) - x(p.low))} height={y(0) - pad.t} fill={c.text} opacity={0.08} />
          <Line x1={x(est)} x2={x(est)} y1={pad.t} y2={y(0)} stroke={c.text} strokeWidth={3} />
          <Circle cx={x(est)} cy={y(curveAt(est))} r={5} fill={zoneColor(populationZone(est, p.mean, p.sd), c)} stroke={c.surface} strokeWidth={2} />
        </>
      )}
      <Line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke={c.chartGrid} />
      {[0, 1, 2].map((v) => (
        <SvgText key={v} x={x(v)} y={H - 4} fontSize={10} fill={c.textMuted} textAnchor={v === 0 ? 'start' : v === 2 ? 'end' : 'middle'}>
          {v.toFixed(1).replace('.', ',')}
        </SvgText>
      ))}
    </Svg>
  );
}

export function PopulationCard({ population }: { population: PopulationStats | null }) {
  const c = useColors();
  const [tab, setTab] = useState<'verbal' | 'quant'>('verbal');
  const parts = (['verbal', 'quant'] as const).filter((k) => population?.[k]);
  if (!population || !parts.length) return null;
  const active = parts.includes(tab) ? tab : parts[0]!;
  const p = population[active]!;
  const zone = p.estimate === null ? null : populationZone(p.estimate, p.mean, p.sd);
  return (
    <Card>
      <T bold>📊 Du jämfört med provdeltagarna</T>
      <Row>
        {parts.map((k) => (
          <Button key={k} title={k === 'verbal' ? 'Verbal' : 'Kvant'} variant={active === k ? 'primary' : 'secondary'} onPress={() => setTab(k)} style={{ flex: 1 }} />
        ))}
      </Row>
      <Curve p={p} c={c} />
      {p.estimate !== null && p.percentile !== null && zone ? (
        <T size="sm">
          Ditt estimat {fmt(p.estimate)} är <T size="sm" bold color={zoneColor(zone, c)}>{POPULATION_ZONE_LABELS[zone].toLowerCase()}</T> – bättre än ca{' '}
          {Math.round(p.percentile)} % av provdeltagarna (snitt {fmt(p.mean)}).
        </T>
      ) : (
        <T size="sm" muted>Ditt läge visas när du har ett estimat. Snittet bland provdeltagarna är {fmt(p.mean)}.</T>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {ZONES.map((z) => (
          <View key={z} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: zoneColor(z, c) }} />
            <T size="xs" muted>{POPULATION_ZONE_LABELS[z]}</T>
          </View>
        ))}
      </View>
      <T size="xs" muted>
        Riktiga andelar från UHR:s normeringstabeller för {p.exams} prov ({p.testTakers.toLocaleString('sv-SE')} provdeltagare). Fördelningen redovisas per provdel.
      </T>
    </Card>
  );
}
