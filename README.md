# HP Quest

Gamifierad träningsapp för högskoleprovet. Du tränar på riktiga provfrågor, ser ett löpande HP-estimat med osäkerhetsintervall och samlar XP, streaks och achievements.

> **Personligt bruk.** Appen är byggd för att en person ska använda den. Provfrågor från UHR ingår **inte** i repot (det är publikt). Du laddar ner dem själv och importerar dem till din egen privata databas. Se [Importera riktiga prov](#5-importera-riktiga-prov).

| | |
|---|---|
| **Webb / PWA** | Next.js 16, `apps/web`. API:t ligger på `/api`. |
| **Android** | Expo SDK 58, `apps/mobile`. Byggs som APK. |
| **Backend** | Supabase: Postgres, Auth, Storage och RLS. |
| **Logik** | Delade TypeScript-paket i `packages/*`, med tester. |

Mer läsning: [PLAN.md](PLAN.md) · [ARCHITECTURE.md](ARCHITECTURE.md) · [DATABASE.md](DATABASE.md) · [SCORING.md](SCORING.md) · [AI_INTEGRATION.md](AI_INTEGRATION.md) · [ROADMAP.md](ROADMAP.md)

---

## Snabbaste vägen till appen i din Android-telefon

1. Skapa ett gratis Supabase-projekt ([steg 2](#2-supabase-i-molnet)).
2. Driftsätt webbappen gratis på Vercel ([steg 3](#3-driftsätt-webbappen-på-vercel)).
3. Öppna adressen i Chrome på telefonen, välj menyn **⋮ → Lägg till på startskärmen / Installera app**. Då ligger HP Quest som en app med egen ikon.
4. Vill du ha en riktig APK i stället, se [steg 4](#4-android-app-apk).

Steg 1–3 tar ungefär 20 minuter och kräver inga betalkonton.

---

## 1. Kör lokalt (utveckling)

Krav: Node 22, pnpm 10 och Docker (för den lokala Supabase-stacken).

```bash
pnpm install
```

```bash
pnpm db:start
```

`db:start` startar Supabase lokalt och kör alla migrationer och testdata (`supabase/seed.sql`). Skriv ut nycklarna:

```bash
npx supabase status
```

Skapa `apps/web/.env.local` och fyll i värdena från `supabase status` (se `apps/web/.env.example`):

```
NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321
NEXT_PUBLIC_SUPABASE_ANON_KEY=<ANON_KEY>
SUPABASE_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY>
```

Starta webbappen:

```bash
pnpm dev:web
```

Öppna http://localhost:3000 och skapa ett konto. Lokalt krävs ingen e-postbekräftelse.

Mobilappen lokalt: skapa `apps/mobile/.env` enligt `apps/mobile/.env.example` och kör `pnpm dev:mobile`. Från Android-emulatorn når du datorn via `10.0.2.2`. Från en riktig telefon använder du datorns IP-adress i nätverket.

### Tester

```bash
pnpm typecheck
```

```bash
pnpm test
```

```bash
pnpm db:test
```

- `pnpm test` kör enhetstester för alla paket.
- `pnpm db:test` kör integrationstester mot lokal Supabase: RLS, triggers, import och hela API:t.

Röktestet i webbläsaren kräver att `next start` körs på port 3000:

```bash
node apps/web/e2e/smoke.mjs
```

---

## 2. Supabase i molnet

1. Skapa ett projekt på [supabase.com](https://supabase.com). Välj region **Stockholm (eu-north-1)** om den finns, annars Frankfurt.
2. Koppla repot och kör migrationerna:
   ```bash
   npx supabase login
   ```
   ```bash
   npx supabase link --project-ref <ditt-projekt-ref>
   ```
   ```bash
   npx supabase db push
   ```
3. *(Valfritt)* Lägg in testfrågorna så att du kan prova appen innan du importerar riktiga prov. Kör innehållet i `supabase/seed.sql` i Supabase-panelens **SQL Editor**. Testfrågorna döljs automatiskt i träningen när riktiga frågor finns i samma delprov.
4. **Authentication → URL Configuration:** sätt *Site URL* till din Vercel-adress, till exempel `https://hp-quest-xyz.vercel.app`.
5. **Authentication → Providers → Email:** stäng gärna av *Confirm email*, eftersom appen bara är för dig. Annars måste du bekräfta e-posten första gången.
6. **Om registreringen ger "email rate limit exceeded":** Supabase inbyggda e-post skickar bara ett par mejl i timmen. Bekräfta kontot för hand under **Authentication → Users** (⋯ → *Confirm email*), eller koppla en egen SMTP-tjänst under **Authentication → Emails**.
7. **Lås appen till dig:** registrera ditt konto i appen först. Stäng sedan av **Authentication → Sign In / Providers → Allow new users to sign up**. Då kan ingen annan skapa konto.
8. Hämta nycklarna under **Project Settings → API**: `URL`, `anon`-nyckeln och `service_role`-nyckeln.

> `service_role`-nyckeln ger full åtkomst till databasen. Lägg den **bara** i serverns miljövariabler (Vercel), aldrig i mobilappen, i kod eller i Git.

## 3. Driftsätt webbappen på Vercel

1. Logga in på [vercel.com](https://vercel.com) med GitHub och välj **Add New → Project** för det här repot.
2. Sätt **Root Directory** till `apps/web`. Next.js och pnpm upptäcks automatiskt.
3. Lägg in miljövariablerna:
   | Namn | Värde |
   |---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Projektets URL |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | `anon`-nyckeln |
   | `SUPABASE_SERVICE_ROLE_KEY` | `service_role`-nyckeln (**endast** här) |
   | `ALLOWED_EMAILS` | Din e-postadress (flera separeras med komma). Bara dessa konton släpps in. Saknas den svarar API:t 503. |
   | `ANTHROPIC_API_KEY` | *Valfri.* Slår på AI-förklaringar (se [AI_INTEGRATION.md](AI_INTEGRATION.md)) |
   | `USER_KEY_ENCRYPTION_SECRET` | *Valfri.* `openssl rand -base64 32`. Låter användare lägga in en egen AI-nyckel för AI-övning |
   | `PROJECT_TOKENS` | *Valfri.* Projektets totala tokenförbrukning (heltal). Visas som en vattenpöl längst ner på varje sida (issue #16). Saknas den visas ingen pöl |
   | `PROJECT_TOKENS_UPDATED_AT` | *Valfri.* Datum då `PROJECT_TOKENS` senast räknades, `ÅÅÅÅ-MM-DD` |
4. Klicka **Deploy**. Testa sedan att `https://<din-app>.vercel.app/api/health` svarar `{"ok":true}`.

**Vid varje driftsättning:** räkna om projektets tokenförbrukning med `node tools/scripts/project-tokens.mjs` (summerar Claude Codes sessionsloggar) och uppdatera `PROJECT_TOKENS` och `PROJECT_TOKENS_UPDATED_AT` i Vercel innan du driftsätter, så att vattenpölen följer med.

Sidorna är markerade `noindex`, så sökmotorer indexerar dem inte.

## 4. Android-app (APK)

APK:n byggs i Expos molntjänst EAS. Det är gratis för enstaka byggen.

1. Skapa ett konto på [expo.dev](https://expo.dev).
2. Lägg in variablerna i EAS-miljön `preview` (expo.dev → projektet → Environment variables, eller `npx eas-cli env:create --environment preview`):
   - `EXPO_PUBLIC_API_URL`: din Vercel-adress, utan `/api`.
   - `EXPO_PUBLIC_SUPABASE_URL` och `EXPO_PUBLIC_SUPABASE_ANON_KEY`.

   `anon`-nyckeln är publik och skyddas av RLS, så den får ligga i appen. Lägg **aldrig** `service_role` här.
3. Bygg:
   ```bash
   cd apps/mobile
   ```
   ```bash
   npx eas-cli login
   ```
   ```bash
   npx eas-cli build --platform android --profile preview
   ```
4. När bygget är klart får du en länk och en QR-kod. Öppna den på telefonen, ladda ner APK:n och installera. Du behöver tillåta installation från okända källor för webbläsaren.

### Uppdateringar utan ny APK (EAS Update)

Appen har `expo-updates`. Den letar efter ny kod varje gång den startar, men väntar aldrig på nätet. Den startar direkt med koden den har och laddar ner nyheten i bakgrunden. När nedladdningen är klar visas en ruta med **"Ny version finns – Starta om"**. Annars används den nya koden nästa gång appen startas. Om något går fel, till exempel om telefonen saknar nät, kör appen vidare på den kod den redan har.

Skicka ut en uppdatering av ren JS/TS-kod, till exempel skärmar, teman, statistik eller texter:
```bash
cd apps/mobile
```
```bash
npx eas-cli update --channel preview --environment preview --platform android --message "Kort beskrivning"
```
`--environment preview` behövs för att appen ska få rätt `EXPO_PUBLIC_*`-adresser.

Under **Inställningar → Version** syns vilken kod som körs: "Inbyggd i APK:n" eller uppdateringens id och datum, plus kanal och native-version. Där finns också knappen "Sök efter uppdatering".

**En ny APK behövs bara när native-koden ändras.** Det gäller:
- nya eller uppgraderade paket med native-kod (`expo install …`);
- ikon, startskärm, appnamn eller paket-id;
- behörigheter eller plugins i `app.config.ts`;
- uppgradering av Expo SDK eller React Native.

`runtimeVersion` använder policyn `fingerprint`: ett fingeravtryck av all native-kod. En uppdatering når därför bara appar med exakt samma native-kod och kan aldrig krascha en äldre APK. Om du är osäker på om en ändring kräver ny APK kan du jämföra fingeravtrycken:
```bash
npx expo-updates fingerprint:generate --platform android
```
Har fingeravtrycket ändrats sedan senaste APK:n: höj `android.versionCode` i `apps/mobile/app.config.ts` och bygg en ny APK enligt steg 3.

## 5. Importera riktiga prov

Provmaterialet hämtar du själv från [studera.nu](https://www.studera.nu/hogskoleprov/) (tidigare prov och facit) och lägger i mappen `content/`. Git ignorerar den mappen, och CI stoppar om provmaterial ändå råkar hamna i Git.

Flödet, som beskrivs i detalj i [tools/importer/README.md](tools/importer/README.md):

1. **PDF → utkast.** `pnpm run import pdf-draft content/2024-host/provpass2.pdf --section XYZ --pass 2 --key content/2024-host/facit.pdf --out content/2024-host/xyz.json`
2. **Granska utkastet** mot originalet. PDF-tolkning är aldrig perfekt, och figurer och diagram måste beskäras och läggas in som bilder eller tabeller.
3. **Sätt ihop** ett importdokument (`hpq-exam-import@1`) med prov, provpass, frågor, facit och normeringstabell (`pnpm run import norms normering.pdf`).
4. **Validera:** `pnpm run import validate content/2024-host/prov.json`
5. **Importera:** sätt `SUPABASE_URL` och `SUPABASE_SERVICE_ROLE_KEY` i terminalen och kör `pnpm run import import content/2024-host/prov.json --media content/2024-host/media`.

Regler som verktyget upprätthåller:

- En fråga märks `OFFICIAL` bara om den kommer från ett riktigt prov och facit är det officiella (`keySource: official_key`).
- Facit avgör alltid rätt svar.
- Samma fil kan importeras igen. Ändrade frågor får en ny version, och gamla svar behåller sin version.

---

## Repostruktur

```
apps/web            Next.js: webbapp + API (/api/*)
apps/mobile         Expo: Android-app
packages/types      Domäntyper och Zod-scheman (delprov, provformat, frågor, pass)
packages/scoring    HP-estimat och normering (se SCORING.md)
packages/gamification  XP, nivåer, streaks, mål, achievements
packages/question-engine  Frågeval, rättning, helt prov
packages/core       API-kontrakt, API-klient, offline-kö, rekommendationer
packages/server     Serverlogik bakom /api (autentisering, rättning, XP, statistik)
packages/database   Typad Supabase-klient (genererade typer)
packages/ai         AI-lager: förklaringar slås på med ANTHROPIC_API_KEY (se AI_INTEGRATION.md)
packages/brand      Namn, färger, maskot – byt varumärke här
packages/ui         Designtokens (färger, avstånd, typografi)
supabase/           Migrationer, testdata, integrationstester
tools/importer      Importverktyg för prov (PDF/JSON → databas)
content/            Lokalt provmaterial (ignoreras av Git)
```

## Säkerhet i korthet

- Facit skickas aldrig till klienten före svar. All rättning, XP, streak och estimatberäkning sker på servern.
- Svar är idempotenta händelser med klientgenererat UUID. Offline-svar köas och skickas när nätet är tillbaka.
- RLS är på för alla tabeller. Användare ser bara sin egen data. Provinnehåll (frågor, bilder, facit, normer) kan inte läsas direkt från databasen, inte ens av inloggade. Det lämnas bara ut via servern.
- Personligt bruk: servern släpper bara in konton i `ALLOWED_EMAILS`. Nya registreringar stängs av i Supabase. Det skyddar importerat UHR-material från andra.
- `service_role` och eventuella AI-nycklar finns bara i serverns miljö.

## Varumärke

Namnet *HP Quest*, maskoten *Pokus* och färgerna finns i `packages/brand`. Kör `pnpm icons` efter en ändring för att generera nya ikoner.
