import { useId } from 'react';

/* The Ghostify mascot as vector art, built on the brand mark's proportions.
   Vector edges stay exact at any size, and the motion (hem ripple, float,
   blink) runs in the browser's animation engine, not in script. Eyes follow
   --gx / --gy, set by the page from the pointer. */

const SIDE = 196;
const NOTCH = 207;
const EDGES = [180, 140, 100, 60, 20];

function bodyPath(drops: readonly number[]) {
  let d = `M20 ${SIDE} V102 C20 54 56 18 100 18 C144 18 180 54 180 102 V${SIDE}`;
  for (let i = 0; i < 4; i += 1) {
    const xr = EDGES[i];
    const xl = EDGES[i + 1];
    const m = (xr + xl) / 2;
    const b = drops[i];
    const yl = i === 3 ? SIDE : NOTCH;
    const startCtrl = i === 0 ? `${xr} ${b - 4}` : `${xr - 3} ${NOTCH + 8}`;
    const endCtrl = i === 3 ? `${xl} ${b - 4}` : `${xl + 3} ${NOTCH + 8}`;
    d += ` C${startCtrl} ${m + 13} ${b} ${m} ${b} C${m - 13} ${b} ${endCtrl} ${xl} ${yl}`;
  }
  return `${d} Z`;
}

// Three hem poses with identical commands, so the browser can morph them.
const POSES = [
  bodyPath([226, 222, 227, 223]),
  bodyPath([221, 227, 222, 228]),
  bodyPath([225, 223, 228, 221]),
];

type Props = {
  className?: string;
  still?: boolean;
  /* follow: eyes track --gx/--gy. left/right: looking off to one side.
     happy: eyes closed in two soft arcs. */
  eyes?: 'follow' | 'left' | 'right' | 'happy';
  /* paper: the ghost as it is. ink: cut out of the dark, for bright shots. */
  tone?: 'paper' | 'ink';
  label?: string;
};

export function Ghost({ className, still, eyes = 'follow', tone = 'paper', label }: Props) {
  const glint = eyes === 'right' ? 3 : -3.4;
  return (
    <svg
      className={`ghost is-${tone} eyes-${eyes}${still ? ' is-still' : ''} ${className ?? ''}`}
      viewBox="0 0 200 250"
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      <g className="ghost-body">
        <path className="ghost-skin" d={POSES[0]}>
          {!still && (
            <animate
              attributeName="d"
              dur="3.6s"
              repeatCount="indefinite"
              calcMode="spline"
              keyTimes="0;0.33;0.66;1"
              keySplines="0.45 0 0.55 1;0.45 0 0.55 1;0.45 0 0.55 1"
              values={`${POSES[0]};${POSES[1]};${POSES[2]};${POSES[0]}`}
            />
          )}
        </path>
        {eyes === 'happy' ? (
          <g className="ghost-smile" fill="none" strokeWidth="6" strokeLinecap="round">
            <path d="M66 104 Q78 92 90 104" />
            <path d="M110 104 Q122 92 134 104" />
          </g>
        ) : (
          <g className="ghost-eyes">
            {[78, 122].map((x) => (
              <g className="ghost-eye" key={x}>
                <ellipse cx={x} cy="104" rx="10.5" ry="15" />
                <circle cx={x + glint} cy="97.5" r="3.3" />
              </g>
            ))}
          </g>
        )}
      </g>
    </svg>
  );
}

/* Which side the light falls on: how far the dark body sits off the lit one. */
const RIM = { right: 'translate(-7 2)', left: 'translate(7 2)', top: 'translate(0 7)' };

/* Where the eyes look, in canvas units off centre. */
const LOOK = { left: -16, front: 0, right: 16 };

/* The ghost in the dark: a body the colour of the dark, one hard-edged
   crescent where a screen lights it, and its eyes. */
export function GhostSilhouette({
  className,
  rim = 'right',
  look = rim === 'top' ? 'front' : rim,
}: {
  className?: string;
  rim?: keyof typeof RIM;
  look?: keyof typeof LOOK;
}) {
  const id = `cut-${useId().replace(/:/g, '')}`;
  return (
    <>
      <svg
        className={`ghost-silhouette ${className ?? ''}`}
        viewBox="0 0 200 250"
        aria-hidden="true"
      >
        <clipPath id={id}>
          <path d={POSES[0]} />
        </clipPath>
        <path className="lit" d={POSES[0]} />
        <g clipPath={`url(#${id})`}>
          <path className="dark" d={POSES[0]} transform={RIM[rim]} />
        </g>
      </svg>
      <svg className="lit-eyes" viewBox="0 0 200 250" aria-hidden="true">
        {[78, 122].map((x) => (
          <g className="ghost-eye" key={x}>
            <ellipse cx={x + LOOK[look]} cy="102" rx="10" ry="14.5" />
          </g>
        ))}
      </svg>
    </>
  );
}
