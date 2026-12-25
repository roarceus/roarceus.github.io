import {
  BARGE_LATER,
  bargePath,
  craneAt,
  cranePath,
  HOOK,
  HOP_MS,
  hopAside,
  OFF_BARGE,
  type CraneKey,
} from '@/lib/scene/crane';
import type { Vec3 } from '@/lib/scene/layout';
import { LIFT_MS } from '@/lib/scene/lift';
import { easeInOutCubic, podRise } from '@/lib/scene/motion';
import { BARGE, POD } from '@/lib/scene/places';

import type { Barge } from './barges';
import type { Crane } from './cranes';
import type { Mesh } from 'three';

/**
 * Where every container is, frame by frame (stage-8 #308): on its place, on its way there, or on a crane's
 * hook. The places come from the layout and what's there from the game, so whatever cuts a lift short, every
 * container ends where it belongs. `adapter.ts` tells it what changes.
 */

/** The concept's hop from one place to another. */
const MOVE = { ms: 520, up: 2.4 };
/** One that leaves a barge no crane reaches shrinks while the hook swings to the pier; one scaled away, anywhere. */
const LEAVE_MS = { placed: 300, scaled: 500 };
/** One that has to wait grows on the deck, once the barge is up. */
const COME_MS = 500;
/** One that moves up a row on a barge goes over the others. */
const OVER = 3;
/** A raised pod covers `dt * 8` of the way each frame (the concept's). */
const EASE = 8;
const SETTLED = 0.005;
const shortWay = (turn: number) => Math.atan2(Math.sin(turn), Math.cos(turn));
/** The shaft of light shows once a pod is raised this much. */
const SHAFT = 0.3;

/** A container's place on a node's barge, and how far it's turned there. */
interface Berth {
  from: Vec3;
  turn: number;
  node: string;
}

interface Standing {
  body: Mesh;
  /** The pod's own size, as the mesh's scale. */
  size: number;
  /** Its place, and how far it's turned there. */
  home: Vec3;
  turn: number;
  /** The game has it: not taken away, or not back yet. */
  here: boolean;
  /** The node whose barge it waits on. */
  barge: string | undefined;
  /** It shrinks off that barge, from where it stood. */
  leaves?: (Berth & { ms: number; share: number; start?: number }) | undefined;
  /** It's new on its barge, and how much of it is there. */
  comes?: { start?: number } | undefined;
  share: number;
  raised: number;
  move?: { from: Vec3; up: number; start?: number } | undefined;
}

interface Lift {
  slug: string;
  dir: 'in' | 'out';
  crane: Crane;
  path: readonly CraneKey[];
  /** The pod that stood on it, which hops out of the way. */
  top: string | undefined;
  /** It comes from here, not from the pier. */
  berth: Berth | undefined;
  ms: number;
  start?: number;
}

interface PodLook {
  selected: boolean;
  /** The skill filter matches it. */
  lit: boolean;
}

export interface PodMotion {
  /** One that `comes` to a barge grows there. */
  add: (
    slug: string,
    body: Mesh,
    size: number,
    state: { here: boolean; barge: string | undefined; comes: boolean },
  ) => void;
  remove: (slug: string) => void;
  /** Gives a pod a new place: a hop, or a lift by crane from the barge. */
  move: (slug: string, to: Vec3, turn: number) => void;
  /** The nodes with pods waiting, whose barges come up; the others sink once they're empty. */
  moor: (nodes: ReadonlySet<string>, atOnce?: boolean) => void;
  /** Which pod stands on which, the upper one first. */
  stack: (on: ReadonlyMap<string, string>) => void;
  /** The game takes a pod away, or brings it back: by crane where its node has one. */
  go: (slug: string, here: boolean) => void;
  /** Puts every pod where it is at a frame's time; returns whether one keeps moving. */
  step: (now: number, reduced: boolean, look: (slug: string) => PodLook) => boolean;
  /** The lifts now, `in:<slug>` or `out:<slug>`. */
  lifting: () => string[];
  /** The same for the sound, which takes as long as the lift: one from a barge is `barge:<slug>`. */
  lifts: () => string[];
  /** Puts every pod on its place. */
  stop: () => void;
}

export function podMotion({
  cranes,
  barges,
  shaft,
  nodeOf,
}: {
  cranes: ReadonlyMap<string, Crane>;
  barges: ReadonlyMap<string, Barge>;
  shaft: Mesh;
  /** The node a pod runs on; none while it waits for one. */
  nodeOf: (slug: string) => string | undefined;
}): PodMotion {
  const pods = new Map<string, Standing>();
  /** One lift a crane, by node. */
  const lifts = new Map<string, Lift>();
  let under: ReadonlyMap<string, string> = new Map();
  /** The nodes with pods waiting. */
  let called: ReadonlySet<string> = new Set();
  let last: number | undefined;

  const topOf = (slug: string) => [...under].find(([, lower]) => lower === slug)?.[0];
  /** Where a pod stands now: one whose lower one is away stands on the ground. */
  const place = (slug: string, pod: Standing): Vec3 => {
    const lower = pods.get(under.get(slug) ?? '');
    return lower && !lower.here ? lower.home : pod.home;
  };

  /** Ends a node's lift at once, its hook up. */
  const land = (node: string) => {
    const lift = lifts.get(node);
    if (!lift) return;
    lifts.delete(node);
    lift.crane.set(craneAt(lift.path, Infinity));
  };

  const start = (slug: string, pod: Standing, dir: Lift['dir'], berth?: Berth) => {
    const node = nodeOf(slug);
    const crane = cranes.get(node ?? '');
    // Gone until the crane brings it, and there until the crane takes it; with no crane, at once.
    pod.body.visible = berth !== undefined || (dir === 'in') !== (node !== undefined && crane !== undefined);
    if (node === undefined || !crane) return;
    land(node);
    const [x, y, z] = pod.home;
    const hooked = (middle: number) => middle + (HOOK / POD.size - 0.5) * pod.size;
    const slot = { ...crane.aim(x, z), height: hooked(y) };
    const top = topOf(slug);
    lifts.set(node, {
      slug,
      dir,
      crane,
      path: berth
        ? bargePath(
            crane.pose(),
            {
              ...crane.aim(berth.from[0], berth.from[2]),
              height: hooked(berth.from[1]),
              turn: shortWay(berth.turn - pod.turn),
            },
            slot,
          )
        : cranePath(dir, crane.pose(), crane.yard, slot),
      top,
      berth,
      ms: berth
        ? Math.max(LIFT_MS.barge, top === undefined ? 0 : HOP_MS.in + BARGE_LATER)
        : Math.max(LIFT_MS[dir], top === undefined ? 0 : HOP_MS[dir]),
    });
  };

  /** Hangs a pod on the hook. The furthest places are just past the end of the jib, so it swings out to them. */
  const hang = ({ crane, path }: Lift, pod: Standing, at: ReturnType<typeof craneAt>) => {
    const [x, , z] = pod.home;
    const { angle, reach } = crane.aim(x, z);
    const end = crane.under({ angle, reach });
    const there = path.slice(1).flatMap((key) => (key.angle === angle ? [key.height] : []));
    const [top, low] = [Math.max(...there), Math.min(...there)];
    const near = Math.abs(at.angle - angle) < 1e-6 ? (top - at.height) / (top - low) : 0;
    const under = crane.under(at);
    const bottom = at.height - (HOOK / POD.size) * pod.size;
    pod.body.position.set(
      under.x + (x - end.x) * near,
      bottom + (pod.size * at.size) / 2,
      under.z + (z - end.z) * near,
    );
    // A lift's turn counts from how the container stands on its place.
    pod.body.rotation.y = pod.turn + at.turn;
    pod.body.scale.setScalar(pod.size * at.size);
    pod.body.visible = at.size > 0;
  };

  return {
    add: (slug, body, size, { here, barge, comes }) => {
      pods.set(slug, {
        body,
        size,
        home: body.position.toArray(),
        turn: body.rotation.y,
        here,
        barge,
        raised: 0,
        comes: comes ? {} : undefined,
        share: comes ? 0 : 1,
      });
      body.visible = here && !comes;
    },
    remove: (slug) => {
      for (const [node, lift] of lifts) if (lift.slug === slug || lift.top === slug) land(node);
      pods.delete(slug);
    },
    move: (slug, to, turn) => {
      const pod = pods.get(slug);
      if (!pod) return;
      const placed = pod.barge !== undefined && nodeOf(slug) !== undefined;
      const from = pod.body.position.toArray();
      const [was, wasTurned] = [pod.home, pod.turn];
      pod.home = to;
      pod.turn = turn;
      const along = Math.hypot(to[0] - was[0], to[2] - was[2]) < BARGE.across + SETTLED;
      const up = pod.barge === undefined ? MOVE.up : along ? 0 : OVER;
      pod.move = placed ? undefined : { from, up };
      if (!placed || pod.barge === undefined) return;
      const berth = { from: was, turn: wasTurned, node: pod.barge };
      pod.barge = undefined;
      if (cranes.get(berth.node)?.overBarge) {
        start(slug, pod, 'in', berth);
        return;
      }
      start(slug, pod, 'in');
      if (lifts.get(berth.node)?.slug !== slug) return;
      pod.leaves = { ...berth, ms: LEAVE_MS.placed, share: 1 };
      pod.body.visible = true;
    },
    moor: (nodes, atOnce = false) => {
      called = nodes;
      if (atOnce) for (const [node, barge] of barges) barge.call(nodes.has(node), true);
    },
    stack: (on) => {
      under = new Map(on);
    },
    go: (slug, here) => {
      const pod = pods.get(slug);
      if (!pod || pod.here === here) return;
      pod.here = here;
      // On its way out it finishes a hop first: that's shorter than the hook's way to it.
      if (here) pod.move = undefined;
      start(slug, pod, here ? 'in' : 'out');
      pod.leaves =
        here || pod.barge === undefined
          ? undefined
          : { from: pod.home, turn: pod.turn, node: pod.barge, ms: LEAVE_MS.scaled, share: pod.share };
      pod.comes = undefined;
      pod.share = 1;
      if (pod.leaves) pod.body.visible = true;
    },
    step: (now, reduced, look) => {
      const passed = last === undefined ? 0 : now - last;
      const dt = Math.min(0.05, passed / 1000);
      last = now;
      for (const [node, lift] of lifts) {
        lift.start ??= now;
        if (reduced || now - lift.start >= lift.ms) land(node);
      }
      const busy = new Map(
        [...lifts.values()].flatMap((lift) => [
          [lift.slug, lift] as const,
          ...(lift.top === undefined ? [] : [[lift.top, lift] as const]),
        ]),
      );
      let moving = lifts.size > 0;
      for (const pod of pods.values()) {
        if (!pod.leaves) continue;
        pod.leaves.start ??= now;
        if (reduced || now - pod.leaves.start >= pod.leaves.ms) pod.leaves = undefined;
        else moving = true;
      }
      // A barge goes down only once nothing stands on it, and what the crane took is clear of it.
      const held = new Set([
        ...[...pods.values()].map(({ leaves }) => leaves?.node),
        ...[...lifts.values()].map(({ berth, start }) =>
          now - (start ?? now) < OFF_BARGE.clear ? berth?.node : undefined,
        ),
      ]);
      for (const [node, barge] of barges) {
        barge.call(called.has(node) || held.has(node));
        if (barge.step(passed, reduced)) moving = true;
      }
      for (const pod of pods.values()) {
        if (!pod.comes) continue;
        // First the barge comes up, then what waits on it.
        if ((barges.get(pod.barge ?? '')?.y() ?? 0) === 0) pod.comes.start ??= now;
        const k = reduced ? 1 : (now - (pod.comes.start ?? now)) / COME_MS;
        pod.share = easeInOutCubic(Math.min(1, k));
        if (k >= 1) pod.comes = undefined;
        else moving = true;
      }
      const covered = new Set([...under].flatMap(([slug, lower]) => (pods.has(slug) ? [lower] : [])));
      let lightsUp = false;
      for (const [slug, pod] of pods) {
        const { body, size } = pod;
        const node = nodeOf(slug);
        const lift = busy.get(slug);
        const { selected, lit } = look(slug);
        const to = lift
          ? 0
          : podRise({
              selected: selected && pod.barge === undefined,
              // Past islands have no crane: nothing moves there.
              lit: lit && (node === undefined || cranes.has(node)),
              covered: covered.has(slug),
            });
        pod.raised += (to - pod.raised) * (reduced ? 1 : Math.min(1, dt * EASE));
        if (Math.abs(to - pod.raised) < SETTLED) pod.raised = to;
        else moving = true;

        const [x, y, z] = place(slug, pod);
        /** On its place, or on its hop there. */
        const stand = () => {
          const afloat = barges.get(pod.barge ?? '')?.y() ?? 0;
          // It grows from the deck, not around its middle.
          const grows = (size * (pod.share - 1)) / 2;
          body.position.set(x, y + pod.raised + afloat + grows, z);
          body.rotation.y = pod.turn;
          body.scale.setScalar(size * pod.share);
          if (!pod.move) return;
          const { from, up } = pod.move;
          // The one in front isn't off the barge yet.
          if (!reduced && pod.barge !== undefined && held.has(pod.barge) && pod.move.start === undefined) {
            body.position.set(...from);
            moving = true;
            return;
          }
          pod.move.start ??= now;
          const far = Math.hypot(x - from[0], y - from[1], z - from[2]) > SETTLED;
          const k = reduced || !far ? 1 : Math.min(1, (now - pod.move.start) / MOVE.ms);
          if (k === 1) {
            pod.move = undefined;
            return;
          }
          const share = easeInOutCubic(k);
          body.position.set(
            from[0] + (x - from[0]) * share,
            from[1] + (y - from[1]) * share + Math.sin(k * Math.PI) * up,
            from[2] + (z - from[2]) * share,
          );
          moving = true;
        };
        if (lift?.slug === slug) {
          const into = now - (lift.start ?? now);
          const at = craneAt(lift.path, into);
          lift.crane.set(at);
          if (at.carrying) hang(lift, pod, at);
          else if (lift.berth && into < OFF_BARGE.grip) {
            const { from, turn, node: at } = lift.berth;
            const grows = (size * (pod.share - 1)) / 2;
            body.position.set(from[0], from[1] + (barges.get(at)?.y() ?? 0) + grows, from[2]);
            body.rotation.y = turn;
            body.scale.setScalar(size * pod.share);
            body.visible = true;
          } else {
            // Gone until the hook brings it; on its way out it stands there until the hook has it.
            stand();
            body.visible = lift.dir === 'out' || at.size === 1;
          }
        } else if (lift) {
          const lower = pods.get(lift.slug)?.home ?? pod.home;
          const into = now - (lift.start ?? now) - (lift.berth ? BARGE_LATER : 0);
          const { rise, aside } = hopAside(lift.dir, into);
          const unit = size / POD.size;
          body.position.set(
            lower[0] + aside * unit * Math.sin(pod.turn),
            lower[1] + rise * size + pod.raised,
            lower[2] + aside * unit * Math.cos(pod.turn),
          );
        } else {
          stand();
          body.visible = pod.here && pod.share > 0;
        }
        if (pod.leaves?.start !== undefined) {
          // On the deck, not around its middle.
          const { from, turn: turned, node: at, ms, share, start: since } = pod.leaves;
          const left = share * (1 - easeInOutCubic((now - since) / ms));
          const deck = from[1] - size / 2 + (barges.get(at)?.y() ?? 0);
          body.position.set(from[0], deck + (size * left) / 2, from[2]);
          body.rotation.y = turned;
          body.scale.setScalar(size * left);
          body.visible = true;
        }
        if (selected && !lift && pod.here && pod.raised > SHAFT) {
          lightsUp = true;
          shaft.position.set(x, y - size / 2, z);
          shaft.scale.y = pod.raised;
        }
      }
      shaft.visible = lightsUp;
      // The loop sleeps now, so the frame that wakes it starts a fresh time step.
      if (!moving) last = undefined;
      return moving;
    },
    lifting: () => [...lifts.values()].map(({ dir, slug }) => `${dir}:${slug}`),
    lifts: () => [...lifts.values()].map(({ dir, slug, berth }) => `${berth ? 'barge' : dir}:${slug}`),
    stop: () => {
      for (const node of [...lifts.keys()]) land(node);
      for (const { body, home, turn, size } of pods.values()) {
        body.position.set(...home);
        body.rotation.y = turn;
        body.scale.setScalar(size);
        body.visible = true;
      }
      shaft.visible = false;
    },
  };
}
