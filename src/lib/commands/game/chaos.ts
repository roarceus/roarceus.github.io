import { gameRandom, pickChaosTarget } from '@/lib/game/random';
import { chaosSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, DataContext } from '../types';

/**
 * `chaos` with any arguments (`chaos start` on the chip, inventory §6): breaks a random pod on a Ready
 * node and hints at the fix. A clone's hint names its original, since a replica belongs to its
 * deployment. With every pod already failing it changes nothing (design §4, my wording).
 */
export function chaos(_cmd: ParsedCommand, { snapshot }: DataContext): CommandResult {
  const slug = pickChaosTarget(snapshot, gameRandom);
  if (slug === undefined) return { kind: 'error', message: 'chaos: every pod is already failing' };
  const pod = snapshot.projects.find((project) => project.slug === slug);
  const deployment = pod?.cloneOf ?? slug;
  return {
    kind: 'lines',
    lines: [
      { text: `chaos: ${slug} is in CrashLoopBackOff`, tone: 'error' },
      { text: `hint: kubectl rollout restart deploy/${deployment}`, tone: 'warn' },
    ],
    game: chaosSteps(slug),
  };
}
