'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { BRAND } from '@hpq/brand';
import { Mascot } from '@/components/Mascot';
import { useAuth } from '@/lib/auth';

export default function Landing() {
  const { session, loading } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!loading && session) router.replace('/hem');
  }, [loading, session, router]);
  return (
    <main className="shell stack center" style={{ justifyContent: 'center', paddingTop: 64 }}>
      <div className="pop" style={{ display: 'grid', placeItems: 'center' }}>
        <Mascot mood="celebrate" size={160} bob />
      </div>
      <h1 style={{ fontSize: 36 }}>{BRAND.appName}</h1>
      <p className="muted" style={{ fontSize: 18 }}>{BRAND.tagline}</p>
      <ul className="stack-sm" style={{ listStyle: 'none', padding: 0, textAlign: 'left', margin: '8px auto', maxWidth: 380 }}>
        <li>🎯 Träna på riktiga högskoleprovsfrågor</li>
        <li>📈 Se ett löpande HP-estimat med osäkerhetsintervall</li>
        <li>🔥 Streaks, XP, nivåer och achievements</li>
        <li>🧭 Rekommendationer för vad du bör träna härnäst</li>
      </ul>
      <div className="stack-sm" style={{ maxWidth: 380, width: '100%', margin: '0 auto' }}>
        <Link href="/registrera" className="btn block">Kom igång</Link>
        <Link href="/login" className="btn secondary block">Jag har redan ett konto</Link>
      </div>
    </main>
  );
}
