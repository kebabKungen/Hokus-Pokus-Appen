'use client';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, type ReactNode } from 'react';
import { getApi } from '@/lib/api';
import { applyAppearance } from '@/lib/appearance';
import { useAuth } from '@/lib/auth';
import { Loading } from './ui';
import { WaterPuddle } from './WaterPuddle';

const NAV = [
  { href: '/hem', icon: '🏠', label: 'Hem' },
  { href: '/traning', icon: '🎯', label: 'Träna' },
  { href: '/statistik', icon: '📈', label: 'Statistik' },
  { href: '/progression', icon: '🏆', label: 'Framsteg' },
  { href: '/vanner', icon: '👥', label: 'Vänner' },
  { href: '/profil', icon: '🧙', label: 'Profil' },
];

// Utseendet hämtas från profilen en gång per sidladdning, så att det följer med mellan enheter.
let appearanceSynced = false;

/** Skyddad vy: kräver inloggning och visar bottennavigering. */
export function AppShell({ children, nav = true, wide = false }: { children: ReactNode; nav?: boolean; wide?: boolean }) {
  const { session, loading } = useAuth();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (!loading && !session) router.replace(`/login?next=${encodeURIComponent(path)}`);
  }, [loading, session, router, path]);
  useEffect(() => {
    if (!session || appearanceSynced) return;
    appearanceSynced = true;
    getApi()
      .getProfile()
      .then((p) => applyAppearance(p.appearance))
      .catch(() => {
        appearanceSynced = false;
      });
  }, [session]);
  if (loading || !session) {
    return (
      <main className="shell">
        <Loading />
      </main>
    );
  }
  return (
    <>
      <main className={`shell ${wide ? 'wide' : ''}`}>
        {children}
        <WaterPuddle />
      </main>
      {nav && (
        <nav className="nav" aria-label="Huvudmeny">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className={path.startsWith(n.href) ? 'active' : ''} aria-current={path.startsWith(n.href) ? 'page' : undefined}>
              <span className="icon" aria-hidden="true">{n.icon}</span>
              {n.label}
            </Link>
          ))}
        </nav>
      )}
    </>
  );
}
