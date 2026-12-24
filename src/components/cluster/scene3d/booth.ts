import {
  BoxGeometry,
  CanvasTexture,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector3,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';

import { BOOTH_NODE, BOOTH_SERVICE } from '@/lib/commands/booth';
import { BOOTH_SCALE, boothPlace } from '@/lib/scene/booth-place';
import type { SceneLayout, Vec3 } from '@/lib/scene/layout';
import { objectCommand, type SceneObject } from '@/lib/scene/objects';
import { $booth } from '@/lib/state/booth';
import { $snapshot } from '@/lib/state/snapshot-loader';

import { createKit, readPaint } from './bay-kit';
import {
  BOOTH_COLORS,
  deck,
  ELBOW,
  forearm,
  ITEMS,
  lights,
  person,
  screen,
  stand,
  type BoothPaint,
  type Item,
  type Painted,
} from './booth-parts';

import type { SceneObjects } from './build';
import type { View } from './motion';

/**
 * My booth on `personal` (stage-8 #344): me at a stall on a deck beside the pier, with what I hand out on the counter.
 * A lazy chunk that loads after the landmarks; without it the command prints my links. The scene moves the camera
 * (`follow` in Scene3D) and shows the cards (`BoothCard`); all else about the booth is here.
 */

export const BOOTH_KEY = `service:${BOOTH_SERVICE}`;
/** Where the camera stands at the counter and looks, from the middle of the stall. My card takes the rest of the picture. */
const VIEW: Record<'desk' | 'phone', { position: Vec3; target: Vec3 }> = {
  desk: { position: [-1.2, 3.3, 9.8], target: [1.5, 2.35, 0.4] },
  phone: { position: [-1.4, 2.8, 11], target: [0.1, 0.2, 0.4] },
};
/** Zoomed out this far from what the camera turns around, it fades, over this many units more: there the whole harbor shows. */
const FAR = { from: 130, over: 15 };
/** I wave for this long, every so often, in seconds. */
const WAVE = { every: 7, lasts: 1.8 };

export interface Booth {
  part: Object3D;
  /** What a click on it picks. */
  keys: ReadonlyMap<Object3D, string>;
  /** Its row in the scene's keyboard list. */
  row: SceneObject;
  show: () => void;
  /** How much of it shows, from 0 to 1. */
  fade: (share: number) => void;
  /** The camera is this far from what it turns around; true if the booth came or went, and its shadow with it. */
  look: (away: number) => boolean;
  /** Moves the wave on by this many seconds, none under reduced motion. */
  step: (dt: number) => void;
  /** The keyboard list or the pointer is on it. */
  focus: (key: string | undefined) => void;
  /** The camera at the counter. */
  view: () => View;
  /** The visitor comes to the counter, or leaves it. */
  visit: (there: boolean) => void;
  /** A click at the counter. */
  pick: (key: string | undefined) => void;
  dispose: () => void;
}

type Harbor = Pick<SceneObjects, 'nodes' | 'outlines' | 'glow' | 'onLand'>;

/** A picture of `text` that `draw` paints. */
function painted(
  width: number,
  height: number,
  draw: (pen: CanvasRenderingContext2D) => void,
): CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [width, height];
  const pen = canvas.getContext('2d');
  if (pen) {
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    draw(pen);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function buildBooth({
  layout,
  objects,
  paint,
  shadows,
  phone,
}: {
  layout: SceneLayout;
  objects: Harbor;
  paint: BoothPaint;
  shadows: boolean;
  phone: boolean;
}): Booth | undefined {
  const place = boothPlace(layout);
  const island = objects.nodes.get(BOOTH_NODE);
  if (!place || !island) return undefined;
  const kit = createKit({ paint, glow: objects.glow, onLand: objects.onLand });
  const solid = kit.solid({ vertexColors: true, roughness: 0.75 });
  const lit = kit.fades(new MeshBasicMaterial({ vertexColors: true }));
  // The lanterns' light, without one more light in the scene: a share of each color shines by itself.
  const near = kit.fades(
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.9, flatShading: true }),
    (shader) => {
      objects.onLand(shader);
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vec3(0.5, 0.42, 0.34);',
      );
    },
  );
  const group = new Group();
  group.position
    .set(...place.at)
    .sub(new Vector3(...(layout.nodes.find(({ name }) => name === BOOTH_NODE)?.position ?? [0, 0, 0])));
  group.rotation.y = place.angle;
  group.scale.setScalar(BOOTH_SCALE);
  const add = (to: Object3D, parts: readonly Painted[], material: Material, still = true) => {
    const mesh = kit.mesh(
      parts.map((part) => ({ ...part, color: paint[`booth-${part.color}`] })),
      material,
    );
    mesh.castShadow = shadows && still && material !== lit;
    // Under the awning a shadow would hide my face.
    mesh.receiveShadow = shadows && material === solid;
    to.add(mesh);
    return mesh;
  };
  add(group, deck(), solid);
  add(group, stand(), near);
  add(group, [...lights(), ...screen()], lit);
  // I move all the time, and shadows are drawn only when something of the harbor's does.
  const me = new Group();
  add(me, person(), near, false);
  const wave = new Group();
  wave.name = 'wave';
  wave.position.set(...ELBOW);
  add(wave, forearm(), near, false);
  me.add(wave);
  group.add(me);
  const keys = new Map<Object3D, string>([[group, BOOTH_KEY]]);
  for (const [name, parts] of Object.entries<() => Painted[]>(ITEMS))
    keys.set(add(group, parts(), near), `booth:${name}`);
  // The whole stall counts as me, except what's on the counter (`pick.ts`).
  const target = new Mesh(
    kit.own(new BoxGeometry(7.5, 5.6, 5.4)),
    kit.own(new MeshBasicMaterial({ visible: false })),
  );
  target.userData.decor = true;
  target.position.set(0, 2.2, 0.6);
  group.add(target);

  const bubble = kit.own(
    painted(320, 150, (pen) => {
      pen.fillStyle = paint['booth-paper'];
      pen.beginPath();
      pen.roundRect(4, 4, 312, 104, 34);
      pen.moveTo(130, 104);
      pen.lineTo(160, 146);
      pen.lineTo(190, 104);
      pen.fill();
      pen.fillStyle = paint['booth-ink'];
      pen.font = 'bold 56px Inter, system-ui, sans-serif';
      pen.fillText('Say hi!', 160, 59);
    }),
  );
  const hi = new Sprite(
    kit.fades(new SpriteMaterial({ map: bubble, sizeAttenuation: false, depthTest: false, fog: false })),
  );
  hi.name = 'say-hi';
  // It keeps its size from afar, where the stall is small, so it's what a visitor clicks.
  hi.userData.picks = true;
  hi.center.set(0.5, 0);
  hi.position.set(0, 5.1, 0.6);
  hi.renderOrder = 5;
  group.add(hi);
  const sign = kit.own(
    painted(512, 112, (pen) => {
      pen.fillStyle = paint['booth-sign'];
      pen.fillRect(0, 0, 512, 112);
      pen.fillStyle = paint['booth-sign-text'];
      pen.font = 'bold 68px "JetBrains Mono", ui-monospace, monospace';
      pen.fillText(`svc/${BOOTH_SERVICE}`, 256, 60);
    }),
  );
  const board = new Mesh(
    kit.own(new PlaneGeometry(2.72, 0.5)),
    kit.fades(new MeshBasicMaterial({ map: sign })),
  );
  board.position.set(0, 3.98, 2.26);
  group.add(board);

  const outline = objects.outlines.get(BOOTH_NODE);
  let raised = 0;
  let away = 0;
  let time = 0;
  const shown = () => raised * (1 - Math.min(1, Math.max(0, (away - FAR.from) / FAR.over)));
  const look = (out: number) => {
    away = out;
    kit.shown.value = shown();
    const [was, now] = [group.visible, away < FAR.from + FAR.over];
    group.visible = now;
    return was !== now;
  };
  const step = (dt: number) => {
    time += dt;
    const now = time % WAVE.every;
    const share = now < WAVE.lasts ? Math.sin((now / WAVE.lasts) * Math.PI) : 0;
    wave.rotation.z = share && share * Math.sin(now * 11) * 0.32;
    me.rotation.y = Math.sin(time * 0.6) * 0.04;
  };
  const focus = (key: string | undefined) => {
    const size = key === BOOTH_KEY || key?.startsWith('booth:') ? 1.25 : 1;
    hi.scale.set(0.075 * size, 0.035 * size, 1);
  };
  const spot = (at: Vec3) => group.localToWorld(new Vector3(...at));
  step(0);
  focus(undefined);
  return {
    part: group,
    keys,
    row: {
      key: BOOTH_KEY,
      command: objectCommand(BOOTH_KEY) ?? '',
      label: `Sohan's booth, on ${BOOTH_NODE}`,
      name: `svc/${BOOTH_SERVICE}`,
      detail: `Sohan's booth, on ${BOOTH_NODE}`,
    },
    show: () => {
      island.add(group);
      // Until a frame is drawn it would pick as if it stood in the middle of the scene, with a bubble all over it.
      group.updateWorldMatrix(true, true);
    },
    fade: (share) => {
      raised = share;
      kit.shown.value = shown();
    },
    look,
    step,
    focus,
    view: () => {
      group.updateWorldMatrix(true, false);
      const { position, target } = VIEW[phone ? 'phone' : 'desk'];
      return { position: spot(position), target: spot(target) };
    },
    visit: (there) => {
      hi.visible = !there;
      // The adapter says when it shows.
      if (outline) outline.material.visible = !there;
    },
    pick: (key) => {
      if (key === BOOTH_KEY) $booth.set('hello');
      if (!key?.startsWith('booth:')) return;
      const item = key.slice('booth:'.length) as Item;
      if (item !== 'github' && item !== 'linkedin') {
        $booth.set(item);
        return;
      }
      const snapshot = $snapshot.get();
      if (snapshot.status === 'ready') window.open(snapshot.data.profile.links[item], '_blank', 'noopener');
    },
    dispose: () => {
      group.removeFromParent();
      kit.dispose();
    },
  };
}

/** Draws it for a harbor that shows, with its shaders and its fonts ready. */
export async function raiseBooth({
  objects,
  renderer,
  camera,
  canvas,
  ...rest
}: {
  layout: SceneLayout;
  objects: Harbor & Pick<SceneObjects, 'scene'>;
  renderer: Pick<WebGLRenderer, 'compileAsync'>;
  camera: Parameters<WebGLRenderer['compileAsync']>[1];
  canvas: Element;
  shadows: boolean;
  phone: boolean;
}): Promise<Booth | undefined> {
  // The sign is painted once, so not in a font that's still on its way. Without it the next one will do.
  await Promise.all(
    ['bold 68px "JetBrains Mono"', 'bold 56px Inter'].map((font) => document.fonts.load(font)),
  ).catch(() => undefined);
  const paint = readPaint(
    canvas,
    BOOTH_COLORS.map((name) => `booth-${name}` as const),
  );
  const booth = buildBooth({ ...rest, objects, paint });
  if (!booth) return undefined;
  try {
    await renderer.compileAsync(booth.part, camera, objects.scene);
  } catch (error) {
    booth.dispose();
    throw error;
  }
  return booth;
}
