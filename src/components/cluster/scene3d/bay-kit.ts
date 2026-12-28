import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DataTexture,
  DodecahedronGeometry,
  Float32BufferAttribute,
  LinearFilter,
  Mesh,
  MeshStandardMaterial,
  Points,
  PointsMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
} from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import { merged, shining, type Part } from './geometry';

import type { Sweep } from './sweep';
import type { Material, Texture } from 'three';

/** What everything in the bay (stage-8 #339) and the landmarks (#343) are made with: colors, materials, and how it fades in. */

/** Their tokens are `--scene-<name>` (tokens.css). */
export const BAY_COLORS = [
  'trunk',
  'foam',
  'bulb-glow',
  'bay-sand',
  'bay-cliff',
  'bay-cliff-dark',
  'bay-grass',
  'bay-grass-dark',
  'bay-hills-low',
  'bay-hills-top',
  'bay-ridge-low',
  'bay-ridge-top',
  'bay-pine',
  'bay-pine-top',
  'bay-wall',
  'bay-wall-dark',
  'bay-roof',
  'bay-roof-red',
  'bay-window',
  'bay-stone',
  'bay-stone-cold',
  'bay-stone-warm',
  'bay-buoy',
  'bay-buoy-band',
  'bay-lamp-port',
  'bay-lamp-starboard',
  'bay-sun',
  'bay-flare',
  'bay-flare-near',
  'bay-sun-path',
  'bay-fog-warm',
  'bay-fog-dim',
  'bay-fog',
  'bay-star',
  'bay-timber',
  'bay-timber-dark',
  'bay-timber-light',
  'bay-sail',
  'bay-lantern',
  'bay-cave',
  'bay-cave-green',
  'bay-cave-dark',
  'bay-cave-deep',
  'bay-cave-inside',
  'bay-cave-glow',
  'bay-tent',
  'bay-tent-door',
  'bay-flame',
  'bay-fire',
  'bay-boat',
  'bay-boat-inside',
  'bay-glass',
  'bay-glass-glow',
  'bay-cork',
  'bay-paper',
  'bay-ribbon',
  'bay-bottle-glow',
] as const;
export type BayPaint = Record<(typeof BAY_COLORS)[number], string>;

/** Reads such colors from `el`'s computed style, as `readPalette` does the scene's. */
export function readPaint<Name extends string>(el: Element, names: readonly Name[]): Record<Name, string> {
  const style = getComputedStyle(el);
  return Object.fromEntries(
    names.map((name) => [name, style.getPropertyValue(`--scene-${name}`).trim()]),
  ) as Record<Name, string>;
}

export const box = (x: number, y: number, z: number) => new BoxGeometry(x, y, z);
export const ball = (x: number, y = x, z = x) => new SphereGeometry(1, 10, 6).scale(x, y, z);
export const stone = (size: number) => new DodecahedronGeometry(size, 0);
export const pole = (top: number, bottom: number, height: number, sides = 6) =>
  new CylinderGeometry(top, bottom, height, sides);

/** A color between two, as CSS. */
export const blend = (from: string, to: string, share: number) =>
  `#${new Color(from).lerp(new Color(to), share).getHexString()}`;

/** A picture that `draw` paints. */
export function painted(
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

/** A speech bubble over something that floats or stands in the harbor, with its tail at the middle: `width` by 150. */
export const speech = (
  text: string,
  width: number,
  paint: Record<'booth-paper' | 'booth-ink', string>,
): CanvasTexture =>
  painted(width, 150, (pen) => {
    const middle = width / 2;
    pen.fillStyle = paint['booth-paper'];
    pen.beginPath();
    pen.roundRect(4, 4, width - 8, 104, 34);
    pen.moveTo(middle - 30, 104);
    pen.lineTo(middle, 146);
    pen.lineTo(middle + 30, 104);
    pen.fill();
    pen.fillStyle = paint['booth-ink'];
    pen.font = 'bold 56px Inter, system-ui, sans-serif';
    pen.fillText(text, middle, 59);
  });

/** A wide soft glow: the harbor's own is small and bright in the middle. */
function haloOf(size = 128): DataTexture {
  const data = new Uint8Array(size * size * 4).fill(255);
  const middle = (size - 1) / 2;
  for (let i = 0; i < size * size; i++) {
    const off = Math.min(1, Math.hypot((i % size) - middle, Math.floor(i / size) - middle) / middle);
    data[i * 4 + 3] = 255 * (1 - off) ** 2 * (1 + 0.6 * off);
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** How many pixels a point is of a unit, against a sprite: three.js leaves the lens (42 degrees) out of a point's size. */
const POINT = 1 / Math.tan((21 * Math.PI) / 180);

interface KitDeps<Paint> {
  paint: Paint;
  /** The harbor's soft round glow. */
  glow: Texture;
  /** Adds the lighthouse's light to a solid thing's shader (#332). */
  onLand: Sweep['onLand'];
}
export type Kit = ReturnType<typeof createKit<BayPaint>>;

export function createKit<Paint>({ paint, glow, onLand }: KitDeps<Paint>) {
  const owned = new Set<{ dispose: () => void }>();
  /** How much of the bay shows, from 0 to 1. */
  const shown = { value: 0 };
  const own = <T extends { dispose: () => void }>(resource: T): T => {
    owned.add(resource);
    return resource;
  };
  /** Lets a material fade in dot by dot, so that nothing has to be see-through, and no shader is made twice. */
  const fades = <T extends Material>(
    material: T,
    before?: (shader: Parameters<Sweep['onLand']>[0]) => void,
  ): T => {
    material.onBeforeCompile = (shader) => {
      before?.(shader);
      shader.uniforms.shown = shown;
      shader.fragmentShader = `uniform float shown;\n${shader.fragmentShader.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
if (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) >= shown) discard;`,
      )}`;
    };
    return own(material);
  };
  const solid = (look: ConstructorParameters<typeof MeshStandardMaterial>[0]) =>
    fades(new MeshStandardMaterial({ flatShading: true, ...look }), onLand);
  const dry = solid({ vertexColors: true, roughness: 0.95 });
  const halo = own(haloOf());
  return {
    paint,
    shown,
    own,
    fades,
    solid,
    dry,
    wet: solid({ vertexColors: true, roughness: 0.45, metalness: 0.05 }),
    halo,
    mesh: (parts: readonly Part[], material: Material = dry) => new Mesh(own(merged(parts)), material),
    /** A light in the air, which no haze dims; `soft` is a wide one. */
    light: (color: string, size: number | [number, number], at: Vec3, opacity: number, soft = false) => {
      const sprite = new Sprite(
        fades(new SpriteMaterial({ ...shining(soft ? halo : glow, color, opacity), fog: false })),
      );
      const [wide, tall] = typeof size === 'number' ? [size, size] : size;
      sprite.scale.set(wide, tall, 1);
      sprite.position.set(...at);
      return sprite;
    },
    /** Many lights of one size in one draw: their places and colors can change. */
    lights: (lights: readonly { at: Vec3; color: string; bright?: number }[], size: number) => {
      const geometry = own(new BufferGeometry());
      const colors = lights.flatMap(({ color, bright = 1 }) =>
        new Color(color).multiplyScalar(bright).toArray(),
      );
      geometry.setAttribute(
        'position',
        new Float32BufferAttribute(
          lights.flatMap(({ at }) => at),
          3,
        ),
      );
      geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
      const look = { ...shining(glow, 'white', 1), vertexColors: true, fog: false, size: size * POINT };
      const points = new Points(geometry, fades(new PointsMaterial(look)));
      points.frustumCulled = false;
      return points;
    },
    dispose: () => {
      for (const resource of owned) resource.dispose();
      owned.clear();
    },
  };
}
