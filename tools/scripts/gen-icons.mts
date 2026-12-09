/**
 * Genererar appikoner från maskoten i @hpq/brand.
 * Kör: pnpm icons  (kräver Playwright/Chromium)
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { mascotShapes, PALETTE } from '../../packages/brand/src/index';

const root = join(import.meta.dirname, '..', '..');

function svg(size: number, opts: { bg: string | null; scale: number; round?: boolean }) {
  const paths = mascotShapes('happy')
    .map((s) => `<path d="${s.d}" fill="${s.fill}"${s.stroke ? ` stroke="${s.stroke}" stroke-width="${s.strokeWidth}"` : ''} stroke-linejoin="round"/>`)
    .join('');
  const off = (120 - 120 * opts.scale) / 2;
  const bg = opts.bg ? `<rect width="120" height="120" rx="${opts.round ? 26 : 0}" fill="${opts.bg}"/>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="${size}" height="${size}">${bg}<g transform="translate(${off} ${off + 4}) scale(${opts.scale})">${paths}</g></svg>`;
}

const outputs: { file: string; size: number; svg: string }[] = [
  { file: 'apps/web/public/icon-192.png', size: 192, svg: svg(192, { bg: PALETTE.indigo50, scale: 0.8, round: false }) },
  { file: 'apps/web/public/icon-512.png', size: 512, svg: svg(512, { bg: PALETTE.indigo50, scale: 0.62 }) },
  { file: 'apps/web/app/apple-icon.png', size: 180, svg: svg(180, { bg: PALETTE.indigo50, scale: 0.8 }) },
  { file: 'apps/mobile/assets/icon.png', size: 1024, svg: svg(1024, { bg: PALETTE.indigo50, scale: 0.8 }) },
  { file: 'apps/mobile/assets/adaptive-icon.png', size: 1024, svg: svg(1024, { bg: null, scale: 0.6 }) },
  { file: 'apps/mobile/assets/splash.png', size: 1024, svg: svg(1024, { bg: null, scale: 0.9 }) },
];

writeFileSync(join(root, 'apps/web/public/icon.svg'), svg(512, { bg: PALETTE.indigo50, scale: 0.8, round: true }));
writeFileSync(join(root, 'apps/web/app/icon.svg'), svg(64, { bg: PALETTE.indigo50, scale: 0.85, round: true }));

// PLAYWRIGHT_PATH låter skriptet använda en globalt installerad Playwright.
const { chromium } = (await import(process.env.PLAYWRIGHT_PATH ?? 'playwright')) as typeof import('playwright');
const browser = await chromium.launch();
const page = await browser.newPage();
for (const o of outputs) {
  mkdirSync(dirname(join(root, o.file)), { recursive: true });
  await page.setViewportSize({ width: o.size, height: o.size });
  await page.setContent(`<html><body style="margin:0;background:transparent">${o.svg}</body></html>`);
  await page.locator('svg').screenshot({ path: join(root, o.file), omitBackground: true });
  console.log('✓', o.file);
}
await browser.close();
