/**
 * Parametrar för det löpande HP-estimatet.
 *
 * Varje estimat sparas med `version` så att gamla estimat kan återskapas och
 * jämföras när modellen ändras. Ändra ALDRIG parametrar under en befintlig version –
 * skapa en ny version i stället. Se SCORING.md.
 */
export interface ScoringModelConfig {
  version: string;
  /** θ-rutnät för grid approximation. */
  grid: { min: number; max: number; step: number };
  /** Prior för del-förmågan (verbal/kvant), θ_P ~ N(mean, sd²). */
  partPrior: { mean: number; sd: number };
  /** Spridning mellan delprov inom en del: θ_s ~ N(θ_P, tau²). */
  sectionTau: number;
  /** Diskrimination när den inte är kalibrerad. */
  defaultDiscrimination: number;
  /**
   * Antagen svårighetsfördelning för okalibrerade frågor OCH för referensprovet,
   * b ~ N(mean, sd²). Att de är lika betyder att modellen antar att träningsfrågorna
   * är representativa för provet tills kalibrerade parametrar finns.
   */
  uncalibratedDifficulty: { mean: number; sd: number };
  referenceDifficulty: { mean: number; sd: number };
  /** Halveringstid i dagar för recency-viktning. */
  recencyHalfLifeDays: number;
  /** Lägsta vikt ett gammalt svar kan få. */
  minRecencyWeight: number;
  /** Svar under denna tid räknas som troliga gissningar och viktas ned. */
  rushedAnswerMs: number;
  rushedAnswerWeight: number;
  /** Svar från helt prov viktas något högre (provlika förhållanden). */
  fullExamWeight: number;
  /** Antal Monte Carlo-dragningar. */
  draws: number;
  /** Intervall som redovisas (0,8 → 10:e–90:e percentilen). */
  intervalMass: number;
  /** Extra osäkerhet (sd i normerad poäng) när provisorisk normtabell används. */
  provisionalNormSd: number;
  /** Minsta antal svar innan ett estimat visas. */
  minAnswersForEstimate: number;
  /** Svar per delprov för full täckning. */
  coverageSaturation: number;
  reliability: {
    high: { maxWidth: number; minCoverage: number; minAnswers: number };
    moderate: { maxWidth: number; minCoverage: number; minAnswers: number };
  };
  /** Minsta antal svar per fråga innan empirisk svårighet används. */
  minResponsesForCalibration: number;
}

export const SCORING_MODEL_V1: ScoringModelConfig = {
  version: 'hp-estimate-v1.0',
  grid: { min: -4, max: 4, step: 0.05 },
  partPrior: { mean: 0, sd: 1 },
  sectionTau: 0.5,
  defaultDiscrimination: 1.2,
  uncalibratedDifficulty: { mean: 0.3, sd: 1 },
  referenceDifficulty: { mean: 0.3, sd: 1 },
  recencyHalfLifeDays: 45,
  minRecencyWeight: 0.1,
  rushedAnswerMs: 4000,
  rushedAnswerWeight: 0.3,
  fullExamWeight: 1.2,
  draws: 2000,
  intervalMass: 0.8,
  provisionalNormSd: 0.08,
  minAnswersForEstimate: 20,
  coverageSaturation: 12,
  reliability: {
    high: { maxWidth: 0.3, minCoverage: 0.85, minAnswers: 300 },
    moderate: { maxWidth: 0.5, minCoverage: 0.5, minAnswers: 80 },
  },
  minResponsesForCalibration: 50,
};

export const CURRENT_SCORING_MODEL = SCORING_MODEL_V1;
