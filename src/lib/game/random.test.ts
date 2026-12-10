import { describe, expect, it } from 'vitest';

import { createRandom } from './random';

const take = (next: () => number, count: number) => Array.from({ length: count }, () => next());

describe('createRandom', () => {
  it('gives the same numbers for the same seed', () => {
    expect(take(createRandom(1), 5)).toEqual(take(createRandom(1), 5));
  });

  it('gives numbers in [0, 1)', () => {
    for (const value of take(createRandom(1), 1000)) {
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('gives different numbers for another seed', () => {
    expect(take(createRandom(2), 5)).not.toEqual(take(createRandom(1), 5));
  });
});
