import type { ReactNode } from 'react';
import { GhostSilhouette } from '../components/Ghost';
import { FOOTAGE, type Footage } from './Clip';
import { at, type Key } from './layout';

/* A line that rises out of a mask. */
export function Line({ children }: { children: ReactNode }) {
  return (
    <span className="rise">
      <span>{children}</span>
    </span>
  );
}

/* A screen's light on the floor: one flat shape with a hard edge. */
function Cast({ at: key }: { at: Key }) {
  return <div className="cast at" style={at(key)} aria-hidden="true" />;
}

/* The hit, drawn like a manga impact frame: ink strokes racing in from the
   edges on bare paper. Fixed, so every viewing is the same. */
const STROKES = Array.from({ length: 56 }, (_, i) => {
  const r = (n: number) => (((Math.sin((i + 1) * n) * 43758.5453) % 1) + 1) % 1;
  const a = ((i + r(12.9898) * 0.8) / 56) * Math.PI * 2;
  const half = 0.008 + r(78.233) * 0.026;
  const near = 250 + r(39.425) * 190;
  const at = (angle: number, d: number) =>
    `${(470 + Math.cos(angle) * d * 1.25).toFixed(0)},${(335 + Math.sin(angle) * d * 0.8).toFixed(0)}`;
  return `M${at(a, near)}L${at(a - half, 1700)}L${at(a + half, 1700)}Z`;
}).join('');

export function Strike() {
  return (
    <svg
      className="strike"
      viewBox="0 0 1280 720"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <path d={STROKES} />
    </svg>
  );
}

/* The wide: three real screens on a floor. `decor` is the second take used
   inside the browser window, hidden from assistive tech. */
export function World({ decor = false }: { decor?: boolean }) {
  const far = (key: 'w0' | 'w1' | 'w2', f: Footage, name: string) => (
    <div className={`far ${key} at`} style={at(key)}>
      <img src={f.still} alt={decor ? '' : name} loading="lazy" />
    </div>
  );
  return (
    <div className="world" aria-hidden={decor || undefined}>
      <Cast at="wCast0" />
      <Cast at="wCast1" />
      <Cast at="wCast2" />
      {far('w0', FOOTAGE.instagram, 'Instagram')}
      {far('w1', FOOTAGE.messenger, 'Messenger')}
      {far('w2', FOOTAGE.facebook, 'Facebook')}
      <div className="w-ghost at" style={at('wGhost')}>
        <GhostSilhouette rim="left" look="front" />
      </div>
    </div>
  );
}
