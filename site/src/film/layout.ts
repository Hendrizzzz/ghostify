import type { CSSProperties } from 'react';
import type { MetaPlatform } from '../components/PlatformLogo';

type R = readonly [x: number, y: number, w: number];

/* Where things sit, in canvas units: [widescreen, vertical, short vertical]. */
export const AT = {
  g0: [
    [712, 88, 470],
    [178, 78, 200],
    [238, 68, 140],
  ],
  chat: [
    [900, 104, 300],
    [126, 76, 240],
    [170, 72, 190],
  ],
  chatFar: [
    [720, 166, 210],
    [120, 190, 170],
    [140, 100, 150],
  ],
  ghost: [
    [40, 172, 300],
    [-22, 474, 130],
    [-18, 364, 112],
  ],
  /* Where the lunge ends: the light's edge rests on the ghost. */
  ghostEnd: [
    [610, 172, 300],
    [250, 474, 130],
    [256, 364, 112],
  ],
  ghostFar: [
    [262, 262, 236],
    [24, 446, 140],
    [36, 300, 120],
  ],
  seen: [
    [330, 236, 0],
    [98, 496, 0],
    [90, 380, 0],
  ],
  seenFrom: [
    [930, 400, 0],
    [190, 450, 0],
    [190, 300, 0],
  ],
  typing: [
    [150, 110, 500],
    [16, 132, 358],
    [16, 92, 358],
  ],
  draft: [
    [676, 304, 0],
    [24, 462, 0],
    [24, 408, 0],
  ],
  lean: [
    [1010, 190, 340],
    [236, 452, 180],
    [244, 346, 150],
  ],
  viewers: [
    [884, 150, 300],
    [884, 150, 300],
    [884, 150, 300],
  ],
  ig: [
    [560, 96, 262],
    [56, 84, 278],
    [80, 76, 228],
  ],
  peek: [
    [396, 232, 230],
    [250, 470, 150],
    [256, 380, 130],
  ],
  popup: [
    [730, 100, 390],
    [88, 270, 280],
    [120, 254, 230],
  ],
  peek4: [
    [600, 230, 190],
    [4, 370, 130],
    [8, 300, 112],
  ],
  w0: [
    [250, 178, 169],
    [20, 300, 104],
    [20, 268, 104],
  ],
  w1: [
    [528, 150, 224],
    [133, 268, 124],
    [133, 236, 124],
  ],
  w2: [
    [862, 180, 168],
    [266, 300, 104],
    [266, 268, 104],
  ],
  wCast0: [
    [204, 484, 262],
    [10, 487, 122],
    [10, 455, 122],
  ],
  wCast1: [
    [470, 496, 340],
    [138, 458, 114],
    [138, 426, 114],
  ],
  wCast2: [
    [815, 484, 262],
    [258, 487, 122],
    [258, 455, 122],
  ],
  wGhost: [
    [768, 432, 84],
    [170, 466, 50],
    [170, 434, 50],
  ],
} as const satisfies Record<string, readonly [R, R, R]>;

export type Key = keyof typeof AT;

export function at(key: Key, extra?: CSSProperties): CSSProperties {
  const [w, t, s] = AT[key];
  return {
    ...extra,
    '--x': w[0],
    '--y': w[1],
    '--w': w[2],
    '--px': t[0],
    '--py': t[1],
    '--pw': t[2],
    '--qx': s[0],
    '--qy': s[1],
    '--qw': s[2],
  } as CSSProperties;
}

/* The vertical cut's two takes: a phone 844 units tall and one 660 tall. */
export const TALL = 844;
export const SHORT = 660;
/* The widescreen cut stops growing here, so a 4K screen is not blown up. */
export const MAX_U = 2.5;

/* The wide's platform marks, each centred under its own screen: canvas x for
   [widescreen, vertical]. */
export const MARKS: ReadonlyArray<readonly [MetaPlatform, string, number, number]> = [
  ['instagram', 'Instagram', 334, 72],
  ['messenger', 'Messenger', 640, 195],
  ['facebook', 'Facebook', 946, 318],
];
