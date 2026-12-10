# HP Quest – Arkitektur

> Status: **UTKAST – väntar på godkännande.** Ingen funktionalitet är implementerad.
> **Användning: endast personligt bruk** (en användare, ingen distribution). Flerkontoarkitekturen behålls eftersom den är billig och håller dörren öppen.
> Arbetsnamn: *HP Quest*. Namn, färger, maskot och texter samlas i `packages/brand` så att identiteten kan bytas utan kodändringar i övrigt.

Det här dokumentet beskriver *hur* systemet är byggt. *Vad* som byggs och i vilken ordning finns i [PLAN.md](./PLAN.md).

---

## 1. Teknikstack (rekommendation)

| Lager | Val | Motivering |
|---|---|---|
| Monorepo | **Turborepo + pnpm workspaces** | Två appar delar 7–8 paket. Turborepo ger cachade builds/tester och tydliga beroendegränser. pnpm hanterar React Native-beroenden bra med `node-linker=hoisted`. |
| Språk | **TypeScript (strict)** överallt | Samma typer från databas till UI. |
| Mobil | **Expo (senaste SDK) + Expo Router + EAS Build** | Filbaserad routing som liknar Next.js, OTA-uppdateringar, enkel publicering till App Store/Google Play. |
| Webb | **Next.js (App Router)** | SSR för landningssidor/SEO, Server Actions/Route Handlers för serverlogik, bra på dator och mobilwebb. |
| Styling | **Tailwind (webb) + NativeWind (mobil)** med gemensam preset från `packages/ui/tokens` | Ett designtokensystem, två renderare. Se ADR-003. |
| Animation | Reanimated + Moti (mobil), Framer Motion (webb), Lottie/Rive för maskot & belöningar | Mjuka, prestandavänliga animationer. |
| Server-state | **TanStack Query** | Cache, retries, offline-paus – fungerar identiskt på båda plattformarna. |
| Klient-state | Zustand | Litet, plattformsoberoende. |
| Validering | **Zod** | Gemensamma scheman för API, import, AI-svar och formulär. |
| Grafer | Victory Native (mobil) / Recharts eller visx (webb) bakom gemensamt dataformat | Grafdata räknas fram i `packages/core`, bara renderingen skiljer sig. |
| Backend | **Supabase**: Postgres, Auth, Storage, Realtime, Edge Functions (Deno) | Ett hanterat paket med RLS. Kritiska beräkningar i Postgres-funktioner/Edge Functions. |
| Offline-lagring | expo-sqlite (mobil), IndexedDB via `idb` (webb) bakom gemensamt `LocalStore`-interface | Se §9. |
| Tester | Vitest (paket), Jest + RNTL (mobil), Playwright (webb E2E), pgTAP (databas/RLS), Maestro (mobil E2E, senare) | |
| Observability | Sentry gratisnivå (valfritt) | Produktanalys behövs inte vid personligt bruk. |
| CI/CD | GitHub Actions + EAS Build/Submit + Vercel (webb) + Supabase CLI-migrationer | |

**Versioner** låses i lockfilen när arbetet startar (senaste stabila Expo SDK, Next.js och Supabase CLI vid den tidpunkten).

---

## 2. Systemöversikt

```
┌───────────────┐   ┌───────────────┐
│  apps/mobile  │   │   apps/web    │      UI-lager (plattformsspecifikt)
│ Expo / RN     │   │  Next.js      │
└──────┬────────┘   └──────┬────────┘
       │  använder samma paket  │
┌──────▼──────────────────────▼──────────────────────────────────────┐
│ packages/core          use-cases, hooks, repositories (interface)   │
│ packages/question-engine  rättning, sessioner, urval av frågor       │
│ packages/scoring       HP-estimat, normering (ren TS, deterministisk)│
│ packages/gamification  XP-regler, nivåer, streaks, achievements      │
│ packages/ai            provider-interface, prompts, scheman, mock    │
│ packages/database      Supabase-klient, genererade typer, queries    │
│ packages/types         domäntyper + Zod-scheman                      │
│ packages/ui            designtokens, ikoner, delade primitives       │
│ packages/brand         namn, färger, maskot-assets, copy             │
└──────┬─────────────────────────────────────────────────────────────┘
       │ HTTPS (PostgREST, RPC, Edge Functions), Realtime (WS)
┌──────▼─────────────────────────────────────────────────────────────┐
│ Supabase                                                            │
│  Auth (e-post, Google, Apple)   Storage (frågemedia, avatarer)      │
│  Postgres + RLS                  Edge Functions:                    │
│   • tabeller, vyer, RPC            submit-answers  (rätta + XP)     │
│   • triggers för audit             finish-session  (estimat, ach.)  │
│   • pg_cron (daglig utmaning,      ai-explain      (fas 3)          │
│     topplistor, streak-reset)      import-exam     (admin)          │
└────────────────────────────────────────────────────────────────────┘
       │
┌──────▼──────────────┐   ┌──────────────────────────┐
│ tools/importer (CLI)│   │ AI-leverantörer (fas 3)  │
│ PDF → JSON → DB     │   │ Claude / OpenAI via      │
└─────────────────────┘   │ server-side adapter      │
                          └──────────────────────────┘
```

### Grundprinciper

1. **Ren affärslogik.** `scoring`, `gamification`, `question-engine` är rena TypeScript-funktioner utan React, Supabase eller nätverk. De körs i klient (för omedelbar feedback/optimistisk UI), i Edge Functions (auktoritativt) och i tester – **samma kod överallt**.
2. **Servern är sanningskällan.** Klienten skickar *händelser* (”jag svarade B på fråga X efter 41 s”). Servern rättar, ger XP, uppdaterar streak och estimat. Klienten får aldrig skriva till `xp_transactions`, `score_estimates`, `streaks` eller `user_achievements`.
3. **Append-only för historik.** Svar, XP-transaktioner och estimat skrivs som nya rader, aldrig över. Allt kan räknas om med en ny modellversion utan att gamla resultat försvinner.
4. **Proveniens överallt.** Varje fråga vet varifrån den kommer, vilken status den har (`OFFICIAL`/`ORIGINAL`/`IMPORTED`/`TEST`/`AI_GENERATED`) och om den får distribueras.

---

## 3. Mappstruktur

```
hp-quest/
├─ apps/
│  ├─ mobile/                 Expo Router-app
│  │  ├─ app/                 (auth)/, (onboarding)/, (tabs)/home, train, stats, social, profile
│  │  ├─ components/          native-specifika vyer
│  │  └─ lib/                 local-store (SQLite), notifications, haptics
│  └─ web/                    Next.js App Router
│     ├─ app/                 (marketing)/, (auth)/, (app)/home, train, stats, profile
│     ├─ components/
│     └─ lib/                 local-store (IndexedDB), server actions
├─ packages/
│  ├─ types/                  domäntyper, Zod-scheman, enums (Section, Provenance…)
│  ├─ core/                   use-cases, repository-interfaces, sync-motor, recommendations
│  ├─ database/               supabase-klient, genererade DB-typer, query-funktioner
│  ├─ question-engine/        grading, session builder, question selection, timers
│  ├─ scoring/                estimat-modell, normering, reliability, versionering
│  ├─ gamification/           xp-regler, levels, streaks, achievements-definitioner
│  ├─ ai/                     provider-interface, adapters, prompts, scheman, mock
│  ├─ ui/                     tokens (färg, typografi, radier, spacing, motion), ikoner
│  ├─ brand/                  appnamn, palett, maskot-assets, copy-strängar (sv)
│  └─ config/                 delad eslint, tsconfig, tailwind-preset
├─ supabase/
│  ├─ migrations/             numrerade SQL-migrationer
│  ├─ functions/              Edge Functions (importerar packages/* via bundling)
│  ├─ tests/                  pgTAP: schema, RLS, RPC
│  └─ seed/                   tydligt märkt TESTDATA
├─ tools/
│  └─ importer/               CLI för provimport (PDF/JSON/CSV → kanoniskt format)
├─ content/                   importerade prov i kanoniskt JSON + media – i .gitignore, aldrig i Git
├─ docs/
│  ├─ adr/                    Architecture Decision Records
│  └─ design/                 designsystem, vyskisser
├─ README.md  PLAN.md  ARCHITECTURE.md  DATABASE.md  SCORING.md  AI_INTEGRATION.md  ROADMAP.md
└─ turbo.json  pnpm-workspace.yaml
```

**Beroenderegler** (verifieras med eslint `import/no-restricted-paths` / dependency-cruiser):
`types` ← `scoring`, `gamification`, `question-engine`, `ai` ← `core` ← `apps/*`.
`database` får bara importeras av `core` och appar. Domänpaketen får **inte** importera React, React Native, Next eller Supabase.

### Plattformsspecifikt (kräver separata implementationer)

| Funktion | Mobil | Webb | Gemensamt interface |
|---|---|---|---|
| Lokal lagring/offlinekö | expo-sqlite | IndexedDB | `LocalStore` i `core` |
| Push/påminnelser | expo-notifications | Web Push (senare), e-post | `ReminderService` |
| Apple/Google-inloggning | expo-apple-authentication, native Google | OAuth-redirect | Supabase Auth |
| Haptik, ljud | expo-haptics, expo-audio | Vibration API / no-op | `FeedbackService` |
| Grafer | Victory Native | Recharts/visx | dataserier från `core` |
| Navigation | Expo Router | Next.js routing | route-konstanter i `core` |
| Säker tokenlagring | expo-secure-store | httpOnly cookies (@supabase/ssr) | |

---

## 4. Databasmodell

Fullständiga kolumner, index och RLS-policyer dokumenteras i `DATABASE.md` (skapas i fas 1). Här är modellen och relationerna.

### 4.1 Innehåll (frågebank)

```
content_sources ─┐  (UHR-pdf, egen produktion, testdata; licens & rättighetsstatus)
                 │
exams ───────────┤  provtillfälle: år, termin, datum, status, source_id
 └─ exam_sections   provpass/delprov i provet: section_code, pass_no, ordning, tidsgräns, is_normed
     └─ questions   number, section_code, stem, provenance, rights_status, passage_id, version
         ├─ question_options  label (A–E), text, ordning
         ├─ question_media    storage_path, typ (image/diagram/table/map), alt-text
         └─ answer_keys       correct_option_id, source ('official_key'|'author'|'verified_by'), verified_at
passages             delade läsförståelse-/DTK-texter (en text → flera frågor)
exam_norms           exam_id, part ('verbal'|'quant'), raw_score → normed_score (0,00–2,00)
import_batches       spårbarhet: vem/vad/när, filhash, parserversion, valideringsrapport
item_statistics      per fråga: n_svar, p_correct, svarsfördelning, kalibrerade IRT-parametrar + modellversion
```

- `answer_keys` är separat från `questions` så att facit **aldrig** skickas till klienten innan svar lämnats (RLS: ingen läsrätt för `authenticated`; rättning sker i Edge Function/`security definer`-RPC).
- `questions.provenance` ∈ `OFFICIAL | ORIGINAL | IMPORTED | TEST | AI_GENERATED`. Kravspecen har tre typer; `TEST` läggs till för testdata så att den aldrig kan förväxlas med riktigt innehåll, och `AI_GENERATED` för användarens egna AI-uppgifter (alltid med `owner_user_id`, aldrig i banken).
- `questions.rights_status` ∈ `unknown | personal_use | licensed | own`. Vilka statusar som är synliga styrs av instansens konfiguration (`content_policy`): i din privata instans visas `personal_use`; om appen någon gång delas krävs `licensed`/`own` (RLS + vy `published_questions`).
- Constraint: `provenance = 'OFFICIAL'` kräver `exam_id`, `source_id` och en `answer_keys`-rad med `source = 'official_key'` (kontrolleras vid publicering via trigger).
- `exams` + `exam_sections` modellerar riktig provstruktur, inklusive att ett provpass kan vara oormerat utprövningspass.

### 4.2 Användare och träning

```
profiles            id = auth.users.id, username (unik, citext), avatar_path, target_score,
                    exam_date, timezone, privacy_level, created_at
practice_sessions   user_id, mode (quick|targeted|timed|full_exam|daily_challenge|challenge),
                    exam_id?, config jsonb, state (active|paused|completed|abandoned),
                    started_at, completed_at, client_id, version (optimistisk låsning)
practice_answers    id (klientgenererat UUID = idempotensnyckel), session_id, user_id, question_id,
                    question_version, selected_option_id, is_correct (sätts av servern),
                    time_spent_ms, answered_at_client, received_at_server
score_estimates     user_id, model_version, scope ('total'|'verbal'|'quant'|section_code),
                    estimate, ci_low, ci_high, reliability, n_items, computed_at, inputs_hash
official_results    user_id, session_id, exam_id, raw_verbal, raw_quant, normed_verbal,
                    normed_quant, normed_total, norm_table_version
user_statistics     materialiserad aggregering per user × section × period (kan alltid återskapas)
scoring_models      version, beskrivning, parametrar jsonb, aktiv_från
```

### 4.3 Gamification

```
xp_transactions     user_id, amount, reason, source_type, source_id, rule_version, created_at
                    UNIQUE(user_id, reason, source_id)  → samma händelse kan aldrig ge XP två gånger
achievements        code, titel, beskrivning, ikon, kriterier jsonb, xp_reward, hidden
user_achievements   user_id, achievement_id, unlocked_at, context jsonb   UNIQUE(user_id, achievement_id)
streaks             user_id, current, longest, last_active_date, freezes_available
streak_days         user_id, date (i användarens tidszon), goal_met, frozen   → kalendern
daily_goals         user_id, date, target_xp/target_questions, progress, completed
daily_challenges    date, question_ids[], seed  (samma för alla)
```

Nivå och total-XP lagras **inte** som sanning – de härleds från `sum(xp_transactions)` (cachas i `profiles.xp_total` via trigger för snabb läsning).

### 4.4 Socialt (schema skapas i fas 2, men modellen är fastlagd nu)

```
friend_requests     from_user, to_user, status, created_at  UNIQUE(from_user,to_user)
friendships         user_a < user_b (CHECK), created_at      → en rad per par, ingen dubblering
challenges          creator_id, type (async|realtime), config jsonb (delprov, antal, tidsgräns),
                    question_ids[], status, expires_at
challenge_participants  challenge_id, user_id, session_id, score, time_ms, finished_at
leaderboards        period (week|month), kind (xp|hp_estimate), scope, snapshot jsonb, computed_at
ai_evaluations      (fas 3) user_id?, question_id, option_id?, kind, prompt_version, model,
                    output jsonb, tokens_in/out, cost, status, created_at
```

### 4.5 Generella regler

- UUID (`gen_random_uuid()`) som PK, utom rena kopplingstabeller och referensdata med naturlig nyckel (`section_code`).
- `section_code` som Postgres-enum: `ORD, LAS, MEK, ELF, XYZ, KVA, NOG, DTK` (UI visar LÄS).
- Alla FK med explicit `ON DELETE`-beteende; användardata kaskaderas vid kontoborttagning (GDPR), innehåll aldrig.
- Index på alla FK samt `(user_id, answered_at)`, `(user_id, scope, computed_at desc)`, `(section_code, rights_status)`.
- Frågor **versioneras**: en rättad fråga får ny version; gamla svar pekar på `question_version` så historiken förblir korrekt.
- RLS aktiverat på **alla** tabeller. Mönster: användare läser/skriver egna rader; skrivningar till belönings-/resultattabeller endast via `service_role` (Edge Functions).

---

## 5. Scoring – HP-estimering

Detaljerad matematik dokumenteras i `SCORING.md` (fas 1). Sammanfattning:

### 5.1 Fakta om provet som modellen bygger på
- Två delar: **verbal** (ORD, LÄS, MEK, ELF) och **kvantitativ** (XYZ, KVA, NOG, DTK), vardera 80 normerade uppgifter per provtillfälle.
- Normerad poäng per del 0,00–2,00 i steg om 0,05 via provtillfällets normeringstabell; totalresultatet kombinerar delarna enligt UHR:s regler.
- Ingen minuspoäng för fel → gissning lönar sig, och modellen måste korrigera för slumpen (4 eller 5 svarsalternativ beroende på delprov).
- Exakt antal uppgifter, tider och kombinationsregler **läses från konfiguration** (`exam_format`-version), inte hårdkodat, eftersom provformatet kan ändras.

### 5.2 Två separata beräkningar

**A. Officiellt normerat resultat** (`official_results`)
Helt autentiskt prov + provtillfällets `exam_norms` → råpoäng per del → tabellslagning → normerat resultat. Deterministiskt, testat mot UHR:s publicerade tabeller.

**B. Löpande estimat** (`score_estimates`) – modellversion `v1`:

1. **Förmåga per delprov** θₛ skattas med Bayesiansk uppdatering på ett diskret rutnät (grid approximation, ~121 punkter) – snabbt, exakt nog, och lätt att testa.
2. **Svarsmodell:** 3PL-lik form `P(rätt | θ, b) = c + (1−c)·σ(θ − b)` där `c = 1/antal alternativ` är *känd från provdesignen* (inte skattad) och `b` är frågans svårighet.
3. **Svårighet `b`:** Innan en fråga har tillräckligt med svar är `b = 0` med osäkerhet (marginaliseras). När `item_statistics.n ≥ N_min` används empiriskt skattad svårighet. **Egenbedömda svårighetsgrader används aldrig som IRT-parametrar**; de används bara för UI-filtrering.
4. **Recency:** varje svars log-likelihood viktas med `w = 0.5^(ålder/halveringstid)` (start: 45 dagar, konfigurerbart). Nyare prestation väger tyngre men gamla svar raderas inte.
5. **Prior:** svagt informativ populationsprior per delprov; ger shrinkage så att 5 rätt av 5 inte ger 2,00.
6. **Från θ till HP:** för varje del simuleras förväntad råpoäng på ett *referensprov* (antal uppgifter per delprov enligt provformatet, svårighetsfördelning från kalibrerade officiella frågor). Råpoäng → normerad poäng via en *referensnormtabell* (aggregat av de senaste officiella tabellerna). Monte Carlo (t.ex. 2 000 dragningar) från posteriorerna ger både punktestimat och 80 %-intervall, och variationen mellan normtabeller läggs till som extra osäkerhet.
7. **Representativitet:** delprov utan data faller tillbaka på prior → bredare intervall. Täckning (hur stor andel av provets vikt som har data) ingår i tillförlitligheten.
8. **Fullständiga prov** ger både ett officiellt resultat och starka observationer för alla θₛ.
9. **Tillförlitlighet:** `Begränsad` / `Måttlig` / `Hög` utifrån intervallbredd och täckning (trösklar i konfiguration, kalibreras mot data).

**Ärlighet i UI:** Estimatet visas alltid som intervall + etikett ”Uppskattning – inte ett officiellt HP-resultat”. Under minsta datamängd visas ”Svara på X frågor till för att få ett estimat” i stället för en siffra.

**Fas 2+ (IRT):** när officiella frågor har ≥ ~300 svar var kalibreras 2PL (diskrimination `a`) offline (Python/R-jobb eller Edge cron) och lagras med version i `item_statistics`. Länkning till HP-skalan görs via användare som gjort hela autentiska prov med officiell normering.

**Versionering:** varje estimat lagrar `model_version` + `inputs_hash`. Ny modell = ny version; gamla estimat ligger kvar och kan räknas om parallellt för jämförelse.

**Tester:** enhetstester (monotonicitet, shrinkage, gränsfall 0/alla rätt, determinism med seed), golden-tester mot kända normtabeller, och simuleringstester där syntetiska användare med känd förmåga genererar svar och vi mäter bias och intervalltäckning.

---

## 6. Import av autentiska prov

```
källa (PDF / JSON / CSV)
  → Extractor (pdf-text + layout, bild-/tabellutklipp)    tools/importer/extractors/*
  → Parser per delprov (ORD, LÄS, …)                        regler för numrering, alternativ, passager
  → Kanoniskt JSON (Zod-schema ExamImportV1)               content/<år>-<termin>/exam.json + media/
  → Validator: struktur, antal frågor per delprov,
    facit finns och pekar på giltigt alternativ,
    media refererade, dubbletter                           → valideringsrapport
  → Manuell granskning i admin-vy (side-by-side med PDF)
  → Loader → import_batch (status IMPORTED, rights_status=personal_use)
  → Verifiering: officiellt facit matchat + rättighetsbeslut → OFFICIAL + licensed
```

- Nya prov = ny mapp med JSON + media; **ingen kodändring**. Nya källformat = ny Extractor-plugin.
- PDF-tolkning är aldrig helt pålitlig → manuell granskning är ett obligatoriskt steg, och provenance stannar på `IMPORTED` tills den är klar.
- Facit och normeringstabeller importeras separat (UHR publicerar dem som egna dokument) och kopplas till provtillfället.
- Media (diagram, kartor, tabeller) lagras i Supabase Storage med signed URLs; tabeller lagras helst som strukturerad data + bild som fallback (tillgänglighet).
- **Rättigheter:** personligt bruk (se PLAN.md §1a). Provmaterial går direkt från din dator till privat Supabase Storage via importer-CLI:t; det passerar aldrig Git. En CI-kontroll stoppar commits av PDF:er och filer under `content/`.

---

## 7. Gamification

`packages/gamification` innehåller rena regelfunktioner; Edge Function `submit-answers`/`finish-session` kör dem och skriver resultatet.

- **XP-regler (versionerade):** bas för besvarad fråga (låg), bonus för rätt svar (högre), sessionsbonus vid avslutat pass, stor bonus för helt prov, daglig/vecko-målbonus.
  - **Anti-gissning:** svar under en minsta rimlig tid per frågetyp ger 0 XP; rätt-andel under slumpnivå i ett pass ger ingen sessionsbonus.
  - **Anti-volym:** avtagande avkastning efter dagligt tak; repeterad fråga inom 14 dagar ger reducerad XP.
  - **Anti-fusk:** idempotent `UNIQUE(user_id, reason, source_id)`; servern rättar själv; klientens tid jämförs mot servertid.
- **Nivåer:** kurva `xp_for_level(n) = round(a·n^1.6)` (parametrar i config) – snabba första nivåer, tydlig men avtagande takt senare.
- **Streaks:** beräknas i användarens tidszon (sparad i profil, ändringar rate-limitade för att undvika tidszonsfusk). Dagligt mål uppfyllt → dag räknas. Streak freeze som belöning. Milstolpar 3/7/14/30/100/365.
- **Achievements:** deklarativa definitioner (`{ event, condition, threshold }`) som utvärderas mot händelser – nya achievements läggs till som data, inte kod.
- **Daglig utmaning:** `pg_cron` väljer kl 00:00 (Europe/Stockholm) en deterministisk uppsättning frågor; ett försök per användare och dag.

---

## 8. AI-arkitektur

Detaljer i `AI_INTEGRATION.md`.

```
packages/ai
├─ provider.ts        interface AIProvider { generate<T>(req: {prompt, schema: ZodSchema<T>, ...}): Promise<GenerateResult<T>> }
├─ adapters/          anthropic.ts (Claude), mock.ts
├─ prompts/           versionerade mallar: explain-answer, generate-questions, solve-question, mistake-analysis, study-plan
├─ schemas.ts         Zod-scheman för varje svarstyp (strukturerad JSON)
├─ services.ts        ExplanationService, QuestionGenerationService, AnalysisService (beror bara på AIProvider)
└─ middleware.ts      retry m. backoff, rate limit, budget, kill-switch, loggning
```

- Körs **endast server-side**, i Next.js-routen `/api` (`packages/server`). Serverns nyckel är en miljövariabel i Vercel. Användarnas egna nycklar (Claude, ChatGPT eller Gemini) sparas krypterade (AES-256-GCM) i `user_ai_keys`, som bara servern når. Leverantören väljs per användare via `createUserProvider` (`@hpq/ai/providers`).
- **Facit är sanningskällan** för riktiga uppgifter: prompten får rätt svar som indata; AI förklarar, rättar aldrig. Svar som motsäger facit förkastas av en validator. AI-genererade uppgifter (`AI_GENERATED`) har AI:ns facit, kontrolleras med en blind lösning, är privata för användaren och hålls utanför statistik, poänguppskattning och prov.
- **Kostnadskontroll:** förklaringar för (fråga, valt alternativ) är oberoende av användaren → cachas i `ai_evaluations` och delas mellan alla användare. Kostnad skalar med antal frågor, inte antal användare. Serverns AI har en månadsbudget med kill-switch; AI-övning betalas med användarens egen nyckel.
- **Dataminimering:** AI får aldrig e-post, namn eller rå profil.
- `mock`-adaptern används i alla tester och i dev.

---

## 9. Synkronisering och offline

- **Händelsebaserad modell:** svar är oföränderliga händelser med klientgenererat UUID. Offline lagras de i en lokal outbox; vid uppkoppling skickas de i batch till `submit-answers`. Servern behandlar dem idempotent (`ON CONFLICT DO NOTHING`).
- **Konflikter:**
  - Svar/händelser: union – inga konflikter möjliga.
  - Härledd data (XP, streak, estimat): räknas alltid om på servern → ingen konflikt.
  - Profil/inställningar: last-write-wins per fält med `updated_at`.
  - Pågående helt prov: sessionen har `version` och `active_device_id`; en annan enhet kan ”ta över” sessionen explicit. Autosparning efter varje svar.
- **Tidsstämplar:** `answered_at_client` sparas men begränsas till `[session_start, received_at_server]` för streak-beräkning, så offline-svar räknas till rätt dag utan att möjliggöra bakåtdatering.
- **Offline-frågor:** appen förhämtar ett paket frågor (utan facit) för nästa pass. Direkt feedback offline kräver facit lokalt → i MVP ges feedback offline endast för frågor där det är acceptabelt (ORIGINAL/övning); för fullständiga prov rättas allt vid synk. Beslut dokumenteras som ADR.

---

## 10. Multiplayer (modell nu, byggs fas 2/4)

- **Fas 2 – asynkrona utmaningar:** en `challenge` låser frågelista + config; varje deltagare spelar en vanlig `practice_session` med `mode='challenge'`. Servern rättar → resultaten är manipuleringssäkra. Ingen realtid krävs.
- **Topplistor:** beräknas periodiskt (`pg_cron`) till `leaderboards`-snapshots; vän-topplistor som vy filtrerad på `friendships`. Integritetsinställning styr synlighet.
- **Fas 4 – realtid:** Supabase Realtime *Broadcast* för spelhändelser och *Presence* för lobby; auktoritativ rättning sker fortfarande server-side. Matchmaking som kö-tabell + Edge Function. Vid stor skala kan rummen flyttas till en dedikerad tjänst (t.ex. Durable Objects) utan att datamodellen ändras, eftersom resultat alltid landar i `challenge_participants`.

---

## 11. Säkerhet

- RLS på alla tabeller, testat med pgTAP (både positiva och negativa fall per roll).
- Facit, normtabeller (före publicering) och `item_statistics` oläsbara för klienter.
- Alla belöningar/resultat skrivs av Edge Functions med `service_role`; klientroller har ingen `INSERT` på dessa tabeller.
- Rate limiting: per användare i Edge Functions (Postgres-baserad token bucket), plus Supabase Auth-skydd.
- Zod-validering av all indata server-side.
- Inga hemligheter i klientpaket (CI-kontroll som söker efter nyckelmönster i bundles).
- Registrering stängs (Supabase Auth: disable signups) efter att ditt konto skapats.
- Dataexport och schemalagd backup av träningsdata; EU-region för Supabase.

---

## 12. UI-designsystem

- **Tokens** (`packages/ui/tokens`): färg (semantiska namn: `primary`, `success`, `danger`, `xp`, `streak`, `verbal`, `quant`), typografi, radier (generösa, 16–24 px på kort), spacing (4-pt grid), skuggor, motion (durationer/easing). Light och dark mode som två tokenuppsättningar.
- **Färgidentitet (förslag):** djup lila/indigo som primär (”kunskap/magi” – knyter an till arbetsnamnet Hokus Pokus), varm gul/orange för XP och streak, grön/röd för rätt/fel, separata accentfärger för verbal (blå) och kvantitativ (korall). Medvetet skild från Duolingos gröna profil.
- **Maskot (förslag): ”Pokus”** – en liten rund trollkarlsstjärna med hatt och penna. Tillstånd: glad, firande, uppmuntrande, sovande (streak i fara), fundersam. Levereras som Rive/Lottie för animation och SVG för statiska lägen. Placeras i `packages/brand` så att den kan bytas.
- **Komponenter:** Button (3D-press, primär/sekundär/ghost), Card, ProgressRing, ProgressBar, XPBadge, StreakFlame, LevelBadge, AnswerOption (states: idle/selected/correct/wrong/disabled), FeedbackSheet, ScoreGauge (HP-estimat med intervall), SectionChip, StatTile, LineChart-wrapper, Toast, Modal, EmptyState med maskot.
- **Tillgänglighet:** WCAG 2.1 AA-kontrast i båda lägen, minst 44×44 pt touch-ytor, rätt/fel kommuniceras även med ikon/text (inte bara färg), stöd för systemets textstorlek och reducerad rörelse.
- **Startsidan:** HP-estimatet är hero-elementet (stor ScoreGauge med mål-markör och intervall) överst; därunder streak/XP/nivå-rad, dagens mål, ”Fortsätt”-knapp, rekommenderad träning, veckostatistik och vänners aktivitet (fas 2, tom plats med inbjudan i MVP).

---

## 13. Arkitekturbeslut (ADR-sammanfattning)

| # | Beslut | Alternativ som avfärdades | Skäl |
|---|---|---|---|
| 001 | Turborepo + pnpm monorepo | Separata repon, Nx | Delad domänlogik är kärnan; Turborepo är lättare än Nx för denna storlek. |
| 002 | Next.js för webb, Expo för mobil | Endast Expo Router web | Specen kräver Next.js; SSR/SEO för marknadssidor; mognare webbekosystem. Kostnad: UI-komponenter skrivs två gånger. |
| 003 | Dela tokens + logik, inte UI-komponenter (NativeWind/Tailwind med gemensam preset) | Tamagui, react-native-web i Next | Lägre komplexitet och färre byggproblem; UI-lagret är tunt eftersom logiken ligger i hooks i `core`. Omprövas om dubbelarbetet blir stort. |
| 004 | Supabase som backend | Egen Node-backend, Firebase | Postgres + RLS passar relationsdata och statistik; Auth/Storage/Realtime ingår. |
| 005 | Servern auktoritativ för rättning, XP, streak, estimat | Klientberäkning | Fusk-skydd och konsistens mellan enheter. Samma TS-kod körs i klient för snabb feedback. |
| 006 | Append-only händelser + versionerade modeller | Uppdatera aggregat på plats | Historik bevaras, omräkning möjlig, enkel offline-synk. |
| 007 | Bayesiansk grid-modell med känd gissningsparameter i v1, IRT först efter kalibrering | Procentomvandling, direkt full IRT | Kräver ingen kalibrerad data för att starta men är förberedd för IRT. |
| 008 | Facit i separat tabell utan klientläsrätt | Facit i frågeobjektet | Förhindrar att facit läcker via API. |

## 14. Ändringar under implementationen

Följande beslut ändrades när MVP:n byggdes. Där de krockar med avsnitten ovan gäller de här.

| Område | Planerat | Implementerat | Skäl |
|---|---|---|---|
| Serverlogik | Supabase Edge Functions | Next.js-routehandlers (`apps/web/app/api/[...path]`) som anropar ett ramverksoberoende paket (`packages/server`, `handleApi`) | En plats för drift (Vercel). Logiken kan testas utan ramverk, och mobilappen anropar samma API. Kan flyttas till Edge Functions utan ändrad logik. |
| Autentisering mot API | Cookies/SSR-session | Supabase-JWT som `Authorization: Bearer` från både webb och mobil. Servern verifierar med `auth.getUser`. | Samma mekanism på alla plattformar. Inga cookies och inga CSRF-problem. |
| Mobil styling | NativeWind | `StyleSheet` med delade tokens från `@hpq/ui` | Färre byggberoenden och samma tokens som webbens CSS-variabler |
| Webb-styling | Tailwind | En global CSS med CSS-variabler genererade från `@hpq/ui` | Små komponenter som tokens styr. Inga extra byggsteg. |
| Webbens datahämtning | Server Components | Klientkomponenter som anropar `/api` | Webben blir en PWA med samma API-kontrakt som mobilen (`@hpq/core` `Api`) |
| Testdata | Alltid synligt | `app_config.include_test_content = auto`: TEST-frågor visas bara i delprov utan riktigt innehåll | Testdata försvinner automatiskt när riktiga prov importeras |
| Achievements | Seedas i migration | Synkas från `packages/gamification` vid första användning | Definitionen finns på ett ställe |
| Streak freeze | – | 1 freeze vid start. +1 när veckomålet klaras (max 3). Används automatiskt för missade dagar när användaren blir aktiv igen. | Enkel och förutsägbar regel |
| Helt prov | – | Svaren sparas lokalt under provet och kan ändras inom provpasset. De skickas och rättas först vid inlämning. Obesvarade räknas som fel. | Speglar provets regler. Rättning visas inte under provet. |
