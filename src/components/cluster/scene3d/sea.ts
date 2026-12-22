import {
  Color,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Vector2,
} from 'three';

import type { Palette } from './palette';
import type { Sweep } from './sweep';

/** The sea and the sky at dusk (stage-8 #307), as the concept draws them. The waves move in the shader. */

/** The sky's radius: the camera must see this far (`setLens`). */
export const SKY = 600;
/** The sea: its radius at least, how far past the outermost island it goes, its grid, and its place. */
const SEA = { least: 168, past: 45, cells: 130, y: -0.55, z: -12 };
/** How fast the waves go, as a share of time. */
const TIDE = 1.1;
/** Rows between two of the sky's colors, so it blends smoothly. */
const BLEND = 4;
/** How high the water is at a spot of the sea, in the shader: a barge's foam lies on it too (#308). */
export const swell = (at: string) => `.2 * sin(${at}.x * .55 + ${at}.z * .3 + tide)
  + .17 * sin(${at}.z * .8 - ${at}.x * .25 + tide * 1.3)
  + .12 * sin(${at}.x * 1.7 + ${at}.z * 1.3)`;
const WAVES = `vec3 transformed = position;
transformed.y += ${swell('position')};`;
/** Where the sea's middle is. */
export const SEA_AT: [number, number, number] = [0, SEA.y, SEA.z];

/** Where the waves are, for the shaders. */
export interface Tide {
  value: number;
}

type SeaPalette = Pick<
  Palette,
  'sea' | 'haze' | 'skyTop' | 'skyHigh' | 'skyLow' | 'skyDusk' | 'skySunset' | 'skyGlow'
>;

export interface Sea {
  group: Group;
  tide: Tide;
  /** Moves the waves on by this many seconds. */
  flow: (seconds: number) => void;
}

/** `reach` is how far the outermost island is from the middle. */
export function buildSea(
  palette: SeaPalette,
  reach: number,
  /** Adds the lighthouse's light to the water's shader (#332). */
  light: Sweep['onWater'],
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Sea {
  const group = new Group();

  // The concept's stops: 0 is straight up and 0.5 the horizon. The sunset shows just past the sea's edge.
  const stops: [number, string][] = [
    [0, palette.skyTop],
    [0.38, palette.skyHigh],
    [0.45, palette.skyLow],
    [0.49, palette.skyDusk],
    [0.515, palette.skySunset],
    [0.54, palette.skyGlow],
    [0.56, palette.haze],
    [1, palette.haze],
  ];
  const rows = stops.flatMap(([at, paint], i) => {
    const [next, then] = stops[i + 1] ?? [at, paint];
    const last = i === stops.length - 1;
    return Array.from({ length: last ? 1 : BLEND }, (_, step) => ({
      at: at + ((next - at) * step) / BLEND,
      color: new Color(paint).lerp(new Color(then), step / BLEND),
    }));
  });
  // From the top down, a lathe's faces point inwards, where the camera is.
  const dome = own(
    new LatheGeometry(
      rows.map(({ at }) => new Vector2(SKY * Math.sin(at * Math.PI), SKY * Math.cos(at * Math.PI))),
      24,
    ),
  );
  const height = dome.getAttribute('position').count / rows.length;
  dome.setAttribute(
    'color',
    new Float32BufferAttribute(
      // A lathe goes around point by point, so every turn has all the rows.
      Array.from({ length: height }, () => rows.flatMap(({ color }) => color.toArray())).flat(),
      3,
    ),
  );
  const sky = new Mesh(
    dome,
    own(new MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false })),
  );

  const radius = Math.max(SEA.least, reach + SEA.past);
  const grid = own(new PlaneGeometry(2 * radius, 2 * radius, SEA.cells, SEA.cells).rotateX(-Math.PI / 2));
  // A round sea, so the sunset shows past its edge from above.
  const position = grid.getAttribute('position');
  const index = [...(grid.index?.array ?? [])];
  grid.setIndex(
    index.filter((_, i) => {
      const corner = index[i - (i % 3)] ?? 0;
      return Math.hypot(position.getX(corner), position.getZ(corner)) < radius - 2;
    }),
  );
  const tide: Tide = { value: 0 };
  const water = own(
    new MeshStandardMaterial({ color: palette.sea, roughness: 0.3, metalness: 0.3, flatShading: true }),
  );
  water.onBeforeCompile = (shader) => {
    light(shader);
    shader.uniforms.tide = tide;
    shader.vertexShader = `uniform float tide;\n${shader.vertexShader.replace('#include <begin_vertex>', WAVES)}`;
  };
  const sea = new Mesh(grid, water);
  sea.position.set(...SEA_AT);
  sea.receiveShadow = true;
  group.add(sky, sea);

  return {
    group,
    tide,
    flow: (seconds) => {
      tide.value += seconds * TIDE;
    },
  };
}
