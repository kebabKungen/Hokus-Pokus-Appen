'use client';
import { SECTIONS, formatHp, formatPercent } from '@hpq/types';
import type { AnalysisData, HeatCell } from '@hpq/core';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, SectionPill, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

/** Färg efter andel rätt: rött under 50 %, gult upp till 75 %, grönt över. Blandas med ytan så att texten syns. */
function cellColor(c: HeatCell): string {
  if (c.accuracy === null) return 'var(--c-surface-muted)';
  const base = c.accuracy < 0.5 ? 'var(--c-danger)' : c.accuracy < 0.75 ? 'var(--c-xp)' : 'var(--c-success)';
  return `color-mix(in srgb, ${base} 40%, var(--c-surface))`;
}

const dayMonth = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const sec = (x: number | null) => (x === null ? '–' : `${Math.round(x)} s`);

function Heatmap({ a }: { a: AnalysisData }) {
  return (
    <div className="card stack-sm">
      <div className="bold">🗓️ Andel rätt per delprov och vecka</div>
      <div style={{ overflowX: 'auto' }}>
        <table className="heatmap" style={{ borderCollapse: 'separate', borderSpacing: 3, fontSize: 12, width: '100%' }}>
          <thead>
            <tr>
              <th />
              {a.heatmap.weeks.map((w) => (
                <th key={w} className="muted" style={{ fontWeight: 600 }} title={`Veckan som börjar ${w}`}>
                  {dayMonth(w)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {a.heatmap.rows.map((r) => (
              <tr key={r.section}>
                <th style={{ textAlign: 'left', paddingRight: 4 }}>{SECTIONS[r.section].label}</th>
                {r.cells.map((c) => (
                  <td
                    key={c.weekStart}
                    title={
                      c.answers ? `${SECTIONS[r.section].label}, veckan ${c.weekStart}: ${c.correct} av ${c.answers} rätt` : 'Inga svar'
                    }
                    style={{ background: cellColor(c), borderRadius: 6, textAlign: 'center', padding: '6px 2px', minWidth: 34 }}
                  >
                    {c.accuracy === null ? '' : formatPercent(c.accuracy)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="xs muted">Rött under 50 %, gult 50–75 %, grönt över 75 %. Grå ruta = inga svar den veckan.</div>
    </div>
  );
}

function Errors({ a }: { a: AnalysisData }) {
  const e = a.errors;
  if (!e.wrong) {
    return (
      <div className="card stack-sm">
        <div className="bold">🔎 Felanalys</div>
        <div className="small muted">Inga felsvar ännu.</div>
      </div>
    );
  }
  const part = (n: number) => `${n} (${formatPercent(n / e.wrong)})`;
  return (
    <div className="card stack-sm">
      <div className="bold">🔎 Felanalys ({e.wrong} felsvar)</div>
      <div className="small">
        ⚡ För snabbt (under {e.rushedLimitSec} s): {part(e.rushed)}
      </div>
      <div className="small">🐢 Lång betänketid (över 1,5 × provets tid): {part(e.slow)}</div>
      <div className="small">• Övriga: {part(e.other)}</div>
      {e.rushed / e.wrong >= 0.25 && <div className="small bold">Många fel kommer från snabba svar – ta ett andetag innan du svarar.</div>}
      <div className="small">
        📄 Text-, tabell- och diagramuppgifter: {formatPercent(e.passage.accuracy)} rätt ({e.passage.answers} svar) · Fristående frågor:{' '}
        {formatPercent(e.standalone.accuracy)} rätt ({e.standalone.answers} svar)
      </div>
      {e.confusions.length > 0 && (
        <div className="stack-sm">
          <div className="small bold">Mönster i dina felsvar</div>
          {e.confusions.map((c) => (
            <div key={`${c.section}${c.correctLabel}${c.chosenLabel}`} className="small">
              <SectionPill section={c.section} /> Du väljer ofta <em>{c.chosenMeaning}</em> ({c.chosenLabel}) när rätt svar är{' '}
              <em>{c.correctMeaning}</em> ({c.correctLabel}) – {c.count} gånger, {formatPercent(c.share)} av felen.
            </div>
          ))}
        </div>
      )}
      {e.repeated.length > 0 && (
        <div className="small">
          🔁 {e.repeated.length} {e.repeated.length === 1 ? 'fråga' : 'frågor'} har du svarat fel på flera gånger – passet Repetera fel tar
          upp dem.
        </div>
      )}
    </div>
  );
}

function Time({ a }: { a: AnalysisData }) {
  if (!a.time.length) return null;
  return (
    <div className="card stack-sm">
      <div className="bold">⏱️ Tidsåtgång jämfört med provet</div>
      <div className="xs muted">Din snittid per fråga av provets tid per fråga.</div>
      {a.time.map((t) => (
        <div key={t.section} className="stack-sm">
          <div className="row small">
            <SectionPill section={t.section} />
            <span style={{ whiteSpace: 'nowrap' }}>
              {sec(t.avgSec)} <span className="muted">av {t.budgetSec} s</span>
            </span>
            <span className="spacer" />
            <span className="bold" style={{ whiteSpace: 'nowrap', color: t.ratio > 1 ? 'var(--c-danger)' : 'var(--c-success)' }}>
              {t.ratio > 1 ? `${formatPercent(t.ratio - 1)} långsammare` : `${formatPercent(1 - t.ratio)} snabbare`}
            </span>
          </div>
          <div className="xs muted">
            Rätt svar {sec(t.avgCorrectSec)} · fel svar {sec(t.avgWrongSec)} · {t.answers} svar
          </div>
        </div>
      ))}
    </div>
  );
}

function Forecast({ a }: { a: AnalysisData }) {
  const f = a.forecast;
  const p = a.studyPlan;
  const when = f.targetSource === 'profile' ? `provet ${f.targetDate}` : `${f.targetDate} (om 90 dagar – ange provdatum i profilen)`;
  return (
    <div className="card stack-sm">
      <div className="bold">🔮 Prognos</div>
      {f.status === 'ok' ? (
        <>
          <div className="small">
            Med din nuvarande utveckling hamnar du runt <span className="bold">{formatHp(f.predicted)}</span> vid {when}. Troligt intervall{' '}
            {formatHp(f.low)}–{formatHp(f.high)}.
          </div>
          <div className="xs muted">
            Trend {f.slopePer30d >= 0 ? '+' : ''}
            {f.slopePer30d.toFixed(2).replace('.', ',')} per 30 dagar, från {f.points} dagars HP-estimat (nyare väger tyngre).
          </div>
        </>
      ) : (
        <div className="small muted">För lite data ännu. {f.reason}</div>
      )}
      <div className="small bold" style={{ marginTop: 8 }}>
        Om du tränar …
      </div>
      {p.status === 'ok' ? (
        <>
          {p.scenarios.map((s) => (
            <div key={s.minutesPerDay} className="row small">
              <span>{s.minutesPerDay} min/dag</span>
              <span className="spacer" />
              <span className="bold">{formatHp(s.predicted)}</span>
            </div>
          ))}
          <div className="xs muted">
            Grov prognos fram till {p.targetDate}, utifrån hur ditt estimat har ändrats per tränad timme hittills (
            {p.gainPerHour.toFixed(3).replace('.', ',')} per timme över {String(p.practicedHours).replace('.', ',')} h). Ökningen antas avta
            ju högre du kommer.
          </div>
        </>
      ) : (
        <div className="small muted">För lite data ännu. {p.reason}</div>
      )}
    </div>
  );
}

function Analysis() {
  const { data, error, loading, reload } = useData(() => getApi().getAnalysis());
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  return (
    <div className="stack">
      <TopBar title="Analys" back="/statistik" />
      {data.answers === 0 && <div className="card small muted">Svara på några frågor så fylls analysen på.</div>}
      <Heatmap a={data} />
      <Errors a={data} />
      <Time a={data} />
      <Forecast a={data} />
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Analysis />
    </AppShell>
  );
}
