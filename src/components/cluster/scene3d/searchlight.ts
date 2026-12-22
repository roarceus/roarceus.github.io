import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  DataTexture,
  Group,
  LinearFilter,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PlaneGeometry,
  Raycaster,
  ShaderMaterial,
  SpotLight,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Camera,
  type Object3D,
  type Ray,
  type Scene,
  type WebGLRenderer,
} from 'three';

import type { Vec3 } from '@/lib/scene/layout';

import { merged, shining, type Part } from './geometry';

import type { Palette } from './palette';

/**
 * The ship's searchlight (stage-8 #329): it shines where a held pointer steers to, so the visitor sees where the ship is
 * going while it still turns. A lamp on the bridge, the haze of its beam, and a real light on what it hits. Part of the
 * steering's lazy chunk.
 */

/** On the roof of the bridge, before the mast. */
const PLACE: Vec3 = [-1.55, 5, 0];
/** From the lamp's middle to its lens. */
const FRONT = 0.34;
/** In ms: coming on, going out, and how long the lamp takes to swing over (its own weight). */
const TIME = { on: 170, off: 280, swing: 95 };
/** How far it reaches over water, and what it does toward the sky. */
const REACH = { water: 70, sky: 400 };
/** How wide the beam gets: this at the lamp, more for each unit, and no more than this. */
const WIDE = { least: 1.9, more: 0.06, most: 5.5 };
/** Land takes much more light than dark water, which would only turn green. */
const LIGHT = { water: 3, land: 20, boost: 1.45, turn: 120 };
/** Closer than this it's there, and rests. */
const THERE = 0.02;
/** Over the waves. */
const POOL_Y = 0.24;

export interface LampScene {
  /** The ship, among everything else in the harbor. */
  ship: Group;
  world: Scene;
  renderer: Pick<WebGLRenderer, 'compile' | 'info'>;
  camera: Camera;
  palette: Pick<Palette, 'beam' | 'ship' | 'shipDark' | 'shipLight' | 'shipWindow'>;
  reduced: () => boolean;
}

export interface Searchlight {
  /** Moves the light on: `ray` is the pointer's while it steers. True while it swings, comes on, or goes out. */
  step: (ray: Ray | undefined, boosting: boolean, ms: number) => boolean;
  stop: () => void;
}

/** The beam in the evening air: thick in the middle and nothing at its rim, whichever side it's seen from. */
const HAZE = {
  vertexShader: `varying vec3 side; varying vec3 eye; varying float along;
void main() {
  along = -position.y;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  eye = -at.xyz;
  side = normalMatrix * normal;
  gl_Position = projectionMatrix * at;
}`,
  fragmentShader: `varying vec3 side; varying vec3 eye; varying float along;
uniform float power; uniform vec3 color;
void main() {
  float face = abs(dot(normalize(side), normalize(eye)));
  float air = mix(1.15, 0.34, sqrt(along)) * smoothstep(1.0, 0.72, along);
  gl_FragColor = vec4(color * pow(face, 1.7) * air * power, 1.0);
}`,
};

/**
 * A round light that fades evenly to its rim. The harbor's own glow is a bright dot with a faint ring, right for a bulb
 * but not for light on water.
 */
function evenGlow(size = 64): DataTexture {
  const data = new Uint8Array(size * size * 4).fill(255);
  const middle = (size - 1) / 2;
  for (let i = 0; i < size * size; i++) {
    const off = Math.hypot((i % size) - middle, Math.floor(i / size) - middle) / middle;
    data[i * 4 + 3] = 255 * Math.max(0, 1 - off);
  }
  const texture = new DataTexture(data, size, size);
  texture.magFilter = texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

/** Whether light falls on it: solid scenery, but no glows, no smoke, and nothing hidden. */
function solidsIn(part: Object3D, but: Object3D, found: Mesh[] = []): Mesh[] {
  if (part === but || !part.visible || part.userData.decor === true) return found;
  if (part instanceof Mesh && part.material instanceof MeshStandardMaterial && !part.material.transparent)
    found.push(part as Mesh);
  for (const child of part.children) solidsIn(child, but, found);
  return found;
}

export function buildSearchlight(scene: LampScene): Searchlight {
  const { ship, world, renderer, palette, reduced } = scene;
  const harbor = ship.parent ?? world;
  /** What rocks on the waves, inside the ship's group. */
  const hull = ship.children[0] ?? ship;

  const painted = new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  const glass = new MeshBasicMaterial({ toneMapped: false });
  const [dark, bright] = [new Color(palette.shipDark), new Color(palette.shipWindow)];
  const lying: Vec3 = [0, 0, -Math.PI / 2];
  const drum = (front: number, back: number, long: number, color: string, x: number): Part => ({
    geometry: new CylinderGeometry(front, back, long, 14),
    color,
    at: [x, 0, 0],
    turn: lying,
  });
  const bar = (size: Vec3, y: number, z: number): Part => ({
    geometry: new BoxGeometry(...size),
    color: palette.shipDark,
    at: [0, y, z],
  });
  /** Turns around, with the lamp that tips in it. */
  const yoke = new Group();
  yoke.position.set(...PLACE);
  const lamp = new Group();
  lamp.name = 'lamp';
  const lens = new Mesh(new CylinderGeometry(0.33, 0.33, 0.04, 14).rotateZ(-Math.PI / 2), glass);
  lens.position.x = 0.31;
  lamp.add(
    new Mesh(
      merged([drum(0.26, 0.36, 0.5, palette.shipLight, 0), drum(0.4, 0.4, 0.1, palette.shipDark, 0.25)]),
      painted,
    ),
    lens,
  );
  yoke.add(
    new Mesh(
      merged([
        bar([0.3, 0.3, 0.3], -0.32, 0),
        bar([0.16, 0.1, 0.86], -0.17, 0),
        bar([0.16, 0.42, 0.08], 0, 0.42),
        bar([0.16, 0.42, 0.08], 0, -0.42),
      ]),
      painted,
    ),
    lamp,
  );
  hull.add(yoke);

  const glow = evenGlow();
  const light = new SpotLight(palette.beam, 0, 0, 0.1, 0.75, 0);
  const uniforms = { power: { value: 0 }, color: { value: new Color(palette.beam) } };
  const soft = shining(glow, palette.ship, 1);
  const haze = new Mesh(
    new CylinderGeometry(0.06, 1, 1, 40, 1, true).translate(0, -0.5, 0),
    new ShaderMaterial({
      ...HAZE,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: soft.blending,
    }),
  );
  haze.name = 'haze';
  // On the water, where the light itself hardly shows.
  const pool = new Mesh(new PlaneGeometry(2, 2).rotateX(-Math.PI / 2), new MeshBasicMaterial(soft));
  pool.name = 'pool';
  const flare = new Sprite(new SpriteMaterial(shining(glow, palette.beam, 1)));
  const parts = [light, light.target, haze, pool, flare];
  for (const part of [haze, pool, flare]) {
    part.userData.decor = true;
    part.visible = false;
  }
  harbor.add(...parts);

  // Another light means other shaders for everything it can fall on. The browser makes them on the side while the light
  // stays out of the scene: the frame that first had it took a third of a second.
  renderer.compile(world, scene.camera);
  light.visible = false;
  const prepared = () =>
    (renderer.info.programs as unknown as readonly { isReady: () => boolean }[]).every((made) =>
      made.isReady(),
    );

  const caster = new Raycaster();
  const source = new Vector3();
  const spot = new Vector3();
  const way = new Vector3();
  const down = new Vector3(0, -1, 0);
  /** What the light falls on first along a line, if anything does. */
  const firstOn = (from: Vector3, along: Vector3, far: number, solids: Mesh[]) => {
    caster.set(from, along);
    caster.far = far;
    return caster.intersectObjects(solids, false)[0]?.point;
  };
  let wet = true;
  /** Where the pointer's ray ends, as far as the lamp can light it. */
  const aimAt = ({ origin, direction }: Ray): Vector3 => {
    const solids = solidsIn(harbor, ship);
    const far = direction.y < -0.02 ? -origin.y / direction.y : REACH.sky;
    const seen = firstOn(origin, direction, far, solids);
    const to = seen ?? origin.clone().addScaledVector(direction, far).setY(0);
    if (!seen) {
      const off = Math.hypot(to.x - source.x, to.z - source.z);
      if (off > REACH.water) to.lerp(way.copy(source).setY(0), 1 - REACH.water / off);
    }
    way.copy(to).sub(source);
    const long = way.length();
    const first = firstOn(source, way.normalize(), long - 0.3, solids);
    wet = !first && !seen;
    return first ?? to;
  };

  let power = 0;
  /** How much of what it lights is land. */
  let land = 0;
  return {
    step: (ray, boosting, ms) => {
      light.visible ||= prepared();
      const still = reduced();
      yoke.getWorldPosition(source);
      let swings = false;
      if (ray) {
        const to = aimAt(ray);
        const share = still || !power ? 1 : 1 - Math.exp(-ms / TIME.swing);
        spot.lerp(to, share);
        swings = spot.distanceTo(to) > THERE;
        if (!swings) spot.copy(to);
        const target = wet ? 0 : 1;
        land += (target - land) * (still || !power ? 1 : 1 - Math.exp(-ms / LIGHT.turn));
      }
      const goal = ray ? 1 : 0;
      power = still ? goal : Math.min(1, Math.max(0, power + (ray ? ms / TIME.on : -ms / TIME.off)));
      const on = power > 0;
      haze.visible = flare.visible = on;
      pool.visible = on && wet;
      const strength = power * (boosting ? LIGHT.boost : 1);
      light.intensity = (LIGHT.water + (LIGHT.land - LIGHT.water) * land) * strength;
      glass.color.lerpColors(dark, bright, power);
      if (!on) return false;

      const near = hull.worldToLocal(way.copy(spot)).sub(yoke.position);
      yoke.rotation.y = Math.atan2(-near.z, near.x);
      lamp.rotation.z = Math.atan2(near.y, Math.hypot(near.x, near.z));

      way.copy(spot).sub(source);
      const long = way.length() || 1;
      way.normalize();
      const wide = Math.min(WIDE.most, WIDE.least + long * WIDE.more);
      light.position.copy(source);
      light.target.position.copy(spot);
      light.distance = long * 1.8;
      light.angle = Math.atan(wide / long);
      haze.position.copy(source).addScaledVector(way, FRONT);
      haze.quaternion.setFromUnitVectors(down, way);
      haze.scale.set(wide, long, wide);
      uniforms.power.value = strength;
      pool.position.set(spot.x, POOL_Y, spot.z);
      pool.rotation.y = Math.atan2(-way.z, way.x);
      // Longer the flatter the beam comes in.
      const across = wide * 1.25;
      pool.scale.set(across * Math.min(1.7, 1 / Math.max(0.3, -way.y)), 1, across);
      pool.material.opacity = 0.95 * Math.min(1.3, strength);
      flare.position.copy(haze.position);
      flare.scale.setScalar(2.4 * strength);
      return swings || power !== goal;
    },
    stop: () => {
      harbor.remove(...parts);
      hull.remove(yoke);
      light.dispose();
      glow.dispose();
      flare.material.dispose();
      for (const part of [yoke, haze, pool])
        part.traverse((mesh) => {
          if (!(mesh instanceof Mesh)) return;
          (mesh.geometry as BoxGeometry).dispose();
          (mesh.material as MeshBasicMaterial).dispose();
        });
    },
  };
}
