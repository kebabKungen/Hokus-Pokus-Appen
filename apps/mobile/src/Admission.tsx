import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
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
import type { ColorTokens } from '@hpq/ui';
import { Button, Card, Choice, Pill, Row, T } from '@/components';
import { useColors } from '@/theme';

const CHANCES: AdmissionChance[] = ['margin', 'in', 'close', 'out'];
export const chanceColor = (ch: AdmissionChance, c: ColorTokens) => ({ margin: c.success, in: c.primary, close: c.xp, out: c.danger })[ch];
export const programLabel = (p: AdmissionProgram) => `${p.name}, ${p.university}`;

function ChancePill({ chance }: { chance: AdmissionChance }) {
  const c = useColors();
  return <Pill bg={chanceColor(chance, c)}>{ADMISSION_CHANCE_LABELS[chance]}</Pill>;
}

export function SourceNote() {
  return (
    <T size="xs" muted>
      Gränser: lägsta antagna HP-resultat enligt {ADMISSION_SOURCE.label}. Gränserna ändras varje termin – se dem som en riktning, inte en
      garanti. Målet sätts 0,20 över gränsen för att ge marginal.
    </T>
  );
}

const cutoffRange = (min: number, max: number) => (min === max ? formatHp(min) : `${formatHp(min)}–${formatHp(max)}`);

/** Välj program i två steg som listor (inga extra inbyggda moduler): först programtyp, sedan lärosäte. null = inget program. */
export function ProgramPicker({ value, onChange }: { value: string | null; onChange: (code: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState<string | null>(null);
  const current = findProgram(value);
  const alternatives = type ? programsOfType(type) : [];
  const labels = alternativeLabels(alternatives);
  const close = () => {
    setOpen(false);
    setType(null);
  };
  const pick = (code: string | null) => {
    onChange(code);
    close();
  };
  return (
    <View style={{ gap: 8 }}>
      <Button
        variant="secondary"
        title={current ? `${programLabel(current)} ▾` : 'Välj program ▾'}
        onPress={() => (open ? close() : setOpen(true))}
      />
      {open && !type && (
        <View style={{ gap: 6 }}>
          <T size="sm" muted>
            Steg 1 av 2: välj program
          </T>
          <Choice label="Inget program" sub="Välj målet själv" selected={!current} onPress={() => pick(null)} />
          {admissionProgramTypes().map((t) => (
            <Choice
              key={t.name}
              label={t.name}
              sub={`${t.count === 1 ? '1 alternativ' : `${t.count} alternativ`} · gräns ${cutoffRange(t.minCutoff, t.maxCutoff)}`}
              selected={current?.name === t.name}
              onPress={() => {
                const ps = programsOfType(t.name);
                if (ps.length === 1) pick(ps[0]!.code);
                else setType(t.name);
              }}
            />
          ))}
        </View>
      )}
      {open && type && (
        <View style={{ gap: 6 }}>
          <T size="sm" muted>
            Steg 2 av 2: välj lärosäte för {type}
          </T>
          <Button variant="ghost" title="← Byt program" onPress={() => setType(null)} style={{ alignSelf: 'flex-start' }} />
          {alternatives.map((p) => (
            <Choice
              key={p.code}
              label={labels.get(p.code) ?? p.university}
              sub={`Gräns ${formatHp(p.hpCutoff)} → mål ${formatHp(programTarget(p))}`}
              selected={current?.code === p.code}
              onPress={() => pick(p.code)}
            />
          ))}
        </View>
      )}
    </View>
  );
}

/** Kort sammanfattning för Hem och Statistik. */
export function AdmissionSummary({ e, programCode }: { e: ScoreSummary; programCode: string | null }) {
  const program = findProgram(programCode);
  const score = e.sufficient ? e.total : null;
  const overview = admissionOverview(score);
  const reached = overview.filter((o) => o.chance === 'margin' || o.chance === 'in').length;
  const close = overview.filter((o) => o.chance === 'close').length;
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/antagning')}>
      <Card>
        <Row>
          <T bold style={{ flex: 1 }}>
            🎓 Var kan du komma in?
          </T>
          <T bold>›</T>
        </Row>
        {score === null ? (
          <T size="sm" muted>
            När du har ett HP-estimat ser du här vilka av {ADMISSION_PROGRAMS.length} programalternativ du når.
          </T>
        ) : (
          <T size="sm">
            Med {formatHp(score)} når du {reached} av {ADMISSION_PROGRAMS.length} programalternativ
            {close > 0 ? ` – och ${close} till ligger nära` : ''}.
          </T>
        )}
        {program && (
          <View style={{ gap: 4 }}>
            <T size="sm">
              {programLabel(program)}: gräns {formatHp(program.hpCutoff)}, ditt mål {formatHp(programTarget(program))}
            </T>
            {score !== null && <ChancePill chance={admissionChance(score, program)} />}
          </View>
        )}
      </Card>
    </Pressable>
  );
}

/** Hela listan, grupperad per programtyp, med gräns, mål och chans per lärosäte. */
export function AdmissionList({ e, programCode }: { e: ScoreSummary; programCode: string | null }) {
  const c = useColors();
  const score = e.sufficient ? e.total : null;
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return (
    <Card>
      <T bold>Program och gränser</T>
      {score === null ? (
        <T size="sm" muted>
          Du har inget HP-estimat än. Gränserna syns ändå, och chansen visas när du har tränat lite.
        </T>
      ) : (
        <T size="sm">
          Jämfört med ditt estimat {formatHp(score)} (troligt intervall {formatHp(e.low)}–{formatHp(e.high)}).
        </T>
      )}
      {groupedAdmissionOverview(score).map((g) => {
        const mine = g.items.some((o) => o.program.code === programCode);
        const isOpen = expanded[g.name] ?? mine;
        return (
          <View key={g.name} style={{ borderTopWidth: 1, borderColor: c.border, paddingTop: 6, gap: 4 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: isOpen }}
              onPress={() => setExpanded((x) => ({ ...x, [g.name]: !isOpen }))}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}
            >
              <T size="sm" bold style={{ flex: 1 }}>
                {isOpen ? '▾' : '▸'} {g.name}
                {mine ? ' ⭐' : ''}
              </T>
              <T size="xs" muted>
                {score !== null ? `${g.reached} av ${g.items.length}` : `${g.items.length} alt.`} · {cutoffRange(g.min, g.max)}
              </T>
            </Pressable>
            {isOpen &&
              g.items.map(({ program: p, chance }) => (
                <View
                  key={p.code}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    padding: 6,
                    borderRadius: 10,
                    backgroundColor: p.code === programCode ? c.surfaceMuted : undefined,
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <T size="sm" bold>
                      {p.university}
                      {p.code === programCode ? ' ⭐' : ''}
                    </T>
                    <T size="xs" muted>
                      {[programDetail(p), `${p.admittedViaHp} antagna via HP`].filter(Boolean).join(' · ')}
                    </T>
                  </View>
                  <View style={{ alignItems: 'flex-end' }}>
                    <T size="sm" bold>
                      {formatHp(p.hpCutoff)}
                    </T>
                    <T size="xs" muted>
                      mål {formatHp(programTarget(p))}
                    </T>
                  </View>
                  {chance && <ChancePill chance={chance} />}
                </View>
              ))}
          </View>
        );
      })}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {CHANCES.map((ch) => (
          <View key={ch} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: chanceColor(ch, c) }} />
            <T size="xs" muted>
              {ADMISSION_CHANCE_LABELS[ch]}
            </T>
          </View>
        ))}
      </View>
      <SourceNote />
      <Button variant="ghost" title="Öppna UHR:s statistik" onPress={() => void Linking.openURL(ADMISSION_SOURCE.url)} />
    </Card>
  );
}
