'use client';
import { useEffect, useState } from 'react';
import type { AiKeyStatus, AiQuestionOverview, AiSection } from '@hpq/core';
import { SECTIONS } from '@hpq/types';
import { getApi } from '@/lib/api';
import { useStartSession } from '@/lib/start';

/** Inställningar: användarens egen Anthropic-nyckel. Nyckeln visas aldrig igen efter att den sparats. */
export function AiKeyCard() {
  const [status, setStatus] = useState<AiKeyStatus | null>(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi().getAiKey().then(setStatus).catch(() => setStatus(null));
  }, []);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      setStatus(await getApi().saveAiKey(key.trim()));
      setKey('');
      setMsg('Nyckeln är kontrollerad och sparad krypterat.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte spara nyckeln');
    } finally {
      setBusy(false);
    }
  }
  async function remove() {
    if (!confirm('Ta bort din AI-nyckel? Uppgifter du redan skapat finns kvar.')) return;
    setBusy(true);
    try {
      setStatus(await getApi().deleteAiKey());
      setMsg('Nyckeln är borttagen.');
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  return (
    <div className="card stack-sm">
      <div className="bold">Egen AI-nyckel</div>
      <p className="small muted">
        Med en egen nyckel från Anthropic (Claude) kan du skapa nya övningsuppgifter när du gjort alla i banken, och få
        förklaringar. Kostnaden dras från ditt eget Anthropic-konto. Nyckeln sparas krypterad och visas aldrig igen.
      </p>
      {!status.available ? (
        <p className="small muted">Egna AI-nycklar är inte aktiverade på servern.</p>
      ) : status.configured ? (
        <div className="row wrap">
          <span className="pill">🔑 Sparad (…{status.last4})</span>
          <button className="btn ghost small" disabled={busy} onClick={remove}>Ta bort</button>
        </div>
      ) : null}
      {status.available && (
        <form className="stack-sm" onSubmit={save}>
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={status.configured ? 'Byt till en ny nyckel (sk-ant-…)' : 'sk-ant-…'}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-label="Anthropic API-nyckel"
          />
          <button className="btn secondary" disabled={busy || key.trim().length < 20}>{busy ? 'Kontrollerar…' : 'Spara nyckel'}</button>
        </form>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      {msg && <p className="small bold" role="status" style={{ color: 'var(--c-success)' }}>{msg}</p>}
    </div>
  );
}

/** Träna: skapa egna AI-uppgifter och öva på dem. */
export function AiPracticeCard() {
  const { start, busy: starting, error: startError } = useStartSession();
  const [key, setKey] = useState<AiKeyStatus | null>(null);
  const [overview, setOverview] = useState<AiQuestionOverview | null>(null);
  const [section, setSection] = useState<AiSection>('XYZ');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi().getAiKey().then(setKey).catch(() => setKey(null));
    getApi().aiQuestions().then(setOverview).catch(() => setOverview(null));
  }, []);
  if (!key?.available || !overview) return null;

  async function generate() {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await getApi().generateAiQuestions({ section, count: 5 });
      setOverview((o) => (o ? { ...o, bySection: r.bySection, total: Object.values(r.bySection).reduce((a, b) => a + b, 0) } : o));
      setMsg(
        r.created > 0
          ? `${r.created} nya uppgifter skapade${r.rejected ? ` (${r.rejected} förkastades av kontrollen)` : ''}.`
          : `Inga uppgifter klarade kontrollen${r.reasons.length ? ` (${r.reasons.join(', ')})` : ''}. Försök igen.`,
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte skapa uppgifter');
    } finally {
      setBusy(false);
    }
  }
  const have = overview.bySection[section] ?? 0;
  return (
    <div className="card stack">
      <div className="row">
        <span style={{ fontSize: 28 }}>🤖</span>
        <div className="spacer">
          <div className="bold">AI-övning</div>
          <div className="small muted">Egna uppgifter skrivna av AI. Hålls skilda från riktiga prov och räknas inte in i statistik eller poäng.</div>
        </div>
      </div>
      <div className="grid4">
        {overview.sections.map((s) => (
          <button key={s} className={`option ${section === s ? 'selected' : ''}`} style={{ flexDirection: 'column', alignItems: 'center', gap: 2 }} aria-pressed={section === s} onClick={() => setSection(s)}>
            <span className="bold">{SECTIONS[s].label}</span>
            <span className="xs muted">{overview.bySection[s] ?? 0} st</span>
          </button>
        ))}
      </div>
      {!key.configured ? (
        <p className="small muted">Lägg in din egen AI-nyckel under <a href="/installningar">Inställningar</a> för att skapa uppgifter.</p>
      ) : (
        <button className="btn secondary" disabled={busy} onClick={generate}>
          {busy ? 'Skapar och kontrollerar uppgifter… (kan ta en minut)' : `Skapa 5 nya ${SECTIONS[section].label}-uppgifter`}
        </button>
      )}
      <button className="btn" disabled={starting || have === 0} onClick={() => start({ mode: 'ai_practice', sections: [section], questionCount: Math.min(10, have) || 1 })}>
        Öva på mina {SECTIONS[section].label}-uppgifter ({have})
      </button>
      {msg && <p className="small bold" role="status">{msg}</p>}
      {(err || startError) && <p className="error" role="alert">{err ?? startError}</p>}
    </div>
  );
}
