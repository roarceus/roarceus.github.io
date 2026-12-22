import { AdditiveBlending, Color, ShaderMaterial } from 'three';

/** How a beam of light looks in the evening air. */
interface Look {
  /** How soft its rim is: more is softer. */
  rim: number;
  /** How bright it is at the lamp and at its far end. */
  near: number;
  far: number;
  /** From this share of its length on it fades to nothing. */
  fades: number;
}

const float = (n: number) => n.toFixed(2);

/**
 * A beam's material, for a cone whose top is at the lamp (the ship's searchlight, #329, and the lighthouse, #332): thick
 * in the middle and nothing at its rim, whichever side it's seen from.
 */
export const haze = (color: string, { rim, near, far, fades }: Look, power = 0) => {
  const uniforms = { power: { value: power }, color: { value: new Color(color) } };
  return Object.assign(
    new ShaderMaterial({
      vertexShader: `varying vec3 side; varying vec3 eye; varying float along;
void main() {
  along = 1.0 - uv.y;
  vec4 at = modelViewMatrix * vec4(position, 1.0);
  eye = -at.xyz;
  side = normalMatrix * normal;
  gl_Position = projectionMatrix * at;
}`,
      fragmentShader: `varying vec3 side; varying vec3 eye; varying float along;
uniform float power; uniform vec3 color;
void main() {
  float face = abs(dot(normalize(side), normalize(eye)));
  float air = mix(${float(near)}, ${float(far)}, sqrt(along)) * (1.0 - smoothstep(${float(fades)}, 1.0, along));
  gl_FragColor = vec4(color * pow(face, ${float(rim)}) * air * power, 1.0);
}`,
      uniforms,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    }),
    { uniforms },
  );
};
