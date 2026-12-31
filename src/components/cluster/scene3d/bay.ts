import type { Animals } from '@/lib/scene/animals';
import { bayOf, type Bay } from '@/lib/scene/bay';
import type { Circle, ShipAt } from '@/lib/scene/hull';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';

import { buildFinds } from './bay-finds';
import { BAY_COLORS, createKit, readPaint, type BayPaint } from './bay-kit';
import { buildLand } from './bay-land';
import { buildSky } from './bay-sky';
import { buildBuoys } from './buoys';
import { compileInParts, inParts } from './parts';

import type { Air } from './air';
import type { AnimalScene } from './animals';
import type { SceneObjects } from './build';
import type { Sea } from './sea';
import type * as Signals from './signal';
import type { Sweep } from './sweep';
import type { Group, Object3D, PerspectiveCamera, Texture, WebGLRenderer } from 'three';

/**
 * The bay around the harbor (stage-8 #339), a lazy chunk that loads once the harbor shows, and fades in. Where things
 * are comes from `lib/scene/bay.ts`, which the ship's water and the camera use too. It moves only as idle motion.
 */

interface BayDeps {
  bay: Bay;
  sea: Sea;
  /** Everything on the water, which a pod's room hides. */
  cluster: Group;
  paint: BayPaint;
  /** The harbor's soft round glow. */
  glow: Texture;
  onLand: Sweep['onLand'];
  phone: boolean;
  camera: Pick<PerspectiveCamera, 'position'>;
}

/** Where things are, for the ship and its camera. */
export interface BayPlan extends Bay {
  /** What moves in the water, where it is now (#340). */
  movers: () => readonly Circle[];
  /** The plunger's raft among them, once it's there (#367). */
  raft?: () => readonly Circle[];
  /** Once their own chunks are there: the animals, and the clouds with the breeze (#371). */
  animals?: Animals;
  air?: Air['plan'];
}

export interface BayScene {
  plan: BayPlan;
  /** What it adds, for its shaders to be made before it shows. */
  parts: readonly Object3D[];
  /** Puts it into the harbor, with nothing of it to be seen until it fades in. */
  show: () => void;
  /** How much of it shows, from 0 to 1. */
  fade: (share: number) => void;
  /**
   * Moves it on by this many seconds, none under reduced motion, with the ship and what the camera looks at where they
   * are now. A ship left far out must not take the sea and the sky from a view of the harbor. True while an animal is
   * up, water flies, or a breeze blows.
   */
  step: (dt: number, ship: ShipAt, look: Vec3) => boolean;
  /** The whale, the seals, the dolphins, and the fishing boat come to live in it. */
  settle: (animals: AnimalScene) => void;
  /** The clouds and the breeze come to it. */
  breathe: (air: Air) => void;
  /** The sun, its light, and the stars, which bad weather hides, and the bottle with my message (#341). */
  sky: Group;
  bottle: Object3D;
  /** Losing the connection past the last buoys (#341). From here, or the bundler cuts what it shares with the bay out. */
  signal: () => Promise<typeof Signals>;
  /** The animals' drawing, once their chunk is there. */
  life: () => AnimalScene | undefined;
  dispose: () => void;
}

/** In parts: whoever builds it can let the page breathe between them. */
export function* buildBay({
  bay,
  sea,
  cluster,
  paint,
  glow,
  onLand,
  phone,
  camera,
}: BayDeps): Generator<undefined, BayScene> {
  const kit = createKit({ paint, glow, onLand });
  const land = yield* buildLand(kit, bay, phone);
  const finds = buildFinds(kit, bay);
  yield;
  const sky = buildSky(kit, bay, sea);
  const buoys = buildBuoys(kit, bay.lanes);
  const ashore = [land.group, finds.group, ...sky.banks, ...buoys.parts];
  const parts = [...ashore, sky.sky, sky.wide];
  let time = 0;
  let animals: AnimalScene | undefined;
  let air: Air | undefined;
  const plan: BayPlan = {
    ...bay,
    movers: () => [...(animals?.plan.solids() ?? []), ...(plan.raft?.() ?? [])],
  };
  const step = (dt: number, ship: ShipAt, look: Vec3) => {
    time += dt;
    sky.follow(look[0], look[2]);
    for (const part of [land, finds, sky]) part.step(time);
    buoys.step(dt, ship, animals?.splash);
    const blows = air?.step(dt, look) ?? false;
    const [x, y, z] = look;
    return (animals?.step(dt, ship, camera.position.distanceTo({ x, y, z })) ?? false) || blows;
  };
  return {
    plan,
    parts,
    show: () => {
      cluster.add(...ashore);
      // Until a frame is drawn the bottle would pick as if it floated in the middle of the scene.
      for (const part of ashore) part.updateWorldMatrix(true, true);
      sea.group.add(sky.sky);
      sea.water.add(sky.wide);
    },
    fade: (share) => {
      kit.shown.value = share;
    },
    step,
    sky: sky.sky,
    bottle: finds.bottle,
    signal: () => import('./signal'),
    life: () => animals,
    settle: (settlers) => {
      animals = settlers;
      plan.animals = settlers.plan;
      settlers.show();
    },
    breathe: (fresh) => {
      air = fresh;
      plan.air = fresh.plan;
      fresh.show();
    },
    dispose: () => {
      animals?.dispose();
      air?.dispose();
      for (const part of parts) part.removeFromParent();
      sky.reset();
      kit.dispose();
    },
  };
}

interface RaiseDeps {
  layout: SceneLayout;
  objects: Pick<SceneObjects, 'sea' | 'cluster' | 'glow' | 'onLand' | 'scene' | 'markers'>;
  renderer: Pick<WebGLRenderer, 'compileAsync'>;
  camera: PerspectiveCamera;
  canvas: Element;
  phone: boolean;
  /** The animals or the clouds are there: with motion off, only this draws them. */
  settled: () => void;
}

/** Builds it for a drawn harbor, with its shaders ready: made in the frame that first has it, they stall the page. */
export async function raiseBay(deps: RaiseDeps): Promise<BayScene> {
  const { layout, objects, renderer, camera, canvas, phone } = deps;
  const { sea, cluster, glow, onLand, scene } = objects;
  const paint = readPaint(canvas, BAY_COLORS);
  const bay = bayOf(layout);
  const built = await inParts(buildBay({ bay, sea, cluster, paint, glow, onLand, phone, camera }));
  await compileInParts(renderer, built.parts, camera, scene);
  let live = true;
  // Without them (offline, or after a deploy) the bay is as still as before, under an empty sky.
  const arrive = <T extends { dispose: () => void }>(come: Promise<T>, settle: (part: T) => void) =>
    come
      .then((part) => {
        if (!live) {
          part.dispose();
          return;
        }
        settle(part);
        deps.settled();
      })
      .catch(() => undefined);
  void arrive(
    // The plan, not the bay: the plunger's raft (#367) is added to it later.
    import('./animals').then(({ raiseAnimals }) => raiseAnimals({ ...deps, bay: built.plan })),
    built.settle,
  );
  void arrive(
    import('./air').then(({ raiseAir }) => raiseAir({ ...deps, bay })),
    built.breathe,
  );
  return {
    ...built,
    dispose: () => {
      live = false;
      built.dispose();
    },
  };
}
