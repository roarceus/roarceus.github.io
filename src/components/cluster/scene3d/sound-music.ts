import type { Kit } from './sound-kit';

/** The harbor's music (stage-8 #350): a quiet lo-fi beat, ours, from `docs/concepts/harbor-sounds.html` ("Night shift"). */

/** The bass, and the chord over it. */
const CHORDS = [
  [41, 57, 60, 64, 67],
  [40, 55, 59, 62, 67],
  [38, 53, 57, 60, 64],
  [43, 53, 57, 59, 64],
] as const;
/** A bar's notes: the beat, and which one. */
const TUNE: readonly (readonly (readonly [number, number])[])[] = [
  [
    [1, 72],
    [1.67, 69],
    [2, 67],
  ],
  [
    [2.67, 67],
    [3, 71],
  ],
  [
    [0, 69],
    [1.67, 65],
    [2, 64],
  ],
  [],
  [
    [1, 72],
    [1.67, 74],
    [2, 76],
  ],
  [
    [1.67, 74],
    [2, 71],
  ],
  [
    [0, 72],
    [1, 69],
    [2.67, 67],
  ],
  [[2, 64]],
];
const BEAT = 60 / 74;
const BAR = BEAT * 4;
/** Notes are written down this far ahead, so a busy page never makes it stumble. */
const AHEAD = 1.6;
const KICK = [
  [0, 95],
  [0.09, 48],
  [0.24, 42],
] as const;

export interface Music {
  /** Writes down the next bars; called several times a second. */
  step: () => void;
  stop: (fade: number) => void;
}

export function startMusic(kit: Kit, to: AudioNode): Music {
  const { ctx, shape, space, keys, bass, knock, tap } = kit;
  const now = ctx.currentTime;
  const out = shape(
    now,
    [
      [0, 0],
      [0.6, 1],
    ],
    space(to, 0.28),
  );
  let next = now + 0.08;
  let bar = 0;
  const play = (n: number, t: number) => {
    const [low, ...chord] = CHORDS[n % 4] ?? CHORDS[0];
    for (const [beat, level] of [
      [0, 0.075],
      [2.67, 0.045],
    ] as const)
      chord.forEach((note, i) => {
        keys(t + beat * BEAT + i * 0.014, note, level, out, 2.2);
      });
    bass(t, low, BEAT * 1.6, 0.24, out);
    bass(t + 2.67 * BEAT, low + (n % 2 ? 7 : 0), BEAT, 0.16, out);
    if (n < 2) return;
    knock(t, KICK, 0.24, out);
    knock(t + 2.67 * BEAT, KICK, 0.15, out);
    for (const beat of [1, 3]) tap(t + beat * BEAT, 'pink', 1500, 0.14, 0.15, out);
    for (let i = 0; i < 4; i++) {
      tap(t + i * BEAT, 'white', 7000, 0.035, 0.04, out);
      tap(t + (i + 0.67) * BEAT, 'white', 7000, 0.018 + Math.random() * 0.012, 0.04, out);
    }
    // The tune rests every other time.
    if (n % 16 >= 4 && n % 16 < 12)
      for (const [beat, note] of TUNE[(n - 4) % 8] ?? []) keys(t + beat * BEAT, note, 0.12, out, 1.8);
  };
  const step = () => {
    // After a page that hung it goes on from here.
    if (next < ctx.currentTime) next = ctx.currentTime + 0.05;
    while (next < ctx.currentTime + AHEAD) {
      play(bar++, next);
      next += BAR;
    }
  };
  step();
  return {
    step,
    stop: (fade) => {
      out.gain.cancelScheduledValues(ctx.currentTime);
      out.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    },
  };
}
