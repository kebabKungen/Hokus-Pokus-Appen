'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import { shopItem, type ShopVisual } from '@hpq/gamification';
import type { Cosmetics } from '@hpq/types';

/** Profilbild med ram från butiken (issue #11). Allt ritas i CSS – inga bildfiler. */

interface Person {
  username: string;
  displayName?: string | null;
  cosmetics?: Pick<Cosmetics, 'avatar' | 'frame' | 'title'>;
}

const gradient = (colors: string[] | undefined, angle = 135) =>
  colors && colors.length > 1 ? `linear-gradient(${angle}deg, ${colors.join(', ')})` : (colors?.[0] ?? 'transparent');

export function AvatarFace({ visual, initial, size }: { visual?: ShopVisual; initial: string; size: number }) {
  const emoji = visual?.emoji?.[0];
  return (
    <span
      aria-hidden
      style={{
        width: size,
        height: size,
        borderRadius: '50%',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: emoji ? gradient(visual?.colors) : 'var(--c-primary-soft)',
        color: 'var(--c-primary)',
        fontWeight: 800,
        fontSize: size * (emoji ? 0.55 : 0.45),
        lineHeight: 1,
        flexShrink: 0,
      }}
    >
      {emoji ?? initial}
    </span>
  );
}

export function FrameRing({ visual, size, children }: { visual?: ShopVisual; size: number; children: React.ReactNode }) {
  if (!visual) return <>{children}</>;
  const ring = Math.max(3, Math.round(size * 0.09));
  const style: CSSProperties = {
    position: 'relative',
    display: 'inline-flex',
    padding: ring,
    borderRadius: '50%',
    background: gradient(visual.colors),
    boxShadow: visual.glow
      ? `0 0 ${ring * 3}px ${visual.colors?.[0]}, 0 0 ${ring * 1.5}px ${visual.colors?.[1] ?? visual.colors?.[0]}`
      : undefined,
    flexShrink: 0,
  };
  return (
    <span style={style}>
      {children}
      {visual.emoji?.[0] && (
        <>
          <span aria-hidden style={{ position: 'absolute', left: -ring, bottom: -ring, fontSize: size * 0.4 }}>
            {visual.emoji[0]}
          </span>
          <span aria-hidden style={{ position: 'absolute', right: -ring, bottom: -ring, fontSize: size * 0.4, transform: 'scaleX(-1)' }}>
            {visual.emoji[0]}
          </span>
        </>
      )}
      {visual.badge && (
        <span
          aria-hidden
          style={{
            position: 'absolute',
            bottom: -ring * 1.5,
            left: '50%',
            transform: 'translateX(-50%)',
            background: gradient(visual.colors, 90),
            color: '#fff',
            fontSize: Math.max(9, size * 0.22),
            fontWeight: 800,
            padding: '0 5px',
            borderRadius: 999,
            whiteSpace: 'nowrap',
            textShadow: '0 1px 1px rgba(0,0,0,.4)',
          }}
        >
          {visual.badge}
        </span>
      )}
    </span>
  );
}

export function Avatar({ person, size = 36 }: { person: Person; size?: number }) {
  const name = person.displayName || person.username;
  const avatar = shopItem(person.cosmetics?.avatar);
  const frame = shopItem(person.cosmetics?.frame);
  return (
    <FrameRing visual={frame?.slot === 'frame' ? frame.visual : undefined} size={size}>
      <AvatarFace visual={avatar?.slot === 'avatar' ? avatar.visual : undefined} initial={(name[0] ?? '?').toUpperCase()} size={size} />
    </FrameRing>
  );
}

/** Titeln under användarnamnet, t.ex. "KVA-specialist". */
export function titleName(cosmetics: Pick<Cosmetics, 'title'> | undefined): string | null {
  const t = shopItem(cosmetics?.title);
  return t?.slot === 'title' ? t.name : null;
}

export function TitleTag({ cosmetics }: { cosmetics?: Pick<Cosmetics, 'title'> }) {
  const t = titleName(cosmetics);
  if (!t) return null;
  const rare = shopItem(cosmetics?.title)?.rare;
  return (
    <span className="xs bold" style={{ color: rare ? 'var(--c-xp)' : 'var(--c-text-muted)' }}>
      {rare ? '★ ' : ''}
      {t}
    </span>
  );
}

/** Firande med emoji som faller över skärmen (köpt animation). Respekterar "minska rörelse". */
export function Celebration({ code }: { code?: string }) {
  const item = shopItem(code);
  const [show, setShow] = useState(false);
  useEffect(() => {
    if (item?.slot !== 'animation') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    setShow(true);
    const t = setTimeout(() => setShow(false), 3500);
    return () => clearTimeout(t);
  }, [item]);
  if (!show || !item?.visual.emoji) return null;
  const emoji = item.visual.emoji;
  const pieces = Array.from({ length: 28 }, (_, i) => ({
    e: emoji[i % emoji.length],
    left: (i * 37) % 100,
    delay: (i % 7) * 0.18,
    dur: 2 + ((i * 13) % 10) / 10,
    size: 18 + ((i * 7) % 14),
  }));
  return (
    <div className="celebration" aria-hidden data-animation={item.code}>
      {pieces.map((p, i) => (
        <span key={i} style={{ left: `${p.left}%`, animationDelay: `${p.delay}s`, animationDuration: `${p.dur}s`, fontSize: p.size }}>
          {p.e}
        </span>
      ))}
    </div>
  );
}
