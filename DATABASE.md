# Databas

Postgres i Supabase. Schemat ligger i `supabase/migrations/` och tillämpas med `supabase db reset` (lokalt) eller `supabase db push` (moln). TypeScript-typer genereras till `packages/database/src/generated.ts` med `pnpm db:types`.

## Principer

- **RLS på alla tabeller.** Användare läser bara sin egen data. Innehåll (frågor, passager, prov) är läsbart för inloggade, men bara om rättighetsstatusen är synlig (`content_visible()` och `app_config.visible_rights_statuses`).
- **Facit (`answer_keys`) har ingen RLS-policy för klienter.** Endast servern (service_role) läser den.
- **Skrivningar av poäng, XP, streak och svar sker på servern** (`packages/server`) med service_role. Klienter skriver bara sin profil via API:t.
- **Append-only-händelser:** `practice_answers` och `xp_transactions` ändras inte i efterhand. Aggregat underhålls av triggers.
- **Idempotens:** svar har klientgenererat UUID som primärnyckel. XP är unik per `(user_id, reason, source_id)`. Pass kan ha `client_session_id`.

## Tabeller

### Innehåll (`…_content.sql`)
| Tabell | Innehåll |
|---|---|
| `app_config` | Nyckel/värde: `visible_rights_statuses`, `include_test_content` (`auto`/`always`/`never`) |
| `content_sources` | Varifrån materialet kommer (UHR-PDF, eget, test) |
| `import_batches` | Varje import: fil, hash, parserversion, rapport |
| `exams` | Provtillfällen (kod, år, termin, proveniens, rättighet) |
| `exam_sections` | Provpass → del (verbal/kvant), delprov, minuter, normerat eller utprövning |
| `passages` | Läs-/ELF-/DTK-texter som delas av flera frågor |
| `questions` | Frågor med `version`, `provenance`, `rights_status`. `OFFICIAL` kräver prov och källa (constraint). |
| `question_versions` | Ögonblicksbild av varje version |
| `question_options` | Svarsalternativ A–E |
| `question_media` | Bilder (Storage-bucket `question-media`, privat) eller strukturerade tabeller |
| `answer_keys` | Facit per `(fråga, version)`; trigger kontrollerar att alternativet tillhör frågan |
| `exam_norms` | Normeringstabell: råpoängsintervall → normerad poäng per del |
| `item_statistics` | Antal svar/rätt per fråga (trigger) och kalibrerade IRT-parametrar |
| `scoring_models` | Versioner av estimatmodellen |

### Användare och träning (`…_users.sql`, `…_session_summary.sql`)
| Tabell | Innehåll |
|---|---|
| `profiles` | Skapas automatiskt vid registrering (trigger på `auth.users`). Mål, provdatum, dagligt mål, tidszon, XP. |
| `practice_sessions` | Pass: läge, konfiguration, frågelista (`items`), tillstånd, `summary` (resultat när avslutat) |
| `practice_answers` | Ett rättat svar per fråga och pass, med frågeversion, tid och lokal datum |
| `score_estimates` | Varje beräknat HP-estimat med modellversion, intervall, delprov, `inputs_hash`, `is_personal_best` |
| `official_results` | Normerat resultat för helt autentiskt prov |
| `user_statistics` | Dagsaggregat per delprov (trigger på svar) |
| `xp_transactions` | XP-händelser med orsak, källa och regelversion. Trigger uppdaterar `profiles.xp_total`. |
| `achievements`, `user_achievements` | Definitioner (synkas från `packages/gamification`) och upplåsningar |
| `streaks`, `streak_days` | Streak-status, freezes och kalender (aktiv/räddad dag) |
| `daily_goals`, `daily_challenges` | Dagsmål per användare och dagens gemensamma utmaning |

### Förberett för senare (`…_social_ai.sql`)
`friend_requests`, `friendships`, `challenges`, `challenge_participants`, `leaderboards` och `ai_evaluations`. `leaderboards` används inte: topplistan räknas live från `user_statistics` och `xp_transactions`.

### Vänner och tävlingar (`…_friends.sql`, issue #3)

| Tabell | Innehåll |
|---|---|
| `friend_requests`, `friendships` | Förfrågan via exakt användarnamn; vänskap lagras en gång per par (`user_a < user_b`) |
| `friend_cheers` | Lyckohälsning, högst en per vän och dag |
| `challenges`, `challenge_participants` | Veckoduell (flest rätt på 7 dagar) eller samma frågor (flest rätt, sedan snabbast). `config.kind` anger typen, `declined_at` att någon tackat nej. Avgörs när tävlingen läses; vinnaren får `challenge_win` (50 XP) en gång |

All skrivning sker via servern. Servern visar bara data om den egna användaren och dess vänner, med ett undantag: den globala topplistan.

### Global topplista (`…_global_leaderboard.sql`, issue #6)
`profiles.hide_from_global` (standard `false`). Den globala topplistan (`GET /api/leaderboard/global/week|month`) visar alla som inte valt att dölja sig, med användarnamn, visningsnamn, minuter, XP och rätt svar. Den visar aldrig e-post, och högst 100 rader plus den egna. En dold användare ser fortfarande sin egen placering. Klienter kan inte läsa andras profiler direkt, eftersom listan räknas ut av servern.

### Utseende (`…_appearance.sql`, issue #7)
`profiles.appearance` (jsonb, null = standard) innehåller valt förval och eventuellt egen primärfärg eller bakgrund som HSV. Servern validerar värdet. Färgerna räknas ut i `packages/ui/src/themes.ts`, som också justerar kontrasten automatiskt.

### Fördelning bland provdeltagare (`…_norm_distribution.sql`, issue #5)

| Tabell | Innehåll |
|---|---|
| `exam_norm_distribution` | Antal och andel provdeltagare per normerad poäng och provdel (UHR:s normeringstabeller) |
| `exam_part_stats` | Medelvärde, standardavvikelse och antal deltagare per prov och provdel |

Fylls med `pnpm run import norm-stats content/<prov>...` och läses bara av servern (statistiksidans kurva). Ligger utanför `exam_norms` så att en ny import av provet inte raderar dem.

### Egen AI-nyckel och AI-övning (`…_new_enum_values.sql`, `…_user_ai.sql`)
| Tabell / kolumn | Innehåll |
|---|---|
| `questions.owner_user_id` | Ägare av en AI-genererad uppgift. Check: `provenance = 'AI_GENERATED'` om och endast om ägare finns. Banken (`loadPool`) tar bara frågor utan ägare. |
| `user_ai_keys` | Användarens egen AI-nyckel, krypterad (AES-256-GCM: `ciphertext`, `iv`, `tag`), med `provider` (`anthropic`, `openai`, `google`), vald `model` och `last4`. RLS utan policies: bara servern. |
| `user_ai_settings` | Användarens egen AI-instruktion (`instructions`, högst 1 000 tecken). RLS utan policies: bara servern. |
| `ai_question_reports` | Rapporterade felaktiga AI-uppgifter (uppgiften avaktiveras). |

Nya enum-värden: `session_mode` `review` och `ai_practice`, `provenance` `AI_GENERATED`, `answer_key_source` `ai_generated`. Triggern `on_answer_inserted` hoppar över svar på AI-uppgifter, så de räknas inte i `user_statistics` eller `item_statistics`.

## Funktioner och triggers
- `handle_new_user()` skapar profil och streak vid registrering.
- `on_answer_inserted()` uppdaterar `user_statistics` och `item_statistics`.
- `on_xp_inserted()` räknar upp `profiles.xp_total`.
- `check_answer_key_option()` kontrollerar att facit pekar på frågans eget alternativ.
- `import_exam_document(doc jsonb)` importerar ett förberett dokument transaktionellt och idempotent (se `tools/importer`).
- `is_challenge_participant(cid)` används i RLS utan rekursion.

## Tester
`supabase/tests/db.test.ts` testar RLS-isolering, att facit är dolt, triggers och import. `supabase/tests/server.test.ts` testar hela API:t mot databasen. Kör båda med `pnpm db:test`.
