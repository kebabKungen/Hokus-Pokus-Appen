# AI-integration

AI-lagret finns i `packages/ai` och är testat med en mock-leverantör. Två funktioner är inkopplade:

- **AI-förklaringar.** De slås på med serverns `ANTHROPIC_API_KEY` eller med en användares egen nyckel.
- **AI-övning.** Användaren lägger in sin egen Anthropic-nyckel och skapar egna övningsuppgifter när frågebanken tar slut. Se [Egen AI-nyckel och AI-övning](#egen-ai-nyckel-och-ai-övning).

Utan nyckel är AI avstängt, knapparna syns inte och appen fungerar fullt ut ändå.

## Grundregler
1. **Facit avgör alltid för riktiga uppgifter.** AI rättar aldrig officiella eller importerade uppgifter. En förklaring som anger ett annat rätt svar än facit förkastas (`contradicts_answer_key`). Undantaget är AI-övningen. Där har AI:n skrivit både uppgift och facit, uppgifterna märks tydligt och de hålls helt skilda från provbanken (se nedan).
2. **Nycklar bara på servern.** `ANTHROPIC_API_KEY` sätts som miljövariabel i Vercel och används från `/api`. Användarnas egna nycklar sparas krypterade på servern. Ingen nyckel läggs någonsin i mobilappen eller webbläsaren, och en sparad nyckel lämnas aldrig ut igen.
3. **Strukturerad utdata.** Varje uppgift har ett Zod-schema (`schemas.ts`), och svaret valideras innan det används.
4. **Versionerade promptar.** Promptarna har `id` och `version` (`prompts/index.ts`). Version ingår i cache-nyckeln, så en ändrad prompt ger nya svar.
5. **Kostnadskontroll.** Lagret har cache, budgettak, rate limit och kill-switch.

## Delar
| Fil | Ansvar |
|---|---|
| `provider.ts` | Gränssnittet `AIProvider`, `AIError`, prisuppgifter och kostnadsberäkning |
| `middleware.ts` | `AIClient`: retries med backoff, rate limit, budget (USD), kill-switch (`enabled`), loggning per anrop |
| `schemas.ts` | `explanationSchema`, `mistakeAnalysisSchema`, `studyPlanSchema`, `generatedBatchSchema`, `blindSolutionSchema` |
| `prompts/` | Versionerade promptar på svenska |
| `services.ts` | `ExplanationService` (förklaringar, cachade per fråga, version, valt alternativ och prompt), `QuestionGenerationService` (AI-övning med blind kontroll) och `AnalysisService` (felanalys, studieplan) |
| `adapters/anthropic.ts` | Claude-adapter (`@hpq/ai/anthropic`) med strukturerad utdata och modellreserv på serversidan |
| `adapters/mock.ts` | Deterministisk leverantör för tester |

## Slå på förklaringar
1. Skapa en API-nyckel i Claude Console (console.anthropic.com) och lägg den som `ANTHROPIC_API_KEY` i Vercels miljövariabler. Gör sedan en ny deploy.
2. Kontrollera att `https://<din-app>/api/health` svarar `{"ok":true,"ai":true}`.
3. Efter ett pass, öppna en fråga i **Genomgång** och tryck **✨ Förklara**.

Valfria variabler:
| Namn | Standard | Betydelse |
|---|---|---|
| `AI_MONTHLY_BUDGET_USD` | `5` | Taket för månadens kostnad (summeras ur `ai_evaluations`). Därefter visas bara redan cachade förklaringar. |
| `AI_MODEL` | `claude-opus-5-5` | Modell |
| `AI_ENABLED` | – | `false` stänger av AI utan att ta bort nyckeln |

### Så fungerar det
- Endpoint: `POST /api/sessions/:id/explain` med `{ "questionId": "…" }` (`packages/server/src/explain.ts`).
- En förklaring avslöjar rätt svar. Den lämnas därför bara ut för frågor du redan har svarat på, och i fullprov först efter inlämning (annars 409).
- Facit hämtas ur databasen och skickas med till modellen. Säger modellen ett annat rätt svar kastas förklaringen (502).
- Frågor med bild eller diagram förklaras inte (422), eftersom modellen bara får text. Tabeller skickas som text.
- Svaren cachas i `ai_evaluations` per fråga, version, valt alternativ och promptversion.
- Rate limit: 10 anrop per minut och serverinstans.

## Egen AI-nyckel och AI-övning
Användaren lägger in sin egen nyckel från Anthropic under **Inställningar → Egen AI-nyckel**. Därefter kan hen skapa uppgifter under **Träna → AI-övning**. Kostnaden dras från användarens eget Anthropic-konto, och serverns månadsbudget påverkas inte.

**Nyckeln**
- Servern kontrollerar nyckeln innan den sparas, med ett anrop som inte kostar några tokens (`models.list`).
- Nyckeln krypteras med AES-256-GCM (`packages/server/src/secrets.ts`) och sparas i `user_ai_keys`. Tabellen har RLS utan policies, så bara servern kommer åt den.
- Krypteringsnyckeln `USER_KEY_ENCRYPTION_SECRET` (32 slumpade byte, base64) finns bara i serverns miljö. Chiffertexten är bunden till användar-ID:t och kan inte flyttas till ett annat konto.
- API:t svarar bara om en nyckel finns och vilka dess fyra sista tecken är. Nyckeln finns varken i profilen eller i dataexporten.
- Nyckeln raderas när användaren tar bort den eller sitt konto.

**Uppgifterna**
- Endast delproven ORD, MEK, XYZ, KVA och NOG. LÄS, ELF och DTK kräver långa texter eller figurer och ingår inte.
- Högst 5 uppgifter per anrop och högst 3 anrop per minut och användare.
- Prompten `generate-questions` v1 beskriver delprovets format. Den innehåller inga riktiga provuppgifter och inga personuppgifter.
- Formen kontrolleras automatiskt: antal alternativ, unika alternativ, KVA/NOG-påståenden och lucka i MEK. I KVA och NOG skrivs de fasta alternativen alltid med provets ordalydelse.
- **Blind kontroll:** varje uppgift löses en gång till utan facit (`solve-question` v1). Uppgiften sparas bara om lösningen ger samma svar och inte bedöms som tvetydig.

**Hur uppgifterna sparas och hålls isär**
- Uppgifterna sparas med `provenance = AI_GENERATED` och `owner_user_id`. Facit får `source = ai_generated`, och förklaringen sparas i `answer_keys.notes`, så en förklaring kostar inget extra.
- De hålls helt skilda från banken:
  - de används bara i läget `ai_practice` och bara av den som skapat dem;
  - de förekommer aldrig i vanlig träning, provsimulering eller dagens utmaning;
  - de räknas inte in i statistik, poänguppskattning eller XP.
- Uppgifterna visas med märkningen "AI-genererad – kan innehålla fel". **Rapportera fel** tar bort uppgiften ur övningen och sparas i `ai_question_reports`.

**Slå på (server)**
1. Generera en hemlighet med `openssl rand -base64 32` och lägg den som `USER_KEY_ENCRYPTION_SECRET` i Vercel. Gör sedan en ny deploy.
2. Byt inte hemligheten i onödan. Redan sparade nycklar går då inte att läsa, och användarna måste spara dem på nytt.
3. Valfritt: `USER_AI_MODEL` väljer modell för användarnas nycklar. Standard är `claude-opus-5-5`.

### Senare
Byt rekommendationsmotorn via gränssnittet `RecommendationEngine` i `packages/core/src/recommendations.ts` om AI-baserade rekommendationer önskas. Den regelbaserade motorn är reserv. `AnalysisService` (felanalys och studieplan) är förberedd men inte inkopplad.

## Kostnad
Förklaringar cachas per fråga och val, inte per användare. Kostnaden växer därför med antalet frågor, inte med användningen. Med ett budgettak på några dollar i månaden räcker det gott för en person.
