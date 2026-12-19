import { BoxGeometry, Color } from 'three';
import { describe, expect, it, vi } from 'vitest';

import { merged, shore } from './geometry';

describe('merged', () => {
  const cube = () => new BoxGeometry(2, 2, 2);

  it('puts every part in one geometry, colored per vertex, with flat faces', () => {
    const geometry = merged([
      { geometry: cube(), color: '#ff0000' },
      { geometry: cube(), color: '#0000ff', at: [10, 0, 0] },
    ]);
    expect(geometry.index).toBeNull();
    expect(geometry.getAttribute('position').count).toBe(72);
    expect(geometry.getAttribute('normal').count).toBe(72);
    const color = geometry.getAttribute('color');
    const at = (i: number) => new Color(color.getX(i), color.getY(i), color.getZ(i)).getHexString();
    expect([at(0), at(71)]).toEqual(['ff0000', '0000ff']);
    geometry.computeBoundingBox();
    expect([geometry.boundingBox?.min.x, geometry.boundingBox?.max.x]).toEqual([-1, 11]);
    const normal = geometry.getAttribute('normal');
    for (let i = 0; i < normal.count; i++) {
      const axes = [normal.getX(i), normal.getY(i), normal.getZ(i)].map(Math.abs);
      expect(Math.max(...axes)).toBeCloseTo(1);
    }
  });

  it('sizes a part, then turns it, then puts it in its place', () => {
    const geometry = merged([
      {
        geometry: new BoxGeometry(4, 1, 1),
        color: '#fff',
        at: [0, 5, 0],
        turn: [0, Math.PI / 2, 0],
        scale: 2,
      },
    ]);
    geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox ?? {};
    expect([min?.x, max?.x, min?.y, max?.y, min?.z, max?.z].map((n) => Number(n?.toFixed(3)))).toEqual([
      -1, 1, 4, 6, -4, 4,
    ]);
  });

  it('frees the geometries it took in', () => {
    const part = cube();
    const freed = vi.fn();
    part.addEventListener('dispose', freed);
    merged([{ geometry: part, color: '#fff' }]);
    expect(freed).toHaveBeenCalled();
  });
});

describe('shore', () => {
  it('wanders, the same way for every ring of one island', () => {
    const reach = (radius: number, seed: number) => {
      const position = shore(radius, radius, 1, seed).getAttribute('position');
      return Array.from({ length: position.count }, (_, i) =>
        Math.hypot(position.getX(i), position.getZ(i)),
      ).map((r) => r / radius);
    };
    const [small, big, other] = [reach(5, 1), reach(10, 1), reach(5, 2)];
    expect(Math.max(...small) - Math.min(...small.filter((r) => r > 0.5))).toBeGreaterThan(0.05);
    small.forEach((r, i) => {
      expect(r).toBeCloseTo(big[i] ?? 0);
    });
    expect(other).not.toEqual(small);
  });
});
