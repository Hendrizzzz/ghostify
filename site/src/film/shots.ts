import type { CutVoice, Mood } from './sound';

/* The receipts on the wall, set apart by space alone. */
export const WALL_ROWS = [
  ['Seen 21:04', 'typing', 'Seen', 'viewed your story'],
  ['typing', 'Seen 9:41', 'viewed your story', 'Seen'],
  ['Seen', 'viewed your story', 'Seen 21:04', 'typing'],
  ['viewed your story', 'typing', 'Seen', 'Seen 9:41'],
  ['Seen 21:04', 'Seen', 'typing', 'viewed your story'],
  ['typing', 'viewed your story', 'Seen 9:41', 'Seen'],
].map((row) => row.map((w) => `${w}  `).join(''));
export const WALL_OFFSETS = [-60, -340, -120, -420, -200, -520, -20, -280];

/* The shots, in order. `id` is the URL hash; `layer` the stage layer that
   holds the shot; `ghost` the ghost a match cut grows out of; `say` what a
   screen reader hears when the shot begins. */
export const SHOTS = [
  { id: 'wall', name: 'The wall', layer: '.s0', ghost: '.g0', say: 'Read without sending Seen.' },
  {
    id: 'cold-open',
    name: 'Cold open',
    layer: '.s1',
    ghost: '.s1 .ghost-in',
    say: 'A chat lights up in the dark. You just want to read it.',
  },
  {
    id: 'receipt',
    name: 'The receipt',
    layer: '.s1',
    ghost: '.s1 .step',
    say: 'You read it. The Seen stays with you.',
  },
  {
    id: 'dots',
    name: 'The dots',
    layer: '.s2',
    ghost: '.s2 .lean',
    say: 'Type, delete, rethink. No dots. They see nothing.',
  },
  {
    id: 'story',
    name: 'The story',
    layer: '.s3',
    ghost: '.s3 .peek',
    say: 'Watch the story. Your name stays off the list.',
  },
  {
    id: 'switches',
    name: 'The switches',
    layer: '.s4',
    ghost: '.s4 .peek4',
    say: 'Pick what to hide. Instagram gets its own switches. Messenger and Facebook share theirs.',
  },
  {
    id: 'wide',
    name: 'The wide',
    layer: '.s5',
    ghost: '.s5 .w-ghost',
    say: 'Works on Instagram, Messenger, and Facebook.',
  },
  {
    id: 'privacy',
    name: 'Privacy',
    layer: '.s7',
    ghost: '',
    say: 'No account. Runs in your browser. Open source.',
  },
  {
    id: 'end',
    name: 'End card',
    layer: '.s6',
    ghost: '.s6 .g6',
    say: 'Read now. Reply when you’re ready.',
  },
] as const;
export const LAST = SHOTS.length - 1;
/* Shots that run straight on from the one before, with no cut. Stepping
   back out of one plays it backwards, so the way back is the exact reverse
   of the way in, only a little faster. */
export const CONTINUOUS = new Set([2, 7]);
export const REWIND = 1.5;
/* The rest after a shot before the next gesture is accepted (s). */
export const HOLD = 0.3;
/* A key press or a new swipe this far into a shot (s) moves on without
   waiting for its end; the cut into it has finished by then. */
export const EARLY = 0.9;
/* Trackpad momentum: a wheel stream that is still running when a shot ends
   is ignored for this long (ms). */
export const COOLDOWN = 1000;
export const SWITCH_COUNT = 6;

/* The typing shot's draft, typed and then taken back, and when each key
   lands (s into the shot): a little uneven, a beat longer at a space, and
   erased faster than it was written. */
export const DRAFT = 'let me think';
export const TYPED: number[] = [];
for (let i = 0, at = 0.5; i < DRAFT.length; i += 1) {
  TYPED.push(at);
  at += DRAFT[i] === ' ' ? 0.14 : 0.064 + ((i * 7) % 3) * 0.013;
}
export const ERASED = Array.from(DRAFT, (_, i) => 1.86 + i * 0.044);

/* The cold open's screen flicker: its opacity steps, and how long they take. */
export const FLICKER = [0, 0.75, 0.1, 0.95, 0.35, 1] as const;
export const FLICKER_TIME = 1;

/* The receipt: when Seen starts to lift out of the chat, when the ghost
   touches it, and how long the ghost takes to pass through (s). */
export const LIFT = 0.55;
export const HIT = 1.8;
export const PASS = 1.7;
/* Privacy: how long the camera takes to pull back from the wide (s). */
export const PULL = 1.4;
/* Privacy: when each screen goes dark, a line rising as it does (s). */
export const DARK = [0.95, 1.3, 1.65] as const;
/* The bed under each shot. The wall murmurs, the cold open is a dark chord far
   away, the receipt swells, the typing holds its breath, the story opens like
   a sky, the switches settle, the wide is the fullest, privacy thins out as
   the screens go dark, and the end card resolves to major. */
export const MOODS: readonly Mood[] = [
  { level: 0.45, open: 0.05, pad: [220, 261.63, 329.63] },
  { level: 0.6, open: 0.1, pad: [220, 261.63, 329.63] },
  { level: 1.1, open: 0.5, pad: [174.61, 261.63, 349.23] },
  { level: 0.14, open: 0.04, pad: [220, 246.94, 329.63] },
  { level: 0.95, open: 0.6, pad: [261.63, 329.63, 392] },
  { level: 0.55, open: 0.25, pad: [174.61, 261.63, 329.63] },
  { level: 1.3, open: 0.8, pad: [196, 246.94, 329.63] },
  { level: 0.4, open: 0.08, pad: [196, 246.94, 293.66] },
  { level: 0.9, open: 0.45, pad: [220, 277.18, 329.63] },
];

/* The voice of the cut into each shot. */
const BREATH: CutVoice = {
  // Two bands at a throat's formants: an indrawn “ooh” that opens to “ah”.
  air: [
    [300, 750, 5, 0.6],
    [700, 1250, 7, 0.4],
    [2200, 3000, 2, 0.06],
  ],
  body: 82,
  pan: 0,
  tail: 1.1,
};
const SNATCH: CutVoice = { air: [[900, 4200, 1.4, 0.2]], body: 110, pan: -0.5, tail: 0.3 };
const SKY: CutVoice = {
  air: [
    [500, 1800, 0.8, 0.16],
    [2400, 7000, 0.7, 0.1],
  ],
  body: 98,
  pan: 0.6,
  tail: 1,
};
const CLOSE: CutVoice = { air: [[180, 900, 1.6, 0.34]], body: 73, pan: -0.4, tail: 0.45 };
const VAST: CutVoice = {
  air: [
    [220, 1400, 0.7, 0.24],
    [900, 3600, 0.9, 0.09],
  ],
  body: 65,
  pan: 0.3,
  tail: 1.4,
};
const SIGH: CutVoice = {
  // The breath again, let go: “ah” closing to “ooh”.
  air: [
    [800, 420, 5, 0.5],
    [1300, 800, 7, 0.3],
  ],
  body: 110,
  pan: 0,
  tail: 1.5,
};
export const CUTS: readonly CutVoice[] = [
  SIGH,
  BREATH,
  CLOSE,
  SNATCH,
  SKY,
  CLOSE,
  VAST,
  VAST,
  SIGH,
];

/* The wide: one note for each platform as its name rises. */
export const MARK_NOTES = [329.63, 392, 493.88];

export const shotFromHash = () => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (id === 'install') return LAST;
  return SHOTS.findIndex((s) => s.id === id);
};
