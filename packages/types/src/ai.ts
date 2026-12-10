/** AI-leverantörer som användaren kan koppla med sin egen nyckel. */
export const AI_PROVIDERS = ['anthropic', 'openai', 'google'] as const;
export type AiProviderId = (typeof AI_PROVIDERS)[number];

export const AI_PROVIDER_LABELS: Record<AiProviderId, string> = {
  anthropic: 'Claude (Anthropic)',
  openai: 'ChatGPT (OpenAI)',
  google: 'Gemini (Google)',
};

/** Hur nyckeln börjar, för hjälptexter i gränssnittet. */
export const AI_KEY_HINTS: Record<AiProviderId, { prefix: string; where: string }> = {
  anthropic: { prefix: 'sk-ant-', where: 'console.anthropic.com' },
  openai: { prefix: 'sk-', where: 'platform.openai.com' },
  google: { prefix: 'AQ. eller AIza', where: 'aistudio.google.com' },
};

/** Längsta tillåtna egna AI-instruktion. */
export const AI_INSTRUCTIONS_MAX = 1000;
