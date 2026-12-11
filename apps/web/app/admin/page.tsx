'use client';
import { useState } from 'react';
import type { AdminUser, AdminUsersData } from '@hpq/core';
import { AppShell } from '@/components/AppShell';
import { ErrorBox, Loading, TopBar } from '@/components/ui';
import { getApi } from '@/lib/api';
import { useData } from '@/lib/use-data';

const when = (iso: string | null) =>
  iso
    ? new Date(iso).toLocaleString('sv-SE', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
    : 'aldrig';

/** Ett nytt lösenord visas en gång – det sparas inte och kan inte visas igen. */
function PasswordBox({ email, password, onClose }: { email: string; password: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(password);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  }
  return (
    <div className="card accent stack-sm" role="status" aria-live="polite">
      <div className="bold">Lösenord för {email}</div>
      <code data-testid="new-password" style={{ fontSize: 18, wordBreak: 'break-all', userSelect: 'all' }}>
        {password}
      </code>
      <p className="small" style={{ margin: 0 }}>
        Visas bara nu – ge det till personen och stäng. Det sparas inte och kan inte visas igen. Personen kan byta det under Inställningar.
      </p>
      <div className="row">
        <button className="btn" onClick={copy}>
          {copied ? 'Kopierat ✓' : 'Kopiera'}
        </button>
        <button className="btn secondary" onClick={onClose}>
          Stäng
        </button>
      </div>
    </div>
  );
}

function UserRow({ u, busy, onReset, onRemove }: { u: AdminUser; busy: boolean; onReset: () => void; onRemove: () => void }) {
  return (
    <div className="card stack-sm" data-email={u.email}>
      <div className="row between" style={{ flexWrap: 'wrap' }}>
        <span className="bold" style={{ wordBreak: 'break-all' }}>
          {u.email}
        </span>
        <span className="pill">{u.isAdmin ? '🛡️ Admin' : u.source === 'env' ? 'Vercel' : 'Tillagd här'}</span>
      </div>
      <div className="small muted">
        {u.accountExists ? `Senast inloggad: ${when(u.lastSignInAt)}` : u.email.startsWith('@') ? 'Hela domänen' : 'Inget konto än'}
      </div>
      {u.source === 'app' && (
        <div className="row" style={{ flexWrap: 'wrap' }}>
          {u.accountExists && (
            <button className="btn secondary small" disabled={busy} onClick={onReset}>
              Återställ lösenord
            </button>
          )}
          <button className="btn ghost small" disabled={busy} onClick={onRemove}>
            Ta bort åtkomst
          </button>
        </div>
      )}
      {u.source === 'env' && !u.isAdmin && <div className="xs muted">Styrs av ALLOWED_EMAILS i Vercel och ändras där.</div>}
    </div>
  );
}

function Admin() {
  const { data, error, loading, reload, setData } = useData(async () => {
    const api = getApi();
    const { isAdmin } = await api.adminStatus();
    return isAdmin ? await api.adminListUsers() : null;
  }, []);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [shown, setShown] = useState<{ email: string; password: string } | null>(null);

  if (loading && data === null && !error) return <Loading />;
  if (error) return <ErrorBox message={error} retry={reload} />;
  if (!data) {
    return (
      <div className="stack">
        <TopBar title="Admin" back="/profil" />
        <div className="card center">
          <p className="bold" style={{ margin: 0 }}>
            Ingen behörighet
          </p>
          <p className="small muted" style={{ margin: 0 }}>
            Adminpanelen är bara för admin.
          </p>
        </div>
      </div>
    );
  }

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMsg(null);
    try {
      await action();
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : 'Något gick fel', error: true });
    } finally {
      setBusy(false);
    }
  }
  const refresh = async () => setData(await getApi().adminListUsers());
  const add = () =>
    run(async () => {
      const res = await getApi().adminAddUser(email);
      setEmail('');
      setShown(res.password ? { email: res.user.email, password: res.password } : null);
      setMsg({
        text: res.password
          ? `Kontot ${res.user.email} är skapat.`
          : `${res.user.email} har fått tillbaka åtkomsten (samma lösenord som tidigare).`,
      });
      await refresh();
    });
  const reset = (u: AdminUser) =>
    run(async () => {
      if (!window.confirm(`Återställa lösenordet för ${u.email}? Det gamla slutar fungera och personen loggas ut.`)) return;
      const res = await getApi().adminResetPassword(u.email);
      setShown({ email: res.email, password: res.password });
      setMsg({ text: `Nytt lösenord för ${res.email}.` });
    });
  const remove = (u: AdminUser) =>
    run(async () => {
      if (!window.confirm(`Ta bort åtkomsten för ${u.email}? Kontot och dess data finns kvar, och åtkomsten kan läggas tillbaka.`)) return;
      await getApi().adminRemoveAccess(u.email);
      if (shown?.email === u.email) setShown(null);
      setMsg({ text: `${u.email} har inte längre åtkomst.` });
      await refresh();
    });

  const users: AdminUsersData['users'] = data.users;
  return (
    <div className="stack">
      <TopBar title="Admin" back="/profil" />
      <form
        className="card stack-sm"
        onSubmit={(e) => {
          e.preventDefault();
          void add();
        }}
      >
        <div className="bold">Lägg till e-postadress</div>
        <p className="small muted" style={{ margin: 0 }}>
          Kontot skapas direkt med ett starkt slumpat lösenord (20 tecken) som visas en gång.
        </p>
        <input
          className="input"
          type="email"
          autoComplete="off"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="namn@exempel.se"
          aria-label="E-postadress"
        />
        <button className="btn" type="submit" disabled={busy || !email.trim()}>
          {busy ? 'Arbetar…' : 'Skapa konto'}
        </button>
      </form>
      {msg && (
        <p className="small" role={msg.error ? 'alert' : 'status'} style={{ margin: 0, color: msg.error ? 'var(--c-danger)' : undefined }}>
          {msg.text}
        </p>
      )}
      {shown && <PasswordBox email={shown.email} password={shown.password} onClose={() => setShown(null)} />}
      <h2 style={{ margin: 0 }}>Åtkomst ({users.length})</h2>
      {users.map((u) => (
        <UserRow key={u.email} u={u} busy={busy} onReset={() => reset(u)} onRemove={() => remove(u)} />
      ))}
    </div>
  );
}

export default function Page() {
  return (
    <AppShell>
      <Admin />
    </AppShell>
  );
}
