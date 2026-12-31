import {
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  type Fog,
  type Material,
  Object3D,
  type PerspectiveCamera,
} from 'three';

import { MOUTH, smoothstep, type Bay } from '@/lib/scene/bay';
import type { Circle } from '@/lib/scene/hull';
import { HELM_EYE } from '@/lib/scene/land-view';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { openBay, type OpenBay } from '@/lib/scene/opening';
import type { Pilot, Pose } from '@/lib/scene/sail';
import { createSignal, ENDINGS, flicker, SECONDS, stormOf, type SignalState } from '@/lib/scene/signal';

import { readPaint } from './bay-kit';
import { haze } from './haze';
import { CLEAR, SignalWarning, type Warning } from './SignalWarning';

import type { AnimalScene } from './animals';
import type { SceneObjects } from './build';
import type { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * Losing the connection past the last buoys, as drawn (stage-8 #341): the weather, the error, the beam that finds the
 * ship, and the whale's ride. A lazy chunk that loads with the helm; without it the bay stays closed at the buoys.
 * `lib/scene/signal.ts` has the rules. What covers the picture reads `--storm`, `--dark`, and `--warm`.
 */

export { SignalWarning, type Warning };

/** Where the way out ends for the ship: the first of these shares with nothing in it. */
const HOME = [0.72, 0.66, 0.78, 0.6];
/** The whale carries it from the first share to the second. */
const RIDE = { from: 0.99, to: 0.6 };
/** When the dark has closed over the ship, and when it lifts, in seconds. */
const DARK = { in: 0.5, moved: 1, out: 3.6, gone: 4.8 };
/** The lamp's height, and the light around the ship: two cones, this wide, this bright. */
const LAMP = 21;
const CONES = [
  { wide: 9, power: 1.1 },
  { wide: 17, power: 0.55 },
];
const BEAM_LOOK = { rim: 1.5, near: 1, far: 0.55, fades: 0.75 };
/** The fog in the worst weather. */
const FOG = { near: 12, far: 105 };
/** How far the sun goes down with the countdown: all of it is under the horizon then. */
const SETS = 38;
/** How long the page has to fade in again, a bit more than it takes (`data-connection` in `styles/global.css`). */
const FADE_MS = 1000;
/** All that stands beside the harbor, which fades out with it. */
const BESIDE =
  'body:has(canvas) > :not(:has(canvas)), body :has(canvas) > :not(:has(canvas), canvas, [data-signal])';
/** How fast the weather clears once the ship is back, a second. */
const CLEARS = 0.6;
/** How long a message stays, in ms. */
const SAID = 4400;
/** The ship on the whale's back: how much higher it is, and how it rocks in the waves. */
const LIFTED = 2.35;
const MESSAGES = {
  back: 'Connection to sohan-cluster restored',
  beam: 'The lighthouse found you. Reconnected to sohan-cluster',
  ride: 'A whale carried you back. Reconnected to sohan-cluster',
  cut: 'Reconnected to sohan-cluster',
};

/** What it needs of the bay, which loads this file and so can't be imported here. */
interface Around {
  plan: Bay & { movers: () => readonly Circle[]; air?: { hold: (on: boolean) => void } };
  sky: Pick<Group, 'children'>;
  life: () => AnimalScene | undefined;
}

interface SignalScene {
  bay: Around;
  objects: Pick<SceneObjects, 'scene' | 'cluster' | 'sea' | 'ship'>;
  layout: SceneLayout;
  camera: PerspectiveCamera;
  controls: Pick<OrbitControls, 'target'>;
  canvas: HTMLElement;
  /** How far behind the ship the helm's camera is, and how high it looks from. */
  distance: number;
  rise: number;
  pilot: () => Pilot | undefined;
  reduced: () => boolean;
  /** The ship sails home by itself. */
  homing: () => boolean;
  /** The helm is locked, or free again. */
  lock: (on: boolean) => void;
  wake: () => void;
  /** What the cards say, whenever that changes. */
  show: (warning: Warning) => void;
  random?: () => number;
}

export interface LostSignal {
  /** The bay with its way out open. */
  plan: Around['plan'] & OpenBay;
  /** Moves the ship and the camera on, before they're drawn; true while anything moves. */
  step: (now: number) => boolean;
  /** The weather, over what the harbor's own frame just set. */
  weather: () => void;
  locked: () => boolean;
  /** Ends an ending at once; false when there is none. */
  skip: () => boolean;
  /** The countdown runs. */
  losing: () => boolean;
  /** Where it is in all of that, for the sound. */
  state: () => Readonly<SignalState>;
  dispose: () => void;
  /** For e2e, which has no time to sail: puts the ship somewhere or this far past the buoys, and picks the next ending. */
  test: {
    state: () => SignalState;
    put: (to: number | Vec3) => void;
    next: (ending: 'beam' | 'ride') => void;
  };
}

export function raiseSignal(scene: SignalScene): LostSignal {
  const { bay, objects, layout, camera, controls, canvas, reduced } = scene;
  const { ship, sea, cluster } = objects;
  const plan = openBay(bay.plan);
  const [lampX, , lampZ] = layout.controlPlane.position;
  let forced: number | undefined;
  const signal = createSignal({
    random: () => forced ?? (scene.random ?? Math.random)(),
    whale: () => bay.life() !== undefined,
  });

  const sunset = bay.sky.children.map((part) => (part as unknown as { material: Material }).material);
  const full = sunset.map(({ opacity }) => opacity);
  /** It comes first, and sets instead of fading like its glow and the stars. */
  const sun = bay.sky.children[0] ?? new Object3D();
  const noon = sun.position.y;
  const paint = readPaint(canvas, ['beam', 'lost-fog'] as const);
  const gray = new Color(paint['lost-fog']);
  const beams = new Group();
  beams.visible = false;
  const cones = CONES.map(({ wide, power }) => {
    const air = haze(paint.beam, BEAM_LOOK);
    // From the lamp along z, 1 long, as `lookAt` turns it.
    const cone = new Mesh(
      new CylinderGeometry(0.2, wide, 1, 32, 1, true).translate(0, -0.5, 0).rotateX(-Math.PI / 2),
      air,
    );
    cone.userData.decor = true;
    cone.frustumCulled = false;
    beams.add(cone);
    return { cone, air, power };
  });
  beams.position.set(lampX, LAMP, lampZ);
  cluster.add(beams);

  const cover = canvas.parentElement;
  const css = (name: string, value: number) => cover?.style.setProperty(name, value.toFixed(3));
  const fog = objects.scene.fog as Fog;
  /** The harbor's own fog, and what was made of it. */
  let base: { near: number; far: number; color: Color } | undefined;
  let made = { near: NaN, far: NaN };

  let last: number | undefined;
  let time = 0;
  let storm = 0;
  /** How far the sun is down, from 0 to 1. */
  let dusk = 0;
  let moved = false;
  /** A test put the ship somewhere: locked for a frame, so the helm goes on from there. */
  let placed = false;
  let shown: SignalState = signal.state();
  let hush: ReturnType<typeof setTimeout> | undefined;
  let warning = CLEAR;
  const tell = (next: Partial<Warning>) => {
    warning = { ...warning, ...next };
    scene.show(warning);
  };

  const facing = ([x, , z]: Vec3): Pose => ({
    at: [x, 0, z],
    heading: Math.atan2(z - lampZ, lampX - x),
  });
  const put = (pose: Pose) => {
    ship.put(pose, scene.pilot() ?? (() => undefined));
  };
  /** Behind the ship, as at the helm. */
  const watch = ({ at: [x, , z], heading }: Pose) => {
    const flat = scene.distance * Math.cos(scene.rise);
    controls.target.set(x, HELM_EYE, z);
    camera.position.set(
      x - Math.cos(heading) * flat,
      HELM_EYE + scene.distance * Math.sin(scene.rise),
      z + Math.sin(heading) * flat,
    );
  };
  const bringBack = () => {
    const free = HOME.map((share) => bay.plan.spot(MOUTH.at, share)).find(([x, , z]) =>
      bay.plan.movers().every((one) => Math.hypot(one.x - x, one.z - z) > one.r + 9),
    );
    const pose = facing(free ?? bay.plan.spot(MOUTH.at, HOME[0] ?? 0));
    put(pose);
    watch(pose);
  };
  const carry = (share: number) => {
    const [from, to] = [RIDE.from, RIDE.to].map((part) => bay.plan.spot(MOUTH.at, part)) as [Vec3, Vec3];
    const k = share * 0.75 + 0.25 * smoothstep(0, 1, share);
    const pose = facing([from[0] + (to[0] - from[0]) * k, 0, from[2] + (to[2] - from[2]) * k]);
    put(pose);
    const up = 1 - smoothstep(0.86, 1, share);
    bay.life()?.carry({ at: pose.at, heading: pose.heading }, up);
    // From its side at first, then behind it, where the helm's camera goes on.
    const [x, , z] = pose.at;
    const [cos, sin] = [Math.cos(pose.heading), -Math.sin(pose.heading)];
    const end = smoothstep(0.7, 1, share);
    const { distance, rise } = scene;
    const [back, side] = [24 + (distance * Math.cos(rise) - 24) * end, 20 - 20 * end];
    const high = 11 + (HELM_EYE + distance * Math.sin(rise) - 11) * end;
    camera.position.set(x - cos * back - sin * side, high, z - sin * back + cos * side);
    controls.target.set(x, 3.5 + (HELM_EYE - 3.5) * end, z);
    return up;
  };
  let lifted = 0;

  /** What had the focus before the page went away. */
  let focused: Element | null = null;
  let away: 'fading' | 'lost' | undefined;
  /** What can't be reached while it fades, since it can still be seen. */
  let unreachable: HTMLElement[] = [];
  /**
   * Only the harbor and what this file shows stay on the page (`data-connection` in `styles/global.css`), until the ship is
   * back. The rest fades out with the picture (#410).
   */
  const hide = (to?: typeof away, fades = false) => {
    if (to === away) return;
    const { documentElement: page } = document;
    if (to) {
      if (!away) {
        focused = document.activeElement;
        unreachable = [...document.querySelectorAll<HTMLElement>(BESIDE)].filter(({ inert }) => !inert);
        for (const part of unreachable) part.inert = true;
      }
      away = to;
      page.dataset.connection = to;
      return;
    }
    away = undefined;
    for (const part of unreachable) part.inert = false;
    unreachable = [];
    delete page.dataset.connection;
    if (fades) {
      page.dataset.connection = 'back';
      setTimeout(() => {
        if (page.dataset.connection === 'back') delete page.dataset.connection;
      }, FADE_MS);
    }
    // The browser took it from what hid, unless something else has it by now.
    if (focused instanceof HTMLElement && (document.activeElement ?? document.body) === document.body)
      focused.focus({ preventScroll: true });
    focused = null;
  };
  const say = (note: string) => {
    clearTimeout(hush);
    tell({ note });
    hush = setTimeout(() => {
      tell({ note: '' });
    }, SAID);
  };
  const shine = (off: number, power: number) => {
    beams.visible = power > 0;
    if (!beams.visible) return;
    const [x, , z] = ship.at();
    const [dx, dz] = [x - lampX, z - lampZ];
    beams.lookAt(x + dz * off, 3, z - dx * off);
    for (const { cone, air, power: most } of cones) {
      cone.scale.z = Math.hypot(dx, dz) * 1.12;
      air.uniforms.power.value = most * power;
    }
  };
  /** Everything as it was, with the ship in the bay. */
  const end = (note: string) => {
    if (!moved) bringBack();
    moved = false;
    lifted = 0;
    bay.life()?.carry();
    shine(0, 0);
    css('--dark', 0);
    css('--warm', 0);
    hide(undefined, !reduced());
    scene.lock(false);
    say(note);
  };
  const show = (state: SignalState) => {
    const { phase, homeward, ending } = state;
    const next = {
      losing: phase === 'losing',
      left: Math.max(0, Math.ceil(state.left)),
      homeward,
      error: phase === 'lost' ? (state.time < 0.6 ? 0 : state.time < 1.1 ? 1 : state.time < 2.7 ? 2 : 3) : 0,
      dark: phase === 'lost' && state.time < DARK.gone,
    };
    if (Object.entries(next).some(([key, value]) => warning[key as keyof typeof next] !== value)) tell(next);
    css('--left', phase === 'losing' ? state.left / SECONDS : 1);
    if (!ending) return;
    const still = ending === 'cut';
    // Gone once the dark has closed over it.
    hide(still || phase !== 'lost' || state.time >= DARK.in ? 'lost' : 'fading');
    css(
      '--dark',
      phase !== 'lost'
        ? 0
        : still
          ? 1
          : smoothstep(0, DARK.in, state.time) * (1 - smoothstep(DARK.out, DARK.gone, state.time)),
    );
  };
  /** What the storm does to the sea, the sky, and the page. */
  const overcast = () => {
    sea.storm.value = storm;
    sun.position.y = noon - SETS * dusk;
    sunset.forEach((material, i) => {
      if (i > 0) material.opacity = (full[i] ?? 1) * (1 - 0.96 * storm);
    });
    css('--storm', storm);
  };
  const skip = () => {
    if (!signal.skip()) return false;
    storm = dusk = 0;
    moved = false;
    end(MESSAGES.cut);
    shown = { ...signal.state() };
    show(shown);
    scene.wake();
    return true;
  };

  const events = new AbortController();
  // At the helm its own Esc comes first, and uses the event up.
  document.body.addEventListener(
    'keydown',
    (event) => {
      if (event.key !== 'Escape' || event.defaultPrevented || event.repeat) return;
      if (event.target instanceof Element && event.target.closest('form')) return;
      if (skip()) event.preventDefault();
    },
    { signal: events.signal },
  );

  return {
    plan,
    skip,
    locked: () => placed || signal.locked(),
    losing: () => signal.state().phase === 'losing',
    state: signal.state,
    step: (now) => {
      placed = false;
      const seconds = last === undefined ? 0 : (now - last) / 1000;
      last = now;
      const dt = Math.min(0.5, seconds);
      const [x, , z] = ship.at();
      const still = reduced();
      const before = shown;
      signal.step(dt, { past: plan.past(x, z), homing: scene.homing(), still });
      const state = (shown = { ...signal.state() });
      time += dt;
      const { phase, ending } = state;
      bay.plan.air?.hold(phase !== 'clear');
      if (phase === 'lost' && before.phase !== 'lost') scene.lock(true);
      if (before.phase === 'losing' && phase === 'clear') say(MESSAGES.back);
      if (phase === 'lost' && state.time >= DARK.moved && ending) {
        if (ending === 'ride') lifted = carry(0);
        else if (!moved) bringBack();
        moved = true;
      }
      if (phase === 'ride') lifted = carry(Math.min(1, state.time / ENDINGS.ride.back));
      if (before.ending && !ending) {
        const paused = before.ending !== 'cut' && still;
        if (before.phase === 'ride' && !paused) {
          lifted = carry(1);
          bay.life()?.splash(x, z, 1.6);
          end(MESSAGES.ride);
        } else if (before.phase === 'beam' && !paused) {
          end(MESSAGES.beam);
        } else {
          // Halfway through a ride there may be no room for the ship: it goes where the beam finds it.
          moved = false;
          end(MESSAGES.cut);
        }
      }
      const goal = still ? 0 : stormOf(state);
      storm = still ? 0 : phase === 'clear' ? Math.max(goal, storm - CLEARS * dt) : goal;
      const down = still ? 0 : phase === 'losing' ? 1 - state.left / SECONDS : ending ? 1 : 0;
      dusk = still ? 0 : phase === 'clear' ? Math.max(0, dusk - CLEARS * dt) : down;
      if (ending && !still) {
        const { time: at } = state;
        if (phase === 'lost' && ending === 'beam')
          shine(0.55 * (1 - smoothstep(4.2, 5.6, at)), smoothstep(4.1, 4.9, at));
        if (phase === 'beam') {
          shine(0, 1 - smoothstep(2, 3.4, at));
          css('--warm', smoothstep(0, 0.5, at) * (1 - smoothstep(0.7, 2.6, at)) * 0.8);
        }
      }
      show(state);
      return phase !== 'clear' || storm > 0 || dusk > 0;
    },
    weather: () => {
      if (!cluster.visible) {
        // Inside a pod, which has its own air, and set the fog's color for it.
        if (storm > 0 || base) {
          storm = dusk = 0;
          if (base && fog.near === made.near && fog.far === made.far) {
            fog.near = base.near;
            fog.far = base.far;
          }
          base = undefined;
          overcast();
        }
      } else if (storm > 0 || dusk > 0 || base) {
        // The camera's distance set it anew, or a pod's room did.
        if (!base || fog.near !== made.near || fog.far !== made.far)
          base = { near: fog.near, far: fog.far, color: base?.color ?? fog.color.clone() };
        fog.near = base.near + (Math.min(base.near, FOG.near) - base.near) * storm;
        fog.far = base.far + (Math.min(base.far, FOG.far) - base.far) * storm;
        fog.color.copy(base.color).lerp(gray, storm);
        made = { near: fog.near, far: fog.far };
        overcast();
        if (storm === 0 && dusk === 0) base = undefined;
      }
      const on = flicker(time, storm);
      for (const lamp of ship.lamps) lamp.visible = on;
      ship.hull.rotation.x = storm * 0.13 * Math.sin(time * 1.9);
      ship.hull.rotation.z += storm * 0.09 * Math.sin(time * 2.6) + lifted * 0.05 * Math.sin(time * 1.3);
      ship.hull.position.y += LIFTED * lifted;
    },
    dispose: () => {
      bay.plan.air?.hold(false);
      clearTimeout(hush);
      events.abort();
      hide();
      storm = dusk = 0;
      sun.position.y = noon;
      if (base) {
        Object.assign(fog, { near: base.near, far: base.far });
        fog.color.copy(base.color);
      }
      for (const name of ['--storm', '--dark', '--warm', '--left']) cover?.style.removeProperty(name);
      scene.show(CLEAR);
      beams.removeFromParent();
      for (const { cone, air } of cones) {
        cone.geometry.dispose();
        air.dispose();
      }
    },
    test: {
      state: () => ({ ...signal.state() }),
      put: (to) => {
        const { at, heading } = facing(
          typeof to === 'number' ? plan.at(MOUTH.at, plan.shore(MOUTH.at) * 0.84 + to) : to,
        );
        const pose = { at, heading: heading + Math.PI };
        put(pose);
        watch(pose);
        placed = true;
        scene.wake();
      },
      next: (ending) => {
        forced = ending === 'ride' ? 0 : 0.99;
      },
    },
  };
}
