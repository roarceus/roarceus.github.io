import { describe, expect, it } from 'vitest';

import type { ClusterNode } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { sceneLayout, type Arrangement, type SceneLayout, type Vec3 } from './layout';
import { BARGE, HULL } from './places';
import { createSailor, keepOut, portOf, sailLength, sailMs, sailPath } from './sail';

const node = (name: string, role: ClusterNode['role'], count: number): ClusterNode => ({
  name,
  label: name,
  role,
  cordoned: role === 'education',
  pods: Array.from({ length: count }, (_, i) => ({
    slug: `${name}-${String(i)}`,
    name,
    phase: 'Completed' as const,
  })),
});
/** Shaped like today's content, so every place of `places.ts` is taken. */
const SNAPSHOT = {
  nodes: [
    node('northeastern', 'work', 5),
    node('mastercontrol', 'work', 2),
    node('capgemini', 'work', 2),
    node('personal', 'personal', 2),
    node('mumbai', 'education', 6),
    node('sparks-foundation', 'education', 1),
  ],
  unscheduled: [],
  certifications: [],
  achievements: [
    { id: 'star', title: 'star', node: 'capgemini', date: '2020-01', summary: '' },
    { id: 'elsewhere', title: 'elsewhere', date: '2020-01', summary: '' },
  ],
} as unknown as ClusterSnapshot;
const LAYOUTS: [Arrangement, SceneLayout][] = [
  ['wide', sceneLayout(SNAPSHOT, 'wide')],
  ['upright', sceneLayout(SNAPSHOT, 'upright')],
];
/** A planned project waits on the raft behind the lighthouse. */
const PLANNED = {
  ...SNAPSHOT,
  unscheduled: [{ slug: 'planned', name: 'planned', phase: 'Pending' }],
} as unknown as ClusterSnapshot;
const WITH_RAFT: [string, SceneLayout][] = [
  ['wide with a raft', sceneLayout(PLANNED, 'wide')],
  ['upright with a raft', sceneLayout(PLANNED, 'upright')],
];
const HOME = 'berth';
const ports = (layout: SceneLayout) => [undefined, ...layout.nodes.map(({ name }) => name)];
const spot = (layout: SceneLayout, port: string | undefined): Vec3 =>
  (port === undefined ? undefined : layout.docks[port]) ?? layout.ship;
const pairs = (layout: SceneLayout) =>
  ports(layout).flatMap((from) =>
    ports(layout)
      .filter((to) => to !== from)
      .map((to) => ({ from, to, name: `${from ?? HOME} to ${to ?? HOME}` })),
  );
const apart = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[2] - b[2]);

/** Piers and barges as boxes: the middle, the angle they point at, and half their width and length. */
const boxes = ({ nodes, pods, raft }: SceneLayout) => [
  ...(pods.some((pod) => pod.node === undefined)
    ? [{ name: 'the raft', at: raft, angle: 0, across: BARGE.width / 2, along: BARGE.depth / 2 }]
    : []),
  ...nodes.flatMap(({ name, pier, barge }) => [
    ...(pier ? [{ name: `${name}'s pier`, ...pier, across: 1.05, along: pier.length / 2 }] : []),
    ...(barge
      ? [{ name: `${name}'s barge`, ...barge, across: BARGE.width / 2, along: BARGE.depth / 2 }]
      : []),
  ]),
];
/** How far a spot is from a box; 0 inside it. */
const off = (box: ReturnType<typeof boxes>[number], [x, , z]: Vec3) => {
  const [dx, dz] = [x - box.at[0], z - box.at[2]];
  const across = Math.abs(dx * Math.cos(box.angle) - dz * Math.sin(box.angle)) - box.across;
  const along = Math.abs(dx * Math.sin(box.angle) + dz * Math.cos(box.angle)) - box.along;
  return Math.hypot(Math.max(0, across), Math.max(0, along));
};
/** The bow, the middle of each side, and the corners of the stern. */
const hull = (at: Vec3, heading: number): Vec3[] =>
  [
    [HULL.bow, 0],
    [HULL.bow / 2, HULL.beam / 2],
    [HULL.bow / 2, -HULL.beam / 2],
    [0, HULL.beam / 2],
    [0, -HULL.beam / 2],
    [-HULL.stern, HULL.beam / 2],
    [-HULL.stern, -HULL.beam / 2],
  ].map(([x = 0, z = 0]) => [
    at[0] + x * Math.cos(heading) + z * Math.sin(heading),
    0,
    at[2] - x * Math.sin(heading) + z * Math.cos(heading),
  ]);

describe.each([...LAYOUTS, ...WITH_RAFT])('sailPath, %s', (_, layout) => {
  const rounds = keepOut(layout);
  const islands = [
    ...layout.nodes.map(({ name, position, radius }) => ({ name, at: position, least: radius * 1.62 })),
    { name: 'the lighthouse', at: layout.controlPlane.position, least: 15 },
  ];

  it.each(pairs(layout))('goes around every island from $name', ({ from, to }) => {
    const [start, end] = [spot(layout, from), spot(layout, to)];
    const path = sailPath(start, end, rounds);
    expect(path[0]).toEqual(start);
    expect(path.at(-1)).toEqual(end);
    for (const { name, at, least } of islands) {
      const nearest = Math.min(...path.map((point) => apart(point, at)));
      expect(nearest, name).toBeGreaterThanOrEqual(least);
    }
  });
});

describe('sailMs', () => {
  it("is the concept's: longer trips take longer, up to 3.6 s", () => {
    expect(sailMs(10)).toBe(1280);
    expect(sailMs(500)).toBe(3600);
    expect(
      sailLength([
        [0, 0, 0],
        [3, 0, 4],
        [3, 0, 10],
      ]),
    ).toBe(11);
  });
});

const FRAME = 1000 / 60;
/** Sails until it lies still; returns every frame's place. */
const sail = (sailor: ReturnType<typeof createSailor>, frame = FRAME) => {
  const seen = [{ at: sailor.at(), heading: sailor.heading() }];
  for (let i = 0; i < 1000 && sailor.step(frame, false); i++)
    seen.push({ at: sailor.at(), heading: sailor.heading() });
  seen.push({ at: sailor.at(), heading: sailor.heading() });
  return seen;
};
/** How far from side-on to its island the ship lies, in radians. */
const askew = (layout: SceneLayout, port: string | undefined, heading: number) => {
  const [x, , z] = spot(layout, port);
  const island = layout.nodes.find(({ name }) => name === port)?.position;
  return island ? Math.abs(Math.sin(heading - Math.atan2(x - island[0], z - island[2]))) : 0;
};

describe.each(LAYOUTS)('the ship under way, %s', (_, layout) => {
  // Whichever way it lies when it leaves, which depends on where it came from.
  it.each(pairs(layout))('never touches a pier or a barge from $name, and lies side-on', ({ from, to }) => {
    for (const before of ports(layout).filter((port) => port !== from)) {
      const sailor = createSailor(layout);
      sailor.go(before, true);
      sailor.go(from, true);
      sailor.go(to);
      const seen = sail(sailor, 2 * FRAME);
      for (const box of boxes(layout)) {
        const touches = seen.some(({ at, heading }) =>
          hull(at, heading).some((point) => off(box, point) === 0),
        );
        expect(touches, `${box.name}, after ${before ?? HOME}`).toBe(false);
      }
      expect(sailor.at()).toEqual(spot(layout, to));
      expect(askew(layout, to, sailor.heading())).toBeCloseTo(0);
    }
  });

  // The concept's bow turns up to 15 degrees a frame: 5 times what's left of half a turn, a second.
  it.each(pairs(layout))('turns its bow smoothly from $name', ({ from, to }) => {
    const sailor = createSailor(layout);
    sailor.go(from, true);
    sailor.go(to);
    const turns = sail(sailor).map(({ heading }) => heading);
    for (let i = 1; i < turns.length; i++) {
      const turn = (turns[i] ?? 0) - (turns[i - 1] ?? 0);
      expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)))).toBeLessThan((17 * Math.PI) / 180);
    }
  });

  it.each(ports(layout).map((port) => [port ?? HOME, port] as const))(
    'stays put when it is sent from %s and back before it moves',
    (_name, port) => {
      const sailor = createSailor(layout);
      sailor.go(port, true);
      const [at, heading] = [sailor.at(), sailor.heading()];
      sailor.go(port === undefined ? 'northeastern' : undefined);
      sailor.go(port);
      expect(sailor.step(FRAME, false)).toBe(false);
      expect([sailor.at(), sailor.heading()]).toEqual([at, heading]);
    },
  );

  // It used to spin nearly all the way round at the pier. It docks on the side it already faces, so it's never much more
  // than a quarter turn from how it will lie. At its berth it always lies the same way, which can take half a turn.
  it.each(pairs(layout))('docks without a spin from $name', ({ from, to }) => {
    const sailor = createSailor(layout);
    sailor.go(from, true);
    sailor.go(to);
    const seen = sail(sailor);
    let [left, most] = [0, 0];
    for (
      let i = seen.length - 1;
      i > 0 && apart(seen[i - 1]?.at ?? layout.ship, spot(layout, to)) < 14;
      i--
    ) {
      const turn = (seen[i]?.heading ?? 0) - (seen[i - 1]?.heading ?? 0);
      left += Math.atan2(Math.sin(turn), Math.cos(turn));
      most = Math.max(most, Math.abs(left));
    }
    expect((most * 180) / Math.PI).toBeLessThan(to === undefined ? 190 : 100);
  });

  // Both ends are then by the same pier, with hardly any way between them.
  it.each(pairs(layout))('comes back smoothly when $name is undone on the way', ({ from, to }) => {
    for (const frames of [2, 5, 10, 15, 20, 25, 30, 41]) {
      const sailor = createSailor(layout);
      sailor.go(from, true);
      sailor.go(to);
      for (let i = 0; i < frames; i++) sailor.step(FRAME, false);
      sailor.go(from);
      const seen = sail(sailor);
      const what = `after ${String(frames)} frames`;
      for (let i = 1; i < seen.length; i++) {
        const turn = (seen[i]?.heading ?? 0) - (seen[i - 1]?.heading ?? 0);
        expect(Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn))), what).toBeLessThan((17 * Math.PI) / 180);
      }
      for (const box of boxes(layout)) {
        const touches = seen.some(({ at, heading }) =>
          hull(at, heading).some((point) => off(box, point) === 0),
        );
        expect(touches, `${box.name}, ${what}`).toBe(false);
      }
      expect(sailor.at()).toEqual(spot(layout, from));
      expect(askew(layout, from, sailor.heading())).toBeCloseTo(0);
    }
  });

  it('starts at its berth, with its bow toward the lighthouse', () => {
    const sailor = createSailor(layout);
    const [x, , z] = layout.ship;
    const [cx, , cz] = layout.controlPlane.position;
    expect(sailor.at()).toEqual(layout.ship);
    expect(Math.cos(sailor.heading())).toBeCloseTo((cx - x) / Math.hypot(cx - x, cz - z));
    expect(sailor.step(FRAME, false)).toBe(false);
  });

  it('leaves from where it is when the selection changes on the way', () => {
    const sailor = createSailor(layout);
    sailor.go('mumbai');
    for (let i = 0; i < 100; i++) sailor.step(FRAME, false);
    const before = sailor.at();
    expect(apart(before, layout.ship)).toBeGreaterThan(5);
    sailor.go('northeastern');
    expect(sailor.at()).toEqual(before);
    let last = before;
    for (const { at } of sail(sailor)) {
      // No jump: the fastest trip covers about 1.5 a frame.
      expect(apart(at, last)).toBeLessThan(2);
      last = at;
    }
    expect(last).toEqual(layout.docks.northeastern);
  });

  it('goes back to its berth when nothing is selected, and lies as it did', () => {
    const sailor = createSailor(layout);
    sailor.go('personal', true);
    sailor.go(undefined);
    const rest = createSailor(layout);
    expect(sail(sailor).at(-1)).toEqual({ at: rest.at(), heading: rest.heading() });
  });

  it('keeps sailing when it is told the same port again', () => {
    const sailor = createSailor(layout);
    sailor.go('mumbai');
    for (let i = 0; i < 30; i++) sailor.step(FRAME, false);
    const twin = createSailor(layout);
    twin.go('mumbai');
    for (let i = 0; i < 30; i++) twin.step(FRAME, false);
    sailor.go('mumbai');
    sailor.step(FRAME, false);
    twin.step(FRAME, false);
    expect(sailor.at()).toEqual(twin.at());
  });

  it('is at the end at once under reduced motion, mid-sail too, and in a rebuilt scene', () => {
    const sailor = createSailor(layout);
    sailor.go('capgemini');
    sailor.step(FRAME, false);
    expect(sailor.step(FRAME, true)).toBe(false);
    expect(sailor.at()).toEqual(layout.docks.capgemini);
    expect(askew(layout, 'capgemini', sailor.heading())).toBeCloseTo(0);
    sailor.go('mastercontrol', true);
    expect(sailor.at()).toEqual(layout.docks.mastercontrol);
    expect(askew(layout, 'mastercontrol', sailor.heading())).toBeCloseTo(0);
    expect(sailor.step(FRAME, false)).toBe(false);
  });
});

describe.each(WITH_RAFT)('the ship under way, %s', (_, layout) => {
  it.each(pairs(layout))('keeps off the raft from $name', ({ from, to }) => {
    const sailor = createSailor(layout);
    sailor.go(from, true);
    sailor.go(to);
    const seen = sail(sailor, 2 * FRAME);
    for (const box of boxes(layout)) {
      const nearest = Math.min(
        ...seen.flatMap(({ at, heading }) => hull(at, heading).map((point) => off(box, point))),
      );
      expect(nearest, box.name).toBeGreaterThan(0);
    }
  });
});

describe('portOf', () => {
  const layout = sceneLayout(SNAPSHOT, 'wide');
  const clone = { ...layout.pods[0], slug: 'copy', node: undefined, cloneOf: 'northeastern-0' };
  const shown = { ...layout, pods: [...layout.pods, clone as SceneLayout['pods'][number]] };
  it.each([
    ['a pod', { kind: 'pod', name: 'mastercontrol-1' }, 'mastercontrol'],
    ['a node', { kind: 'node', name: 'mumbai' }, 'mumbai'],
    ['an award', { kind: 'achievement', name: 'star' }, 'capgemini'],
    ['a replica waiting on a barge', { kind: 'pod', name: 'copy' }, 'northeastern'],
    ['the control plane', { kind: 'node', name: 'control-plane' }, undefined],
    ['a certificate', { kind: 'certificate', name: 'cka' }, undefined],
    ['nothing', undefined, undefined],
  ] as const)('is where %s is', (_, selection, port) => {
    expect(portOf(shown, selection)).toBe(port);
  });

  it("is the island of the pod you're inside, whatever is selected", () => {
    expect(portOf(shown, undefined, 'personal-0')).toBe('personal');
    expect(portOf(shown, { kind: 'node', name: 'mumbai' }, 'personal-0')).toBe('personal');
  });
});
