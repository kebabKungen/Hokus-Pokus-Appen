import type { AIProvider, GenerateRequest, GenerateResult } from '../provider';

/**
 * Mock-leverantör för tester och utveckling. Returnerar fördefinierade svar per
 * uppgiftstyp (eller via en funktion) och gör inga nätverksanrop.
 */
export class MockProvider implements AIProvider {
  readonly name = 'mock';
  readonly calls: GenerateRequest<unknown>[] = [];

  constructor(
    private readonly responses: Record<string, unknown | ((req: GenerateRequest<unknown>) => unknown)>,
  ) {}

  async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
    this.calls.push(req as GenerateRequest<unknown>);
    const r = this.responses[req.task];
    if (r === undefined) throw new Error(`MockProvider saknar svar för uppgiften "${req.task}"`);
    const data = typeof r === 'function' ? (r as (q: GenerateRequest<unknown>) => unknown)(req as GenerateRequest<unknown>) : r;
    return {
      data: data as T,
      model: 'mock',
      usage: { inputTokens: Math.ceil(req.prompt.length / 4), outputTokens: 100 },
      costUsd: 0,
    };
  }
}
