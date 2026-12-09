/** Enkel, tillgänglig linjegraf med osäkerhetsband (SVG, inga beroenden). */
export function EstimateChart({
  points,
  target,
}: {
  points: { date: string; total: number; low: number; high: number }[];
  target?: number;
}) {
  if (points.length < 2) {
    return <p className="muted small">Grafen visas när du har estimat från minst två dagar.</p>;
  }
  const W = 600;
  const H = 200;
  const pad = { l: 36, r: 8, t: 10, b: 22 };
  const yMin = 0;
  const yMax = 2;
  const x = (i: number) => pad.l + (i / (points.length - 1)) * (W - pad.l - pad.r);
  const y = (v: number) => pad.t + (1 - (v - yMin) / (yMax - yMin)) * (H - pad.t - pad.b);
  const line = points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.total)}`).join(' ');
  const band =
    points.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.high)}`).join(' ') +
    ' ' +
    [...points].reverse().map((p, i) => `L${x(points.length - 1 - i)},${y(p.low)}`).join(' ') +
    ' Z';
  const last = points[points.length - 1]!;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`HP-estimat över tid, senast ${last.total.toFixed(2)}`}>
      {[0, 0.5, 1, 1.5, 2].map((v) => (
        <g key={v}>
          <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke="var(--c-chart-grid)" strokeWidth={1} />
          <text x={4} y={y(v) + 4} fontSize={11} fill="var(--c-text-muted)">
            {v.toFixed(1).replace('.', ',')}
          </text>
        </g>
      ))}
      {target !== undefined && (
        <line x1={pad.l} x2={W - pad.r} y1={y(target)} y2={y(target)} stroke="var(--c-xp)" strokeDasharray="6 4" strokeWidth={2} />
      )}
      <path d={band} fill="var(--c-primary-soft)" />
      <path d={line} fill="none" stroke="var(--c-primary)" strokeWidth={3} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={x(points.length - 1)} cy={y(last.total)} r={5} fill="var(--c-primary)" />
      <text x={pad.l} y={H - 4} fontSize={11} fill="var(--c-text-muted)">{points[0]!.date}</text>
      <text x={W - pad.r} y={H - 4} fontSize={11} fill="var(--c-text-muted)" textAnchor="end">{last.date}</text>
    </svg>
  );
}

export function Bars({ data, max }: { data: { label: string; value: number }[]; max?: number }) {
  const m = max ?? Math.max(1, ...data.map((d) => d.value));
  return (
    <div className="row" style={{ alignItems: 'flex-end', gap: 6, height: 100 }} role="img" aria-label={data.map((d) => `${d.label}: ${d.value}`).join(', ')}>
      {data.map((d) => (
        <div key={d.label} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, height: '100%', justifyContent: 'flex-end' }}>
          <div style={{ width: '100%', borderRadius: 6, background: d.value ? 'var(--c-primary)' : 'var(--c-surface-muted)', height: `${Math.max(4, (d.value / m) * 80)}%` }} />
          <span className="xs muted">{d.label}</span>
        </div>
      ))}
    </div>
  );
}
