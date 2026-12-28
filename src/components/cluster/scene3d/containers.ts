import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  DynamicDrawUsage,
  EdgesGeometry,
  Group,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three';

import type { PodPhase } from '@/lib/content/cluster';
import { easeInOutCubic, easeOutCubic } from '@/lib/scene/motion';

import { fading, merged, type Part, shining } from './geometry';

import type { Palette } from './palette';
import type { BufferGeometry, Texture } from 'three';

/**
 * Pods as the concept's containers (stage-8 #308): one shape in grays that takes each pod's status color, the
 * smoke of the failing ones, and the orange light a selected one rises on.
 */

/** The concept's container, in a mesh whose scale is the pod's size (2.32 there), with its middle in the middle. */
const SHARE = 1.12 / 2.32;
/** A container on a past island is this much of that island's gray. */
const PAST = 0.45;
/** Every material glows this much in its own color. */
const GLOW = 0.09;
const PUFFS = 7;
/** The most containers that smoke at once: four islands of twelve. */
const SMOKING = 48;
/** How fast a puff goes from the container to nothing, in lives a second. */
const RISE = 0.28;

/** A share of the status color, as a gray. */
const shade = (percent: number) => `hsl(0, 0%, ${String(percent)}%)`;
const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);

function containerShape(): BufferGeometry {
  const parts: Part[] = [
    { geometry: box(3, 1.9, 1.9), color: shade(100), at: [0, 1, 0] },
    { geometry: box(3.1, 0.14, 2), color: shade(54), at: [0, 0.07, 0] },
  ];
  for (let i = -4; i <= 4; i++) {
    parts.push({ geometry: box(0.1, 1.6, 2), color: shade(66), at: [i * 0.32, 1, 0] });
  }
  for (const z of [-0.62, -0.22, 0.22, 0.62]) {
    parts.push({ geometry: box(0.06, 1.65, 0.08), color: shade(87), at: [1.53, 1, z] });
  }
  for (const z of [-0.6, 0.6]) {
    parts.push({ geometry: box(2.7, 0.03, 0.1), color: shade(74), at: [0, 1.97, z] });
  }
  return merged(parts).scale(SHARE, SHARE, SHARE).translate(0, -0.5, 0);
}

interface Containers {
  shape: BufferGeometry;
  /** The box around one, for the keyboard's focus. */
  edges: BufferGeometry;
  /** A pod's look in a phase; on a past island it's grayer. Shared by every pod that looks the same. */
  material: (phase: PodPhase, past: boolean) => MeshStandardMaterial;
  /** Under the selected container, from its place to where it hangs. */
  shaft: Mesh;
  smoke: Smoke;
}

export interface Smoke {
  group: Group;
  /** The containers that smoke now. Called before a new one is painted red, so it can turn into that (#367). */
  show: (from: readonly Mesh[]) => void;
  /** Moves the smoke on, and with its containers; by 0 with motion off, which ends what breaks. */
  step: (seconds: number) => void;
}

export function containerKit(
  palette: Palette,
  glow: Texture,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Containers {
  // The concept's status colors; the game's phases share them (stage-6 design §5).
  const colors: Record<PodPhase, string> = {
    Running: palette.running,
    Pending: palette.pending,
    ContainerCreating: palette.pending,
    Completed: palette.completed,
    Terminating: palette.failed,
    CrashLoopBackOff: palette.failed,
  };
  const materials = new Map<string, MeshStandardMaterial>();
  const material = (phase: PodPhase, past: boolean) => {
    const key = `${colors[phase]}/${String(past)}`;
    let found = materials.get(key);
    if (!found) {
      const color = new Color(colors[phase]);
      if (past) color.lerp(new Color(palette.pastPod), PAST);
      found = own(new MeshStandardMaterial({ vertexColors: true, color, roughness: 0.55 }));
      found.emissive.copy(color).multiplyScalar(GLOW);
      materials.set(key, found);
    }
    return found;
  };

  const frame = new BoxGeometry(3.2 * SHARE, 2.05 * SHARE, 2.1 * SHARE).translate(0, -0.02, 0);
  const edges = own(new EdgesGeometry(frame));
  frame.dispose();

  const shaft = new Mesh(
    // Square, and 1 high from the bottom up, so its scale is how high the container hangs.
    own(new CylinderGeometry(2.04, 2.52, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0)),
    own(
      new MeshBasicMaterial({
        color: palette.edgeSelected,
        transparent: true,
        opacity: 0.4,
        toneMapped: false,
        side: DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  shaft.scale.z = 0.72;
  shaft.visible = false;

  return { shape: own(containerShape()), edges, material, shaft, smoke: smokeFrom(palette, glow, own) };
}

/** How a pod breaks (#367), in seconds: it flashes, turns red after that, and its smoke grows meanwhile. */
const BREAK = { flash: 0.12, red: 0.9, smoke: 1.5 };

interface Break {
  age: number;
  /** What it was painted before, its paint while it breaks, and the one it has after. */
  from: MeshStandardMaterial;
  mix: MeshStandardMaterial;
  to: MeshStandardMaterial;
}

/**
 * All the smoke in one draw, each puff with its own fade, and a red glow on each container. One that breaks while it's
 * drawn shakes, flashes, and turns red as its smoke grows; with no time passing (motion off) it's just broken.
 */
function smokeFrom(
  palette: Palette,
  glow: Texture,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Smoke {
  const group = new Group();
  const shape = own(new IcosahedronGeometry(0.42, 0));
  const fade = new InstancedBufferAttribute(new Float32Array(SMOKING * PUFFS), 1);
  fade.setUsage(DynamicDrawUsage);
  shape.setAttribute('fade', fade);
  const material = own(
    new MeshStandardMaterial({
      color: palette.smoke,
      flatShading: true,
      transparent: true,
      depthWrite: false,
    }),
  );
  const puffs = own(new InstancedMesh(shape, fading(material), SMOKING * PUFFS));
  puffs.instanceMatrix.setUsage(DynamicDrawUsage);
  // They move every frame, so three.js's idea of where they are would be wrong.
  puffs.frustumCulled = false;
  puffs.count = 0;
  group.add(puffs);
  const red = own(new SpriteMaterial(shining(glow, palette.smokeGlow, 0.85)));
  const halos: Sprite[] = [];
  let sources: readonly Mesh[] | undefined;
  const breaks = new Map<Mesh, Break>();
  const flash = new Color(palette.lamp);
  let time = 0;
  const matrix = new Matrix4();
  const at = new Vector3();
  const size = new Vector3();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);

  const start = (mesh: Mesh) => {
    const from = mesh.material as MeshStandardMaterial;
    const mix = own(from.clone());
    // A copy leaves this out, and with it the lighthouse's light (#332).
    // eslint-disable-next-line @typescript-eslint/unbound-method -- the same function, so no new program is made
    mix.onBeforeCompile = from.onBeforeCompile;
    breaks.set(mesh, { age: 0, from, mix, to: from });
  };
  const end = (mesh: Mesh, { mix, to }: Break) => {
    // Pods only ever turn around.
    mesh.rotation.x = mesh.rotation.z = 0;
    if (mesh.material === mix) mesh.material = to;
    mix.dispose();
    breaks.delete(mesh);
  };
  /** Paints and shakes one that breaks; how much of its smoke is there, from 0 to 1. */
  const breaking = (mesh: Mesh) => {
    const now = breaks.get(mesh);
    if (!now) return 1;
    const { age, from, mix } = now;
    // Whatever the scene painted it meanwhile is what it turns into.
    if (mesh.material !== mix) now.to = mesh.material as MeshStandardMaterial;
    if (age >= BREAK.smoke) {
      end(mesh, now);
      return 1;
    }
    mesh.material = mix;
    const hot = Math.min(1, age / BREAK.flash);
    const red = easeInOutCubic(Math.min(1, Math.max(0, age - BREAK.flash) / BREAK.red));
    for (const [part, share] of [
      ['color', 0.75],
      ['emissive', 0.45],
    ] as const)
      mix[part]
        .copy(from[part])
        .lerp(flash, hot * share)
        .lerp(now.to[part], red);
    const shake = Math.exp(-age * 5) * hot;
    mesh.rotation.x = Math.sin(age * 46) * 0.1 * shake;
    mesh.rotation.z = Math.sin(age * 38 + 1) * 0.13 * shake;
    return easeOutCubic(age / BREAK.smoke);
  };

  const place = () => {
    sources?.forEach((source, i) => {
      const { position, scale } = source;
      const grown = breaking(source);
      const unit = scale.x * SHARE;
      const bottom = position.y - scale.x / 2;
      for (let n = 0; n < PUFFS; n++) {
        const puff = i * PUFFS + n;
        const t = (time + n / PUFFS) % 1;
        at.set(
          position.x + (Math.sin(t * 5 + puff) * 0.5 + t * 3.4) * unit,
          bottom + (2 + t * 6) * unit,
          position.z + Math.cos(t * 4 + puff) * 0.4 * unit,
        );
        turn.setFromAxisAngle(up, t * 3);
        puffs.setMatrixAt(puff, matrix.compose(at, turn, size.setScalar((1.4 + t * 3.6) * unit * grown)));
        fade.setX(puff, 0.9 * Math.min(1, t * 6) * (1 - t));
      }
      halos[i]?.position.set(position.x, bottom + 1.6 * unit, position.z);
      halos[i]?.scale.setScalar(7 * unit * grown);
    });
    if (!sources?.length) return;
    puffs.instanceMatrix.needsUpdate = true;
    fade.needsUpdate = true;
  };

  return {
    group,
    show: (from) => {
      // What failed before the scene was there has long been red.
      if (sources) for (const mesh of from) if (!sources.includes(mesh)) start(mesh);
      for (const [mesh, now] of breaks) if (!from.includes(mesh)) end(mesh, now);
      sources = from.slice(0, SMOKING);
      puffs.count = sources.length * PUFFS;
      while (halos.length < sources.length) {
        const halo = new Sprite(red);
        halos.push(halo);
        group.add(halo);
      }
      halos.forEach((halo, i) => {
        halo.visible = i < from.length;
      });
      place();
    },
    step: (seconds) => {
      time += seconds * RISE;
      for (const now of breaks.values()) now.age += seconds || Infinity;
      place();
    },
  };
}
