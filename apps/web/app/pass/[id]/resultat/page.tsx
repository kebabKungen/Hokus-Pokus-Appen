'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { SECTIONS, SESSION_MODE_LABELS, formatDuration, formatHp, formatHpDelta, formatPercent, type SectionCode } from '@hpq/types';
import type { SavedQuestionIds } from '@hpq/core';
import { AppShell } from '@/components/AppShell';
import { Reflect } from '@/components/Reflect';
import { Explain, useAiEnabled } from '@/components/Explain';
import { Mascot } from '@/components/Mascot';
import { Celebration } from '@/components/Avatar';
import { QuestionView } from '@/components/QuestionView';
import { SaveQuestion } from '@/components/SaveQuestion';
import { AchievementToasts, Bar, ErrorBox, Loading, SectionPill, iconFor } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useStartSession } from '@/lib/start';
import { useData } from '@/lib/use-data';

function Result() {
  const { id } = useParams<{ id: string }>();
  const { data, error, loading, reload } = useData(async () => {
    const api = getApi();
    const [result, session, profile, saved] = await Promise.all([
      api.getSessionResult(id),
      api.getSession(id),
      api.getProfile().catch(() => null),
      api.getSavedIds().catch((): SavedQuestionIds => ({ questionIds: [], withExplanation: [] })),
    ]);
    return { result, session, profile, saved };
  }, [id]);
  const { start, busy } = useStartSession();
  const [open, setOpen] = useState<string | null>(null);
  const [onlyWrong, setOnlyWrong] = useState(false);
  // Sparade frågor (issue #14): ändringar sedan sidan laddades, och frågor med hämtad förklaring.
  const [savedNow, setSavedNow] = useState<Record<string, { saved: boolean; withExplanation: boolean }>>({});
  const [explained, setExplained] = useState<Set<string>>(new Set());
  const ai = useAiEnabled();
  if (loading && !data) return <Loading />;
  if (error || !data) return <ErrorBox message={error ?? ''} retry={reload} />;
  const { result: r, session: s } = data;
  const acc = r.answered ? r.correct / r.answered : 0;
  const mood = acc >= 0.8 ? 'celebrate' : acc >= 0.5 ? 'happy' : 'encourage';
  const review = onlyWrong ? r.review.filter((x) => !x.isCorrect) : r.review;

  return (
    <div className="stack">
      <AchievementToasts items={r.newAchievements} />
      {r.answered > 0 && <Celebration code={data.profile?.cosmetics.animation} />}
      <div className="center stack-sm pop">
        <Mascot mood={mood} size={120} />
        <h1>{acc >= 0.8 ? 'Fantastiskt!' : acc >= 0.5 ? 'Bra jobbat!' : 'Varje fråga gör dig bättre!'}</h1>
        <p className="muted">{SESSION_MODE_LABELS[r.mode]}</p>
      </div>
      <div className="grid2">
        <div className="card center">
          <div className="big">{r.correct}/{r.answered}</div>
          <div className="small muted">rätt ({formatPercent(acc)})</div>
        </div>
        <div className="card center">
          <div className="big" style={{ color: 'var(--c-xp)' }}>+{r.xpGained}</div>
          <div className="small muted">XP</div>
          {(r.bonusGained ?? 0) > 0 && (
            <div className="xs bold" style={{ color: 'var(--c-streak)' }} title="Streakbonus – går till ditt saldo i butiken, inte till nivå eller topplistor">
              🔥 +{r.bonusGained} streakbonus till butiken
            </div>
          )}
        </div>
      </div>
      {r.official && (
        <div className="card accent stack-sm">
          <div className="bold">Provresultat</div>
          {r.official.normedTotal !== null ? (
            <>
              <div className="big">{formatHp(r.official.normedTotal)}</div>
              <div className="small">
                Verbal {formatHp(r.official.normedVerbal)} ({r.official.rawVerbal} rätt) · Kvantitativ {formatHp(r.official.normedQuant)} ({r.official.rawQuant} rätt)
              </div>
              <p className="xs muted">Normerat med provets officiella normeringstabell.</p>
            </>
          ) : (
            <>
              {/* Delar som är kompletta normeras var för sig, t.ex. kvantitativ del när ELF saknas. */}
              {(['verbal', 'quant'] as const).map((part) => {
                const normed = part === 'verbal' ? r.official!.normedVerbal : r.official!.normedQuant;
                const raw = part === 'verbal' ? r.official!.rawVerbal : r.official!.rawQuant;
                return (
                  <div key={part} className="small">
                    <span className="bold">{part === 'verbal' ? 'Verbal del' : 'Kvantitativ del'}:</span>{' '}
                    {normed !== null ? `${formatHp(normed)} normerat (${raw} rätt)` : `${raw} rätt – normeras inte`}
                  </div>
                );
              })}
              <p className="xs muted">
                En del normeras med provets officiella tabell bara när alla dess uppgifter finns med. ELF (engelska texterna) publiceras inte av UHR, så den verbala delen normeras inte och någon total poäng räknas inte fram.
              </p>
            </>
          )}
        </div>
      )}
      {r.estimateAfter && (
        <div className="card row">
          <span style={{ fontSize: 28 }}>📈</span>
          <div className="spacer">
            <div className="bold">HP-estimat: {formatHp(r.estimateAfter.total)}</div>
            {r.estimateAfter.delta !== null && <div className="small muted">{formatHpDelta(r.estimateAfter.delta)} jämfört med före passet</div>}
          </div>
        </div>
      )}
      {r.newAchievements.length > 0 && (
        <div className="card stack-sm">
          <div className="bold">Nya achievements</div>
          {r.newAchievements.map((a) => (
            <div key={a.code} className="ach unlocked">
              <span className="badge">{iconFor(a.icon)}</span>
              <div><div className="bold">{a.title}</div><div className="small muted">{a.description}</div></div>
            </div>
          ))}
        </div>
      )}
      <div className="card stack-sm">
        <div className="row between">
          <span className="bold">Per delprov</span>
          <span className="small muted">{formatDuration(r.durationSec)}</span>
        </div>
        {r.bySection.map((b) => (
          <div key={b.section} className="row">
            <span style={{ width: 52 }}><SectionPill section={b.section as SectionCode} /></span>
            <div className="spacer"><Bar value={b.answered ? b.correct / b.answered : 0} kind="success" label={SECTIONS[b.section as SectionCode].name} /></div>
            <span className="small bold" style={{ width: 48, textAlign: 'right' }}>{b.correct}/{b.answered}</span>
          </div>
        ))}
      </div>

      <div className="stack-sm">
        <div className="row between">
          <h2 style={{ margin: 0 }}>Genomgång</h2>
          <label className="row small"><input type="checkbox" checked={onlyWrong} onChange={(e) => setOnlyWrong(e.target.checked)} /> Bara fel</label>
        </div>
        {review.map((item) => {
          const q = s.questions.find((x) => x.id === item.questionId);
          if (!q) return null;
          const idx = r.review.indexOf(item) + 1;
          const isSaved = savedNow[q.id]?.saved ?? data.saved.questionIds.includes(q.id);
          return (
            <div key={item.questionId} className="card stack-sm">
              <button className="row btn ghost" style={{ padding: 0, minHeight: 0, width: '100%', textAlign: 'left' }} onClick={() => setOpen(open === q.id ? null : q.id)} aria-expanded={open === q.id}>
                <span aria-hidden="true">{item.isCorrect ? '✅' : item.selectedOptionId ? '❌' : '⚪'}</span>
                <span className="bold">{idx}.</span>
                <SectionPill section={q.section} />
                <span className="small" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', flex: 1 }}>{q.stem}</span>
                {isSaved && <span aria-label="Sparad" title="Sparad">🔖</span>}
              </button>
              {open === q.id && (
                <QuestionView
                  question={q}
                  passage={q.passageId ? s.passages.find((p) => p.id === q.passageId) : undefined}
                  selected={item.selectedOptionId}
                  onSelect={() => undefined}
                  reveal={{ correctOptionId: item.correctOptionId }}
                  disabled
                />
              )}
              {open === q.id && ai && (
                <Explain sessionId={s.id} questionId={q.id} onExplained={() => setExplained((cur) => new Set(cur).add(q.id))} />
              )}
              {open === q.id && (
                <SaveQuestion
                  sessionId={s.id}
                  questionId={q.id}
                  saved={isSaved}
                  withExplanation={savedNow[q.id]?.withExplanation ?? data.saved.withExplanation.includes(q.id)}
                  explained={explained.has(q.id)}
                  onChange={(saved, withExplanation) => setSavedNow((cur) => ({ ...cur, [q.id]: { saved, withExplanation } }))}
                />
              )}
              {open === q.id && ai && item.selectedOptionId && !item.isCorrect && q.provenance !== 'AI_GENERATED' && (
                <Reflect key={q.id} sessionId={s.id} questionId={q.id} />
              )}
            </div>
          );
        })}
      </div>
      <div className="stack-sm">
        <button className="btn block" disabled={busy} onClick={() => start({ mode: 'quick', sections: s.config.sections, questionCount: Math.min(40, s.config.questionCount) })}>
          Träna igen
        </button>
        <Link href="/hem" className="btn secondary block">Till startsidan</Link>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell nav={false}>
      <Result />
    </AppShell>
  );
}
