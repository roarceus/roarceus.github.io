import { describe, expect, it } from 'vitest';

import { pageBreaks } from './usePager';

describe('pageBreaks', () => {
  // A pod's container view at 1280x800: the last row's buttons have a hit area past their edge.
  it("doesn't turn a page for the few pixels a hit area reaches past the last block", () => {
    const blocks = [
      { top: 0, bottom: 206 },
      { top: 215, bottom: 251 },
    ];
    expect(pageBreaks(blocks, 251, 255, 21)).toEqual([0]);
  });

  it('starts a page at the block that crosses the bottom edge', () => {
    const blocks = [
      { top: 0, bottom: 60 },
      { top: 70, bottom: 130 },
      { top: 140, bottom: 200 },
    ];
    expect(pageBreaks(blocks, 100, 200, 20)).toEqual([0, 70, 140]);
  });

  // The skills view at 1280x800 (P3b): Kubernetes fits, and Docker starts in the gap below the box.
  it('keeps a block that fits whole when the next one starts below the box', () => {
    const blocks = [
      { top: 357, bottom: 375 },
      { top: 385, bottom: 409 },
      { top: 419, bottom: 443 },
      { top: 453, bottom: 477 },
    ];
    expect(pageBreaks(blocks, 415, 477, 24)).toEqual([0, 419]);
  });

  it('steps through a block taller than the box in whole lines', () => {
    expect(pageBreaks([{ top: 0, bottom: 250 }], 100, 250, 20)).toEqual([0, 100, 200]);
  });

  it('is one page when everything fits', () => {
    expect(pageBreaks([{ top: 0, bottom: 90 }], 100, 90, 20)).toEqual([0]);
  });
});
