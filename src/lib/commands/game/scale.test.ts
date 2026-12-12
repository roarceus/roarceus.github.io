import { describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { scaleSteps } from '@/lib/game/steps';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { scale } from './scale';

function run(input: string, snapshot: ClusterSnapshot = SNAPSHOT) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return scale(parsed.command, ctx({ snapshot }));
}

const TRY = { kind: 'error', message: 'error: try scale deploy/<pod on a Ready node> --replicas=1..4' };

describe('scale', () => {
  it('is an unknown command without chaosMode (off in tests, as in production)', async () => {
    expect(await exec('kubectl scale deploy/asktrace --replicas=3')).toMatchObject({
      kind: 'error',
      message: 'error: unknown command "scale deploy/asktrace --replicas=3"',
    });
  });

  it('prints the line and hands the sequence over', () => {
    const result = as(run('kubectl scale deploy/asktrace --replicas=3'), 'lines');
    expect(result.lines).toEqual([{ text: 'deployment.apps/asktrace scaled to 3', tone: 'ok' }]);
    expect(result.game).toEqual(scaleSteps(SNAPSHOT, 'asktrace', 3));
  });

  it.each([
    'kubectl scale asktrace --replicas=2',
    'kubectl scale deployment/asktrace --replicas=2',
    'kubectl scale deployments/asktrace --replicas=2',
    'kubectl scale --replicas=2 deploy/asktrace',
  ])('takes the bare name, the long type names, and the flag first: %s', (input) => {
    expect(as(run(input), 'lines').lines).toEqual([
      { text: 'deployment.apps/asktrace scaled to 2', tone: 'ok' },
    ]);
  });

  it('scales down and to the same count', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 4 } });
    expect(as(run('kubectl scale deploy/asktrace --replicas=1', live), 'lines').game).toEqual(
      scaleSteps(live, 'asktrace', 1),
    );
    expect(as(run('kubectl scale deploy/asktrace --replicas=4', live), 'lines').lines[0]?.text).toBe(
      'deployment.apps/asktrace scaled to 4',
    );
  });

  it.each(['--replicas=0', '--replicas=5', '--replicas=x', '--replicas=2.5', '--replicas=', ''])(
    'refuses a count outside 1..4: "%s"',
    (flag) => {
      expect(run(`kubectl scale deploy/asktrace ${flag}`)).toEqual(TRY);
    },
  );

  it('refuses a clone, an unscheduled pod, an unknown name, or no name', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    expect(run('kubectl scale deploy/asktrace-r2 --replicas=2', live)).toEqual(TRY);
    expect(run('kubectl scale deploy/roarceus-github-io --replicas=2')).toEqual(TRY);
    expect(run('kubectl scale deploy/nope --replicas=2')).toEqual(TRY);
    expect(run('kubectl scale deploy/ --replicas=2')).toEqual(TRY);
    expect(run('kubectl scale --replicas=2')).toEqual(TRY);
  });

  it('refuses a pod on a cordoned node', () => {
    const cordoned: ClusterSnapshot = {
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'northeastern' })),
    };
    expect(run('kubectl scale deploy/asktrace --replicas=2', cordoned)).toEqual(TRY);
  });
});
