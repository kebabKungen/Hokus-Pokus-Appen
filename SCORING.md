# HP-estimat och normering

Koden finns i `packages/scoring`, med tester i `estimate.test.ts` och `norms.test.ts`. Parametrarna ligger i `config.ts` (`SCORING_MODEL_V1`, version `hp-estimate-v1.0`).

Appen räknar på **två sätt**, och de blandas aldrig ihop:

## A. Officiellt resultat (helt autentiskt prov)
1. Ett helt prov där provet och alla frågor är `OFFICIAL`. Obesvarade uppgifter räknas som fel.
2. Råpoäng räknas per del: verbal (ORD, LÄS, MEK, ELF) och kvantitativ (XYZ, KVA, NOG, DTK).
3. Råpoängen slås upp i provtillfällets officiella normeringstabell (`exam_norms`).
4. Totalen är medelvärdet av delarna, avrundat till närmaste 0,05.
5. Utan officiell tabell visas bara råpoäng, aldrig en gissad normering.

## B. Löpande estimat
Estimatet räknas om på servern efter varje avslutat pass och sparas i `score_estimates` med modellversion och `inputs_hash`.

1. **Svarsmodell (3PL med känd gissning).** `P(rätt) = c + (1 − c)·σ(a(θ − b))`. Här är `c = 1/antal alternativ`, alltså 1/5 för ORD och 1/4 för övriga delprov. `c` är känt från provdesignen och skattas inte.
2. **Okänd svårighet.** Frågor utan kalibrering får `b ~ N(0,3; 1)`. Osäkerheten hanteras med en *effektiv lutning* `a / √(1 + (π/√3·σ_b)²)`, en standardapproximation. Den gör att okalibrerade frågor ger svagare evidens. Egenbedömd svårighet används **aldrig** som parameter.
3. **Hierarki.** Förmågan per del θ_del har prior N(0, 1). Varje delprov är θ_s ~ N(θ_del, τ = 0,5). Delprov med få svar lånar därför styrka från resten av delen (shrinkage). Fem rätt av fem ger alltså inte 2,00.
4. **Viktning.**
   - Nyare svar väger mer (halveringstid 45 dagar, minst 0,1).
   - Svar snabbare än 4 s väger 0,3.
   - Svar från hela prov väger 1,2.
5. **Rutnät.** Posteriorerna räknas exakt på ett rutnät, θ ∈ [−4, 4] med steg 0,05.
6. **Från förmåga till HP.** 2 000 Monte Carlo-dragningar, med deterministiskt seed:
   - θ dras per delprov.
   - Förväntad råpoäng räknas på ett referensprov med provformatets antal uppgifter per delprov (`packages/types/exam-format.ts`).
   - Råpoängen normeras med en slumpvis vald importerad officiell tabell per dragning, så att variationen mellan provtillfällen ingår i osäkerheten. Finns inga officiella tabeller, används en **provisorisk** tabell som märks i UI:t och ger extra osäkerhet (sd 0,08).
7. **Resultat.** Medianen avrundad till 0,05 och ett 80 %-intervall (10:e–90:e percentilen) per del och totalt.
8. **Täckning och säkerhet.**
   - Täckningen är den andel av provets uppgifter vars delprov har data, mättad vid 12 svar per delprov.
   - Säkerheten är *Hög* vid intervallbredd ≤ 0,30, täckning ≥ 85 % och minst 300 svar.
   - Säkerheten är *Måttlig* vid ≤ 0,50, ≥ 50 % och minst 80 svar.
   - Annars är den *Begränsad*.
   - Med provisorisk normering är säkerheten högst *Måttlig*.
9. **Minsta data.** Under 20 svar visas ingen siffra, bara ”svara på X frågor till”.

**Personbästa** markeras när ett tillräckligt säkert estimat (median) överträffar alla tidigare.

## Kalibrering (förberedd)
`calibration.ts` skattar empirisk svårighet `b` ur andel rätt med gissningskorrektion. Det kräver minst 50 svar per fråga. Resultatet lagras i `item_statistics.b/b_sd/a` och används automatiskt av estimatet. Ett schemalagt jobb som kör kalibreringen finns i ROADMAP. Med en enda användare blir kalibreringen långsam, och de officiella normtabellerna är därför den viktigaste förankringen.

## Ändra modellen
Skapa en ny `ScoringModelConfig` med ny `version` och peka `CURRENT_SCORING_MODEL` på den. Gamla estimat ligger kvar med sin version, och nästa omräkning sparar ett nytt estimat eftersom versionen skiljer sig.

## Tester
Testerna täcker:
- monotonicitet (fler rätt ger högre estimat)
- shrinkage vid få svar
- gränsfallen 0 och alla rätt
- determinism med seed
- recency
- att gissningsnivå ger ett lågt estimat
- normtabellsvalidering och tabellslagning
- avrundningsregler
