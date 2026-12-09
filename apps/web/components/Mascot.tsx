import { mascotShapes, type MascotMood } from '@hpq/brand';

export function Mascot({ mood = 'happy', size = 80, bob = false }: { mood?: MascotMood; size?: number; bob?: boolean }) {
  return (
    <svg viewBox="0 0 120 120" width={size} height={size} className={bob ? 'bob' : undefined} aria-hidden="true">
      {mascotShapes(mood).map((s, i) => (
        <path key={i} d={s.d} fill={s.fill} stroke={s.stroke} strokeWidth={s.strokeWidth} strokeLinejoin="round" />
      ))}
    </svg>
  );
}

export function Speech({ children, mood = 'happy' }: { children: React.ReactNode; mood?: MascotMood }) {
  return (
    <div className="row" style={{ alignItems: 'flex-end' }}>
      <Mascot mood={mood} size={64} bob />
      <div className="card" style={{ borderRadius: '16px 16px 16px 4px', padding: '10px 14px', fontWeight: 700 }}>{children}</div>
    </div>
  );
}
