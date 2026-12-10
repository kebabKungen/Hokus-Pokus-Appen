import type { AiProviderId } from '@hpq/types';
import type { KeyedAIProvider } from '../provider';
import { AnthropicProvider } from './anthropic';
import { GoogleProvider } from './google';
import { OpenAIProvider } from './openai';

/**
 * Skapar en leverantör med användarens egen nyckel. Importeras bara på servern
 * ('@hpq/ai/providers') så att SDK:erna aldrig hamnar i klientpaket.
 */
export function createUserProvider(provider: AiProviderId, apiKey: string, model: string): KeyedAIProvider {
  switch (provider) {
    case 'anthropic':
      return new AnthropicProvider({ apiKey, model });
    case 'openai':
      return new OpenAIProvider({ apiKey, model });
    case 'google':
      return new GoogleProvider({ apiKey, model });
  }
}

export { AnthropicProvider, GoogleProvider, OpenAIProvider };
