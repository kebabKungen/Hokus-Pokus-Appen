import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { HttpError } from './context';

/**
 * Kryptering av användarnas egna API-nycklar (AES-256-GCM). Hemligheten finns
 * bara i serverns miljö (USER_KEY_ENCRYPTION_SECRET, 32 byte base64) – databasen
 * innehåller endast chiffertext, så en läckt databasdump avslöjar inga nycklar.
 */
export interface Sealed {
  ciphertext: string;
  iv: string;
  tag: string;
}

function keyFrom(secret: string | undefined): Buffer {
  if (!secret) throw new HttpError(503, 'Servern saknar krypteringsnyckel för egna AI-nycklar');
  const key = Buffer.from(secret, 'base64');
  if (key.length !== 32) throw new HttpError(503, 'Serverns krypteringsnyckel har fel längd');
  return key;
}

export function seal(secret: string | undefined, plaintext: string, aad: string): Sealed {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', keyFrom(secret), iv);
  cipher.setAAD(Buffer.from(aad));
  const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  return { ciphertext: ciphertext.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') };
}

/** `aad` binder chiffertexten till användaren: en rad kan inte flyttas till ett annat konto. */
export function open(secret: string | undefined, sealed: Sealed, aad: string): string {
  const decipher = createDecipheriv('aes-256-gcm', keyFrom(secret), Buffer.from(sealed.iv, 'base64'));
  decipher.setAAD(Buffer.from(aad));
  decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
  try {
    return Buffer.concat([decipher.update(Buffer.from(sealed.ciphertext, 'base64')), decipher.final()]).toString('utf8');
  } catch {
    throw new HttpError(500, 'Den sparade AI-nyckeln kunde inte läsas. Spara den igen.');
  }
}
