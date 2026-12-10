#!/usr/bin/env tsx
import { createHash } from 'node:crypto';
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { createClient } from '@supabase/supabase-js';
import { isSectionCode, SECTIONS } from '@hpq/types';
import { validateDocument } from './validate';
import { prepareDocument, toSql } from './prepare';
import { cropFigure, parseBox, renderPageWithGrid } from './figures';
import { draftFromParsed, extractPdfText, parseAnswerKey, parseNormDistribution, parseNormTable, parseQuestions } from './pdf';
import { contactSheet, cropQuestions } from './questions';
import { parseVerbal, readLines } from './verbal';
import { buildUhrExam, pdfLayoutText, type UhrExamOptions } from './uhr';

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
  pnpm run import norm-stats <provmapp>... [--dry-run]
                                              Läs in fördelningen (antal, andel, medelvärde, sd) ur
                                              normeringstabellerna för redan importerade prov
  pnpm run import pdf-page <fil.pdf> --page N --out sida.png [--dpi 100]
                                              Rendera en sida med rutnät (procent) för att hitta figurer
  pnpm run import pdf-crop <fil.pdf> --page N --box x,y,b,h --out figur.png [--dpi 200] [--no-trim]
                                              Beskär en figur (rutan i procent av sidan, origo uppe till vänster)
  pnpm run import pdf-questions <fil.pdf> --out mapp [--dpi 200]
                                              Beskär varje uppgift i ett kvantitativt provpass till en bild,
                                              DTK-sidor som figurer, plus kontaktark.png för granskning
  pnpm run import pdf-verbal <fil.pdf>            Tolka ett verbalt provpass (ORD, LÄS, MEK) till text för granskning
  pnpm run import uhr-exam <config.json> --out prov.json
                                              Bygg ett helt prov från studera.nu (provhäften, facit, normering)

Provmaterial får aldrig läggas i Git – använd mappen content/ (ignoreras).`;

const CONTENT_TYPES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  svg: 'image/svg+xml',
};

/** Rätt MIME-typ vid uppladdning – annars sparas filen som text/plain och visas inte som bild. */
export function contentTypeFor(path: string): string {
  const ext = path.split('.').pop()?.toLowerCase() ?? '';
  const type = CONTENT_TYPES[ext];
  if (!type) throw new Error(`Okänd bildtyp för ${path} (tillåtna: ${Object.keys(CONTENT_TYPES).join(', ')})`);
  return type;
}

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
        const { error } = await supabase.storage
          .from('question-media')
          .upload(target, body, { upsert: true, contentType: contentTypeFor(m.path) });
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
    case 'norm-stats': {
      const dryRun = args.includes('--dry-run');
      const dirs = args.filter((a) => !a.startsWith('--'));
      if (!dirs.length) throw new Error('Ange minst en provmapp (med exam.json och norm*_verb.pdf/norm*_kvant.pdf)');
      const url = process.env.SUPABASE_URL;
      const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
      if (!dryRun && (!url || !key)) throw new Error('SUPABASE_URL och SUPABASE_SERVICE_ROLE_KEY måste vara satta');
      const supabase = dryRun ? null : createClient(url!, key!, { auth: { persistSession: false } });
      for (const dir of dirs) {
        const exam = JSON.parse(await readFile(join(dir, 'exam.json'), 'utf8')) as { exam?: { code?: string } };
        const code = exam.exam?.code;
        if (!code) throw new Error(`${dir}: exam.json saknar exam.code`);
        const files = await readdir(dir);
        const parts = { verbal: files.find((f) => /^norm.*_verb\.pdf$/.test(f)), quant: files.find((f) => /^norm.*_kvant\.pdf$/.test(f)) };
        for (const [part, file] of Object.entries(parts)) {
          if (!file) throw new Error(`${dir}: normeringstabell för ${part} saknas`);
          const dist = parseNormDistribution(await pdfLayoutText(join(dir, file)));
          console.log(`${code} ${part}: ${dist.rows.length} rader, medel ${dist.mean}, sd ${dist.sd}, ${dist.testTakers} deltagare`);
          if (!supabase) continue;
          const { data: ex, error: exErr } = await supabase.from('exams').select('id').eq('code', code).maybeSingle();
          if (exErr || !ex) throw new Error(`${code}: provet finns inte i databasen (importera det först)`);
          const { error: dErr } = await supabase.from('exam_norm_distribution').upsert(
            dist.rows.map((r) => ({ exam_id: ex.id, part, normed: r.normed, test_takers: r.testTakers, share: r.share })),
          );
          if (dErr) throw new Error(`${code} ${part}: ${dErr.message}`);
          const { error: sErr } = await supabase
            .from('exam_part_stats')
            .upsert({ exam_id: ex.id, part, mean: dist.mean, sd: dist.sd, test_takers: dist.testTakers, updated_at: new Date().toISOString() });
          if (sErr) throw new Error(`${code} ${part}: ${sErr.message}`);
        }
      }
      console.log(dryRun ? 'Torrkörning – inget sparat.' : 'Sparat.');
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
    case 'pdf-questions': {
      const out = arg(args, '--out');
      if (!args[0] || !out) throw new Error('Ange PDF och --out');
      const m = await cropQuestions(args[0], out, { dpi: Number(arg(args, '--dpi') ?? '200'), figureSection: /DTK/ });
      await contactSheet(out, m);
      console.log(`${m.questions.length} uppgifter och ${m.figures.length} figurer i ${out}. Granska kontaktark.png.`);
      break;
    }
    case 'pdf-verbal': {
      if (!args[0]) throw new Error('Ange PDF');
      const r = parseVerbal(await readLines(args[0]));
      for (const p of r.passages) console.log(`\n## ${p.key}: ${p.title} (uppgift ${p.questions.join(', ')})\n\n${p.body}`);
      for (const q of r.questions) {
        console.log(`\n${q.number}. [${q.section}${q.passageKey ? ` ${q.passageKey}` : ''}] ${q.stem}`);
        for (const o of q.options) console.log(`   ${o.label}  ${o.text}`);
      }
      console.log(`\n## Granska\n${r.review.join('\n')}`);
      break;
    }
    case 'uhr-exam': {
      const out = arg(args, '--out');
      if (!args[0] || !out) throw new Error('Ange konfigurationsfil och --out');
      const config = JSON.parse(await readFile(args[0], 'utf8')) as UhrExamOptions;
      const base = dirname(resolve(args[0]));
      const abs = (f: string) => resolve(base, f);
      const { doc, review } = await buildUhrExam({
        ...config,
        dir: abs(config.dir ?? '.'),
        passes: config.passes.map((p) => ({ ...p, pdf: abs(p.pdf) })),
        facitPdf: abs(config.facitPdf),
        normVerbalPdf: abs(config.normVerbalPdf),
        normQuantPdf: abs(config.normQuantPdf),
      });
      await writeFile(out, `${JSON.stringify(doc, null, 2)}\n`);
      const { report } = validateDocument(doc);
      printReport(out, report);
      console.log(`\nGranska (${review.length}):\n${review.join('\n')}`);
      if (!report.ok) process.exit(1);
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
