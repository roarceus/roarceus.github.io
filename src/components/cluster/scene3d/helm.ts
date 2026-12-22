import { Raycaster, Vector2, Vector3, type PerspectiveCamera } from 'three';

import { courseOf, courseTo, createHelm, createWaters, dockNear, type Course } from '@/lib/scene/helm';
import type { SceneLayout } from '@/lib/scene/layout';
import type { Sailor } from '@/lib/scene/sail';

/**
 * Steering the ship (stage-8 #329): the keys, the held pointer, and the camera that follows. A lazy chunk: only taking
 * the helm loads it. `lib/scene/helm.ts` says where the ship may go.
 */

/** A press this long steers, and so does one that moves this far; anything less is a click. */
const HOLD = { ms: 180, px: 5 };
/** The camera's catching up, a share a second, and what counts as there. */
const FOLLOW = { rate: 4, near: 0.02 };
const FIELD = 'input, textarea, select, [contenteditable]';
/** Where the arrow keys already move something. */
const ARROWS_TAKEN = '[role="toolbar"], [data-details], [data-dock]';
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
  controls: { target: Vector3; enableRotate: boolean };
  layout: SceneLayout;
  ship: Pick<Sailor, 'at' | 'heading' | 'put' | 'go'>;
  /** The camera comes at least this close. */
  distance: number;
  reduced: () => boolean;
  /** Another dock is in reach, or none. */
  dock: (name: string | undefined) => void;
  /** The ship lies at the dock it was sent to. */
  docked: (name: string) => void;
  /** Esc. */
  leave: () => void;
  /** Something changed while nothing was drawn. */
  wake: () => void;
}

export interface Helm {
  /** Moves the ship and the camera on, before a frame is drawn; true while either moves. */
  step: (now: number) => boolean;
  /** Parks at the dock in reach. */
  dock: () => void;
  /** Whether the pointer steers, so letting go of it picks nothing. */
  holding: () => boolean;
  stop: () => void;
}

/** What the ship may not touch, and its way in there, for as long as the scene stays. */
const waters = new WeakMap<SceneLayout, ReturnType<typeof createWaters>>();

export function startHelm(scene: HelmScene): Helm {
  const { canvas, camera, controls, layout, ship, reduced, wake } = scene;
  const water = waters.get(layout) ?? createWaters(layout);
  waters.set(layout, water);
  const atHand = () => createHelm(water, { at: ship.at(), heading: ship.heading() });
  let hand = atHand();
  const keys = new Set<string>();
  let press: { id: number; x: number; y: number; fromX: number; fromY: number; steers: boolean } | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const down = new Set<number>();
  let inReach: string | undefined;
  let docking: string | undefined;
  let frame: number | undefined;
  /** Comes closer until it's there, or the visitor zooms by wheel or pinch. */
  let closing = true;
  const raycaster = new Raycaster();
  const point = new Vector2();
  const middle = new Vector3();

  const course = (): Course | undefined => {
    if (press?.steers) {
      const box = canvas.getBoundingClientRect();
      point.set(((press.x - box.left) / box.width) * 2 - 1, 1 - ((press.y - box.top) / box.height) * 2);
      raycaster.setFromCamera(point, camera);
      const { origin, direction } = raycaster.ray;
      // Above the water's far edge there's no spot to sail to, only a way to go.
      const far = direction.y < -0.02 ? -origin.y / direction.y : 1e4;
      const [x, , z] = ship.at();
      return direction.y < -0.02
        ? courseTo([x, 0, z], [origin.x + direction.x * far, 0, origin.z + direction.z * far])
        : courseTo([x, 0, z], [x + direction.x * far, 0, z + direction.z * far]);
    }
    const pressed = Object.fromEntries([...keys].map((code) => [KEYS[code] ?? '', true]));
    return courseOf(
      pressed,
      Math.atan2(camera.position.x - controls.target.x, camera.position.z - controls.target.z),
    );
  };
  const letGo = () => {
    clearTimeout(timer);
    press = undefined;
  };
  const release = () => {
    keys.clear();
    letGo();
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
    if (inReach === undefined || docking !== undefined) return;
    docking = inReach;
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
      keys.add(code);
      wake();
    } else if (event.key.toLowerCase() === 'e' && !event.repeat) dock();
  };
  const onKeyUp = ({ code }: KeyboardEvent) => {
    keys.delete(code);
  };
  const onFocus = ({ target }: FocusEvent) => {
    if (inField(target)) release();
  };
  const onDown = (event: PointerEvent) => {
    leaveField();
    down.add(event.pointerId);
    clearTimeout(timer);
    if (down.size > 1) {
      // Two fingers zoom. What they were steering before still counts as held, so lifting one picks nothing.
      if (press) press.id = NaN;
      closing = false;
      return;
    }
    if (event.button !== 0) return;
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
    if (down.size === 0 || press?.id === event.pointerId) letGo();
  };
  const onWheel = () => {
    closing = false;
  };

  leaveField();
  controls.enableRotate = false;
  const events = new AbortController();
  const { signal } = events;
  // On the body: after whatever has focus, and before the document, where the page's own keys are.
  document.body.addEventListener('keydown', onKeyDown, { signal });
  window.addEventListener('keyup', onKeyUp, { signal });
  window.addEventListener('blur', release, { signal });
  document.addEventListener('focusin', onFocus, { signal });
  canvas.addEventListener('pointerdown', onDown, { signal });
  canvas.addEventListener('pointermove', onMove, { signal });
  canvas.addEventListener('pointerup', onUp, { signal });
  canvas.addEventListener('pointercancel', onUp, { signal });
  canvas.addEventListener('wheel', onWheel, { signal, passive: true });
  wake();

  return {
    dock,
    holding: () => press?.steers ?? false,
    step: (now) => {
      const ms = now - (frame ?? now);
      const to = press && Number.isNaN(press.id) ? undefined : course();
      if (docking !== undefined && to) {
        // The visitor steers: they have the ship back.
        docking = undefined;
        hand = atHand();
      }
      let moves = docking !== undefined;
      if (docking === undefined) {
        moves = hand.step(ms, to);
        if (moves) ship.put(hand.pose(), water.pilot);
        reach(dockNear(layout, ship.at()));
      } else if (ship.at() === layout.docks[docking]) {
        const name = docking;
        docking = undefined;
        hand = atHand();
        scene.docked(name);
      }
      const share = reduced() ? 1 : 1 - Math.exp((-FOLLOW.rate * ms) / 1000);
      const { target } = controls;
      const offset = camera.position.clone().sub(target);
      const far = offset.length();
      closing &&= far - scene.distance > FOLLOW.near;
      if (closing) offset.setLength(far + (scene.distance - far) * share);
      middle.set(...ship.at());
      const behind = target.distanceTo(middle) > FOLLOW.near;
      target.lerp(middle, behind ? share : 1);
      camera.position.copy(target).add(offset);
      const all = moves || behind || closing;
      frame = all ? now : undefined;
      return all;
    },
    stop: () => {
      release();
      events.abort();
      controls.enableRotate = true;
    },
  };
}
