import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector2 } from 'three';

import type { Vec3 } from '@/lib/scene/layout';
import { easeInOutCubic } from '@/lib/scene/motion';
import { BARGE } from '@/lib/scene/places';

import { SEA_AT, swell, type Tide } from './sea';

import type { Palette } from './palette';

/**
 * An island's barge (stage-8 #308): it comes up from under the water when a replica has to wait, and sinks
 * once the last one left. The water around it foams and sends out rings while it moves. The foam is its own
 * patch over the sea, there only while the water is stirred, so a calm sea costs nothing more.
 */

/** From under the water to its place, or back. */
export const SURFACE_MS = 1100;
/** How deep it waits: what stands on it is under the waves there too. */
const DEPTH = 5.2;
/** The water stirs at once, and calms down slower. */
const STIR = { up: 200, down: 1400 };
/** How far from the hull the rings go, the patch's grid, and how far it's over the sea, whose faces are flat. */
const REACH = 9;
const CELL = 1.6;
const OVER = 0.16;

export interface Barge {
  /** At its place, turned along it; the hull moves up and down in it. */
  group: Group;
  /** Brings it up, or lets it sink, from wherever it is; `atOnce` skips the way (a rebuilt scene). */
  call: (up: boolean, atOnce?: boolean) => void;
  /** Moves it on by this many ms; true while it or the water around it moves. */
  step: (ms: number, reduced: boolean) => boolean;
  /** How high it is from its place: 0 when it's up. What stands on it moves along. */
  y: () => number;
  /** It's up, or on its way. */
  up: () => boolean;
}

/**
 * The hull's edge is at 0 and the distance grows outwards; the foam is ragged, the rings run away from it.
 * Where the hull went under, the foam is in patches, which get smaller as the water calms down.
 */
const FOAM = `
vec2 off = abs(flat_at) - hull;
float far = length(max(off, 0.)) + min(max(off.x, off.y), 0.);
float ragged = sin(flat_at.x * 2.3 + age * 3.) * sin(flat_at.y * 2.9 - age * 2.4) + .5 * sin((flat_at.x - flat_at.y) * 4.1 + age * 4.);
float foam = 1. - smoothstep(.2, .5, far - .55 - .45 * ragged);
float left = mix(1.7, .15, stir);
foam *= smoothstep(left, left + .3, ragged + 1.5 * smoothstep(-1.6, .2, far));
float ring = smoothstep(.72, .86, sin(far * 1.9 - age * 6. + .25 * ragged)) * (1. - smoothstep(1., ${REACH.toFixed(1)}, far));
diffuseColor.a *= stir * max(.85 * foam, .5 * ring);`;

export function bargeKit(
  palette: Palette,
  tide: Tide,
  own: <T extends { dispose: () => void }>(resource: T) => T,
): (at: Vec3, angle: number, hull: Mesh) => Barge {
  const [width, depth] = [BARGE.width + 2 * REACH, BARGE.depth + 2 * REACH];
  const patch = own(
    new PlaneGeometry(width, depth, Math.round(width / CELL), Math.round(depth / CELL)).rotateX(-Math.PI / 2),
  );
  const hull = { value: new Vector2(BARGE.width / 2, BARGE.depth / 2) };

  return (at, angle, body) => {
    const stir = { value: 0 };
    const age = { value: 0 };
    const water = own(new MeshBasicMaterial({ color: palette.foam, transparent: true, depthWrite: false }));
    water.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { tide, stir, age, hull });
      shader.vertexShader = `uniform float tide;\nvarying vec2 flat_at;\n${shader.vertexShader.replace(
        '#include <begin_vertex>',
        `vec3 transformed = position;
        flat_at = position.xz;
        vec3 at = (modelMatrix * vec4(position, 1.)).xyz - vec3(${SEA_AT.map((n) => n.toFixed(2)).join(', ')});
        transformed.y += ${swell('at')};`,
      )}`;
      shader.fragmentShader = `uniform float stir;\nuniform float age;\nuniform vec2 hull;\nvarying vec2 flat_at;\n${shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>${FOAM}`,
      )}`;
    };
    const foam = new Mesh(patch, water);
    foam.position.y = SEA_AT[1] + OVER;
    const group = new Group();
    group.position.set(...at);
    group.rotation.y = angle;
    group.add(body, foam);

    let wanted = false;
    /** The share of the way up. */
    let level = 0;
    const y = () => DEPTH * (easeInOutCubic(level) - 1);
    const place = () => {
      body.position.y = y();
      body.visible = level > 0;
      foam.visible = stir.value > 0;
      group.visible = body.visible || foam.visible;
    };
    place();
    return {
      group,
      y,
      up: () => wanted,
      call: (up, atOnce = false) => {
        wanted = up;
        if (atOnce) level = up ? 1 : 0;
        place();
      },
      step: (ms, reduced) => {
        const to = wanted ? 1 : 0;
        const moving = level !== to;
        if (reduced) {
          level = to;
          stir.value = 0;
        } else {
          const part = ms / SURFACE_MS;
          level = wanted ? Math.min(1, level + part) : Math.max(0, level - part);
          stir.value = moving
            ? Math.min(1, stir.value + Math.max(ms, 1) / STIR.up)
            : Math.max(0, stir.value - ms / STIR.down);
          // Each stir starts its rings at the hull.
          age.value = stir.value > 0 ? age.value + ms / 1000 : 0;
        }
        place();
        return level !== to || stir.value > 0;
      },
    };
  };
}
