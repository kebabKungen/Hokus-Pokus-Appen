# Importverktyg

Gör prov från UHR (PDF) eller egna frågor till importdokument i formatet `hpq-exam-import@1` och läser in dem i Supabase.

> Lägg allt material i `content/` i repots rot. Mappen ignoreras av Git, och `pnpm check:content` stoppar PDF:er och provfiler från att committas.

## Kommandon
Kör kommandona från repots rot:

| Kommando | Vad det gör |
|---|---|
| `pnpm run import pdf-text fil.pdf` | Skriver ut PDF:ens text sida för sida, för att se hur den ser ut |
| `pnpm run import pdf-draft fil.pdf --section XYZ --pass 2 [--key facit.pdf] [--out utkast.json]` | Gör ett **utkast** av frågorna i ett delprov |
| `pnpm run import norms normering.pdf` | Tolkar en normeringstabell till JSON |
| `pnpm run import pdf-page fil.pdf --page 7 --out sida7.png` | Renderar en sida med rutnät i procent, för att hitta figurer |
| `pnpm run import pdf-crop fil.pdf --page 7 --box 10,35,80,30 --out media/xyz-12.png` | Beskär en figur till PNG. Rutan är `x,y,bredd,höjd` i procent av sidan, räknat från övre vänstra hörnet. Vita kanter trimmas bort (`--no-trim` stänger av). |
| `pnpm run import validate prov.json` | Validerar ett importdokument och skriver en rapport |
| `pnpm run import import prov.json [--media mapp]` | Importerar till databasen. Kräver `SUPABASE_URL` och `SUPABASE_SERVICE_ROLE_KEY`. |
| `pnpm run import sql prov.json --out fil.sql` | Skriver SQL i stället, till exempel för SQL Editor |

## Arbetsgång för ett provtillfälle
1. Ladda ner provhäftena (provpass), facit och normeringstabellen från studera.nu till `content/2024-host/`.
2. Kör `pdf-draft` för varje delprov. Ange provpass och delprov.
3. **Granska varje fråga mot originalet:** stam, alternativ och facit. Rätta radbrytningar och specialtecken (bråk, potenser, rottecken).
4. Passager (LÄS, ELF, DTK) läggs i `passages` och kopplas med `passageKey`.
5. Figurer, diagram och kartor beskärs till PNG med `pdf-page` och `pdf-crop` och läggs i en mediamapp. Beskärningen kräver `pdftoppm` (paketet poppler-utils). De refereras med relativ sökväg i `media`, med en **beskrivande `alt`-text**. Enkla tabeller skrivs hellre som `table` (strukturerad data), vilket ger bättre tillgänglighet.
6. Sätt ihop allt till en fil enligt exemplet nedan. Normtabellen läggs i `norms`.
7. Kör `validate`, sedan `import`.

## Minimalt exempel
```json
{
  "format": "hpq-exam-import@1",
  "source": { "kind": "uhr_pdf", "title": "Högskoleprovet hösten 2024", "url": "https://www.studera.nu/hogskoleprov/", "retrievedAt": "2026-12-09" },
  "exam": { "code": "HP-2024-HOST", "label": "Hösten 2024", "year": 2024, "term": "host", "provenance": "OFFICIAL", "rightsStatus": "personal_use" },
  "passes": [ { "pass": 2, "part": "quant", "sections": ["XYZ", "KVA", "NOG", "DTK"], "minutes": 55 } ],
  "questions": [
    {
      "key": "p2-1", "section": "XYZ", "pass": 2, "number": 1,
      "stem": "Vad är x om 2x + 3 = 11?",
      "options": [ { "label": "A", "text": "3" }, { "label": "B", "text": "4" }, { "label": "C", "text": "5" }, { "label": "D", "text": "7" } ],
      "correct": "B", "keySource": "official_key"
    }
  ],
  "norms": null
}
```

`norms` fylls i med utdata från `pnpm run import norms`. Den har formen `{ "verbal": [{ "rawMin", "rawMax", "normed" }, …], "quant": [...] }` och ska täcka hela råpoängsskalan. Hela schemat finns i `src/schema.ts`. Ett fullständigt exempel med alla delprov, passager och tabeller finns i `supabase/seed/test-bank.json` (testdata).

## Regler som valideringen upprätthåller
- `OFFICIAL` kräver ett prov, en UHR-källa (`source.kind` `uhr_pdf` eller `uhr_web`) och officiellt facit (`keySource: official_key`). Använd annars `IMPORTED` tills frågan är verifierad.
- Alternativen ska vara A, B, C … i ordning. Ett ovanligt antal för delprovet (5 för ORD, 4 för övriga) ger en varning.
- Antal uppgifter per delprov jämförs med provformatet (varning).
- Unika nycklar och nummer per provpass. Facit måste peka på ett befintligt alternativ.
- Normtabeller måste täcka hela råpoängsskalan utan luckor och vara monotona.

## Ominportering och versioner
Frågornas ID härleds stabilt från provkod och nyckel. En ändrad fråga, det vill säga ändrat innehållshash, får en ny `version`, och gamla svar behåller sin version och sitt facit. Samma fil kan importeras flera gånger utan dubbletter.
