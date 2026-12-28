import type { SceneObject } from './objects';

/** The plunger on its raft (#367). */
export const PLUNGER = 'plunger';
const [name, detail] = ['Break something', "the plunger that says Don't press"];
/**
 * It breaks something, as the button does, and never heals. Written out here, since importing `config/chips.ts` would put
 * it in a file that the plain page loads too.
 */
export const PLUNGER_ROW: SceneObject = {
  key: PLUNGER,
  command: 'chaos start',
  name,
  detail,
  label: `${name}, ${detail}`,
};
