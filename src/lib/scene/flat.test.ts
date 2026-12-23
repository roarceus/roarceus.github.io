import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { flatMap } from './flat';
import { FLAT } from './flat-plan';
import { sceneLayout } from './layout';

const pods = (prefix: string, count: number): Pod[] =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${prefix}-${String(i)}`,
    name: prefix,
    phase: 'Completed',
  }));
const node = (name: string, count: number, cordoned = false, role: ClusterNode['role'] = 'work') => ({
  name,
  label: name,
  role,
  cordoned,
  pods: pods(name, count),
});
const TODAY = [
  node('northeastern', 5),
  node('mastercontrol', 2),
  node('personal', 2, false, 'personal'),
  node('capgemini', 2),
  node('mumbai', 6, true),
  node('sparks-foundation', 1, true),
];
const snapshot = (nodes: ClusterNode[] = TODAY) =>
  ({ nodes, unscheduled: [], certifications: [], achievements: [] }) as unknown as ClusterSnapshot;

const CASES = [
  ['wide', 'today', TODAY],
  ['upright', 'today', TODAY],
  ['wide', 'a fifth live node, on the rings', [...TODAY, node('new-job', 2)]],
  ['upright', 'a fifth live node, on the rings', [...TODAY, node('new-job', 2)]],
] as const;

describe('flatMap', () => {
  it.each(CASES)('keeps the islands and the control plane apart (%s, %s)', (arrangement, _, nodes) => {
    const layout = sceneLayout(snapshot([...nodes]), FLAT[arrangement]);
    const flat = flatMap(layout, arrangement);
    const discs = [
      { ...flat.middle(layout.controlPlane), radius: layout.controlPlane.radius },
      ...layout.nodes.map((each) => ({ ...flat.middle(each), radius: each.radius })),
    ];
    discs.forEach((a, i) => {
      for (const b of discs.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.y - b.y) - a.radius - b.radius).toBeGreaterThan(1);
      }
    });
  });

  it.each(CASES)(
    'keeps every kubelet on its platform, clear of the pods and awards (%s, %s)',
    (arrangement, _, nodes) => {
      const awards = nodes.slice(0, 4).map(({ name }) => ({ id: name, title: name, org: name, node: name }));
      const layout = sceneLayout(
        { ...snapshot([...nodes]), achievements: awards } as never,
        FLAT[arrangement],
      );
      const flat = flatMap(layout, arrangement);
      for (const each of layout.nodes) {
        const [dot, middle] = [flat.kubelet(each), flat.middle(each)];
        expect(Math.hypot(dot.x - middle.x, dot.y - middle.y) + 0.8, each.name).toBeLessThan(each.radius);
        const pods = layout.pods
          .filter((pod) => pod.node === each.name)
          .map((pod) => flat.on(each, pod.position));
        for (const pod of pods)
          expect(Math.hypot(dot.x - pod.x, dot.y - pod.y), each.name).toBeGreaterThan(1.9);
        const markers = layout.markers.filter(
          (marker) => marker.kind === 'achievement' && marker.node === each.name,
        );
        for (const marker of markers) {
          const at = flat.on(each, marker.position);
          expect(Math.hypot(dot.x - at.x, dot.y - at.y), each.name).toBeGreaterThan(1.5);
        }
      }
    },
  );

  it('draws an island from straight above, so its pods stay as far apart as they are', () => {
    const layout = sceneLayout(snapshot(), FLAT.wide);
    const flat = flatMap(layout, 'wide');
    for (const each of layout.nodes) {
      const ground = each.slots.slice(0, each.ground).map((slot) => flat.on(each, slot));
      ground.forEach((a, i) => {
        for (const b of ground.slice(i + 1)) {
          expect(Math.abs(a.x - b.x) >= 4.5 || Math.abs(a.y - b.y) >= 3.8).toBe(true);
        }
      });
    }
  });

  it('draws a second-level pod shifted up, so the one under it still shows', () => {
    const layout = sceneLayout(snapshot(), FLAT.wide);
    const flat = flatMap(layout, 'wide');
    const [home] = layout.nodes;
    if (!home) throw new Error('no node');
    const [below, above] = [1, 7].map((slot) => flat.on(home, home.slots[slot] ?? [0, 0, 0]));
    expect(above?.x).toBe(below?.x);
    const shift = (below?.y ?? 0) - (above?.y ?? 0);
    expect(shift).toBeGreaterThan(1);
    expect(shift).toBeLessThan(1.6);
  });

  it.each([
    ['wide', 'today', TODAY],
    ['upright', 'today', TODAY],
  ] as const)('moors each barge clear of every island and barge (%s, %s)', (arrangement, _, nodes) => {
    const layout = sceneLayout(snapshot([...nodes]), FLAT[arrangement]);
    const flat = flatMap(layout, arrangement);
    const barges = layout.nodes.flatMap((each) => {
      const barge = flat.barge(each);
      return barge ? [{ name: each.name, ...barge }] : [];
    });
    expect(barges).toHaveLength(4);
    const discs = [
      { name: 'control-plane', ...flat.middle(layout.controlPlane), radius: 10 },
      ...layout.nodes.map((each) => ({
        name: each.name,
        ...flat.middle(each),
        radius: each.radius,
      })),
    ];
    barges.forEach((barge, i) => {
      expect(barge.slots).toHaveLength(8);
      for (const { x, y } of barge.slots) {
        expect(x - 1.6).toBeGreaterThan(barge.x);
        expect(x + 1.6).toBeLessThan(barge.x + barge.width);
        expect(y - 1.1).toBeGreaterThan(barge.y);
        expect(y + 1.1).toBeLessThan(barge.y + barge.height);
      }
      for (const disc of discs) {
        const dx = Math.max(barge.x - disc.x, 0, disc.x - barge.x - barge.width);
        const dy = Math.max(barge.y - disc.y, 0, disc.y - barge.y - barge.height);
        expect(Math.hypot(dx, dy) - disc.radius, `${barge.name} / ${disc.name}`).toBeGreaterThan(0.3);
      }
      for (const other of barges.slice(i + 1)) {
        const apart =
          barge.x + barge.width < other.x ||
          other.x + other.width < barge.x ||
          barge.y + barge.height < other.y ||
          other.y + other.height < barge.y;
        expect(apart, `${barge.name} / ${other.name}`).toBe(true);
      }
    });
  });

  it('keeps the past islands close to the back row on a wide screen, which has no height to spare', () => {
    const layout = sceneLayout(snapshot(), FLAT.wide);
    const flat = flatMap(layout, 'wide');
    const of = (name: string) => {
      const found = layout.nodes.find((each) => each.name === name);
      if (!found) throw new Error(name);
      return flat.middle(found).y;
    };
    expect(of('mumbai')).toBeLessThan(of('personal'));
    expect(of('personal') - of('mumbai')).toBeLessThan(5);
  });

  it('gives a past island no barge', () => {
    const layout = sceneLayout(snapshot(), FLAT.wide);
    const flat = flatMap(layout, 'wide');
    expect(layout.nodes.filter((each) => each.cordoned).map((each) => flat.barge(each))).toEqual([
      undefined,
      undefined,
    ]);
  });
});
