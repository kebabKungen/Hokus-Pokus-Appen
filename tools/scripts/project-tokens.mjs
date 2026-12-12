#!/usr/bin/env node
/**
 * Räknar projektets totala tokenförbrukning (issue #16) från Claude Codes sessionsloggar.
 * Körs före varje driftsättning; resultatet sätts som PROJECT_TOKENS i Vercel.
 *
 *   node tools/scripts/project-tokens.mjs [katalog med .jsonl-loggar ...]
 *
 * Standard är ~/.claude/projects/<repots sökväg med "-" i stället för "/">.
 * Varje svar räknas en gång (sista, största värdet per meddelande-id). Alla fyra sorterna summeras:
 * input, output, cache-skrivning och cache-läsning. Skriver ut JSON; inga hemligheter läses.
 */
import { createReadStream, existsSync, readdirSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';

const KINDS = ['input_tokens', 'output_tokens', 'cache_creation_input_tokens', 'cache_read_input_tokens'];

function jsonlFiles(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return jsonlFiles(p);
    return name.endsWith('.jsonl') ? [p] : [];
  });
}

const dirs = process.argv.slice(2);
if (dirs.length === 0) dirs.push(join(homedir(), '.claude', 'projects', resolve('.').replace(/[/.]/g, '-')));
const files = dirs.flatMap(jsonlFiles);
if (files.length === 0) {
  console.error(`Hittade inga sessionsloggar i ${dirs.join(', ')}`);
  process.exit(1);
}

const perMessage = new Map();
for (const file of files) {
  for await (const line of createInterface({ input: createReadStream(file), crlfDelay: Infinity })) {
    let entry;
    try {
      entry = JSON.parse(line);
    } catch {
      continue;
    }
    const m = entry?.message;
    if (m?.role !== 'assistant' || typeof m.usage !== 'object' || m.usage === null) continue;
    const key = `${file}:${m.id ?? entry.uuid}`;
    const prev = perMessage.get(key) ?? {};
    perMessage.set(key, Object.fromEntries(KINDS.map((k) => [k, Math.max(prev[k] ?? 0, Number(m.usage[k]) || 0)])));
  }
}

const totals = Object.fromEntries(KINDS.map((k) => [k, 0]));
for (const u of perMessage.values()) for (const k of KINDS) totals[k] += u[k];
const tokens = KINDS.reduce((s, k) => s + totals[k], 0);
console.log(JSON.stringify({ tokens, messages: perMessage.size, files: files.length, ...totals, date: new Date().toISOString().slice(0, 10) }, null, 2));
