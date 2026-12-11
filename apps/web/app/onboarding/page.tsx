'use client';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { findProgram, formatHp, programTarget } from '@hpq/types';
import { ProgramSelect } from '@/components/Admission';
import { AppShell } from '@/components/AppShell';
import { Speech } from '@/components/Mascot';
import { Bar } from '@/components/ui';
import { getApi } from '@/lib/api';

const TARGETS = [0.8, 1.0, 1.2, 1.4, 1.5, 1.6, 1.7, 1.8, 1.9, 2.0];
const GOALS = [
  { n: 5, label: 'Lugnt', sub: '5 frågor/dag' },
  { n: 10, label: 'Lagom', sub: '10 frågor/dag' },
  { n: 20, label: 'Seriöst', sub: '20 frågor/dag' },
  { n: 40, label: 'Intensivt', sub: '40 frågor/dag' },
];

export default function Onboarding() {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [username, setUsername] = useState('');
  const [target, setTarget] = useState(1.5);
  const [program, setProgram] = useState<string | null>(null);
  const [examDate, setExamDate] = useState('');
  const [goal, setGoal] = useState(10);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function finish() {
    setBusy(true);
    setError(null);
    try {
      await getApi().updateProfile({
        ...(username ? { username } : {}),
        targetScore: target,
        ...(program ? { targetProgram: program } : {}),
        examDate: examDate || null,
        dailyGoalQuestions: goal,
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        onboardingCompleted: true,
      });
      router.replace('/hem');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Något gick fel');
      setStep(0);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell nav={false}>
      <div className="stack">
        <Bar value={(step + 1) / 4} label="Steg i introduktionen" />
        {step === 0 && (
          <>
            <Speech mood="celebrate">Hej! Jag är Pokus. Vad ska jag kalla dig?</Speech>
            <label className="field">
              Användarnamn
              <input className="input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="t.ex. trollkarlen_99" maxLength={24} />
            </label>
            {error && <p className="error">{error}</p>}
            <button className="btn block" onClick={() => setStep(1)}>Fortsätt</button>
          </>
        )}
        {step === 1 && (
          <>
            <Speech>Vilket resultat siktar du på?</Speech>
            <label className="field">
              Välj ett program – så sätter vi målet åt dig
              <ProgramSelect
                value={program}
                onChange={(c) => {
                  setProgram(c);
                  const p = findProgram(c);
                  if (p) setTarget(programTarget(p));
                }}
              />
            </label>
            {program && (
              <p className="small" role="status">
                Ditt mål: <b>{formatHp(target)}</b> (gränsen {formatHp(findProgram(program)!.hpCutoff)} + 0,20 i marginal).
              </p>
            )}
            <p className="small muted">Eller välj målet själv:</p>
            <div className="grid2" style={{ gridTemplateColumns: 'repeat(5, 1fr)' }}>
              {TARGETS.map((t) => (
                <button key={t} className={`option ${target === t ? 'selected' : ''}`} style={{ justifyContent: 'center', fontWeight: 800 }} onClick={() => {
                  setTarget(t);
                  setProgram(null);
                }}>
                  {formatHp(t)}
                </button>
              ))}
            </div>
            <button className="btn block" onClick={() => setStep(2)}>Fortsätt</button>
          </>
        )}
        {step === 2 && (
          <>
            <Speech>När skriver du provet? (Du kan hoppa över.)</Speech>
            <input className="input" type="date" value={examDate} onChange={(e) => setExamDate(e.target.value)} />
            <button className="btn block" onClick={() => setStep(3)}>{examDate ? 'Fortsätt' : 'Hoppa över'}</button>
          </>
        )}
        {step === 3 && (
          <>
            <Speech>Hur mycket vill du träna varje dag?</Speech>
            <div className="stack-sm">
              {GOALS.map((g) => (
                <button key={g.n} className={`option ${goal === g.n ? 'selected' : ''}`} onClick={() => setGoal(g.n)}>
                  <span className="bold">{g.label}</span>
                  <span className="spacer" />
                  <span className="muted">{g.sub}</span>
                </button>
              ))}
            </div>
            <button className="btn block" disabled={busy} onClick={finish}>{busy ? 'Sparar…' : 'Börja träna'}</button>
          </>
        )}
        {step > 0 && (
          <button className="btn ghost" onClick={() => setStep(step - 1)}>Tillbaka</button>
        )}
      </div>
    </AppShell>
  );
}
