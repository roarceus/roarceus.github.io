import type { LabelItem } from './labels';
import type { Vec3 } from './layout';
import type { SceneObject } from './objects';

/**
 * The inside of a pod's container (stage-8 #311, inventory §5): what sits where, what it says, and what a click
 * runs. The 3D room builds from it, and the 2D map's room (`ClusterMap.astro`) draws it as the 3D camera sees it, so
 * both run the same commands at the same places.
 */

export type Part = 'container' | 'configmap' | 'secret' | 'service' | 'events';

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

/** Half the inside's width, its height, and where the door is. */
export const ROOM = { side: 6.5, height: 7, door: -6.5 };
/** What has to fit across the screen, to each side of the middle: the board and the barrel, this far forward. */
export const ROOM_FIT = { side: 5.6, front: 3.4 };

/** In to the pod, then back from inside its container until the objects fit: the concept's angle, a tenth further out. */
export const ROOM_VIEW = {
  approach: { distance: 7.2, ms: 700 },
  from: [0, 3, 7] as Vec3,
  to: [0, 6.6, 11.56] as Vec3,
  target: [0, 2.7, -1] as Vec3,
  ms: 1100,
};

/** Labels sit this far over the middle of their objects, or this far in front of them. */
const OVER: Record<Part, number> = { container: 1.9, configmap: 2.6, secret: 2, service: 2.1, events: 1.8 };
const IN_FRONT = 1.4;

const r2 = (n: number) => Math.round(n * 100) / 100;

export function roomParts(slug: string): RoomPart[] {
  return [
    {
      part: 'container',
      at: [0, 1.4, 0],
      command: `kubectl describe pod ${slug}`,
      label: 'container: main',
      tone: 'component',
      name: 'container/main',
      title: 'container main',
    },
    {
      part: 'configmap',
      at: [-4.3, 1.6, -2],
      command: `kubectl get configmap ${slug}-config -o yaml`,
      label: `ConfigMap ${slug}-config`,
      tone: 'cfg',
      name: `configmap/${slug}-config`,
      title: `ConfigMap ${slug}-config`,
    },
    {
      part: 'secret',
      at: [4.2, 1.15, -3.4],
      command: `kubectl get secret ${slug}-story -o yaml`,
      label: `Secret ${slug}-story`,
      tone: 'sec',
      name: `secret/${slug}-story`,
      title: `Secret ${slug}-story`,
    },
    {
      part: 'service',
      at: [0, 4.4, -6],
      command: `kubectl describe svc ${slug}`,
      label: `Service ${slug}`,
      tone: 'svc',
      name: `svc/${slug}`,
      title: `Service ${slug}`,
    },
    {
      part: 'events',
      at: [4.4, 0.8, 2.4],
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
      parts.map(({ part, at: [x, y, z] }) => {
        const over: Vec3 = [x, r2(y + OVER[part]), z];
        // When that's crowded: outward, on the floor in front, or (past a narrow screen's edge) half way to the app
        // box. The life ring's goes in the ring; the app box's stays.
        const others: Partial<Record<Part, Vec3[]>> = { container: [], service: [[x, r2(y - 0.4), z]] };
        return [
          `room:${part}`,
          [
            over,
            ...(others[part] ?? [
              [r2(x * 1.3), r2(over[1] - 0.3), z],
              [x, 0, r2(z + IN_FRONT)],
              [x / 2, over[1], z / 2],
            ]),
          ],
        ];
      }),
    ),
  };
}

/** A link's curve (start, control, end): from just over a resource, up half way, to the top of the app box. */
export function linkCurve([x, y, z]: Vec3): [Vec3, Vec3, Vec3] {
  return [
    [x, r2(y + 0.6), z],
    [x / 2, 3.6, z / 2],
    [0, 2, 0],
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
