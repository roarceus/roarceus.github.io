import { Mesh, Raycaster, Vector2 } from 'three';

import type { SceneObjects } from './build';
import type { Camera, Object3D } from 'three';

/**
 * Picking (design doc stage-4 §6): a pointer up close to its pointer down is a click, and the object
 * under it is reported by key (`kind:id`, as on the map). A longer move is a camera drag and picks
 * nothing. The caller turns a key into a command; this module never touches the stores.
 */

/** How far a pointer may move between down and up and still count as a click, in CSS pixels. */
const CLICK_SLOP = 5;

/** What picking needs from the canvas: events, its box, and its cursor. */
export interface PickSurface extends EventTarget {
  getBoundingClientRect: () => Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
  style: { cursor: string };
}

interface Point {
  x: number;
  y: number;
}

interface Handlers {
  /**
   * A click: the object's key, or undefined for empty ground, where it was in the page, and when it happened
   * (the event's time: a page busy drawing handles a second click late, and it must still count as a double),
   * and the browser's own count of clicks there (WebKit's; Chromium says 0, and the time decides).
   */
  onPick: (key: string | undefined, at: Point, when: number, count: number) => void;
  /** The object under the pointer changed. */
  onHover: (key: string | undefined) => void;
}

type Pickable = Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'>;

/** Every pickable root with its key. */
export function pickable(objects: Pickable): Map<Object3D, string> {
  const keys = new Map<Object3D, string>();
  for (const [name, group] of objects.nodes) keys.set(group, `node:${name}`);
  for (const [name, mesh] of objects.components) keys.set(mesh, `component:${name}`);
  for (const [slug, mesh] of objects.pods) keys.set(mesh, `pod:${slug}`);
  for (const [key, mesh] of objects.markers) keys.set(mesh, key);
  return keys;
}

interface PointerLike {
  clientX: number;
  clientY: number;
  button?: number;
  pointerId: number;
  timeStamp?: number;
  detail?: number;
}

/** The key of the pickable root `object` is part of. */
function keyOf(keys: ReadonlyMap<Object3D, string>, object: Object3D): string | undefined {
  for (let at: Object3D | null = object; at; at = at.parent) {
    const key = keys.get(at);
    if (key !== undefined) return key;
  }
  return undefined;
}

/** Starts picking on `surface`; returns a function that stops it. */
export function startPicking(
  surface: PickSurface,
  camera: Camera,
  /** The pickable roots that show now, with their keys: the cluster's, or inside a pod the room's. */
  targets: () => ReadonlyMap<Object3D, string>,
  { onPick, onHover }: Handlers,
): () => void {
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  /** The pointers down now, by id: more than one is a gesture. */
  const active = new Set<number>();
  let down: { id: number; x: number; y: number } | undefined;
  let hovered: string | undefined;
  let cached: { keys: ReadonlyMap<Object3D, string> | undefined; roots: Object3D[] } = {
    keys: undefined,
    roots: [],
  };

  const keyAt = ({ clientX, clientY }: PointerLike): string | undefined => {
    const box = surface.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return undefined;
    ndc.set(((clientX - box.left) / box.width) * 2 - 1, -((clientY - box.top) / box.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // Meshes only: edges and lines have a wide hit threshold and would steal picks from what's behind.
    const keys = targets();
    // Built again only when the set changes (into or out of a room), not on every move.
    if (keys !== cached.keys) cached = { keys, roots: [...keys.keys()] };
    const hits = raycaster
      .intersectObjects(cached.roots, true)
      .filter(({ object }) => object instanceof Mesh)
      .flatMap(({ object }) => {
        const key = keyOf(keys, object);
        // A pod the crane took away is still in the scene, hidden, until it's back (#308).
        return key === undefined || (key.startsWith('pod:') && !object.visible) ? [] : key;
      });
    // An island's crane, trees, and hut are thin: what shows behind them is what the visitor meant (#307).
    return hits.find((key) => !key.startsWith('node:')) ?? hits[0];
  };

  const hover = (key: string | undefined) => {
    surface.style.cursor = key === undefined ? '' : 'pointer';
    if (key === hovered) return;
    hovered = key;
    onHover(key);
  };

  const onDown = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    active.add(pointer.pointerId);
    // A second finger makes it a gesture (pinch, two-finger pan): no finger of it picks.
    const single = active.size === 1 && pointer.button === 0;
    down = single ? { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY } : undefined;
  };
  const onUp = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    active.delete(pointer.pointerId);
    const start = down;
    if (start?.id !== pointer.pointerId) return;
    down = undefined;
    if (pointer.button !== 0) return;
    if (Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y) > CLICK_SLOP) return;
    onPick(
      keyAt(pointer),
      { x: pointer.clientX, y: pointer.clientY },
      pointer.timeStamp ?? performance.now(),
      pointer.detail ?? 0,
    );
  };
  const onMove = (event: Event) => {
    hover(keyAt(event as unknown as PointerLike));
  };
  const onCancel = (event: Event) => {
    active.delete((event as unknown as PointerLike).pointerId);
    down = undefined;
  };
  const onLeave = () => {
    down = undefined;
    hover(undefined);
  };

  // A pick can open the phone's details window under the finger. Without this, the click a browser sends
  // after the tap lands on that window, and pressed its Close button or a link (#266).
  const cancelClick = (event: Event) => {
    event.preventDefault();
    // That also stops a tap from taking focus from the prompt, which closes a tablet's keyboard.
    if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  };

  surface.addEventListener('pointerdown', onDown);
  surface.addEventListener('pointerup', onUp);
  surface.addEventListener('pointermove', onMove);
  surface.addEventListener('pointerleave', onLeave);
  surface.addEventListener('pointercancel', onCancel);
  surface.addEventListener('touchend', cancelClick);
  return () => {
    surface.removeEventListener('touchend', cancelClick);
    surface.removeEventListener('pointercancel', onCancel);
    surface.removeEventListener('pointerdown', onDown);
    surface.removeEventListener('pointerup', onUp);
    surface.removeEventListener('pointermove', onMove);
    surface.removeEventListener('pointerleave', onLeave);
    surface.style.cursor = '';
  };
}

/** The concept's double click: a second click this soon after the first, and about where it was. */
const DOUBLE_MS = 350;

/**
 * Says which object each click double-clicks, if any: the first click's, so a camera that glided after it
 * (the first click selects) still steps into what was clicked. A third click starts over.
 */
export function doubleClicks(): (
  key: string | undefined,
  now: number,
  at: Point,
  count?: number,
) => string | undefined {
  let last: { key: string | undefined; now: number; at: Point } | undefined;
  return (key, now, at, count = 0) => {
    const first = last;
    // The browser's own count, where it gives one, knows the visitor's double-click speed; else the time decides.
    const soon = count > 0 ? count === 2 : now - (first?.now ?? -Infinity) < DOUBLE_MS;
    const double =
      first?.key !== undefined && soon && Math.hypot(at.x - first.at.x, at.y - first.at.y) <= CLICK_SLOP;
    last = double ? undefined : { key, now, at };
    return double ? first.key : undefined;
  };
}
