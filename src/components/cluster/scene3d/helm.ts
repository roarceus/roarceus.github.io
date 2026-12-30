import { MOUSE, Raycaster, Spherical, TOUCH, Vector2, Vector3, type PerspectiveCamera } from 'three';

import type { Bay } from '@/lib/scene/bay';
import { aimed, courseOf, courseTo, createHelm, createWaters, dockNear, type Course } from '@/lib/scene/helm';
import { createLandView, HELM_EYE } from '@/lib/scene/land-view';
import type { SceneLayout } from '@/lib/scene/layout';
import type { Sailor } from '@/lib/scene/sail';
import { BOTTLE } from '@/lib/state/bottle';

import { buildSearchlight, type LampScene } from './searchlight';

import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Steering the ship (stage-8 #329): the keys, the held pointer, and the camera that follows. A lazy chunk: only taking
 * the helm loads it. `lib/scene/helm.ts` says where the ship may go.
 */

/** A press this long steers, and so does one that moves this far; anything less is a click. */
const HOLD = { ms: 180, px: 5 };
/** The camera's catching up, a share a second, and what counts as there. */
const FOLLOW = { rate: 4, near: 0.02, turned: 0.005 };
/** Under reduced motion the view never turns along: it cuts to the bow's direction once it's this far off, or at rest. */
const CUT = Math.PI / 4;
const FIELD = 'input, textarea, select, [contenteditable]';
/** Where the arrow keys already move something. */
const ARROWS_TAKEN = '[role="toolbar"], [data-details], [data-dock], [data-bottle]';
/** The bottle can be read from this close: the end of its lane of buoys is 30 away. */
const READS = 32;
const KEYS: Partial<Record<string, 'up' | 'down' | 'left' | 'right'>> = {
  KeyW: 'up',
  KeyA: 'left',
  KeyS: 'down',
  KeyD: 'right',
  ArrowUp: 'up',
  ArrowLeft: 'left',
  ArrowDown: 'down',
  ArrowRight: 'right',
};

interface HelmScene {
  canvas: HTMLElement;
  camera: PerspectiveCamera;
  controls: Pick<OrbitControls, 'target' | 'mouseButtons' | 'touches' | 'enableDamping' | 'update'>;
  layout: SceneLayout;
  ship: Pick<Sailor, 'at' | 'heading' | 'put' | 'go'>;
  /** The islands whose barge is up, which the ship sails around. */
  risen: () => ReadonlySet<string>;
  /** The bay around the harbor (#339); without it the water ends where the harbor does. */
  bay: Bay | undefined;
  /** The camera comes at least this close. */
  distance: number;
  /** It comes from the booth (#344), closer than that, so it backs out to it. */
  backOut: boolean;
  /** How high it looks from, as an angle over the water. */
  rise: number;
  reduced: () => boolean;
  /** The connection is lost (#341): something else has the ship and the camera, and nothing here moves either. */
  locked: () => boolean;
  /** What the searchlight needs. */
  lamp: Omit<LampScene, 'camera' | 'reduced'>;
  /** It boosts, or no longer. */
  boost: (on: boolean) => void;
  /** Another dock is in reach, the bottle in the bay (`bottle`), or none. */
  dock: (name: string | undefined) => void;
  /** The message in the bottle, asked for beside it. */
  read: () => void;
  /** The ship lies at the dock it was sent to. */
  docked: (name: string) => void;
  /** Esc. */
  leave: () => void;
  /** Something changed while nothing was drawn. */
  wake: () => void;
}

/** On the page. */
export interface Spot {
  x: number;
  y: number;
}

export interface Helm {
  /** Moves the ship and the camera on, before a frame is drawn; true while either moves. */
  step: (now: number) => boolean;
  /** Parks at the dock in reach. */
  dock: () => void;
  /** Whether it does that now: it sails by itself, and nothing stops it. */
  docking: () => boolean;
  /** Holds the button down, or lets it go. */
  boost: (on: boolean) => void;
  /** Turns the view with a pointer that's on the button, now here; nowhere ends it. */
  look: (at?: Spot) => void;
  /** Whether the pointer steers, so letting go of it picks nothing. */
  holding: () => boolean;
  /** Lets go of everything, and gives back what moves the ship on until it has coasted to rest (#387). */
  stop: () => Coast;
}

/** Like `step`, for a helm that was left. The camera goes along with `follow`. */
export type Coast = (now: number, follow: boolean) => boolean;

/** What the ship may not touch, and its way in there, for as long as the scene stays. */
const waters = new WeakMap<SceneLayout, { bay: Bay | undefined; water: ReturnType<typeof createWaters> }>();

/** How the ship sails by itself from where it was steered, for whoever puts it somewhere else (#341). */
export const pilotOf = (layout: SceneLayout) => waters.get(layout)?.water.pilot;

/**
 * How the camera gave way to land when the helm was left, how far it was, and what still moves the ship: taken again
 * there, it goes on from that.
 */
const givenWay = new WeakMap<
  PerspectiveCamera,
  { far: number; share: number; up: number; hand: ReturnType<typeof createHelm> }
>();

export function startHelm(scene: HelmScene): Helm {
  const { canvas, camera, controls, layout, ship, reduced, locked, wake, bay } = scene;
  const known = waters.get(layout);
  const { water } = known && known.bay === bay ? known : { water: createWaters(layout, scene.risen, bay) };
  waters.set(layout, { bay, water });
  const atHand = () => createHelm(water, { at: ship.at(), heading: ship.heading() });
  const last = givenWay.get(camera);
  let hand = known?.water === water && last?.hand.pose().at === ship.at() ? last.hand : atHand();
  const keys = new Set<string>();
  /** Held since the helm was locked: each counts again once it's pressed anew. */
  const stale = new Set<string>();
  let wasLocked = false;
  /** What's held to boost: Shift, on either side, and the button. */
  const boosts = new Set<string>();
  let press: { id: number; x: number; y: number; fromX: number; fromY: number; steers: boolean } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const down = new Set<number>();
  let inReach: string | undefined;
  let docking: string | undefined;
  let frame: number | undefined;
  /** Comes closer until it's there, or the visitor zooms by wheel or pinch. */
  let closing = true;
  /** The right button or two fingers turn the view, which goes back behind the ship when they let go. */
  let looking = false;
  let seen: Spot | undefined;
  const raycaster = new Raycaster();
  const point = new Vector2();
  const middle = new Vector3();
  /** How the camera gives way to land, from where it would be. */
  // Zoomed since, it's where the visitor wants it.
  const same = last && Math.abs(camera.position.distanceTo(controls.target) - last.far) < FOLLOW.near;
  let given = { share: same ? last.share : 1, up: same ? last.up : 0, moves: false };
  const viewFrom = (from: typeof given) => createLandView(bay?.cover ?? (() => -Infinity), from);
  let landView = viewFrom(given);
  const searchlight = buildSearchlight({ ...scene.lamp, camera, reduced });

  const course = (): Course | undefined => {
    if (press?.steers) {
      const box = canvas.getBoundingClientRect();
      point.set(((press.x - box.left) / box.width) * 2 - 1, 1 - ((press.y - box.top) / box.height) * 2);
      raycaster.setFromCamera(point, camera);
      const { origin, direction } = raycaster.ray;
      // Above the water's far edge there's no spot to sail to, only a way to go.
      const far = direction.y < -0.02 ? -origin.y / direction.y : 1e4;
      const [x, , z] = ship.at();
      const [fromX, fromZ] = direction.y < -0.02 ? [origin.x, origin.z] : [x, z];
      const to = courseTo([x, 0, z], [fromX + direction.x * far, 0, fromZ + direction.z * far]);
      return aimed(to, ship.heading());
    }
    const pressed = Object.fromEntries([...keys].map((code) => [KEYS[code] ?? '', true]));
    return courseOf(pressed, ship.heading());
  };
  const boost = (by: string, on: boolean) => {
    if (on && locked()) return;
    const before = boosts.size > 0;
    if (on) boosts.add(by);
    else boosts.delete(by);
    if (boosts.size > 0 === before) return;
    scene.boost(!before);
    wake();
  };
  const endBoost = () => {
    for (const by of [...boosts]) boost(by, false);
  };
  const letGo = () => {
    clearTimeout(timer);
    press = undefined;
  };
  const release = () => {
    keys.clear();
    endBoost();
    letGo();
    looking = false;
    seen = undefined;
    wake();
  };
  const look = (at?: Spot) => {
    if (!at && !seen) return;
    if (at && seen) {
      // As far as OrbitControls turns for a drag on the harbor.
      const turn = (2 * Math.PI) / canvas.getBoundingClientRect().height;
      const { target } = controls;
      const view = new Spherical().setFromVector3(camera.position.clone().sub(target));
      view.theta -= (at.x - seen.x) * turn;
      view.phi = Math.min(Math.max(view.phi - (at.y - seen.y) * turn, 0.1), 1.5);
      camera.position.setFromSpherical(view).add(target);
    }
    seen = at;
    looking = at !== undefined;
    wake();
  };
  const inField = (target: EventTarget | null) => target instanceof Element && target.closest(FIELD) !== null;
  const leaveField = () => {
    if (inField(document.activeElement)) (document.activeElement as HTMLElement).blur();
  };
  const reach = (name: string | undefined) => {
    if (name === inReach) return;
    inReach = name;
    scene.dock(name);
  };
  const dock = () => {
    if (inReach === undefined || docking !== undefined || locked()) return;
    if (inReach === BOTTLE) {
      scene.read();
      return;
    }
    docking = inReach;
    // Still held, it would take the ship back at once.
    endBoost();
    ship.go(docking, reduced());
    reach(undefined);
    wake();
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { target, code } = event;
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape') {
      if (event.repeat || (target instanceof Element && target.closest('form'))) return;
      // The page's own Esc, which goes back to the about view, comes after this and skips a used event.
      event.preventDefault();
      scene.leave();
      return;
    }
    if (inField(target)) return;
    if (KEYS[code]) {
      const arrow = code.startsWith('Arrow');
      if (arrow && target instanceof Element && target.closest(ARROWS_TAKEN)) return;
      if (arrow) event.preventDefault();
      if (!event.repeat) stale.delete(code);
      if (locked()) stale.add(code);
      if (stale.has(code)) return;
      keys.add(code);
      wake();
    } else if (event.key === 'Shift') {
      if (!event.repeat) boost(code, true);
    } else if (event.key === 'Tab') endBoost();
    else if (event.key.toLowerCase() === 'e' && !event.repeat) dock();
  };
  const onKeyUp = ({ code, shiftKey }: KeyboardEvent) => {
    keys.delete(code);
    stale.delete(code);
    // Windows says nothing of the first of two Shifts let go.
    if (!shiftKey) for (const side of ['ShiftLeft', 'ShiftRight']) boost(side, false);
  };
  const onFocus = ({ target }: FocusEvent) => {
    if (inField(target)) release();
  };
  /** OrbitControls pans instead of turning while one of these is held, and the other way round: Shift boosts here. */
  const beforeDown = ({ shiftKey, ctrlKey, metaKey }: PointerEvent) => {
    controls.mouseButtons.RIGHT = shiftKey || ctrlKey || metaKey ? MOUSE.PAN : MOUSE.ROTATE;
  };
  const onDown = (event: PointerEvent) => {
    leaveField();
    down.add(event.pointerId);
    clearTimeout(timer);
    if (down.size > 1) {
      // Two fingers zoom. What they were steering before still counts as held, so lifting one picks nothing.
      if (press) press.id = NaN;
      closing = false;
      looking = true;
      return;
    }
    looking = event.button === 2;
    if (event.button !== 0 || locked()) return;
    const { clientX: x, clientY: y } = event;
    press = { id: event.pointerId, x, y, fromX: x, fromY: y, steers: false };
    timer = setTimeout(() => {
      if (press) press.steers = true;
      wake();
    }, HOLD.ms);
  };
  const onMove = (event: PointerEvent) => {
    if (press?.id !== event.pointerId) return;
    [press.x, press.y] = [event.clientX, event.clientY];
    press.steers ||= Math.hypot(press.x - press.fromX, press.y - press.fromY) > HOLD.px;
    wake();
  };
  const onUp = (event: PointerEvent) => {
    down.delete(event.pointerId);
    looking = false;
    wake();
    if (down.size === 0 || press?.id === event.pointerId) letGo();
  };
  const onWheel = () => {
    closing = false;
  };

  leaveField();
  const { mouseButtons, touches } = controls;
  // The left button and one finger steer.
  controls.mouseButtons = { ...mouseButtons, LEFT: null, RIGHT: MOUSE.ROTATE };
  controls.touches = { ONE: null, TWO: TOUCH.DOLLY_ROTATE };
  // A drag's leftover speed would keep pushing the view off the bow: spend it here, and have none at the helm.
  const from = camera.position.clone();
  controls.enableDamping = false;
  controls.update();
  camera.position.copy(from);
  const events = new AbortController();
  const { signal } = events;
  // On the body: after whatever has focus, and before the document, where the page's own keys are.
  document.body.addEventListener('keydown', onKeyDown, { signal });
  window.addEventListener('keyup', onKeyUp, { signal });
  window.addEventListener('blur', release, { signal });
  document.addEventListener('focusin', onFocus, { signal });
  canvas.addEventListener('pointerdown', beforeDown, { signal, capture: true });
  canvas.addEventListener('pointerdown', onDown, { signal });
  canvas.addEventListener('pointermove', onMove, { signal });
  canvas.addEventListener('pointerup', onUp, { signal });
  canvas.addEventListener('pointercancel', onUp, { signal });
  canvas.addEventListener('wheel', onWheel, { signal, passive: true });
  wake();

  return {
    dock,
    docking: () => docking !== undefined,
    boost: (on) => {
      boost('button', on);
    },
    look,
    holding: () => press?.steers ?? false,
    step: (now) => {
      if (locked()) {
        if (!wasLocked) {
          for (const code of keys) stale.add(code);
          release();
          docking = undefined;
          reach(undefined);
          canvas.classList.remove('cursor-none!');
          searchlight.step(undefined, false, Infinity);
        }
        wasLocked = true;
        frame = undefined;
        return false;
      }
      if (wasLocked) {
        wasLocked = false;
        hand = atHand();
        given = { share: 1, up: 0, moves: false };
        landView = viewFrom(given);
      }
      const ms = now - (frame ?? now);
      const boosting = boosts.size > 0;
      const heading = ship.heading();
      // A boost alone sails on ahead.
      const to =
        (press && Number.isNaN(press.id) ? undefined : course()) ??
        (boosting ? { x: Math.cos(heading), z: -Math.sin(heading) } : undefined);
      if (docking !== undefined && to) {
        // The visitor steers: they have the ship back.
        docking = undefined;
      }
      // It may have sailed on by itself since: to a dock, or home, when the helm was taken on the way.
      if (to && ship.at() !== hand.pose().at) hand = atHand();
      let moves = docking !== undefined;
      if (docking === undefined) {
        moves = hand.step(ms, to, boosting);
        if (moves) ship.put(hand.pose(), water.pilot);
        const [x, , z] = ship.at();
        const [far, , out] = bay?.finds.bottle.at ?? [Infinity, 0, Infinity];
        reach(dockNear(layout, ship.at()) ?? (Math.hypot(far - x, out - z) < READS ? BOTTLE : undefined));
      } else if (ship.at() === layout.docks[docking]) {
        const name = docking;
        docking = undefined;
        hand = atHand();
        scene.docked(name);
      }
      const share = reduced() ? 1 : 1 - Math.exp((-FOLLOW.rate * ms) / 1000);
      const { target } = controls;
      const offset = camera.position.clone().sub(target);
      offset.y -= given.up;
      offset.divideScalar(given.share);
      const far = offset.length();
      const over = far - scene.distance;
      closing &&= (scene.backOut ? Math.abs(over) : over) > FOLLOW.near;
      const long = closing && !looking ? far + (scene.distance - far) * share : far;
      // Behind the ship, looking where its bow points.
      const [yaw, rise] = [Math.atan2(offset.x, offset.z), Math.asin(offset.y / (far || 1))];
      const off = ship.heading() - Math.PI / 2 - yaw;
      const turn = Math.atan2(Math.sin(off), Math.cos(off));
      const lift = scene.rise - rise;
      let turning = !looking && Math.max(Math.abs(turn), Math.abs(lift)) > FOLLOW.turned;
      if (turning && reduced() && moves && Math.abs(turn) < CUT) turning = false;
      if (turning) {
        const [to, up] = [yaw + turn * share, rise + lift * share];
        offset.set(Math.sin(to) * Math.cos(up), Math.sin(up), Math.cos(to) * Math.cos(up));
      }
      offset.setLength(long);
      middle.set(...ship.at()).setY(HELM_EYE);
      const behind = target.distanceTo(middle) > FOLLOW.near;
      target.lerp(middle, behind ? share : 1);
      given = landView.step(target.toArray(), offset.toArray(), ms, reduced());
      camera.position.copy(target).addScaledVector(offset, given.share);
      camera.position.y += given.up;
      // The keys steer from the bow, so only a pointer has a spot to light, and there it's the cursor.
      const points = press?.steers === true && !Number.isNaN(press.id);
      canvas.classList.toggle('cursor-none!', points);
      const shines = searchlight.step(points ? raycaster.ray : undefined, boosting, ms);
      const all = moves || behind || turning || (closing && !looking) || shines || given.moves;
      frame = all ? now : undefined;
      return all;
    },
    stop: () => {
      release();
      const { share, up } = given;
      givenWay.set(camera, { far: camera.position.distanceTo(controls.target), share, up, hand });
      searchlight.stop();
      canvas.classList.remove('cursor-none!');
      events.abort();
      Object.assign(controls, { mouseButtons, touches, enableDamping: !reduced() });
      return (now, follow) => {
        const from = ship.at();
        // On its way to a dock, or somebody else moved it.
        if (docking !== undefined || locked() || from !== hand.pose().at) return false;
        const moves = hand.step(now - (frame ?? now), undefined, false);
        frame = moves ? now : undefined;
        if (!moves) return false;
        ship.put(hand.pose(), water.pilot);
        if (follow) {
          const [x, , z] = ship.at();
          middle.set(x - from[0], 0, z - from[2]);
          camera.position.add(middle);
          controls.target.add(middle);
        }
        return true;
      };
    },
  };
}
