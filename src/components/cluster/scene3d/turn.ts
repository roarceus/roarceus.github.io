import type { ClusterSnapshot } from '@/lib/content/snapshot';
import type { SceneLayout } from '@/lib/scene/layout';
import { eyeOf, planTurn, soft } from '@/lib/scene/turn';
import { onOther } from '@/lib/state/intro';
import { $reducedMotion } from '@/lib/state/motion';
import { $intro } from '@/lib/state/scene';

import type { View } from './motion';
import type { PerspectiveCamera } from 'three';

/**
 * The turn of the light (#362): the camera goes around behind the lighthouse with its beam, past every island, and the
 * island's name shows under the picture. Its own chunk, loaded when someone asks for it. It has the camera only while a
 * frame is drawn: before the next one everything is where the scene left it, so whatever ends the turn finds the camera at
 * home, and a glide that starts meanwhile goes on under it.
 */

/** After `Skip` the camera is home this soon. */
const BACK_MS = 1100;
/** From this share of the way home on, the buttons are back. */
const BUTTONS = 0.35;
/** An island's words go, and the next ones come after this. */
const WORDS_MS = 160;
/** The islands by the lamp are lit by it, so the picture gets darker by this; a far one gets some of it back. */
const DARKER = { near: 0.42, back: 0.75 };

/**
 * What one frame counts for at most, in seconds, so that neither a very slow computer nor a tab that was hidden skips an
 * island (#368). Each needs two frames, one to get there and one to say it, and the shortest stay is 1.6 s. More than
 * nothing, or the turn would never end there.
 */
const FRAME_S = 0.75;

const KEYS_KEPT = ['Tab', 'Shift', 'Control', 'Alt', 'Meta'];

interface TurnDeps {
  /** Where the words and `Skip` go, over the picture. */
  slot: Element;
  camera: PerspectiveCamera;
  layout: Pick<SceneLayout, 'nodes' | 'controlPlane'>;
  words: ClusterSnapshot['intro']['islands'];
  home: View;
  upright: boolean;
  /** Reduced motion: cuts, and no drift. */
  still: boolean;
  /** Points the lighthouse's beam at this angle, this much of the way there. */
  beam: (angle: number, share: number) => void;
  /** Makes the picture this much brighter than it is. */
  expose: (by: number) => void;
  /** The low sun's glare on the water: seen from here, the sea's flat faces would shine like tiles. */
  glare: { value: number };
  /** It's over, and the camera home. */
  done: () => void;
}

export interface LightTurn {
  /** Puts the camera where it is at this time, for one frame; what it returns puts it back. */
  frame: (now: number) => () => void;
  /** Ends it now, with no way back: the scene goes. */
  dispose: () => void;
}

export function startTurn(deps: TurnDeps): LightTurn {
  const { slot, camera, layout, words, home, upright, still } = deps;
  const { position: from, target: to } = home;
  const plan = planTurn(layout, Math.atan2(to.x - from.x, from.z - to.z), still);
  const page = document.documentElement;
  /** Whoever got here by keyboard goes on with it. */
  const byKeyboard = document.activeElement?.matches(':focus-visible') === true;

  const shade = document.createElement('div');
  shade.className =
    'pointer-events-none absolute inset-x-0 bottom-0 h-67.5 upright:max-sm:h-85 bg-linear-to-b from-transparent to-bg/85 to-75% transition-opacity duration-700 starting:opacity-0 in-data-[turn=over]:opacity-0';
  const said = document.createElement('p');
  said.setAttribute('role', 'status');
  said.dataset.turnWords = '';
  said.className =
    'pointer-events-none absolute inset-x-0 bottom-11 translate-y-2 px-4 text-center text-text opacity-0 transition-[opacity,translate] duration-ui data-on:translate-y-0 data-on:opacity-100 phone:bottom-23';
  const name = document.createElement('b');
  name.className = 'block text-[2.125rem] leading-[1.15] font-extrabold tracking-tight phone:text-[1.625rem]';
  const line = document.createElement('span');
  line.className = 'mt-1 block text-[1.0625rem] font-medium text-(--scene-beam) phone:text-[0.9375rem]';
  said.append(name, ' ', line);
  const skip = document.createElement('button');
  skip.type = 'button';
  skip.textContent = 'Skip';
  skip.dataset.turnSkip = '';
  skip.dataset.cursor = 'ahead';
  skip.className =
    'plate absolute right-6 bottom-7 min-h-11 min-w-11 items-center justify-center px-3.5 font-sans text-[0.9375rem] font-semibold text-text transition-colors duration-ui hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-soft phone:right-1/2 phone:bottom-6 phone:translate-x-1/2';
  slot.append(shade, said, skip);

  let node: string | undefined;
  let saidAt = 0;
  /** Called on every frame, which also times the words: a busy browser may run no timer before the next island (#368). */
  const say = (island: string | undefined, now = 0) => {
    if (island !== node) {
      node = island;
      saidAt = now;
      said.removeAttribute('data-on');
      return;
    }
    const about = island === undefined ? undefined : words[island];
    if (!about || now - saidAt < WORDS_MS || said.hasAttribute('data-on')) return;
    name.textContent = about.name;
    // On a phone the years go to the next line together.
    line.textContent = about.line.replace(/(\d) to (?=\d)/, '$1\u00a0to\u00a0');
    said.toggleAttribute('data-on', true);
  };

  /** The buttons come back, and the focus with them. */
  const over = () => {
    if (page.dataset.turn !== 'on') return;
    stopListening();
    page.dataset.turn = 'over';
    say(undefined);
    const had = document.activeElement === skip;
    skip.remove();
    if (had && byKeyboard) document.getElementById('cluster-heading')?.focus({ preventScroll: true });
    if ($intro.get() === 'turn') $intro.set(undefined);
  };
  const dispose = () => {
    over();
    if (page.dataset.turn === undefined) return;
    delete page.dataset.turn;
    shade.remove();
    said.remove();
    deps.expose(0);
    deps.glare.value = 1;
  };

  /** When it was ended early. */
  let stopped: number | undefined;
  let time = 0;
  let last: number | undefined;
  const end = () => {
    stopped ??= last ?? 0;
    over();
  };

  const listening = new AbortController();
  const options = { capture: true, passive: true, signal: listening.signal };
  const onSkip = (target: EventTarget | null) => target instanceof Node && skip.contains(target);
  skip.addEventListener('click', end);
  // Not on `Skip`: gone already, the click that follows would press the button that comes back under it.
  document.addEventListener(
    'pointerdown',
    ({ target }) => {
      if (!onSkip(target)) end();
    },
    options,
  );
  document.addEventListener('wheel', end, options);
  window.addEventListener(
    'keydown',
    (event) => {
      if (KEYS_KEPT.includes(event.key) || event.isComposing) return;
      if (onSkip(event.target) && (event.key === 'Enter' || event.key === ' ')) return;
      // Before the page's own, which would also clear a filter.
      if (event.key === 'Escape') event.preventDefault();
      end();
    },
    { capture: true, signal: listening.signal },
  );
  const stops = [
    onOther(end),
    $intro.listen((what) => {
      if (what !== 'turn') end();
    }),
    // Turned on on the way: home at once.
    $reducedMotion.listen((reduced) => {
      if (!reduced) return;
      end();
      stopped = -Infinity;
    }),
  ];
  const stopListening = () => {
    listening.abort();
    for (const stop of stops) stop();
  };

  page.dataset.turn = 'on';
  skip.focus({ preventScroll: true });

  const eye = camera.clone();
  const was = camera.clone();
  return {
    dispose,
    frame: (now) => {
      if (page.dataset.turn === undefined) return () => undefined;
      time += Math.min((now - (last ?? now)) / 1000, FRAME_S);
      last = now;
      const pose = plan.at(time);
      const gone = stopped === undefined ? 0 : still ? 1 : soft((now - stopped) / BACK_MS);
      const share = pose.share * (1 - gone);
      if (gone >= 1 || time >= plan.seconds) {
        dispose();
        deps.done();
        return () => undefined;
      }
      if (stopped === undefined) {
        say(pose.node, now);
        if (time > plan.seconds / 2 && pose.share < 1 - soft(BUTTONS)) over();
      }
      deps.beam(Math.PI / 2 - pose.angle, share);
      deps.expose(-share * (DARKER.near - DARKER.back * Math.min(1, pose.zoom - 1)));

      deps.glare.value = 1 - share;

      was.position.copy(camera.position);
      was.quaternion.copy(camera.quaternion);
      was.zoom = camera.zoom;
      const { eye: at, look } = eyeOf(pose, layout, upright);
      eye.position.set(...at);
      eye.lookAt(...look);
      camera.position.lerp(eye.position, share);
      camera.quaternion.slerp(eye.quaternion, share);
      camera.zoom *= 1 + share * (pose.zoom - 1);
      camera.updateProjectionMatrix();
      return () => {
        camera.position.copy(was.position);
        camera.quaternion.copy(was.quaternion);
        camera.zoom = was.zoom;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
      };
    },
  };
}
