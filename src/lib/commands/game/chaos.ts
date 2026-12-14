import { recordCrash } from '@/lib/game/crashes';
import { gameRandom, pickChaosTarget } from '@/lib/game/random';
import { chaosSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, DataContext } from '../types';

/**
 * `chaos` with any arguments (`chaos start` on the chip, inventory §6): breaks a random pod on a Ready
 * node and hints at the fix, as a link. A clone's hint names its original, since a replica belongs to its
 * deployment. With every pod already failing it changes nothing (design §4, my wording). The crash is
 * noted, so Self-heal heals in crash order (#256).
 */
export function chaos(_cmd: ParsedCommand, { snapshot }: DataContext): CommandResult {
  const slug = pickChaosTarget(snapshot, gameRandom);
  if (slug === undefined) return { kind: 'error', message: 'chaos: every pod is already failing' };
  recordCrash(slug);
  const pod = snapshot.projects.find((project) => project.slug === slug);
  const fix = `kubectl rollout restart deploy/${pod?.cloneOf ?? slug}`;
  return {
    kind: 'lines',
    lines: [
      { text: `chaos: ${slug} is in CrashLoopBackOff`, tone: 'error' },
      // The fix is a link, so phones (no command input) can run it too: everything works without typing.
      { text: `hint: ${fix}`, tone: 'warn', parts: ['hint: ', { text: fix, run: fix }] },
    ],
    game: chaosSteps(slug),
  };
}
