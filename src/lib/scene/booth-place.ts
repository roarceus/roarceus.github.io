import { BOOTH_NODE } from '@/lib/commands/booth';

import type { SceneLayout, Vec3 } from './layout';

/** Where my booth stands (stage-8 #344): on a deck of its own beside its island's pier, facing the ship. */

/** How far past the island's shore line its middle is, along the pier's way, and how far to the pier's side. */
const PLACE = { out: 3.8, aside: -7, up: 1.35 };
export const BOOTH_SCALE = 0.9;
/** Its deck, from the middle of the stall and before it's scaled: x along the counter, z toward the ship. */
export const BOOTH_DECK = { left: -4.35, right: 6.2, back: -2.3, front: 3.8 };

/** Its middle, which way it faces, and its deck as a box on the water. None without its island. */
export function boothPlace({ nodes }: Pick<SceneLayout, 'nodes'>) {
  const node = nodes.find(({ name }) => name === BOOTH_NODE);
  if (!node?.pier) return undefined;
  const { angle } = node.pier;
  const along = node.radius + PLACE.out;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const from = (x: number, z: number): Vec3 => {
    const [across, out] = [PLACE.aside + x * BOOTH_SCALE, along + z * BOOTH_SCALE];
    return [
      node.position[0] + across * cos + out * sin,
      node.position[1] + PLACE.up,
      node.position[2] + out * cos - across * sin,
    ];
  };
  const { left, right, back, front } = BOOTH_DECK;
  return {
    at: from(0, 0),
    angle,
    deck: {
      at: from((left + right) / 2, (back + front) / 2),
      angle,
      width: (right - left) * BOOTH_SCALE,
      length: (front - back) * BOOTH_SCALE,
    },
  };
}
