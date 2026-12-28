import { liftOf, type Loop, type Shot } from '@/lib/scene/sound';

import { hz, type Kit, type Lasting } from './sound-kit';

/**
 * The harbor's sounds (stage-8 #350), as in `docs/concepts/harbor-sounds.html`. The numbers were picked by ear, so change one only
 * by listening.
 */

/** Which way out a sound takes: with the harbor, or at full level over everything. */
type Way = 'world' | 'cue';
interface Shots {
  /** Set so that nothing jumps out, in dB. */
  trim: number;
  way: Way;
  play: (t: number, to: AudioNode, id?: string) => void;
}
interface Loops {
  trim: number;
  way: Way;
  start: (to: AudioNode) => Lasting;
}

export function harborSounds(kit: Kit): {
  shots: Record<Shot | 'crane', Shots>;
  loops: Record<Exclude<Loop, 'music'>, Loops>;
} {
  const { ctx, gain, filter, pan, line, shape, osc, noise, space, lasting } = kit;
  const { pad, keys, struck, kalimba, bass, tap, knock, steel, click } = kit;

  /** Two notes far enough apart, high, with no sag at the end and little echo: friendly, not a warning. */
  const horn = (seconds: number) => (t: number, to: AudioNode) => {
    const out = shape(
      t,
      [
        [0, 0],
        [0.07, 0.5],
        // The short blast has these two the other way round.
        [0.3, 0.43],
        [seconds - 0.05, 0.4],
        [seconds + 0.22, 0],
      ],
      space(to, 0.2),
    );
    const soft = filter('lowpass', 1250, 0.4, out);
    line(soft.frequency, t, [
      [0, 600],
      [0.12, 1250],
      [seconds, 1100],
      [seconds + 0.22, 700],
    ]);
    [48, 57].forEach((note, i) => {
      for (const cents of [-3, 3]) {
        line(osc('sawtooth', hz(note), t, seconds + 0.25, gain(0.2, soft)).detune, t, [
          [0, cents - 25],
          [0.09 + i * 0.03, cents],
        ]);
        osc('triangle', hz(note), t, seconds + 0.25, gain(0.16, soft));
      }
    });
  };
  /** The magnet's hum while it's on, by its tones' levels. */
  const hum = (
    t: number,
    seconds: number,
    tones: readonly (readonly [OscillatorType, number, number])[],
    level: number,
    [up, down]: readonly [number, number],
    to: AudioNode,
  ) => {
    const out = shape(
      t,
      [
        [0, 0],
        [Math.min(up, seconds * 0.5), level],
        [seconds - down, level],
        [seconds, 0],
      ],
      to,
    );
    for (const [type, f, v] of tones) osc(type, f, t, seconds + 0.02, gain(v, out));
    return out;
  };
  const bark = (t: number, f: number, to: AudioNode) => {
    const out = shape(
      t,
      [
        [0, 0],
        [0.035, 0.4],
        [0.12, 0.28],
        [0.23, 0],
      ],
      filter('lowpass', 1500, 0.3, to),
    );
    const mouth = gain(1, filter('bandpass', 640, 1.6, out));
    for (const [type, v] of [
      ['sawtooth', 0.5],
      ['triangle', 0.7],
    ] as const)
      line(osc(type, f, t, 0.25, gain(v, mouth)).frequency, t, [
        [0, f * 0.85],
        [0.06, f * 1.12],
        [0.23, f * 0.76],
      ]);
    noise('pink', t, 0.25, gain(0.2, mouth));
  };
  /** The calf's squeak: `curve` has seconds and Hz. */
  const squeak = (t: number, curve: readonly (readonly [number, number])[], level: number, to: AudioNode) => {
    const [seconds, f] = [curve.at(-1)?.[0] ?? 0, curve[0]?.[1] ?? 0];
    const out = shape(
      t,
      [
        [0, 0],
        [Math.min(0.09, seconds * 0.25), level],
        [seconds * 0.7, level * 0.8],
        [seconds, 0],
      ],
      to,
    );
    const wobble = ctx.createGain();
    wobble.gain.value = 7;
    osc('sine', 6.5, t, seconds + 0.02, wobble);
    for (const [k, v] of [
      [1, 0.8],
      [2, 0.16],
      [3, 0.05],
    ] as const) {
      const { frequency } = osc('sine', f * k, t, seconds + 0.02, gain(v, out));
      wobble.connect(frequency);
      line(
        frequency,
        t,
        curve.map(([at, tone]) => [at, tone * k]),
      );
    }
  };
  /** Noise that opens and closes again: the calf's breath, and a splash. */
  const burst = (
    t: number,
    kind: 'white' | 'pink',
    q: number,
    level: Parameters<typeof shape>[1],
    tone: Parameters<typeof shape>[1],
    to: AudioNode,
  ) => {
    const band = filter('bandpass', 1000, q, shape(t, level, to));
    line(band.frequency, t, tone);
    noise(kind, t, (level.at(-1)?.[0] ?? 0) + 0.04, band);
  };
  const calf = (t: number, to: AudioNode) => {
    const out = space(to, 0.22);
    burst(
      t,
      'pink',
      0.7,
      [
        [0, 0],
        [0.03, 0.4],
        [0.14, 0.2],
        [0.42, 0],
      ],
      [
        [0, 1000],
        [0.05, 1900],
        [0.42, 1100],
      ],
      out,
    );
    squeak(
      t + 0.6,
      [
        [0, 390],
        [0.25, 470],
        [0.5, 430],
        [0.78, 690],
      ],
      0.3,
      out,
    );
    squeak(
      t + 1.55,
      [
        [0, 620],
        [0.1, 810],
        [0.24, 700],
      ],
      0.2,
      out,
    );
  };
  /** Slowly up and down with a tone nobody hears by itself. */
  const sway = (
    keep: (node: OscillatorNode) => OscillatorNode,
    t: number,
    f: number,
    depth: number,
    param: AudioParam,
  ) => {
    const by = ctx.createGain();
    by.gain.value = depth;
    by.connect(param);
    keep(osc('sine', f, t, undefined, by));
  };

  return {
    shots: {
      horn: { trim: -5, way: 'world', play: horn(0.95) },
      blast: { trim: -5, way: 'world', play: horn(0.26) },
      thud: {
        trim: -6,
        way: 'world',
        play: (t, to) => {
          const out = space(to, 0.2);
          knock(
            t,
            [
              [0, 110],
              [0.1, 58],
              [0.32, 44],
            ],
            0.6,
            out,
          );
          tap(t, 'brown', 320, 0.96, 0.16, out);
          struck(
            t,
            [
              [196, 0.06, 0.7],
              [331, 0.042, 0.5],
              [517, 0.027, 0.36],
              [842, 0.015, 0.2],
            ],
            out,
            0.005,
          );
        },
      },
      crane: {
        trim: -3,
        way: 'world',
        // A hum switches on, the box snaps to it, and it lets go, when the crane does.
        play: (t, to, id) => {
          const { grip, drop } = liftOf(id);
          const out = space(to, 0.12);
          click(t, 1400, 0.16, out);
          hum(
            t + 0.05,
            grip - 0.05,
            [
              ['sine', 100, 0.6],
              ['triangle', 200, 0.25],
              ['sine', 400, 0.07],
            ],
            0.16,
            [0.35, 0.02],
            out,
          );
          steel(t + grip, 0.32, 0.7, out);
          const held = drop - 0.13 - grip;
          const on = hum(
            t + grip + 0.02,
            held,
            [
              ['sine', 100, 0.6],
              ['triangle', 200, 0.3],
              ['sine', 300, 0.12],
            ],
            0.24,
            [0.02, 0.06],
            out,
          );
          noise('pink', t + grip + 0.02, held + 0.02, filter('bandpass', 1500, 1.2, gain(0.12, on)));
          click(t + drop - 0.12, 1100, 0.2, out);
          steel(t + drop, 0.2, 0.9, out);
        },
      },
      // A pod breaks far off (#367): low and rolling, and it comes back once from across the bay.
      crash: {
        trim: -10,
        way: 'cue',
        play: (t, to) => {
          for (const [at, level, dark] of [
            [0, 1, 650],
            [0.34, 0.45, 380],
          ] as const) {
            const out = filter('lowpass', dark, 0.7, gain(level, to));
            /** Up fast, then down by itself. */
            const swell = (top: number, up: number, down: number) => {
              const node = shape(
                t + at,
                [
                  [0, 0],
                  [up, top],
                ],
                out,
              );
              node.gain.setTargetAtTime(0, t + at + up, down / 4);
              return node;
            };
            line(osc('triangle', 80, t + at, 2.2, swell(0.9, 0.006, 1.5)).frequency, t + at, [
              [0, 80],
              [0.2, 57],
              [0.5, 34],
            ]);
            // Laptops and phones play nothing that low: this is what's heard there.
            line(osc('triangle', 210, t + at, 1.4, swell(0.55, 0.006, 0.9)).frequency, t + at, [
              [0, 210],
              [0.25, 130],
              [0.7, 95],
            ]);
            const roll = filter('lowpass', 900, 0.7, swell(1, 0.04, 2.2));
            line(roll.frequency, t + at, [
              [0, 900],
              [0.8, 420],
              [2.2, 160],
            ]);
            noise('brown', t + at, 2.24, roll);
          }
        },
      },
      whale: { trim: -6, way: 'world', play: calf },
      call: { trim: -6, way: 'cue', play: calf },
      seals: {
        trim: -1,
        way: 'world',
        play: (t, to) => {
          bark(t, 350, to);
          bark(t + 0.33, 370, to);
          bark(t + 0.66, 345, to);
          bark(t + 1.08, 320, to);
        },
      },
      dolphins: {
        trim: 4,
        way: 'world',
        play: (t, to) => {
          const out = space(to, 0.45);
          for (const [at, a, b, c] of [
            [0, 2300, 3700, 2900],
            [0.42, 2600, 4100, 2500],
          ] as const) {
            const whistle = shape(
              t + at,
              [
                [0, 0],
                [0.05, 0.05],
                [0.26, 0.045],
                [0.34, 0],
              ],
              out,
            );
            line(osc('sine', a, t + at, 0.36, whistle).frequency, t + at, [
              [0, a],
              [0.17, b],
              [0.34, c],
            ]);
          }
          let at = 0.86;
          for (let i = 0; i < 12; i++) {
            tap(t + at, 'white', 3200, 0.1, 0.012, out);
            at += 0.062 - i * 0.003;
          }
          burst(
            t + 1.5,
            'white',
            0.5,
            [
              [0, 0],
              [0.03, 0.3],
              [0.2, 0.135],
              [1.1, 0],
            ],
            [
              [0, 700],
              [0.08, 2200],
              [1.1, 900],
            ],
            out,
          );
        },
      },
      bottle: {
        trim: 5,
        way: 'world',
        // Glass, then paper.
        play: (t, to) => {
          const out = space(to, 0.2);
          struck(
            t,
            [
              [1480, 0.09, 0.5],
              [2790, 0.05, 0.3],
              [4310, 0.02, 0.15],
            ],
            out,
            0.003,
          );
          [0.38, 0.55, 0.68, 0.9].forEach((at, i) => {
            tap(t + at, 'white', 2600 + i * 500, 0.09, 0.11, out);
          });
        },
      },
      badge: {
        trim: -6,
        way: 'cue',
        play: (t, to) => {
          const out = space(to, 0.4);
          [77, 81, 84].forEach((note, i) => {
            kalimba(t + i * 0.11, note, 0.2, out);
          });
        },
      },
      ride: {
        trim: -7,
        way: 'cue',
        play: (t, to) => {
          const out = space(to, 0.6);
          const chords = [
            [46, 58, 62, 65],
            [48, 60, 64, 67],
            [50, 62, 65, 69],
            [53, 60, 65, 69, 72],
          ];
          chords.forEach(([low = 0, ...notes], i) => {
            pad(t + i * 3, notes, i === 3 ? 4 : 3, 0.24, out, 900);
            bass(t + i * 3, low, 3.2, 0.26, out);
          });
          for (const [at, note] of [
            [0.5, 70],
            [1.25, 74],
            [2, 77],
            [3.5, 72],
            [4.25, 76],
            [5, 79],
            [6.5, 74],
            [7.25, 77],
            [8, 81],
            [9.2, 84],
            [9.95, 81],
            [10.7, 77],
          ] as const)
            kalimba(t + at, note, 0.2, out);
        },
      },
      found: {
        trim: -2,
        way: 'cue',
        play: (t, to) => {
          const out = space(to, 0.7);
          // A horn from far away.
          const far = shape(
            t,
            [
              [0, 0],
              [0.09, 0.2],
              [1.55, 0.184],
              [1.88, 0],
            ],
            out,
          );
          const soft = filter('lowpass', 420, 0.8, far);
          line(soft.frequency, t, [
            [0, 147],
            [0.22, 420],
            [1.6, 357],
            [1.88, 126],
          ]);
          for (const cents of [-5, 4])
            line(osc('sawtooth', hz(41), t, 1.9, gain(0.26, soft)).detune, t, [
              [0, cents - 70],
              [0.16, cents],
              [1.6, cents],
              [1.88, cents - 90],
            ]);
          noise('brown', t, 1.9, gain(0.12, soft));
          pad(t + 0.4, [53, 60, 64, 67, 69], 3, 0.22, out, 950);
          keys(t + 1.1, 72, 0.13, out, 3);
          keys(t + 1.7, 77, 0.13, out, 3);
          keys(t + 2.5, 81, 0.11, out, 3.4);
        },
      },
    },
    loops: {
      sea: {
        trim: -15,
        way: 'world',
        start: (to) =>
          lasting(to, (t, out, keep) => {
            const deep = gain(0.3, filter('lowpass', 420, 0.3, out));
            keep(noise('brown', t, undefined, deep));
            sway(keep, t, 0.06, 0.08, deep.gain);
            for (const [side, f, tone, speed] of [
              [-0.5, 0.093, 620, 1],
              [0.5, 0.071, 880, 0.83],
            ] as const) {
              const wave = gain(0.11, pan(side, out));
              sway(keep, t, f, 0.085, wave.gain);
              const band = filter('bandpass', tone, 0.5, wave);
              sway(keep, t, f, tone * 0.3, band.frequency);
              keep(noise('pink', t, undefined, band, speed));
            }
            return undefined;
          }),
      },
      wind: {
        trim: 6,
        way: 'world',
        start: (to) =>
          lasting(to, (t, out, keep) => {
            const level = gain(0.16, out);
            const band = filter('bandpass', 430, 2.2, level);
            keep(noise('pink', t, undefined, band));
            sway(keep, t, 0.11, 130, band.frequency);
            sway(keep, t, 0.043, 90, band.frequency);
            sway(keep, t, 0.077, 0.09, level.gain);
            // It swells as a breeze passes (#371): louder, and a little higher.
            return (gust) => {
              level.gain.setTargetAtTime(0.16 * (1 + 1.6 * gust), ctx.currentTime, 0.2);
              band.frequency.setTargetAtTime(430 + 260 * gust, ctx.currentTime, 0.2);
            };
          }),
      },
      // An old diesel, which follows the ship's speed and its boost.
      engine: {
        trim: -13,
        way: 'world',
        start: (to) =>
          lasting(to, (t, out, keep) => {
            const level = gain(0.34, out);
            const soft = filter('lowpass', 240, 0.9, level);
            const chug = gain(0.55, soft);
            const beat = ctx.createGain();
            beat.gain.value = 0.42;
            beat.connect(chug.gain);
            const saw = keep(osc('sawtooth', 44, t, undefined, chug));
            const sub = keep(osc('triangle', 88, t, undefined, gain(0.5, chug)));
            const rhythm = keep(osc('triangle', 5, t, undefined, beat));
            keep(noise('brown', t, undefined, gain(0.5, chug)));
            const wash = gain(0, out);
            keep(noise('pink', t, undefined, filter('bandpass', 1100, 0.4, wash)));
            return (speed, boost) => {
              const k = speed + boost * 0.7;
              for (const [param, to] of [
                [saw.frequency, 40 + k * 22],
                [sub.frequency, 80 + k * 44],
                [rhythm.frequency, 4.4 + k * 6.5],
                [soft.frequency, 200 + k * 240],
                [level.gain, 0.26 + k * 0.1],
                [wash.gain, k * 0.11],
              ] as const)
                param.setTargetAtTime(to, ctx.currentTime, 0.35);
            };
          }),
      },
      storm: {
        trim: -15,
        way: 'cue',
        start: (to) =>
          lasting(to, (t, out, keep) => {
            // As loud as the countdown is far.
            const all = gain(0, out);
            const low = gain(0.55, filter('lowpass', 190, 0.7, all));
            keep(noise('brown', t, undefined, low, 0.7));
            sway(keep, t, 0.17, 0.25, low.gain);
            const level = gain(0.24, all);
            const band = filter('bandpass', 560, 1.8, level);
            keep(noise('pink', t, undefined, band));
            sway(keep, t, 0.23, 230, band.frequency);
            sway(keep, t, 0.31, 0.12, level.gain);
            keep(noise('white', t, undefined, filter('highpass', 3800, 0.3, gain(0.045, all))));
            return (storm) => all.gain.setTargetAtTime(storm ** 0.6, ctx.currentTime, 0.3);
          }),
      },
    },
  };
}
