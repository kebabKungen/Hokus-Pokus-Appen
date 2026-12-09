import { SECTIONS, type SectionCode } from '@hpq/types';

/**
 * Versionerade promptmallar. Ändra aldrig en befintlig version – lägg till en ny,
 * så att cachade svar (som lagras med promptversion) förblir spårbara.
 */
export interface PromptTemplate<I> {
  id: string;
  version: number;
  system: string;
  render(input: I): string;
}

export interface ExplainInput {
  section: SectionCode;
  stem: string;
  statements?: string[];
  passage?: string | null;
  options: { label: string; text: string }[];
  correctLabel: string;
  selectedLabel: string | null;
}

const BASE_SYSTEM = `Du är en pedagogisk lärare som hjälper svenska studenter inför högskoleprovet.
Facit som anges är alltid korrekt och får aldrig ifrågasättas. Ditt uppdrag är att förklara
varför facit är rätt, tydligt och kortfattat på svenska. Hitta inte på fakta om provet.`;

export const explainAnswerV1: PromptTemplate<ExplainInput> = {
  id: 'explain-answer',
  version: 1,
  system: BASE_SYSTEM,
  render: (i) =>
    [
      `Delprov: ${SECTIONS[i.section].label} (${SECTIONS[i.section].name})`,
      i.passage ? `Text:\n${i.passage}` : null,
      `Uppgift:\n${i.stem}`,
      i.statements?.length ? `Påståenden:\n${i.statements.join('\n')}` : null,
      `Alternativ:\n${i.options.map((o) => `${o.label}: ${o.text}`).join('\n')}`,
      `Facit (korrekt svar): ${i.correctLabel}`,
      i.selectedLabel
        ? `Studentens svar: ${i.selectedLabel}${i.selectedLabel === i.correctLabel ? ' (rätt)' : ' (fel)'}`
        : 'Studenten svarade inte.',
      'Förklara steg för steg varför facit är rätt och varför de andra alternativen är fel.',
    ]
      .filter(Boolean)
      .join('\n\n'),
};

export interface MistakeInput {
  /** Endast aggregerad, pseudonymiserad statistik – ingen personinformation. */
  sections: { section: SectionCode; answered: number; accuracy: number; avgTimeSec: number }[];
  recentWrong: { section: SectionCode; stem: string }[];
}

export const mistakeAnalysisV1: PromptTemplate<MistakeInput> = {
  id: 'mistake-analysis',
  version: 1,
  system: BASE_SYSTEM,
  render: (i) =>
    [
      'Statistik per delprov:',
      ...i.sections.map(
        (s) => `- ${s.section}: ${s.answered} svar, ${(s.accuracy * 100).toFixed(0)} % rätt, ${s.avgTimeSec.toFixed(0)} s/fråga`,
      ),
      'Senaste felsvar (frågetext):',
      ...i.recentWrong.slice(0, 20).map((w) => `- [${w.section}] ${w.stem.slice(0, 200)}`),
      'Identifiera mönster i misstagen och ge konkreta förslag.',
    ].join('\n'),
};

export interface StudyPlanInput {
  weeksUntilExam: number;
  currentEstimate: number | null;
  target: number;
  dailyMinutes: number;
  sections: { section: SectionCode; expectedAccuracy: number; answered: number }[];
}

export const studyPlanV1: PromptTemplate<StudyPlanInput> = {
  id: 'study-plan',
  version: 1,
  system: BASE_SYSTEM,
  render: (i) =>
    [
      `Veckor kvar till provet: ${i.weeksUntilExam}`,
      `Nuvarande uppskattning: ${i.currentEstimate ?? 'okänd'}, mål: ${i.target}`,
      `Tillgänglig tid per dag: ${i.dailyMinutes} minuter`,
      'Förväntad andel rätt per delprov:',
      ...i.sections.map((s) => `- ${s.section}: ${(s.expectedAccuracy * 100).toFixed(0)} % (${s.answered} svar)`),
      'Gör en realistisk veckoplan med fokus där utvecklingspotentialen är störst.',
    ].join('\n'),
};
