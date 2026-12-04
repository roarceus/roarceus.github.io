import { describe, expect, it } from 'vitest';

import type { ClusterNode, Pod } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { arcAt, sceneLayout, type Vec3 } from './layout';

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

  it("floats Pending pods in the concept's row and fades pods on cordoned eras", () => {
    const layout = sceneLayout(snapshot());
    expect(layout.pods.find((p) => p.slug === 'homelab')).toMatchObject({
      node: undefined,
      phase: 'Pending',
      faded: false,
      position: [5.2, 3.2, -4.8],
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
