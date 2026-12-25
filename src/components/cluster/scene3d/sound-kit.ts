/**
 * The instruments the harbor's sounds are made with (stage-8 #350), in Web Audio: no recordings, so nothing to load or to
 * license. The numbers are `docs/concepts/harbor-sounds.html`'s, which I picked by ear: don't tidy them.
 */

/** Seconds after the start, and a value there: straight lines in between. */
type Points = readonly (readonly [at: number, value: number])[];
type Noise = 'white' | 'pink' | 'brown';
/** Something that goes on until it's stopped. */
export interface Lasting {
  set?: ((a: number, b: number) => void) | undefined;
  /** Fades out over about this many seconds. */
  stop: (fade: number) => void;
}

/** A note's frequency, by its MIDI number. */
export const hz = (note: number) => 440 * 2 ** ((note - 69) / 12);

export type Kit = ReturnType<typeof createSoundKit>;

export function createSoundKit(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate;
  const random = () => Math.random() * 2 - 1;

  const buffer = (seconds: number, fill: (data: Float32Array) => void, channels = 1) => {
    const made = ctx.createBuffer(channels, Math.floor(seconds * rate), rate);
    for (let c = 0; c < channels; c++) fill(made.getChannelData(c));
    return made;
  };
  /** Its end fades over its start, so a loop has no click. */
  const seamless = (data: Float32Array) => {
    const over = Math.floor(rate * 0.4);
    const end = data.length - over;
    for (let i = 0; i < over; i++) {
      const k = i / over;
      data[end + i] = (data[end + i] ?? 0) * Math.sqrt(1 - k) + (data[i] ?? 0) * Math.sqrt(k);
    }
  };
  const noises: Record<Noise, AudioBuffer> = {
    white: buffer(4, (data) => {
      data.forEach((_, i) => (data[i] = random() * 0.5));
    }),
    pink: buffer(7, (data) => {
      let [a, b, c] = [0, 0, 0];
      data.forEach((_, i) => {
        const w = random();
        a = 0.99765 * a + w * 0.099;
        b = 0.963 * b + w * 0.2965;
        c = 0.57 * c + w * 1.0527;
        data[i] = (a + b + c + w * 0.1848) * 0.12;
      });
      seamless(data);
    }),
    brown: buffer(9, (data) => {
      let v = 0;
      data.forEach((_, i) => {
        v = (v + random() * 0.02) / 1.002;
        data[i] = v * 3;
      });
      seamless(data);
    }),
  };
  /** How the bay echoes. */
  const impulse = buffer(
    3.2,
    (data) => {
      let low = 0;
      data.forEach((_, i) => {
        const k = i / data.length;
        low += (random() - low) * (0.5 - 0.42 * k);
        data[i] = low * (1 - k) ** 3.2;
      });
    },
    2,
  );

  const gain = (value: number, to?: AudioNode) => {
    const node = ctx.createGain();
    node.gain.value = value;
    if (to) node.connect(to);
    return node;
  };
  const filter = (type: BiquadFilterType, frequency: number, q: number, to: AudioNode) => {
    const node = ctx.createBiquadFilter();
    node.type = type;
    node.frequency.value = frequency;
    node.Q.value = q;
    node.connect(to);
    return node;
  };
  const pan = (value: number, to: AudioNode) => {
    const node = ctx.createStereoPanner();
    node.pan.value = value;
    node.connect(to);
    return node;
  };
  const line = (param: AudioParam, t: number, points: Points) => {
    points.forEach(([at, value], i) => {
      if (i) param.linearRampToValueAtTime(value, t + at);
      else param.setValueAtTime(value, t + at);
    });
  };
  /** A gain that follows `points`. */
  const shape = (t: number, points: Points, to: AudioNode) => {
    const node = gain(0, to);
    line(node.gain, t, points);
    return node;
  };
  const osc = (
    type: OscillatorType,
    frequency: number,
    t: number,
    seconds: number | undefined,
    to: AudioNode | AudioParam,
  ) => {
    const node = ctx.createOscillator();
    node.type = type;
    node.frequency.value = frequency;
    if (to instanceof AudioParam) node.connect(to);
    else node.connect(to);
    node.start(t);
    if (seconds !== undefined) node.stop(t + seconds);
    return node;
  };
  const noise = (kind: Noise, t: number, seconds: number | undefined, to: AudioNode, speed = 1) => {
    const node = ctx.createBufferSource();
    node.buffer = noises[kind];
    node.loop = true;
    node.playbackRate.value = speed;
    node.connect(to);
    node.start(t, Math.random() * 3);
    if (seconds !== undefined) node.stop(t + seconds);
    return node;
  };
  const echoes = new WeakMap<AudioNode, { room: AudioNode; level: number }>();
  /** The bay's echo, heard in `to`. One is enough for many sounds: making one stalls a phone for a moment. */
  const echo = (to: AudioNode) => {
    const room = ctx.createConvolver();
    room.buffer = impulse;
    room.connect(to);
    return room;
  };
  /** A way out for one sound, this loud, whose echo is in `room`. */
  const way = (level: number, to: AudioNode, room: AudioNode) => {
    const node = gain(level, to);
    echoes.set(node, { room, level });
    return node;
  };
  /** A way in to one of those that also echoes over the bay. */
  const space = (to: AudioNode, wet: number) => {
    const node = gain(1, to);
    const { room, level } = echoes.get(to) ?? {};
    if (room) node.connect(gain(wet * (level ?? 1), room));
    return node;
  };
  const lasting = (
    to: AudioNode,
    build: (
      t: number,
      out: AudioNode,
      keep: <T extends AudioScheduledSourceNode>(node: T) => T,
    ) => Lasting['set'],
  ): Lasting => {
    // Out on a gain of its own: cancelling a ramp halfway jumps back to its start, which clicks.
    const end = gain(1, to);
    const out = shape(
      ctx.currentTime,
      [
        [0, 0],
        [1.2, 1],
      ],
      end,
    );
    const parts: AudioScheduledSourceNode[] = [];
    const set = build(ctx.currentTime, out, (node) => {
      parts.push(node);
      return node;
    });
    return {
      set,
      stop: (fade) => {
        const now = ctx.currentTime;
        end.gain.setTargetAtTime(0, now, fade / 4);
        for (const part of parts) part.stop(now + fade * 1.6);
      },
    };
  };

  const pad = (
    t: number,
    notes: readonly number[],
    seconds: number,
    level: number,
    to: AudioNode,
    bright: number,
  ) => {
    const out = shape(
      t,
      [
        [0, 0],
        [Math.min(2.2, seconds * 0.35), level],
        [seconds * 0.75, level * 0.8],
        [seconds + 1.8, 0],
      ],
      to,
    );
    const soft = filter('lowpass', bright, 0.4, out);
    line(soft.frequency, t, [
      [0, bright * 0.5],
      [seconds * 0.5, bright],
      [seconds + 1.8, bright * 0.5],
    ]);
    for (const note of notes)
      for (const cents of [-6, 6])
        osc('sawtooth', hz(note), t, seconds + 1.9, gain(0.22, soft)).detune.value = cents;
  };
  const keys = (t: number, note: number, level: number, to: AudioNode, long: number) => {
    const f = hz(note);
    const out = shape(
      t,
      [
        [0, 0],
        [0.008, level],
      ],
      to,
    );
    out.gain.setTargetAtTime(0, t + 0.01, long / 5);
    const { frequency } = osc('sine', f, t, long, out);
    const bend = (points: Points, tone: number, seconds: number) => {
      const node = ctx.createGain();
      node.gain.value = 0;
      node.connect(frequency);
      line(node.gain, t, points);
      osc('sine', tone, t, seconds, node);
    };
    bend(
      [
        [0, f * 1.1],
        [0.5, f * 0.25],
        [long, 0],
      ],
      f,
      long,
    );
    bend(
      [
        [0, f * 0.7],
        [0.06, 0],
      ],
      f * 7,
      0.08,
    );
  };
  /** Tones that are struck and fade: each one's frequency, how loud it is, and how long it takes. */
  const struck = (
    t: number,
    tones: readonly (readonly [f: number, level: number, fade: number])[],
    to: AudioNode,
    rise = 0.004,
  ) => {
    for (const [f, level, fade] of tones) {
      const out = shape(
        t,
        [
          [0, 0],
          [rise, level],
        ],
        to,
      );
      out.gain.setTargetAtTime(0, t + rise + 0.001, fade / 4);
      osc('sine', f, t, fade + 0.3, out);
    }
  };
  const kalimba = (t: number, note: number, level: number, to: AudioNode) => {
    const f = hz(note);
    struck(
      t,
      [
        [f, level, 1.33],
        [f * 2, level * 0.18, 0.53],
        [f * 5.4, level * 0.12, 0.107],
      ],
      to,
    );
  };
  const bass = (t: number, note: number, seconds: number, level: number, to: AudioNode) => {
    const out = shape(
      t,
      [
        [0, 0],
        [0.03, level],
        [seconds * 0.6, level * 0.6],
        [seconds, 0],
      ],
      to,
    );
    osc('sine', hz(note), t, seconds, out);
    osc('triangle', hz(note + 12), t, seconds, gain(0.22, out));
  };
  const tap = (t: number, kind: Noise, f: number, level: number, seconds: number, to: AudioNode) => {
    const out = shape(
      t,
      [
        [0, 0],
        [0.004, level],
        [seconds, 0],
      ],
      to,
    );
    noise(kind, t, seconds + 0.02, filter('bandpass', f, 0.7, out));
  };
  /** A low knock that falls from the first of these to the last. */
  const knock = (t: number, falls: Points, level: number, to: AudioNode) => {
    const [end = 0.3] = falls.at(-1) ?? [];
    const out = shape(
      t,
      [
        [0, 0],
        [0.006, level],
        [end, 0],
      ],
      to,
    );
    line(osc('sine', 95, t, end + 0.03, out).frequency, t, falls);
  };
  /**
   * Steel: a knock that rings a row of narrow filters. It has no tone that falls, which is what sounded like rubber.
   */
  const steel = (t: number, level: number, ring: number, to: AudioNode) => {
    const hit = ctx.createGain();
    line(hit.gain, t, [
      [0, 0],
      [0.001, 1],
      [0.014, 0.25],
      [0.03, 0],
    ]);
    noise('white', t, 0.04, hit);
    for (const [f, v] of [
      [173, 1.1],
      [268, 1],
      [419, 0.9],
      [587, 0.8],
      [911, 0.75],
      [1373, 0.6],
      [2147, 0.45],
      [3310, 0.3],
    ] as const)
      hit.connect(filter('bandpass', f, 22 * ring, gain(level * v * 9, to)));
    tap(t, 'brown', 210, level * 2.2, 0.07, to);
    tap(t, 'white', 3600, level * 0.35, 0.02, to);
  };
  /** A bright, light click of metal. */
  const click = (t: number, f: number, level: number, to: AudioNode) => {
    tap(t, 'white', f, level, 0.012, to);
    struck(
      t,
      [
        [f, level * 0.3, 0.088],
        [f * 1.52, level * 0.2, 0.088],
        [f * 2.31, level * 0.12, 0.088],
      ],
      to,
      0.001,
    );
  };

  return {
    ctx,
    gain,
    filter,
    pan,
    line,
    shape,
    osc,
    noise,
    echo,
    way,
    space,
    lasting,
    pad,
    keys,
    struck,
    kalimba,
    bass,
    tap,
    knock,
    steel,
    click,
  };
}
