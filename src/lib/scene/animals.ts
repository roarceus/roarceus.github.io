import { createDolphins, type Dolphins } from './dolphins';
import { createFishing, type Fishing } from './fishing';
import { type Circle, type ShipAt } from './hull';
import { createSeals, sealPlaces, type Seals } from './seals';
import { roomIn, waysIn, type Room, type Splashes } from './swimmers';
import { createWhale, type Whale } from './whale';

import type { Bay } from './bay';
import type { SceneLayout } from './layout';

/** Everything that moves in the bay by itself (stage-8 #340). Pure: no three.js. */
export interface Animals {
  whale: Whale;
  seals: Seals;
  dolphins: Dolphins;
  boat: Fishing;
  /** Moves them on; true while one is up, which is worth every frame. */
  step: (dt: number, ship: ShipAt) => boolean;
  /** What the ship stops at and sails around. */
  solids: () => Circle[];
  /** With motion off: no whale, no dolphins, the seals on their rocks. The boat lies where it is. */
  rest: () => void;
}

export interface AnimalDeps {
  random: () => number;
  water: Splashes;
  blow: Parameters<typeof createWhale>[0]['blow'];
  inView: Parameters<typeof createWhale>[0]['inView'];
  sees: Parameters<typeof createWhale>[0]['sees'];
}

/** The longest step, in seconds: after a longer frame they go on from where they were. */
const LONGEST = 0.1;
/** How far the plunger's raft gets while one of them is up. */
const DRIFTS = 8;
/** How far the fishing boat gets while the whale is up, and half its own length. */
const SAILS = 38;

/** In parts, so frames come in between while the ship's ways are worked out. */
export function* createAnimals(
  layout: SceneLayout,
  /** With the plunger's raft (#367) once it's there. */
  bay: Bay & { raft?: () => readonly Circle[] },
  { random, water, blow, inView, sees }: AnimalDeps,
): Generator<undefined, Animals> {
  const room = roomIn(layout, bay, yield* waysIn(layout));
  /** The same water without these in it. */
  const but =
    (others: () => readonly Circle[]): Room =>
    (x, z, ways) =>
      [...others(), ...(bay.raft?.() ?? []).map((raft) => ({ ...raft, r: raft.r + DRIFTS }))].reduce(
        (least, c) => Math.min(least, Math.hypot(x - c.x, z - c.z) - c.r),
        room(x, z, ways),
      );
  const boat = createFishing(bay);
  const whale = createWhale({
    // The boat goes on while the whale is up.
    room: but(() => [{ ...boat.at(), r: SAILS }, ...seals.solids()]),
    random,
    water,
    blow,
    inView,
    sees,
  });
  const seals = createSeals(sealPlaces(layout, bay, room), { room: but(whale.solids), random, water });
  const dolphins = createDolphins({
    room: but(() => [...whale.solids(), ...boat.solids()]),
    random,
    water,
  });
  return {
    whale,
    seals,
    dolphins,
    boat,
    solids: () => [...whale.solids(), ...seals.solids(), ...dolphins.solids(), ...boat.solids()],
    step: (time, ship) => {
      const dt = Math.min(LONGEST, time);
      if (dt <= 0) return false;
      boat.step(dt, ship);
      return [whale, seals, dolphins].map(({ step }) => step(dt, ship)).some(Boolean);
    },
    rest: () => {
      for (const { rest } of [whale, seals, dolphins]) rest();
    },
  };
}
