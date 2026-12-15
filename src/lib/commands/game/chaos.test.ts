import { afterEach, describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { seedRandom } from '@/lib/game/random';
import { chaosSteps } from '@/lib/game/steps';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { chaos } from './chaos';

function run(input: string, snapshot: ClusterSnapshot = SNAPSHOT) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return chaos(parsed.command, ctx({ snapshot }));
}

// Seed 1's first number is 0.63, so it picks the second of the fixture's two candidates.
afterEach(() => {
  seedRandom(Date.now());
});

describe('chaos', () => {
  it('runs through the registry, as in production', async () => {
    seedRandom(1);
    const result = as(await exec('kubectl chaos start'), 'lines');
    expect(result.game).toBeDefined();
  });

  it('prints the two lines and hands the sequence over', () => {
    seedRandom(1);
    const result = as(run('kubectl chaos start'), 'lines');
    expect(result.lines).toEqual([
      { text: 'chaos: deployment-gating-bot is in CrashLoopBackOff', tone: 'error' },
      {
        text: 'hint: kubectl rollout restart deploy/deployment-gating-bot',
        tone: 'warn',
        parts: [
          'hint: ',
          {
            text: 'kubectl rollout restart deploy/deployment-gating-bot',
            run: 'kubectl rollout restart deploy/deployment-gating-bot',
          },
        ],
      },
    ]);
    expect(result.game).toEqual(chaosSteps('deployment-gating-bot'));
  });

  it.each(['kubectl chaos', 'kubectl chaos start', 'kubectl chaos anything at all'])(
    'runs for any arguments: %s',
    (input) => {
      seedRandom(1);
      expect(as(run(input), 'lines').lines[0]?.text).toBe(
        'chaos: deployment-gating-bot is in CrashLoopBackOff',
      );
    },
  );

  it("names a clone's original in the hint", () => {
    const live = withGame(SNAPSHOT, {
      ...emptyGame(),
      pods: {
        asktrace: { phase: 'CrashLoopBackOff', size: 1 },
        'deployment-gating-bot': { phase: 'CrashLoopBackOff', size: 1 },
      },
      replicas: { asktrace: 2 },
    });
    expect(as(run('kubectl chaos start', live), 'lines').lines).toEqual([
      { text: 'chaos: asktrace-r2 is in CrashLoopBackOff', tone: 'error' },
      {
        text: 'hint: kubectl rollout restart deploy/asktrace',
        tone: 'warn',
        parts: [
          'hint: ',
          { text: 'kubectl rollout restart deploy/asktrace', run: 'kubectl rollout restart deploy/asktrace' },
        ],
      },
    ]);
  });

  it('never breaks a replica waiting for room (#280)', () => {
    const live = withGame(SNAPSHOT, {
      pods: {
        asktrace: { phase: 'CrashLoopBackOff', size: 1 },
        'deployment-gating-bot': { phase: 'CrashLoopBackOff', size: 1 },
      },
      replicas: { asktrace: 2 },
      waiting: ['asktrace-r2'],
    });
    expect(run('kubectl chaos start', live).kind).toBe('error');
  });

  it('changes nothing when every pod is already failing', () => {
    const live = withGame(SNAPSHOT, {
      ...emptyGame(),
      pods: {
        asktrace: { phase: 'CrashLoopBackOff', size: 1 },
        'deployment-gating-bot': { phase: 'CrashLoopBackOff', size: 1 },
      },
    });
    expect(run('kubectl chaos start', live)).toEqual({
      kind: 'error',
      message: 'chaos: every pod is already failing',
    });
  });
});
