'use client';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { findProgram, programTarget, type ProfileUpdate } from '@hpq/types';
import { AiInstructionsCard, AiKeyCard } from '@/components/AiPractice';
import { AppearanceCard } from '@/components/AppearanceCard';
import { ProgramSelect } from '@/components/Admission';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { applyAppearance } from '@/lib/appearance';
import { supabase } from '@/lib/supabase';
import { useData } from '@/lib/use-data';

function Settings() {
  const router = useRouter();
  const { data: p, error, loading, reload } = useData(() => getApi().getProfile());
  const [form, setForm] = useState<ProfileUpdate>({});
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  useEffect(() => {
    if (p)
      setForm({
        username: p.username,
        displayName: p.displayName ?? '',
        targetScore: p.targetScore,
        targetProgram: p.targetProgram,
        examDate: p.examDate,
        dailyGoalQuestions: p.dailyGoalQuestions,
        timezone: p.timezone,
        theme: p.theme,
        hideFromGlobal: p.hideFromGlobal,
      });
  }, [p]);
  if (loading && !p) return <Loading />;
  if (error || !p) return <ErrorBox message={error ?? ''} retry={reload} />;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    try {
      await getApi().updateProfile(form);
      if (form.theme) {
        if (form.theme === 'system') localStorage.removeItem('hpq.theme');
        else localStorage.setItem('hpq.theme', form.theme);
        if (form.theme === 'system') delete document.documentElement.dataset.theme;
        else document.documentElement.dataset.theme = form.theme;
        // Egen primärfärg på standardtemat räknas om för ljust/mörkt läge.
        applyAppearance((await getApi().getProfile()).appearance);
      }
      setMsg('Sparat!');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Kunde inte spara');
    }
  }
  async function changePassword() {
    const { error } = await supabase().auth.updateUser({ password });
    if (error) setErr(error.message);
    else {
      setMsg('Lösenordet är bytt.');
      setPassword('');
    }
  }
  async function exportData() {
    const data = await getApi().exportData();
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `hp-quest-export-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }
  async function deleteAccount() {
    if (prompt('Skriv RADERA för att ta bort ditt konto och all data permanent.') !== 'RADERA') return;
    const token = (await supabase().auth.getSession()).data.session?.access_token;
    await fetch('/api/account', { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } });
    await supabase().auth.signOut();
    router.replace('/');
  }
  async function logout() {
    applyAppearance(null);
    await supabase().auth.signOut();
    router.replace('/');
  }
  const set = <K extends keyof ProfileUpdate>(k: K, v: ProfileUpdate[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="stack">
      <TopBar title="Inställningar" back="/profil" />
      <form className="card stack" onSubmit={save}>
        <label className="field">Användarnamn<input className="input" value={form.username ?? ''} onChange={(e) => set('username', e.target.value)} /></label>
        <label className="field">Visningsnamn<input className="input" value={form.displayName ?? ''} onChange={(e) => set('displayName', e.target.value)} /></label>
        <label className="field">
          Program du siktar på
          <ProgramSelect
            value={form.targetProgram ?? null}
            onChange={(c) => {
              const program = findProgram(c);
              setForm((f) => ({ ...f, targetProgram: c, ...(program ? { targetScore: programTarget(program) } : {}) }));
            }}
          />
          <span className="xs muted">
            Målet sätts till programmets antagningsgräns + 0,20. <Link href="/antagning">Var kan jag komma in?</Link>
          </span>
        </label>
        <label className="field">
          Målpoäng
          <select className="input" value={form.targetScore} onChange={(e) => set('targetScore', Number(e.target.value))}>
            {Array.from({ length: 40 }, (_, i) => (i + 1) * 0.05).map((v) => (
              <option key={v} value={Math.round(v * 100) / 100}>{v.toFixed(2).replace('.', ',')}</option>
            ))}
          </select>
        </label>
        <label className="field">Provdatum<input className="input" type="date" value={form.examDate ?? ''} onChange={(e) => set('examDate', e.target.value || null)} /></label>
        <label className="field">
          Dagligt mål (frågor)
          <input className="input" type="number" min={5} max={100} value={form.dailyGoalQuestions ?? 10} onChange={(e) => set('dailyGoalQuestions', Number(e.target.value))} />
        </label>
        <label className="field">
          Ljust eller mörkt läge
          <select className="input" value={form.theme} onChange={(e) => set('theme', e.target.value as ProfileUpdate['theme'])}>
            <option value="system">Som systemet</option>
            <option value="light">Ljust</option>
            <option value="dark">Mörkt</option>
          </select>
        </label>
        <label className="row" style={{ gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={!form.hideFromGlobal} onChange={(e) => set('hideFromGlobal', !e.target.checked)} />
          <span>
            Visa mig på den globala topplistan
            <span className="small muted" style={{ display: 'block' }}>Andra ser då ditt visnings- eller användarnamn, minuter, XP och rätt svar. Aldrig e-post.</span>
          </span>
        </label>
        <label className="field">Tidszon<input className="input" value={form.timezone ?? ''} onChange={(e) => set('timezone', e.target.value)} /></label>
        {err && <p className="error" role="alert">{err}</p>}
        {msg && <p className="bold" role="status" style={{ color: 'var(--c-success)' }}>{msg}</p>}
        <button className="btn block">Spara</button>
      </form>
      <AppearanceCard initial={p.appearance} owned={p.ownedItems} />
      <AiKeyCard />
      <AiInstructionsCard />
      <div className="card stack-sm">
        <div className="bold">Byt lösenord</div>
        <input className="input" type="password" autoComplete="new-password" minLength={8} value={password} onChange={(e) => setPassword(e.target.value)} placeholder="Nytt lösenord (minst 8 tecken)" />
        <button className="btn secondary" disabled={password.length < 8} onClick={changePassword}>Byt lösenord</button>
      </div>
      <div className="card stack-sm">
        <div className="bold">Din data</div>
        <button className="btn secondary" onClick={exportData}>Exportera all data (JSON)</button>
        <button className="btn secondary" onClick={logout}>Logga ut</button>
        <button className="btn danger" onClick={deleteAccount}>Radera konto</button>
      </div>
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Settings />
    </AppShell>
  );
}
