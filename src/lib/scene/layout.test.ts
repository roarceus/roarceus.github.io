import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame, type GameState } from '@/lib/game/overlay';
import { scaleSteps } from '@/lib/game/steps';

import { cloneSlots, NODE_PODS, placeUnder, waitingOn, type ClonePlaces } from './clones';
import { arcAt, sceneLayout, withClones, type SceneLayout, type Vec3 } from './layout';

const pods = (prefix: string, count: number, phase: Pod['phase'] = 'Completed'): Pod[] =>
  Array.from({ length: count }, (_, i) => ({
    slug: `${prefix}-${String(i)}`,
    name: `${prefix} ${String(i)}`,
    phase,
  }));

const node = (name: string, count: number, cordoned = false): ClusterNode => ({
  name,
  label: name,
  role: cordoned ? 'education' : 'work',
  cordoned,
  pods: pods(name, count),
});

/** Shaped like today's content: four live nodes (one personal), two cordoned eras, one Pending pod. */
function snapshot(nodes: ClusterNode[] = TODAY): ClusterSnapshot {
  return {
    nodes,
    unscheduled: [{ slug: 'homelab', name: 'Homelab', phase: 'Pending' }],
    certifications: [
      {
        id: 'cka',
        name: 'Kubernetes Administrator (CKA)',
        issuer: 'The Linux Foundation',
        status: 'in-progress',
        date: undefined,
      },
      { id: 'ckad', name: 'CKAD', issuer: 'The Linux Foundation', status: 'in-progress', date: undefined },
    ],
    achievements: [
      {
        id: 'labs-intern-award',
        title: 'Labs',
        org: 'MasterControl',
        node: 'mastercontrol',
        date: '2025-12',
        summary: '',
        link: undefined,
      },
      {
        id: 'star-award',
        title: 'Star',
        org: 'Capgemini',
        node: 'capgemini',
        date: '2022-05',
        summary: '',
        link: undefined,
      },
      {
        id: 'no-node',
        title: 'Elsewhere',
        org: undefined,
        node: undefined,
        date: '2020-01',
        summary: '',
        link: undefined,
      },
    ],
  } as unknown as ClusterSnapshot;
}

const TODAY = [
  node('northeastern', 5),
  node('mastercontrol', 2),
  { ...node('personal', 2), role: 'personal' as const },
  node('capgemini', 2),
  node('mumbai', 7, true),
  node('sparks-foundation', 1, true),
];

interface Shape {
  what: string;
  /** Its middle, and how far from there it goes. */
  at: [number, number];
  reach: number;
  points: [number, number][];
}

/** Points on and inside a box `w` by `d`, turned by `angle` as three.js turns one around y. */
const boxAt = (what: string, [cx, , cz]: Vec3, angle: number, w: number, d: number): Shape => ({
  what,
  at: [cx, cz],
  reach: Math.hypot(w, d) / 2,
  points: Array.from({ length: 21 * 21 }, (_, i) => {
    const x = (((i % 21) - 10) / 20) * w;
    const z = ((Math.floor(i / 21) - 10) / 20) * d;
    return [cx + x * Math.cos(angle) + z * Math.sin(angle), cz - x * Math.sin(angle) + z * Math.cos(angle)];
  }),
});
const discAt = (what: string, [cx, , cz]: Vec3, radius: number): Shape => ({
  what,
  at: [cx, cz],
  reach: radius,
  points: Array.from({ length: 180 }, (_, i) => {
    const [a, r] = [(i * Math.PI) / 30, (radius * (1 + Math.floor(i / 60))) / 3];
    return [cx + Math.sin(a) * r, cz + Math.cos(a) * r];
  }),
});

/** Every pair that comes within half a unit, with the concept's shores (Task 5 draws them) and sizes. */
function touching(layout: SceneLayout): string[] {
  const shapes = [
    discAt('lighthouse', layout.controlPlane.position, 13.8),
    discAt('ship', layout.ship, 2.5),
    boxAt('raft', layout.raft, 0, 17, 6.4),
    ...layout.nodes.flatMap(({ name, position, radius, pier, barge }) => [
      discAt(`${name} island`, position, radius * 1.24),
      ...(pier ? [boxAt(`${name} pier`, pier.at, pier.angle, 2.1, pier.length)] : []),
      ...(barge ? [boxAt(`${name} barge`, barge.at, barge.angle, 17, 6.4)] : []),
      discAt(`${name} dock`, layout.docks[name] ?? [0, 0, 0], 2.5),
    ]),
  ];
  // A pier starts on its island and ends at its dock, and one ship uses every dock and its own place.
  const ships = Object.keys(layout.docks).find((name) => String(layout.docks[name]) === String(layout.ship));
  const meant = (a: string, b: string) => {
    // Where a pier grew into the ship's place, it lies at that pier's dock.
    if (a === 'ship' && b === `${String(ships)} pier`) return true;
    const [own, part] = [a.split(' ')[0], `${a} ${b}`];
    if (b.startsWith(`${String(own)} `) && part.includes('pier') && /island|dock/.test(part)) return true;
    return /^ship .*dock$|dock.*dock$/.test(part);
  };
  return shapes.flatMap((a, i) =>
    shapes.slice(i + 1).flatMap((b) => {
      if (meant(a.what, b.what)) return [];
      // Too far apart to touch whichever way they lie: comparing every point takes seconds.
      if (Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) > a.reach + b.reach + 0.5) return [];
      const gap = Math.min(
        ...a.points.map(([x, z]) => Math.min(...b.points.map(([u, v]) => Math.hypot(x - u, z - v)))),
      );
      return gap < 0.5 ? [`${a.what} / ${b.what}: ${gap.toFixed(2)}`] : [];
    }),
  );
}

const flat = (v: Vec3) => Math.hypot(v[0], v[2]);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('sceneLayout', () => {
  it('stands the control plane where the concept has it, with its four components and their shapes', () => {
    const { controlPlane } = sceneLayout(snapshot());
    expect(controlPlane.position).toEqual([0, 0, -6]);
    expect(sceneLayout(snapshot(), 'upright').controlPlane.position).toEqual([0, 0, -2]);
    expect(controlPlane.components.map(({ name, shape }) => [name, shape])).toEqual([
      ['kube-apiserver-control-plane', 'prism'],
      ['etcd-control-plane', 'cylinder'],
      ['kube-scheduler-control-plane', 'octahedron'],
      ['kube-controller-manager-control-plane', 'torus'],
    ]);
  });

  it.each([
    [
      'wide',
      {
        northeastern: [-32, 0, 8],
        mastercontrol: [32, 0, 8],
        capgemini: [29, 0, -45],
        personal: [-29, 0, -45],
        mumbai: [-66, 0, -84],
        'sparks-foundation': [66, 0, -84],
      },
    ],
    [
      'upright',
      {
        northeastern: [-16, 0, 47],
        mastercontrol: [16, 0, 47],
        capgemini: [16, 0, -38],
        personal: [-16, 0, -38],
        mumbai: [-18, 0, -84],
        'sparks-foundation': [18, 0, -84],
      },
    ],
  ] as const)("puts today's nodes on the concept's places (%s)", (arrangement, places) => {
    const { nodes } = sceneLayout(snapshot(), arrangement);
    expect(Object.fromEntries(nodes.map((n) => [n.name, n.position]))).toEqual(places);
  });

  // The concept has these two the other way round (ADR 0014, rule 11).
  it.each(['wide', 'upright'] as const)(
    'gives the second most recent live node the front right place and the third the back right, by recency alone (%s)',
    (arrangement) => {
      const { nodes, controlPlane } = sceneLayout(
        snapshot([node('newest', 1), node('second', 1), node('third', 1)]),
        arrangement,
      );
      const [, second, third] = nodes;
      const middle = controlPlane.position;
      expect(second?.name).toBe('second');
      expect(second?.position[0]).toBeGreaterThan(middle[0]);
      expect(second?.position[2]).toBeGreaterThan(middle[2]);
      expect(third?.position[0]).toBeGreaterThan(middle[0]);
      expect(third?.position[2]).toBeLessThan(middle[2]);
    },
  );

  it.each(['wide', 'upright'] as const)(
    'keeps every island, pier, barge, dock, and the raft apart, with docks in open water (%s)',
    (arrangement) => {
      expect(touching(sceneLayout(snapshot(), arrangement))).toEqual([]);
    },
  );

  it.each(['wide', 'upright'] as const)(
    "moves a grown island's barge aside instead of onto its neighbors (%s)",
    (arrangement) => {
      for (const grown of ['northeastern', 'mastercontrol', 'personal', 'capgemini']) {
        const nodes = TODAY.map((each) => (each.name === grown ? { ...each, pods: pods(grown, 9) } : each));
        const layout = sceneLayout(snapshot(nodes), arrangement);
        expect(touching(layout), grown).toEqual([]);
        // It stays in its place.
        const before = sceneLayout(snapshot(), arrangement).nodes.find((n) => n.name === grown);
        expect(layout.nodes.find((n) => n.name === grown)?.position, grown).toEqual(before?.position);
      }
    },
  );

  it('keeps everything apart on the rings too', () => {
    expect(touching(sceneLayout(snapshot([node('new-job', 2), ...TODAY])))).toEqual([]);
    expect(touching(sceneLayout(snapshot([node('busy', 60), ...TODAY])))).toEqual([]);
  });

  it('rings the nodes by recency, past eras further out, once there are more than the spots hold', () => {
    const { nodes, controlPlane } = sceneLayout(snapshot([node('new-job', 2), ...TODAY]));
    const live = nodes.filter((n) => !n.cordoned);
    const out = (n: (typeof nodes)[number]) => dist(n.position, controlPlane.position);
    const ring = Math.max(...live.map(out));
    for (const n of live) expect(out(n)).toBeCloseTo(ring, 1);
    for (const n of nodes.filter((n) => n.cordoned)) expect(out(n)).toBeGreaterThan(ring);
  });

  it('rings the nodes when one grew too big for its place', () => {
    const { nodes, controlPlane } = sceneLayout(
      snapshot([node('northeastern', 5), node('busy', 60), node('third', 1)]),
    );
    for (const a of nodes) {
      expect(dist(a.position, controlPlane.position)).toBeGreaterThan(a.radius + controlPlane.radius);
      for (const b of nodes) {
        if (a !== b) expect(dist(a.position, b.position)).toBeGreaterThan(a.radius + b.radius);
      }
    }
  });

  it("stands seven pods on the ground and five on top, in the concept's order", () => {
    for (const each of sceneLayout(snapshot()).nodes) {
      const k = each.radius / 9.5;
      const at = each.slots.map(([x, , z]) => [(x - each.position[0]) / k, (z - each.position[2]) / k]);
      [
        [0, 0],
        [-2.3, -3.9],
        [2.3, -3.9],
        [-4.6, 0],
        [4.6, 0],
        [-2.3, 3.9],
        [2.3, 3.9],
      ].forEach(([x = 0, z = 0], i) => {
        expect(at[i]?.[0]).toBeCloseTo(x, 1);
        expect(at[i]?.[1]).toBeCloseTo(z, 1);
      });
      expect(each.ground).toBe(7);
      expect(at).toHaveLength(NODE_PODS);
      // The second level, from the back: on slots 1, 2, 3, 4, then the middle.
      expect(each.slots.slice(7).map(([x, , z]) => [x, z])).toEqual(
        [1, 2, 3, 4, 0].map((i) => [each.slots[i]?.[0], each.slots[i]?.[2]]),
      );
    }
  });

  it('rests each second-level pod exactly on the one under it, and every other on the deck', () => {
    const layout = sceneLayout(snapshot([...TODAY, node('grown', 9)]));
    for (const each of layout.nodes) {
      const size = layout.pods.find((pod) => pod.node === each.name)?.size ?? 0;
      each.slots.forEach(([x, y, z], slot) => {
        const under = placeUnder(slot, each.ground);
        if (under === undefined) {
          expect(y).toBeCloseTo(2.2 + size / 2, 1);
          return;
        }
        const below = each.slots[under] ?? [0, 0, 0];
        expect([x, z]).toEqual([below[0], below[2]]);
        expect(y - below[1]).toBeCloseTo(size, 1);
      });
    }
  });

  it('grows an island whose own pods pass 7, so all of them stand on the ground', () => {
    const layout = sceneLayout(snapshot([node('grown', 9), node('usual', 7)]));
    const [grown, usual] = layout.nodes;
    expect(usual?.radius).toBe(9.5);
    expect(grown?.radius).toBeGreaterThan(9.5);
    expect(grown?.ground).toBe(9);
    const heights = layout.pods.filter((pod) => pod.node === 'grown').map((pod) => pod.position[1]);
    expect(new Set(heights).size).toBe(1);
    expect(grown?.slots).toHaveLength(NODE_PODS);
  });

  it('puts a kubelet on the back rim of the control plane, clear of the components', () => {
    const { controlPlane } = sceneLayout(snapshot());
    const { kubelet } = controlPlane;
    expect(kubelet[2]).toBeLessThan(controlPlane.position[2]);
    expect(dist([kubelet[0], 0, kubelet[2]], controlPlane.position)).toBeLessThan(controlPlane.radius);
    for (const component of controlPlane.components) {
      expect(
        flat([kubelet[0] - component.position[0], 0, kubelet[2] - component.position[2]]),
      ).toBeGreaterThan(1);
    }
  });

  it("puts a live node's kubelet in the hut beside its pier, and a past one on its rim (#307)", () => {
    for (const arrangement of ['wide', 'upright'] as const) {
      const { nodes, controlPlane } = sceneLayout(snapshot(), arrangement);
      for (const { position, radius, kubelet, pier, cordoned } of nodes) {
        const [x, z] = [kubelet[0] - position[0], kubelet[2] - position[2]];
        expect(kubelet[1]).toBe(4.2);
        if (cordoned || !pier) {
          expect(Math.hypot(x, z)).toBeCloseTo(radius - 1.8, 1);
          expect(dist([kubelet[0], 0, kubelet[2]], controlPlane.position)).toBeLessThan(
            dist(position, controlPlane.position),
          );
          continue;
        }
        const { angle } = pier;
        expect(x * Math.sin(angle) + z * Math.cos(angle)).toBeCloseTo(radius * 1.06, 1);
        expect(x * Math.cos(angle) - z * Math.sin(angle)).toBeCloseTo(3, 1);
      }
    }
  });

  it('keeps the awards clear of the crane (#307)', () => {
    for (const count of [1, 2, 7, 9]) {
      const nodes = ['mastercontrol', 'capgemini', 'third'].map((name) => node(name, count));
      const { nodes: placed, markers } = sceneLayout(snapshot(nodes));
      for (const marker of markers.filter((m) => m.kind === 'achievement')) {
        const mast = placed.find((n) => n.name === marker.node)?.crane?.at ?? [0, 0, 0];
        expect(dist([marker.position[0], 0, marker.position[2]], mast)).toBeGreaterThan(2);
      }
    }
  });

  it("puts every name in the water: past the shore, and past a past island's buoys (#307)", () => {
    const { nodes, labels } = sceneLayout(snapshot());
    for (const { name, position, radius, cordoned } of nodes) {
      const anchor = labels.find(({ id }) => id === `node/${name}`)?.anchor ?? [0, 0, 0];
      expect(anchor[2] - position[2]).toBeGreaterThan(radius * (cordoned ? 1.9 : 1.48));
    }
  });

  it("pins today's arrangement", () => {
    const { nodes, pods: placed, markers } = sceneLayout(snapshot());
    expect(nodes.map(({ name, position, radius }) => [name, position, radius])).toMatchSnapshot();
    expect(placed.find((p) => p.slug === 'homelab')).toMatchSnapshot();
    expect(markers).toMatchSnapshot();
  });

  it('fits 20 pods on one node without overlap, all inside the platform', () => {
    const layout = sceneLayout(snapshot([node('busy', 20), node('quiet', 1)]));
    const busy = layout.nodes.find((n) => n.name === 'busy');
    if (!busy) throw new Error('busy');
    const onBusy = layout.pods.filter((p) => p.node === 'busy');
    expect(onBusy).toHaveLength(20);
    const inscribed = busy.radius * Math.cos(Math.PI / 6);
    for (const p of onBusy) {
      expect(
        dist([p.position[0], 0, p.position[2]], [busy.position[0], 0, busy.position[2]]) + p.size / 2,
      ).toBeLessThan(inscribed);
    }
    for (const a of onBusy)
      for (const b of onBusy)
        if (a !== b) expect(dist(a.position, b.position)).toBeGreaterThanOrEqual(a.size);
  });

  it('stands pods with no node on the raft and fades pods on cordoned eras', () => {
    const layout = sceneLayout(snapshot());
    expect(layout.pods.find((p) => p.slug === 'homelab')).toMatchObject({
      node: undefined,
      phase: 'Pending',
      faded: false,
      position: layout.waiting[0],
    });
    expect(layout.pods.filter((p) => p.node === 'mumbai').every((p) => p.faded)).toBe(true);
    expect(layout.pods.filter((p) => p.node === 'northeastern').some((p) => p.faded)).toBe(false);
  });

  it('places certificates on the control plane rim and achievements on their node only', () => {
    const { markers, nodes } = sceneLayout(snapshot());
    expect(markers.map((m) => `${m.kind}/${m.id}`)).toEqual([
      'certificate/cka',
      'certificate/ckad',
      'achievement/labs-intern-award',
      'achievement/star-award',
    ]);
    const capgemini = nodes.find((n) => n.name === 'capgemini');
    const star = markers.find((m) => m.id === 'star-award');
    if (!capgemini || !star) throw new Error('missing');
    expect(
      dist([star.position[0], 0, star.position[2]], [capgemini.position[0], 0, capgemini.position[2]]),
    ).toBeLessThan(capgemini.radius);
    expect(markers.map((m) => m.node)).toEqual([undefined, undefined, expect.any(String), 'capgemini']);
  });

  describe('achievement markers (#187)', () => {
    /** The cone's radius in the scene, the kubelet's, and the gap asked for. */
    const MARKER = 0.72;
    const KUBELET = 0.8;
    const GAP = 2 * MARKER;

    const award = (id: string, at: string) => ({
      id,
      title: id,
      org: undefined,
      node: at,
      date: '2020-01',
      summary: '',
      link: undefined,
    });

    /** Edge-to-edge gaps on the ground from each marker to its kubelet, its pods, and other markers. */
    function gaps(snap: ClusterSnapshot): { what: string; gap: number }[] {
      const { nodes, pods: placed, markers } = sceneLayout(snap);
      const ground = (v: Vec3): Vec3 => [v[0], 0, v[2]];
      const awards = markers.filter((m) => m.kind === 'achievement');
      return awards.flatMap((m) => {
        const home = nodes.find((n) => n.name === m.node);
        if (!home) throw new Error(`no node ${String(m.node)}`);
        const at = ground(m.position);
        return [
          { what: `${m.id} to kubelet`, gap: dist(at, ground(home.kubelet)) - MARKER - KUBELET },
          ...placed
            .filter((p) => p.node === m.node)
            .map((p) => ({
              what: `${m.id} to ${p.slug}`,
              gap: dist(at, ground(p.position)) - MARKER - (p.size * Math.SQRT2) / 2,
            })),
          ...awards
            .filter((other) => other !== m)
            .map((other) => ({
              what: `${m.id} to ${other.id}`,
              gap: dist(at, ground(other.position)) - 2 * MARKER,
            })),
        ];
      });
    }

    const close = (snap: ClusterSnapshot) =>
      gaps(snap)
        .filter((found) => found.gap < GAP)
        .map(({ what, gap }) => `${what}: ${gap.toFixed(2)}`);

    it('keeps each marker a marker width from the kubelet, the pods, and the other markers', () => {
      expect(close(snapshot())).toEqual([]);
    });

    it('does the same for the real content: two awards on mumbai, one on mastercontrol and capgemini', () => {
      const real = snapshot([
        node('northeastern', 5),
        node('mastercontrol', 2),
        { ...node('personal', 2), role: 'personal' as const },
        node('capgemini', 2),
        node('mumbai', 6, true),
        node('sparks-foundation', 1, true),
      ]);
      real.achievements = [
        award('labs-intern-award', 'mastercontrol'),
        award('star-award', 'capgemini'),
        award('best-final-year-project', 'mumbai'),
        award('sciencefest-first-place', 'mumbai'),
      ];
      expect(close(real)).toEqual([]);
    });

    it('keeps clear of the free ground places too, where replicas will stand', () => {
      const { nodes, markers } = sceneLayout(snapshot());
      for (const marker of markers.filter((m) => m.kind === 'achievement')) {
        const home = nodes.find((n) => n.name === marker.node);
        for (const [x, , z] of home?.slots.slice(0, home.ground) ?? []) {
          const gap =
            Math.hypot(marker.position[0] - x, marker.position[2] - z) - MARKER - (2.32 * Math.SQRT2) / 2;
          expect(gap).toBeGreaterThanOrEqual(GAP);
        }
      }
    });

    it('does the same on every spot, for 1 to 12 pods and 1 to 3 awards', () => {
      const found: string[] = [];
      for (let spot = 0; spot < 4; spot++) {
        for (let count = 1; count <= 12; count++) {
          for (let awards = 1; awards <= 3; awards++) {
            const nodes = ['a', 'b', 'c', 'd'].map((name, i) => node(name, i === spot ? count : 1));
            const snap = snapshot(nodes);
            const target = nodes[spot]?.name ?? 'a';
            snap.achievements = Array.from({ length: awards }, (_, j) =>
              award(`${target}-${String(j)}`, target),
            );
            found.push(...close(snap).map((line) => `spot ${String(spot)}, ${String(count)} pods: ${line}`));
          }
        }
      }
      expect(found).toEqual([]);
    });
  });

  it('labels every node, pod, component, and marker, by priority', () => {
    const { labels } = sceneLayout(snapshot());
    const of = (id: string) => labels.find((l) => l.id === id);
    expect(of('node/mastercontrol')).toMatchObject({ text: 'mastercontrol', priority: 1 });
    expect(of('node/control-plane')).toMatchObject({ text: 'control-plane', priority: 1 });
    expect(of('pod/homelab')).toMatchObject({ text: 'homelab', priority: 2 });
    expect(of('component/etcd-control-plane')).toMatchObject({ text: 'etcd', priority: 3 });
    expect(of('certificate/cka')).toMatchObject({ text: 'CKA in-progress', priority: 3 });
    expect(of('certificate/ckad')).toMatchObject({ text: 'ckad in-progress' });
    expect(labels).toHaveLength(1 + 6 + 19 + 1 + 4 + 4 + 1);
  });

  it('is deterministic', () => {
    expect(sceneLayout(snapshot())).toEqual(sceneLayout(snapshot()));
  });
});

describe('arcAt', () => {
  it('starts and ends at its points and peaks above both', () => {
    const from: Vec3 = [0, 1, 0];
    const to: Vec3 = [10, 0.5, -4];
    const points = Array.from({ length: 17 }, (_, i) => arcAt(from, to, i / 16));
    expect(points[0]).toEqual(from);
    expect(points.at(-1)).toEqual(to);
    expect(Math.max(...points.map((p) => p[1]))).toBeGreaterThan(1);
  });
});

describe('sceneLayout edge cases', () => {
  it('gives a very full node its nearest slots, so the platform stays compact', () => {
    const layout = sceneLayout(snapshot([node('huge', 60)]));
    const huge = layout.nodes[0];
    if (!huge) throw new Error('huge');
    const reach = Math.max(
      ...layout.pods
        .filter((p) => p.node === 'huge')
        .map((p) => Math.hypot(p.position[0] - huge.position[0], p.position[2] - huge.position[2])),
    );
    // 60 places 4.6 apart fit within about 4.5 spacings of the center.
    expect(reach).toBeLessThan(4.6 * 4.6);
  });

  it('handles one live node, no cordoned eras, and a node with no pods', () => {
    const layout = sceneLayout(snapshot([node('solo', 0)]));
    expect(layout.nodes).toHaveLength(1);
    const [solo] = layout.nodes;
    expect(solo?.radius).toBe(9.5);
    for (const value of solo?.position ?? []) expect(Number.isFinite(value)).toBe(true);
    expect(sceneLayout(snapshot([])).nodes).toEqual([]);
  });
});

describe('room for clones (stage-6 #238, stage-8 #306)', () => {
  it('gives each node places for max(12, count) pods, its own pods on the first ones', () => {
    const layout = sceneLayout(snapshot([...TODAY, node('huge', 20)]));
    for (const each of layout.nodes) {
      const own = layout.pods.filter((pod) => pod.node === each.name);
      expect(each.slots).toHaveLength(Math.max(NODE_PODS, own.length));
      own.forEach((pod, i) => {
        expect(each.slots[i]).toEqual(pod.position);
      });
    }
  });

  it('fills a Ready node to 12 pods by scaling, never moving a pod or a clone already placed', () => {
    const base = snapshot();
    const live = {
      ...base,
      projects: base.nodes.flatMap((each) => each.pods.map((pod) => ({ ...pod, node: each.name }))),
    } as unknown as ClusterSnapshot;
    const layout = sceneLayout(live);
    let game: GameState = emptyGame();
    let places: ClonePlaces = new Map();
    // Five pods of its own: scaling four of them to 4 fills the seven free places, then five wait (#280).
    for (const slug of ['northeastern-0', 'northeastern-1', 'northeastern-2', 'northeastern-3']) {
      for (const step of scaleSteps(withGame(live, game), slug, 4)) {
        if (step.kind === 'replicas')
          game = { ...game, replicas: { ...game.replicas, [step.slug]: step.count } };
        if (step.kind === 'queue') game = { ...game, waiting: [...(game.waiting ?? []), step.slug] };
      }
      const next = cloneSlots(withGame(live, game), places);
      for (const [clone, place] of places) expect(next.get(clone)).toEqual(place);
      places = next;
    }
    const queue = [
      'northeastern-2-r3',
      'northeastern-2-r4',
      'northeastern-3-r2',
      'northeastern-3-r3',
      'northeastern-3-r4',
    ];
    expect(game.waiting).toEqual(queue);
    const slots = (waiting: boolean) =>
      [...places.values()].filter((place) => place.waiting === waiting).map((place) => place.slot);
    expect(slots(false).sort((a, b) => a - b)).toEqual([5, 6, 7, 8, 9, 10, 11]);
    expect(queue.map((slug) => places.get(slug))).toEqual(
      queue.map((slug, slot) => ({ node: 'northeastern', slot, waiting: true, cloneOf: slug.slice(0, -3) })),
    );
    // The static layout is what places the node's own pods, so the clones never move them.
    expect(sceneLayout(live)).toEqual(layout);
  });
});

describe('withClones (stage-6 #249)', () => {
  const layout = sceneLayout(snapshot());

  it('gives the layout itself when there are no clones', () => {
    expect(withClones(layout, new Map())).toBe(layout);
  });

  it("puts each clone on its node's slot, after its pod and its earlier clones, with its pod's looks", () => {
    const places: ClonePlaces = new Map([
      ['mastercontrol-0-r3', { node: 'mastercontrol', slot: 3, waiting: false, cloneOf: 'mastercontrol-0' }],
      ['mastercontrol-0-r2', { node: 'mastercontrol', slot: 2, waiting: false, cloneOf: 'mastercontrol-0' }],
    ]);
    const shown = withClones(layout, places);
    const slugs = shown.pods.map((pod) => pod.slug);
    const at = slugs.indexOf('mastercontrol-0');
    expect(slugs.slice(at, at + 4)).toEqual([
      'mastercontrol-0',
      'mastercontrol-0-r2',
      'mastercontrol-0-r3',
      'mastercontrol-1',
    ]);
    const pod = layout.pods.find((each) => each.slug === 'mastercontrol-0');
    const slots = layout.nodes.find((each) => each.name === 'mastercontrol')?.slots ?? [];
    expect(shown.pods[at + 1]).toEqual({
      ...pod,
      slug: 'mastercontrol-0-r2',
      cloneOf: 'mastercontrol-0',
      position: slots[2],
    });
    expect(shown.pods[at + 2]?.position).toEqual(slots[3]);
    // Its label floats over it as its pod's does; the static layout stays as it was.
    const size = pod?.size ?? 0;
    const [x, y, z] = slots[3] ?? [0, 0, 0];
    expect(shown.labels).toContainEqual({
      id: 'pod/mastercontrol-0-r3',
      text: 'mastercontrol-0-r3',
      anchor: [x, Math.round((y + size) * 100) / 100, z],
      priority: 2,
    });
    expect(shown.labels).toHaveLength(layout.labels.length + 2);
    expect(layout.pods).toHaveLength(shown.pods.length - 2);
  });

  it('leaves out a clone with no slot to go on', () => {
    const places: ClonePlaces = new Map([
      ['x-r2', { node: 'gone', slot: 0, waiting: false, cloneOf: 'mastercontrol-0' }],
    ]);
    expect(withClones(layout, places).pods).toEqual(layout.pods);
  });
});

describe('pods waiting for a node (#280)', () => {
  const waiting = (count: number): ClusterSnapshot => ({
    ...snapshot(),
    unscheduled: pods('wait', count, 'Pending'),
  });
  const queued = (count: number, cloneOf = 'northeastern-0'): ClusterSnapshot => ({
    ...snapshot(),
    unscheduled: Array.from({ length: count }, (_, i) => ({
      slug: `${cloneOf}-r${String(i + 2)}`,
      name: 'x',
      phase: 'Pending',
      cloneOf,
    })),
  });
  const textOf = (layout: SceneLayout, id: string) => layout.labels.find((label) => label.id === id)?.text;

  it.each(['wide', 'upright'] as const)(
    'gives each live island a barge with room for 8 (%s)',
    (arrangement) => {
      for (const { cordoned, barge, pier } of sceneLayout(snapshot(), arrangement).nodes) {
        if (cordoned) {
          expect([barge, pier]).toEqual([undefined, undefined]);
          continue;
        }
        expect(barge?.slots).toHaveLength(8);
        for (const [i, a] of barge?.slots.entries() ?? []) {
          // On its deck, inside its edges, none touching.
          expect(a[1]).toBeCloseTo(1.1 + 2.32 / 2, 1);
          expect(flat([a[0] - (barge?.at[0] ?? 0), 0, a[2] - (barge?.at[2] ?? 0)])).toBeLessThan(8.5 - 1.16);
          for (const b of barge?.slots.slice(i + 1) ?? []) expect(dist(a, b)).toBeGreaterThan(2.4);
        }
      }
    },
  );

  it.each(['wide', 'upright'] as const)(
    'stands the crane on the outer side of its island, its jib over the yard (%s)',
    (arrangement) => {
      for (const { name, cordoned, position, radius, crane } of sceneLayout(snapshot(), arrangement).nodes) {
        if (cordoned) {
          expect(crane, name).toBeUndefined();
          continue;
        }
        const side = position[0] < 0 ? -1 : 1;
        expect(crane?.at[0], name).toBeCloseTo(position[0] + side * 0.8 * radius, 1);
        expect(crane?.at[2], name).toBeCloseTo(position[2] - 0.34 * radius, 1);
        expect(crane?.angle, name).toBe(side < 0 ? 0 : Math.PI);
      }
    },
  );

  it('moors each barge beside its crane, all of its deck in reach of the hook', () => {
    const live = sceneLayout(snapshot()).nodes.filter((each) => !each.cordoned);
    expect(live).toHaveLength(4);
    for (const { name, position, crane, barge } of live) {
      if (!crane || !barge) throw new Error(`${name} has no crane or barge`);
      expect(barge.inReach, name).toBe(true);
      expect(Math.sign(barge.at[0] - position[0]), name).toBe(Math.sign(position[0]));
      for (const [x, , z] of barge.slots) {
        const reach = dist([x, 0, z], crane.at);
        expect(reach, name).toBeLessThanOrEqual(13.6);
        // Clear of the mast.
        expect(reach, name).toBeGreaterThan(3);
      }
    }
  });

  it("leaves a phone's barges where its columns have room, out of reach", () => {
    const { nodes } = sceneLayout(snapshot(), 'upright');
    expect(nodes.flatMap(({ barge }) => (barge ? [barge.inReach] : []))).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it("draws at most 8 projects with no node, with how many more in the raft's name", () => {
    const drawn = (layout: SceneLayout) => layout.pods.filter((pod) => pod.node === undefined);
    expect(textOf(sceneLayout(waiting(0)), 'unscheduled')).toBeUndefined();
    expect(textOf(sceneLayout(waiting(8)), 'unscheduled')).toBe('unscheduled');
    const over = sceneLayout(waiting(10));
    expect(drawn(over).map((pod) => pod.slug)).toEqual(pods('wait', 8).map((pod) => pod.slug));
    expect(drawn(over).map((pod) => pod.position)).toEqual(over.waiting);
    expect(textOf(over, 'unscheduled')).toBe('unscheduled  +2 pending');
  });

  it("puts a waiting clone on its own island's barge as Pending with no node, and names the barge", () => {
    const layout = sceneLayout(waiting(0));
    const live = queued(1);
    const shown = withClones(layout, cloneSlots(live), waitingOn(live));
    const barge = layout.nodes.find((each) => each.name === 'northeastern')?.barge;
    expect(shown.pods.find((pod) => pod.slug === 'northeastern-0-r2')).toMatchObject({
      node: undefined,
      phase: 'Pending',
      cloneOf: 'northeastern-0',
      position: barge?.slots[0],
      turn: barge?.angle,
    });
    expect(shown.labels.filter(({ id }) => id.startsWith('barge/'))).toEqual([
      expect.objectContaining({ id: 'barge/northeastern', text: 'unscheduled', priority: 1 }),
    ]);
  });

  it("counts the ninth in its barge's name", () => {
    const layout = sceneLayout(waiting(0));
    const live = queued(9, 'mastercontrol-0');
    const shown = withClones(layout, cloneSlots(live), waitingOn(live));
    expect(shown.pods.filter((pod) => pod.cloneOf === 'mastercontrol-0')).toHaveLength(8);
    expect(textOf(shown, 'barge/mastercontrol')).toBe('unscheduled  +1 pending');
    expect(textOf(shown, 'barge/northeastern')).toBeUndefined();
  });
});
