import { createHash } from 'node:crypto';

/**
 * Deterministiska UUID:n (namnbaserade, v5-liknande med SHA-1) så att samma
 * fråga alltid får samma ID vid återimport.
 */
export function stableUuid(...parts: string[]): string {
  const h = createHash('sha1').update(`hpq:${parts.join(':')}`).digest();
  h[6] = (h[6]! & 0x0f) | 0x50;
  h[8] = (h[8]! & 0x3f) | 0x80;
  const hex = h.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function contentHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 16);
}
