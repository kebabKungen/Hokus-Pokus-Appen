# HP Quest – Projektplan

> Status: **UTKAST – väntar på godkännande.** Ingen funktionalitet implementeras förrän planen är uttryckligen godkänd.
> Teknisk design: se [ARCHITECTURE.md](./ARCHITECTURE.md).
> **Användning: endast personligt bruk.** Appen byggs för en (1) användare och distribueras inte till andra. Se §1a för vad det ändrar.

---

## 1. Sammanfattning

HP Quest är en träningsplattform för högskoleprovet (iOS, Android, webb) som kombinerar autentiska provfrågor, ett ärligt och statistiskt underbyggt löpande HP-estimat och Duolingo-inspirerad gamification.

Planen bygger på tre bärande beslut:

1. **En delad domänkärna i TypeScript** (scoring, gamification, frågemotor) som körs identiskt i mobil, webb, Edge Functions och tester. Endast vy-lagret är plattformsspecifikt.
2. **Servern är sanningskällan.** Klienter skickar svar som händelser; Supabase rättar, delar ut XP, räknar streak och estimat. Det ger fusk-skydd och sömlös synk mellan enheter, offline inräknat.
3. **Autentiskt innehåll, hållet privat.** Officiella frågor används fullt ut i din privata instans men versioneras aldrig i det publika repot. HP-estimatet visas alltid med osäkerhet och tydlig märkning.

## 1a. Konsekvenser av personligt bruk

| Område | Ändring |
|---|---|
| Autentiska prov | UHR:s gamla prov, facit och normeringstabeller kan användas fullt ut i appen eftersom de inte sprids vidare (upphovsrättslagens bestämmelse om exemplar för privat bruk – inte juridisk rådgivning). Förutsättningar: innehållet läggs **aldrig** i det publika Git-repot, appen öppnas inte för andra användare, och provinnehåll ligger bakom inloggning. |
| Git-repot | Repot `kebabkungen/hokus-pokus-appen` är **publikt**. Koden kan ligga där, men provmaterial (PDF, importerad JSON, bilder) hålls utanför Git (`content/` i `.gitignore`) och laddas upp direkt till din privata Supabase-lagring. Rekommendation: gör repot privat. |
| Distribution | Ingen App Store/Google Play-lansering. Mobilen körs som EAS development/preview-build (Android-APK direkt, iOS via ad hoc eller TestFlight intern testning – kräver Apple Developer-konto, alternativt Expo Go under utveckling). Webben körs på Vercel bakom inloggning. |
| Inloggning | Ett konto räcker. E-post + Google i MVP; Apple-inloggning behövs inte (butikskravet gäller inte). Registrering stängs efter att ditt konto skapats. |
| Sociala funktioner | Vänner, utmaningar och topplistor har ingen motpart. Förslag: datamodellen behålls (billigt, framtidssäkert) men fas 2 skjuts upp på obestämd tid. Ersätts med tävling mot dig själv: personbästa, ”ghost”-utmaningar mot ditt tidigare resultat. |
| Drift & kostnad | Gratisnivåer räcker: Supabase Free, Vercel Hobby, EAS Free. Sentry gratisnivå valfri; PostHog utgår. AI i fas 3 blir billigt (en användare). |
| Säkerhet | Fortfarande RLS och server-side-rättning (skyddar data om nyckeln läcker, och håller koden redo för fler användare), men rate limiting och anti-fusk förenklas till grundnivå. |
| Gamification | XP, streak och nivåer behålls – de är motivation för dig. Anti-fuskregler förenklas; anti-gissningsregeln behålls eftersom den gör XP meningsfull. |

---

## 2. Rekommenderad teknikstack (kort)

Turborepo + pnpm · TypeScript strict · Expo + Expo Router + EAS (mobil) · Next.js App Router (webb) · Supabase (Postgres, Auth, Storage, Realtime, Edge Functions) · TanStack Query · Zustand · Zod · Tailwind/NativeWind med gemensamma tokens · Reanimated/Rive · Vitest, Playwright, pgTAP · Sentry (valfritt) · GitHub Actions, Vercel, EAS Build.

Motiveringar och alternativ: ARCHITECTURE.md §1 och §13.

---

## 3. MVP-avgränsning

### Ingår i MVP

| # | Funktion | Kommentar |
|---|---|---|
| 1 | Onboarding | Målpoäng, provdatum, dagligt mål, startnivå (valfritt diagnostiskt minitest) |
| 2 | Registrering/inloggning | E-post + lösenordsåterställning, Google. Apple valfritt (inget butikskrav vid personligt bruk) |
| 3 | Startsida | HP-estimat som hero, mål, framsteg, dagens mål, streak, XP/nivå, rekommendation, veckostatistik, ”Fortsätt” |
| 4 | Frågebank | Autentiska UHR-prov (privat bruk) + tydligt märkt TEST-data för utveckling |
| 5 | Alla åtta delprov | ORD, LÄS, MEK, ELF, XYZ, KVA, NOG, DTK – egen vy, statistik och historik per delprov |
| 6 | Snabbträning | 5/10/20 frågor, valfritt delprov, direkt feedback |
| 7 | Riktad träning | Välj områden; regelbaserad rekommendation av svaga delprov |
| 8 | Tidsbegränsad träning | Provtakt per delprov |
| 9 | Fullständiga prov | Korrekt struktur, tidsgränser, navigering, autosparning, sammanställning, officiell normering |
| 10 | Automatisk rättning | Server-side mot facit |
| 11 | HP-estimering | Modell v1 + officiell normering, med osäkerhet och tillförlitlighet |
| 12 | Statistik | Estimat över tid, verbal/kvant, per delprov, korrekthet, träningstid, rekord |
| 13 | XP + nivåer | Server-side, anti-gissning/anti-volym |
| 14 | Streaks | Kalender, milstolpar, freeze, lokala påminnelser |
| 15 | Achievements | ~15 st i första release |
| 16 | Profil & inställningar | Användarnamn, avatar, mål, provdatum, tema (ljust/mörkt), dataexport |
| 17 | Synk webb ↔ mobil | Inklusive offline-kö för svar |
| + | Dagens utmaning | Liten insats eftersom frågemotorn redan finns; jämförelse mot dina egna tidigare dagar |

### Ingår **inte** i MVP
Vänner, utmaningar, topplistor (fas 2, uppskjuten – se §1a) · AI-förklaringar/analys (fas 3) · realtidsmultiplayer, matchmaking, adaptiv träning (fas 4) · betalningar (utgår vid personligt bruk).

**Förberett i MVP men inaktivt:** sociala tabeller i datamodellen, `packages/ai` med interface och mock, `challenge`-läge i sessionsmodellen, vänaktivitets-yta på startsidan.

---

## 4. Utvecklingsfaser

Varje fas avslutas med: gröna tester i CI, demo på webb + iOS/Android-simulator/Expo Go, uppdaterad dokumentation och en rapport till dig innan nästa fas påbörjas.

### Fas 0 – Grund (≈1 vecka)
- Monorepo, tsconfig/eslint/prettier, Turborepo-pipelines, CI (lint, typecheck, test).
- Tomma appar (Expo + Next.js) som renderar en delad token-baserad komponent.
- Supabase-projekt lokalt (CLI) + dev/staging-miljö.
- README, DATABASE.md, SCORING.md, AI_INTEGRATION.md, ROADMAP.md, ADR-mapp.
- **Klart när:** `pnpm dev` startar båda apparna; CI grön.

### Fas 1 – Domänkärna & databas (≈2 veckor)
- `types`, `question-engine` (rättning, sessionsbyggare), `scoring` (normering + estimat v1), `gamification` (XP, nivåer, streak, achievements) – **testdrivet**, inklusive simuleringstester för scoring.
- Migrationer för innehålls-, tränings- och gamification-tabeller; RLS + pgTAP-tester.
- Märkt testdata (TEST) för alla åtta delprov.
- **Klart när:** domänpaketen har hög testtäckning; RLS-tester visar att facit inte kan läsas och att XP inte kan skrivas av klienter.

### Fas 2a – Importmotor (≈1–2 veckor, parallellt med fas 3)
- `tools/importer`: kanoniskt JSON-schema, PDF-extractor, parsers per delprov, validator, loader, valideringsrapport.
- Admin-granskningsvy (enkel, webb, endast admin-roll).
- Import av normeringstabeller.
- **Klart när:** ett historiskt prov kan importeras end-to-end till status IMPORTED i en *intern* miljö, och normtabellen ger korrekta resultat i golden-tester. (Publicering kräver rättighetsbeslut, se risk R1.)

### Fas 3 – Konto, onboarding & träning (≈3 veckor)
- Auth (e-post, Google, Apple), onboarding, profil.
- Edge Functions `submit-answers`, `finish-session`.
- Snabbträning, riktad, tidsbegränsad, frågevy (alla frågetyper inkl. passager, bilder, tabeller), resultatvy.
- Offline-outbox och synk.
- **Klart när:** en användare kan registrera sig på mobilen, träna offline, synka och fortsätta på webben med samma XP, streak och historik (integrationstest).

### Fas 4 – Startsida, statistik & motivation (≈2 veckor)
- Startsida med HP-estimat, statistikvy och progressionsvy, rekommendationsmotor (regelbaserad), achievements-UI, streak-kalender, påminnelser, dagens utmaning.
- Light/dark mode, maskotanimationer, belöningsflöden.

### Fas 5 – Fullständiga prov (≈1–2 veckor)
- Provläge med provpass, tidsgränser, navigering, paus där tillåtet, autosparning, enhetsövertagande, officiell normering och sammanställning.

### Fas 6 – MVP-härdning & driftsättning (≈1 vecka)
- Playwright-flöden, prestanda (stor frågebank), säkerhetsgenomgång, EAS-builds för din telefon, privat produktionsmiljö på Vercel + Supabase, backup av din träningsdata.

**MVP total: ≈ 10–12 veckor** för ett litet team (uppskattning; personligt bruk tar bort butikslansering, rättighetsarbete och en del säkerhetsarbete).

### Efter MVP
- **Fas 2 (produkt, uppskjuten):** vänner, utmaningar, topplistor – byggs bara om appen någon gång öppnas för fler. Datamodellen finns redan.
- **Fas 3 (produkt):** AI-förklaringar (cachade), steg-för-steg-lösningar, misstagsanalys, studieplaner, IRT-kalibrering när data räcker.
- **Fas 4 (produkt):** realtidsdueller, matchmaking, adaptiv träning (CAT med kalibrerade parametrar).

Detaljerad tidslinje hamnar i ROADMAP.md.

---

## 5. Riskanalys

Sannolikhet (S) och konsekvens (K): L/M/H.

| # | Risk | S | K | Åtgärd |
|---|---|---|---|---|
| R1 | **Rättigheter till autentiska prov.** Vid personligt bruk sjunker risken kraftigt. Kvarstående risk: att provmaterial av misstag hamnar i det publika repot eller blir åtkomligt för andra. | L | M | `content/` i `.gitignore`, CI-kontroll som stoppar commits av PDF/provdata, material endast i privat Supabase Storage bakom RLS, registrering stängd. Om appen någon gång ska delas: licens från UHR och juristgranskning krävs först – `rights_status` i datamodellen finns för detta. |
| R2 | **HP-estimatets tillförlitlighet.** Utan kalibrerade frågeparametrar och utan länkning till riktiga resultat kan estimatet vara systematiskt fel. Träningsfrågor är inte slumpmässigt urval av provet; motivation och tidspress skiljer sig från riktiga provet. | H | H | Intervall + tillförlitlighetsetikett, ”inte officiellt”-märkning, minsta datamängd innan siffra visas, simuleringstester, versionerade modeller. Samla in frivilliga faktiska HP-resultat från användare för validering (med samtycke). IRT först när data räcker. |
| R3 | **Synkronisering.** Dubbletter, förlorade svar, streak-fusk via enhetsklocka, samtidiga provsessioner. | M | H | Append-only händelser med idempotensnycklar, server-räknade aggregat, klampade tidsstämplar, sessionsversionering och explicit övertagande. Integrationstester för offline-scenarion. |
| R4 | **Databasstruktur.** Fel modell blir dyr att ändra senare (frågeversioner, passager som delas mellan frågor, provformat som ändras). | M | M | Versionerade frågor, separat `passages`, provformat som data, migrationsdisciplin, pgTAP. Aggregat är alltid återskapbara från händelser. |
| R5 | **AI-kostnader.** Per-användare-förklaringar kan bli dyra vid volym. | M | M | Delad cache per (fråga, alternativ), förgenerering i batch, kvoter, budgettak med kill-switch, billigare modell för enkla uppgifter, kostnadsloggning i `ai_evaluations`. |
| R6 | **AI-korrekthet.** Felaktiga förklaringar (särskilt matematik) skadar förtroendet. | M | H | Facit som indata, validator som förkastar motsägelser, användarrapportering, mänsklig granskning av förgenererade förklaringar för OFFICIAL-frågor. |
| R7 | **Skalbarhet vid multiplayer.** Ej aktuell vid personligt bruk; gäller bara om appen öppnas för fler. | L | L | Asynkrona utmaningar först; Broadcast i stället för databasändringar; resultat alltid via servern; möjlighet att flytta rumslogik till dedikerad tjänst. |
| R8 | **PDF-import.** Layout varierar mellan år; OCR/text-extraktion felar på diagram och formler. | H | M | Manuell granskning obligatorisk, valideringsrapport, strukturerad JSON som mellanformat, möjlighet till helt manuell inmatning. |
| R9 | **Tvåplattforms-UI.** Dubbelarbete med Next.js + Expo. | M | M | Logik i delade hooks, tokens delade, tunt vy-lager. ADR-003 omprövas efter fas 3. |
| R10 | **Installation på iPhone utan App Store.** Ad hoc/TestFlight kräver Apple Developer-konto (avgift); Expo Go räcker inte för alla native-moduler. | M | L | Android-APK eller webben (fungerar som hemskärmsapp på iPhone) som fallback; Apple-konto bara om du vill ha native iOS. |
| R11 | **Dataförlust.** Din träningshistorik är det enda som inte kan återskapas. | L | M | Supabase Free har ingen point-in-time-backup → schemalagd export (pg_dump/JSON) till privat lagring. EU-region. |
| R12 | **Provformatet ändras** (t.ex. digitalisering, nya tider/antal uppgifter). | M | M | Provformat lagras som versionerad konfiguration, inte kod. |
| R13 | **Varumärke/design.** För lik Duolingo. | L | M | Egen palett, egen maskot, egna komponenter; designgranskning mot detta. |

---

## 6. Tekniska beroenden (uppskattning)

**Tjänster (gratisnivåer räcker):** Supabase Free (EU-region) · Vercel Hobby · Expo EAS Free · Sentry (valfritt) · Apple Developer Program endast om native iOS-build önskas · fas 3: Anthropic och/eller OpenAI API (låg kostnad för en användare). Utgår: Google Play Console, PostHog, egen domän och e-postleverantör (Supabase inbyggda mail räcker).

**Huvudsakliga npm-paket:** `turbo`, `typescript`, `expo`, `expo-router`, `react-native-reanimated`, `nativewind`, `expo-sqlite`, `expo-notifications`, `expo-apple-authentication`, `expo-secure-store`, `next`, `tailwindcss`, `@supabase/supabase-js`, `@supabase/ssr`, `@tanstack/react-query`, `zustand`, `zod`, `victory-native`, `recharts`, `@rive-app/react-native` / `@rive-app/react-canvas`, `idb`, `date-fns-tz`, `vitest`, `@playwright/test`, `pdfjs-dist` (importer), `@sentry/react-native`, `@sentry/nextjs`.

**Utvecklingsverktyg:** Supabase CLI, Docker (lokal Supabase), pgTAP, EAS CLI, Maestro.

**Innehåll:** UHR:s gamla prov, facit och normeringstabeller (med rättighetsbeslut), samt kapacitet att producera ORIGINAL-frågor.

---

## 7. Kvalitetsrutiner

- Testdriven utveckling av domänpaket; mål ≥ 90 % täckning i `scoring`, `gamification`, `question-engine`.
- pgTAP för schema, constraints och RLS (positiva och negativa fall).
- Integrationstester för: registrering → träning → synk → fortsätt på annan enhet; offline → online; helt prov → officiell normering.
- CI-grindar: lint, typecheck, test, migrations-dryrun, bundle-scan efter hemligheter.
- Testdata märks alltid `provenance = 'TEST'` och laddas bara i dev/staging.
- Dokumentation uppdateras i samma PR som arkitekturändringen.

---

## 8. Öppna frågor till dig

1. **Repot är publikt.** Vill du göra det privat? (Koden får ligga publikt, men provmaterial hålls utanför Git oavsett.)
2. **Sociala funktioner:** Okej att skjuta upp vänner/utmaningar/topplistor och ersätta dem med tävling mot dig själv (personbästa, ghost-utmaningar)?
3. **Plattform:** Vilken telefon har du – iPhone eller Android? Det avgör om vi behöver Apple Developer-konto eller om APK/webb räcker.
4. **Prov att importera:** Vilka provtillfällen vill du börja med? (Förslag: de 4–6 senaste, eftersom de motsvarar nuvarande format bäst.)
5. **Varumärke:** Godkänner du förslaget till palett (indigo/lila + gul/orange) och maskoten ”Pokus”?
6. **Supabase-konto:** Ska jag sätta upp lokalt med Supabase CLI tills du skapar ett projekt?

---

## 9. Nästa steg efter godkännande

1. Fas 0 enligt ovan.
2. Rapport med vad som är klart, hur det verifierats och eventuella avvikelser från planen.
3. Invänta klartecken innan fas 1.
