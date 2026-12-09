import type { AnswerEvent, SubmitAnswersResult } from '@hpq/types';

/**
 * Minimalt nyckel/värde-gränssnitt. Implementeras av AsyncStorage (mobil) och
 * localStorage (webb). Hålls asynkront så att båda passar.
 */
export interface KeyValueStore {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export class MemoryStore implements KeyValueStore {
  private map = new Map<string, string>();
  async getItem(key: string) {
    return this.map.get(key) ?? null;
  }
  async setItem(key: string, value: string) {
    this.map.set(key, value);
  }
  async removeItem(key: string) {
    this.map.delete(key);
  }
}

/**
 * Offline-kö för svar. Svar är oföränderliga händelser med klientgenererat UUID,
 * så att skicka samma svar flera gånger är ofarligt (servern är idempotent).
 */
export class AnswerOutbox {
  private flushing: Promise<SubmitAnswersResult | null> | null = null;

  constructor(
    private readonly store: KeyValueStore,
    private readonly key = 'hpq.outbox.v1',
  ) {}

  async list(): Promise<AnswerEvent[]> {
    const raw = await this.store.getItem(this.key);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw) as AnswerEvent[];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  async size(): Promise<number> {
    return (await this.list()).length;
  }

  async enqueue(event: AnswerEvent): Promise<void> {
    const items = await this.list();
    if (items.some((e) => e.id === event.id)) return;
    items.push(event);
    await this.store.setItem(this.key, JSON.stringify(items));
  }

  /**
   * Skickar köade svar. Bara de som faktiskt skickades tas bort, så ett svar som
   * läggs till under pågående sändning ligger kvar till nästa gång.
   */
  flush(
    send: (events: AnswerEvent[]) => Promise<SubmitAnswersResult>,
    batchSize = 100,
  ): Promise<SubmitAnswersResult | null> {
    if (this.flushing) return this.flushing;
    this.flushing = (async () => {
      try {
        let combined: SubmitAnswersResult | null = null;
        for (;;) {
          const items = await this.list();
          if (items.length === 0) return combined;
          const batch = items.slice(0, batchSize);
          const result = await send(batch);
          const sent = new Set(batch.map((e) => e.id));
          const remaining = (await this.list()).filter((e) => !sent.has(e.id));
          if (remaining.length === 0) await this.store.removeItem(this.key);
          else await this.store.setItem(this.key, JSON.stringify(remaining));
          combined = combined
            ? {
                graded: [...combined.graded, ...result.graded],
                xpGained: combined.xpGained + result.xpGained,
                newAchievements: [...combined.newAchievements, ...result.newAchievements],
              }
            : result;
        }
      } finally {
        this.flushing = null;
      }
    })();
    return this.flushing;
  }
}

/** RFC 4122 v4-UUID utan beroenden (crypto.randomUUID när det finns). */
export function uuid(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}
