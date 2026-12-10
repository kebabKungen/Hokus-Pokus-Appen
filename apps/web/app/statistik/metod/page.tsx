import { CURRENT_SCORING_MODEL } from '@hpq/scoring';
import Link from 'next/link';

export const metadata = { title: 'Så räknas HP-estimatet' };

export default function Method() {
  return (
    <main className="shell stack">
      <Link href="/statistik">← Tillbaka</Link>
      <h1>Så räknas HP-estimatet</h1>
      <p>
        Estimatet är en <strong>uppskattning</strong>, inte ett officiellt resultat. Det bygger på alla dina svar och beräknas
        på servern med modellversion <code>{CURRENT_SCORING_MODEL.version}</code>.
      </p>
      <ol className="stack-sm">
        <li>För varje delprov skattas din förmåga med en statistisk modell (IRT) som tar hänsyn till att man kan gissa rätt (1 av 4 eller 5).</li>
        <li>Delproven i samma del (verbal/kvantitativ) lånar styrka av varandra, så att få svar i ett delprov inte ger orimliga resultat.</li>
        <li>Nyare svar väger tyngre än äldre. Misstänkt snabba gissningar väger mindre. Svar från hela prov väger lite mer.</li>
        <li>Förmågan räknas om till en förväntad råpoäng på ett helt prov och sedan till normerad poäng (0,00–2,00) med provens normeringstabeller.</li>
        <li>Osäkerheten simuleras (Monte Carlo). Intervallet visar var ditt resultat troligen hamnar (80 %).</li>
      </ol>
      <p>
        <strong>Säkerhet</strong> beror på hur många svar du har, hur väl alla delprov är täckta och om officiella
        normeringstabeller finns. Ett resultat från ett helt, autentiskt prov normerat med dess officiella tabell visas separat och
        blandas aldrig ihop med estimatet.
      </p>
      <p>
        <strong>Jämförelsen med provdeltagarna</strong> bygger på UHR:s normeringstabeller, som anger hur många som fick varje
        normerad poäng på varje provdel, samt snitt och standardavvikelse. Proven slås ihop viktat efter antal deltagare. Färgerna
        visar hur långt från snittet poängen ligger, mätt i standardavvikelser. Andelen &quot;bättre än&quot; räknas på den
        verkliga fördelningen och är ungefärlig, eftersom ditt estimat är osäkert.
      </p>
    </main>
  );
}
