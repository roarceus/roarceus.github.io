import {
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Object3D,
  type Texture,
  PerspectiveCamera,
  type WebGLRenderer,
} from 'three';

import type { Rect } from '@/lib/scene/declutter';
import { createDrift, eyeOf, type Drift } from '@/lib/scene/drift';
import type { ShipAt } from '@/lib/scene/hull';
import { freeArea, type Box, type Insets } from '@/lib/scene/insets';
import type { Arrangement, SceneLayout, Vec3 } from '@/lib/scene/layout';
import type { Clock } from '@/lib/scene/motion';
import { PLUNGER, PLUNGER_ROW } from '@/lib/scene/plunger-object';
import { $breakable } from '@/lib/state/controls';

import { box, createKit, pole, readPaint } from './bay-kit';
import { setLens, shiftView } from './camera';
import { inParts } from './parts';
import { speech } from './speech';

import type { SceneObjects } from './build';
import type { Part } from './geometry';
import type { View } from './motion';

/**
 * The plunger that breaks something (stage-8 #367): a box with a red handle on a small raft, which says "Don't press".
 * It drifts around the lighthouse (`lib/scene/drift.ts`), a lazy chunk that loads after the booth; without it the
 * button does the same. It only ever breaks: a press later it's up again, for the next one. The scene runs the command.
 */

export const PLUNGER_COLORS = [
  'booth-wood',
  'booth-wood-dark',
  'booth-counter',
  'booth-iron',
  'booth-paper',
  'booth-ink',
  'booth-deck',
  'booth-deck-dark',
  'plunger-handle',
] as const;
export type PlungerPaint = Record<(typeof PLUNGER_COLORS)[number], string>;

/** Next to the ship it's small. */
const SCALE = 0.8;
/** Its handle goes down, or up, in this long, in ms. */
const PRESS_MS = 260;
/** Its words get this long before the camera leaves, and it stays down this long after, while the pod breaks. */
const TOLD_MS = 1200;
const STAYS_MS = 2200;
/** How far the handle goes down, over what height all is handle, and how high the bubble is over the raft. */
const DOWN = 1.05;
const HANDLE = 1.8;
const OVER = 3.5;
/** It turns its front to the visitor at home, a little this way and that. */
const FRONT = 0.4;
/** The bubble as a share of the picture's height, how tall it is for its width, and its least width in pixels. */
const BUBBLE = { size: 0.098, tall: 150 / 420, least: 96 };
/** The names on the water make room again once it has moved this many pixels. */
const MOVED = 4;

export interface Plunger extends Pick<Drift, 'at' | 'solids' | 'stretch'> {
  part: Object3D;
  show: () => void;
  /** How much of it shows, from 0 to 1. */
  fade: (share: number) => void;
  /**
   * A click on it, or Enter on its row: it goes down, says so, and comes up again by itself. The camera waits for its
   * words; `moved` says whether the visitor went on to something else by then, and keeps it. With no pod left to break it
   * says that. Another click while it's down does nothing.
   */
  push: (run: (command: string) => Promise<void>, moved: () => boolean) => void;
  /** Drifts and rocks on by this many seconds, none under reduced motion; true when the names should make room again. */
  step: (dt: number, ship: ShipAt) => boolean;
  /** What the keyboard list or the pointer is on: it waits there. */
  focus: (key: string | undefined) => void;
  /** What it and its bubble cover in the picture, in pixels; nothing while the bubble is hidden. */
  covers: () => Rect | undefined;
  dispose: () => void;
}

interface PlungerDeps {
  layout: SceneLayout;
  objects: Pick<SceneObjects, 'cluster' | 'glow' | 'onLand'>;
  camera: PerspectiveCamera;
  arrangement: Arrangement;
  /** The picture, in pixels. */
  size: () => Box;
  /** The home view and what the cards cover, as they are now: it stays in the water that shows. */
  home: () => View;
  insets: () => Insets;
  clock: Pick<Clock, 'add'>;
  /** Asks for a frame: with motion off none comes by itself. */
  draw: () => void;
  random?: () => number;
}

/** The camera as it is at home, wherever the real one is. */
export function homeLens({ position, target }: View, box: Box, insets: Insets, arrangement: Arrangement) {
  const lens = new PerspectiveCamera();
  setLens(lens, box.width / box.height, arrangement);
  shiftView(lens, freeArea(box, insets), box);
  lens.position.copy(position);
  lens.lookAt(target);
  lens.updateMatrixWorld();
  return lens;
}

export function* buildPlunger({
  layout,
  objects,
  paint,
  camera,
  arrangement,
  size,
  home,
  insets,
  clock,
  draw,
  random,
}: PlungerDeps & { paint: PlungerPaint }): Generator<undefined, Plunger> {
  const kit = createKit({ paint, glow: objects.glow, onLand: objects.onLand });
  const wood = (name: keyof PlungerPaint, size: Vec3, at: Vec3): Part => ({
    geometry: box(...size),
    color: paint[name],
    at,
  });
  const down = { value: 0 };
  // Its front looks away from the sunset, so a share of each color shines by itself, as at my booth.
  const solid = kit.fades(
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.8, flatShading: true }),
    (shader) => {
      objects.onLand(shader);
      // The handle goes down in here, so the raft and it are one draw. The rod's foot stays in the box.
      shader.uniforms.down = down;
      shader.vertexShader =
        'uniform float down;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>\nif (position.y > ${HANDLE.toFixed(1)}) transformed.y -= down;`,
        );
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vec3(0.4, 0.34, 0.28);',
      );
    },
  );
  // three.js tells shaders apart by the text of `onBeforeCompile`, which is the same for all of the kit's.
  solid.customProgramCacheKey = () => PLUNGER;

  const group = new Group();
  group.scale.setScalar(SCALE);
  group.rotation.order = 'YXZ';
  const raft = kit.mesh(
    [
      wood('booth-counter', [2, 1.35, 1.5], [0, 0.78, 0]),
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map((z) => wood('booth-wood-dark', [0.24, 1.5, 0.24], [x * 0.95, 0.75, z * 0.7])),
      ),
      ...[0.5, 0.95].map((y) => wood('booth-wood-dark', [1.7, 0.05, 1.54], [0, y, 0])),
      wood('booth-wood-dark', [2.1, 0.16, 1.6], [0, 0.12, 0]),
      wood('booth-wood', [2.3, 0.2, 1.8], [0, 1.52, 0]),
      wood('booth-iron', [0.7, 0.14, 0.7], [0, 1.66, 0]),
      ...[-1.6, -0.8, 0, 0.8, 1.6].map((x, i) =>
        wood(i % 2 ? 'booth-deck' : 'booth-deck-dark', [0.76, 0.16, 3.2], [x, -0.08, 0]),
      ),
      // The barrels it floats on, and the wire into the water.
      ...[-1.1, 1.1].map((z): Part => ({
        geometry: pole(0.36, 0.36, 4, 8),
        color: paint['booth-iron'],
        at: [0, -0.4, z],
        turn: [0, 0, Math.PI / 2],
      })),
      {
        geometry: pole(0.07, 0.07, 1.6, 5),
        color: paint['booth-iron'],
        at: [1.75, 0.12, 0.3],
        turn: [0, 0, 1.5],
      },
      { geometry: pole(0.11, 0.11, 1.9), color: paint['booth-iron'], at: [0, 2, 0] },
      {
        geometry: pole(0.2, 0.2, 1.9, 8),
        color: paint['plunger-handle'],
        at: [0, 3, 0],
        turn: [0, 0, Math.PI / 2],
      },
    ],
    solid,
  );
  const say = (text: string) => kit.own(speech(text, 420, paint));
  const [warning, told, none] = [say("Don't press"), say('Told you!'), say('Nothing left!')];
  const bubble = new Sprite(
    kit.fades(
      new SpriteMaterial({
        map: warning,
        transparent: true,
        sizeAttenuation: false,
        depthTest: false,
        fog: false,
      }),
    ),
  );
  bubble.name = 'dont-press';
  bubble.userData.picks = true;
  bubble.center.set(0.5, 0);
  bubble.renderOrder = 5;
  // Only for the pointer, and never drawn: what's between the box, the handle, and the bubble is the plunger too (#396).
  const gap = new Mesh(kit.own(box(2.3, 2.1, 0.8)), kit.own(new MeshBasicMaterial({ visible: false })));
  gap.position.y = 2.6;
  gap.userData.decor = true;
  group.add(raft, bubble, gap);

  const point = new Vector3();
  const middle = layout.controlPlane.position;
  /** The bubble's width in the picture, against its distance: it keeps its size from afar, and is never too small to tap. */
  const width = () =>
    Math.max(
      BUBBLE.size,
      (BUBBLE.least * 2 * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, size().height),
    );
  yield;
  const drift = yield* createDrift(
    layout,
    arrangement,
    () => {
      const lens = homeLens(home(), size(), insets(), arrangement);
      const seen = (x: number, z: number) => {
        point.set(x, 1, z).project(lens);
        return [point.x, point.y] as const;
      };
      return eyeOf(lens.position, size(), seen, width() / 2);
    },
    random,
  );

  let focused = false;
  let time = 0;
  /** Where it was in the picture as the names last made room. */
  let placed: Rect | undefined;
  const grow = () => {
    const wide = (width() * (focused ? 1.25 : 1)) / SCALE;
    bubble.scale.set(wide, wide * BUBBLE.tall, 1);
  };
  const pose = () => {
    const { x, z } = drift.at();
    const hard = 1 + drift.stir() * 0.8;
    // A swell goes under it, with a slower one on top so it never repeats, and dips its front.
    const roll = Math.sin(time * 1.75) * 0.13 + Math.sin(time * 0.83 + 1) * 0.06;
    group.position.set(x, 0.42 + Math.sin(time * 1.75 + 1.2) * 0.2, z);
    group.rotation.set(
      Math.sin(time * 1.3 + 0.7) * 0.07 * hard,
      FRONT + Math.sin(time * 0.11) * 0.45,
      roll * hard,
    );
  };
  const covers = (): Rect | undefined => {
    if (!bubble.visible) return undefined;
    const { width: across, height } = size();
    const { x, z } = drift.at();
    const spot = (up: number) => {
      point.set(x, up, z).project(camera);
      return { x: ((point.x + 1) / 2) * across, y: ((1 - point.y) / 2) * height, front: point.z < 1 };
    };
    const [foot, top] = [spot(-0.4), spot((bubble.position.y + 0.4) * SCALE)];
    if (!foot.front) return undefined;
    const pixels = height / 2 / Math.tan((camera.fov * Math.PI) / 360);
    const say = bubble.scale.x * SCALE * pixels;
    // Up close the raft is wider than its bubble.
    const wide = Math.max(say, (4 * SCALE * pixels) / camera.position.distanceTo(group.position));
    const over = top.y - say * BUBBLE.tall;
    return { left: foot.x - wide / 2, top: over, width: wide, height: foot.y - over };
  };
  /** The lighthouse's tower is in front of the bubble. */
  const behind = () => {
    const { x, z } = drift.at();
    const reach = (bubble.scale.x * SCALE) / 2;
    return eyeOf(camera.position, size(), () => [0, 0], reach).behindTower(middle, x, z);
  };
  const handle = (share: number) => {
    down.value = DOWN * share;
    bubble.position.y = OVER - DOWN * share;
  };
  const press = (words: Texture) => {
    bubble.material.map = words;
    const goesUp = words === warning;
    clock.add({
      duration: PRESS_MS,
      apply: (share) => {
        handle(goesUp ? 1 - share : share);
      },
    });
    draw();
  };
  let isDown = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let gone = false;
  handle(0);
  grow();
  pose();
  return {
    part: group,
    at: drift.at,
    stretch: drift.stretch,
    solids: drift.solids,
    show: () => {
      objects.cluster.add(group);
      group.updateWorldMatrix(true, true);
    },
    fade: (share) => {
      kit.shown.value = share;
    },
    push: (run, moved) => {
      if (isDown) return;
      isDown = true;
      const { command } = PLUNGER_ROW;
      const breaks = $breakable.get();
      press(breaks ? told : none);
      // The terminal says it too, for who can't see the bubble.
      if (!breaks) void run(command);
      timer = setTimeout(() => {
        void (breaks ? run(`${command} --watch=${String(!moved())}`) : Promise.resolve()).then(() => {
          if (gone) return;
          timer = setTimeout(() => {
            isDown = false;
            press(warning);
          }, STAYS_MS);
        });
      }, TOLD_MS);
    },
    step: (dt, ship) => {
      time += dt;
      drift.step(dt, focused ? { ...ship, trip: true } : ship);
      grow();
      pose();
      const { material } = bubble;
      const hides = behind();
      // Without motion there's no fading either.
      const change = dt === 0 ? 1 : dt * 1.6;
      material.opacity = Math.min(1, Math.max(0, material.opacity + (hides ? -change : change)));
      bubble.visible = material.opacity > 0;
      const now = covers();
      const moved =
        !now !== !placed ||
        (now && placed && Math.hypot(now.left - placed.left, now.top - placed.top) > MOVED);
      if (moved) placed = now;
      return moved === true;
    },
    focus: (key) => {
      focused = key === PLUNGER;
      grow();
    },
    covers,
    dispose: () => {
      gone = true;
      clearTimeout(timer);
      group.removeFromParent();
      kit.dispose();
    },
  };
}

export async function raisePlunger({
  objects,
  renderer,
  canvas,
  ...rest
}: Omit<PlungerDeps, 'objects'> & {
  objects: PlungerDeps['objects'] & Pick<SceneObjects, 'scene'>;
  renderer: Pick<WebGLRenderer, 'compileAsync'>;
  canvas: Element;
}): Promise<Plunger> {
  // The bubble is painted once, so not in a font that's still on its way.
  await document.fonts.load('bold 56px Inter').catch(() => undefined);
  const plunger = await inParts(buildPlunger({ ...rest, objects, paint: readPaint(canvas, PLUNGER_COLORS) }));
  try {
    await renderer.compileAsync(plunger.part, rest.camera, objects.scene);
  } catch (error) {
    plunger.dispose();
    throw error;
  }
  return plunger;
}
