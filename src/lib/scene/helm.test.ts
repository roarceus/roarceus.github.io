import { describe, expect, it } from 'vitest';

import { bayOf, MOUTH, type Bay } from './bay';
import { aimed, courseOf, courseTo, createHelm, createWaters, dockNear, edgeOf, type Course } from './helm';
import { openBay } from './opening';
import { createSailor, keepOut, sailPath, type Pose } from './sail';
import { apart, boxes, HOME, hull, LAYOUTS, off, ports, spot, WITH_RAFT } from './test-harbor';

import type { SceneLayout, Vec3 } from './layout';

const FRAME = 1000 / 60;
/** The hull's outline, with points between its corners, since a pier's end is narrower than its sides are long. */
const outline = ({ at, heading }: Pose): Vec3[] => {
  const [bow, right, left, midRight, midLeft, sternRight, sternLeft] = hull(at, heading) as [
    Vec3,
    Vec3,
    Vec3,
    Vec3,
    Vec3,
    Vec3,
    Vec3,
  ];
  const ring = [bow, right, midRight, sternRight, sternLeft, midLeft, left];
  return ring.flatMap((a, i) => {
    const b = ring[(i + 1) % ring.length] ?? a;
    return [0, 0.2, 0.4, 0.6, 0.8].map((t): Vec3 => [a[0] + (b[0] - a[0]) * t, 0, a[2] + (b[2] - a[2]) * t]);
  });
};
/** What the hull touches: an island's sand, a past island's buoys, the lighthouse's rock, a pier, or a barge. */
const touched = (layout: SceneLayout, edged = true) => {
  const land = [
    ...layout.nodes.map(({ name, position, radius, cordoned }) => ({
      name,
      at: position,
      radius: radius * (cordoned ? 1.8 : 1.41),
    })),
    { name: 'the lighthouse', at: layout.controlPlane.position, radius: 12.8 },
  ];
  const things = boxes(layout);
  const { left, right, top, bottom } = edgeOf(layout);
  /** `without` are the barges it may sail over. */
  return (pose: Pose, without: readonly string[] = []): string | undefined => {
    const points = outline(pose);
    return (
      land.find(({ at, radius }) => points.some((point) => apart(point, at) < radius))?.name ??
      things.find(
        ({ name, ...box }) =>
          !without.includes(name) && points.some((point) => off({ name, ...box }, point) === 0),
      )?.name ??
      (edged && points.some(([x, , z]) => x < left || x > right || z < top || z > bottom)
        ? 'the edge'
        : undefined)
    );
  };
};
/** Every barge is up, or none. */
const up = (layout: SceneLayout) => () => new Set(layout.nodes.map(({ name }) => name));
const down = () => new Set<string>();
const barges = (layout: SceneLayout) =>
  boxes(layout)
    .map(({ name }) => name)
    .filter((name) => name.endsWith("'s barge"));
const rest = (layout: SceneLayout, port?: string): Pose => {
  const sailor = createSailor(layout);
  sailor.go(port, true);
  return { at: sailor.at(), heading: sailor.heading() };
};
/** The same numbers every run, so a failure can be looked at again. */
const random = (seed: number) => () => {
  seed = (seed * 1664525 + 1013904223) % 4294967296;
  return seed / 4294967296;
};
const RIGHT: Course = { x: 1, z: 0 };
const turn = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** Which way a course goes from the bow: 0 ahead, more to the left. */
const offBow = (course: Course | undefined, heading: number) =>
  course
    ? Math.atan2(
        Math.sin(Math.atan2(-course.z, course.x) - heading),
        Math.cos(Math.atan2(-course.z, course.x) - heading),
      )
    : NaN;

describe('courseOf', () => {
  describe.each([0, Math.PI / 2, 2.5])('with the bow at %f', (heading) => {
    it('goes ahead, and turns to either side', () => {
      expect(offBow(courseOf({ up: true }, heading), heading)).toBeCloseTo(0);
      for (const up of [true, false]) {
        const left = offBow(courseOf({ up, left: true }, heading), heading);
        expect(left).toBeGreaterThan(0.2);
        expect(left).toBeLessThan(0.7);
        expect(offBow(courseOf({ up, right: true }, heading), heading)).toBeCloseTo(-left);
      }
    });

    it('backs up slower, and its stern goes to the side of the key, as a car does', () => {
      const back = courseOf({ down: true }, heading);
      expect(Math.abs(offBow(back, heading))).toBeCloseTo(Math.PI);
      expect(back?.astern).toBe(true);
      expect(Math.hypot(back?.x ?? 0, back?.z ?? 0)).toBeLessThan(0.7);
      const right = offBow(courseOf({ down: true, right: true }, heading), heading);
      expect(right).toBeLessThan(-Math.PI / 2);
      expect(right).toBeGreaterThan(-Math.PI + 0.1);
    });
  });

  it('goes nowhere with no key, or with two that undo each other', () => {
    expect(courseOf({}, 0)).toBeUndefined();
    expect(courseOf({ left: true, right: true }, 0)).toBeUndefined();
  });
});

describe('aimed', () => {
  it('turns no harder than it can follow, however far to the side the spot is', () => {
    expect(aimed(undefined, 0)).toBeUndefined();
    expect(offBow(aimed({ x: 1, z: 0 }, 0), 0)).toBeCloseTo(0);
    const side = offBow(aimed({ x: 0, z: -0.5 }, 0), 0);
    expect(side).toBeGreaterThan(0.2);
    expect(side).toBeLessThan(0.7);
    expect(aimed({ x: 0, z: -0.5 }, 0)?.astern).toBe(false);
  });

  it('backs up toward a spot behind', () => {
    const back = aimed({ x: -1, z: 0 }, 0);
    expect(back?.astern).toBe(true);
    expect(back?.x).toBeLessThan(0);
  });
});

describe('courseTo', () => {
  it('heads for the spot at full speed, slower close to it, and stops on it', () => {
    expect(courseTo([0, 0, 0], [50, 0, 0])).toEqual({ x: 1, z: 0 });
    const near = courseTo([0, 0, 0], [0, 0, 4]);
    expect(near?.x).toBe(0);
    expect(near?.z).toBeGreaterThan(0);
    expect(near?.z).toBeLessThan(1);
    expect(courseTo([0, 0, 0], [0.5, 0, 0.5])).toBeUndefined();
  });
});

describe.each(LAYOUTS)('steering, %s', (_, layout) => {
  const waters = createWaters(layout, up(layout));
  const touches = touched(layout);

  it('speeds up and slows down, and turns the bow to follow', () => {
    const helm = createHelm(waters, rest(layout));
    const start = helm.pose();
    expect(helm.step(FRAME, undefined)).toBe(false);
    expect(helm.pose()).toEqual(start);
    helm.step(FRAME, { x: 0, z: 1 });
    const first = apart(helm.pose().at, start.at);
    for (let i = 0; i < 20; i++) helm.step(FRAME, { x: 0, z: 1 });
    const before = helm.pose().at;
    helm.step(FRAME, { x: 0, z: 1 });
    expect(apart(helm.pose().at, before)).toBeGreaterThan(first * 3);
    let frames = 0;
    while (helm.step(FRAME, undefined)) frames++;
    expect(frames).toBeGreaterThan(5);
    expect(frames).toBeLessThan(150);
  });

  it('brings the bow around to the way it goes', () => {
    const helm = createHelm(
      { slide: (_from, to) => to, passed: () => undefined },
      { at: [0, 0, 0], heading: 1 },
    );
    for (let i = 0; i < 200; i++) helm.step(FRAME, { x: 0, z: 1 });
    // A heading of -90 degrees points the bow at the viewer.
    expect(turn(helm.pose().heading, -Math.PI / 2)).toBeLessThan(0.02);
  });

  it('backs up without turning around, also from full speed ahead', () => {
    const helm = createHelm(waters, { ...rest(layout), heading: -Math.PI / 2 });
    const steer = (keys: Parameters<typeof courseOf>[0], frames: number) => {
      for (let i = 0; i < frames; i++) helm.step(FRAME, courseOf(keys, helm.pose().heading));
    };
    steer({ up: true }, 60);
    const { at } = helm.pose();
    steer({ down: true }, 90);
    expect(helm.pose().at[2]).toBeLessThan(at[2]);
    expect(turn(helm.pose().heading, -Math.PI / 2)).toBeLessThan(0.3);
    while (helm.step(FRAME, undefined));
    steer({ up: true }, 60);
    expect(turn(helm.pose().heading, -Math.PI / 2)).toBeLessThan(0.3);
  });

  it('comes around in a wide turn, at a pace the view can follow', () => {
    const open: Pose = { at: [0, 0, 0], heading: 0 };
    const helm = createHelm({ slide: (_from, to) => to, passed: () => undefined }, open);
    let fastest = 0;
    let last = 0;
    for (let i = 0; i < 300; i++) {
      helm.step(FRAME, courseOf({ up: true, left: true }, helm.pose().heading));
      const { heading } = helm.pose();
      fastest = Math.max(fastest, (turn(heading, last) * 1000) / FRAME);
      last = heading;
    }
    expect(last).toBeGreaterThan(2);
    expect(fastest).toBeLessThan(1.3);
  });

  it('goes faster with a boost, turns no quicker, and slows down after it', () => {
    const open = { slide: (_from: Pose, to: Pose) => to, passed: () => undefined };
    const helm = createHelm(open, { at: [0, 0, 0], heading: 0 });
    const sail = (boost: boolean) => {
      const from = helm.pose();
      for (let i = 0; i < 120; i++) helm.step(FRAME, { x: 1, z: 0 }, boost);
      return apart(helm.pose().at, from.at);
    };
    sail(false);
    const usual = sail(false);
    sail(true);
    const boosted = sail(true);
    expect(boosted / usual).toBeCloseTo(1.7, 1);
    sail(false);
    expect(sail(false)).toBeCloseTo(usual, 0);
    const { heading } = helm.pose();
    for (let i = 0; i < 30; i++) helm.step(FRAME, { x: 0, z: 1 }, true);
    expect(turn(helm.pose().heading, heading)).toBeLessThan(0.65);
  });

  it('covers as much water however slow the frames are', () => {
    const far = (ms: number) => {
      const helm = createHelm(waters, rest(layout));
      for (let time = 0; time < 1000; time += ms) helm.step(ms, { x: 0, z: 1 });
      return apart(helm.pose().at, layout.ship);
    };
    expect(far(200)).toBeGreaterThan(far(10) * 0.85);
    expect(far(200)).toBeLessThan(far(10) * 1.15);
  });

  it("stops at the harbor's edge", () => {
    const helm = createHelm(waters, rest(layout));
    for (let i = 0; i < 1500; i++) helm.step(FRAME, { x: 0, z: 1 });
    const { bottom } = edgeOf(layout);
    const reach = Math.max(...outline(helm.pose()).map(([, , z]) => z));
    expect(reach).toBeLessThanOrEqual(bottom);
    expect(reach).toBeGreaterThan(bottom - 1);
    // Along it, it still sails.
    const { at } = helm.pose();
    for (let i = 0; i < 60; i++) helm.step(FRAME, RIGHT);
    expect(helm.pose().at[0]).toBeGreaterThan(at[0] + 5);
  });

  it('slides along a shore it is steered at', () => {
    const island = layout.nodes[0];
    if (!island) throw new Error('no island');
    // From the front, a little off the middle.
    const [x, , z] = island.position;
    const side = Math.sign(x);
    const start: Pose = { at: [x + side * 6, 0, z + island.radius * 1.45 + 9], heading: Math.PI / 2 };
    if (touches(start)) return;
    const helm = createHelm(waters, start);
    for (let i = 0; i < 240; i++) helm.step(FRAME, { x: 0, z: -1 });
    expect(touches(helm.pose())).toBeUndefined();
    expect(Math.abs(helm.pose().at[0] - x)).toBeGreaterThan(Math.abs(start.at[0] - x) + 3);
  });

  it('gets to every dock by steering, from the berth', () => {
    for (const port of ports(layout)) {
      if (port === undefined) continue;
      const helm = createHelm(waters, rest(layout));
      const path = sailPath(layout.ship, spot(layout, port), keepOut(layout));
      let found = false;
      for (const point of path) {
        for (let i = 0; i < 200 && apart(helm.pose().at, point) > 2.5; i++)
          helm.step(FRAME, courseTo(helm.pose().at, point));
        found ||= dockNear(layout, helm.pose().at) === port;
      }
      expect(found, port).toBe(true);
    }
  });
});

/** Random courses to try in each arrangement. Set HELM_SEEDS=30 after moving an island, a pier, or a barge. */
const SEEDS = Number(process.env.HELM_SEEDS ?? 2);

describe.each(LAYOUTS)('barges, %s', (_, layout) => {
  const touches = touched(layout);
  const live = layout.nodes.flatMap(({ name, barge }) => (barge ? [{ name, barge }] : []));
  /** Beside the barge's outer long side, with the bow at it. */
  const before = ({ at: [x, , z], angle }: (typeof live)[number]['barge']): Pose => ({
    at: [x + 11 * Math.sin(angle), 0, z + 11 * Math.cos(angle)],
    heading: angle + Math.PI / 2,
  });
  const ahead = ({ heading }: Pose): Course => ({ x: Math.cos(heading), z: -Math.sin(heading) });

  it.each(live)("sails over $name's while it's under water, and not once it's up", ({ name, barge }) => {
    const start = before(barge);
    const sail = (risen: () => ReadonlySet<string>) => {
      const helm = createHelm(createWaters(layout, risen), start);
      for (let i = 0; i < 90; i++) helm.step(FRAME, ahead(start));
      return apart(helm.pose().at, barge.at);
    };
    expect(sail(down)).toBeLessThan(5);
    expect(sail(up(layout))).toBeGreaterThan(7);
    expect(sail(() => new Set([name]))).toBeGreaterThan(7);
  });

  it.each(live)("leaves $name's by hand or by itself when it comes up under the ship", ({ name, barge }) => {
    let risen = down();
    const waters = createWaters(layout, () => risen);
    const start = before(barge);
    const helm = createHelm(waters, start);
    for (let i = 0; i < 60; i++) helm.step(FRAME, ahead(start));
    const over = helm.pose();
    expect(touches(over)).toBe(`${name}'s barge`);
    risen = new Set([name]);
    helm.step(FRAME, undefined);
    expect(apart(helm.pose().at, over.at)).toBeLessThan(1);
    for (const port of ports(layout)) {
      const sailor = createSailor(layout);
      sailor.put(over, waters.pilot);
      sailor.go(port);
      let frames = 0;
      while (sailor.step(FRAME, false) && frames < 900) frames++;
      expect(apart(sailor.at(), spot(layout, port))).toBe(0);
    }
    const back = { x: -ahead(start).x, z: -ahead(start).z, astern: true };
    for (let i = 0; i < 120; i++) helm.step(FRAME, back);
    expect(touches(helm.pose())).toBeUndefined();
    for (let i = 0; i < 120; i++) helm.step(FRAME, ahead(start));
    expect(touches(helm.pose())).toBeUndefined();
  });
});

describe.each([...LAYOUTS, ...WITH_RAFT])('steering at random, %s', (_, layout) => {
  const touches = touched(layout);

  it.each(Array.from({ length: SEEDS }, (_seed, i) => i))(
    'never touches anything, and docks anywhere from there (seed %i)',
    (seed) => {
      // Every other run with the barges under water.
      const sunk = seed % 2 ? barges(layout) : [];
      const waters = createWaters(layout, sunk.length ? down : up(layout));
      const next = random(seed * 7919 + 17);
      const docks = ports(layout);
      /** What went wrong, with enough to try it again; one check at the end, since one a frame took most of the time. */
      const wrong: string[] = [];
      let pose = rest(layout, docks[Math.floor(next() * docks.length)]);
      for (let run = 0; run < 6; run++) {
        const helm = createHelm(waters, pose);
        const frame = [8, FRAME, 33, 100, 333][Math.floor(next() * 5)] ?? FRAME;
        for (let leg = 0; leg < 12; leg++) {
          const angle = next() * 2 * Math.PI;
          const course = next() < 0.1 ? undefined : { x: Math.cos(angle), z: Math.sin(angle) };
          const time = next() * 3000;
          for (let at = 0; at < time; at += frame) {
            helm.step(frame, course);
            const thing = touches(helm.pose(), sunk);
            if (thing) wrong.push(`steering, run ${String(run)}, leg ${String(leg)}: touches ${thing}`);
          }
        }
        // Wherever that left it, to every port.
        const left = helm.pose();
        // It keeps off the others, which may come up on its way. Turning away may graze one it lay right beside.
        const under = boxes(layout)
          .filter((box) => sunk.includes(box.name) && outline(left).some((point) => off(box, point) < 0.15))
          .map(({ name }) => name);
        for (const port of docks) {
          const sailor = createSailor(layout);
          sailor.put(left, waters.pilot);
          sailor.go(port);
          const said = new Set<string>();
          let last = left;
          let frames = 0;
          for (let moves = true; moves && frames < 900; frames++) {
            moves = sailor.step(FRAME, false);
            const now = { at: sailor.at(), heading: sailor.heading() };
            const thing = touches(now, under);
            if (thing) said.add(`touches ${thing}`);
            if (apart(now.at, last.at) > 6) said.add('jumps');
            if (turn(now.heading, last.heading) > 0.45) said.add('spins');
            last = now;
          }
          if (frames === 900)
            said.add(`stuck at ${last.at.map((n) => n.toFixed(1)).join()} ${last.heading.toFixed(2)}`);
          else if (apart(last.at, spot(layout, port))) said.add('ends elsewhere');
          if (said.size)
            wrong.push(
              `run ${String(run)}, from ${left.at.map((n) => n.toFixed(2)).join()} at ${left.heading.toFixed(2)} to ${port ?? HOME}: ${[...said].join(', ')}`,
            );
        }
        pose = left;
      }
      expect(wrong).toEqual([]);
    },
    30_000,
  );
});

const flatten = ([x, , z]: Vec3) => [x, z] as const;
/** What the hull touches in the bay: anything of the harbor, a rock or a find, the shore, or the closed way out. */
const touchedInBay = (layout: SceneLayout, bay: Bay = bayOf(layout)) => {
  const harbor = touched(layout, false);
  return (pose: Pose, without: readonly string[] = []): string | undefined => {
    const points = outline(pose);
    const solid = bay.solids.findIndex(({ x, z, r }) => points.some((point) => apart(point, [x, 0, z]) < r));
    if (solid >= 0) return `solid ${String(solid)}`;
    if (points.some(([x, , z]) => bay.room(x, z) < -0.01)) return 'the shore';
    return harbor(pose, without);
  };
};

/** Steers at random from 24 places, and sails home from where that ends: what it touched, and every jump and spin. */
const wander = (layout: SceneLayout, bay: Bay, seed: number, start: (next: () => number) => Vec3) => {
  const waters = createWaters(layout, up(layout), bay);
  const touches = touchedInBay(layout, bay);
  const next = random(seed * 104729 + 5);
  const docks = ports(layout);
  const wrong: string[] = [];
  for (let run = 0; run < 24; run++) {
    let pose: Pose = { at: start(next), heading: next() * 6 };
    if (touches(pose)) continue;
    const helm = createHelm(waters, pose);
    for (let leg = 0; leg < 4; leg++) {
      const to = next() * 2 * Math.PI;
      const time = next() * 3500;
      const boost = next() < 0.5;
      for (let at = 0; at < time; at += FRAME) {
        helm.step(FRAME, { x: Math.cos(to), z: Math.sin(to) }, boost);
        const thing = touches(helm.pose());
        if (thing) wrong.push(`run ${String(run)}: steered into ${thing}`);
      }
    }
    pose = helm.pose();
    const port = docks[Math.floor(next() * docks.length)];
    const sailor = createSailor(layout);
    sailor.put(pose, waters.pilot);
    sailor.go(port);
    const said = new Set<string>();
    let last = pose;
    let frames = 0;
    for (let moves = true; moves && frames < 1500; frames++) {
      moves = sailor.step(FRAME, false);
      const now = { at: sailor.at(), heading: sailor.heading() };
      const thing = touches(now);
      if (thing) said.add(`touches ${thing}`);
      // Halfway a long trip does 5.5 a frame (`sailMs`), and a corner cut between two poses a little more.
      if (apart(now.at, last.at) > 6) said.add('jumps');
      if (turn(now.heading, last.heading) > 0.45) said.add('spins');
      last = now;
    }
    if (apart(last.at, spot(layout, port))) said.add('ends elsewhere');
    if (said.size)
      wrong.push(
        `run ${String(run)}, from ${pose.at.map((n) => n.toFixed(2)).join()} at ${pose.heading.toFixed(2)} to ${port ?? HOME}: ${[...said].join(', ')}`,
      );
  }
  return wrong;
};

describe.each(LAYOUTS)('the bay, %s', (_, layout) => {
  const bay = bayOf(layout);
  const waters = createWaters(layout, up(layout), bay);
  const touches = touchedInBay(layout);
  const way = (from: Vec3, to: Vec3): Course => {
    const far = apart(from, to);
    return { x: (to[0] - from[0]) / far, z: (to[2] - from[2]) / far };
  };
  const heading = ({ x, z }: Course) => Math.atan2(-z, x);

  it('stops short of every rock and find, at full boost and bow first', () => {
    const wrong: string[] = [];
    bay.solids.forEach(({ x, z, r }, i) => {
      const angle = bay.angleOf(x, z);
      const start = bay.at(angle, bay.farOf(x, z) - r - 16);
      const course = way(start, [x, 0, z]);
      const pose = { at: start, heading: heading(course) };
      if (touches(pose)) return;
      const helm = createHelm(waters, pose);
      for (let frame = 0; frame < 150; frame++) {
        helm.step(FRAME, course, true);
        const thing = touches(helm.pose());
        if (thing) wrong.push(`${String(i)} at frame ${String(frame)}: ${thing}`);
      }
    });
    expect(wrong).toEqual([]);
  });

  it('gets out to the shore everywhere, and slides along it', () => {
    for (let angle = -3; angle < 3.1; angle += 0.5) {
      // Off the rocks, as near to this angle as there's room.
      const start = [0, 0.06, -0.06, 0.12, -0.12]
        .map((by) => bay.at(angle + by, bay.rim(angle + by) - 25))
        .find((at) => bay.solids.every(({ x, z, r }) => apart(at, [x, 0, z]) > r + 25));
      if (!start) continue;
      const course = way([bay.middle[0], 0, bay.middle[1]], start);
      const helm = createHelm(waters, { at: start, heading: heading(course) });
      for (let i = 0; i < 180; i++) helm.step(FRAME, course);
      expect(Math.min(...outline(helm.pose()).map(([x, , z]) => bay.room(x, z)))).toBeLessThan(1);
      expect(touches(helm.pose())).toBeUndefined();
      const { at } = helm.pose();
      // Half along the shore, half at it.
      const slanted = { x: (course.x - course.z) / Math.SQRT2, z: (course.z + course.x) / Math.SQRT2 };
      for (let i = 0; i < 90; i++) helm.step(FRAME, slanted);
      expect(apart(helm.pose().at, at), `at ${String(angle)}`).toBeGreaterThan(8);
      expect(touches(helm.pose())).toBeUndefined();
    }
  });

  it('works its way out of a tight spot it never sailed into, with more than one turn', () => {
    // Between the rocks by the cave, where no single bow gets it clear.
    const from: Pose = { at: [96.04, 0, -221.92], heading: 2.91 };
    expect(touches(from)).toBeUndefined();
    const sailor = createSailor(layout);
    sailor.put(from, createWaters(layout, () => new Set(), bay).pilot);
    sailor.go('mumbai');
    let last = from.at;
    let most = 0;
    for (let i = 0, moves = true; moves && i < 1500; i++) {
      moves = sailor.step(FRAME, false);
      expect(touches({ at: sailor.at(), heading: sailor.heading() })).toBeUndefined();
      most = Math.max(most, apart(sailor.at(), last));
      last = sailor.at();
    }
    expect(apart(last, spot(layout, 'mumbai'))).toBe(0);
    expect(most).toBeLessThan(6);
  });

  it('plans a trip in parts, so no frame waits for all of it', () => {
    const from: Pose = { at: bay.finds.bottle.near, heading: 1 };
    const trip = waters.pilot(from, [{ at: layout.ship, heading: 0 }]);
    expect(trip?.(FRAME)).toEqual({ pose: from, done: false });
  });

  it('plans as much on a slow computer, where one part a frame kept the ship waiting for ten seconds', () => {
    /** How many frames the ship waits at a spot it was steered to, before it sails home. */
    const waits = (ms: number) => {
      const from: Pose = { at: layout.docks.northeastern ?? layout.ship, heading: 0.4 };
      const trip = createWaters(layout, down, bay).pilot(from, [rest(layout)]);
      for (let i = 1; i < 1000; i++) if (trip?.(i * ms).pose !== from) return i;
      return Infinity;
    };
    expect(waits(FRAME)).toBeGreaterThan(5);
    expect(waits(450) * 450).toBeLessThan(2000);
  });

  it("does no more in the first trip's parts than a frame has time for", () => {
    // Every look at the water asks the bay how much there is.
    let looks = 0;
    const room = (x: number, z: number) => {
      looks++;
      return bay.room(x, z);
    };
    const fresh = createWaters(layout, () => new Set(), { ...bay, room });
    for (const { near } of Object.values(bay.finds)) {
      const trip = fresh.pilot({ at: near, heading: 1 }, [{ at: layout.ship, heading: 0 }]);
      let most = 0;
      for (let i = 0; i < 400; i++) {
        looks = 0;
        const { pose } = trip?.(i * FRAME) ?? {};
        most = Math.max(most, looks);
        if (pose && apart(pose.at, near) > 1) break;
      }
      expect(most).toBeLessThan(8000);
    }
  });
});

describe.each(LAYOUTS)('steering in the bay at random, %s', (_, layout) => {
  const closed = bayOf(layout);
  const open = openBay(closed);
  const seeds = Array.from({ length: SEEDS }, (_seed, i) => i);
  const anywhere = (next: () => number) => closed.spot(next() * 2 * Math.PI, 0.55 + next() * 0.35);

  // 29 slides 90 units along the shore into a spot no single bow gets it out of: a few moves do, not all the way back.
  it.each([...new Set([...seeds, 29])])(
    'never touches anything out there, and sails home from anywhere (seed %i)',
    (seed) => {
      expect(wander(layout, closed, seed, anywhere)).toEqual([]);
    },
    30_000,
  );

  it.each(seeds)(
    'nor with the way out open, on either side of the last buoys (seed %i)',
    (seed) => {
      const out = (next: () => number) => {
        const far = open.farOf(...flatten(open.spot(MOUTH.at, 0.7))) + next() * 420;
        return open.at(MOUTH.at + (next() - 0.5) * 0.46, far);
      };
      expect(wander(layout, open, seed, out)).toEqual([]);
    },
    30_000,
  );
});

describe.each(LAYOUTS)('dockNear, %s', (_, layout) => {
  it('finds each dock from it, and none in open water', () => {
    for (const [name, at] of Object.entries(layout.docks)) expect(dockNear(layout, at)).toBe(name);
    const { left, top } = edgeOf(layout);
    expect(dockNear(layout, [left, 0, top])).toBeUndefined();
  });
});
