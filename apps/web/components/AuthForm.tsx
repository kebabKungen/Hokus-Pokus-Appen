'use client';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Mascot } from './Mascot';
import { supabase } from '@/lib/supabase';

export function AuthForm({ mode }: { mode: 'login' | 'signup' }) {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    const sb = supabase();
    try {
      if (mode === 'signup') {
        const { data, error } = await sb.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: `${location.origin}/onboarding` },
        });
        if (error) throw error;
        if (!data.session) {
          setInfo('Kolla din e-post och bekräfta kontot, sedan kan du logga in.');
          return;
        }
        router.replace('/onboarding');
      } else {
        const { error } = await sb.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace(params.get('next') ?? '/hem');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Något gick fel';
      setError(
        /invalid login/i.test(msg)
          ? 'Fel e-post eller lösenord.'
          : /already registered/i.test(msg)
            ? 'Det finns redan ett konto med den e-postadressen.'
            : /password/i.test(msg)
              ? 'Lösenordet måste vara minst 8 tecken.'
              : msg,
      );
    } finally {
      setBusy(false);
    }
  }

  async function reset() {
    if (!email) return setError('Fyll i din e-postadress först.');
    const { error } = await supabase().auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/installningar` });
    if (error) setError(error.message);
    else setInfo('Vi har skickat en länk för att återställa lösenordet.');
  }

  return (
    <main className="shell stack" style={{ maxWidth: 420, paddingTop: 48 }}>
      <div className="center">
        <Mascot mood={mode === 'signup' ? 'celebrate' : 'happy'} size={96} />
        <h1>{mode === 'signup' ? 'Skapa konto' : 'Välkommen tillbaka'}</h1>
      </div>
      <form className="stack" onSubmit={submit}>
        <label className="field">
          E-post
          <input className="input" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          Lösenord
          <input
            className="input"
            type="password"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            minLength={8}
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="card accent" role="status">{info}</p>}
        <button className="btn block" disabled={busy}>
          {busy ? 'Vänta…' : mode === 'signup' ? 'Skapa konto' : 'Logga in'}
        </button>
      </form>
      {mode === 'login' ? (
        <div className="center stack-sm">
          <button className="btn ghost" onClick={reset}>Glömt lösenordet?</button>
          <Link href="/registrera">Inget konto? Skapa ett</Link>
        </div>
      ) : (
        <p className="center">
          <Link href="/login">Har du redan ett konto? Logga in</Link>
        </p>
      )}
    </main>
  );
}
