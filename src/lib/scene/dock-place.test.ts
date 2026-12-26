import { describe, expect, it } from 'vitest';

import { dockPlace } from './dock-place';

import type { Rect } from './declutter';

const DOCK = { width: 97, height: 78 };
/** 900x700 with the details folded: under the header, over the row of buttons. */
const FREE = { left: 12, top: 112, right: 888, bottom: 636 };
const BOOST = { left: 688, top: 578, width: 64, height: 64 };

const touches = (at: { left: number; top: number }, other: Rect) =>
  at.left < other.left + other.width &&
  other.left < at.left + DOCK.width &&
  at.top < other.top + other.height &&
  other.top < at.top + DOCK.height;

describe('dockPlace', () => {
  it('stands with its bottom middle on the pier', () => {
    expect(dockPlace({ x: 400, y: 300 }, DOCK, FREE, BOOST)).toEqual({ left: 351.5, top: 222 });
  });

  it('stays in the free part of the picture', () => {
    expect(dockPlace({ x: -50, y: -50 }, DOCK, FREE, undefined)).toEqual({ left: 12, top: 112 });
    expect(dockPlace({ x: 2000, y: 2000 }, DOCK, FREE, undefined)).toEqual({ left: 791, top: 558 });
  });

  it('goes over Boost, where it was seen on it (#357)', () => {
    const at = dockPlace({ x: 691, y: 690 }, DOCK, FREE, BOOST);
    expect(at.left).toBe(642.5);
    expect(at.top + DOCK.height).toBeLessThan(BOOST.top);
  });

  it('stands over its pier to either side of Boost', () => {
    expect(dockPlace({ x: 600, y: 630 }, DOCK, FREE, BOOST)).toEqual({ left: 551.5, top: 552 });
    expect(dockPlace({ x: 835, y: 630 }, DOCK, FREE, BOOST)).toEqual({ left: 786.5, top: 552 });
  });

  it('goes beside Boost when there is no room over it', () => {
    const at = dockPlace({ x: 720, y: 600 }, DOCK, { ...FREE, top: 520 }, BOOST);
    expect(at.left + DOCK.width).toBeLessThan(BOOST.left);
    expect(at.top).toBe(522);
  });

  it('leaves Dock where it is when it is far over or under Boost', () => {
    expect(dockPlace({ x: 720, y: 400 }, DOCK, FREE, BOOST)).toEqual({ left: 671.5, top: 322 });
    // On phones the buttons go to the top while a card is open.
    expect(dockPlace({ x: 720, y: 400 }, DOCK, FREE, { ...BOOST, top: 120 })).toEqual({
      left: 671.5,
      top: 322,
    });
  });

  it('never touches Boost, wherever the pier is', () => {
    for (const top of [FREE.top, 520])
      for (let x = -100; x <= 1000; x += 7)
        for (let y = -100; y <= 800; y += 7)
          expect(touches(dockPlace({ x, y }, DOCK, { ...FREE, top }, BOOST), BOOST)).toBe(false);
  });
});
