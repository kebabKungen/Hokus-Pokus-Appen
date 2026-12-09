import { execFileSync } from 'node:child_process';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { boxToPixels, cropFigure, parseBox, renderPageWithGrid } from './figures';

/** Minimal PDF (A4, 595×842 pt) med en svart rektangel på x=100..300, y=100..200 räknat uppifrån. */
function tinyPdf(): Buffer {
  const content = '0 0 0 rg 100 642 200 100 re f';
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << >> >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
  ];
  let body = '%PDF-1.4\n';
  const offsets: number[] = [];
  objs.forEach((o, i) => {
    offsets.push(body.length);
    body += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = body.length;
  body += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) body += `${String(off).padStart(10, '0')} 00000 n \n`;
  body += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(body, 'latin1');
}

const hasPoppler = (() => {
  try {
    execFileSync('pdftoppm', ['-v'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
})();

describe('figurbeskärning', () => {
  it('tolkar och kontrollerar rutan', () => {
    expect(parseBox('10, 20, 30, 40')).toEqual({ x: 10, y: 20, w: 30, h: 40 });
    expect(() => parseBox('10,20,30')).toThrow();
    expect(() => parseBox('80,0,30,10')).toThrow();
    expect(() => parseBox('0,0,0,10')).toThrow();
    expect(() => parseBox(undefined)).toThrow();
  });

  it('räknar om procent till pixlar', () => {
    // A4 i 72 dpi = 595×842 px.
    expect(boxToPixels({ x: 0, y: 0, w: 100, h: 100 }, 595, 842, 72)).toEqual({ left: 0, top: 0, width: 595, height: 842 });
    expect(boxToPixels({ x: 50, y: 50, w: 50, h: 50 }, 595, 842, 144)).toEqual({ left: 595, top: 842, width: 595, height: 842 });
  });

  describe.skipIf(!hasPoppler)('med pdftoppm', () => {
    let dir: string;
    let pdf: string;
    beforeAll(async () => {
      dir = await mkdtemp(join(tmpdir(), 'hpq-fig-'));
      pdf = join(dir, 'test.pdf');
      await writeFile(pdf, tinyPdf());
    });
    afterAll(() => rm(dir, { recursive: true, force: true }));

    it('beskär och trimmar till figuren', async () => {
      // Rutan täcker rektangeln med vit marginal runt.
      const box = { x: (80 / 595) * 100, y: (80 / 842) * 100, w: (240 / 595) * 100, h: (140 / 842) * 100 };
      const size = await cropFigure(pdf, 1, box, join(dir, 'fig.png'), { dpi: 72 });
      // 200×100 pt rektangel + 8 px kant per sida (±1 px avrundning).
      expect(Math.abs(size.width - 216)).toBeLessThanOrEqual(2);
      expect(Math.abs(size.height - 116)).toBeLessThanOrEqual(2);
      const raw = await cropFigure(pdf, 1, box, join(dir, 'raw.png'), { dpi: 72, trim: false });
      expect(raw.width).toBe(240);
    });

    it('vit ruta och rutnät fungerar, fel sida ger tydligt fel', async () => {
      const blank = await cropFigure(pdf, 1, { x: 80, y: 80, w: 10, h: 10 }, join(dir, 'blank.png'), { dpi: 72 });
      expect(blank.width).toBeGreaterThan(0);
      await renderPageWithGrid(pdf, 1, join(dir, 'grid.png'), 50);
      await expect(cropFigure(pdf, 2, { x: 0, y: 0, w: 10, h: 10 }, join(dir, 'x.png'))).rejects.toThrow(/finns inte/);
    });
  });
});
