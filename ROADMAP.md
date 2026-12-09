# Roadmap

## Klart (MVP)
- Monorepo med delade, testade domänpaket: typer, scoring, gamification, frågemotor, kärna och AI-lager.
- Supabase-schema med RLS, triggers, idempotent import och testfrågebank (64 frågor, alla delprov, märkta TESTDATA).
- Server-API (`/api`) med rättning, XP, streak och freeze, dags- och veckomål, achievements, HP-estimat, statistik, export och kontoradering. Integrationstestat mot riktig databas.
- Webbapp/PWA och Android-app (Expo) med:
  - onboarding
  - hem med HP-estimat och mål
  - snabb, riktad och tidsbegränsad träning
  - dagens utmaning
  - helt prov med provpass och tid
  - resultat med genomgång
  - statistik, framsteg och profil
- Offline-kö för svar.
- Importverktyg: JSON-format, validering, PDF-utkast, normtabeller och figurbeskärning.
- AI-förklaringar i genomgången (slås på med `ANTHROPIC_API_KEY`).
- Låsning till egna konton (`ALLOWED_EMAILS`), provinnehåll bara via servern.

## Härnäst
1. **Importera riktiga prov** (du, lokalt). Normtabellerna gör estimatet betydligt säkrare.
2. **Påminnelser.** Lokala notiser på Android (`expo-notifications`) styrda av `reminderTime`.
3. **Kalibreringsjobb.** Schemalagd körning av `calibration.ts` som uppdaterar `item_statistics`.
4. **Repetition av fel.** Ett läge som prioriterar frågor du svarat fel på, med spaced repetition.
5. **Fler AI-funktioner:** felanalys och studieplan (`AnalysisService` finns, inte inkopplad).

## Senare
- **Fas 2, socialt:** vänner, topplistor och utmaningar. Schemat finns redan.
- **Fas 4, realtid:** tävling mot andra i realtid via Supabase Realtime.
- iOS-bygge (koden är plattformsoberoende).
- Lokalt offlinelager för hela pass, så att man kan starta pass utan nät.
