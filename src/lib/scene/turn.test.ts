import { describe, expect, it } from 'vitest';

import { sceneLayout } from './layout';
import { LAYOUTS, SNAPSHOT, snapshotOf } from './test-harbor';
import { eyeOf, planTurn, STILL_S } from './turn';

const [[, TODAY]] = LAYOUTS as [(typeof LAYOUTS)[number]];
/** Where home looks from, seen from the lighthouse: on the desk, and on a phone. */
const HOMES = [
  ['desk', -0.43],
  ['phone', -0.22],
] as const;
const FRAME = 1 / 60;
const frames = (seconds: number) =>
  Array.from({ length: Math.ceil(seconds / FRAME) + 1 }, (_, i) => i * FRAME);

/** The islands a turn names, in order. */
const named = (turn: ReturnType<typeof planTurn>) =>
  frames(turn.seconds).reduce<string[]>((all, t) => {
    const { node } = turn.at(t);
    return node === undefined || node === all.at(-1) ? all : [...all, node];
  }, []);

describe.each(HOMES)('a turn of the light, from home on the %s', (_, home) => {
  const turn = planTurn(TODAY, home);

  it('passes every island once, clockwise from the sunset', () => {
    expect(named(turn)).toEqual([
      'mumbai',
      'northeastern',
      'personal',
      'capgemini',
      'mastercontrol',
      'sparks-foundation',
    ]);
  });

  it('starts and ends on the home view, once around', () => {
    expect(turn.at(0)).toMatchObject({ angle: home, share: 0 });
    const end = turn.at(turn.seconds);
    expect(end.share).toBeCloseTo(0, 5);
    expect(end.angle).toBeCloseTo(home + 2 * Math.PI, 5);
    expect(end.node).toBeUndefined();
  });

  it('takes about 15 seconds', () => {
    expect(turn.seconds).toBeGreaterThan(14);
    expect(turn.seconds).toBeLessThan(16);
  });

  it('never jumps', () => {
    let last = turn.at(0);
    for (const t of frames(turn.seconds)) {
      const next = turn.at(t);
      expect(Math.abs(next.angle - last.angle)).toBeLessThan(0.06);
      expect(Math.abs(next.share - last.share)).toBeLessThan(0.05);
      expect(Math.abs(next.zoom - last.zoom)).toBeLessThan(0.055);
      expect(Math.abs(next.aside - last.aside)).toBeLessThan(0.09);
      last = next;
    }
  });

  it('gives each name at least a second and a quarter', () => {
    const shown = new Map<string, number>();
    for (const t of frames(turn.seconds)) {
      const { node } = turn.at(t);
      if (node !== undefined) shown.set(node, (shown.get(node) ?? 0) + FRAME);
    }
    for (const [node, seconds] of shown) expect(seconds, node).toBeGreaterThan(1.25);
  });

  it.each([true, false])('stays clear of every island (upright: %s)', (upright) => {
    for (const t of frames(turn.seconds)) {
      const { eye } = eyeOf(turn.at(t), TODAY, upright);
      for (const { name, position, radius } of TODAY.nodes)
        expect(Math.hypot(eye[0] - position[0], eye[2] - position[2]), name).toBeGreaterThan(radius);
    }
  });
});

describe('a turn of the light', () => {
  it('looks at the island it names', () => {
    const turn = planTurn(TODAY, HOMES[0][1]);
    const at = new Map<string, number>();
    for (const t of frames(turn.seconds)) {
      const pose = turn.at(t);
      if (pose.node === undefined || at.has(pose.node)) continue;
      at.set(pose.node, t);
    }
    for (const [name, t] of at) {
      const { look } = eyeOf(turn.at(t + 0.9), TODAY, false);
      const position = TODAY.nodes.find((node) => node.name === name)?.position ?? [NaN, 0, NaN];
      expect(Math.hypot(look[0] - position[0], look[2] - position[2]), name).toBeLessThan(12);
    }
  });

  it('comes closer to the far islands, from the side where no nearer one is in front', () => {
    const turn = planTurn(TODAY, HOMES[0][1]);
    const poses = frames(turn.seconds).map((t) => turn.at(t));
    const [mumbai, sparks, mastercontrol] = ['mumbai', 'sparks-foundation', 'mastercontrol'].map((name) =>
      poses.filter(({ node }) => node === name).at(-1),
    );
    expect(mumbai).toMatchObject({ aside: -1 });
    expect(sparks).toMatchObject({ aside: 1 });
    expect(mumbai?.zoom).toBeGreaterThan(1.9);
    expect(sparks?.zoom).toBeGreaterThan(1.9);
    expect(mastercontrol?.zoom).toBeLessThan(1.3);
  });

  it('takes a new island in by itself', () => {
    const nodes = SNAPSHOT.nodes.map(({ name, role, cordoned, pods }) => ({
      name,
      role,
      cordoned,
      count: pods.length,
    }));
    const more = sceneLayout(
      snapshotOf([{ name: 'new', role: 'work', cordoned: false, count: 2 }, ...nodes]),
    );
    const names = named(planTurn(more, HOMES[0][1]));
    expect([...names].sort()).toEqual(more.nodes.map(({ name }) => name).sort());
    expect(names).toHaveLength(7);
  });

  it('cuts from island to island where nothing may move', () => {
    const turn = planTurn(TODAY, HOMES[0][1], true);
    expect(turn.seconds).toBe(STILL_S * TODAY.nodes.length);
    const angles = new Set(frames(turn.seconds - FRAME).map((t) => turn.at(t).angle));
    expect(angles.size).toBe(TODAY.nodes.length);
    expect(named(turn)).toHaveLength(TODAY.nodes.length);
    expect(turn.at(0).share).toBe(1);
    expect(turn.at(turn.seconds).share).toBe(0);
  });
});
