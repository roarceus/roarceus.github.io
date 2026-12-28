import { LIFT_MS } from './lift';

import type { Animals } from './animals';
import type { Vec3 } from './layout';
import type { SignalState } from './signal';

/**
 * What the harbor sounds like (stage-8 #350): the scene says how things are, and this works out what starts, what stops,
 * and how loud. Pure: no Web Audio, which `scene3d/sound.ts` has, and no three.js.
 */

/** What goes on until it's stopped. */
const LOOPS = ['sea', 'wind', 'music', 'engine', 'storm'] as const;
export type Loop = (typeof LOOPS)[number];
/** What plays once, and for how long, in ms: it never starts again while it still plays. */
export const SHOTS = {
  horn: 1300,
  blast: 600,
  thud: 1400,
  whale: 2600,
  seals: 1800,
  dolphins: 2600,
  bottle: 1600,
  badge: 1000,
  /** A pod breaks (#367). */
  crash: 2600,
  /** The calf in the dark, the ride's tune, and the lighthouse's notes (#341). */
  call: 2600,
  ride: 15_000,
  found: 5500,
} as const;
export type Shot = keyof typeof SHOTS;
type Sound = Loop | Shot | 'crane';

/** Where the visitor is, which changes how all of it sounds. */
export type Place = 'harbor' | 'room' | 'booth';
/** From 0 to 1: the ship's speed, its boost, the storm, how far the music has sunk, and a breeze's gust (#371). */
export type Levels = Record<'speed' | 'boost' | 'storm' | 'hush' | 'breeze', number>;

export type Cue =
  /** `id` is a crane's lift. */
  | { do: 'play' | 'stop'; sound: Sound; id?: string }
  | { do: 'set'; what: keyof Levels; to: number }
  | { do: 'place'; place: Place };

/** How things are now. */
export interface Harbor {
  /** The visitor has the helm, and the ship sails to a dock from there. */
  helm: boolean;
  docking: boolean;
  /** How often it has docked. */
  docks: number;
  at: Vec3;
  boost: boolean;
  /** What the cranes carry: `in:<slug>`, `out:<slug>`, or `barge:<slug>`. */
  lifts: readonly string[];
  /** The bay, once it's there, and what comes to it later: the animals, and the breeze (#371), whose gust is from 0 to 1. */
  bay:
    | {
        animals?:
          | {
              whale: Pick<Animals['whale'], 'up' | 'spine'>;
              seals: { all: readonly { state: string }[] };
              dolphins: { all: readonly { seen: boolean }[] };
            }
          | undefined;
        air?: { gust: () => number } | undefined;
      }
    | undefined;
  signal: Readonly<SignalState> | undefined;
  /** Inside a container, at my booth, and with the bottle's message open. */
  room: boolean;
  booth: boolean;
  note: boolean;
  badges: number;
  /** How many pods fail. */
  failing: number;
  /** Motion is off. */
  still: boolean;
}

/** `SECONDS`, `ENDINGS`, and `LIFT_MS`' keys as this file needs them: importing `signal.ts` would cut its chunk in two. */
const LEFT = 10;
const BACK = { beam: 3.5, ride: 9.5 };
/** The horn first, then the engine. */
const ENGINE_LATER = 1000;
const CRANES = 2;
/** The whale's first breath: how far along its line its snout is then. */
const BREATH = 2.2;
/** Dolphins this long under water are gone: the next one is another visit. */
const DIVE = 5000;
/** The ship's top speed without a boost, and how fast the engine follows, in seconds. */
const SHIP = { top: 22, eases: 0.3 };
/** When in the dark the calf calls, and when the lighthouse's beam sets out for the ship, in seconds. */
const DARK = { call: 1.2, beam: 4.1 };
/** An ending cut off sooner than this before its end was skipped. */
const SKIPPED = 0.6;
/** A level changes by at least this much. */
const STEP = 0.01;
/** A lift that goes this much before its time was cut short. */
const CUT = 200;

type Lift = keyof typeof LIFT_MS;
/** When in a lift the hook takes the container, and when it lets go, in seconds (`cranePath`). */
const HOLDS: Record<Lift, { grip: number; drop: number }> = {
  in: { grip: 0.3, drop: 1.53 },
  out: { grip: 0.68, drop: 1.54 },
  barge: { grip: 0.68, drop: 2.74 },
};

/** A lift's times, by its `id`. */
export function liftOf(id = '') {
  const kind = id.split(':')[0] as Lift;
  return { ms: LIFT_MS[kind], ...HOLDS[kind] };
}

/** What of the harbor is compared from one look to the next: the harbor's own parts change in place. */
function look(harbor: Harbor) {
  const { bay, signal } = harbor;
  const animals = bay?.animals;
  return {
    ...harbor,
    lifts: [...harbor.lifts],
    whale: animals?.whale.up() === true && (animals.whale.spine[0]?.x ?? 0) > BREATH,
    seals: animals?.seals.all.some(({ state }) => state === 'turn' || state === 'slide') ?? false,
    dolphins: animals?.dolphins.all.some(({ seen }) => seen) ?? false,
    // Inside a container there's none to be seen.
    breeze: harbor.room ? 0 : (bay?.air?.gust() ?? 0),
    phase: signal?.phase ?? 'clear',
    left: signal?.left ?? LEFT,
    time: signal?.time ?? 0,
    ending: signal?.ending,
  };
}

export interface Ears {
  /** What changes, now that the harbor is like this. `now` is in ms. */
  hear: (now: number, harbor: Harbor) => Cue[];
}

export function createEars(): Ears {
  let was: ReturnType<typeof look> | undefined;
  let then = 0;
  const loops = new Set<Loop>();
  /** Until when each one-time sound plays, and each lift's crane. */
  const until = new Map<Shot, number>();
  const cranes = new Map<string, number>();
  const levels: Levels = { speed: 0, boost: 0, storm: 0, hush: 0, breeze: 0 };
  let place: Place = 'harbor';
  let speed = 0;
  let engineFrom = 0;
  /** The rescue's own music plays until then. */
  let musicFrom = 0;
  /** When a dolphin was last seen. */
  let leapt = -Infinity;
  /** The rescue was heard in this dark. */
  let rescued = false;

  return {
    hear: (now, harbor) => {
      const cues: Cue[] = [];
      const is = look(harbor);
      const before = was ?? is;
      const seconds = was ? (now - then) / 1000 : 0;
      was = is;
      then = now;
      const { phase, still } = is;
      const black = phase === 'lost';

      const play = (sound: Shot) => {
        if (black && sound !== 'call' && sound !== 'found') return;
        if ((until.get(sound) ?? 0) > now) return;
        until.set(sound, now + SHOTS[sound]);
        cues.push({ do: 'play', sound });
      };
      const cut = (sound: Shot) => {
        if ((until.get(sound) ?? 0) > now) cues.push({ do: 'stop', sound });
        until.delete(sound);
      };
      const rescue = (sound: 'found' | 'ride') => {
        play(sound);
        musicFrom = now + SHOTS[sound];
      };

      if (black && before.phase !== 'lost') {
        for (const sound of [...until.keys()]) cut(sound);
        rescued = false;
      }

      // The ship.
      if (is.helm && !before.helm) {
        play('horn');
        engineFrom = now + ENGINE_LATER;
      }
      const docked = is.docks > before.docks;
      // With motion off it's there at once.
      if ((is.docking && !before.docking) || (docked && !before.docking)) play('blast');
      if (docked && !still) play('thud');

      // The cranes.
      for (const [id, end] of cranes) {
        if (is.lifts.includes(id) && !black) {
          if (end <= now) cranes.delete(id);
          continue;
        }
        cranes.delete(id);
        if (end - now > CUT) cues.push({ do: 'stop', sound: 'crane', id });
      }
      for (const id of is.lifts) {
        if (before.lifts.includes(id) || still || black || cranes.size >= CRANES) continue;
        cranes.set(id, now + liftOf(id).ms);
        cues.push({ do: 'play', sound: 'crane', id });
      }

      // The animals.
      if (still) for (const sound of ['whale', 'seals', 'dolphins'] as const) cut(sound);
      else {
        if (is.whale && !before.whale) play('whale');
        if (is.seals && !before.seals) play('seals');
        if (is.dolphins && !before.dolphins && now - leapt > DIVE) play('dolphins');
      }
      if (is.dolphins) leapt = now;

      if (is.note && !before.note) play('bottle');
      if (is.badges > before.badges) play('badge');
      if (is.failing > before.failing) play('crash');

      // The rescues (#341).
      if (
        black &&
        !rescued &&
        is.ending !== 'cut' &&
        is.time >= (is.ending === 'ride' ? DARK.call : DARK.beam)
      ) {
        rescued = true;
        if (is.ending === 'ride') play('call');
        else rescue('found');
      }
      if (phase === 'ride' && before.phase !== 'ride') rescue('ride');
      if (before.ending && !is.ending) {
        const back = before.phase === 'beam' || before.phase === 'ride' ? BACK[before.phase] : Infinity;
        if (before.ending === 'cut') rescue('found');
        else if (before.time < back - SKIPPED) {
          for (const sound of ['call', 'ride', 'found'] as const) cut(sound);
          musicFrom = 0;
        }
      }

      // What goes on.
      const losing = phase === 'losing' && !is.room;
      const wanted: Record<Loop, boolean> = {
        sea: !black,
        wind: !black && phase !== 'ride',
        music: !is.ending && now >= musicFrom,
        engine: is.helm && !is.ending && now >= engineFrom,
        storm: losing,
      };
      const moved = Math.hypot(is.at[0] - before.at[0], is.at[2] - before.at[2]);
      if (seconds > 0)
        speed += (Math.min(1, moved / seconds / SHIP.top) - speed) * Math.min(1, seconds / SHIP.eases);
      const gone = losing ? 1 - is.left / LEFT : 0;
      const next: Levels = { speed, boost: Number(is.boost), storm: gone, hush: gone, breeze: is.breeze };
      for (const what of Object.keys(next) as (keyof Levels)[]) {
        const to = next[what];
        // Back at nothing it's nothing, not nearly.
        if (Math.abs(to - levels[what]) < STEP && (to !== 0 || levels[what] === 0)) continue;
        levels[what] = to;
        cues.push({ do: 'set', what, to });
      }
      for (const sound of LOOPS) {
        if (wanted[sound] === loops.has(sound)) continue;
        if (wanted[sound]) loops.add(sound);
        else loops.delete(sound);
        cues.push({ do: wanted[sound] ? 'play' : 'stop', sound });
      }
      const here = is.room ? 'room' : is.booth ? 'booth' : 'harbor';
      if (here !== place) cues.push({ do: 'place', place: (place = here) });
      return cues;
    },
  };
}
