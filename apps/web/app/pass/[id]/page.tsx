'use client';
import { useParams, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MASCOT_LINES, pickLine } from '@hpq/brand';
import { adaptiveSummary, OfflineError, uuid } from '@hpq/core';
import { formatClock, type AchievementUnlock, type AnswerEvent, type SessionPayload } from '@hpq/types';
import { AppShell } from '@/components/AppShell';
import { Mascot } from '@/components/Mascot';
import { useAiEnabled } from '@/components/Explain';
import { QuestionView } from '@/components/QuestionView';
import { Reflect } from '@/components/Reflect';
import { AchievementToasts, Bar, ErrorBox, Loading } from '@/components/ui';
import { getApi, getOutbox } from '@/lib/api';
import { useData } from '@/lib/use-data';

const MAX_TIME_MS = 60 * 60 * 1000;

function useCountdown(deadline: number | null, onExpire: () => void) {
  const [left, setLeft] = useState<number | null>(null);
  const fired = useRef(false);
  useEffect(() => {
    if (deadline === null) return;
    fired.current = false;
    const tick = () => {
      const l = Math.max(0, Math.round((deadline - Date.now()) / 1000));
      setLeft(l);
      if (l === 0 && !fired.current) {
        fired.current = true;
        onExpire();
      }
    };
    tick();
    const t = setInterval(tick, 1000);
    return () => clearInterval(t);
  }, [deadline, onExpire]);
  return left;
}

function Timer({ left }: { left: number | null }) {
  if (left === null) return null;
  return <span className={`timer pill ${left < 60 ? 'low' : ''}`} aria-live={left < 60 ? 'polite' : 'off'}>⏱ {formatClock(left)}</span>;
}

/* ------------------------------------------------------------------ */
/* Övningsläge: direkt feedback efter varje fråga.                     */
/* ------------------------------------------------------------------ */
function PracticePlayer({ s }: { s: SessionPayload }) {
  const router = useRouter();
  const api = getApi();
  const qById = useMemo(() => new Map(s.questions.map((q) => [q.id, q])), [s]);
  const order = useMemo(() => s.items.map((i) => i.questionId).filter((id) => qById.has(id)), [s, qById]);
  const [done, setDone] = useState<Set<string>>(() => new Set(Object.keys(s.answered)));
  const [index, setIndex] = useState(() => Math.max(0, order.findIndex((id) => !(id in s.answered))));
  const [selected, setSelected] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ ok: boolean; correct: string; xp: number; offline?: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [xp, setXp] = useState(0);
  const [toasts, setToasts] = useState<AchievementUnlock[]>([]);
  const shownAt = useRef(Date.now());
  const ai = useAiEnabled();
  const q = qById.get(order[index] ?? '');
  const passage = q?.passageId ? s.passages.find((p) => p.id === q.passageId) : undefined;

  const finish = useCallback(async () => {
    setBusy(true);
    try {
      await getOutbox().flush((ev) => api.submitAnswers(ev));
      await api.finishSession(s.id);
      router.replace(`/pass/${s.id}/resultat`);
    } catch (e) {
      setError(e instanceof OfflineError ? 'Du är offline. Dina svar är sparade och skickas när du är online igen.' : e instanceof Error ? e.message : 'Fel');
      setBusy(false);
    }
  }, [api, router, s.id]);

  const deadline = s.config.timeLimitSec ? Date.parse(s.startedAt) + s.config.timeLimitSec * 1000 : null;
  const left = useCountdown(deadline, finish);

  useEffect(() => {
    shownAt.current = Date.now();
  }, [index]);

  if (!q || done.size >= order.length) {
    return (
      <div className="stack center" style={{ paddingTop: 48 }}>
        <Mascot mood="celebrate" size={120} bob />
        <h2>Alla frågor besvarade!</h2>
        {error && <p className="error">{error}</p>}
        <button className="btn block" disabled={busy} onClick={finish}>{busy ? 'Räknar…' : 'Se resultat'}</button>
      </div>
    );
  }

  async function check() {
    if (!q || !selected) return;
    setBusy(true);
    setError(null);
    const ev: AnswerEvent = {
      id: uuid(),
      sessionId: s.id,
      questionId: q.id,
      questionVersion: q.version,
      selectedOptionId: selected,
      timeSpentMs: Math.min(MAX_TIME_MS, Date.now() - shownAt.current),
      answeredAt: new Date().toISOString(),
    };
    try {
      const r = await api.submitAnswers([ev]);
      const g = r.graded[0]!;
      setFeedback({ ok: g.isCorrect, correct: g.correctOptionId, xp: g.xpAwarded });
      setXp((x) => x + r.xpGained);
      if (r.newAchievements.length) setToasts(r.newAchievements);
    } catch (e) {
      if (e instanceof OfflineError) {
        await getOutbox().enqueue(ev);
        setFeedback({ ok: false, correct: '', xp: 0, offline: true });
      } else {
        setError(e instanceof Error ? e.message : 'Fel');
      }
    } finally {
      setBusy(false);
    }
  }

  function next() {
    setDone((d) => new Set(d).add(q!.id));
    setFeedback(null);
    setSelected(null);
    const nextIndex = order.findIndex((id, i) => i > index && !done.has(id));
    if (nextIndex === -1) void finish();
    else setIndex(nextIndex);
  }

  async function quit() {
    if (!confirm('Vill du avsluta passet? Besvarade frågor sparas.')) return;
    if (done.size === 0) {
      await api.abandonSession(s.id).catch(() => undefined);
      router.replace('/hem');
    } else {
      await finish();
    }
  }

  return (
    <div className="stack">
      <AchievementToasts items={toasts} />
      <div className="row">
        <button className="btn ghost small" onClick={quit} aria-label="Avsluta passet">✕</button>
        <div className="spacer"><Bar value={done.size / order.length} label="Framsteg i passet" /></div>
        <Timer left={left} />
        {xp > 0 && <span className="pill xp">+{xp} XP</span>}
      </div>
      <QuestionView
        question={q}
        passage={passage}
        selected={selected}
        onSelect={(id) => !feedback && setSelected(id)}
        reveal={feedback && !feedback.offline ? { correctOptionId: feedback.correct } : null}
        disabled={!!feedback || busy}
      />
      {error && <p className="error" role="alert">{error}</p>}
      {feedback && !feedback.ok && !feedback.offline && ai && q.provenance !== 'AI_GENERATED' && (
        <Reflect key={q.id} sessionId={s.id} questionId={q.id} />
      )}
      {!feedback ? (
        <button className="btn block" disabled={!selected || busy} onClick={check}>
          {busy ? 'Rättar…' : 'Kontrollera'}
        </button>
      ) : (
        <div className={`feedback ${feedback.ok ? 'ok' : 'bad'}`} role="status">
          <div className="row" style={{ marginBottom: 12 }}>
            <Mascot mood={feedback.ok ? 'celebrate' : 'encourage'} size={52} />
            <div className="spacer">
              <div className="bold" style={{ fontSize: 20 }}>
                {feedback.offline
                  ? 'Sparat offline'
                  : feedback.ok
                    ? pickLine(MASCOT_LINES.correct, index)
                    : pickLine(MASCOT_LINES.wrong, index)}
              </div>
              {feedback.offline ? (
                <div className="small">Svaret rättas när du är online igen.</div>
              ) : (
                !feedback.ok && (
                  <div className="small">
                    Rätt svar: <strong>{q.options.find((o) => o.id === feedback.correct)?.label}</strong>
                  </div>
                )
              )}
            </div>
            {feedback.xp > 0 && <span className="pill xp pop">+{feedback.xp} XP</span>}
          </div>
          <button className={`btn block ${feedback.ok || feedback.offline ? 'success' : 'danger'}`} onClick={next} autoFocus>
            Fortsätt
          </button>
        </div>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Provläge: provpass med egen tid, svar kan ändras, rättas vid slutet. */
/* ------------------------------------------------------------------ */
interface ExamDraft {
  answers: Record<string, string | null>;
  times: Record<string, number>;
  pass: number;
  passStartedAt: number | null;
}

function ExamPlayer({ s }: { s: SessionPayload }) {
  const router = useRouter();
  const api = getApi();
  const key = `hpq.exam.${s.id}`;
  const passes = s.passes ?? [{ pass: 1, part: 'verbal' as const, minutes: Math.round((s.config.timeLimitSec ?? 3300) / 60) }];
  const [draft, setDraft] = useState<ExamDraft>(() => {
    try {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw) as ExamDraft;
    } catch {}
    return { answers: {}, times: {}, pass: passes[0]!.pass, passStartedAt: null };
  });
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const shownAt = useRef(Date.now());
  useEffect(() => localStorage.setItem(key, JSON.stringify(draft)), [draft, key]);

  const passInfo = passes.find((p) => p.pass === draft.pass) ?? passes[0]!;
  const passIdx = passes.indexOf(passInfo);
  const items = s.items.filter((i) => (i.pass ?? 1) === passInfo.pass);
  const q = s.questions.find((x) => x.id === items[index]?.questionId);
  const passage = q?.passageId ? s.passages.find((p) => p.id === q.passageId) : undefined;

  const track = useCallback(() => {
    if (!q) return;
    const spent = Date.now() - shownAt.current;
    shownAt.current = Date.now();
    setDraft((d) => ({ ...d, times: { ...d.times, [q.id]: (d.times[q.id] ?? 0) + spent } }));
  }, [q]);

  const submitAll = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const events: AnswerEvent[] = s.items
        .filter((i) => !(i.questionId in s.answered))
        .map((i) => {
          const question = s.questions.find((x) => x.id === i.questionId)!;
          return {
            id: uuid(),
            sessionId: s.id,
            questionId: i.questionId,
            questionVersion: question.version,
            selectedOptionId: draft.answers[i.questionId] ?? null,
            timeSpentMs: Math.min(MAX_TIME_MS, Math.round(draft.times[i.questionId] ?? 0)),
            answeredAt: new Date().toISOString(),
          };
        });
      for (let i = 0; i < events.length; i += 100) await api.submitAnswers(events.slice(i, i + 100));
      await api.finishSession(s.id);
      localStorage.removeItem(key);
      router.replace(`/pass/${s.id}/resultat`);
    } catch (e) {
      setError(e instanceof OfflineError ? 'Du är offline. Provet är sparat på enheten – försök igen när du har nät.' : e instanceof Error ? e.message : 'Fel');
      setBusy(false);
    }
  }, [api, draft, key, router, s]);

  const endPass = useCallback(() => {
    track();
    const nextPass = passes[passIdx + 1];
    if (nextPass) {
      setDraft((d) => ({ ...d, pass: nextPass.pass, passStartedAt: null }));
      setIndex(0);
    } else {
      void submitAll();
    }
  }, [passIdx, passes, submitAll, track]);

  const deadline = draft.passStartedAt ? draft.passStartedAt + passInfo.minutes * 60 * 1000 : null;
  const left = useCountdown(deadline, endPass);

  if (!draft.passStartedAt) {
    const answered = Object.values(draft.answers).filter(Boolean).length;
    return (
      <div className="stack center" style={{ paddingTop: 32 }}>
        <Mascot mood={passIdx === 0 ? 'happy' : 'sleepy'} size={110} />
        <h2>{passIdx === 0 ? 'Redo för provet?' : 'Paus'}</h2>
        {passIdx > 0 && <p className="muted">Du har besvarat {answered} uppgifter hittills. Ta en paus innan nästa provpass.</p>}
        <div className="card">
          <div className="bold">Provpass {passIdx + 1} av {passes.length}</div>
          <div className="muted">
            {passInfo.part === 'verbal' ? 'Verbal del' : 'Kvantitativ del'} · {items.length} uppgifter · {passInfo.minutes} minuter
          </div>
        </div>
        <p className="small muted">Du får inget besked om rätt eller fel förrän provet är inlämnat. Du kan ändra dina svar inom provpasset.</p>
        <button className="btn block" onClick={() => { shownAt.current = Date.now(); setDraft((d) => ({ ...d, passStartedAt: Date.now() })); }}>
          Starta provpass {passIdx + 1}
        </button>
        {error && <p className="error">{error}</p>}
        {passIdx > 0 && (
          <button className="btn ghost" disabled={busy} onClick={submitAll}>Lämna in hela provet nu</button>
        )}
      </div>
    );
  }
  if (!q) return <ErrorBox message="Frågan kunde inte laddas" />;

  const go = (i: number) => {
    track();
    setIndex(Math.max(0, Math.min(items.length - 1, i)));
  };
  const answeredInPass = items.filter((i) => draft.answers[i.questionId]).length;

  return (
    <div className="stack">
      <div className="row">
        <span className="bold small">Provpass {passIdx + 1}/{passes.length}</span>
        <div className="spacer"><Bar value={answeredInPass / items.length} label="Besvarade i provpasset" /></div>
        <Timer left={left} />
      </div>
      <div className="small muted">Uppgift {index + 1} av {items.length}</div>
      <QuestionView
        question={q}
        passage={passage}
        selected={draft.answers[q.id] ?? null}
        onSelect={(id) => setDraft((d) => ({ ...d, answers: { ...d.answers, [q.id]: d.answers[q.id] === id ? null : id } }))}
      />
      <div className="row">
        <button className="btn secondary" disabled={index === 0} onClick={() => go(index - 1)}>‹ Föregående</button>
        <div className="spacer" />
        {index < items.length - 1 ? (
          <button className="btn" onClick={() => go(index + 1)}>Nästa ›</button>
        ) : (
          <button className="btn success" disabled={busy} onClick={() => confirm('Lämna in provpasset? Du kan inte gå tillbaka.') && endPass()}>
            Lämna in provpass
          </button>
        )}
      </div>
      <details className="card">
        <summary className="bold" style={{ cursor: 'pointer' }}>Översikt ({answeredInPass}/{items.length} besvarade)</summary>
        <div className="row wrap" style={{ marginTop: 12, gap: 6 }}>
          {items.map((it, i) => (
            <button
              key={it.questionId}
              className={`option ${draft.answers[it.questionId] ? 'selected' : ''}`}
              style={{ width: 44, justifyContent: 'center', padding: 8 }}
              onClick={() => go(i)}
              aria-label={`Uppgift ${i + 1}${draft.answers[it.questionId] ? ', besvarad' : ''}`}
            >
              {i + 1}
            </button>
          ))}
        </div>
      </details>
      {error && <p className="error">{error}</p>}
    </div>
  );
}

function Player() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { data, error, loading, reload } = useData(() => getApi().getSession(id), [id]);
  useEffect(() => {
    if (data?.state === 'completed') router.replace(`/pass/${id}/resultat`);
    if (data?.state === 'abandoned') router.replace('/hem');
  }, [data, id, router]);
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  if (data.state === 'completed' || data.state === 'abandoned') return <Loading />;
  return (
    <>
      {data.bankExhausted && <ExhaustedNote mode={data.mode} />}
      {adaptiveSummary(data.adaptive) && (
        <div className="small muted" role="note" style={{ marginBottom: 8 }}>
          🎚️ {adaptiveSummary(data.adaptive)}
        </div>
      )}
      {data.config.immediateFeedback ? <PracticePlayer s={data} /> : <ExamPlayer s={data} />}
    </>
  );
}

/** Visas när alla frågor i valda delprov redan besvarats nyligen. */
function ExhaustedNote({ mode }: { mode: SessionPayload['mode'] }) {
  const [open, setOpen] = useState(true);
  if (!open) return null;
  return (
    <div className="card row" role="status" style={{ marginBottom: 12, alignItems: 'flex-start' }}>
      <div className="spacer small">
        <b>Du har gjort alla uppgifter i de här delproven nyligen.</b>{' '}
        {mode === 'ai_practice'
          ? 'Skapa fler AI-uppgifter under Träna för att få nya.'
          : 'Uppgifterna du får nu är repetition. Vill du ha nya kan du skapa AI-uppgifter under Träna, eller välja fler delprov.'}
      </div>
      <button className="btn ghost small" onClick={() => setOpen(false)} aria-label="Stäng">✕</button>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell nav={false}>
      <Player />
    </AppShell>
  );
}
