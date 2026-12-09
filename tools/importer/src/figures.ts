import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';

const run = promisify(execFile);

/**
 * Beskärning av figurer ur provhäften. Rendering görs med `pdftoppm`
 * (poppler-utils), efterbehandling med sharp. Koordinater anges i procent av
 * sidan med origo uppe till vänster, så att samma ruta fungerar oavsett
 * upplösning. Använd `pdf-page` för att se ett rutnät och hitta koordinaterna.
 */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function parseBox(value: string | undefined): Box {
  const parts = (value ?? '').split(',').map((v) => Number(v.trim()));
  if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) {
    throw new Error('Ange --box x,y,b,h i procent av sidan, t.ex. --box 10,35,80,30');
  }
  const [x, y, w, h] = parts as [number, number, number, number];
  if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 100.0001 || y + h > 100.0001) {
    throw new Error('Rutan måste ligga inom sidan (0–100 %) och ha positiv bredd och höjd');
  }
  return { x, y, w, h };
}

/** Räknar om en ruta i procent till pixlar för en sida med given storlek (punkter) och upplösning. */
export function boxToPixels(box: Box, pageWidthPt: number, pageHeightPt: number, dpi: number) {
  const pw = (pageWidthPt * dpi) / 72;
  const ph = (pageHeightPt * dpi) / 72;
  const left = Math.max(0, Math.floor((box.x / 100) * pw));
  const top = Math.max(0, Math.floor((box.y / 100) * ph));
  const width = Math.min(Math.ceil((box.w / 100) * pw), Math.ceil(pw) - left);
  const height = Math.min(Math.ceil((box.h / 100) * ph), Math.ceil(ph) - top);
  return { left, top, width, height };
}

async function pageSize(pdfPath: string, page: number): Promise<{ width: number; height: number; pages: number }> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(await readFile(pdfPath)), useSystemFonts: true }).promise;
  if (!Number.isInteger(page) || page < 1 || page > pdf.numPages) {
    throw new Error(`Sidan finns inte (PDF:en har ${pdf.numPages} sidor)`);
  }
  const vp = (await pdf.getPage(page)).getViewport({ scale: 1 });
  return { width: vp.width, height: vp.height, pages: pdf.numPages };
}

async function renderPage(pdfPath: string, page: number, dpi: number): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'hpq-pdf-'));
  try {
    const prefix = join(dir, 'p');
    try {
      // -cropbox: samma yta som pdfjs mäter (utfall och skärmärken utanför tas bort).
      await run('pdftoppm', ['-cropbox', '-f', String(page), '-l', String(page), '-r', String(dpi), '-png', '-singlefile', pdfPath, prefix]);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new Error('pdftoppm saknas. Installera poppler-utils (Linux: apt install poppler-utils, macOS: brew install poppler).');
      }
      throw err;
    }
    return await readFile(`${prefix}.png`);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Renderar en hel sida med ett rutnät var 5:e procent (numrerat var 10:e) för att hitta koordinater. */
export async function renderPageWithGrid(pdfPath: string, page: number, out: string, dpi = 100): Promise<void> {
  await pageSize(pdfPath, page);
  const sharp = (await import('sharp')).default;
  const png = await renderPage(pdfPath, page, dpi);
  const { width = 0, height = 0 } = await sharp(png).metadata();
  const lines: string[] = [];
  for (let p = 5; p < 100; p += 5) {
    const major = p % 10 === 0;
    const stroke = major ? 'rgba(220,0,0,0.55)' : 'rgba(220,0,0,0.2)';
    const x = (p / 100) * width;
    const y = (p / 100) * height;
    lines.push(`<line x1="${x}" y1="0" x2="${x}" y2="${height}" stroke="${stroke}" stroke-width="1"/>`);
    lines.push(`<line x1="0" y1="${y}" x2="${width}" y2="${y}" stroke="${stroke}" stroke-width="1"/>`);
    if (major) {
      lines.push(`<text x="${x + 2}" y="12" font-size="11" fill="#c00" font-family="sans-serif">${p}</text>`);
      lines.push(`<text x="2" y="${y - 2}" font-size="11" fill="#c00" font-family="sans-serif">${p}</text>`);
    }
  }
  const svg = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}">${lines.join('')}</svg>`);
  await sharp(png).composite([{ input: svg }]).png().toFile(out);
}

/** Beskär en figur ur en sida och sparar som PNG. Vita kanter trimmas bort om inte trim=false. */
export async function cropFigure(
  pdfPath: string,
  page: number,
  box: Box,
  out: string,
  opts: { dpi?: number; trim?: boolean } = {},
): Promise<{ width: number; height: number }> {
  const dpi = opts.dpi ?? 200;
  const size = await pageSize(pdfPath, page);
  const sharp = (await import('sharp')).default;
  const png = await renderPage(pdfPath, page, dpi);
  const meta = await sharp(png).metadata();
  const r = boxToPixels(box, size.width, size.height, dpi);
  const region = {
    left: Math.min(r.left, (meta.width ?? 1) - 1),
    top: Math.min(r.top, (meta.height ?? 1) - 1),
    width: Math.max(1, Math.min(r.width, (meta.width ?? 0) - r.left)),
    height: Math.max(1, Math.min(r.height, (meta.height ?? 0) - r.top)),
  };
  let img = sharp(png).extract(region);
  if (opts.trim !== false) {
    // Trimma först i en separat buffer: en helt vit ruta kan inte trimmas.
    const extracted = await img.png().toBuffer();
    try {
      img = sharp(await sharp(extracted).trim({ background: '#ffffff', threshold: 12 }).toBuffer()).extend({
        top: 8, bottom: 8, left: 8, right: 8, background: '#ffffff',
      });
    } catch {
      img = sharp(extracted);
    }
  }
  const info = await img.png({ compressionLevel: 9 }).toFile(out);
  return { width: info.width, height: info.height };
}
