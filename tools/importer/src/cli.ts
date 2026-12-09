#!/usr/bin/env tsx
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { isSectionCode, SECTIONS } from '@hpq/types';
import { validateDocument } from './validate';
import { prepareDocument, toSql } from './prepare';
import { cropFigure, parseBox, renderPageWithGrid } from './figures';
import { draftFromParsed, extractPdfText, parseAnswerKey, parseNormTable, parseQuestions } from './pdf';

const HELP = `HP Quest – importverktyg

Användning:
  pnpm run import validate <fil.json>             Validera ett importdokument
  pnpm run import import <fil.json> [--media dir] Importera till Supabase (kräver SUPABASE_URL och
                                              SUPABASE_SERVICE_ROLE_KEY i miljön)
  pnpm run import sql <fil.json>... [--out fil]   Skriv SQL som importerar dokumenten
  pnpm run import pdf-text <fil.pdf>              Skriv ut texten ur en PDF (sida för sida)
  pnpm run import pdf-draft <fil.pdf> --section XYZ --pass 2 [--key facit.pdf] [--out utkast.json]
                                              Gör ett UTKAST av frågor ur en PDF (kräver granskning)
  pnpm run import norms <fil.pdf|txt>             Tolka en normeringstabell till JSON
  pnpm run import pdf-page <fil.pdf> --page N --out sida.png [--dpi 100]
                                              Rendera en sida med rutnät (procent) för att hitta figurer
  pnpm run import pdf-crop <fil.pdf> --page N --box x,y,b,h --out figur.png [--dpi 200] [--no-trim]
                                              Beskär en figur (rutan i procent av sidan, origo uppe till vänster)

Provmaterial får aldrig läggas i Git – använd mappen content/ (ignoreras).`;

function arg(args: string[], name: string): string | undefined {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
}

async function readJson(path: string) {
  const buf = await readFile(path);
  return { json: JSON.parse(buf.toString('utf8')) as unknown, hash: createHash('sha256').update(buf).digest('hex') };
}

function printReport(file: string, report: ReturnType<typeof validateDocument>['report']) {
  console.log(`\n${file}: ${report.ok ? 'OK' : 'FEL'}`);
  console.log('  Sammanfattning:', JSON.stringify(report.summary));
  for (const e of report.errors) console.log('  ✗', e);
  for (const w of report.warnings) console.log('  !', w);
}

async function main() {
  const [cmd, ...args] = process.argv.slice(2);
  switch (cmd) {
    case 'validate': {
      let ok = true;
      for (const f of args.filter((a) => !a.startsWith('--'))) {
        const { json } = await readJson(f);
        const { report } = validateDocument(json);
        printReport(f, report);
        ok &&= report.ok;
      }
      process.exit(ok ? 0 : 1);
      break;
    }
    case 'sql': {
      const files = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
      let sql = '-- GENERERAD av tools/importer – redigera inte för hand.\n';
      for (const f of files) {
        const { json, hash } = await readJson(f);
        const { doc, report } = validateDocument(json);
        if (!doc || !report.ok) {
          printReport(f, report);
          process.exit(1);
        }
        sql += toSql(prepareDocument(doc, { fileName: basename(f), fileHash: hash }));
      }
      const out = arg(args, '--out');
      if (out) {
        await writeFile(out, sql);
        console.log(`Skrev ${out}`);
      } else process.stdout.write(sql);
      break;
    }
    case 'import': {
      const file = args[0];
      if (!file) throw new Error('Ange en fil');
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!url || !key) throw new Error('SUPABASE_URL och SUPABASE_SERVICE_ROLE_KEY måste vara satta');
      const { json, hash } = await readJson(file);
      const { doc, report } = validateDocument(json);
      printReport(file, report);
      if (!doc || !report.ok) process.exit(1);
      const prepared = prepareDocument(doc, { fileName: basename(file), fileHash: hash });
      const supabase = createClient(url, key, { auth: { persistSession: false } });

      // Ladda upp mediafiler som refereras med relativ sökväg.
      const mediaDir = resolve(arg(args, '--media') ?? dirname(file));
      const media = [...prepared.questions.flatMap((q) => q.media), ...prepared.passages.flatMap((p) => p.media ?? [])];
      for (const m of media) {
        if (!m.path || m.path.startsWith('http')) continue;
        const body = await readFile(join(mediaDir, m.path));
        const target = `${prepared.exam?.code ?? 'loose'}/${m.path}`;
        const { error } = await supabase.storage.from('question-media').upload(target, body, { upsert: true });
        if (error) throw new Error(`Uppladdning misslyckades för ${m.path}: ${error.message}`);
        m.path = target;
      }
      const { data, error } = await supabase.rpc('import_exam_document', { doc: prepared });
      if (error) throw new Error(error.message);
      console.log('Importerat:', JSON.stringify(data));
      break;
    }
    case 'pdf-text': {
      const pages = await extractPdfText(args[0]!);
      pages.forEach((p, i) => console.log(`\n===== Sida ${i + 1} =====\n${p}`));
      break;
    }
    case 'pdf-draft': {
      const section = arg(args, '--section');
      const pass = Number(arg(args, '--pass') ?? '1');
      if (!isSectionCode(section)) throw new Error('Ange --section (ORD, LAS, MEK, ELF, XYZ, KVA, NOG, DTK)');
      const text = (await extractPdfText(args[0]!)).join('\n');
      const keyFile = arg(args, '--key');
      const key = keyFile
        ? parseAnswerKey(keyFile.endsWith('.pdf') ? (await extractPdfText(keyFile)).join('\n') : await readFile(keyFile, 'utf8'))
        : new Map();
      const questions = parseQuestions(text, SECTIONS[section].optionCount);
      const draft = draftFromParsed(section, pass, questions, key);
      const out = arg(args, '--out');
      const json = JSON.stringify({ questions: draft }, null, 2);
      if (out) await writeFile(out, json);
      else console.log(json);
      console.error(`\n${draft.length} frågor tolkade. UTKAST: granska text, alternativ och facit mot originalet innan import.`);
      break;
    }
    case 'norms': {
      const f = args[0]!;
      const text = f.endsWith('.pdf') ? (await extractPdfText(f)).join('\n') : await readFile(f, 'utf8');
      console.log(JSON.stringify(parseNormTable(text), null, 2));
      break;
    }
    case 'pdf-page': {
      const out = arg(args, '--out');
      if (!args[0] || !out) throw new Error('Ange PDF, --page och --out');
      await renderPageWithGrid(args[0], Number(arg(args, '--page')), out, Number(arg(args, '--dpi') ?? '100'));
      console.log(`Sparade ${out}. Läs av rutan i procent (röda linjer var 10:e, ljusa var 5:e).`);
      break;
    }
    case 'pdf-crop': {
      const out = arg(args, '--out');
      if (!args[0] || !out) throw new Error('Ange PDF, --page, --box och --out');
      const dpi = Number(arg(args, '--dpi') ?? '200');
      if (!Number.isFinite(dpi) || dpi < 50 || dpi > 600) throw new Error('--dpi måste vara mellan 50 och 600');
      const size = await cropFigure(args[0], Number(arg(args, '--page')), parseBox(arg(args, '--box')), out, {
        dpi,
        trim: !args.includes('--no-trim'),
      });
      console.log(`Sparade ${out} (${size.width}×${size.height} px). Lägg in den i "media" med en beskrivande alt-text.`);
      break;
    }
    default:
      console.log(HELP);
  }
}

main().catch((err) => {
  console.error('Fel:', err instanceof Error ? err.message : err);
  process.exit(1);
});
