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
  findProgram,
  formatHp,
  programTarget,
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

/** Välj program som lista (inga extra inbyggda moduler). null = inget program. */
export function ProgramPicker({ value, onChange }: { value: string | null; onChange: (code: string | null) => void }) {
  const [open, setOpen] = useState(false);
  const current = findProgram(value);
  const sorted = [...ADMISSION_PROGRAMS].sort((a, b) => programLabel(a).localeCompare(programLabel(b), 'sv'));
  return (
    <View style={{ gap: 8 }}>
      <Button variant="secondary" title={current ? `${programLabel(current)} ▾` : 'Välj program ▾'} onPress={() => setOpen((o) => !o)} />
      {open && (
        <View style={{ gap: 6 }}>
          <Choice
            label="Inget program"
            sub="Välj målet själv"
            selected={!current}
            onPress={() => {
              onChange(null);
              setOpen(false);
            }}
          />
          {sorted.map((p) => (
            <Choice
              key={p.code}
              label={programLabel(p)}
              sub={`Gräns ${formatHp(p.hpCutoff)} → mål ${formatHp(programTarget(p))}`}
              selected={current?.code === p.code}
              onPress={() => {
                onChange(p.code);
                setOpen(false);
              }}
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
            När du har ett HP-estimat ser du här vilka av de {ADMISSION_PROGRAMS.length} populäraste programmen du når.
          </T>
        ) : (
          <T size="sm">
            Med {formatHp(score)} når du {reached} av {ADMISSION_PROGRAMS.length} populära program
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

/** Hela listan med gräns, mål och chans per program. */
export function AdmissionList({ e, programCode }: { e: ScoreSummary; programCode: string | null }) {
  const c = useColors();
  const score = e.sufficient ? e.total : null;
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
      {admissionOverview(score).map(({ program: p, chance }) => (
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
              {p.name}
              {p.code === programCode ? ' ⭐' : ''}
            </T>
            <T size="xs" muted>
              {p.university} · {p.admittedViaHp} antagna via HP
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
