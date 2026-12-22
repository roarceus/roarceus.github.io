/**
 * The scene's label declutter pass (stage-4 design doc §9): pure screen math, run each frame the scene
 * draws. Labels go in by rank (lowest first), each centered above one of its anchors, tried in order;
 * a spot that would overlap a label already placed, cover a reserved area (the crumbs, the legend,
 * the open list), or leave the scene box is skipped, and a label with no spot left is dropped. A kept label
 * (the selection, the focus) is pulled back inside the box and below any overlay or earlier kept label
 * instead, or above it with no room below; it drops only when it is behind the camera.
 */

export interface Spot {
  /** The anchor in pixels from the scene box's top left. */
  x: number;
  y: number;
  /** In front of the camera (a projected point behind it lands at a mirrored spot). */
  front: boolean;
}

export interface LabelCandidate {
  id: string;
  /** Lower goes first. */
  rank: number;
  width: number;
  height: number;
  /** Where the label may go, best first (a node name: under its platform, then over it). */
  spots: readonly Spot[];
  keep?: boolean;
}

export interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** Room kept clear around the box's edges and between two labels. */
const MARGIN = 4;
const GAP = 2;

const overlaps = (a: Rect, b: Rect, gap: number) =>
  a.left < b.left + b.width + gap &&
  b.left < a.left + a.width + gap &&
  a.top < b.top + b.height + gap &&
  b.top < a.top + a.height + gap;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/**
 * A kept label pulled inside the box, then below whatever it landed on: an overlay (the crumbs, the
 * open list) or a kept label placed before it. With no room down to the edge (a phone's buttons), above it.
 */
function keepInside(wanted: Rect, box: { width: number; height: number }, taken: readonly Rect[]): Rect {
  const start = {
    ...wanted,
    left: clamp(wanted.left, MARGIN, box.width - MARGIN - wanted.width),
    top: clamp(wanted.top, MARGIN, box.height - MARGIN - wanted.height),
  };
  const clear = (down: boolean): Rect | undefined => {
    let rect = start;
    // Each move goes further the same way, so this ends.
    for (;;) {
      const under = taken.find((area) => overlaps(rect, area, 0));
      if (!under) return rect;
      const wants = down ? under.top + under.height + GAP : under.top - rect.height - GAP;
      // Up to the edge with less of a gap, but no further.
      const top = clamp(wants, MARGIN, box.height - MARGIN - rect.height);
      if (down ? top <= rect.top : top >= rect.top) return undefined;
      rect = { ...rect, top };
    }
  };
  return clear(true) ?? clear(false) ?? start;
}

/** Where each shown label's top left goes, in rank order; a dropped label has no entry. */
export function declutter(
  candidates: readonly LabelCandidate[],
  box: { width: number; height: number },
  reserved: readonly Rect[] = [],
): Map<string, { left: number; top: number }> {
  const placed: Rect[] = [];
  const shown = new Map<string, { left: number; top: number }>();
  // Stable: equal ranks keep the order given.
  const ordered = [...candidates].sort((a, b) => a.rank - b.rank);
  const at = (label: LabelCandidate, spot: Spot): Rect => ({
    left: spot.x - label.width / 2,
    top: spot.y - label.height,
    width: label.width,
    height: label.height,
  });
  const fits = (rect: Rect) =>
    rect.left >= MARGIN &&
    rect.top >= MARGIN &&
    rect.left + rect.width <= box.width - MARGIN &&
    rect.top + rect.height <= box.height - MARGIN &&
    !reserved.some((area) => overlaps(rect, area, 0)) &&
    !placed.some((other) => overlaps(rect, other, GAP));
  for (const label of ordered) {
    let rect: Rect | undefined;
    // Behind the camera a spot projects to a mirror image, so even a kept label has nowhere true to go.
    const first = label.spots.find((spot) => spot.front);
    if (label.keep) {
      // Off the overlays and earlier kept labels; unkept ones come later, so nothing else is placed yet.
      if (first) rect = keepInside(at(label, first), box, [...reserved, ...placed]);
    } else {
      rect = label.spots
        .filter((spot) => spot.front)
        .map((spot) => at(label, spot))
        .find(fits);
    }
    if (!rect) continue;
    placed.push(rect);
    shown.set(label.id, { left: rect.left, top: rect.top });
  }
  return shown;
}
