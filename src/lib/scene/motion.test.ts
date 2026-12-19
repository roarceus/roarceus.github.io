import { describe, expect, it } from 'vitest';

import { createClock, easeOutCubic, podBobs, podOffset } from './motion';

describe('easeOutCubic', () => {
  it("starts fast and settles slowly, as the concept's glide", () => {
    expect([0, 0.5, 1].map(easeOutCubic)).toEqual([0, 0.875, 1]);
  });
});

describe('podOffset', () => {
  const still = { selected: false, hovered: false, lit: false, covered: false };

  it('lifts a selected pod 1.5 and a hovered one 0.5', () => {
    const at = { now: 0, y: 0, reduced: false };
    expect(podOffset(still, at)).toBe(0);
    expect(podOffset({ ...still, selected: true }, at)).toBe(1.5);
    expect(podOffset({ ...still, hovered: true }, at)).toBe(0.5);
    expect(podOffset({ ...still, selected: true, hovered: true }, at)).toBe(2);
  });

  it('bobs the pods a filter matches', () => {
    const lit = Array.from({ length: 80 }, (_, i) =>
      podOffset({ ...still, lit: true }, { now: i * 50, y: 3.36, reduced: false }),
    );
    expect(Math.min(...lit)).toBeCloseTo(0.5, 1);
    expect(Math.max(...lit)).toBeCloseTo(0.9, 1);
    expect([podBobs({ ...still, lit: true }), podBobs(still)]).toEqual([true, false]);
  });

  it('keeps a pod with one on top where it is, whatever happens to it (#306)', () => {
    const all = { selected: true, hovered: true, lit: true, covered: true };
    expect(podOffset(all, { now: 450, y: 3.36, reduced: false })).toBe(0);
    expect(podBobs(all)).toBe(false);
  });

  it('keeps the lifts but never bobs under reduced motion', () => {
    const at = { now: 450, y: 3.36, reduced: true };
    expect(podOffset({ ...still, lit: true }, at)).toBe(0);
    expect(podOffset({ ...still, selected: true }, at)).toBe(1.5);
  });
});

describe('createClock', () => {
  const still = () => false;

  it('starts a tween on the first frame after it is added and ends it at its duration', () => {
    const clock = createClock({ reduced: still });
    const seen: number[] = [];
    clock.add({ duration: 100, ease: (t) => t, apply: (k) => seen.push(k) });
    expect(clock.step(1000)).toBe(true);
    expect(clock.step(1050)).toBe(true);
    expect(clock.step(1100)).toBe(false);
    expect(seen).toEqual([0, 0.5, 1]);
  });

  it('lands on the end state when frames come late', () => {
    const clock = createClock({ reduced: still });
    const seen: number[] = [];
    clock.add({ duration: 100, apply: (k) => seen.push(k) });
    clock.step(0);
    expect(clock.step(5000)).toBe(false);
    expect(seen.at(-1)).toBe(1);
  });

  it('eases out by default', () => {
    const clock = createClock({ reduced: still });
    const seen: number[] = [];
    clock.add({ duration: 100, apply: (k) => seen.push(k) });
    clock.step(0);
    clock.step(25);
    expect(seen[1]).toBeCloseTo(easeOutCubic(0.25));
  });

  it('is active only while a tween runs', () => {
    const clock = createClock({ reduced: still });
    expect(clock.active()).toBe(false);
    clock.add({ duration: 10, apply: () => undefined });
    expect(clock.active()).toBe(true);
    clock.step(0);
    clock.step(10);
    expect(clock.active()).toBe(false);
  });

  it('drops a cancelled tween where it is, without its end state', () => {
    const clock = createClock({ reduced: still });
    const seen: number[] = [];
    const cancel = clock.add({ duration: 100, ease: (t) => t, apply: (k) => seen.push(k) });
    clock.step(0);
    cancel();
    expect(clock.step(50)).toBe(false);
    expect(seen).toEqual([0]);
  });

  it('applies the end state at once under reduced motion, and keeps nothing running', () => {
    const clock = createClock({ reduced: () => true });
    const seen: number[] = [];
    clock.add({ duration: 900, apply: (k) => seen.push(k) });
    expect(seen).toEqual([1]);
    expect(clock.active()).toBe(false);
  });

  it('finishes every running tween on their end states', () => {
    const clock = createClock({ reduced: still });
    const seen: string[] = [];
    clock.add({ duration: 100, apply: (k) => seen.push(`a${String(k)}`) });
    clock.add({ duration: 100, apply: (k) => seen.push(`b${String(k)}`) });
    clock.finish();
    expect(seen).toEqual(['a1', 'b1']);
    expect(clock.active()).toBe(false);
  });

  it('runs a tween added during a frame from the next frame', () => {
    const clock = createClock({ reduced: still });
    const seen: number[] = [];
    clock.add({
      duration: 10,
      ease: (t) => t,
      apply: (k) => {
        if (k === 1) clock.add({ duration: 10, ease: (t) => t, apply: (j) => seen.push(j) });
      },
    });
    clock.step(0);
    expect(clock.step(10)).toBe(true);
    expect(seen).toEqual([]);
    clock.step(20);
    expect(seen).toEqual([0]);
  });
});
