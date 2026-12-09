import { AIError, type AIProvider, type GenerateRequest, type GenerateResult } from './provider';

export interface AILogEntry {
  task: string;
  model: string;
  ok: boolean;
  error?: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  attempts: number;
}

export interface AIClientOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  /** Max anrop per subject och minut. */
  rateLimitPerMinute?: number;
  /** Total budget i USD för klientens livstid (t.ex. per månad, återställs av anroparen). */
  budgetUsd?: number;
  /** Om false kastas AIError('disabled') – global kill-switch. */
  enabled?: boolean;
  log?: (entry: AILogEntry) => void;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

/**
 * Lägger retries, rate limiting, budgettak, kill-switch och loggning runt en
 * leverantör. Själva leverantören behöver inte känna till något av detta.
 */
export class AIClient {
  private spentUsd = 0;
  private calls = new Map<string, number[]>();

  constructor(
    private readonly provider: AIProvider,
    private readonly opts: AIClientOptions = {},
  ) {}

  get spent(): number {
    return this.spentUsd;
  }

  async generate<T>(req: GenerateRequest<T>): Promise<GenerateResult<T>> {
    if (this.opts.enabled === false) throw new AIError('AI är avstängt', 'disabled');
    if (this.opts.budgetUsd !== undefined && this.spentUsd >= this.opts.budgetUsd) {
      throw new AIError('AI-budgeten är förbrukad', 'budget_exceeded');
    }
    this.checkRateLimit(req.subject ?? 'global');

    const maxRetries = this.opts.maxRetries ?? 2;
    const sleep = this.opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));
    const now = this.opts.now ?? Date.now;
    const start = now();
    let attempt = 0;
    for (;;) {
      attempt++;
      try {
        const result = await this.provider.generate(req);
        // Validera alltid mot schemat, även om leverantören redan gjort det.
        const parsed = req.schema.safeParse(result.data);
        if (!parsed.success) {
          throw new AIError(`Ogiltigt AI-svar: ${parsed.error.message}`, 'invalid_output', true);
        }
        this.spentUsd += result.costUsd;
        this.opts.log?.({
          task: req.task,
          model: result.model,
          ok: true,
          inputTokens: result.usage.inputTokens,
          outputTokens: result.usage.outputTokens,
          costUsd: result.costUsd,
          durationMs: now() - start,
          attempts: attempt,
        });
        return { ...result, data: parsed.data };
      } catch (err) {
        const retryable = err instanceof AIError ? err.retryable : true;
        if (!retryable || attempt > maxRetries) {
          this.opts.log?.({
            task: req.task,
            model: this.provider.name,
            ok: false,
            error: err instanceof Error ? err.message : String(err),
            inputTokens: 0,
            outputTokens: 0,
            costUsd: 0,
            durationMs: now() - start,
            attempts: attempt,
          });
          throw err instanceof AIError
            ? err
            : new AIError(err instanceof Error ? err.message : 'Okänt fel', 'provider_error');
        }
        await sleep((this.opts.baseDelayMs ?? 500) * 2 ** (attempt - 1));
      }
    }
  }

  private checkRateLimit(subject: string) {
    const limit = this.opts.rateLimitPerMinute;
    if (!limit) return;
    const now = (this.opts.now ?? Date.now)();
    const recent = (this.calls.get(subject) ?? []).filter((t) => now - t < 60_000);
    if (recent.length >= limit) throw new AIError('För många AI-anrop, försök igen om en stund', 'rate_limited');
    recent.push(now);
    this.calls.set(subject, recent);
  }
}
