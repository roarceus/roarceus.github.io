import { describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { deleteSteps } from '@/lib/game/steps';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { deletePod } from './delete';

function run(input: string, snapshot: ClusterSnapshot = SNAPSHOT) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return deletePod(parsed.command, ctx({ snapshot }));
}

const READY_ONLY = 'error: only pods on Ready nodes can be recreated here';

describe('delete pod', () => {
  it('is an unknown command without chaosMode (off in tests, as in production)', async () => {
    expect(await exec('kubectl delete pod asktrace')).toMatchObject({
      kind: 'error',
      message: 'error: unknown command "delete pod asktrace"',
    });
  });

  it('prints the first two lines and hands the sequence over', () => {
    const result = as(run('kubectl delete pod asktrace'), 'lines');
    expect(result.lines).toEqual([
      { text: 'pod "asktrace" deleted', tone: 'warn' },
      { text: 'controller-manager: replicaset wants 1, has 0', tone: 'muted' },
    ]);
    expect(result.game).toEqual(deleteSteps(SNAPSHOT, 'asktrace'));
  });

  it('takes the pod/<name> form and the po short name', () => {
    expect(as(run('kubectl delete pod/asktrace'), 'lines').lines[0]?.text).toBe('pod "asktrace" deleted');
    expect(as(run('kubectl delete po asktrace'), 'lines').lines[0]?.text).toBe('pod "asktrace" deleted');
  });

  it('recreates a clone like any pod', () => {
    const live = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    const result = as(run('kubectl delete pod asktrace-r2', live), 'lines');
    expect(result.lines[0]?.text).toBe('pod "asktrace-r2" deleted');
    expect(result.game).toEqual(deleteSteps(live, 'asktrace-r2'));
  });

  it('refuses an unscheduled pod', () => {
    expect(run('kubectl delete pod roarceus-github-io')).toEqual({ kind: 'error', message: READY_ONLY });
  });

  it('refuses a pod on a cordoned node', () => {
    const cordoned: ClusterSnapshot = {
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'northeastern' })),
    };
    expect(run('kubectl delete pod asktrace', cordoned)).toEqual({ kind: 'error', message: READY_ONLY });
  });

  it('refuses anything but a pod', () => {
    expect(run('kubectl delete node northeastern')).toEqual({ kind: 'error', message: READY_ONLY });
  });

  it("answers as kubectl for a pod that doesn't exist or a missing name", () => {
    expect(run('kubectl delete pod nope')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): pods "nope" not found',
    });
    expect(run('kubectl delete pod')).toEqual({
      kind: 'error',
      message: 'error: resource(s) were provided, but no name was specified',
    });
    expect(run('kubectl delete')).toEqual({
      kind: 'error',
      message: 'error: You must provide one or more resources by argument or filename.',
    });
  });
});
