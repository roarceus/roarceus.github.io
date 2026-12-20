import {
  AdditiveBlending,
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
import { POD } from '@/lib/scene/places';

import { merged, type Part } from './geometry';

import type { Palette } from './palette';
import type { Object3D, Texture, BufferGeometry } from 'three';

/**
 * Pods as the concept's containers (stage-8 #308): one shape in grays that takes each pod's status color, the
 * smoke of the failing ones, and the orange light a selected one rises on.
 */

/** The concept's container, in a mesh whose scale is the pod's size, with its middle in the middle. */
const SHARE = 1.12 / POD.size;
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
  /** The containers that smoke now. */
  show: (from: readonly Object3D[]) => void;
  /** Moves the smoke on, and with its containers. */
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
    own(new CylinderGeometry(1.7, 2.1, 1, 4).rotateY(Math.PI / 4).translate(0, 0.5, 0)),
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

/** All the smoke in one draw, each puff with its own fade, and a red glow on each container. */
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
  // three.js fades a whole material, not one instance.
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float fade;\nvarying float puffFade;\n${shader.vertexShader.replace(
      '#include <begin_vertex>',
      '#include <begin_vertex>\npuffFade = fade;',
    )}`;
    shader.fragmentShader = `varying float puffFade;\n${shader.fragmentShader.replace(
      '#include <color_fragment>',
      '#include <color_fragment>\ndiffuseColor.a *= puffFade;',
    )}`;
  };
  const puffs = own(new InstancedMesh(shape, material, SMOKING * PUFFS));
  puffs.instanceMatrix.setUsage(DynamicDrawUsage);
  // They move every frame, so three.js's idea of where they are would be wrong.
  puffs.frustumCulled = false;
  puffs.count = 0;
  group.add(puffs);
  const red = own(
    new SpriteMaterial({
      map: glow,
      color: palette.smokeGlow,
      transparent: true,
      opacity: 0.85,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  );
  const halos: Sprite[] = [];
  let sources: readonly Object3D[] = [];
  let time = 0;
  const matrix = new Matrix4();
  const at = new Vector3();
  const size = new Vector3();
  const turn = new Quaternion();
  const up = new Vector3(0, 1, 0);

  const step = (seconds: number) => {
    time += seconds * RISE;
    sources.forEach(({ position, scale }, i) => {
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
        puffs.setMatrixAt(puff, matrix.compose(at, turn, size.setScalar((1.4 + t * 3.6) * unit)));
        fade.setX(puff, 0.9 * Math.min(1, t * 6) * (1 - t));
      }
      halos[i]?.position.set(position.x, bottom + 1.6 * unit, position.z);
      halos[i]?.scale.setScalar(7 * unit);
    });
    if (sources.length === 0) return;
    puffs.instanceMatrix.needsUpdate = true;
    fade.needsUpdate = true;
  };

  return {
    group,
    show: (from) => {
      sources = from.slice(0, SMOKING);
      puffs.count = sources.length * PUFFS;
      while (halos.length < sources.length) {
        const halo = new Sprite(red);
        halos.push(halo);
        group.add(halo);
      }
      halos.forEach((halo, i) => {
        halo.visible = i < sources.length;
      });
      step(0);
    },
    step,
  };
}
