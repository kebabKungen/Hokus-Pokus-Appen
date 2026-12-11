'use client';
import { useEffect, useState } from 'react';
import type { AiKeyStatus, AiQuestionOverview, AiSection } from '@hpq/core';
import { AI_INSTRUCTIONS_MAX, AI_KEY_HINTS, AI_PROVIDER_LABELS, AI_PROVIDERS, SECTIONS, type AiProviderId } from '@hpq/types';
import { resetAiEnabled } from '@/components/Explain';
import { getApi } from '@/lib/api';
import { useStartSession } from '@/lib/start';

/** Inställningar: användarens egen AI-nyckel (Claude, ChatGPT eller Gemini). Nyckeln visas aldrig igen efter att den sparats. */
export function AiKeyCard() {
  const [status, setStatus] = useState<AiKeyStatus | null>(null);
  const [provider, setProvider] = useState<AiProviderId>('anthropic');
  const [key, setKey] = useState('');
  const [models, setModels] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi()
      .getAiKey()
      .then((s) => {
        setStatus(s);
        if (s.provider) setProvider(s.provider);
      })
      .catch(() => setStatus(null));
  }, []);

  async function run(action: () => Promise<AiKeyStatus>, ok: string) {
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      setStatus(await action());
      resetAiEnabled();
      setMsg(ok);
      return true;
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Något gick fel');
      return false;
    } finally {
      setBusy(false);
    }
  }
  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (await run(() => getApi().saveAiKey({ provider, apiKey: key.trim() }), 'Nyckeln är kontrollerad och sparad krypterat.')) {
      setKey('');
      setModels(null);
    }
  }
  async function remove() {
    if (!confirm('Ta bort din AI-nyckel? Uppgifter du redan skapat finns kvar.')) return;
    if (await run(() => getApi().deleteAiKey(), 'Nyckeln är borttagen.')) setModels(null);
  }
  async function loadModels() {
    setBusy(true);
    setErr(null);
    try {
      setModels((await getApi().listAiModels()).models);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte hämta modellerna');
    } finally {
      setBusy(false);
    }
  }

  if (!status) return null;
  const hint = AI_KEY_HINTS[provider];
  return (
    <div className="card stack-sm">
      <div className="bold">Egen AI-nyckel</div>
      <p className="small muted">
        Med en egen nyckel från Anthropic (Claude), OpenAI (ChatGPT) eller Google (Gemini) kan du skapa nya
        övningsuppgifter, få förklaringar och reflektera med AI efter fel svar. Kostnaden dras från ditt eget konto hos
        leverantören. Nyckeln sparas krypterad och visas aldrig igen.
      </p>
      {!status.available ? (
        <p className="small muted">Egna AI-nycklar är inte aktiverade på servern.</p>
      ) : status.configured && status.provider ? (
        <div className="stack-sm">
          <div className="row wrap">
            <span className="pill">🔑 {AI_PROVIDER_LABELS[status.provider]} · …{status.last4}</span>
            <button className="btn ghost small" disabled={busy} onClick={remove}>Ta bort</button>
          </div>
          <div className="row wrap small">
            <span className="muted">Modell:</span>
            {models ? (
              <select
                className="input"
                style={{ width: 'auto', minWidth: 200 }}
                value={status.model ?? ''}
                disabled={busy}
                aria-label="AI-modell"
                onChange={(e) => void run(() => getApi().setAiModel(e.target.value), `Modellen är bytt till ${e.target.value}.`)}
              >
                {!models.includes(status.model ?? '') && <option value={status.model ?? ''}>{status.model}</option>}
                {models.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            ) : (
              <>
                <span className="bold">{status.model}</span>
                <button className="btn ghost small" disabled={busy} onClick={loadModels}>Byt modell</button>
              </>
            )}
          </div>
        </div>
      ) : null}
      {status.available && (
        <form className="stack-sm" onSubmit={save}>
          <div className="row wrap" role="radiogroup" aria-label="AI-leverantör">
            {AI_PROVIDERS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={provider === p}
                className={`option ${provider === p ? 'selected' : ''}`}
                style={{ flex: '1 1 140px', justifyContent: 'center' }}
                onClick={() => setProvider(p)}
              >
                {AI_PROVIDER_LABELS[p]}
              </button>
            ))}
          </div>
          <input
            className="input"
            type="password"
            autoComplete="off"
            spellCheck={false}
            placeholder={`${status.configured ? 'Byt till en ny nyckel' : 'Nyckel'} (${hint.prefix}…)`}
            value={key}
            onChange={(e) => setKey(e.target.value)}
            aria-label={`API-nyckel för ${AI_PROVIDER_LABELS[provider]}`}
          />
          <p className="xs muted" style={{ margin: 0 }}>Skapa en nyckel på {hint.where}. Den förvalda modellen kan bytas efteråt.</p>
          <button className="btn secondary" disabled={busy || key.trim().length < 20}>{busy ? 'Kontrollerar…' : 'Spara nyckel'}</button>
        </form>
      )}
      {err && <p className="error" role="alert">{err}</p>}
      {msg && <p className="small bold" role="status" style={{ color: 'var(--c-success)' }}>{msg}</p>}
    </div>
  );
}

/** Inställningar: hur användarens AI ska bete sig (gäller förklaringar, reflektion och AI-uppgifter). */
export function AiInstructionsCard() {
  const [text, setText] = useState<string | null>(null);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    getApi()
      .getAiInstructions()
      .then((r) => {
        setText(r.instructions);
        setSaved(r.instructions);
      })
      .catch(() => setText(null));
  }, []);
  if (text === null) return null;
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    setErr(null);
    try {
      const r = await getApi().saveAiInstructions(text ?? '');
      setText(r.instructions);
      setSaved(r.instructions);
      setMsg(r.instructions ? 'Sparat. AI:n följer dina önskemål från och med nu.' : 'Instruktionen är borttagen.');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte spara');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form className="card stack-sm" onSubmit={save}>
      <label className="bold" htmlFor="ai-instructions">Din AI</label>
      <p className="small muted" style={{ margin: 0 }}>
        Beskriv hur AI:n ska förklara och prata med dig. Det gäller förklaringar, reflektion och AI-uppgifter. Facit
        ändras aldrig av det du skriver här.
      </p>
      <textarea
        id="ai-instructions"
        className="input"
        rows={4}
        maxLength={AI_INSTRUCTIONS_MAX}
        placeholder="T.ex. Förklara kort och använd vardagliga exempel. Ställ en fråga i taget."
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <div className="row between">
        <span className="xs muted">{text.length}/{AI_INSTRUCTIONS_MAX}</span>
        <button className="btn secondary small" disabled={busy || text.trim() === saved}>{busy ? 'Sparar…' : 'Spara'}</button>
      </div>
      {err && <p className="error" role="alert">{err}</p>}
      {msg && <p className="small bold" role="status" style={{ color: 'var(--c-success)' }}>{msg}</p>}
    </form>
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
          ? section === 'ELF'
            ? `En ny ELF-text med ${r.created} frågor skapad${r.rejected ? ` (${r.rejected} frågor förkastades av kontrollen)` : ''}.`
            : `${r.created} nya uppgifter skapade${r.rejected ? ` (${r.rejected} förkastades av kontrollen)` : ''}.`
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
    <div className="card stack" id="ai-ovning">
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
          {busy
            ? 'Skapar och kontrollerar uppgifter… (kan ta en minut)'
            : section === 'ELF'
              ? 'Skapa en ny ELF-text med frågor'
              : `Skapa 5 nya ${SECTIONS[section].label}-uppgifter`}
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
