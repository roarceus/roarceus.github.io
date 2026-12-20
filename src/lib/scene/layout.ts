import { COMPONENTS } from '@/lib/commands/kube-system';
import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { GROUND_PLACES, NODE_PODS, placeUnder, WAITING_SHOWN, waitingText, type ClonePlaces } from './clones';
import {
  BARGE,
  CRANE,
  DECK,
  HUT,
  ISLAND,
  LIGHT,
  LIGHTHOUSE,
  PLACES,
  POD,
  REACH,
  type Arrangement,
  type Place,
} from './places';

export type { Arrangement } from './places';

/**
 * Where everything in the cluster sits (design doc stage-4 §5): pure math shared by the 2D map and the 3D
 * scene, so both show the same arrangement. Units are scene units on the ground plane (x, z) with y up;
 * the 2D map draws x and z from above. The places and units are the harbor concept's (`places.ts`).
 */

export type Vec3 = readonly [number, number, number];
type Shape = 'prism' | 'cylinder' | 'octahedron' | 'torus';

export interface SceneLayout {
  nodes: {
    name: string;
    position: Vec3;
    radius: number;
    cordoned: boolean;
    /** Its light: on the hut beside the pier, or on a past island's post. */
    kubelet: Vec3;
    /** Pod centers for `max(12, count)` pods: its own pods on the first ones, clones on the rest. */
    slots: Vec3[];
    /** How many of them are on the ground; the rest stand on those (`placeUnder`). */
    ground: number;
    /** The middle of its pier, which points at `angle`; a past island has neither pier nor barge. */
    pier: { angle: number; at: Vec3; length: number } | undefined;
    /** Where its replicas wait for room (#280). */
    barge:
      | { angle: number; at: Vec3; slots: Vec3[]; /** The hook gets to all of its deck. */ inReach: boolean }
      | undefined;
    /** Its mast, on the outer side, and where the parked jib points: over the yard. A past island has none. */
    crane: { at: Vec3; angle: number } | undefined;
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
    /** How far it's turned around y, on a barge. */
    turn?: number;
  }[];
  /** Projects with no node (none today) stand on a raft behind the lighthouse. */
  raft: Vec3;
  waiting: Vec3[];
  /** Where the visitor's ship lies, and where it moors at each island. */
  ship: Vec3;
  docks: Record<string, Vec3>;
  /** `node` is where an achievement was earned; certificates sit on the control plane. */
  markers: { kind: 'certificate' | 'achievement'; id: string; position: Vec3; node: string | undefined }[];
  /** Priority: 0 selection (set at runtime), 1 nodes, 2 pods, 3 components and markers. */
  labels: { id: string; text: string; anchor: Vec3; priority: 0 | 1 | 2 | 3 }[];
}

/** `CKA in-progress`: the short name in the certificate's title, else its id. */
const certText = ({ id, name, status }: ClusterSnapshot['certifications'][number]) =>
  `${/\((\w+)\)/.exec(name)?.[1] ?? id} ${status}`;

/** The least clear water between two things in the harbor. */
const CLEAR = 0.5;
/** More between neighbors on the rings, and room there for the raft and the ship around the lighthouse. */
const RING = { gap: 4, inner: 26, ship: 17.5 };
/** The rings: the most recent node to the right and behind, past eras to the left. */
const FIRST_ANGLE = -50;
const CORDONED_ANGLE = -165;

/** The first concept's shapes and their spots, scaled up to the harbor until Tasks 5 to 7 replace them. */
const OLD = LIGHTHOUSE.radius / 4.8;
/** The back left corner, where no component hides it from the home view. */
const CONTROL_PLANE_KUBELET = [-3.5 * OLD, -2 * OLD] as const;
/** The components on the control plane: [x, z] from its middle, height over the deck, shape. */
const COMPONENT_SPOTS: Record<string, { at: readonly [number, number]; y: number; shape: Shape }> = {
  'kube-apiserver': { at: [0, 0], y: 1.2 * OLD, shape: 'prism' },
  etcd: { at: [-2.4 * OLD, -1.3 * OLD], y: 0.65 * OLD, shape: 'cylinder' },
  'kube-scheduler': { at: [2.4 * OLD, -1.3 * OLD], y: 0.95 * OLD, shape: 'octahedron' },
  'kube-controller-manager': { at: [0, 2.5 * OLD], y: 0.65 * OLD, shape: 'torus' },
};
/** Names lie in the water in front of their island, past the shallows or the buoys, as shares of its radius. */
const NAME_Y = 0;
const NAME_OUT = { live: 1.62, past: 2.05 };
/** The control plane has no shore until Task 7. */
const NAME_GAP = 2;
const COMPONENT_ORDER = ['kube-apiserver', 'etcd', 'kube-scheduler', 'kube-controller-manager'];

const round = (n: number): number => Math.round(n * 100) / 100 + 0;
const vec = (x: number, y: number, z: number): Vec3 => [round(x), round(y), round(z)];
const rad = (degrees: number) => (degrees * Math.PI) / 180;

/**
 * Places on a hex lattice around the middle: the seven nearest from back to front, left before right (the
 * concept's order), then the next nearest ones.
 */
function groundSlots(count: number): [number, number][] {
  const points: { x: number; z: number; d: number }[] = [];
  // Enough rings that the nearest `count` points are all in the lattice.
  const rings = Math.ceil(1.2 * Math.sqrt(count)) + 2;
  for (let i = -rings; i <= rings; i++) {
    for (let j = -rings; j <= rings; j++) {
      const x = (i + j / 2) * POD.across;
      const z = j * POD.deep;
      const d = round(Math.hypot(x, z));
      // The six around the middle count as equally near.
      points.push({ x, z, d: d > 0 && d <= POD.across ? POD.across : d });
    }
  }
  return points
    .sort((p, q) => p.d - q.d || p.z - q.z || p.x - q.x)
    .slice(0, count)
    .map(({ x, z }) => [x, z]);
}

/** An achievement cone's radius in the scene, the kubelet's, the crane mast's, and the gap between them (#187). */
const MARKER_RADIUS = 0.72;
const KUBELET_RADIUS = 0.8;
const MAST_RADIUS = 0.7;
/** The heights of their middles. */
const MARKER_Y = DECK + 0.9;
const KUBELET_Y = DECK + 0.55;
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
 * kubelet outward, at least a marker width from the kubelet, the crane, every ground place, and the markers
 * already there;
 * if none is, the roomiest one.
 */
function markerSpot(
  { position, radius, crane, kubelet, slots, ground }: SceneLayout['nodes'][number],
  taken: Vec3[],
): Vec3 {
  const center = { x: position[0], z: position[2] };
  // Half a pod's diagonal: its middle is half its size over the deck.
  const pod = ((slots[0]?.[1] ?? DECK) - DECK) * Math.SQRT2;
  // The flat edges' inscribed circle, less the cone's radius and a sliver, so the cone stays on the deck.
  const reach = radius * Math.cos(Math.PI / 6) - MARKER_RADIUS - 0.18;
  const start = kubelet[0] < center.x ? RIGHT : LEFT;
  const room = (x: number, z: number): number =>
    Math.min(
      Math.hypot(x - kubelet[0], z - kubelet[2]) - MARKER_RADIUS - KUBELET_RADIUS,
      crane ? Math.hypot(x - crane.at[0], z - crane.at[2]) - MARKER_RADIUS - MAST_RADIUS : Infinity,
      ...slots.slice(0, ground).map((spot) => Math.hypot(x - spot[0], z - spot[2]) - MARKER_RADIUS - pod),
      ...taken.map((spot) => Math.hypot(x - spot[0], z - spot[2]) - 2 * MARKER_RADIUS),
    );
  let best: { x: number; z: number; room: number } | undefined;
  for (let i = 0; i < MARKER_STEPS; i++) {
    const turn = Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1) * ((2 * Math.PI) / MARKER_STEPS);
    const x = center.x + Math.cos(start + turn) * reach;
    const z = center.z + Math.sin(start + turn) * reach;
    const spot = { x, z, room: room(x, z) };
    if (spot.room >= MARKER_GAP) return vec(x, MARKER_Y, z);
    if (!best || spot.room > best.room) best = spot;
  }
  return vec(best?.x ?? center.x, MARKER_Y, best?.z ?? center.z);
}

/**
 * An island of at least `base` in radius that fits `count` pods of its own on the ground, and its places:
 * the ones on the ground, then enough on a second level for `NODE_PODS`. A bigger `base` draws everything
 * on it bigger, as the concept does.
 */
function island(count: number, base: number) {
  const scale = base / ISLAND;
  const size = POD.size * scale;
  const ground = Math.max(GROUND_PLACES, count);
  const spots = groundSlots(ground);
  const slots = Array.from({ length: Math.max(NODE_PODS, count) }, (_, slot): Vec3 => {
    const under = placeUnder(slot, ground);
    const [x, z] = spots[under ?? slot] ?? [0, 0];
    return [x * scale, DECK + size / 2 + (under === undefined ? 0 : size), z * scale];
  });
  const reach = Math.max(...spots.map(([x, z]) => Math.hypot(x, z) * scale)) + size * 0.75;
  return { size, slots, ground, radius: round(Math.max(base, reach / Math.cos(Math.PI / 6) + 0.9)) };
}

/** Angles (degrees) for platforms of `radii` on a ring of `ring`, `step` at least what keeps them apart. */
function spread(radii: number[], ring: number, start: number, centered: boolean): number[] {
  const steps = radii.slice(1).map((r, i) => {
    const chord = (radii[i] ?? 0) + r + RING.gap;
    return (2 * Math.asin(Math.min(1, chord / (2 * ring))) * 180) / Math.PI;
  });
  const even = radii.length > 0 ? 360 / radii.length : 0;
  const angles = [start];
  for (const step of steps) angles.push((angles.at(-1) ?? start) + (centered ? step : Math.max(step, even)));
  if (!centered) return angles;
  const shift = ((angles.at(-1) ?? start) - start) / 2;
  return angles.map((angle) => angle - shift);
}

/** The ring radius, at least `inner`, at which neighbors of these radii don't touch around a full turn. */
function ringFor(radii: number[], inner: number): number {
  const widest = Math.max(0, ...radii);
  const around = radii.reduce((sum, r) => sum + 2 * r + RING.gap, 0) / (2 * Math.PI);
  const n = radii.length;
  const pair = n > 1 ? (2 * widest + RING.gap) / (2 * Math.sin(Math.PI / n)) : 0;
  return Math.max(inner, around, pair);
}

type Spot = readonly [number, number];
interface Placed extends ReturnType<typeof island> {
  node: ClusterSnapshot['nodes'][number];
  at: Spot;
  pier: number | undefined;
  barge: number | undefined;
}
interface Harbor {
  controlPlane: Spot;
  ship: Spot;
  raft: Spot;
  /** How far past the rim the barges lie. */
  bargeOut: number | undefined;
  islands: Placed[];
}

/** `distance` away from a spot at an angle, as three.js turns things around y. */
const toward = ([x, z]: Spot, angle: number, distance: number): Spot => [
  x + Math.sin(angle) * distance,
  z + Math.cos(angle) * distance,
];
const facing = ([x, z]: Spot, [tx, tz]: Spot): number => Math.atan2(tx - x, tz - z);
/** Where the ship moors: past the pier, or on the side that faces the lighthouse. */
const dockOf = ({ at, radius, pier }: Placed, lighthouse: Spot): Spot =>
  pier === undefined
    ? toward(at, facing(at, lighthouse), REACH.pastDock(radius))
    : toward(at, pier, REACH.dock(radius));

type Disc = readonly [x: number, z: number, radius: number];
const SHIP = 2.5;
const discGap = (a: Disc, b: Disc) => Math.hypot(a[0] - b[0], a[1] - b[1]) - a[2] - b[2];
/** A barge (or the raft) as three discs that cover it. */
const bargeDiscs = (at: Spot, angle: number): Disc[] =>
  [-5.5, 0, 5.5].map((along) => [...toward(at, angle + Math.PI / 2, along), 4.4]);
/** Clear water between a barge and a disc. */
function bargeGap([bx, bz]: Spot, angle: number, [x, z, radius]: Disc): number {
  const [dx, dz] = [x - bx, z - bz];
  const across = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle)) - BARGE.width / 2;
  const deep = Math.abs(dx * Math.sin(angle) + dz * Math.cos(angle)) - BARGE.depth / 2;
  return Math.hypot(Math.max(0, across), Math.max(0, deep)) - radius;
}

/** How many angles around its island a barge tries. */
const BARGE_TURNS = 64;

/**
 * The harbor with every barge in open water, or undefined when islands or docks touch, or a barge has
 * nowhere to go. A barge keeps its place's angle unless its own island or a neighbor grew into it.
 */
function moored(harbor: Harbor): Harbor | undefined {
  const { controlPlane, raft, bargeOut, islands } = harbor;
  const land: Disc[] = [
    [...controlPlane, LIGHTHOUSE.shore],
    ...islands.map(({ at, radius }): Disc => [...at, REACH.shore(radius)]),
  ];
  const docks = islands.map((each): Disc => [...dockOf(each, controlPlane), SHIP]);
  const apart =
    land.every((a, i) => land.slice(i + 1).every((b) => discGap(a, b) >= CLEAR)) &&
    docks.every((dock) => land.every((shore) => discGap(dock, shore) >= CLEAR));
  if (!apart) return undefined;

  const piers = islands.map(({ at, radius, pier }) =>
    pier === undefined
      ? []
      : [0.15, 0.5, 0.85].map((along): Disc => {
          const [from, to] = [REACH.pierFrom(radius), REACH.pierTo(radius)];
          return [...toward(at, pier, from + (to - from) * along), 1.5];
        }),
  );
  // Where a pier grew into the ship's place, the ship lies at that pier's dock.
  const reached = piers.findIndex((pier) =>
    pier.some((disc) => discGap(disc, [...harbor.ship, SHIP]) < CLEAR),
  );
  const at = docks[reached];
  const ship: Spot = at ? [at[0], at[1]] : harbor.ship;
  const taken: Disc[] = [...land, ...docks, ...piers.flat(), [...ship, SHIP], ...bargeDiscs(raft, 0)];
  const angles = new Map<string, number>();
  // The islands that grew look for a spot last.
  for (const { node, at, radius, barge } of [...islands].sort((a, b) => a.radius - b.radius)) {
    if (barge === undefined) continue;
    const spot = (angle: number) => toward(at, angle, REACH.barge(radius, bargeOut));
    const angle = Array.from(
      { length: BARGE_TURNS },
      (_, i) => barge + (Math.ceil(i / 2) * (i % 2 === 0 ? -1 : 1) * 2 * Math.PI) / BARGE_TURNS,
    ).find((turned) => taken.every((disc) => bargeGap(spot(turned), turned, disc) >= CLEAR));
    if (angle === undefined) return undefined;
    angles.set(node.name, angle);
    taken.push(...bargeDiscs(spot(angle), angle));
  }
  return {
    ...harbor,
    ship,
    islands: islands.map((each) => ({ ...each, barge: angles.get(each.node.name) })),
  };
}

/** The nodes on the arrangement's places; undefined when there are too many, or two things would touch. */
function onPlaces(nodes: ClusterSnapshot['nodes'], arrangement: Arrangement): Harbor | undefined {
  const { live, personal, past, controlPlane, ship, raft, bargeOut } = PLACES[arrangement];
  const free = { live: [...live], personal: [...personal], past: [...past] };
  const islands: Placed[] = [];
  for (const node of nodes) {
    const kind = node.cordoned ? 'past' : node.role === 'personal' ? 'personal' : 'live';
    const place: Place | undefined = free[kind].shift();
    if (!place) return undefined;
    const { at, pier, barge } = place;
    islands.push({ ...island(node.pods.length, place.radius), node, at, pier, barge });
  }
  return moored({ controlPlane, ship, raft, bargeOut, islands });
}

/**
 * Any number of nodes of any size around the lighthouse: live ones ringed by recency, with their piers
 * toward it and their barges outside, past eras further out.
 */
function onRings(nodes: ClusterSnapshot['nodes'], arrangement: Arrangement): Harbor {
  const { controlPlane } = PLACES[arrangement];
  const plates = nodes.map((node) => ({ ...island(node.pods.length, ISLAND), node }));
  const live = plates.filter((plate) => !plate.node.cordoned);
  const past = plates.filter((plate) => plate.node.cordoned);
  const shores = (list: typeof plates) => list.map((plate) => REACH.shore(plate.radius));
  const widest = (list: typeof plates) => Math.max(0, ...list.map((plate) => plate.radius));

  const liveRing = ringFor(shores(live), RING.inner + REACH.dock(widest(live)));
  const outside = liveRing + REACH.barge(widest(live)) + BARGE.depth;
  const pastRing = ringFor(shores(past), outside + REACH.pastDock(widest(past)) + SHIP + RING.gap);
  const liveAngles = spread(shores(live), liveRing, FIRST_ANGLE, false);
  const pastAngles = spread(shores(past), pastRing, CORDONED_ANGLE, true);
  const around = (plate: (typeof plates)[number], ring: number, degrees = 0): Placed => {
    const at: Spot = [
      controlPlane[0] + Math.cos(rad(degrees)) * ring,
      controlPlane[1] + Math.sin(rad(degrees)) * ring,
    ];
    const inward = plate.node.cordoned ? undefined : facing(at, controlPlane);
    return { ...plate, at, pier: inward, barge: inward === undefined ? undefined : inward + Math.PI };
  };
  return {
    controlPlane,
    ship: toward(controlPlane, 0, RING.ship),
    raft: toward(controlPlane, Math.PI, RING.ship + CLEAR),
    bargeOut: undefined,
    islands: [
      ...live.map((plate, i) => around(plate, liveRing, liveAngles[i])),
      ...past.map((plate, i) => around(plate, pastRing, pastAngles[i])),
    ],
  };
}

/** Where things stand on a barge at `at`: two rows of four, turned with it. */
const deckSlots = (at: Spot, angle: number): Vec3[] =>
  Array.from({ length: WAITING_SHOWN }, (_, i) => {
    const along = toward(at, angle + Math.PI / 2, ((i % 4) - 1.5) * BARGE.across);
    const [x, z] = toward(along, angle, (i < 4 ? -0.5 : 0.5) * BARGE.deep);
    return vec(x, BARGE.deck + POD.size / 2, z);
  });

/** A pod's name, floating over it. */
const podLabel = (slug: string, [x, y, z]: Vec3, size: number): SceneLayout['labels'][number] => ({
  id: `pod/${slug}`,
  text: slug,
  anchor: vec(x, y + size, z),
  priority: 2,
});

/** The name over a barge (or the raft) where `count` pods wait. */
const waitingLabel = (id: string, [x, , z]: Vec3, count: number): SceneLayout['labels'][number] => ({
  id,
  text: waitingText(count),
  anchor: vec(x, BARGE.deck + POD.size * 2, z),
  priority: 1,
});

export function sceneLayout(snapshot: ClusterSnapshot, arrangement: Arrangement = 'wide'): SceneLayout {
  const harbor = onPlaces(snapshot.nodes, arrangement) ?? onRings(snapshot.nodes, arrangement);
  const [cx, cz] = harbor.controlPlane;

  const layout: SceneLayout = {
    nodes: [],
    controlPlane: {
      position: vec(cx, 0, cz),
      radius: LIGHTHOUSE.radius,
      kubelet: vec(cx + CONTROL_PLANE_KUBELET[0], KUBELET_Y, cz + CONTROL_PLANE_KUBELET[1]),
      components: [],
    },
    pods: [],
    raft: vec(harbor.raft[0], 0, harbor.raft[1]),
    waiting: deckSlots(harbor.raft, 0),
    ship: vec(harbor.ship[0], 0, harbor.ship[1]),
    docks: Object.fromEntries(
      harbor.islands.map((each) => {
        const [x, z] = dockOf(each, harbor.controlPlane);
        return [each.node.name, vec(x, 0, z)];
      }),
    ),
    markers: [],
    labels: [
      {
        id: 'node/control-plane',
        text: 'control-plane',
        anchor: vec(cx, NAME_Y, cz + LIGHTHOUSE.radius + NAME_GAP),
        priority: 1,
      },
    ],
  };

  for (const { node, at, radius, size, ground, pier, barge, ...each } of harbor.islands) {
    const [x, z] = at;
    const slots = each.slots.map(([dx, y, dz]) => vec(x + dx, y, z + dz));
    // A live kubelet's hut stands beside the pier; a past one's post on the edge facing the control plane.
    const [kx, kz] =
      pier === undefined
        ? toward(at, facing(at, harbor.controlPlane), radius - 1.8)
        : toward(toward(at, pier, radius * HUT.out), pier + Math.PI / 2, HUT.aside);
    const [px, pz] = toward(at, pier ?? 0, (REACH.pierFrom(radius) + REACH.pierTo(radius)) / 2);
    const bargeAt = toward(at, barge ?? 0, REACH.barge(radius, harbor.bargeOut));
    const deck = deckSlots(bargeAt, barge ?? 0);
    // Left islands have it on the left, and right ones on the right.
    const outer = x < cx ? -1 : 1;
    const mast = vec(x + outer * CRANE.x * radius, 0, z + CRANE.z * radius);
    layout.nodes.push({
      name: node.name,
      position: vec(x, 0, z),
      radius,
      cordoned: node.cordoned,
      kubelet: vec(kx, LIGHT, kz),
      slots,
      ground,
      pier:
        pier === undefined
          ? undefined
          : { angle: pier, at: vec(px, 0, pz), length: round(REACH.pierTo(radius) - REACH.pierFrom(radius)) },
      barge:
        barge === undefined
          ? undefined
          : {
              angle: barge,
              at: vec(bargeAt[0], 0, bargeAt[1]),
              slots: deck,
              inReach: deck.every((spot) => Math.hypot(spot[0] - mast[0], spot[2] - mast[2]) <= CRANE.reach),
            },
      crane: node.cordoned ? undefined : { at: mast, angle: outer < 0 ? 0 : Math.PI },
    });
    layout.labels.push({
      id: `node/${node.name}`,
      text: node.name,
      anchor: vec(x, NAME_Y, z + radius * (node.cordoned ? NAME_OUT.past : NAME_OUT.live)),
      priority: 1,
    });
    node.pods.forEach((pod, i) => {
      const position = slots[i] ?? layout.raft;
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
    const position = vec(cx + spot.at[0], DECK + spot.y, cz + spot.at[1]);
    layout.controlPlane.components.push({ name: component.name, position, shape: spot.shape });
    layout.labels.push({
      id: `component/${component.name}`,
      text: short.replace(/^kube-/, ''),
      anchor: vec(position[0], position[1] + 1.6 * OLD, position[2]),
      priority: 3,
    });
  }

  // Projects that wait for a node; the game's replicas wait on their island's barge (`withClones`).
  layout.waiting.forEach((position, i) => {
    const pod = snapshot.unscheduled[i];
    if (!pod) return;
    layout.pods.push({
      slug: pod.slug,
      node: undefined,
      position,
      size: POD.size,
      phase: pod.phase,
      faded: false,
    });
    layout.labels.push(podLabel(pod.slug, position, POD.size));
  });
  if (snapshot.unscheduled.length > 0) {
    layout.labels.push(waitingLabel('unscheduled', layout.raft, snapshot.unscheduled.length));
  }

  // Certificates: badges along the control plane rim, front right (cert-manager style).
  snapshot.certifications.forEach((cert, i) => {
    const angle = rad(33 + i * 18);
    const position = vec(cx + Math.cos(angle) * 4 * OLD, DECK + 0.7 * OLD, cz + Math.sin(angle) * 4 * OLD);
    layout.markers.push({ kind: 'certificate', id: cert.id, position, node: undefined });
    layout.labels.push({
      id: `certificate/${cert.id}`,
      text: certText(cert),
      anchor: vec(position[0], position[1] + 0.85 * OLD, position[2]),
      priority: 3,
    });
  });

  // Achievements: small markers on the rim of the node where they were earned, at a side corner away
  // from the kubelet, each clear of the kubelet, the pods, and the markers before it (#187).
  const placedOn = new Map<string, Vec3[]>();
  for (const award of snapshot.achievements) {
    const home = layout.nodes.find((node) => node.name === award.node);
    if (!award.node || !home) continue;
    const taken = placedOn.get(award.node) ?? [];
    placedOn.set(award.node, taken);
    const position = markerSpot(home, taken);
    taken.push(position);
    layout.markers.push({ kind: 'achievement', id: award.id, position, node: award.node });
    layout.labels.push({
      id: `achievement/${award.id}`,
      text: award.id,
      anchor: vec(position[0], position[1] + 1.8, position[2]),
      priority: 3,
    });
  }

  return layout;
}

/**
 * The layout with the game's clones (stage-6 #249): each on its node's slot (`cloneSlots`), after its
 * pod and the clones before it, with its pod's size and looks and a label like its pod's. One waiting for
 * room stands on the node's barge instead, Pending with no node (#280); `waiting` says how many wait for
 * each node (`waitingOn`). The 3D scene draws from it; the static layout never changes, so no pod moves.
 */
export function withClones(
  layout: SceneLayout,
  places: ClonePlaces,
  waiting: ReadonlyMap<string, number> = new Map(),
): SceneLayout {
  if (places.size === 0) return layout;
  const labels = [...layout.labels];
  const nodes = new Map(layout.nodes.map((node) => [node.name, node]));
  const pods = layout.pods.flatMap((pod) => [
    pod,
    ...[...places]
      .filter(([, place]) => place.cloneOf === pod.slug)
      .sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true }))
      .flatMap(([slug, place]) => {
        const node = nodes.get(place.node);
        const position = (place.waiting ? node?.barge?.slots : node?.slots)?.[place.slot];
        if (!position) return [];
        labels.push(podLabel(slug, position, pod.size));
        const clone = { ...pod, slug, cloneOf: pod.slug, position };
        return place.waiting
          ? [{ ...clone, node: undefined, phase: 'Pending' as const, turn: node?.barge?.angle ?? 0 }]
          : [clone];
      }),
  ]);
  for (const [name, count] of waiting) {
    const barge = nodes.get(name)?.barge;
    if (barge) labels.push(waitingLabel(`barge/${name}`, barge.at, count));
  }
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
    (from[1] + to[1]) / 2 + 4.5 + span * 0.12,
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
