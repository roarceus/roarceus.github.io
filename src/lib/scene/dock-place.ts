import type { Rect } from './declutter';
import type { Box } from './insets';

/** Between `Dock` and `Boost`, whose key cap sticks out of it. */
const GAP = 20;

/**
 * The top left of `Dock` or `Read` (#329): its bottom middle on the pier, or as near as the `free` part of the picture
 * leaves room. It keeps clear of `Boost` by where that really is (#357): over it, or left of it with no room there.
 */
export function dockPlace(
  pier: { x: number; y: number },
  dock: Box,
  free: { left: number; top: number; right: number; bottom: number },
  boost: Rect | undefined,
): { left: number; top: number } {
  const within = (value: number, least: number, most: number) => Math.max(least, Math.min(most, value));
  const left = within(pier.x - dock.width / 2, free.left, free.right - dock.width);
  const top = within(pier.y - dock.height, free.top, free.bottom - dock.height);
  if (
    !boost ||
    left + dock.width + GAP <= boost.left ||
    left >= boost.left + boost.width + GAP ||
    top + dock.height + GAP <= boost.top ||
    top >= boost.top + boost.height + GAP
  )
    return { left, top };
  const over = boost.top - GAP - dock.height;
  return over >= free.top ? { left, top: over } : { left: boost.left - GAP - dock.width, top };
}
