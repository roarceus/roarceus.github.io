import { describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { restartSteps } from '@/lib/game/steps';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { rollout } from './rollout';

function run(input: string, snapshot: ClusterSnapshot = SNAPSHOT) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return rollout(parsed.command, ctx({ snapshot }));
}

const notFound = (name: string) => ({
  kind: 'error',
  message: `Error from server (NotFound): deployments.apps "${name}" not found`,
});

describe('rollout restart', () => {
  it('is an unknown command without chaosMode (off in tests, as in production)', async () => {
    expect(await exec('kubectl rollout restart deploy/asktrace')).toMatchObject({
      kind: 'error',
      message: 'error: unknown command "rollout restart deploy/asktrace"',
    });
  });

  it('prints the first line and hands the sequence over', () => {
    const result = as(run('kubectl rollout restart deploy/asktrace'), 'lines');
    expect(result.lines).toEqual([{ text: 'deployment.apps/asktrace restarted', tone: 'ok' }]);
    expect(result.game).toEqual(restartSteps(SNAPSHOT, 'asktrace'));
  });

  it.each([
    'kubectl rollout restart asktrace',
    'kubectl rollout restart deployment/asktrace',
    'kubectl rollout restart deployments/asktrace',
  ])('takes the bare name and the long type names: %s', (input) => {
    expect(as(run(input), 'lines').lines).toEqual([
      { text: 'deployment.apps/asktrace restarted', tone: 'ok' },
    ]);
  });

  it('prints the badge line on every restart, even of a healthy pod', () => {
    const steps = as(run('kubectl rollout restart deploy/deployment-gating-bot'), 'lines').game ?? [];
    expect(steps.at(-1)).toEqual({
      kind: 'print',
      lines: [
        { text: 'deployment.apps/deployment-gating-bot restarted', tone: 'ok' },
        { text: 'deployment-gating-bot   1/1   Running', tone: 'ok' },
        { text: 'badge unlocked: survived chaos', tone: 'warn' },
      ],
    });
  });

  it('restarts the clones with their original', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    expect(as(run('kubectl rollout restart deploy/asktrace', live), 'lines').game).toEqual(
      restartSteps(live, 'asktrace'),
    );
  });

  it('does not find a clone, an unknown name, or an unscheduled pod', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    expect(run('kubectl rollout restart deploy/asktrace-r2', live)).toEqual(notFound('asktrace-r2'));
    expect(run('kubectl rollout restart deploy/nope')).toEqual(notFound('nope'));
    expect(run('kubectl rollout restart roarceus-github-io')).toEqual(notFound('roarceus-github-io'));
  });

  it('restarts a pod on a cordoned node, as the concept does', () => {
    const cordoned: ClusterSnapshot = {
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'northeastern' })),
    };
    expect(as(run('kubectl rollout restart asktrace', cordoned), 'lines').lines[0]?.text).toBe(
      'deployment.apps/asktrace restarted',
    );
  });

  it('asks for a resource when none is given', () => {
    expect(run('kubectl rollout restart deploy/')).toEqual({
      kind: 'error',
      message: 'error: required resource not specified',
    });
    expect(run('kubectl rollout restart')).toEqual({
      kind: 'error',
      message: 'error: required resource not specified',
    });
  });

  it('knows only the restart subcommand', () => {
    expect(run('kubectl rollout status deploy/asktrace')).toMatchObject({
      kind: 'error',
      message: 'error: unknown command "rollout status deploy/asktrace"',
    });
    expect(run('kubectl rollout')).toMatchObject({
      kind: 'error',
      message: 'error: unknown command "rollout"',
    });
  });
});
