import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';

import { LOOK_MS } from '@/lib/game/steps';
import { createClock } from '@/lib/scene/motion';

import { GLIDE_MS, glideCamera } from './motion';

const view = (position: [number, number, number], target: [number, number, number]) => ({
  position: new Vector3(...position),
  target: new Vector3(...target),
});

describe('glideCamera', () => {
  it('is there a moment before a pod breaks that the visitor watches (#367)', () => {
    expect(LOOK_MS).toBeGreaterThan(GLIDE_MS + 300);
  });

  it('moves the camera and its target over about 900 ms, ending exactly on the new view', () => {
    const clock = createClock({ reduced: () => false });
    const seen: { position: number[]; target: number[] }[] = [];
    glideCamera(clock, view([0, 10, 10], [0, 0, 0]), view([4, 10, 6], [4, 0, -4]), (position, target) =>
      seen.push({ position: position.toArray(), target: target.toArray() }),
    );
    clock.step(0);
    clock.step(450);
    expect(clock.step(900)).toBe(false);
    expect(seen[0]).toEqual({ position: [0, 10, 10], target: [0, 0, 0] });
    // Ease-out: most of the way there at half time.
    expect(seen[1]?.target).toEqual([3.5, 0, -3.5]);
    expect(seen.at(-1)).toEqual({ position: [4, 10, 6], target: [4, 0, -4] });
  });

  it('cuts to the new view under reduced motion', () => {
    const clock = createClock({ reduced: () => true });
    const seen: number[][] = [];
    glideCamera(clock, view([0, 10, 10], [0, 0, 0]), view([4, 10, 6], [4, 0, -4]), (_, target) =>
      seen.push(target.toArray()),
    );
    expect(seen).toEqual([[4, 0, -4]]);
    expect(clock.active()).toBe(false);
  });

  it('stays where it is when cancelled', () => {
    const clock = createClock({ reduced: () => false });
    const seen: number[][] = [];
    const cancel = glideCamera(
      clock,
      view([0, 10, 10], [0, 0, 0]),
      view([4, 10, 6], [4, 0, -4]),
      (_, target) => seen.push(target.toArray()),
    );
    clock.step(0);
    cancel();
    clock.step(900);
    expect(seen).toEqual([[0, 0, 0]]);
  });

  it("takes as long as it's told: the room's 700 ms step in", () => {
    const clock = createClock({ reduced: () => false });
    glideCamera(clock, view([0, 10, 10], [0, 0, 0]), view([4, 10, 6], [4, 0, -4]), () => undefined, 700);
    clock.step(0);
    expect(clock.step(699)).toBe(true);
    expect(clock.step(700)).toBe(false);
  });
});
