import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateDocument } from './validate';
import { prepareDocument, toSql } from './prepare';
import { parseAnswerKey, parseNormTable, parseQuestions } from './pdf';
import { stableUuid } from './ids';

const bank = JSON.parse(readFileSync(new URL('../../../supabase/seed/test-bank.json', import.meta.url), 'utf8'));

describe('validering', () => {
  it('testbanken är giltig', () => {
    const { report } = validateDocument(bank);
    expect(report.errors).toEqual([]);
    expect(report.ok).toBe(true);
  });
  it('hittar facit som inte finns och fel delprov i provpass', () => {
    const bad = structuredClone(bank);
    bad.questions[0].correct = 'E';
    bad.questions[0].options = bad.questions[0].options.slice(0, 4);
    bad.questions[1].pass = 2;
    const { report } = validateDocument(bad);
    expect(report.ok).toBe(false);
    expect(report.errors.join('\n')).toMatch(/facit E finns inte/);
    expect(report.errors.join('\n')).toMatch(/ingår inte i provpass 2/);
  });
  it('OFFICIAL kräver officiellt facit och UHR-källa', () => {
    const bad = structuredClone(bank);
    bad.exam.provenance = 'OFFICIAL';
    const { report } = validateDocument(bad);
    expect(report.errors.join('\n')).toMatch(/OFFICIAL kräver officiellt facit/);
    expect(report.errors.join('\n')).toMatch(/UHR-källa/);
  });
});

describe('förberedelse', () => {
  it('ger stabila ID:n och innehållshash', () => {
    const { doc } = validateDocument(bank);
    const a = prepareDocument(doc!);
    const b = prepareDocument(doc!);
    expect(a.questions[0]!.id).toBe(b.questions[0]!.id);
    expect(a.questions[0]!.contentHash).toBe(b.questions[0]!.contentHash);
    expect(a.questions[0]!.correctOptionId).toBe(stableUuid(a.questions[0]!.id, 'option', bank.questions[0].correct));
    const changed = structuredClone(bank);
    changed.questions[0].stem = 'ändrad';
    const c = prepareDocument(validateDocument(changed).doc!);
    expect(c.questions[0]!.id).toBe(a.questions[0]!.id);
    expect(c.questions[0]!.contentHash).not.toBe(a.questions[0]!.contentHash);
  });
  it('SQL använder dollar-quoting', () => {
    const sql = toSql(prepareDocument(validateDocument(bank).doc!));
    expect(sql.startsWith('select public.import_exam_document($hpq$')).toBe(true);
  });
});

describe('PDF-heuristik', () => {
  const text = `ORD
1. frenetisk
A långsam
B ivrig, våldsam
C försiktig
D dyster
E likgiltig
2. lakonisk
A sorgsen
B kortfattad
och koncis
C ordrik
D slapp`;
  it('tolkar frågor och flaggar avvikande antal alternativ', () => {
    const qs = parseQuestions(text, 5);
    expect(qs).toHaveLength(2);
    expect(qs[0]!.stem).toBe('frenetisk');
    expect(qs[0]!.options).toHaveLength(5);
    expect(qs[1]!.options[1]!.text).toBe('kortfattad och koncis');
    expect(qs[1]!.warnings[0]).toMatch(/4 alternativ/);
  });
  it('tolkar facit och normtabell', () => {
    expect([...parseAnswerKey('1 B 2 D\n3. A').entries()]).toEqual([[1, 'B'], [2, 'D'], [3, 'A']]);
    expect(parseNormTable('0–21 0,00\n22 0,05\n23-24 0,10')).toEqual([
      { rawMin: 0, rawMax: 21, normed: 0 },
      { rawMin: 22, rawMax: 22, normed: 0.05 },
      { rawMin: 23, rawMax: 24, normed: 0.1 },
    ]);
    // UHR:s format från 2026: en decimal och kolumner med antal och andelar efter poängen
    expect(parseNormTable('Antal rätta svar\n0 - 17 0.0 1601 2.0 2.0\n18 - 19 0.1 1485 1.9 3.9\n76 - 80 2.0 959 1.2 100.0\n78 397 100.0')).toEqual([
      { rawMin: 0, rawMax: 17, normed: 0 },
      { rawMin: 18, rawMax: 19, normed: 0.1 },
      { rawMin: 76, rawMax: 80, normed: 2 },
    ]);
  });
});

describe('radbrytningar i verbala texter', () => {
  it('tar bort avstavning men behåller bindestreck som hör till ordet', async () => {
    const { joinLines } = await import('./verbal');
    expect(joinLines(['en lång mel-', 'lan rad'])).toBe('en lång mellan rad');
    expect(joinLines(['ett icke-', 'invasivt ingrepp'])).toBe('ett icke-invasivt ingrepp');
    expect(joinLines(['Mats Johannis-', 'son'])).toBe('Mats Johannisson');
    expect(joinLines(['till Sve-', 'rige.'])).toBe('till Sverige.');
    expect(joinLines(['fisk-', 'och kött'])).toBe('fisk- och kött');
    expect(joinLines(['EU-', 'vännerna'])).toBe('EU-vännerna');
  });
});
