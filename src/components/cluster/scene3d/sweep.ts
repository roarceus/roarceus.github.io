import { Color, Vector3, Vector4 } from 'three';

import type { WebGLProgramParametersWithUniforms } from 'three';

/**
 * The light of the lighthouse's beam on what it passes (#332). No light of three.js's: one more light means other
 * shaders for everything and more work for every pixel. Each material adds the beam to its own color instead.
 */

/** How much of the thing's own color comes back, how much of the beam's, and how bright. The sea has little of its own. */
const LAND = { own: 0.8, beam: 0.05, bright: 1.1 };
const WATER = { own: 0.15, beam: 0.095, bright: 1.6 };

type Shader = Pick<WebGLProgramParametersWithUniforms, 'uniforms' | 'fragmentShader'>;

export interface Sweep {
  /** Where the lamp is, and how much of it shines, from 0 to 1. */
  lamp: Vector4;
  /** Where the beam points, 1 long; it shines the other way too. */
  way: Vector3;
  /** Adds the beam to a material's shader. */
  onLand: (shader: Shader) => void;
  onWater: (shader: Shader) => void;
}

export function createSweep(color: string): Sweep {
  const lamp = new Vector4();
  const way = new Vector3();
  const uniforms = {
    sweepLamp: { value: lamp },
    sweepWay: { value: way },
    sweepColor: { value: new Color(color) },
  };
  const on =
    ({ own, beam, bright }: typeof LAND) =>
    (shader: Shader) => {
      Object.assign(shader.uniforms, uniforms);
      shader.fragmentShader = `uniform vec4 sweepLamp; uniform vec3 sweepWay; uniform vec3 sweepColor;
${shader.fragmentShader.replace(
  '#include <opaque_fragment>',
  // Most of the harbor is outside the beam at any moment, so it's skipped there.
  `vec3 off = (vec4(-vViewPosition, 0.) * viewMatrix).xyz + cameraPosition - sweepLamp.xyz;
vec3 way = sweepWay;
way.xz *= sign(dot(off.xz, way.xz));
float far = max(0., dot(off, way));
float aside = length(off - way * far) / (1.5 + far * .15);
if (far > 12. && far < 125. && aside < 1.7) {
  float swept = exp(-2. * aside * aside) * smoothstep(12., 30., far) * (1. - smoothstep(70., 125., far)) * sweepLamp.w;
  float faces = .35 + .65 * max(0., dot(normal, normalize((viewMatrix * vec4(-off, 0.)).xyz)));
  outgoingLight += (diffuseColor.rgb * ${String(own)} + ${String(beam)}) * sweepColor * swept * faces * ${String(bright)};
}
#include <opaque_fragment>`,
)}`;
    };
  return { lamp, way, onLand: on(LAND), onWater: on(WATER) };
}
