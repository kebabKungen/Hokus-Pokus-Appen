# Grafik i appen – underlag för utbyte (issue #8)

All grafik i HP Quest är i dag **emoji-tecken** som ritas av telefonens/webbläsarens typsnitt, plus appikonen. Ingen bild- eller illustrationsfil används i gränssnittet. Listan nedan är framtagen automatiskt ur källkoden (41 olika tecken, 163 förekomster) och är tänkt som beställningslista till en illustratör.

## 1. Appikon och startskärm (bildfiler)

| Fil | Storlek | Används till | Ersätt med |
|---|---|---|---|
| `apps/web/app/icon.svg`, `apps/web/public/icon.svg` | vektor | Webbens favicon/PWA-ikon (stjärna på ljuslila botten, ritad i kod) | SVG, kvadratisk, fungerar i 16 px |
| `apps/web/public/icon-192.png`, `icon-512.png` | 192², 512² | PWA-installation (Android/Chrome) | PNG utan transparens |
| `apps/web/app/apple-icon.png` | 180² | iPhone hemskärm | PNG utan transparens |
| `apps/mobile/assets/icon.png` | 1024² | Android-appens ikon | PNG 1024², utan transparens |
| `apps/mobile/assets/adaptive-icon.png` | 1024² | Android adaptiv ikon (förgrund) | PNG 1024² med transparens, motivet inom mittersta 66 % |
| `apps/mobile/assets/splash.png` | 1024² | Startskärm i appen | PNG med transparens |

## 2. Navigering (6 ikoner)

Definieras på ett ställe per plattform: `apps/web/components/AppShell.tsx` och `apps/mobile/app/(tabs)/_layout.tsx`.

| Nu | Flik |
|---|---|
| 🏠 | Hem |
| 🎯 | Träna |
| 📈 | Statistik |
| 🏆 | Framsteg |
| 👥 | Vänner |
| 🧙 | Profil (den närmaste appen har en figur/maskot) |

## 3. Prestationsikoner (11 motiv)

Prestationerna lagrar ett **ikonnamn** (`packages/gamification/src/achievements.ts`), som översätts till emoji i `apps/web/components/ui.tsx` (rad ~89) och motsvarande i mobilappen. Här räcker det att byta på ett ställe per plattform.

| Ikonnamn | Nu | Prestationer |
|---|---|---|
| `spark` | ✨ | Första frågan |
| `stack` | 📚 | 100 / 500 frågor |
| `trophy` | 🏆 | 1 000 / 5 000 frågor |
| `flame` | 🔥 | Streak 3 / 7 / 30 / 100 dagar |
| `star` | ⭐ | Felfritt delprovspass |
| `compass` | 🧭 | Alla åtta delprov |
| `scroll` | 📜 | Första / fem fullständiga prov |
| `rocket` | 🚀 | Nytt personbästa |
| `crown` | 👑 | Målet nått |
| `sun` | ☀️ | Daglig utmaning 1 / 7 |
| `badge` | 🎖️ | Nivå 5 / 10 |

## 4. Alla tecken i gränssnittet

Sorterat efter hur ofta de används. Siffran inom parentes är antal förekomster i filen.

| Tecken | Betydelse | Antal | Filer |
|---|---|---|---|
| ⚡ | Snabbpass / Samma frågor-tävling / energi | 12 | `apps/mobile/app/(tabs)/hem.tsx` (2)<br>`apps/mobile/app/(tabs)/profil.tsx` (1)<br>`apps/mobile/app/(tabs)/traning.tsx` (1)<br>`apps/mobile/app/(tabs)/vanner.tsx` (2)<br>`apps/web/app/hem/page.tsx` (2)<br>`apps/web/app/profil/page.tsx` (1)<br>`apps/web/app/traning/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (2) |
| 🏆 | Framsteg (nav), topplista, prestation "trophy", vinst | 12 | `apps/mobile/app/(tabs)/_layout.tsx` (1)<br>`apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/app/(tabs)/vanner.tsx` (3)<br>`apps/mobile/app/pass/[id].tsx` (1)<br>`apps/mobile/app/resultat/[id].tsx` (1)<br>`apps/web/app/vanner/page.tsx` (3)<br>`apps/web/components/AppShell.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 🔥 | Streak | 11 | `apps/mobile/app/(tabs)/framsteg.tsx` (2)<br>`apps/mobile/app/(tabs)/hem.tsx` (1)<br>`apps/mobile/app/(tabs)/statistik.tsx` (1)<br>`apps/mobile/app/(tabs)/vanner.tsx` (1)<br>`apps/web/app/hem/page.tsx` (1)<br>`apps/web/app/page.tsx` (1)<br>`apps/web/app/progression/page.tsx` (1)<br>`apps/web/app/statistik/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 🎯 | Träna (nav), mål / träffsäkerhet | 9 | `apps/mobile/app/(tabs)/_layout.tsx` (1)<br>`apps/mobile/app/(tabs)/profil.tsx` (1)<br>`apps/mobile/app/(tabs)/statistik.tsx` (1)<br>`apps/mobile/app/(tabs)/traning.tsx` (1)<br>`apps/web/app/page.tsx` (1)<br>`apps/web/app/profil/page.tsx` (1)<br>`apps/web/app/statistik/page.tsx` (1)<br>`apps/web/app/traning/page.tsx` (1)<br>`apps/web/components/AppShell.tsx` (1) |
| 🍀 | Lyckohälsning till vän | 8 | `apps/mobile/app/(tabs)/hem.tsx` (1)<br>`apps/mobile/app/(tabs)/vanner.tsx` (3)<br>`apps/web/app/hem/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (3) |
| 👥 | Vänner (nav) | 6 | `apps/mobile/app/(tabs)/_layout.tsx` (1)<br>`apps/mobile/app/(tabs)/hem.tsx` (1)<br>`apps/mobile/app/(tabs)/vanner.tsx` (1)<br>`apps/web/app/hem/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (1)<br>`apps/web/components/AppShell.tsx` (1) |
| ⚔️ | Tävlingar mot vänner | 6 | `apps/mobile/app/(tabs)/hem.tsx` (1)<br>`apps/mobile/app/(tabs)/vanner.tsx` (2)<br>`apps/web/app/hem/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (2) |
| 📜 | Prestation "scroll" (fullständigt prov), provpass | 6 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/app/(tabs)/statistik.tsx` (1)<br>`apps/mobile/app/(tabs)/traning.tsx` (1)<br>`apps/web/app/statistik/page.tsx` (1)<br>`apps/web/app/traning/page.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 📈 | Statistik (nav), utveckling | 5 | `apps/mobile/app/(tabs)/_layout.tsx` (1)<br>`apps/mobile/app/resultat/[id].tsx` (1)<br>`apps/web/app/page.tsx` (1)<br>`apps/web/app/pass/[id]/resultat/page.tsx` (1)<br>`apps/web/components/AppShell.tsx` (1) |
| ☀️ | Prestation "sun" (dagens utmaning) | 5 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/app/(tabs)/hem.tsx` (1)<br>`apps/web/app/hem/page.tsx` (1)<br>`apps/web/app/traning/page.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| ⏱ | Tid / tidtagning | 5 | `apps/mobile/app/(tabs)/vanner.tsx` (1)<br>`apps/mobile/app/pass/[id].tsx` (2)<br>`apps/web/app/pass/[id]/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (1) |
| 📅 | Veckoduell, datum | 5 | `apps/mobile/app/(tabs)/vanner.tsx` (2)<br>`apps/web/app/profil/page.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (2) |
| 🧊 | Streak-frys | 4 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/app/(tabs)/hem.tsx` (1)<br>`apps/web/app/hem/page.tsx` (1)<br>`apps/web/app/progression/page.tsx` (1) |
| 🏅 | Medalj / prestationer | 4 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/app/(tabs)/statistik.tsx` (1)<br>`apps/web/app/statistik/page.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 📚 | Prestation "stack" (antal frågor), övning | 4 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/app/(tabs)/statistik.tsx` (1)<br>`apps/web/app/statistik/page.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| ✕ | Stäng / fel (knapp) | 4 | `apps/mobile/app/pass/[id].tsx` (1)<br>`apps/web/app/pass/[id]/page.tsx` (2)<br>`apps/web/app/vanner/page.tsx` (1) |
| 🤔 | Reflektera med AI | 4 | `apps/mobile/src/Reflect.tsx` (2)<br>`apps/web/components/Reflect.tsx` (2) |
| 🤖 | AI-funktioner | 4 | `apps/mobile/src/AiPractice.tsx` (2)<br>`apps/web/components/AiPractice.tsx` (1)<br>`apps/web/components/QuestionView.tsx` (1) |
| ✨ | Prestation "spark", AI-förklaring | 4 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/mobile/src/Explain.tsx` (1)<br>`apps/web/components/Explain.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 🧭 | Prestation "compass" (alla delprov) | 3 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/web/app/page.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| ✅ | Rätt svar | 3 | `apps/mobile/app/resultat/[id].tsx` (1)<br>`apps/web/app/pass/[id]/resultat/page.tsx` (1)<br>`apps/web/app/statistik/[section]/page.tsx` (1) |
| ❌ | Fel svar | 3 | `apps/mobile/app/resultat/[id].tsx` (1)<br>`apps/web/app/pass/[id]/resultat/page.tsx` (1)<br>`apps/web/app/statistik/[section]/page.tsx` (1) |
| 💪 | Styrka / starkaste delprov | 2 | `apps/mobile/app/(tabs)/statistik.tsx` (1)<br>`apps/web/app/statistik/page.tsx` (1) |
| ⚪ | Obesvarad fråga | 2 | `apps/mobile/app/resultat/[id].tsx` (1)<br>`apps/web/app/pass/[id]/resultat/page.tsx` (1) |
| 🔁 | Repetera fel | 2 | `apps/mobile/app/(tabs)/traning.tsx` (1)<br>`apps/web/app/traning/page.tsx` (1) |
| 🥇 | Plats 1 på topplistan | 2 | `apps/mobile/app/(tabs)/vanner.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (1) |
| 🥈 | Plats 2 | 2 | `apps/mobile/app/(tabs)/vanner.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (1) |
| 🥉 | Plats 3 | 2 | `apps/mobile/app/(tabs)/vanner.tsx` (1)<br>`apps/web/app/vanner/page.tsx` (1) |
| 🔑 | Egen AI-nyckel | 2 | `apps/mobile/src/AiPractice.tsx` (1)<br>`apps/web/components/AiPractice.tsx` (1) |
| ▴ | Visa mindre (pil) | 2 | `apps/mobile/src/QuestionView.tsx` (1)<br>`apps/web/components/QuestionView.tsx` (1) |
| ▾ | Visa mer (pil) | 2 | `apps/mobile/src/QuestionView.tsx` (1)<br>`apps/web/components/QuestionView.tsx` (1) |
| ⭐ | Prestation "star" (felfritt pass) | 2 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 🚀 | Prestation "rocket" (personbästa) | 2 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 👑 | Prestation "crown" (målet nått) | 2 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 🎖️ | Prestation "badge" (nivå) | 2 | `apps/mobile/app/(tabs)/framsteg.tsx` (1)<br>`apps/web/components/ui.tsx` (1) |
| 📊 | Diagram / fördelning | 2 | `apps/mobile/src/NormalCurve.tsx` (1)<br>`apps/web/components/NormalCurve.tsx` (1) |
| 🏠 | Hem (nav) | 2 | `apps/mobile/app/(tabs)/_layout.tsx` (1)<br>`apps/web/components/AppShell.tsx` (1) |
| 🧙 | Profil (nav) – appens figur/maskot | 2 | `apps/mobile/app/(tabs)/_layout.tsx` (1)<br>`apps/web/components/AppShell.tsx` (1) |
| 💡 | Tips / förklaring | 2 | `apps/mobile/src/Explain.tsx` (1)<br>`apps/web/components/Explain.tsx` (1) |
| ⏯️ | Fortsätt pass | 1 | `apps/web/app/hem/page.tsx` (1) |
| ⚠️ | Varning | 1 | `apps/mobile/app/(tabs)/hem.tsx` (1) |

## 5. Förslag till leverans från illustratör

- **Format:** SVG (en färg eller fåtal färger, som kan färgas om via tema) för ikoner; PNG för appikon/startskärm enligt tabellen ovan.
- **Storlek:** ritade på 24×24-rutnät, ska vara läsbara i 16 px och snygga i 64 px.
- **Namn:** använd betydelsen som filnamn, t.ex. `streak.svg`, `freeze.svg`, `cheer.svg`, `duel.svg`, `nav-home.svg`.
- **Licens:** ange att vi får använda dem i appen (även kommersiellt om appen någon gång blir publik).
- När ikonerna finns: lägg dem i en gemensam ikonkomponent (`<Icon name="streak" />`) för webb och mobil, så att resten av koden inte behöver ändras igen.

_Listan gäller koden i december 2026. Sök efter emoji i `apps/` om nya tecken har tillkommit sedan dess._
