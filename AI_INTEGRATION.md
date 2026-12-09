# AI-integration

AI-lagret finns i `packages/ai` och är testat med en mock-leverantör. **AI-förklaringar är inkopplade** och slås på genom att sätta `ANTHROPIC_API_KEY` på servern. Utan nyckel är AI avstängt, knappen syns inte och appen fungerar fullt ut ändå.

## Grundregler
1. **Facit avgör alltid.** AI rättar aldrig. En förklaring som anger ett annat rätt svar än facit förkastas (`contradicts_answer_key`).
2. **Nycklar bara på servern.** `ANTHROPIC_API_KEY` sätts som miljövariabel i Vercel och används från `/api`. Den läggs aldrig i mobilappen eller webbläsaren.
3. **Strukturerad utdata.** Varje uppgift har ett Zod-schema (`schemas.ts`), och svaret valideras innan det används.
4. **Versionerade promptar.** Promptarna har `id` och `version` (`prompts/index.ts`). Version ingår i cache-nyckeln, så en ändrad prompt ger nya svar.
5. **Kostnadskontroll.** Lagret har cache, budgettak, rate limit och kill-switch.

## Delar
| Fil | Ansvar |
|---|---|
| `provider.ts` | Gränssnittet `AIProvider`, `AIError`, prisuppgifter och kostnadsberäkning |
| `middleware.ts` | `AIClient`: retries med backoff, rate limit, budget (USD), kill-switch (`enabled`), loggning per anrop |
| `schemas.ts` | `explanationSchema`, `mistakeAnalysisSchema`, `studyPlanSchema` |
| `prompts/` | Versionerade promptar på svenska |
| `services.ts` | `ExplanationService` (förklaringar, cachade per fråga, version, valt alternativ och prompt) och `AnalysisService` (felanalys, studieplan) |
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

### Senare
Byt rekommendationsmotorn via gränssnittet `RecommendationEngine` i `packages/core/src/recommendations.ts` om AI-baserade rekommendationer önskas. Den regelbaserade motorn är reserv. `AnalysisService` (felanalys och studieplan) är förberedd men inte inkopplad.

## Kostnad
Förklaringar cachas per fråga och val, inte per användare. Kostnaden växer därför med antalet frågor, inte med användningen. Med ett budgettak på några dollar i månaden räcker det gott för en person.
