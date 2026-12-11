import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';
import { SECTIONS, formatHp, formatPercent } from '@hpq/types';
import type { AnalysisData, HeatCell } from '@hpq/core';
import { mix, type ColorTokens } from '@hpq/ui';
import { Button, Card, ErrorView, Loading, Row, Screen, SectionPill, T } from '@/components';
import { getApi } from '@/client';
import { useColors } from '@/theme';
import { useData } from '@/use-data';

/** Rött under 50 %, gult upp till 75 %, grönt över – blandat med ytan så att texten syns. */
function cellColor(cell: HeatCell, c: ColorTokens): string {
  if (cell.accuracy === null) return c.surfaceMuted;
  const base = cell.accuracy < 0.5 ? c.danger : cell.accuracy < 0.75 ? c.xp : c.success;
  return mix(base, c.surface, 0.6);
}

const dayMonth = (d: string) => `${Number(d.slice(8))}/${Number(d.slice(5, 7))}`;
const sec = (x: number | null) => (x === null ? '–' : `${Math.round(x)} s`);
const dec = (x: number, digits: number) => x.toFixed(digits).replace('.', ',');

function Heatmap({ a }: { a: AnalysisData }) {
  const c = useColors();
  const cell = { width: 40, paddingVertical: 6, borderRadius: 6, alignItems: 'center' as const };
  return (
    <Card>
      <T bold>🗓️ Andel rätt per delprov och vecka</T>
      <ScrollView horizontal>
        <View style={{ gap: 3 }}>
          <Row gap={3}>
            <View style={{ width: 36 }} />
            {a.heatmap.weeks.map((w) => (
              <View key={w} style={{ width: 40, alignItems: 'center' }}>
                <T size="xs" muted>
                  {dayMonth(w)}
                </T>
              </View>
            ))}
          </Row>
          {a.heatmap.rows.map((r) => (
            <Row key={r.section} gap={3}>
              <T size="xs" bold style={{ width: 36 }}>
                {SECTIONS[r.section].label}
              </T>
              {r.cells.map((x) => (
                <View
                  key={x.weekStart}
                  accessibilityLabel={
                    x.answers ? `${SECTIONS[r.section].label}, veckan ${x.weekStart}: ${x.correct} av ${x.answers} rätt` : 'Inga svar'
                  }
                  style={[cell, { backgroundColor: cellColor(x, c) }]}
                >
                  <T size="xs">{x.accuracy === null ? ' ' : formatPercent(x.accuracy)}</T>
                </View>
              ))}
            </Row>
          ))}
        </View>
      </ScrollView>
      <T size="xs" muted>
        Rött under 50 %, gult 50–75 %, grönt över 75 %. Grå = inga svar.
      </T>
    </Card>
  );
}

function Errors({ a }: { a: AnalysisData }) {
  const e = a.errors;
  if (!e.wrong) {
    return (
      <Card>
        <T bold>🔎 Felanalys</T>
        <T size="sm" muted>
          Inga felsvar ännu.
        </T>
      </Card>
    );
  }
  const part = (n: number) => `${n} (${formatPercent(n / e.wrong)})`;
  return (
    <Card>
      <T bold>🔎 Felanalys ({e.wrong} felsvar)</T>
      <T size="sm">
        ⚡ För snabbt (under {e.rushedLimitSec} s): {part(e.rushed)}
      </T>
      <T size="sm">🐢 Lång betänketid (över 1,5 × provets tid): {part(e.slow)}</T>
      <T size="sm">• Övriga: {part(e.other)}</T>
      {e.rushed / e.wrong >= 0.25 && (
        <T size="sm" bold>
          Många fel kommer från snabba svar – ta ett andetag innan du svarar.
        </T>
      )}
      <T size="sm">
        📄 Text/tabell/diagram: {formatPercent(e.passage.accuracy)} rätt ({e.passage.answers}) · Fristående:{' '}
        {formatPercent(e.standalone.accuracy)} rätt ({e.standalone.answers})
      </T>
      {e.confusions.map((x) => (
        <T key={`${x.section}${x.correctLabel}${x.chosenLabel}`} size="sm">
          {SECTIONS[x.section].label}: du väljer ofta "{x.chosenMeaning}" ({x.chosenLabel}) när rätt svar är "{x.correctMeaning}" (
          {x.correctLabel}) – {x.count} gånger, {formatPercent(x.share)} av felen.
        </T>
      ))}
      {e.repeated.length > 0 && (
        <T size="sm">
          🔁 {e.repeated.length} {e.repeated.length === 1 ? 'fråga' : 'frågor'} har du svarat fel på flera gånger – passet Repetera fel tar
          upp dem.
        </T>
      )}
    </Card>
  );
}

function Time({ a }: { a: AnalysisData }) {
  const c = useColors();
  if (!a.time.length) return null;
  return (
    <Card>
      <T bold>⏱️ Tidsåtgång jämfört med provet</T>
      {a.time.map((t) => (
        <Row key={t.section}>
          <SectionPill section={t.section} />
          <T size="sm" style={{ flex: 1 }}>
            {sec(t.avgSec)} (provet {t.budgetSec} s) · rätt {sec(t.avgCorrectSec)}, fel {sec(t.avgWrongSec)}
          </T>
          <T size="sm" bold color={t.ratio > 1 ? c.danger : c.success}>
            {t.ratio > 1 ? `+${formatPercent(t.ratio - 1)}` : `−${formatPercent(1 - t.ratio)}`}
          </T>
        </Row>
      ))}
    </Card>
  );
}

function Forecast({ a }: { a: AnalysisData }) {
  const f = a.forecast;
  const p = a.studyPlan;
  const when = f.targetSource === 'profile' ? `provet ${f.targetDate}` : `${f.targetDate} (om 90 dagar – ange provdatum i profilen)`;
  return (
    <Card>
      <T bold>🔮 Prognos</T>
      {f.status === 'ok' ? (
        <>
          <T size="sm">
            Med din nuvarande utveckling hamnar du runt {formatHp(f.predicted)} vid {when}. Troligt intervall {formatHp(f.low)}–
            {formatHp(f.high)}.
          </T>
          <T size="xs" muted>
            Trend {f.slopePer30d >= 0 ? '+' : ''}
            {dec(f.slopePer30d, 2)} per 30 dagar, från {f.points} dagars HP-estimat.
          </T>
        </>
      ) : (
        <T size="sm" muted>
          För lite data ännu. {f.reason}
        </T>
      )}
      <T size="sm" bold>
        Om du tränar …
      </T>
      {p.status === 'ok' ? (
        <>
          {p.scenarios.map((s) => (
            <Row key={s.minutesPerDay}>
              <T size="sm" style={{ flex: 1 }}>
                {s.minutesPerDay} min/dag
              </T>
              <T size="sm" bold>
                {formatHp(s.predicted)}
              </T>
            </Row>
          ))}
          <T size="xs" muted>
            Grov prognos fram till {p.targetDate}, utifrån hur ditt estimat ändrats per tränad timme hittills ({dec(p.gainPerHour, 3)} per
            timme över {dec(p.practicedHours, 1)} h). Ökningen antas avta ju högre du kommer.
          </T>
        </>
      ) : (
        <T size="sm" muted>
          För lite data ännu. {p.reason}
        </T>
      )}
    </Card>
  );
}

export default function AnalysisScreen() {
  const { data, error, loading, reload } = useData(() => getApi().getAnalysis());
  if (loading && !data) return <Loading />;
  if (!data)
    return (
      <Screen>
        <ErrorView message={error ?? ''} retry={reload} />
      </Screen>
    );
  return (
    <Screen>
      <Row>
        <Button variant="secondary" title="← Tillbaka" onPress={() => router.back()} />
      </Row>
      <T size="xxl" bold>
        Analys
      </T>
      {data.answers === 0 && (
        <T size="sm" muted>
          Svara på några frågor så fylls analysen på.
        </T>
      )}
      <Heatmap a={data} />
      <Errors a={data} />
      <Time a={data} />
      <Forecast a={data} />
    </Screen>
  );
}
