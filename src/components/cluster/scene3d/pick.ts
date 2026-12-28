import { Box3, Mesh, Raycaster, Vector2, Vector3 } from 'three';

import type { SceneObjects } from './build';
import type { BufferGeometry, Camera, Object3D } from 'three';

/**
 * Picking (design doc stage-4 §6): a pointer up close to its pointer down is a click, and the object
 * under it is reported by key (`kind:id`, as on the map). A longer move is a camera drag and picks
 * nothing. The caller turns a key into a command; this module never touches the stores.
 */

/** The concept's double click: a second click this soon after the first, and about where it was. */
const DOUBLE_MS = 350;

/** How far a pointer may move between down and up and still count as a click, in CSS pixels. */
const CLICK_SLOP = 5;
/**
 * How far off what's drawn a small thing still picks, in CSS pixels, when nothing is under the pointer (#309): with
 * it, a part or a flag a few pixels across on a phone gets a 44 pixel target, which grows and shrinks with nothing.
 * On the desk at home it covers most of the lighthouse island's ground; its name in the water selects it too.
 */
const REACH = 24;
/**
 * A flag stands in front of the parts and the islands' scenery, and is thinner than any of them: within this many
 * pixels of one, it picks over what's drawn behind it (a pod still wins, being a target of its own).
 */
const FLAG_REACH = 12;
const isFlag = (key: string) => key.startsWith('certificate:') || key.startsWith('achievement:');

/** The harbor's cursors but the plain arrow, from `lib/utils/cursor.ts` (#333); `styles/cursors.css` shows the one in `data-cursor`. */
type Cursor = 'hook' | 'cap' | 'rope' | 'spyglass';

/** What picking needs from the canvas: events, its box, and its cursor. */
export interface PickSurface extends EventTarget {
  getBoundingClientRect: () => Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>;
  dataset: { cursor?: string };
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
  /** Whether the visitor steers the ship (#329), which changes what a press does. */
  steers?: () => boolean;
}

type Pickable = Pick<SceneObjects, 'nodes' | 'components' | 'pods' | 'markers'> &
  Partial<Pick<SceneObjects, 'controlPlaneGround'>> & { ship?: Pick<SceneObjects['ship'], 'group'> };

/** Every pickable root with its key. */
export function pickable(objects: Pickable): Map<Object3D, string> {
  const keys = new Map<Object3D, string>();
  if (objects.controlPlaneGround) keys.set(objects.controlPlaneGround, 'node:control-plane');
  for (const [name, group] of objects.nodes) keys.set(group, `node:${name}`);
  for (const [name, mesh] of objects.components) keys.set(mesh, `component:${name}`);
  for (const [slug, mesh] of objects.pods) keys.set(mesh, `pod:${slug}`);
  for (const [key, mesh] of objects.markers) keys.set(mesh, key);
  // A click on the visitor's ship takes its helm (#329).
  if (objects.ship) keys.set(objects.ship.group, 'ship');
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

/** The pickable root `object` is part of, with its key. */
function rootOf(keys: ReadonlyMap<Object3D, string>, object: Object3D) {
  for (let at: Object3D | null = object; at; at = at.parent) {
    const key = keys.get(at);
    if (key !== undefined) return { root: at, key };
  }
  return undefined;
}

/** Whether `object` shows: a ray also finds what is hidden. A thing only for clicks hides its material, not itself. */
function shows(object: Object3D): boolean {
  let at: Object3D | null = object;
  while (at?.visible) at = at.parent;
  return at === null;
}

/** The lighthouse island's ground, under each of its parts and certificates: it takes their taps while it's small. */
export function homesOf(
  objects: Pick<SceneObjects, 'components' | 'markers' | 'controlPlaneGround'>,
): Map<string, Object3D> {
  const keys = [
    ...[...objects.components.keys()].map((name) => `component:${name}`),
    ...[...objects.markers.keys()].filter((key) => key.startsWith('certificate:')),
  ];
  return new Map(keys.map((key) => [key, objects.controlPlaneGround]));
}

/** The small things that pick from around them: the control plane's parts and the flags. */
export function reachable(objects: Pick<SceneObjects, 'components' | 'markers'>): Map<Object3D, string> {
  return new Map([
    ...[...objects.components].map(([name, mesh]): [Object3D, string] => [mesh, `component:${name}`]),
    ...[...objects.markers].map(([key, mesh]): [Object3D, string] => [mesh, key]),
  ]);
}

/** Where `object` is drawn, in the scene: its meshes, but not the light it gives off (the beam, a halo). */
export function targetBox(object: Object3D): Box3 {
  const box = new Box3();
  object.updateWorldMatrix(true, false);
  const add = (part: Object3D) => {
    if (part.userData.decor === true) return;
    // One mesh at a time: `expandByObject` would take in its children, the beam too.
    if (part instanceof Mesh) {
      const geometry = part.geometry as BufferGeometry;
      if (!geometry.boundingBox) geometry.computeBoundingBox();
      if (geometry.boundingBox) box.union(OWN.copy(geometry.boundingBox).applyMatrix4(part.matrixWorld));
    }
    for (const child of part.children) add(child);
  };
  add(object);
  return box;
}

/**
 * Where the camera looks when `key` is selected: an island's middle at the water, or the middle of what's drawn for
 * anything else (#309: the lighthouse is 18.6 tall, and the lighthouse island's ground is in its group, at its middle).
 */
export function focusAt(object: Object3D, key: string): Vector3 {
  if (key.startsWith('node:') && !(object instanceof Mesh)) return object.getWorldPosition(new Vector3());
  const box = targetBox(object);
  return box.isEmpty() ? object.getWorldPosition(new Vector3()) : box.getCenter(new Vector3());
}

const CORNER = new Vector3();
const SEEN = new Vector3();
const OWN = new Box3();
/**
 * An island drawn narrower than this, in CSS pixels, takes every tap on what stands on it (#309): on a phone at home
 * the lighthouse island is 94 pixels wide, and a tap on it glides the camera in, where its parts pick as themselves.
 */
const ISLAND_FIRST = 150;

/**
 * Where `object` is drawn on a page `width` by `height`, as a box, or undefined when nothing of it is, or when any of it
 * is behind the camera: a point there projects mirrored, so the box would cover the page (#343).
 */
function onScreen(object: Object3D, camera: Camera, width: number, height: number) {
  const { min, max } = targetBox(object);
  if (min.x > max.x) return undefined;
  let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity];
  for (let i = 0; i < 8; i++) {
    CORNER.set(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z);
    if (SEEN.copy(CORNER).applyMatrix4(camera.matrixWorldInverse).z >= 0) return undefined;
    CORNER.project(camera);
    const [px, py] = [((CORNER.x + 1) / 2) * width, ((1 - CORNER.y) / 2) * height];
    [left, right, top, bottom] = [
      Math.min(left, px),
      Math.max(right, px),
      Math.min(top, py),
      Math.max(bottom, py),
    ];
  }
  return { left, right, top, bottom };
}

/** Whether `thing` stands on `island`, from above: its middle is over it. */
function standsOn(thing: Object3D, island: Object3D): boolean {
  const { x, z } = targetBox(thing).getCenter(new Vector3());
  const { min, max } = targetBox(island);
  return x >= min.x && x <= max.x && z >= min.z && z <= max.z;
}

/**
 * What's under a point of the page: the first object drawn there, but an island only when no small thing that stands on
 * it is within `REACH` of it (the nearest one wins). Over open water any small thing will do.
 */
export function createPicker(
  camera: Camera,
  /** The pickable roots that show now, with their keys: the cluster's, or inside a pod the room's. */
  targets: () => ReadonlyMap<Object3D, string>,
  /** The small things among them, which pick from around them too. */
  near: () => ReadonlyMap<Object3D, string> = () => new Map(),
  /** The island ground each small thing stands on, by key, which takes its taps while it's small. */
  homes: () => ReadonlyMap<string, Object3D> = () => new Map(),
): (
  clientX: number,
  clientY: number,
  box: Pick<DOMRect, 'left' | 'top' | 'width' | 'height'>,
) => string | undefined {
  const raycaster = new Raycaster();
  const ndc = new Vector2();
  let cached: { keys: ReadonlyMap<Object3D, string> | undefined; roots: Object3D[] } = {
    keys: undefined,
    roots: [],
  };
  /** The nearest small thing within reach of a point `x`, `y` in the box, and how far off it is. */
  const nearest = (
    x: number,
    y: number,
    width: number,
    height: number,
    /** The island drawn there, if any: what stands on another one is behind it. */
    island: Object3D | undefined,
    flags = false,
  ): string | undefined => {
    let best: { key: string; off: number } | undefined;
    const reach = flags ? FLAG_REACH : REACH;
    for (const [object, key] of near()) {
      if (!object.visible || (flags && !isFlag(key))) continue;
      const drawn = onScreen(object, camera, width, height);
      if (!drawn) continue;
      const { left, right, top, bottom } = drawn;
      const off = Math.hypot(Math.max(0, left - x, x - right), Math.max(0, top - y, y - bottom));
      if (off > reach || (best && off >= best.off)) continue;
      if (!island || standsOn(object, island)) best = { key, off };
    }
    return best?.key;
  };
  return (clientX, clientY, box) => {
    if (box.width === 0 || box.height === 0) return undefined;
    const [x, y] = [clientX - box.left, clientY - box.top];
    ndc.set((x / box.width) * 2 - 1, -(y / box.height) * 2 + 1);
    raycaster.setFromCamera(ndc, camera);
    // Meshes only: edges and lines have a wide hit threshold and would steal picks from what's behind.
    const keys = targets();
    // Built again only when the set changes (into or out of a room), not on every move.
    if (keys !== cached.keys) cached = { keys, roots: [...keys.keys()] };
    const hits = raycaster
      .intersectObjects(cached.roots, true)
      .filter(({ object }) => object instanceof Mesh || object.userData.picks === true)
      .flatMap(({ object }) => {
        const hit = rootOf(keys, object);
        // A pod the crane took away is still in the scene, hidden, until it's back (#308), and so is the booth from
        // far out (#344), with all that's on it.
        return !hit || !shows(object) ? [] : { ...hit, solid: object.userData.solid === true };
      });
    const [first] = hits;
    const front = first?.key;
    const onIsland = front?.startsWith('node:') === true;
    const ground = onIsland ? first?.root : front === undefined ? undefined : homes().get(front);
    // An island's crane, trees, and hut are thin: what shows behind them is what the visitor meant (#307), when it
    // stands on that island. Nothing shows through its landmark (#343).
    const wall = hits.findIndex(({ solid }) => solid);
    const thing = onIsland
      ? hits
          .slice(0, wall < 0 ? undefined : wall)
          .find(
            ({ root, key }) => key !== 'ship' && !key.startsWith('node:') && ground && standsOn(root, ground),
          )?.key
      : front;
    // What's on my counter picks over the stall around it (#344).
    const drawn = thing?.startsWith('service:')
      ? (hits.find(({ key }) => key.startsWith('booth:'))?.key ?? thing)
      : thing;
    const flag = /^(pod:|booth:|service:|plunger$)/.test(drawn ?? '')
      ? undefined
      : nearest(x, y, box.width, box.height, ground, true);
    const found = flag ?? drawn ?? nearest(x, y, box.width, box.height, ground) ?? front;
    // A small island takes the taps on what stands on it.
    const home = found === undefined ? undefined : homes().get(found);
    const island = home && onScreen(home, camera, box.width, box.height);
    return home && island && island.right - island.left < ISLAND_FIRST
      ? (rootOf(keys, home)?.key ?? found)
      : found;
  };
}

/** Starts picking on `surface`. `showCursor` works the cursor out again: call it when `steers` changes. */
export function startPicking(
  surface: PickSurface,
  camera: Camera,
  /** The pickable roots that show now, with their keys: the cluster's, or inside a pod the room's. */
  targets: () => ReadonlyMap<Object3D, string>,
  { onPick, onHover, steers = () => false }: Handlers,
  /** The small things among them, which pick from around them too (#309). */
  near?: () => ReadonlyMap<Object3D, string>,
  /** The island each small thing stands on, which takes its taps while it's small. */
  homes?: () => ReadonlyMap<string, Object3D>,
): { stop: () => void; showCursor: () => void } {
  const at = createPicker(camera, targets, near, homes);
  /** The pointers down now, by id: more than one is a gesture. */
  const active = new Set<number>();
  let down: { id: number; x: number; y: number } | undefined;
  let hovered: string | undefined;
  /** The last click on the scene, and whether a button went down again after it. */
  let picked: { spot: Point; when: number; again: boolean } | undefined;
  /** Where any button went down, for the cursor; it drags once it's moved further than a click may. */
  let press: { x: number; y: number; left: boolean; drags: boolean } | undefined;
  const keyAt = ({ clientX, clientY }: PointerLike): string | undefined =>
    at(clientX, clientY, surface.getBoundingClientRect());

  const cursor = (): Cursor | undefined => {
    const helm = steers();
    // At the helm the left button steers, and the searchlight takes the cursor's place.
    if (press?.drags) return helm ? (press.left ? undefined : 'spyglass') : 'rope';
    if (hovered === undefined) return undefined;
    if (hovered !== 'ship') return 'hook';
    return helm ? undefined : 'cap';
  };
  const showCursor = () => {
    const next = cursor();
    if (next) surface.dataset.cursor = next;
    else delete surface.dataset.cursor;
  };

  const hover = (key: string | undefined) => {
    if (key === hovered) return;
    hovered = key;
    onHover(key);
  };

  const onDown = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    active.add(pointer.pointerId);
    press = { x: pointer.clientX, y: pointer.clientY, left: pointer.button === 0, drags: false };
    // A second finger makes it a gesture (pinch, two-finger pan): no finger of it picks.
    const single = active.size === 1 && pointer.button === 0;
    down = single ? { id: pointer.pointerId, x: pointer.clientX, y: pointer.clientY } : undefined;
  };
  const onUp = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    active.delete(pointer.pointerId);
    press = undefined;
    showCursor();
    const start = down;
    if (start?.id !== pointer.pointerId) return;
    down = undefined;
    if (pointer.button !== 0) return;
    if (Math.hypot(pointer.clientX - start.x, pointer.clientY - start.y) > CLICK_SLOP) return;
    const [spot, when] = [{ x: pointer.clientX, y: pointer.clientY }, pointer.timeStamp ?? performance.now()];
    picked = { spot, when, again: false };
    onPick(keyAt(pointer), spot, when, pointer.detail ?? 0);
  };
  /**
   * The first click of a double click can open the details right under the pointer, and the second one then lands on
   * them: it's still the scene's, and presses nothing there (#343). The first press's own click comes after its release,
   * so only one that was pressed since counts.
   */
  const onPress = () => {
    if (picked) picked.again = true;
  };
  const onClick = (event: Event) => {
    const { clientX: x, clientY: y, timeStamp, target } = event as MouseEvent;
    if (!picked?.again || target === surface || timeStamp - picked.when >= DOUBLE_MS) return;
    if (Math.hypot(x - picked.spot.x, y - picked.spot.y) > CLICK_SLOP) return;
    picked = undefined;
    event.preventDefault();
    event.stopPropagation();
    onPick(undefined, { x, y }, timeStamp, 0);
  };
  const onMove = (event: Event) => {
    const pointer = event as unknown as PointerLike;
    if (press && Math.hypot(pointer.clientX - press.x, pointer.clientY - press.y) > CLICK_SLOP)
      press.drags = true;
    hover(keyAt(pointer));
    showCursor();
  };
  const onCancel = (event: Event) => {
    active.delete((event as unknown as PointerLike).pointerId);
    down = press = undefined;
    showCursor();
  };
  const onLeave = () => {
    down = press = undefined;
    hover(undefined);
    showCursor();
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
  document.addEventListener('pointerdown', onPress, true);
  document.addEventListener('click', onClick, true);
  const stop = () => {
    document.removeEventListener('pointerdown', onPress, true);
    document.removeEventListener('click', onClick, true);
    surface.removeEventListener('touchend', cancelClick);
    surface.removeEventListener('pointercancel', onCancel);
    surface.removeEventListener('pointerdown', onDown);
    surface.removeEventListener('pointerup', onUp);
    surface.removeEventListener('pointermove', onMove);
    surface.removeEventListener('pointerleave', onLeave);
    delete surface.dataset.cursor;
  };
  return { stop, showCursor };
}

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
