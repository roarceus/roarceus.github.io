import { afterEach, describe, expect, it } from 'vitest';

import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';
import { seedRandom } from '@/lib/game/random';
import { deleteSteps, healSteps } from '@/lib/game/steps';
import { parse } from '@/lib/parser/parse';

import { ctx, SNAPSHOT } from '../fixtures';
import { as, exec } from '../test-utils';
import { chaos } from './chaos';
import { deletePod } from './delete';

function run(input: string, snapshot: ClusterSnapshot = SNAPSHOT) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return deletePod(parsed.command, ctx({ snapshot }));
}

const READY_ONLY = 'error: only pods on Ready nodes can be recreated here';

describe('delete pod', () => {
  it('runs through the registry, as in production', async () => {
    expect(await exec('kubectl delete pod asktrace')).toEqual(run('kubectl delete pod asktrace'));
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

  it('refuses a replica waiting for room (#280)', () => {
    const live = withGame(SNAPSHOT, {
      ...emptyGame(),
      replicas: { asktrace: 2 },
      waiting: ['asktrace-r2'],
    });
    expect(run('kubectl delete pod asktrace-r2', live)).toEqual({ kind: 'error', message: READY_ONLY });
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

const SELF_HEAL = 'kubectl delete pods --field-selector=status.phase=Failed';

/** The live snapshot with these phases (and replicas). */
const live = (phases: Record<string, PodPhase>, replicas: Record<string, number> = {}) =>
  withGame(SNAPSHOT, {
    pods: Object.fromEntries(Object.entries(phases).map(([slug, phase]) => [slug, { phase, size: 1 }])),
    replicas,
  });

/** `chaos start` on `snapshot`, as the chip runs it: it records the crash, and its pod is returned. */
function crash(snapshot: ClusterSnapshot): string {
  const parsed = parse('kubectl chaos start');
  if (!parsed.ok) throw new Error(parsed.error);
  const result = as(chaos(parsed.command, ctx({ snapshot })), 'lines');
  const step = result.game?.find((each) => each.kind === 'phase');
  if (step?.kind !== 'phase') throw new Error('chaos changed nothing');
  return step.slug;
}

afterEach(() => {
  seedRandom(Date.now());
});

describe('delete pods --field-selector=status.phase=Failed (#256)', () => {
  it('runs through the registry, as in production', async () => {
    expect(await exec(SELF_HEAL)).toEqual(run(SELF_HEAL));
  });

  it('with nothing failing, says so, counts the pods, links chaos start, and changes nothing', () => {
    const result = as(run(SELF_HEAL), 'lines');
    expect(result.lines).toEqual([
      { text: 'No resources found in projects namespace.', tone: 'warn' },
      { text: 'self-heal: all 3 pods healthy, nothing to heal', tone: 'muted' },
      {
        text: 'hint: kubectl chaos start',
        tone: 'warn',
        parts: ['hint: ', { text: 'kubectl chaos start', run: 'kubectl chaos start' }],
      },
    ]);
    expect(result.game).toBeUndefined();
  });

  it('counts the replicas in the live snapshot', () => {
    const result = as(run(SELF_HEAL, live({}, { asktrace: 3 })), 'lines');
    expect(result.lines[1]?.text).toBe('self-heal: all 5 pods healthy, nothing to heal');
  });

  it('heals one failing pod exactly as delete pod does, and steps out of a pod to show it (#362)', () => {
    const snapshot = live({ asktrace: 'CrashLoopBackOff' });
    const same = as(run('kubectl delete pod asktrace', snapshot), 'lines');
    expect(same.leave).toBeUndefined();
    expect(run(SELF_HEAL, snapshot)).toEqual({ ...same, leave: true });
  });

  it('takes the selector after a space, and pod or po', () => {
    const snapshot = live({ asktrace: 'CrashLoopBackOff' });
    const expected = run(SELF_HEAL, snapshot);
    expect(run('kubectl delete pod --field-selector status.phase=Failed', snapshot)).toEqual(expected);
    expect(run('kubectl delete po --field-selector=status.phase=Failed', snapshot)).toEqual(expected);
  });

  it('heals several failing pods in the order they crashed', () => {
    seedRandom(1);
    const first = crash(SNAPSHOT);
    const second = crash(live({ [first]: 'CrashLoopBackOff' }));
    expect([first, second]).toEqual(['deployment-gating-bot', 'asktrace']);
    const snapshot = live({ [first]: 'CrashLoopBackOff', [second]: 'CrashLoopBackOff' });
    const result = as(run(SELF_HEAL, snapshot), 'lines');
    expect(result.lines).toEqual([
      { text: 'pod "deployment-gating-bot" deleted', tone: 'warn' },
      { text: 'pod "asktrace" deleted', tone: 'warn' },
    ]);
    expect(result.game).toEqual(healSteps(snapshot, ['deployment-gating-bot', 'asktrace']));
    expect(result.leave).toBe(true);
  });

  it('deletes a pod that crashed twice once, in the order of its last crash (Review Focus 3)', () => {
    seedRandom(1);
    const bot = crash(SNAPSHOT);
    const ask = crash(live({ [bot]: 'CrashLoopBackOff' }));
    // The restart healed the bot; it crashes again, after askTRACE.
    expect(crash(live({ [ask]: 'CrashLoopBackOff' }))).toBe(bot);
    const snapshot = live({ [bot]: 'CrashLoopBackOff', [ask]: 'CrashLoopBackOff' });
    expect(as(run(SELF_HEAL, snapshot), 'lines').game).toEqual(healSteps(snapshot, [ask, bot]));
  });

  it('heals a failing replica and leaves its healthy original alone', () => {
    const snapshot = live({ 'asktrace-r2': 'CrashLoopBackOff' }, { asktrace: 2 });
    expect(run(SELF_HEAL, snapshot)).toEqual({
      ...run('kubectl delete pod asktrace-r2', snapshot),
      leave: true,
    });
  });

  it('never matches a pod mid-delete or mid-restart (Review Focus 3)', () => {
    for (const phase of ['Terminating', 'ContainerCreating', 'Running', 'Completed'] as const) {
      const result = as(run(SELF_HEAL, live({ asktrace: phase })), 'lines');
      expect(result.game).toBeUndefined();
    }
  });

  it('refuses names with a selector, and any other selector', () => {
    expect(run('kubectl delete pod asktrace --field-selector=status.phase=Failed')).toEqual({
      kind: 'error',
      message: 'error: name cannot be provided when a selector is specified',
    });
    expect(run('kubectl delete pods --field-selector=status.phase=Running')).toEqual({
      kind: 'error',
      message: 'error: only --field-selector=status.phase=Failed works here',
    });
  });
});

describe('delete pod a b c (#256)', () => {
  it('deletes each pod, then recreates them one after another in the order typed', () => {
    const result = as(run('kubectl delete pod deployment-gating-bot asktrace'), 'lines');
    expect(result.lines).toEqual([
      { text: 'pod "deployment-gating-bot" deleted', tone: 'warn' },
      { text: 'pod "asktrace" deleted', tone: 'warn' },
    ]);
    expect(result.game).toEqual(healSteps(SNAPSHOT, ['deployment-gating-bot', 'asktrace']));
  });

  it('takes pod/<name> for each, and deletes a name typed twice once', () => {
    const expected = run('kubectl delete pod asktrace deployment-gating-bot');
    expect(run('kubectl delete pod/asktrace pod/deployment-gating-bot')).toEqual(expected);
    expect(run('kubectl delete pods asktrace deployment-gating-bot asktrace')).toEqual(expected);
  });

  it('answers for each name it cannot delete, and recreates the rest', () => {
    const result = as(run('kubectl delete pod nope asktrace roarceus-github-io'), 'lines');
    expect(result.lines).toEqual([
      { text: 'Error from server (NotFound): pods "nope" not found', tone: 'error' },
      { text: 'pod "asktrace" deleted', tone: 'warn' },
      { text: READY_ONLY, tone: 'error' },
    ]);
    expect(result.game).toEqual(healSteps(SNAPSHOT, ['asktrace']));
  });

  it('deletes one name typed twice exactly as delete pod does', () => {
    const expected = run('kubectl delete pod asktrace');
    expect(run('kubectl delete pod asktrace asktrace')).toEqual(expected);
    expect(run('kubectl delete pod/asktrace pod/asktrace')).toEqual(expected);
  });

  it('refuses a type that is not a pod among type/name arguments', () => {
    const result = as(run('kubectl delete pod/asktrace deploy/deployment-gating-bot'), 'lines');
    expect(result.lines).toEqual([
      { text: 'pod "asktrace" deleted', tone: 'warn' },
      { text: READY_ONLY, tone: 'error' },
    ]);
    expect(result.game).toEqual(healSteps(SNAPSHOT, ['asktrace']));
  });

  it('changes nothing when no name can be deleted', () => {
    const result = as(run('kubectl delete pod nope roarceus-github-io'), 'lines');
    expect(result.lines.map(({ tone }) => tone)).toEqual(['error', 'error']);
    expect(result.game).toBeUndefined();
  });
});

describe('Self-heal with replicas waiting for room (#280)', () => {
  it('counts only the pods that run as healthy', () => {
    const live = withGame(SNAPSHOT, {
      ...emptyGame(),
      replicas: { asktrace: 3 },
      waiting: ['asktrace-r3'],
    });
    const { lines, game } = as(run('kubectl delete po --field-selector=status.phase=Failed', live), 'lines');
    // Every pod but asktrace-r3, which waits.
    expect(lines[1]?.text).toBe('self-heal: all 4 pods healthy, nothing to heal');
    expect(game).toBeUndefined();
  });
});
