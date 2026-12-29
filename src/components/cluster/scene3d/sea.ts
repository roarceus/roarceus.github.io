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
  Vector3,
  Vector4,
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
vec3 spot = position + drift;
transformed.y += (${swell('spot')}) * (1. + storm * 2.2);
vec2 off = (spot.xz - bulge.xy) / bulge.w;
transformed.y += bulge.z * exp(-dot(off, off));`;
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
  water: Mesh;
  sky: Mesh;
  /** How far the bay (#339) moved the water along with the ship: its waves stay where they are. */
  drift: { value: Vector3 };
  /** Where something big pushes the water up from below (#340): x and z from the sea's middle, how high, how wide. */
  bulge: { value: Vector4 };
  /** How far the water goes, and how far apart its corners are. */
  radius: number;
  cell: number;
  tide: Tide;
  /** How bad the weather is past the last buoys (#341), from 0 to 1: the waves get higher and faster. */
  storm: { value: number };
  /** How much of the low sun's glare the water has: the turn of the light (#362) looks where it would tile the sea. */
  glare: { value: number };
  /** Moves the waves on by this many seconds. */
  flow: (seconds: number) => void;
}

/** `reach` is how far the outermost island is from the middle. */
export function* buildSea(
  palette: SeaPalette,
  reach: number,
  /** Adds the lighthouse's light to the water's shader (#332). */
  light: Sweep['onWater'],
  own: <T extends { dispose: () => void }>(resource: T) => T,
): Generator<undefined, Sea> {
  const group = new Group();

  // About the concept's stops: 0 is straight up and 0.5 the horizon, where the bay's wide sea ends (#339).
  const stops: [number, string][] = [
    [0, palette.skyTop],
    [0.38, palette.skyHigh],
    [0.45, palette.skyLow],
    [0.485, palette.skyDusk],
    [0.505, palette.skySunset],
    [0.535, palette.skyGlow],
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
    own(new MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, depthWrite: false })),
  );
  // Drawn before everything, so the bay's furthest hills (#339) show in front of it wherever the ship is.
  sky.renderOrder = -10;
  yield;

  const radius = Math.max(SEA.least, reach + SEA.past);
  const grid = own(new PlaneGeometry(2 * radius, 2 * radius, SEA.cells, SEA.cells).rotateX(-Math.PI / 2));
  yield;
  // A round sea, so the sunset shows past its edge from above.
  const position = grid.getAttribute('position');
  const index = [...(grid.index?.array ?? [])];
  grid.setIndex(
    index.filter((_, i) => {
      const corner = index[i - (i % 3)] ?? 0;
      return Math.hypot(position.getX(corner), position.getZ(corner)) < radius - 2;
    }),
  );
  yield;
  const tide: Tide = { value: 0 };
  const storm = { value: 0 };
  const glare = { value: 1 };
  const drift = { value: new Vector3() };
  const bulge = { value: new Vector4(0, 0, 0, 1) };
  const water = own(
    new MeshStandardMaterial({ color: palette.sea, roughness: 0.3, metalness: 0.3, flatShading: true }),
  );
  water.onBeforeCompile = (shader) => {
    light(shader);
    Object.assign(shader.uniforms, { tide, storm, glare, drift, bulge });
    // The low sun's glare on so much water would drown it.
    shader.fragmentShader = `uniform float glare;\n${shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      `#include <lights_fragment_end>
reflectedLight.directSpecular = min(reflectedLight.directSpecular, vec3(.3, .15, .075));
// Looking down at it there's none, or its flat faces would shine like a checkerboard (#343).
reflectedLight.directSpecular *= glare * (1. - smoothstep(.1, .28, dot(normalize(vViewPosition), viewMatrix[1].xyz)));`,
    )}`;
    shader.vertexShader = `uniform float tide; uniform float storm; uniform vec3 drift; uniform vec4 bulge;\n${shader.vertexShader.replace('#include <begin_vertex>', WAVES)}`;
  };
  const sea = new Mesh(grid, water);
  sea.position.set(...SEA_AT);
  sea.receiveShadow = true;
  group.add(sky, sea);

  return {
    group,
    water: sea,
    sky,
    drift,
    bulge,
    radius,
    cell: (2 * radius) / SEA.cells,
    tide,
    storm,
    glare,
    flow: (seconds) => {
      tide.value += seconds * TIDE * (1 + storm.value * 0.8);
    },
  };
}
