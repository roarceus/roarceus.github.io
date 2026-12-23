import { describe, expect, it } from 'vitest';

import { cell, CELL_COLORS, openRod, RODS, triangles, type CellPaint, type Face } from './cell';
import { cellSvg, drawing } from './cell-drawing';

const paint = Object.fromEntries(
  CELL_COLORS.map((name) => [name, name === 'dark' ? '#000000' : '#808080']),
) as CellPaint;

const every = (): Face[] => {
  const { shell, doors, keepers } = cell(paint);
  return [...shell, ...doors[-1], ...doors[1], ...keepers, ...RODS.flatMap((z) => openRod(z, paint))];
};

describe('the container', () => {
  it('stands inside its own walls, every corner of it', () => {
    for (const { points } of every())
      for (const [x, y, z] of points) {
        expect(x).toBeGreaterThanOrEqual(-1.5);
        expect(x).toBeLessThanOrEqual(1.52);
        expect(y).toBeGreaterThanOrEqual(0);
        expect(y).toBeLessThanOrEqual(1.95);
        expect(Math.abs(z)).toBeLessThanOrEqual(0.96);
      }
  });

  it('has two locks on each door', () => {
    expect(RODS.filter((z) => z < 0)).toHaveLength(2);
    expect(RODS.filter((z) => z > 0)).toHaveLength(2);
  });

  it('gives 3D whole triangles, with the light in their corners', () => {
    const corners = triangles(every(), paint);
    expect(corners.length % 3).toBe(0);
    expect(new Set(corners.map(({ color }) => color)).size).toBeGreaterThan(20);
    for (const { color } of corners) expect(color).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('takes a color as the build shortens it: #fff', () => {
    const doors = (shine: string) => RODS.flatMap((z) => openRod(z, { ...paint, shine }));
    expect(doors('#fff')).toEqual(doors('#ffffff'));
  });
});

describe('the drawing', () => {
  /** The handle's two sides on the screen, locked or turned. */
  const handle = ({ locked, share }: ReturnType<typeof drawing>['rods'][number], turned: boolean) => {
    const arm = locked.arms[1];
    if (!arm) throw new Error('no handle');
    const xs = arm.shapes.flatMap(({ d }) =>
      [...d.matchAll(/(-?[\d.]+) -?[\d.]+/g)].map((at) => arm.x + Number(at[1]) * (turned ? share : 1)),
    );
    return { left: Math.min(...xs), right: Math.max(...xs) };
  };

  it('never has one handle over another, whichever locks are open', () => {
    const { rods } = drawing(paint);
    expect(rods).toHaveLength(4);
    for (let open = 0; open < 2 ** rods.length; open++) {
      const boxes = rods.map((rod, i) => handle(rod, ((open >> i) & 1) === 1));
      boxes.slice(1).forEach((box, i) => {
        expect(box.left, `locks ${open.toString(2)}`).toBeGreaterThan(boxes[i]?.right ?? Infinity);
      });
    }
  });

  it('turns each handle over to the other side of its rod', () => {
    for (const { share } of drawing(paint).rods) {
      expect(share).toBeLessThan(-0.5);
      expect(share).toBeGreaterThan(-1);
    }
  });

  it('is one hidden picture with nothing the CSP blocks', () => {
    const svg = cellSvg(paint);
    expect(svg).toMatch(/^<svg [^>]*aria-hidden="true"/);
    expect(svg).not.toMatch(/style=|<script|<style|NaN|undefined/);
    expect(svg.match(/data-lock="/g)).toHaveLength(4);
  });
});
