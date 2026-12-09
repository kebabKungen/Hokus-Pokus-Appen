# AI-integration

AI-lagret finns i `packages/ai` och är testat med en mock-leverantör. Det är **inte aktiverat** i appen än, och appen fungerar fullt ut utan det. Lagret är byggt för att kopplas in i fas 3 utan att resten av koden behöver ändras.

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

## Aktivera förklaringar (fas 3)
1. Lägg `ANTHROPIC_API_KEY` i Vercels miljövariabler.
2. Lägg till en route i `packages/server/src/router.ts`, till exempel `POST /questions/:id/explain`. Routen ska:
   - hämta frågan, facit och användarens svar på servern,
   - anropa `ExplanationService.explain(...)` via ett `AIClient` med `budgetUsd` och `rateLimitPerMinute`,
   - cacha i tabellen `ai_evaluations`, som redan finns.
3. Visa en knapp **Förklara** i genomgången på resultatsidan (`apps/web/app/pass/[id]/resultat`, `apps/mobile/app/resultat/[id].tsx`).
4. Byt rekommendationsmotorn via gränssnittet `RecommendationEngine` i `packages/core/src/recommendations.ts` om AI-baserade rekommendationer önskas. Den regelbaserade motorn är reserv.

## Kostnad
Förklaringar cachas per fråga och val, inte per användare. Kostnaden växer därför med antalet frågor, inte med användningen. Med ett budgettak på några dollar i månaden räcker det gott för en person.
