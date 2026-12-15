import { COMPONENTS } from '@/lib/commands/kube-system';
import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { NODE_PODS, WAITING_SHOWN, waitingText, type ClonePlaces } from './clones';

/**
 * Where everything in the cluster sits (design doc stage-4 §5): pure math shared by the 2D map and the 3D
 * scene, so both show the same arrangement. Units are scene units on the ground plane (x, z) with y up;
 * the 2D map draws x and z from above. Tuned to the concept page's `LAYOUT`.
 */

export type Vec3 = readonly [number, number, number];
type Shape = 'prism' | 'cylinder' | 'octahedron' | 'torus';

export interface SceneLayout {
  nodes: {
    name: string;
    position: Vec3;
    radius: number;
    cordoned: boolean;
    kubelet: Vec3;
    /** Pod centers for `max(12, count)` pods: its own pods on the first ones, clones on the rest. */
    slots: Vec3[];
  }[];
  controlPlane: {
    position: Vec3;
    radius: number;
    /** On the back rim: the control plane runs its components as static pods (ADR 0007, exception 7). */
    kubelet: Vec3;
    components: { name: string; position: Vec3; shape: Shape }[];
  };
  pods: {
    slug: string;
    node: string | undefined;
    position: Vec3;
    size: number;
    phase: PodPhase;
    faded: boolean;
    /** A game clone's pod (#249): `withClones` adds them. */
    cloneOf?: string;
  }[];
  /** Where pods with no node stand, the next one to be placed first (#280), and the name of the place. */
  waiting: Vec3[];
  waitingLabel: Vec3;
  /** `node` is where an achievement was earned; certificates sit on the control plane. */
  markers: { kind: 'certificate' | 'achievement'; id: string; position: Vec3; node: string | undefined }[];
  /** Priority: 0 selection (set at runtime), 1 nodes, 2 pods, 3 components and markers. */
  labels: { id: string; text: string; anchor: Vec3; priority: 0 | 1 | 2 | 3 }[];
}

const CONTROL_PLANE_RADIUS = 4.8;
/** The concept's live platforms are 4.2 across 12 slots; past eras are smaller. */
const MIN_RADIUS = { live: 4.2, cordoned: 2.6 };
const POD_SIZE = { live: 1, cordoned: 0.8 };
/** Pod spacing as a multiple of pod size (the concept's slots are 1.4 apart). */
const SPACING = 1.4;
/** Clear space between platforms. */
const GAP = 1.6;
const PLATFORM_TOP = 0.35;
/** `CKA in-progress`: the short name in the certificate's title, else its id. */
const certText = ({ id, name, status }: ClusterSnapshot['certifications'][number]) =>
  `${/\((\w+)\)/.exec(name)?.[1] ?? id} ${status}`;

interface Spot {
  at: readonly [number, number];
  radius: number;
}
/** Where the nodes stand: around the control plane, or in two columns on an upright phone. */
export type Arrangement = 'wide' | 'upright';
/**
 * Platforms as [x, z], taken in recency order. `wide` is the concept's (its `LAYOUT`); `personal` is ours
 * (ADR 0007, exception 1) and has the free spot at the back left. `upright` is ours too (ADR 0008). More
 * nodes than spots, or one that outgrew its spot, and every node goes on the rings below instead.
 */
const SPOTS: Record<Arrangement, Record<'live' | 'personal' | 'past', readonly Spot[]>> = {
  wide: {
    live: [
      { at: [-10, 3.5], radius: 4.2 },
      { at: [7, -8], radius: 4.2 },
      { at: [8.5, 6.5], radius: 4.2 },
    ],
    personal: [{ at: [-7, -8.5], radius: 4.2 }],
    past: [
      { at: [-19, -10], radius: 3.2 },
      { at: [-6, -18], radius: 2.6 },
    ],
  },
  upright: {
    live: [
      { at: [-5.3, 10.2], radius: 4.2 },
      { at: [5.3, -10.2], radius: 4.2 },
      { at: [5.3, 10.2], radius: 4.2 },
    ],
    personal: [{ at: [-5.3, -10.2], radius: 4.2 }],
    past: [
      { at: [5.3, -19.6], radius: 3.2 },
      { at: [-5.3, -19.6], radius: 2.6 },
    ],
  },
};
/** The least clear space between platforms on the spots (the concept's closest pair has 1.59). */
const SPOT_GAP = 1.5;
/** The back left corner, where no component hides it from the home view. */
const CONTROL_PLANE_KUBELET: Vec3 = [-3.5, 0.6, -2];
/**
 * Pods with no node float in rows of 4 on open ground (#280): behind the control plane, or beside it on an
 * upright phone. Not at the concept's spot by the scheduler, which is over the back right platform: two
 * rows there hid its pods. `at` is the front left pod, `step` the next one across and the next row back.
 */
const WAITING = {
  wide: { at: [-2.1, 1.9, -6.8], step: [1.4, -2.3], label: [0, 3.6, -9.6] },
  upright: { at: [5.3, 1.6, 0.2], step: [1.2, -1.7], label: [7.1, 1, 2.5] },
} as const;
const WAITING_ROW = 4;
/** The rings: the most recent node to the right and behind, past eras to the left. */
const FIRST_ANGLE = -50;
const CORDONED_ANGLE = -165;

/** The concept's component placement on the control plane: [x, z], height, shape. */
const COMPONENT_SPOTS: Record<string, { at: readonly [number, number]; y: number; shape: Shape }> = {
  'kube-apiserver': { at: [0, 0], y: 1.55, shape: 'prism' },
  etcd: { at: [-2.4, -1.3], y: 1.0, shape: 'cylinder' },
  'kube-scheduler': { at: [2.4, -1.3], y: 1.3, shape: 'octahedron' },
  'kube-controller-manager': { at: [0, 2.5], y: 1.0, shape: 'torus' },
};
const COMPONENT_ORDER = ['kube-apiserver', 'etcd', 'kube-scheduler', 'kube-controller-manager'];

const round = (n: number): number => Math.round(n * 100) / 100 + 0;
const vec = (x: number, y: number, z: number): Vec3 => [round(x), round(y), round(z)];
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Hex lattice points around the origin, nearest first, `spacing` apart. Ties go in the concept's order:
 * the middle row, then the front, then the back, right before left.
 */
function hexSlots(count: number, spacing: number): [number, number][] {
  const points: { x: number; z: number; d: number }[] = [];
  // Enough rings that the nearest `count` points are all in the lattice.
  const rings = Math.ceil(1.2 * Math.sqrt(count)) + 2;
  for (let i = -rings; i <= rings; i++) {
    for (let j = -rings; j <= rings; j++) {
      const x = (i + j / 2) * spacing;
      const z = ((j * Math.sqrt(3)) / 2) * spacing;
      points.push({ x, z, d: round(Math.hypot(x, z)) });
    }
  }
  return points
    .sort((p, q) => p.d - q.d || round(Math.abs(p.z) - Math.abs(q.z)) || round(q.z - p.z) || q.x - p.x)
    .slice(0, count)
    .map(({ x, z }) => [x, z]);
}

/** An achievement cone's radius in the scene, the kubelet's, and the gap kept between them (#187). */
const MARKER_RADIUS = 0.32;
const KUBELET_RADIUS = 0.35;
const MARKER_GAP = 2 * MARKER_RADIUS;
/** Candidate spots on the rim, tried from the starting spot outward, alternating sides. */
const MARKER_STEPS = 96;
/**
 * Where the first award starts looking: the rim's left or right corner. In 3D the node's name floats
 * over the front of the deck and would hide a front marker; on the 2D maps a back marker's triangle
 * (drawn pointing up) would poke past the outline. The side corners suit both.
 */
const RIGHT = 0;
const LEFT = Math.PI;

/**
 * Where an achievement marker goes on a node's rim: the first spot, from the side corner away from the
 * kubelet outward, at least a marker width from the kubelet, every pod, and the markers already there;
 * if none is, the roomiest one.
 */
function markerSpot(
  center: { x: number; z: number; radius: number },
  kubelet: Vec3,
  pods: { position: Vec3; size: number }[],
  taken: Vec3[],
): Vec3 {
  // The flat edges' inscribed circle, less the cone's radius and a sliver, so the cone stays on the deck.
  const reach = center.radius * Math.cos(Math.PI / 6) - MARKER_RADIUS - 0.08;
  const start = kubelet[0] < center.x ? RIGHT : LEFT;
  const room = (x: number, z: number): number =>
    Math.min(
      Math.hypot(x - kubelet[0], z - kubelet[2]) - MARKER_RADIUS - KUBELET_RADIUS,
      ...pods.map(
        ({ position, size }) =>
          Math.hypot(x - position[0], z - position[2]) - MARKER_RADIUS - (size * Math.SQRT2) / 2,
      ),
      ...taken.map((spot) => Math.hypot(x - spot[0], z - spot[2]) - 2 * MARKER_RADIUS),
    );
  let best: { x: number; z: number; room: number } | undefined;
  for (let i = 0; i < MARKER_STEPS; i++) {
    const turn = Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1) * ((2 * Math.PI) / MARKER_STEPS);
    const x = center.x + Math.cos(start + turn) * reach;
    const z = center.z + Math.sin(start + turn) * reach;
    const spot = { x, z, room: room(x, z) };
    if (spot.room >= MARKER_GAP) return vec(x, 0.8, z);
    if (!best || spot.room > best.room) best = spot;
  }
  return vec(best?.x ?? center.x, 0.8, best?.z ?? center.z);
}

/** Slots go as far as a node's pods can (`NODE_PODS`, with the game's clones). */
const SLOTS = NODE_PODS;

/**
 * The platform radius that fits `count` pods inside its inscribed circle, and slots for at least
 * `SLOTS` pods: the radius follows the pods, so free slots never grow a platform.
 */
function platform(count: number, cordoned: boolean) {
  const size = cordoned ? POD_SIZE.cordoned : POD_SIZE.live;
  const slots = hexSlots(Math.max(SLOTS, count), SPACING * size);
  const reach = Math.max(0, ...slots.slice(0, count).map(([x, z]) => Math.hypot(x, z))) + size * 0.75;
  const radius = Math.max(
    cordoned ? MIN_RADIUS.cordoned : MIN_RADIUS.live,
    reach / Math.cos(Math.PI / 6) + 0.4,
  );
  return { size, slots, radius: round(radius) };
}

/** Angles (degrees) for platforms of `radii` on a ring of `ring`, `step` at least what keeps them apart. */
function spread(radii: number[], ring: number, start: number, centered: boolean, gap = GAP): number[] {
  const steps = radii.slice(1).map((r, i) => {
    const chord = (radii[i] ?? 0) + r + gap;
    return (2 * Math.asin(Math.min(1, chord / (2 * ring))) * 180) / Math.PI;
  });
  const even = radii.length > 0 ? 360 / radii.length : 0;
  const angles = [start];
  for (const step of steps) angles.push((angles.at(-1) ?? start) + (centered ? step : Math.max(step, even)));
  if (!centered) return angles;
  const shift = ((angles.at(-1) ?? start) - start) / 2;
  return angles.map((angle) => angle - shift);
}

/** The ring radius at which neighbours of these radii don't touch, evenly spaced around a full turn. */
function ringFor(radii: number[], inner: number): number {
  const widest = Math.max(0, ...radii);
  const around = radii.reduce((sum, r) => sum + 2 * r + GAP, 0) / (2 * Math.PI);
  const n = radii.length;
  const pair = n > 1 ? (2 * widest + GAP) / (2 * Math.sin(Math.PI / n)) : 0;
  return Math.max(inner + widest + GAP, around, pair);
}

interface Plate {
  node: ClusterSnapshot['nodes'][number];
  size: number;
  slots: [number, number][];
  radius: number;
}
type Placed = Plate & { x: number; z: number };

/** Today's nodes on the arrangement's spots; undefined when there are too many, or two would touch. */
function onSpots(plates: Plate[], arrangement: Arrangement): Placed[] | undefined {
  const { live, personal, past } = SPOTS[arrangement];
  const free = { live: [...live], personal: [...personal], past: [...past] };
  const placed: Placed[] = [];
  for (const plate of plates) {
    const { cordoned, role } = plate.node;
    const spot = free[cordoned ? 'past' : role === 'personal' ? 'personal' : 'live'].shift();
    if (!spot) return undefined;
    placed.push({ ...plate, x: spot.at[0], z: spot.at[1], radius: Math.max(plate.radius, spot.radius) });
  }
  const all = [{ x: 0, z: 0, radius: CONTROL_PLANE_RADIUS }, ...placed];
  const apart = all.every((a, i) =>
    all.slice(i + 1).every((b) => Math.hypot(a.x - b.x, a.z - b.z) >= a.radius + b.radius + SPOT_GAP),
  );
  return apart ? placed : undefined;
}

/** Any number of nodes of any size: live ones ringed by recency, past eras further out. */
function onRings(plates: Plate[]): Placed[] {
  const live = plates.filter((plate) => !plate.node.cordoned);
  const past = plates.filter((plate) => plate.node.cordoned);

  const liveRing = ringFor(
    live.map((plate) => plate.radius),
    CONTROL_PLANE_RADIUS,
  );
  const widestLive = Math.max(0, ...live.map((plate) => plate.radius));
  const widestPast = Math.max(0, ...past.map((plate) => plate.radius));
  const pastRing = liveRing + widestLive + GAP + widestPast;
  const liveAngles = spread(
    live.map((plate) => plate.radius),
    liveRing,
    FIRST_ANGLE,
    false,
  );
  const pastAngles = spread(
    past.map((plate) => plate.radius),
    pastRing,
    CORDONED_ANGLE,
    true,
    // Past eras sit side by side seen from above, so their name labels need the extra room.
    GAP * 3,
  );
  const at = (plate: Plate, ring: number, angle = 0): Placed => ({
    ...plate,
    x: Math.cos(rad(angle)) * ring,
    z: Math.sin(rad(angle)) * ring,
  });
  return [
    ...live.map((plate, i) => at(plate, liveRing, liveAngles[i])),
    ...past.map((plate, i) => at(plate, pastRing, pastAngles[i])),
  ];
}

/** A pod's name, floating over it. */
const podLabel = (slug: string, [x, y, z]: Vec3, size: number): SceneLayout['labels'][number] => ({
  id: `pod/${slug}`,
  text: slug,
  anchor: vec(x, y + size, z),
  priority: 2,
});

/** The name of the place where `count` pods wait. */
const rowLabel = (
  { waitingLabel }: Pick<SceneLayout, 'waitingLabel'>,
  count: number,
): SceneLayout['labels'][number] => ({
  id: 'unscheduled',
  text: waitingText(count),
  anchor: waitingLabel,
  priority: 1,
});

export function sceneLayout(snapshot: ClusterSnapshot, arrangement: Arrangement = 'wide'): SceneLayout {
  const { at, step, label: waitingLabel } = WAITING[arrangement];
  const plates = snapshot.nodes.map((node) => ({ node, ...platform(node.pods.length, node.cordoned) }));
  const placed = onSpots(plates, arrangement) ?? onRings(plates);

  const layout: SceneLayout = {
    nodes: [],
    controlPlane: {
      position: [0, 0, 0],
      radius: CONTROL_PLANE_RADIUS,
      kubelet: CONTROL_PLANE_KUBELET,
      components: [],
    },
    pods: [],
    waiting: Array.from({ length: WAITING_SHOWN }, (_, i) =>
      vec(at[0] + (i % WAITING_ROW) * step[0], at[1], at[2] + Math.floor(i / WAITING_ROW) * step[1]),
    ),
    waitingLabel,
    markers: [],
    labels: [
      {
        id: 'node/control-plane',
        text: 'control-plane',
        anchor: vec(0, 1.2, CONTROL_PLANE_RADIUS + 0.4),
        priority: 1,
      },
    ],
  };
  const centers = new Map<string, { x: number; z: number; radius: number }>();

  for (const { node, x, z, radius, size, slots } of placed) {
    centers.set(node.name, { x, z, radius });
    // The kubelet sits on the edge facing the control plane, where its packets leave.
    const reach = Math.hypot(x, z);
    const inward = radius - 0.8;
    layout.nodes.push({
      name: node.name,
      position: vec(x, 0, z),
      radius,
      cordoned: node.cordoned,
      kubelet: vec(x - (x / reach) * inward, 0.6, z - (z / reach) * inward),
      slots: slots.map(([dx, dz]) => vec(x + dx, PLATFORM_TOP + size / 2, z + dz)),
    });
    layout.labels.push({
      id: `node/${node.name}`,
      text: node.name,
      anchor: vec(x, 1.2, z + radius + 0.4),
      priority: 1,
    });
    node.pods.forEach((pod, i) => {
      const [dx, dz] = slots[i] ?? [0, 0];
      const position = vec(x + dx, PLATFORM_TOP + size / 2, z + dz);
      layout.pods.push({
        slug: pod.slug,
        node: node.name,
        position,
        size,
        phase: pod.phase,
        faded: node.cordoned,
      });
      layout.labels.push(podLabel(pod.slug, position, size));
    });
  }

  for (const short of COMPONENT_ORDER) {
    const component = COMPONENTS.find((candidate) => candidate.short === short);
    const spot = COMPONENT_SPOTS[short];
    if (!component || !spot) continue;
    const position = vec(spot.at[0], spot.y, spot.at[1]);
    layout.controlPlane.components.push({ name: component.name, position, shape: spot.shape });
    layout.labels.push({
      id: `component/${component.name}`,
      text: short.replace(/^kube-/, ''),
      anchor: vec(position[0], spot.y + 1.6, position[2]),
      priority: 3,
    });
  }

  // Pending pods wait for a node; the game's waiting replicas join them (`withClones`).
  layout.waiting.forEach((position, i) => {
    const pod = snapshot.unscheduled[i];
    if (!pod) return;
    layout.pods.push({ slug: pod.slug, node: undefined, position, size: 1, phase: pod.phase, faded: false });
    layout.labels.push(podLabel(pod.slug, position, 1));
  });
  if (snapshot.unscheduled.length > 0) layout.labels.push(rowLabel(layout, snapshot.unscheduled.length));

  // Certificates: badges along the control plane rim, front right (cert-manager style).
  snapshot.certifications.forEach((cert, i) => {
    const angle = rad(33 + i * 18);
    const position = vec(Math.cos(angle) * 4, 1.05, Math.sin(angle) * 4);
    layout.markers.push({ kind: 'certificate', id: cert.id, position, node: undefined });
    layout.labels.push({
      id: `certificate/${cert.id}`,
      text: certText(cert),
      anchor: vec(position[0], 1.9, position[2]),
      priority: 3,
    });
  });

  // Achievements: small markers on the rim of the node where they were earned, at a side corner away
  // from the kubelet, each clear of the kubelet, the pods, and the markers before it (#187).
  const kubeletOf = new Map(layout.nodes.map((n) => [n.name, n.kubelet]));
  const placedOn = new Map<string, Vec3[]>();
  for (const award of snapshot.achievements) {
    const center = award.node === undefined ? undefined : centers.get(award.node);
    const kubelet = award.node === undefined ? undefined : kubeletOf.get(award.node);
    if (!award.node || !center || !kubelet) continue;
    const taken = placedOn.get(award.node) ?? [];
    placedOn.set(award.node, taken);
    const position = markerSpot(
      center,
      kubelet,
      layout.pods.filter((pod) => pod.node === award.node),
      taken,
    );
    taken.push(position);
    layout.markers.push({ kind: 'achievement', id: award.id, position, node: award.node });
    layout.labels.push({
      id: `achievement/${award.id}`,
      text: award.id,
      anchor: vec(position[0], 1.6, position[2]),
      priority: 3,
    });
  }

  return layout;
}

/**
 * The layout with the game's clones (stage-6 #249): each on its node's slot (`cloneSlots`), after its
 * pod and the clones before it, with its pod's size and looks and a label like its pod's. One waiting for
 * room stands with the `unscheduled` pods instead, Pending (#280); that's how many there are in all. The
 * 3D scene draws from it; the static layout never changes, so no pod moves.
 */
export function withClones(layout: SceneLayout, places: ClonePlaces, unscheduled = 0): SceneLayout {
  if (places.size === 0) return layout;
  const labels = layout.labels.filter(({ id }) => unscheduled === 0 || id !== 'unscheduled');
  const pods = layout.pods.flatMap((pod) => [
    pod,
    ...[...places]
      .filter(([, place]) => place.cloneOf === pod.slug)
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .flatMap(([slug, { node, slot }]) => {
        const spots =
          node === undefined ? layout.waiting : layout.nodes.find((each) => each.name === node)?.slots;
        const position = spots?.[slot];
        if (!position) return [];
        labels.push(podLabel(slug, position, pod.size));
        const clone = { ...pod, slug, cloneOf: pod.slug, position };
        return [node === undefined ? { ...clone, node, phase: 'Pending' as const } : clone];
      }),
  ]);
  if (unscheduled > 0) labels.push(rowLabel(layout, unscheduled));
  return { ...layout, pods, labels };
}

/**
 * A point on a raised curve from `from` to `to` (packet paths), at `t` from 0 to 1: the concept's
 * quadratic Bezier, higher for longer spans.
 */
export function arcAt(from: Vec3, to: Vec3, t: number): Vec3 {
  if (t <= 0) return from;
  if (t >= 1) return to;
  const span = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
  const control: Vec3 = [
    (from[0] + to[0]) / 2,
    (from[1] + to[1]) / 2 + 2 + span * 0.12,
    (from[2] + to[2]) / 2,
  ];
  const a = (1 - t) ** 2;
  const b = 2 * (1 - t) * t;
  const c = t ** 2;
  return vec(
    a * from[0] + b * control[0] + c * to[0],
    a * from[1] + b * control[1] + c * to[1],
    a * from[2] + b * control[2] + c * to[2],
  );
}
