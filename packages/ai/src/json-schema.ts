import { z } from 'zod';

/**
 * Gör om ett Zod-schema till ett JSON Schema som alla leverantörers
 * strukturerade svar godtar (OpenAI strict mode och Gemini har bara stöd för en
 * delmängd av JSON Schema). Längdgränser och liknande tas bort här men gäller
 * fortfarande: svaret valideras alltid mot Zod-schemat efteråt.
 */
export function portableJsonSchema(schema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(schema, { target: 'draft-2020-12', io: 'output' }) as Record<string, unknown>;
  return clean(raw) as Record<string, unknown>;
}

const KEEP = new Set(['type', 'properties', 'required', 'items', 'enum', 'const', 'anyOf', 'description', 'additionalProperties', 'nullable']);

function clean(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(clean);
  if (!node || typeof node !== 'object') return node;
  const src = node as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(src)) {
    if (!KEEP.has(k)) continue;
    if (k === 'properties' && v && typeof v === 'object') {
      out[k] = Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([pk, pv]) => [pk, clean(pv)]));
    } else {
      out[k] = clean(v);
    }
  }
  if (out.type === 'object' || out.properties) {
    out.type = 'object';
    out.properties ??= {};
    // Strict mode kräver att alla fält är obligatoriska och inga extra tillåts.
    out.required = Object.keys(out.properties as Record<string, unknown>);
    out.additionalProperties = false;
  }
  return out;
}

/** Tolkar ett JSON-svar och validerar det mot schemat. Returnerar null vid fel. */
export function parseJsonOutput<T>(text: string | undefined | null, schema: z.ZodType<T>): T | null {
  if (!text) return null;
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return null;
  }
  const res = schema.safeParse(value);
  return res.success ? res.data : null;
}
