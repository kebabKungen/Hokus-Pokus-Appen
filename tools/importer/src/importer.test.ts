import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { validateDocument } from './validate';
import { prepareDocument, toSql } from './prepare';
import { parseAnswerKey, parseNormDistribution, parseNormTable, parseQuestions } from './pdf';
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
    // Hösten 2016: lägsta poängen skrivs "0" utan decimaler
    expect(parseNormTable('       0 - 18                     0                    1215             2.2                  2.2\n     19 - 20                    0.1                    968              1.8                  4.0')).toEqual([
      { rawMin: 0, rawMax: 18, normed: 0 },
      { rawMin: 19, rawMax: 20, normed: 0.1 },
    ]);
  });
});

describe('fördelning i normeringstabell', () => {
  // Påhittade siffror i UHR:s layout (inget provmaterial).
  const table = [
    'Antal rätta svar   Normerad   Antal   Andel   Kumulativ',
    '      0 - 30         0.0       800     40.0     40.0',
    '     31 - 60         1.0     1 000     50.0     90.0',
    '     61 - 80         2.0       200     10.0    100.0',
    '                             2 000    100.0',
    'Medelvärde = 0.70',
    'Standardavvikelse = 0.64',
  ].join('\n');

  it('läser antal, andel, medelvärde, sd och summa (även med mellanslag som tusentalsavgränsare)', () => {
    expect(parseNormDistribution(table)).toEqual({
      rows: [
        { normed: 0, testTakers: 800, share: 40 },
        { normed: 1, testTakers: 1000, share: 50 },
        { normed: 2, testTakers: 200, share: 10 },
      ],
      mean: 0.7,
      sd: 0.64,
      testTakers: 2000,
    });
  });

  it('kastar fel när tabellen inte går ihop', () => {
    expect(() => parseNormDistribution(table.replace('1 000', '1 001'))).toThrow(/summerar/);
    expect(() => parseNormDistribution(table.replace('Medelvärde = 0.70', ''))).toThrow(/medelvärde/);
    expect(() => parseNormDistribution('0 - 18 0.0')).toThrow();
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

describe('verbala provpass', () => {
  const line = (page: number, y: number, text: string, col: 0 | 1 = 0) => ({ page, col, y, x0: 0, block: page * 100 + y, text });
  const options = (page: number, y: number) => ['A x', 'B y', 'C z', 'D w'].map((t, i) => line(page, y + 10 + i * 10, t));

  it('läser en LÄS-text som fortsätter på sidor utan sidhuvud', async () => {
    const { parseVerbal } = await import('./verbal');
    const lines = [
      line(1, 60, 'LÄS'),
      line(1, 100, 'Första texten'),
      line(1, 120, 'Brödtext ett.'),
      line(1, 300, 'Uppgifter'),
      line(1, 320, '11. Fråga elva?'),
      ...options(1, 320),
      line(2, 100, 'Andra texten'),
      line(2, 120, 'Brödtext två.'),
      line(3, 120, 'Mer text.'),
      line(3, 300, 'Uppgifter'),
      line(3, 320, '12. Fråga tolv?'),
      ...options(3, 320),
      line(4, 60, 'MEK'),
      line(4, 100, '13. En mening _____.'),
      ...options(4, 100),
    ];
    const { questions, passages } = parseVerbal(lines);
    expect(questions.map((q) => [q.number, q.section, q.passageKey])).toEqual([
      [11, 'LAS', 'las-1'],
      [12, 'LAS', 'las-2'],
      [13, 'MEK', undefined],
    ]);
    expect(passages.map((p) => p.title)).toEqual(['Första texten', 'Andra texten']);
    expect(passages[1]!.body).toBe('Brödtext två. Mer text.');
  });

  it('hoppar över BLANKSIDA efter LÄS', async () => {
    const { parseVerbal } = await import('./verbal');
    const lines = [
      line(1, 60, 'LÄS'),
      line(1, 100, 'Texten'),
      line(1, 300, 'Uppgifter'),
      line(1, 320, '11. Fråga?'),
      ...options(1, 320),
      line(2, 400, 'BLANKSIDA'),
    ];
    const { questions, review } = parseVerbal(lines);
    expect(questions).toHaveLength(1);
    expect(review.filter((r) => r.startsWith('OKÄND'))).toEqual([]);
  });

  it('håller ihop punkter med hängande indrag (hösten 2021)', async () => {
    const { parseVerbal } = await import('./verbal');
    const at = (y: number, x0: number, text: string) => ({ ...line(1, y, text), x0 });
    const lines = [
      line(1, 60, 'LÄS'),
      line(1, 100, 'Texten'),
      at(120, 0, 'Åtta kriterier:'),
      at(134, 18, '• Innovativitet: nya känneteck-'),
      at(148, 18, 'en i litteraturen.'),
      at(162, 18, '• Polyvalens: flertydigt.'),
      at(190, 0, 'Dessa tillämpas.'),
      line(1, 300, 'Uppgifter'),
      line(1, 320, '11. Fråga?'),
      ...options(1, 320),
    ];
    const { passages } = parseVerbal(lines);
    expect(passages[0]!.body.split('\n\n')).toEqual([
      'Åtta kriterier:',
      '• Innovativitet: nya kännetecken i litteraturen.',
      '• Polyvalens: flertydigt.',
      'Dessa tillämpas.',
    ]);
  });

  it('punkter utan hängande indrag och indraget stycke efter listan (våren 2017, hösten 2024)', async () => {
    const { parseVerbal } = await import('./verbal');
    const at = (y: number, x0: number, text: string) => ({ ...line(1, y, text), x0 });
    const lines = [
      line(1, 60, 'LÄS'),
      line(1, 100, 'Texten'),
      at(120, 0, 'Förklaringarna:'),
      at(134, 3.8, '• Ordet radie kommer av det latin-'),
      at(148, 0, 'ska ordet radius.'),
      at(162, 4.7, '• Ordet diameter är sam-'),
      at(176, 0, 'mansatt av diá och métron.'),
      at(190, 11, 'Så nu vet jag det.'),
      at(204, 0, 'Och mer.'),
      line(1, 300, 'Uppgifter'),
      line(1, 320, '11. Fråga?'),
      ...options(1, 320),
    ];
    const { passages } = parseVerbal(lines);
    expect(passages[0]!.body.split('\n\n')).toEqual([
      'Förklaringarna:',
      '• Ordet radie kommer av det latinska ordet radius.',
      '• Ordet diameter är sammansatt av diá och métron.',
      'Så nu vet jag det. Och mer.',
    ]);
  });
});

describe('UHR-facit', () => {
  it('läser alla provpass och markerar uppgifter med flera godkända svar', async () => {
    const { parseFacit } = await import('./uhr');
    const text = [
      ' Provpass 1 (= DYS 1)        Provpass 2 (= DYS 2)',
      ' Verbal del al               Kvantitativ del pv',
      '  32   C                     32   D',
      '  33   C, D                  33   C',
      '  34   A                     34   A',
    ].join('\n');
    const facit = parseFacit(text);
    expect(facit.get(1)!.get(33)).toEqual(['C', 'D']);
    expect(facit.get(2)!.get(33)).toBe('C');
    expect(facit.get(1)!.get(34)).toBe('A');
    expect(facit.get(2)!.size).toBe(3);
  });
});

describe('uppgiftsnummer i kvantitativa häften', () => {
  it('känner igen numret ensamt och i samma textbit som frågan', async () => {
    const { QUESTION_NUMBER } = await import('./questions');
    expect(QUESTION_NUMBER.exec('26.')?.[1]).toBe('26');
    expect(QUESTION_NUMBER.exec('26. Vilket är det positiva tvåsiffriga talet?')?.[1]).toBe('26');
    expect(QUESTION_NUMBER.test('2.5')).toBe(false);
    expect(QUESTION_NUMBER.test('26')).toBe(false);
    expect(QUESTION_NUMBER.test('123.')).toBe(false);
  });
});

describe('ord på en rad', () => {
  // Ord med vänster- och högerkant i punkter; `gap` är glappet till föregående ord.
  const row = (...parts: [string, number][]) => {
    let x = 0;
    return parts.map(([text, gap]) => {
      const x0 = x + gap;
      x = x0 + text.length * 5;
      return { x0, x1: x, text };
    });
  };

  it('skiljer delade ord från smala mellanslag', async () => {
    const { joinWords } = await import('./verbal');
    expect(joinWords(row(['f', 0], ['yllda', 0.52]))).toBe('fyllda');
    expect(joinWords(row(['s', 0], ['amma', 0.1]))).toBe('samma');
    expect(joinWords(row(['Fotografer', 0], ['och', 1.1], ['journalister', 1.1]))).toBe('Fotografer och journalister');
    expect(joinWords(row(['ltävlingen', 0], ['Tour', 0.6]))).toBe('ltävlingen Tour');
    expect(joinWords(row(['2', 0], ['000', 0.56]))).toBe('2 000');
    expect(joinWords(row(['(', 0], ['jämfört', 0.51]))).toBe('(jämfört');
    // ensamt mjukt bindestreck ovanpå "f" (vår 2026)
    expect(
      joinWords([
        { x0: 218.79, x1: 221.78, text: 'f' },
        { x0: 218.81, x1: 220.98, text: '\u00ad' },
        { x0: 221.94, x1: 276.5, text: 'örhärskande' },
        { x0: 278.09, x1: 304.47, text: 'teorin' },
      ]),
    ).toBe('f\u00adörhärskande teorin');
    // först eller sist på raden räknas glappet som vanligt (radskarvar i vår 2024 och vår 2026)
    expect(
      joinWords([
        { x0: 201.97, x1: 203.59, text: '\u00ad' },
        { x0: 207.53, x1: 238.4, text: 'ämmar' },
      ]),
    ).toBe('\u00ad ämmar');
    expect(
      joinWords([
        { x0: 241.66, x1: 268.83, text: 'lyssna' },
        { x0: 271.32, x1: 273.8, text: '\u00ad' },
      ]),
    ).toBe('lyssna \u00ad');
  });

  it('mellanslag efter skiljetecken men inte före', async () => {
    const { joinWords } = await import('./verbal');
    expect(joinWords(row(['för.', 0], ['Vi', 0.41]))).toBe('för. Vi');
    expect(joinWords(row(['rundgång”.', 0], ['Vad', 0.42]))).toBe('rundgång”. Vad');
    expect(joinWords(row(['_____', 0], [',', 0.29]))).toBe('_____,');
    expect(joinWords(row(['istäcke', 0], ['...', 0.56]))).toBe('istäcke...');
  });

  it('mjukt bindestreck i stället för mellanslag', async () => {
    const { joinWords } = await import('./verbal');
    expect(joinWords(row(['fräscha­tag.­Sen­flera­veckor­', 0]))).toBe('fräscha tag. Sen flera veckor');
    expect(joinWords(row(['pet­”sluttande­plan”?', 0]))).toBe('pet ”sluttande plan”?');
    // äkta mjuka bindestreck i en vanlig rad lämnas kvar
    expect(joinWords(row(['forsk­nings­projektet', 0], ['var', 1.6], ['att', 1.6]))).toBe('forsk­nings­projektet var att');
  });
});

describe('ordförklaringar i LÄS-texter', () => {
  it('känner igen förklaringar men inte löptext med likhetstecken', async () => {
    const { isGloss } = await import('./verbal');
    expect(isGloss('polletterat kolli = bagage inlämnat för transport')).toBe(true);
    expect(isGloss('l’ancien régime = ”den gamla regimen”')).toBe(true);
    expect(isGloss('KK-stiftelsen = Stiftelsen för kunskaps- och kompetensutveckling')).toBe(true);
    expect(isGloss('sekvens: hög = 53, låg = 19).')).toBe(false);
    expect(isGloss('100 = starkast tänkbara smärta.')).toBe(false);
    expect(isGloss('och att 2x + x = 3x. Tredje delen är modellering.')).toBe(false);
    expect(isGloss('(papegojfåglar = Psittaciformes). Eftersom')).toBe(false);
    expect(isGloss('”Självvalt livsslut” = självmord har alltid funnits')).toBe(false);
    expect(isGloss('olika temperaturer på en skala från 0 = ingen smärta till')).toBe(false);
  });
});

describe('sidmarkeringar på liggande sidor', () => {
  it('hittar vridna DTK och sidnummer vid kanten men inte axeltexter', async () => {
    const { edgeMarks } = await import('./questions');
    const item = (str: string, x: number, y: number, rot: number) => ({ str, x, y, h: 9, w: 20, rot });
    const marks = edgeMarks({
      width: 859,
      height: 612,
      items: [
        item('DTK', 822, 541, 270),
        item('– 17 –', 42, 293, 270),
        item('Antal per 100 000', 300, 300, 270),
        item('DTK', 400, 300, 270),
        item('Uppgifter', 108, 93, 0),
      ] as never,
    });
    expect(marks.map((m) => [m.str, m.x])).toEqual([
      ['DTK', 822],
      ['– 17 –', 42],
    ]);
  });
});

describe('innehållsyta på kvantitativa sidor', () => {
  it('räknar "PROVET ÄR SLUT" som sidfot även ovanför sidfotsmarginalen', async () => {
    const { contentRect } = await import('./questions');
    const item = (str: string, x: number, y: number) => ({ str, x, y, h: 9, w: 100, rot: 0 });
    const rect = contentRect({
      page: 23,
      width: 859,
      height: 612,
      rotation: 0,
      items: [item('40.', 81, 120), item('D 55 procent', 100, 300), item('PROVET Ä R SLUT. FINNS TID ÖVER,', 648, 559)] as never,
    });
    expect(rect.y1).toBe(559 - 9 - 3);
  });
});

describe('tryckerirader i verbala häften', () => {
  it('känner igen tidsstämpel och fortsättningsnotis men inte vanlig text', async () => {
    const { PRINT_STAMP, CONTINUE_NOTE } = await import('./verbal');
    expect(PRINT_STAMP.test('2017-01-18 08:49:20')).toBe(true);
    expect(PRINT_STAMP.test('E omständlig 2018-04-10 13:12:12')).toBe(false);
    expect(CONTINUE_NOTE.test('FORTSÄTT PÅ NÄSTA SIDA »')).toBe(true);
    expect(CONTINUE_NOTE.test('Fortsätt på nästa sida »')).toBe(true);
    expect(CONTINUE_NOTE.test('Fortsätt på nästa sida med uppgift 12.')).toBe(false);
  });
});

describe('DTK-alternativ som text', () => {
  it('tar bort slutnotisen och faller tillbaka till bild när texten är osäker', async () => {
    const { safeOptionTexts, unsafeOptionText } = await import('./uhr');
    const opts = (texts: string[]) => texts.map((text, i) => ({ label: 'ABCD'[i]!, text }));
    expect(safeOptionTexts(opts(['15 procent', '30 procent', '45 procent', '55 procent DTK PROVET ÄR SLUT. FINNS TID ÖVER, KONTROLLERA DINA SVAR.']))).toEqual(
      opts(['15 procent', '30 procent', '45 procent', '55 procent']),
    );
    expect(safeOptionTexts(opts(['1 500 km2', '2 000 km2', '2 700 km2', '3 500 km2'])))!.toEqual(opts(['1 500 km²', '2 000 km²', '2 700 km²', '3 500 km²']));
    // hösten 2015 uppgift 38: tabell med två kolumner, och nästa uppgift har följt med
    expect(safeOptionTexts(opts(['0 40 000', '50 000 70 000', '50 000 190 000 40 000 D 190 000 –23– 39. För vilket år', '1788']))).toBeNull();
    expect(unsafeOptionText('2007 2005')).toBe(true);
    expect(unsafeOptionText('2 100 000')).toBe(false);
    expect(unsafeOptionText('13 800')).toBe(false);
    expect(unsafeOptionText('1756')).toBe(false);
    expect(unsafeOptionText('Blacken och Granfjärden respektive Ekoln och Görväln')).toBe(false);
    expect(unsafeOptionText('Göteborgs-Tidningen')).toBe(false);
    expect(unsafeOptionText('x2 + 1')).toBe(true);
  });
});

describe('DTK-figurens rubrik', () => {
  it('hoppar över sidhuvud och sidnummer', async () => {
    const { figureTitle } = await import('./uhr');
    expect(figureTitle('      DELPROV DTK – DIAGRAM, TABELLER OCH KARTOR\n   Miljösanktionsavgifter\n')).toBe('Miljösanktionsavgifter');
    expect(figureTitle('DTK\n– 16 –\nDödsorsaker')).toBe('Dödsorsaker');
    expect(figureTitle('\n\n')).toBe('Underlag');
  });
});
