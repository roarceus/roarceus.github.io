import { AdditiveBlending } from 'three';
import { describe, expect, it } from 'vitest';

import { haze } from './haze';

describe('haze', () => {
  it('adds light and hides nothing behind it', () => {
    const material = haze('#ffffff', { rim: 1.7, near: 1.15, far: 0.34, fades: 0.72 });
    expect(material.blending).toBe(AdditiveBlending);
    expect([material.transparent, material.depthWrite]).toEqual([true, false]);
  });

  it('has its own numbers in its shader, as GLSL floats', () => {
    const { fragmentShader } = haze('#ffffff', { rim: 2, near: 1, far: 0.18, fades: 0.35 });
    expect(fragmentShader).toContain('pow(face, 2.0');
    expect(fragmentShader).toContain('mix(1.0');
    expect(fragmentShader).toContain('smoothstep(0.35');
    expect(haze('#ffffff', { rim: 1.7, near: 1, far: 0.18, fades: 0.35 }).fragmentShader).not.toBe(
      fragmentShader,
    );
  });

  it('starts unlit unless told its power', () => {
    const look = { rim: 2, near: 1, far: 0.2, fades: 0.3 };
    expect(haze('#ffffff', look).uniforms.power.value).toBe(0);
    expect(haze('#ffffff', look, 0.6).uniforms.power.value).toBe(0.6);
  });
});
