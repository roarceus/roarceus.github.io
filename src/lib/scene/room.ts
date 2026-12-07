import type { LabelItem } from './labels';
import type { Vec3 } from './layout';
import type { SceneObject } from './objects';

/**
 * The pod interior's room (concept L395, inventory §5): what sits where, what it says, and what a click
 * runs. The 3D room builds from it and the 2D map's room (`ClusterMap.astro`) takes its spots from it, so
 * both run the same commands at the same places.
 */

type Part = 'container' | 'configmap' | 'secret' | 'service' | 'events';

interface RoomPart {
  part: Part;
  /** The middle of the object, in the room (the floor is y = 0). */
  at: Vec3;
  /** The command a click, a tap, or Enter runs. */
  command: string;
  /** The concept's tag over it. */
  label: string;
  tone: Extract<LabelItem['tone'], 'component' | 'cfg' | 'sec' | 'svc' | 'evt'>;
  /** The keyboard list's text, kubectl-like. */
  name: string;
  /** Its accessible name, as the 2D tile's. */
  title: string;
}

/** The hex floor's radius and the walls' height. */
export const ROOM = { radius: 8, wall: 6, container: 2.6 };

/** The concept's glides: in to the pod, then back from the container until the room shows. */
export const ROOM_VIEW = {
  approach: { distance: 3.2, ms: 700 },
  from: [0, 3, 4] as Vec3,
  to: [0, 10, 15] as Vec3,
  target: [0, 1.3, 0] as Vec3,
  ms: 1100,
};

/** Labels sit this far over their objects, or this far in front of them. */
const OVER = 1.5;
const IN_FRONT = 1.4;

export function roomParts(slug: string): RoomPart[] {
  return [
    {
      part: 'container',
      at: [0, ROOM.container / 2, 0],
      command: `kubectl describe pod ${slug}`,
      label: 'container: main',
      tone: 'component',
      name: 'container/main',
      title: 'container main',
    },
    {
      part: 'configmap',
      at: [-4.6, 0.4, -1.6],
      command: `kubectl get configmap ${slug}-config -o yaml`,
      label: `ConfigMap ${slug}-config`,
      tone: 'cfg',
      name: `configmap/${slug}-config`,
      title: `ConfigMap ${slug}-config`,
    },
    {
      part: 'secret',
      at: [4.4, 0.9, -1.8],
      command: `kubectl get secret ${slug}-story -o yaml`,
      label: `Secret ${slug}-story`,
      tone: 'sec',
      name: `secret/${slug}-story`,
      title: `Secret ${slug}-story`,
    },
    {
      part: 'service',
      at: [3.4, 1.1, 3.6],
      command: `kubectl describe svc ${slug}`,
      label: `Service ${slug}`,
      tone: 'svc',
      name: `svc/${slug}`,
      title: `Service ${slug}`,
    },
    {
      part: 'events',
      at: [-3.6, 0.5, 3.6],
      command: `kubectl get events --for pod/${slug}`,
      label: 'Events',
      tone: 'evt',
      name: 'events',
      title: `Events for pod/${slug}`,
    },
  ];
}

/** The keyboard list's objects inside a pod, keyed `room:<part>`. */
export function roomObjects(slug: string): SceneObject[] {
  return roomParts(slug).map(({ part, command, name, title }) => ({
    key: `room:${part}`,
    command,
    label: title,
    name,
    // The events' name is short; the rest of its title says whose.
    detail: part === 'events' ? `for pod/${slug}` : undefined,
  }));
}

/**
 * The room's labels (all always shown) and where each goes. A phone has no room for the pod's name in
 * each tag; the details window shows it.
 */
export function roomLabels(
  slug: string,
  { phone = false } = {},
): { items: LabelItem[]; spots: Map<string, Vec3[]> } {
  const parts = roomParts(slug);
  return {
    items: parts.map(({ part, label, tone }) => ({
      key: `room:${part}`,
      text: phone && part !== 'container' ? (label.split(' ')[0] ?? label) : label,
      tone,
      rank: 1,
      phase: undefined,
    })),
    spots: new Map(
      parts.map(({ part, at: [x, y, z] }) => [
        `room:${part}`,
        // The container's tag sits just over its top; the others over their middles, or when that's
        // crowded, on the floor in front, or (past a narrow screen's edge) half way to the container.
        part === 'container'
          ? [[x, ROOM.container + 0.7, z]]
          : [
              [x, y + OVER, z],
              [x, 0, Math.round((z + IN_FRONT) * 100) / 100],
              [x / 2, y + OVER, z / 2],
            ],
      ]),
    ),
  };
}

/** A link's curve (start, control, end): from just over a resource, up half way, to the container. */
export function linkCurve([x, y, z]: Vec3): [Vec3, Vec3, Vec3] {
  return [
    [x, Math.round((y + 0.3) * 100) / 100, z],
    [x / 2, 2.6, z / 2],
    [0, ROOM.container / 2, 0],
  ];
}

/** The point `t` (0 to 1) along a resource's link: a quadratic Bezier, as the concept's curve. */
export function linkAt(at: Vec3, t: number): Vec3 {
  const [[x0, y0, z0], [x1, y1, z1], [x2, y2, z2]] = linkCurve(at);
  const a = (1 - t) ** 2;
  const b = 2 * (1 - t) * t;
  const c = t ** 2;
  return [a * x0 + b * x1 + c * x2, a * y0 + b * y1 + c * y2, a * z0 + b * z1 + c * z2];
}
