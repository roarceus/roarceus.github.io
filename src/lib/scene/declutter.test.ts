import { describe, expect, it } from 'vitest';

import { declutter, type LabelCandidate } from './declutter';

const box = { width: 400, height: 300 };
/** A 40x10 label anchored at (x, y): placed centered above it. */
const label = (
  id: string,
  rank: number,
  x: number,
  y: number,
  extra: Partial<LabelCandidate> & { front?: boolean } = {},
): LabelCandidate => {
  const { front = true, ...rest } = extra;
  return { id, rank, width: 40, height: 10, spots: [{ x, y, front }], ...rest };
};

describe('declutter', () => {
  it('places a label centered above its anchor', () => {
    const placed = declutter([label('a', 1, 100, 100)], box);
    expect(placed.get('a')).toEqual({ left: 80, top: 90 });
  });

  it('drops a lower-ranked label that would overlap a higher one', () => {
    const placed = declutter([label('low', 2, 110, 104), label('high', 1, 100, 100)], box);
    expect([...placed.keys()]).toEqual(['high']);
  });

  it('keeps labels that only come close, with the gap between them', () => {
    // 40 wide plus a 2px gap: anchors 42 apart just clear each other.
    const placed = declutter([label('a', 1, 100, 100), label('b', 1, 142, 100)], box);
    expect([...placed.keys()]).toEqual(['a', 'b']);
  });

  it('keeps the first of equal ranks, in the order given', () => {
    const placed = declutter([label('first', 1, 100, 100), label('second', 1, 105, 100)], box);
    expect([...placed.keys()]).toEqual(['first']);
  });

  it('drops a label that would leave the box, margin included', () => {
    const placed = declutter(
      [label('left', 1, 21, 100), label('inside', 1, 200, 100), label('top', 1, 300, 13)],
      box,
    );
    expect([...placed.keys()]).toEqual(['inside']);
  });

  it('drops a label behind the camera', () => {
    expect(declutter([label('a', 1, 100, 100, { front: false })], box).size).toBe(0);
  });

  it('drops a label that would cover a reserved area', () => {
    const reserved = [{ left: 300, top: 0, width: 100, height: 40 }];
    const placed = declutter([label('home', 1, 330, 30), label('free', 1, 100, 100)], box, reserved);
    expect([...placed.keys()]).toEqual(['free']);
  });

  it('pulls a kept label back inside the box instead of dropping it', () => {
    const placed = declutter([label('selected', 0, 5, 5, { keep: true })], box);
    expect(placed.get('selected')).toEqual({ left: 4, top: 4 });
  });

  it('keeps a kept label over a reserved area and moves others out of its way', () => {
    const reserved = [{ left: 0, top: 0, width: 400, height: 40 }];
    const placed = declutter(
      [label('node', 1, 100, 30), label('selected', 0, 100, 30, { keep: true })],
      box,
      reserved,
    );
    expect([...placed.keys()]).toEqual(['selected']);
  });

  it('tries a label at its other spots, in order, before dropping it', () => {
    const placed = declutter(
      [
        label('high', 1, 100, 100),
        label('node', 2, 100, 100, {
          spots: [
            { x: 100, y: 100, front: true },
            { x: 900, y: 50, front: true },
            { x: 100, y: 200, front: true },
            { x: 100, y: 250, front: true },
          ],
        }),
      ],
      box,
    );
    expect(placed.get('node')).toEqual({ left: 80, top: 190 });
  });

  it('pulls a kept label in from off screen', () => {
    const placed = declutter([label('selected', 0, 900, 900, { keep: true })], box);
    expect(placed.get('selected')).toEqual({ left: 356, top: 286 });
  });

  it('drops a kept label only when it is behind the camera (its spot there is a mirror image)', () => {
    expect(declutter([label('selected', 0, 100, 100, { keep: true, front: false })], box).size).toBe(0);
  });

  it('moves a second kept label below the first instead of over it', () => {
    const placed = declutter(
      [label('selected', 0, 100, 100, { keep: true }), label('focused', 1, 110, 100, { keep: true })],
      box,
    );
    expect(placed.get('selected')).toEqual({ left: 80, top: 90 });
    expect(placed.get('focused')).toEqual({ left: 90, top: 102 });
  });

  it('moves a kept label pulled onto a reserved area to just below it', () => {
    const reserved = [{ left: 300, top: 0, width: 100, height: 40 }];
    const placed = declutter([label('selected', 0, 390, 5, { keep: true })], box, reserved);
    expect(placed.get('selected')).toEqual({ left: 356, top: 42 });
  });

  it('moves a kept label above a reserved area with no room below it', () => {
    // A phone's row of buttons over its bottom edge, and the crumbs right over them.
    const buttons = { left: 0, top: box.height - 40, width: 400, height: 36 };
    const crumbs = { left: 0, top: box.height - 70, width: 400, height: 28 };
    const selected = label('selected', 0, 100, box.height - 10, { keep: true });
    const { height } = selected;
    expect(declutter([selected], box, [buttons]).get('selected')?.top).toBe(buttons.top - height - 2);
    expect(declutter([selected], box, [buttons, crumbs]).get('selected')?.top).toBe(crumbs.top - height - 2);
  });

  it('takes less of a gap when the whole one does not fit', () => {
    // Over a phone's open details, with a pixel too few under the Step inside button.
    const step = { left: 0, top: 12, width: 400, height: 36 };
    const placed = declutter(
      [label('selected', 0, 100, 40, { keep: true, height: 38 })],
      { width: 400, height: 91 },
      [step],
    );
    expect(placed.get('selected')).toEqual({ left: 80, top: 49 });
  });

  it('keeps a kept label in the box when nothing in it is free', () => {
    const all = { left: 0, top: 0, width: box.width, height: box.height };
    expect(declutter([label('selected', 0, 100, 100, { keep: true })], box, [all]).get('selected')).toEqual({
      left: 80,
      top: 90,
    });
  });
});
