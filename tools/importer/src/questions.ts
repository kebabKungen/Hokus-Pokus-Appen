import { execFile } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Klipper ut varje uppgift ur ett provhäfte som en bild, med svarsalternativ.
 *
 * Används för de kvantitativa delproven, där formler, bråk och figurer inte går
 * att återge korrekt som text. Uppgifterna hittas via sina nummer ("12.") i
 * PDF:ens textlager och avgränsas av vita mellanrum i den renderade sidan.
 * Liggande sidor (roterad text, t.ex. i DTK) vänds rätt först.
 *
 * Sidor i DTK utan uppgiftsnummer räknas som figursidor och sparas hela; de hör
 * till uppgifterna på närmast följande uppgiftssida.
 *
 * Resultatet är ett UTKAST: granska alltid kontaktarket (pdf-questions skriver
 * ett) mot originalet innan import.
 */

export interface CropManifest {
  source: string;
  dpi: number;
  questions: { number: number; page: number; file: string; width: number; height: number }[];
  figures: { page: number; file: string; width: number; height: number; forQuestions: number[] }[];
  skippedPages: { page: number; reason: string }[];
}

interface TextItem {
  str: string;
  x: number;
  y: number; // från sidans överkant, i punkter
  rot: number; // 0, 90, 180, 270
  h: number;
}

export interface PageInfo {
  page: number;
  width: number;
  height: number;
  items: TextItem[];
  rotation: number; // textens dominerande rotation
}

export async function readPages(pdfPath: string): Promise<PageInfo[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await readFile(pdfPath)), useSystemFonts: true, verbosity: 0 })
    .promise;
  const pages: PageInfo[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    // Sidor med /Rotate (liggande DTK-sidor 2013–2015) visas och renderas vridna; texten räknas
    // om till den vridna sidans koordinater nedan.
    const vp = page.getViewport({ scale: 1 });
    const items: TextItem[] = [];
    for (const raw of (await page.getTextContent()).items as { str: string; transform: number[]; height: number }[]) {
      if (!raw.str?.trim()) continue;
      const [a, b, c, d, x, y] = raw.transform as [number, number, number, number, number, number];
      // Vinkel moturs i sidans eget koordinatsystem; /Rotate vrider visningen medurs.
      const rot = (((Math.round((Math.atan2(b, a) * 180) / Math.PI / 90) * 90 - page.rotate) % 360) + 360) % 360;
      // Teckenhöjd ur textmatrisens skala; PDF:ens egen höjd är ibland orimlig.
      const size = Math.hypot(c, d);
      const h = size >= 5 && size <= 30 ? size : 10;
      // Koordinater i den visade sidan (CropBox och /Rotate), som renderingen använder.
      const [vx, vy] = vp.convertToViewportPoint(x, y) as [number, number];
      items.push({ str: raw.str.trim(), x: vx, y: vy, rot, h });
    }
    // Dominerande rotation viktad efter textlängd.
    const weight = new Map<number, number>();
    for (const it of items) weight.set(it.rot, (weight.get(it.rot) ?? 0) + it.str.length);
    const rotation = [...weight.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0;
    pages.push({ page: p, width: vp.width, height: vp.height, items, rotation });
  }
  return pages;
}

/** Punkt i PDF-sidan (x, y från överkant) → punkt i den upprättade sidan. */
function toUpright(x: number, y: number, page: PageInfo): { x: number; y: number; pageW: number; pageH: number } {
  const { width: W, height: H } = page;
  switch (page.rotation) {
    case 90: // texten går nerifrån och upp → vrid sidan medurs
      return { x: H - y, y: x, pageW: H, pageH: W };
    case 270:
      return { x: y, y: W - x, pageW: H, pageH: W };
    case 180:
      return { x: W - x, y: H - y, pageW: W, pageH: H };
    default:
      return { x, y, pageW: W, pageH: H };
  }
}

export async function renderUpright(pdfPath: string, page: PageInfo, dpi: number) {
  const sharp = (await import('sharp')).default;
  const dir = await mkdtemp(join(tmpdir(), 'hpq-q-'));
  try {
    const prefix = join(dir, 'p');
    try {
      await run('pdftoppm', ['-cropbox', '-f', String(page.page), '-l', String(page.page), '-r', String(dpi), '-png', '-singlefile', pdfPath, prefix]);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error('pdftoppm saknas. Installera poppler-utils (Linux: apt install poppler-utils, macOS: brew install poppler).');
      }
      throw err;
    }
    const angle = page.rotation === 90 ? 90 : page.rotation === 270 ? 270 : page.rotation === 180 ? 180 : 0;
    // 1) Rendera i originalriktning och måla sidhuvud, sidfot och skärmärken vita.
    const flat = await sharp(await readFile(`${prefix}.png`))
      .flatten({ background: '#ffffff' })
      .greyscale()
      .toColourspace('b-w')
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (flat.info.channels !== 1) throw new Error(`Oväntat antal färgkanaler: ${flat.info.channels}`);
    const s = dpi / 72;
    const c = contentRect(page);
    const W = flat.info.width;
    const H = flat.info.height;
    if (Math.abs(W - page.width * s) > 3 || Math.abs(H - page.height * s) > 3) {
      throw new Error(`Sidan ${page.page}: renderingen (${W}×${H}) matchar inte sidans mått – kontrollera CropBox`);
    }
    const [cx0, cx1, cy0, cy1] = [c.x0 * s, c.x1 * s, c.y0 * s, c.y1 * s].map(Math.round) as [number, number, number, number];
    for (let y = 0; y < H; y++) {
      const inY = y >= cy0 && y < cy1;
      for (let x = 0; x < W; x++) if (!inY || x < cx0 || x >= cx1) flat.data[y * W + x] = 255;
    }
    // Vridna sidmarkeringar vid kanten på liggande sidor ("DTK", "– 17 –", hösten 2014).
    for (const m of edgeMarks(page)) {
      // Texten löper längs y vid 90°/270°, längs x annars; tvärs över är den bara en radhöjd.
      const along = (Math.max(m.str.length * m.h * 0.7, m.h) + 4) * s;
      const across = (m.h * 1.2 + 3) * s;
      const vertical = m.rot === 90 || m.rot === 270;
      const [rx, ry] = vertical ? [across, along] : [along, across];
      const [mx, my] = [m.x * s, m.y * s];
      for (let y = Math.max(0, Math.floor(my - ry)); y < Math.min(H, Math.ceil(my + ry)); y++)
        for (let x = Math.max(0, Math.floor(mx - rx)); x < Math.min(W, Math.ceil(mx + rx)); x++) flat.data[y * W + x] = 255;
    }
    // 2) Vrid upprätt.
    const { data, info } = await sharp(flat.data, { raw: { width: W, height: H, channels: 1 } })
      .rotate(angle)
      .toColourspace('b-w')
      .raw()
      .toBuffer({ resolveWithObject: true });
    if (info.channels !== 1) throw new Error(`Oväntat antal färgkanaler efter vridning: ${info.channels}`);
    return { data, width: info.width, height: info.height };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

type Raster = Awaited<ReturnType<typeof renderUpright>>;

/** En rad är vit om den saknar mörka pixlar i intervallet. */
function rowIsWhite(r: Raster, y: number, x0: number, x1: number, threshold = 200): boolean {
  if (y < 0 || y >= r.height) return true;
  const row = y * r.width;
  for (let x = Math.max(0, x0); x < Math.min(r.width, x1); x++) if (r.data[row + x]! < threshold) return false;
  return true;
}

/**
 * Målar bort långa lodräta linjer (t.ex. spaltavdelare på liggande sidor):
 * pixelkolumner som är mörka i mer än hälften av sidans rader.
 */
function removeVerticalRules(r: Raster, threshold = 200) {
  const dark = new Uint32Array(r.width);
  for (let y = 0; y < r.height; y++) {
    const row = y * r.width;
    for (let x = 0; x < r.width; x++) if (r.data[row + x]! < threshold) dark[x]!++;
  }
  for (let x = 0; x < r.width; x++) {
    if (dark[x]! > r.height * 0.5) for (let y = 0; y < r.height; y++) r.data[y * r.width + x] = 255;
  }
}

const MARK = /^(DTK?|XYZ|KVA|NOG)$/;

/** Vridna sidhuvuden och sidfötter nära sidans kant (inte axeltexter i figurer). */
export function edgeMarks(page: Pick<PageInfo, 'width' | 'height' | 'items'>) {
  const edge = 60;
  return page.items.filter(
    (i) =>
      i.rot !== 0 &&
      (MARK.test(i.str.trim()) || FOOTER.test(i.str.trim())) &&
      (i.x < edge || i.x > page.width - edge || i.y < edge || i.y > page.height - edge),
  );
}

/**
 * Sidans innehållsyta i originalriktning (punkter): innanför sidhuvud ("XYZ",
 * "DTK", "XYZ – Matematisk problemlösning"), sidfot ("– 7 –") och skärmärken.
 */
export function contentRect(page: PageInfo) {
  const flat = page.items.filter((i) => i.rot === 0);
  const header = flat.filter((i) => i.y < 62);
  // "PROVET ÄR SLUT. FINNS TID ÖVER, …" står ibland ovanför sidfoten (liggande sidor 2013–2015).
  const footer = flat.filter((i) => FOOTER.test(i.str) || i.y > page.height - 48 || /^(PROVET\s*Ä\s*R\s+SLUT|FORTSÄTT PÅ NÄSTA SIDA)/i.test(i.str));
  const y0 = header.length ? Math.max(...header.map((i) => i.y)) + 4 : 32;
  const y1 = footer.length ? Math.min(...footer.map((i) => i.y - i.h)) - 3 : page.height - 45;
  return { x0: 28, x1: page.width - 28, y0, y1 };
}

/** Går uppåt från y tills ett vitt band på minst `gap` pixlar hittas; returnerar bandets nederkant. */
function whiteGapAbove(r: Raster, y: number, x0: number, x1: number, gap: number, limit: number): number {
  let run = 0;
  for (let yy = y; yy > limit; yy--) {
    if (rowIsWhite(r, yy, x0, x1)) {
      run++;
      if (run >= gap) return yy + run;
    } else run = 0;
  }
  return limit;
}

async function saveRegion(r: Raster, box: { left: number; top: number; width: number; height: number }, file: string) {
  const sharp = (await import('sharp')).default;
  const left = Math.max(0, Math.floor(box.left));
  const top = Math.max(0, Math.floor(box.top));
  const width = Math.max(1, Math.min(r.width - left, Math.ceil(box.width)));
  const height = Math.max(1, Math.min(r.height - top, Math.ceil(box.height)));
  // Samma vithetsgräns som gapsökningen: ljusgrå kantutjämning från grannfrågan
  // ska inte räknas som innehåll när rutan beskärs.
  const pixels = Buffer.alloc(width * height);
  for (let y = 0; y < height; y++) {
    const src = (top + y) * r.width + left;
    for (let x = 0; x < width; x++) {
      const v = r.data[src + x]!;
      pixels[y * width + x] = v >= 200 ? 255 : v;
    }
  }
  const region = await sharp(pixels, { raw: { width, height, channels: 1 } }).png().toBuffer();
  let out = sharp(region);
  try {
    out = sharp(await sharp(region).trim({ background: '#ffffff', threshold: 20 }).toBuffer());
  } catch {
    // helt vit ruta – spara som den är
  }
  const info = await out
    .extend({ top: 12, bottom: 12, left: 12, right: 12, background: '#ffffff' })
    .png({ compressionLevel: 9, palette: true })
    .toFile(file);
  return { width: info.width, height: info.height };
}

const FOOTER = /^–\s*\d+\s*–$/;
export const QUESTION_NUMBER = /^(\d{1,2})\.(?:$|\s+\S)/;

export async function cropQuestions(
  pdfPath: string,
  outDir: string,
  opts: { dpi?: number; figureSection?: RegExp } = {},
): Promise<CropManifest> {
  const dpi = opts.dpi ?? 200;
  const scale = dpi / 72;
  const pages = await readPages(pdfPath);
  await mkdir(outDir, { recursive: true });
  const manifest: CropManifest = { source: pdfPath, dpi, questions: [], figures: [], skippedPages: [] };

  let expected = 1;
  let pendingFigures: CropManifest['figures'] = [];
  let inFigureSection = false;
  const numberXs: number[] = [];

  for (const page of pages) {
    const text = page.items.map((i) => i.str).join(' ');
    if (/BLANKSIDA/i.test(text)) {
      manifest.skippedPages.push({ page: page.page, reason: 'blanksida' });
      continue;
    }
    if (opts.figureSection?.test(text)) inFigureSection = true;

    const up = page.items.map((it) => ({ ...it, ...toUpright(it.x, it.y, page) }));
    const pageW = up[0]?.pageW ?? page.width;
    const pageH = up[0]?.pageH ?? page.height;

    // Uppgiftsnummer i läsordning (spalt för spalt), i följd från förväntat nummer.
    // Numret kan stå ensamt ("26.") eller i samma textbit som frågan ("26. Vilket är …", 2017).
    // Ibland saknas punkten i numrets textbit ("24"). Då godtas numret om punkten står som
    // egen textbit direkt efter ("40" + "."), eller om det är nästa i följd och står i samma
    // vänsterkant som tidigare uppgiftsnummer.
    const dotAfter = (i: (typeof up)[number]) => up.some((j) => j.str === '.' && Math.abs(j.y - i.y) < 1 && j.x > i.x && j.x - i.x < 20);
    const candidates = up
      .filter((i) => (QUESTION_NUMBER.test(i.str) || /^\d{1,2}$/.test(i.str)) && i.rot === page.rotation)
      .map((i) => ({ n: Number(/^\d{1,2}/.exec(i.str)![0]), bare: /^\d{1,2}$/.test(i.str) && !dotAfter(i), x: i.x, y: i.y, h: i.h }))
      .sort((a, b) => Math.round(a.x / 120) - Math.round(b.x / 120) || a.y - b.y);
    const numbers: typeof candidates = [];
    for (const c of candidates) {
      if (c.n === expected && (!c.bare || numberXs.some((x) => Math.abs(x - c.x) < 1.5))) {
        numbers.push(c);
        if (!c.bare && !numberXs.some((x) => Math.abs(x - c.x) < 0.5)) numberXs.push(c.x);
        expected++;
      }
    }

    if (numbers.length === 0) {
      if (page.page === 1) {
        manifest.skippedPages.push({ page: page.page, reason: 'försättsblad' });
        continue;
      }
      if (!inFigureSection) {
        manifest.skippedPages.push({ page: page.page, reason: 'inga uppgifter' });
        continue;
      }
      // Figursida: hela sidan (sidhuvud och sidfot är redan bortmålade), trimmad.
      const r = await renderUpright(pdfPath, page, dpi);
      const file = `fig-s${page.page}.png`;
      const size = await saveRegion(r, { left: 0, top: 0, width: r.width, height: r.height }, join(outDir, file));
      pendingFigures.push({ page: page.page, file, ...size, forQuestions: [] });
      continue;
    }

    const r = await renderUpright(pdfPath, page, dpi);
    removeVerticalRules(r);
    const columns = [...new Set(numbers.map((n) => Math.round(n.x / 120)))].sort((a, b) => a - b);
    const colStart = (c: number) => Math.min(...numbers.filter((n) => Math.round(n.x / 120) === c).map((n) => n.x));
    for (const [idx, q] of numbers.entries()) {
      const col = Math.round(q.x / 120);
      const ci = columns.indexOf(col);
      const x0 = colStart(col) - 24;
      const x1 = ci < columns.length - 1 ? colStart(columns[ci + 1]!) - 22 : pageW - 25;
      const next = numbers.slice(idx + 1).find((n) => Math.round(n.x / 120) === col);
      const px0 = Math.round(x0 * scale);
      const px1 = Math.round(x1 * scale);
      const gap = Math.round(5 * scale);
      const top = whiteGapAbove(r, Math.round((q.y - q.h * 0.9) * scale), px0, px1, gap, 0);
      const bottom = next
        ? whiteGapAbove(r, Math.round((next.y - next.h * 0.9) * scale), px0, px1, gap, top)
        : r.height;
      const file = `q-${String(q.n).padStart(2, '0')}.png`;
      const size = await saveRegion(r, { left: px0, top, width: px1 - px0, height: bottom - top }, join(outDir, file));
      manifest.questions.push({ number: q.n, page: page.page, file, ...size });
    }
    if (pendingFigures.length) {
      for (const f of pendingFigures) f.forQuestions = numbers.map((n) => n.n);
      manifest.figures.push(...pendingFigures);
      pendingFigures = [];
    }
  }
  if (pendingFigures.length) {
    for (const f of pendingFigures) manifest.skippedPages.push({ page: f.page, reason: 'figursida utan efterföljande uppgifter' });
  }
  await writeFile(join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  return manifest;
}

/** Kontaktark: alla utklipp i en bild för snabb granskning. */
export async function contactSheet(outDir: string, manifest: CropManifest, file = 'kontaktark.png', perRow = 4) {
  const sharp = (await import('sharp')).default;
  const tileW = 420;
  const tiles = await Promise.all(
    [...manifest.questions.map((q) => ({ f: q.file, label: `${q.number}` })), ...manifest.figures.map((f) => ({ f: f.file, label: `fig s${f.page}` }))].map(
      async ({ f, label }) => {
        const img = await sharp(join(outDir, f)).resize({ width: tileW - 10, withoutEnlargement: true }).png().toBuffer();
        const meta = await sharp(img).metadata();
        const svg = Buffer.from(
          `<svg xmlns="http://www.w3.org/2000/svg" width="${tileW}" height="${(meta.height ?? 0) + 30}"><rect width="100%" height="100%" fill="#eee"/><text x="6" y="20" font-size="16" font-family="sans-serif" fill="#c00">${label}</text></svg>`,
        );
        return sharp(svg).composite([{ input: img, top: 26, left: 5 }]).png().toBuffer();
      },
    ),
  );
  const heights = await Promise.all(tiles.map(async (t) => (await sharp(t).metadata()).height ?? 0));
  const rows: number[][] = [];
  for (let i = 0; i < tiles.length; i += perRow) rows.push(heights.slice(i, i + perRow));
  const rowH = rows.map((r) => Math.max(...r));
  const total = rowH.reduce((a, b) => a + b, 0);
  const composites = tiles.map((t, i) => ({
    input: t,
    left: (i % perRow) * tileW,
    top: rowH.slice(0, Math.floor(i / perRow)).reduce((a, b) => a + b, 0),
  }));
  await sharp({ create: { width: tileW * perRow, height: Math.max(1, total), channels: 3, background: '#ffffff' } })
    .composite(composites)
    .png()
    .toFile(join(outDir, file));
}
