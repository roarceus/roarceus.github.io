/**
 * The lazy game chunk's entry (Stage 6, design §3): the game commands load on the first game verb,
 * through `registry.ts`'s one `game` loader. Tasks 3 to 7 add theirs here.
 */
export { getBadges } from './badges';
export { chaos } from './chaos';
export { deletePod } from './delete';
export { rollout } from './rollout';
export { scale } from './scale';
