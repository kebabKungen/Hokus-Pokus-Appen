'use client';
import { useEffect, useState, type CSSProperties } from 'react';
import { formatTokens, formatUsageDate, puddleHeight, puddleScene, type ProjectUsage, type SceneDecor } from '@hpq/types';
import { getApi } from '@/lib/api';

// Hämtas en gång per sidladdning och delas mellan sidorna.
let usage: Promise<ProjectUsage | null> | null = null;
function loadUsage() {
  usage ??= getApi()
    .getProjectUsage()
    .catch(() => {
      usage = null;
      return null;
    });
  return usage;
}

/** Vattenförbrukning (issue #16): en gemensam pöl längst ner som växer med projektets tokenförbrukning. */
export function WaterPuddle() {
  const [u, setU] = useState<ProjectUsage | null>(null);
  useEffect(() => {
    let alive = true;
    void loadUsage().then((v) => alive && setU(v));
    return () => {
      alive = false;
    };
  }, []);
  if (!u || u.tokens === null) return null;
  const height = puddleHeight(u.tokens);
  const scene = puddleScene(height);
  return (
    <section className="puddle" aria-label="Projektets vattenförbrukning" data-testid="water-puddle">
      <p className="xs muted puddle-caption">
        💧 Projektets förbrukning: <b>{formatTokens(u.tokens)}</b>
        {u.updatedAt ? ` · uppdaterad ${formatUsageDate(u.updatedAt)}` : ''}
      </p>
      <div className="puddle-water" style={{ height }} data-testid="water-puddle-water" aria-hidden="true">
        <div className="puddle-caustics" />
        <svg className="puddle-wave" viewBox="0 0 240 16" preserveAspectRatio="none">
          <path d="M0 8 Q 30 0 60 8 T 120 8 T 180 8 T 240 8 V 16 H 0 Z" />
        </svg>
        <svg className="puddle-wave puddle-wave-back" viewBox="0 0 240 16" preserveAspectRatio="none">
          <path d="M0 8 Q 30 0 60 8 T 120 8 T 180 8 T 240 8 V 16 H 0 Z" />
        </svg>
        {scene.bubbles.map((b) => (
          <span
            key={`b${b.id}`}
            className="puddle-bubble"
            style={
              {
                left: `${b.x}%`,
                width: b.size,
                height: b.size,
                '--rise': `${-(height - scene.bottom)}px`,
                animationDuration: `${b.duration}s`,
                animationDelay: `${-b.phase * b.duration}s`,
              } as CSSProperties
            }
          />
        ))}
        <div className="puddle-floor" style={{ height: scene.bottom }} data-testid="puddle-floor">
          <svg viewBox="0 0 240 20" preserveAspectRatio="none">
            <path d="M0 6 Q 20 0 45 5 T 95 4 T 150 6 T 200 3 T 240 6 V 20 H 0 Z" />
          </svg>
        </div>
        {scene.decor.map((d) => (
          <Decor key={`d${d.id}`} d={d} bottom={scene.bottom} />
        ))}
        {scene.creatures.map((c) => {
          const delay = `${-c.phase * c.duration}s`;
          return (
            <div
              key={`c${c.id}`}
              className={`puddle-creature ${c.motion}`}
              style={{ top: c.top, '--size': `${c.size}px`, animationDuration: `${c.duration}s`, animationDelay: delay } as CSSProperties}
              data-testid="puddle-creature"
            >
              <span className="bob" style={{ animationDelay: `${-c.phase * 3}s` }}>
                <span className="face" style={{ fontSize: c.size, animationDuration: `${c.duration}s`, animationDelay: delay }}>
                  {c.emoji}
                </span>
              </span>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Decor({ d, bottom }: { d: SceneDecor; bottom: number }) {
  const base: CSSProperties = { left: `${d.x}%`, bottom: Math.round(bottom * 0.45) };
  if (d.kind === 'seaweed') {
    return (
      <svg className="puddle-seaweed" style={{ ...base, height: d.size, width: d.size / 3 }} viewBox="0 0 20 60" preserveAspectRatio="none">
        <path d="M10 60 C 2 45, 18 35, 9 22 S 14 6, 10 0" />
        <path d="M12 60 C 18 48, 6 40, 15 28" className="thin" />
      </svg>
    );
  }
  return (
    <span className="puddle-decor" style={{ ...base, fontSize: d.size }}>
      {d.kind === 'coral' ? '🪸' : d.kind === 'shell' ? '🐚' : '🪨'}
    </span>
  );
}
