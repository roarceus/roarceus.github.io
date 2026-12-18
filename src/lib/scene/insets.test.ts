import { describe, expect, it } from 'vitest';

import { cardInsets, freeArea } from './insets';

const NONE = { top: 0, right: 0, bottom: 0, left: 0 };

describe('freeArea', () => {
  it('is the whole box with nothing over it', () => {
    expect(freeArea({ width: 1280, height: 743 }, NONE)).toEqual({
      width: 1280,
      height: 743,
      cx: 640,
      cy: 371.5,
    });
  });

  it('is what the cards leave, with its middle', () => {
    expect(freeArea({ width: 1280, height: 743 }, { top: 0, right: 396, bottom: 183, left: 0 })).toEqual({
      width: 884,
      height: 560,
      cx: 442,
      cy: 280,
    });
  });

  it('is never under 120px a side, and stays inside the box', () => {
    expect(freeArea({ width: 375, height: 600 }, { top: 8, right: 0, bottom: 584, left: 0 })).toEqual({
      width: 375,
      height: 120,
      cx: 187.5,
      cy: 60,
    });
  });
});

describe('cardInsets', () => {
  const box = { left: 0, top: 57, width: 1280, height: 743 };

  it.each([
    ['no card', [], {}],
    ['a folded card', [{ left: 0, top: 0, width: 0, height: 0 }], {}],
    ['a card beside or under the scene', [{ left: 0, top: 800, width: 1280, height: 60 }], {}],
    ['the details, at the right', [{ left: 884, top: 92, width: 372, height: 300 }], { right: 396 }],
    ['the terminal, at the bottom', [{ left: 24, top: 618, width: 1232, height: 164 }], { bottom: 182 }],
    [
      'both',
      [
        { left: 884, top: 92, width: 372, height: 500 },
        { left: 24, top: 618, width: 1232, height: 164 },
      ],
      { right: 396, bottom: 182 },
    ],
  ] as const)('cuts the side that costs the least: %s', (_, cards, cut) => {
    expect(cardInsets(box, cards)).toEqual({ ...NONE, ...cut });
  });

  it('takes the top for the header that floats over the scene (#305)', () => {
    const desk = { left: 0, top: 0, width: 1280, height: 800 };
    const header = { left: 0, top: 0, width: 1280, height: 110 };
    expect(cardInsets(desk, [header])).toEqual({ ...NONE, top: 110 });
    // Phones put it above the scene, where it covers nothing.
    expect(cardInsets({ left: 0, top: 120, width: 375, height: 692 }, [{ ...header, height: 120 }])).toEqual(
      NONE,
    );
  });

  it("is the phone's window, over the bottom or the right half", () => {
    const upright = { left: 0, top: 110, width: 375, height: 590 };
    expect(cardInsets(upright, [{ left: 8, top: 352, width: 359, height: 340 }]).bottom).toBe(348);
    const sideways = { left: 0, top: 57, width: 812, height: 258 };
    expect(cardInsets(sideways, [{ left: 398, top: 65, width: 406, height: 242 }]).right).toBe(414);
  });
});
