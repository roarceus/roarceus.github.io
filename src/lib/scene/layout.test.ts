import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame, type GameState } from '@/lib/game/overlay';
import { scaleSteps } from '@/lib/game/steps';

import { cloneSlots, type ClonePlaces } from './clones';
import { arcAt, sceneLayout, withClones, type Vec3 } from './layout';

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

const flat = (v: Vec3) => Math.hypot(v[0], v[2]);
const dist = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

describe('sceneLayout', () => {
  it('puts the control plane at the origin with its four components and their shapes', () => {
    const { controlPlane } = sceneLayout(snapshot());
    expect(controlPlane.position).toEqual([0, 0, 0]);
    expect(controlPlane.components.map(({ name, shape }) => [name, shape])).toEqual([
      ['kube-apiserver-control-plane', 'prism'],
      ['etcd-control-plane', 'cylinder'],
      ['kube-scheduler-control-plane', 'octahedron'],
      ['kube-controller-manager-control-plane', 'torus'],
    ]);
  });

  it("puts today's nodes on the concept's spots, with personal in its free one", () => {
    const { nodes } = sceneLayout(snapshot());
    expect(Object.fromEntries(nodes.map((n) => [n.name, n.position]))).toEqual({
      northeastern: [-10, 0, 3.5],
      mastercontrol: [7, 0, -8],
      capgemini: [8.5, 0, 6.5],
      personal: [-7, 0, -8.5],
      mumbai: [-19, 0, -10],
      'sparks-foundation': [-6, 0, -18],
    });
  });

  it('stands the nodes in two columns on the upright spots, around the control plane', () => {
    const { nodes } = sceneLayout(snapshot(), 'upright');
    expect(Object.fromEntries(nodes.map((n) => [n.name, n.position]))).toEqual({
      northeastern: [-5.3, 0, 10.2],
      mastercontrol: [5.3, 0, -10.2],
      capgemini: [5.3, 0, 10.2],
      personal: [-5.3, 0, -10.2],
      mumbai: [5.3, 0, -19.6],
      'sparks-foundation': [-5.3, 0, -19.6],
    });
  });

  it('keeps the upright platforms apart, and taller than wide', () => {
    const { nodes } = sceneLayout(snapshot(), 'upright');
    for (const a of nodes) {
      expect(flat(a.position)).toBeGreaterThan(a.radius + 4.8);
      for (const b of nodes) {
        if (a !== b) expect(dist(a.position, b.position)).toBeGreaterThan(a.radius + b.radius);
      }
    }
    const span = (axis: 0 | 2) =>
      Math.max(...nodes.map((n) => n.position[axis] + n.radius)) -
      Math.min(...nodes.map((n) => n.position[axis] - n.radius));
    expect(span(2)).toBeGreaterThan(span(0) * 1.5);
  });

  it('keeps Pending pods off the upright nodes and their names', () => {
    const { nodes, pods } = sceneLayout(snapshot(), 'upright');
    const pending = pods.find((pod) => pod.node === undefined);
    if (!pending) throw new Error('no pending pod');
    for (const n of nodes) {
      const apart = Math.hypot(n.position[0] - pending.position[0], n.position[2] - pending.position[2]);
      expect(apart - n.radius, n.name).toBeGreaterThan(3);
    }
  });

  it('rings the nodes by recency, past eras further out, once there are more than the spots hold', () => {
    const { nodes } = sceneLayout(snapshot([node('new-job', 2), ...TODAY]));
    const live = nodes.filter((n) => !n.cordoned);
    const ring = Math.max(...live.map((n) => flat(n.position)));
    for (const n of live) expect(flat(n.position)).toBeCloseTo(ring, 1);
    for (const n of nodes.filter((n) => n.cordoned)) expect(flat(n.position)).toBeGreaterThan(ring);
  });

  it('rings the nodes when one grew too big for its spot', () => {
    const { nodes } = sceneLayout(snapshot([node('northeastern', 5), node('busy', 60), node('third', 1)]));
    for (const a of nodes) {
      expect(flat(a.position)).toBeGreaterThan(a.radius + 4.8);
      for (const b of nodes) {
        if (a !== b) expect(dist(a.position, b.position)).toBeGreaterThan(a.radius + b.radius);
      }
    }
  });

  it("fills a platform in the concept's order: the middle, right, left, then the front", () => {
    const layout = sceneLayout(snapshot());
    const [x, , z] = layout.nodes.find((n) => n.name === 'northeastern')?.position ?? [0, 0, 0];
    const at = layout.pods
      .filter((p) => p.node === 'northeastern')
      .map((p) => [Math.round((p.position[0] - x) * 10) / 10, Math.round((p.position[2] - z) * 10) / 10]);
    expect(at).toEqual([
      [0, 0],
      [1.4, 0],
      [-1.4, 0],
      [0.7, 1.2],
      [-0.7, 1.2],
    ]);
  });

  it('puts a kubelet on the back rim of the control plane, clear of the components', () => {
    const { controlPlane } = sceneLayout(snapshot());
    const { kubelet } = controlPlane;
    expect(kubelet[2]).toBeLessThan(0);
    expect(flat(kubelet)).toBeLessThan(controlPlane.radius);
    for (const component of controlPlane.components) {
      expect(
        flat([kubelet[0] - component.position[0], 0, kubelet[2] - component.position[2]]),
      ).toBeGreaterThan(1);
    }
  });

  it("pins today's arrangement", () => {
    const { nodes, pods: placed, markers } = sceneLayout(snapshot());
    expect(nodes.map(({ name, position, radius }) => [name, position, radius])).toMatchSnapshot();
    expect(placed.find((p) => p.slug === 'homelab')).toMatchSnapshot();
    expect(markers).toMatchSnapshot();
  });

  it('keeps nodes apart from each other and from the control plane', () => {
    const { nodes, controlPlane } = sceneLayout(snapshot());
    for (const a of nodes) {
      expect(flat(a.position)).toBeGreaterThan(a.radius + controlPlane.radius);
      for (const b of nodes) {
        if (a !== b) expect(dist(a.position, b.position)).toBeGreaterThan(a.radius + b.radius);
      }
    }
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

  it('floats Pending pods on their spots and fades pods on cordoned eras', () => {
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
    /** The cone's width in the scene (radius 0.32), the kubelet's radius, and the gap asked for. */
    const MARKER = 0.32;
    const KUBELET = 0.35;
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

    const close = (snap: ClusterSnapshot, gap = GAP) =>
      gaps(snap)
        .filter((found) => found.gap < gap)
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

    // A full deck (12 pods, the most a 4.2 platform holds) with three awards has no rim spot a whole
    // marker width clear, so there it keeps most of one; real nodes hold at most 7 pods and 2 awards.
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
            const full = count === 12 && awards === 3;
            found.push(
              ...close(snap, full ? 0.8 * GAP : GAP).map(
                (line) => `spot ${String(spot)}, ${String(count)} pods: ${line}`,
              ),
            );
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
    // 60 hex slots 1.4 apart fit within about 4.5 spacings of the center.
    expect(reach).toBeLessThan(1.4 * 4.6);
  });

  it('handles one live node, no cordoned eras, and a node with no pods', () => {
    const layout = sceneLayout(snapshot([node('solo', 0)]));
    expect(layout.nodes).toHaveLength(1);
    const [solo] = layout.nodes;
    expect(solo?.radius).toBe(4.2);
    for (const value of solo?.position ?? []) expect(Number.isFinite(value)).toBe(true);
    expect(sceneLayout(snapshot([])).nodes).toEqual([]);
  });
});

describe('free slots for clones (stage-6 #238)', () => {
  it('gives each node slots for max(12, count) pods, its own pods on the first ones', () => {
    const layout = sceneLayout(snapshot([...TODAY, node('huge', 20)]));
    for (const each of layout.nodes) {
      const own = layout.pods.filter((pod) => pod.node === each.name);
      expect(each.slots).toHaveLength(Math.max(12, own.length));
      own.forEach((pod, i) => {
        expect(each.slots[i]).toEqual(pod.position);
      });
    }
  });

  it('keeps every slot of a live node on its platform, so a full node fits without growing', () => {
    for (const count of [0, 1, 5, 12]) {
      const layout = sceneLayout(snapshot([node('live', count)]));
      const [live] = layout.nodes;
      if (!live) throw new Error('live');
      expect(live.radius).toBe(4.2);
      for (const slot of live.slots) {
        const reach = Math.hypot(slot[0] - live.position[0], slot[2] - live.position[2]) + 0.75;
        expect(reach).toBeLessThan(live.radius * Math.cos(Math.PI / 6));
      }
    }
  });

  it('fills a Ready node to 12 pods by scaling, never moving a pod or a clone already placed', () => {
    const base = snapshot();
    const live = {
      ...base,
      projects: base.nodes.flatMap((each) => each.pods.map((pod) => ({ ...pod, node: each.name }))),
    } as unknown as ClusterSnapshot;
    const layout = sceneLayout(live);
    const northeastern = layout.nodes.find((each) => each.name === 'northeastern');
    let game: GameState = emptyGame();
    let places: ClonePlaces = new Map();
    // Five pods of its own: scaling four of them to 4 fills the seven free slots, then five wait (#280).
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
    expect(game.waiting).toEqual([
      'northeastern-2-r3',
      'northeastern-2-r4',
      'northeastern-3-r2',
      'northeastern-3-r3',
      'northeastern-3-r4',
    ]);
    const slotsOn = (name: string | undefined) =>
      [...places.values()]
        .flatMap((place) => (place.node === name ? [place.slot] : []))
        .sort((a, b) => a - b);
    expect(slotsOn('northeastern')).toEqual([5, 6, 7, 8, 9, 10, 11]);
    // Behind the unscheduled project.
    expect(slotsOn(undefined)).toEqual([1, 2, 3, 4, 5]);
    expect(northeastern?.slots).toHaveLength(12);
    // The static layout is what places the node's own pods, so the clones never move them.
    expect(sceneLayout(live)).toEqual(layout);
  });

  it('gives a past era 12 slots too, at its own pod size (its radius is pinned above)', () => {
    const past = sceneLayout(snapshot()).nodes.find((each) => each.cordoned);
    const [first, second] = past?.slots ?? [];
    expect(past?.slots).toHaveLength(12);
    if (!first || !second) throw new Error('slots');
    expect(Math.hypot(first[0] - second[0], first[2] - second[2])).toBeCloseTo(1.4 * 0.8);
  });
});

describe('withClones (stage-6 #249)', () => {
  const layout = sceneLayout(snapshot());

  it('gives the layout itself when there are no clones', () => {
    expect(withClones(layout, new Map())).toBe(layout);
  });

  it("puts each clone on its node's slot, after its pod and its earlier clones, with its pod's looks", () => {
    const places: ClonePlaces = new Map([
      ['mastercontrol-0-r3', { node: 'mastercontrol', slot: 3, cloneOf: 'mastercontrol-0' }],
      ['mastercontrol-0-r2', { node: 'mastercontrol', slot: 2, cloneOf: 'mastercontrol-0' }],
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
    const places: ClonePlaces = new Map([['x-r2', { node: 'gone', slot: 0, cloneOf: 'mastercontrol-0' }]]);
    expect(withClones(layout, places).pods).toEqual(layout.pods);
  });
});

describe('pods waiting for a node (#280)', () => {
  const waiting = (count: number): ClusterSnapshot => ({
    ...snapshot(),
    unscheduled: pods('wait', count, 'Pending'),
  });

  it.each(['wide', 'upright'] as const)(
    'stand in rows of 4 on open ground (%s): off every platform, inside the nodes, none touching',
    (arrangement) => {
      const { waiting: spots, nodes, controlPlane } = sceneLayout(snapshot(), arrangement);
      expect(spots).toHaveLength(8);
      const rows = [spots.slice(0, 4), spots.slice(4)];
      for (const row of rows) expect(new Set(row.map(([, , z]) => z)).size).toBe(1);
      // The first row is the front one, and the front left cube is next.
      expect(spots[0]?.[2]).toBeGreaterThan(spots[4]?.[2] ?? 0);
      expect(spots[0]?.[0]).toBeLessThan(spots[1]?.[0] ?? 0);
      const right = Math.max(...nodes.map((each) => each.position[0] + each.radius));
      for (const [i, [x, , z]] of spots.entries()) {
        expect(x + 0.5).toBeLessThanOrEqual(right);
        for (const [ox, , oz] of spots.slice(i + 1)) {
          expect(Math.max(Math.abs(x - ox), Math.abs(z - oz))).toBeGreaterThan(1.1);
        }
        // Against the platforms' real hexagons (a corner on the x axis), from the cube's corners.
        for (const { position, radius } of [...nodes, controlPlane]) {
          for (const [dx, dz] of [
            [-0.5, -0.5],
            [0.5, -0.5],
            [-0.5, 0.5],
            [0.5, 0.5],
          ] as const) {
            const px = Math.abs(x + dx - position[0]);
            const pz = Math.abs(z + dz - position[2]);
            const inside =
              pz < radius * Math.cos(Math.PI / 6) && px * Math.sqrt(3) + pz < radius * Math.sqrt(3);
            expect(inside).toBe(false);
          }
        }
      }
    },
  );

  it('draws at most 8, with how many more under the row name', () => {
    const label = (layout: ReturnType<typeof sceneLayout>) =>
      layout.labels.find(({ id }) => id === 'unscheduled')?.text;
    const drawn = (layout: ReturnType<typeof sceneLayout>) =>
      layout.pods.filter((pod) => pod.node === undefined);
    expect(label(sceneLayout(waiting(0)))).toBeUndefined();
    expect(label(sceneLayout(waiting(8)))).toBe('unscheduled');
    const over = sceneLayout(waiting(10));
    expect(drawn(over).map((pod) => pod.slug)).toEqual(pods('wait', 8).map((pod) => pod.slug));
    expect(drawn(over).map((pod) => pod.position)).toEqual(over.waiting);
    expect(label(over)).toBe('unscheduled  +2 pending');
  });

  it('puts a waiting clone on its spot as Pending with no node, and names the row', () => {
    const layout = sceneLayout(waiting(0));
    const places: ClonePlaces = new Map([
      ['northeastern-0-r2', { node: undefined, slot: 0, cloneOf: 'northeastern-0' }],
    ]);
    const shown = withClones(layout, places, 1);
    expect(shown.pods.find((pod) => pod.slug === 'northeastern-0-r2')).toMatchObject({
      node: undefined,
      phase: 'Pending',
      cloneOf: 'northeastern-0',
      position: layout.waiting[0],
    });
    expect(shown.labels.filter(({ id }) => id === 'unscheduled')).toEqual([
      { id: 'unscheduled', text: 'unscheduled', anchor: layout.waitingLabel, priority: 1 },
    ]);
    const more = withClones(sceneLayout(waiting(1)), places, 11).labels;
    expect(more.filter(({ id }) => id === 'unscheduled').map(({ text }) => text)).toEqual([
      'unscheduled  +3 pending',
    ]);
  });
});
