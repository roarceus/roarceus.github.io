import {
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Sphere,
  Vector2,
  Vector3,
} from 'three';

import type { Palette } from './palette';

/** The sea and the sky at dusk (stage-8 #307), as the concept draws them. The waves move in the shader. */

/** The sky's radius: the camera must see this far (`setLens`). */
export const SKY = 600;
/** The sea: its radius at least, how far past the outermost island it goes, its grid, and its place. */
const SEA = { least: 168, past: 45, cells: 130, y: -0.55, z: -12 };
/** The sea is this many tiles across: those off screen aren't drawn, and it's most of a frame in software. */
const TILES = 5;
/** The waves' height at most, as `WAVES` adds them up. */
const CREST = 0.5;
/** The concept's water is 0.3 metal, which takes that much off its own color. */
const MATTE = 0.7;
/** How fast the waves go, as a share of time. */
const TIDE = 1.1;
/** Rows between two of the sky's colors, so it blends smoothly. */
const BLEND = 4;
const WAVES = `vec3 transformed = position;
transformed.y += .2 * sin(position.x * .55 + position.z * .3 + tide)
  + .17 * sin(position.z * .8 - position.x * .25 + tide * 1.3)
  + .12 * sin(position.x * 1.7 + position.z * 1.3);`;

type SeaPalette = Pick<
  Palette,
  'sea' | 'haze' | 'skyTop' | 'skyHigh' | 'skyLow' | 'skyDusk' | 'skySunset' | 'skyGlow'
>;

export interface Sea {
  group: Group;
  /** Moves the waves on by this many seconds. */
  flow: (seconds: number) => void;
}

/** `reach` is how far the outermost island is from the middle. */
export function buildSea(
  palette: SeaPalette,
  reach: number,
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
  const grid = new PlaneGeometry(2 * radius, 2 * radius, SEA.cells, SEA.cells).rotateX(-Math.PI / 2);
  const position = grid.getAttribute('position');
  const index = [...(grid.index?.array ?? [])];
  const tile = (2 * radius) / TILES;
  const along = (at: number) => Math.min(TILES - 1, Math.floor((at + radius) / tile));
  const indices = Array.from({ length: TILES * TILES }, (): number[] => []);
  for (let i = 0; i < index.length; i += 3) {
    const corners = index.slice(i, i + 3);
    const x = Math.min(...corners.map((corner) => position.getX(corner)));
    const z = Math.min(...corners.map((corner) => position.getZ(corner)));
    const [first = 0] = corners;
    // A round sea, so the sunset shows past its edge from above.
    if (Math.hypot(position.getX(first), position.getZ(first)) >= radius - 2) continue;
    indices[along(z) * TILES + along(x)]?.push(...corners);
  }
  const tide = { value: 0 };
  const water = own(
    new MeshLambertMaterial({ color: new Color(palette.sea).multiplyScalar(MATTE), flatShading: true }),
  );
  water.onBeforeCompile = (shader) => {
    shader.uniforms.tide = tide;
    shader.vertexShader = `uniform float tide;\n${shader.vertexShader.replace('#include <begin_vertex>', WAVES)}`;
  };
  const sea = new Group();
  sea.position.set(0, SEA.y, SEA.z);
  // A cell can reach over its tile's edge, and the waves over its plane.
  const bound = (tile / 2 + (2 * radius) / SEA.cells) * Math.SQRT2 + CREST;
  indices.forEach((corners, i) => {
    if (corners.length === 0) return;
    // The tiles share the points, so no seam opens between two of them.
    const geometry = own(new BufferGeometry());
    geometry.setAttribute('position', position);
    geometry.setIndex(corners);
    const middle = (n: number) => (n + 0.5) * tile - radius;
    geometry.boundingSphere = new Sphere(
      new Vector3(middle(i % TILES), 0, middle(Math.floor(i / TILES))),
      bound,
    );
    const mesh = new Mesh(geometry, water);
    mesh.receiveShadow = true;
    sea.add(mesh);
  });
  group.add(sky, sea);

  return {
    group,
    flow: (seconds) => {
      tide.value += seconds * TIDE;
    },
  };
}
