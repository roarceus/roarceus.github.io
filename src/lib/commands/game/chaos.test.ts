import { afterEach, describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { seedRandom } from '@/lib/game/random';
import { chaosSteps } from '@/lib/game/steps';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { chaos } from './chaos';

function run(input: string, snapshot: ClusterSnapshot = SNAPSHOT, pod?: string) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return chaos(parsed.command, ctx({ snapshot, pod }));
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

  it('waits for whoever watches, and says so only once it broke (#367)', () => {
    seedRandom(1);
    const { lines } = as(run('kubectl chaos start'), 'lines');
    for (const flag of ['--watch', '--watch=true']) {
      seedRandom(1);
      const result = as(run(`kubectl chaos start ${flag}`), 'lines');
      expect(result.lines).toEqual([]);
      expect(result.echo).toBe('kubectl chaos start');
      expect(result.game).toEqual(chaosSteps('deployment-gating-bot', lines));
    }
  });

  it('breaks it where it is with --watch=false: nothing is selected, so the camera stays (#367)', () => {
    seedRandom(1);
    const result = as(run('kubectl chaos start --watch=false'), 'lines');
    expect(result.lines[0]?.text).toBe('chaos: deployment-gating-bot is in CrashLoopBackOff');
    expect(result.echo).toBe('kubectl chaos start');
    expect(result.game).toEqual([
      { kind: 'phase', slug: 'deployment-gating-bot', phase: 'CrashLoopBackOff' },
    ]);
  });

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

  describe('inside a pod (#362)', () => {
    const GONE = 'command terminated with exit code 137';
    const crashed = withGame(SNAPSHOT, {
      ...emptyGame(),
      pods: { asktrace: { phase: 'CrashLoopBackOff', size: 1 } },
    });

    it('crashes that pod whatever the dice say, and ends the session', () => {
      for (const seed of [1, 2, 3, 4, 5]) {
        seedRandom(seed);
        const result = as(run('kubectl chaos start', SNAPSHOT, 'asktrace'), 'lines');
        expect(result.lines.map(({ text }) => text)).toEqual([
          'chaos: asktrace is in CrashLoopBackOff',
          GONE,
          'hint: kubectl rollout restart deploy/asktrace',
        ]);
        expect(result.game).toEqual(chaosSteps('asktrace'));
        expect(result.leave).toBe(true);
      }
    });

    it('breaks another when that one is failing already, and steps out to it', () => {
      const result = as(run('kubectl chaos start', crashed, 'asktrace'), 'lines');
      expect(result.lines[0]?.text).toBe('chaos: deployment-gating-bot is in CrashLoopBackOff');
      expect(result.lines.map(({ text }) => text)).not.toContain(GONE);
      expect(result.leave).toBe(true);
    });

    it('breaks another when that one is on a cordoned node', () => {
      const cordoned: ClusterSnapshot = {
        ...SNAPSHOT,
        nodes: SNAPSHOT.nodes.map((node) =>
          node.name === 'northeastern' ? { ...node, cordoned: true } : node,
        ),
      };
      const result = as(run('kubectl chaos start', cordoned, 'asktrace'), 'lines');
      expect(result.lines[0]?.text).toBe('chaos: deployment-gating-bot is in CrashLoopBackOff');
    });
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
    expect(run('kubectl chaos start --watch=true', live).echo).toBe('kubectl chaos start');
  });
});
