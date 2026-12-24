import { smoothstep } from './bay';

/**
 * Losing the connection past the last buoys (stage-8 #341): the ship is `kubectl`, so sailing out of the bay loses the
 * cluster. A countdown, then the error, and then the lighthouse or a whale brings the ship back. Pure: no three.js.
 */

/** How long the connection lasts out there. */
export const SECONDS = 10;
/** How much faster it comes back. */
const BACK = 2.5;
/** Closer by this many units a second is on the way home. */
const CLOSER = 0.4;
/** How long it takes to believe that the ship turned, in seconds. */
const TURN = 0.25;
/** One frame counts for no more than this, after a hidden tab too. */
const LONGEST = 0.5;
/** How often it's the whale. */
const WHALE = 0.2;

/** How each one goes: the dark with the error, then the way back, in seconds. */
export const ENDINGS = {
  beam: { lost: 5.5, back: 3.5 },
  ride: { lost: 4.2, back: 9.5 },
  /** With motion off. */
  cut: { lost: 4.2, back: 0 },
} as const;
export type Ending = keyof typeof ENDINGS;

export interface SignalState {
  phase: 'clear' | 'losing' | 'lost' | 'beam' | 'ride';
  /** Seconds until the connection is gone. */
  left: number;
  /** The ship is on its way back. */
  homeward: boolean;
  /** Seconds into an ending's phase. */
  time: number;
  ending: Ending | undefined;
}

export interface Around {
  /** How far past the last buoys the ship is; less than 0 in the bay. */
  past: number;
  /** It sails home by itself. */
  homing: boolean;
  /** Motion is off. */
  still: boolean;
}

export interface Signal {
  step: (dt: number, around: Around) => void;
  /** To the end of an ending; false when there is none. */
  skip: () => boolean;
  /** Nobody steers: from the dark until the ship is back. */
  locked: () => boolean;
  state: () => Readonly<SignalState>;
}

const CLEAR: SignalState = { phase: 'clear', left: SECONDS, homeward: false, time: 0, ending: undefined };

export function createSignal({
  random,
  whale,
}: {
  random: () => number;
  /** Whether there's one to call. */
  whale: () => boolean;
}): Signal {
  let state = { ...CLEAR };
  let was = -Infinity;
  /** From 0, away, to 1, homeward. */
  let turned = 0;
  let wasStill = false;
  const reset = () => {
    state = { ...CLEAR };
    was = -Infinity;
    turned = 0;
  };
  const locked = () => state.ending !== undefined;
  const count = (dt: number, { past, homing, still }: Around) => {
    const closer = homing || past < was - CLOSER * dt;
    was = past;
    const clear = state.phase === 'clear';
    if (clear && past <= 0) {
      turned = 0;
      return;
    }
    turned = Math.min(1, Math.max(0, turned + (closer ? dt : -dt) / TURN));
    const homeward = homing || past <= 0 || turned > 0.5;
    // Still past the buoys, but homeward: it's lost again only once the ship turns away.
    if (clear && homeward) return;
    state.homeward = homeward;
    state.phase = 'losing';
    state.left = Math.min(SECONDS, state.left + (homeward ? BACK : -1) * dt);
    if (homeward && state.left === SECONDS) state = { ...CLEAR };
    if (state.left > 0) return;
    const ending = still ? 'cut' : random() < WHALE && whale() ? 'ride' : 'beam';
    state = { ...CLEAR, phase: 'lost', left: 0, ending };
  };
  return {
    locked,
    state: () => state,
    skip: () => {
      if (!locked()) return false;
      reset();
      return true;
    },
    step: (seconds, around) => {
      const dt = Math.min(LONGEST, seconds);
      const { ending } = state;
      const paused = around.still && !wasStill;
      wasStill = around.still;
      if (!ending) {
        count(dt, around);
        return;
      }
      state.time += dt;
      const { lost, back } = ENDINGS[ending];
      if (paused || (state.phase !== 'lost' && state.time >= back)) reset();
      else if (state.phase === 'lost' && state.time >= lost) {
        if (ending === 'cut') reset();
        else state = { ...state, phase: ending, time: 0 };
      }
    },
  };
}

/** How bad the weather is in a phase, from 0 to 1. */
export function stormOf({ phase, left, time, ending }: SignalState): number {
  if (phase === 'losing') return left < SECONDS ? 0.12 + 0.88 * smoothstep(0, SECONDS, SECONDS - left) : 0;
  if (phase === 'lost') return ending === 'ride' && time > 1 ? 0.75 : 1 - 0.35 * smoothstep(3.6, 5, time);
  if (phase === 'beam') return 0.65 * (1 - smoothstep(0.3, 3, time));
  if (phase === 'ride') return 0.75 * (1 - smoothstep(0, 3.4, time));
  return 0;
}

/** Whether the ship's lights are on: they fail in bad weather, slowly enough to be safe to look at. */
export const flicker = (time: number, storm: number): boolean =>
  storm < 0.25 || Math.sin(time * 9) + Math.sin(time * 5.3) > storm * 1.3 - 0.9;
