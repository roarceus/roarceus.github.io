import { recordCrash } from '@/lib/game/crashes';
import { breakablePods } from '@/lib/game/health';
import { gameRandom, pickChaosTarget } from '@/lib/game/random';
import { chaosSteps } from '@/lib/game/steps';
import type { ParsedCommand } from '@/lib/parser/parse';

import type { CommandResult, DataContext, Line } from '../types';

/**
 * `chaos` with any arguments (`chaos start` on the chip, inventory §6): breaks a random pod on a Ready
 * node and hints at the fix, as a link. A clone's hint names its original, since a replica belongs to its
 * deployment. With every pod already failing it changes nothing (design §4, my wording). The crash is
 * noted, so Self-heal heals in crash order (#256). Inside a pod it breaks that one, if it can, and the session ends as
 * with kubectl; either way the visitor steps out, to see what broke (#362).
 *
 * `--watch` is the plunger's (#367): the pod breaks once the camera is there. With `--watch=false` the visitor went on to
 * something else meanwhile, so it breaks where it is and the camera stays.
 */
export function chaos(
  { flags: { watch } }: ParsedCommand,
  { snapshot, pod: inside }: DataContext,
): CommandResult {
  const here = inside !== undefined && breakablePods(snapshot).includes(inside);
  const slug = here ? inside : pickChaosTarget(snapshot, gameRandom);
  const echo = watch !== undefined && { echo: 'kubectl chaos start' };
  if (slug === undefined) return { kind: 'error', message: 'chaos: every pod is already failing', ...echo };
  recordCrash(slug);
  const pod = snapshot.projects.find((project) => project.slug === slug);
  const fix = `kubectl rollout restart deploy/${pod?.cloneOf ?? slug}`;
  const lines: Line[] = [
    { text: `chaos: ${slug} is in CrashLoopBackOff`, tone: 'error' },
    ...(here ? [{ text: 'command terminated with exit code 137' }] : []),
    // The fix is a link, so phones (no command input) can run it too: everything works without typing.
    { text: `hint: ${fix}`, tone: 'warn', parts: ['hint: ', { text: fix, run: fix }] },
  ];
  const watches = watch === true || watch === 'true';
  return {
    kind: 'lines',
    lines: watches ? [] : lines,
    game: watch === 'false' ? chaosSteps(slug).slice(1) : chaosSteps(slug, watches ? lines : undefined),
    leave: true,
    ...echo,
  };
}
