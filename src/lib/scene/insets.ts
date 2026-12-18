import type { Rect } from './declutter';

/**
 * What the open cards leave free of the scene (ADR 0014): the cluster centers in it. Pure, in pixels.
 */

/** How far the cards reach in from each side of the scene. */
export interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Box {
  width: number;
  height: number;
}

/** The free part of the scene, with its middle from the scene's top left. */
export interface FreeArea extends Box {
  cx: number;
  cy: number;
}

/** A card that covers nearly everything (the contact form on a phone) still leaves the camera this much. */
const LEAST = 120;

export function freeArea(box: Box, insets: Insets): FreeArea {
  const side = (size: number, before: number, after: number) => {
    const free = Math.max(Math.min(LEAST, size), size - before - after);
    const middle = before + (size - before - after) / 2;
    return { free, middle: Math.min(size - free / 2, Math.max(free / 2, middle)) };
  };
  const across = side(box.width, insets.left, insets.right);
  const down = side(box.height, insets.top, insets.bottom);
  return { width: across.free, height: down.free, cx: across.middle, cy: down.middle };
}

/**
 * The insets of `cards` over the scene's `box`. A card that starts at the box's top (the header, #305) takes the
 * top. Each other card takes the side that costs the scene the least: the details the right, the terminal the
 * bottom, the phone's window one or the other.
 */
export function cardInsets(box: Rect, cards: readonly Rect[]): Insets {
  const insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  for (const card of cards) {
    const right = box.left + box.width - card.left;
    const bottom = box.top + box.height - card.top;
    const top = card.top + card.height - box.top;
    // Folded (no box), or beside the scene.
    if (card.width === 0 || right <= 0 || bottom <= 0 || top <= 0) continue;
    if (card.top <= box.top) insets.top = Math.max(insets.top, top);
    else if (right / box.width < bottom / box.height) insets.right = Math.max(insets.right, right);
    else insets.bottom = Math.max(insets.bottom, bottom);
  }
  return insets;
}
