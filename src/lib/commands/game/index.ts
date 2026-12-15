/**
 * The lazy game chunk's entry (Stage 6, design §3): the game commands load on the first game verb,
 * through `registry.ts`'s one `game` loader, and so do the easter eggs.
 */
export { getBadges } from './badges';
export { chaos } from './chaos';
export { deletePod } from './delete';
export { egg } from './eggs';
export { pendingEvents } from './pending';
export { rollout } from './rollout';
export { scale } from './scale';
