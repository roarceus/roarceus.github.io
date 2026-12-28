import type { SceneObject } from './objects';

/** The plunger on its raft (#367). */
export const PLUNGER = 'plunger';
/**
 * It breaks something, and heals it while a pod fails: what the buttons do. They're written out here, since importing
 * `config/chips.ts` would put it in a file that the plain page loads too.
 */
export function plungerObject(failing: boolean): SceneObject {
  const [name, command, says] = failing
    ? ['Self-heal', 'delete po --field-selector=status.phase=Failed', 'Told you!']
    : ['Break something', 'chaos start', "Don't press"];
  const detail = `the plunger that says ${says}`;
  return { key: PLUNGER, command, name, detail, label: `${name}, ${detail}` };
}
