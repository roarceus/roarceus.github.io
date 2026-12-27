import { describe, expect, it } from 'vitest';

import { commandChips } from '@/config/chips';
import { withGame, type GameState } from '@/lib/game/overlay';

import { ctx, SNAPSHOT } from './fixtures';
import { nextSteps } from './next-steps';
import { exec } from './test-utils';

import type { CommandContext, InteriorView, PanelTarget } from './types';

const BUTTONS = commandChips();
const steps = async (input: string, overrides: Partial<CommandContext> = {}) =>
  nextSteps({ input, result: await exec(input, overrides) }, ctx(overrides), BUTTONS);
const labels = async (input: string, overrides: Partial<CommandContext> = {}) =>
  (await steps(input, overrides)).map(({ label }) => label);
const live = (game: Partial<GameState>) => ({
  snapshot: withGame(SNAPSHOT, { pods: {}, replicas: {}, ...game }),
});

const START = ['Projects', 'Step inside a pod', 'Break something'];

describe('nextSteps', () => {
  it.each(['kubectl cluster-info', 'help', 'version', 'kubectl nope'])(
    'has the start for %s',
    async (input) => {
      expect(await labels(input)).toEqual(START);
    },
  );

  it('has the start with nothing run, and before the data is there', () => {
    expect(nextSteps(undefined, ctx(), BUTTONS).map(({ label }) => label)).toEqual(START);
    expect(nextSteps(undefined, ctx({ snapshot: undefined }), BUTTONS).map(({ label }) => label)).toEqual(
      START,
    );
  });

  it.each(['kubectl get pods -n projects', 'get projects', 'k get deploy'])(
    'after %s, looks at the first project',
    async (input) => {
      expect(await steps(input)).toEqual([
        { label: 'Look at askTRACE', command: 'describe pod asktrace' },
        { label: 'Step inside a pod', command: 'exec -it asktrace -- sh' },
        { label: 'Break something', command: 'chaos start' },
      ]);
    },
  );

  it.each(['kubectl describe pod asktrace', 'describe deploy/asktrace', 'k describe pod/asktrace'])(
    'after %s, goes on with that project',
    async (input) => {
      expect(await steps(input)).toEqual([
        { label: 'Step inside it', command: 'exec -it asktrace -- sh' },
        { label: 'Run 3 copies', command: 'scale deploy/asktrace --replicas=3' },
        { label: 'Delete it', command: 'delete pod asktrace' },
      ]);
    },
  );

  it('offers one copy again once it runs more, from a copy too', async () => {
    const more = live({ replicas: { asktrace: 3 } });
    expect(await steps('describe pod asktrace-r2', more)).toContainEqual({
      label: 'Run 1 copy',
      command: 'scale deploy/asktrace --replicas=1',
    });
    expect(await labels('scale deploy/asktrace --replicas=3', more)).toEqual([
      'Step inside it',
      'Run 1 copy',
      'Delete it',
    ]);
  });

  it('leaves out what a cordoned island or a project off the map refuses', async () => {
    const snapshot = { ...SNAPSHOT, nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: true })) };
    expect(await labels('describe pod asktrace', { snapshot })).toEqual([
      'Step inside it',
      'Projects',
      'Skills',
    ]);
    expect(await labels('describe pod roarceus-github-io')).toEqual(START);
  });

  it('after the islands or one of them, looks at a project there', async () => {
    expect(await steps('get nodes')).toEqual([
      { label: 'Look at askTRACE', command: 'describe pod asktrace' },
      { label: 'Projects', command: 'get pods -n projects' },
      { label: 'Skills', command: 'top skills' },
    ]);
    expect((await steps('describe node mastercontrol'))[0]).toEqual({
      label: 'Look at deployment-gating-bot',
      command: 'describe pod deployment-gating-bot',
    });
    // The lighthouse has no projects.
    expect(await labels('describe node control-plane')).toEqual(['Projects', 'Skills', 'Step inside a pod']);
  });

  it('after the skills, shows projects with the highest rated one a project uses', async () => {
    const [first] = SNAPSHOT.projects;
    if (!first) throw new Error('the fixture has no projects');
    const snapshot = { ...SNAPSHOT, projects: [{ ...first, tech: ['Git', 'gcp'] }] };
    expect(await steps('top skills', { snapshot })).toEqual([
      { label: 'Projects with GCP', command: 'get pods -l skill=gcp' },
      { label: 'Projects', command: 'get pods -n projects' },
      { label: 'Certifications', command: 'get certificates' },
    ]);
  });

  it('after one skill, looks at the first project with it', async () => {
    expect((await steps('get pods -l skill=probot'))[0]).toEqual({
      label: 'Look at deployment-gating-bot',
      command: 'describe pod deployment-gating-bot',
    });
  });

  it('looks at no project when the answer has none', async () => {
    expect(await labels('get pods -l kafka')).toEqual(['Projects', 'Certifications', 'Step inside a pod']);
  });

  it.each([
    ['get certificates', ['Achievements', 'Updates', 'Projects']],
    ['describe certificate cka', ['Achievements', 'Updates', 'Projects']],
    ['get achievements', ['Certifications', 'Updates', 'Projects']],
    ['logs updates', ['Certifications', 'Achievements', 'Projects']],
    ['get events', ['Certifications', 'Achievements', 'Projects']],
  ])('after %s, offers the other two', async (input, expected) => {
    expect(await labels(input)).toEqual(expected);
  });

  describe('inside a pod', () => {
    type Part = InteriorView['part'];
    const room = (part: Part | undefined): PanelTarget | undefined =>
      part && { kind: 'interior', view: { part, pod: 'asktrace', run: '', title: '', blocks: [] } };
    const inside = (open?: Part, more: Partial<CommandContext> = {}) =>
      nextSteps(undefined, ctx({ pod: 'asktrace', ...more }), BUTTONS, room(open));

    it.each([
      [undefined, 'ConfigMap', 'Read the secret'],
      ['container', 'ConfigMap', 'Read the secret'],
      ['configmap', 'Read the secret', 'Service'],
      ['secret', 'Read the secret', 'Service'],
      ['decoded', 'Service', 'Events'],
      ['service', 'Events', 'Container'],
      ['events', 'Container', 'ConfigMap'],
    ] as const)('goes on from %s to %s and %s', (open, ...next) => {
      expect(inside(open).map(({ label }) => label)).toEqual([...next, 'Break something', 'Leave']);
    });

    it('goes round the whole room by its first button', async () => {
      let open: Part | undefined;
      const seen: unknown[] = [];
      for (let i = 0; i < 5; i++) {
        const { view } = await exec(inside(open)[0]?.command ?? '', { pod: 'asktrace' });
        open = view?.part;
        seen.push(open);
      }
      expect(seen).toEqual(['configmap', 'decoded', 'service', 'events', 'container']);
      expect(inside(open)[0]?.label).toBe('ConfigMap');
    });

    it('goes by what is open, whatever ran last', async () => {
      const result = await exec('help', { pod: 'asktrace' });
      const next = nextSteps({ input: 'help', result }, ctx({ pod: 'asktrace' }), BUTTONS, room('service'));
      expect(next[0]?.label).toBe('Events');
    });

    it('offers no breaking with nothing left to break', () => {
      const pod = { phase: 'CrashLoopBackOff', size: 1 } as const;
      const all = live({ pods: { asktrace: pod, 'deployment-gating-bot': pod } });
      expect(inside(undefined, all).map(({ label }) => label)).toEqual([
        'ConfigMap',
        'Read the secret',
        'Leave',
      ]);
    });
  });

  describe('while something is broken', () => {
    const CRASHED = { phase: 'CrashLoopBackOff', size: 1 } as const;
    const broken = (...slugs: string[]) =>
      ctx(
        live({ pods: Object.fromEntries(slugs.map((slug) => [slug, CRASHED])), replicas: { asktrace: 2 } }),
      );
    const at = (name: string) => ({ kind: 'pod', name }) as const;
    const HEAL = { label: 'Self-heal', command: 'delete po --field-selector=status.phase=Failed' };
    const BREAK = { label: 'Break something', command: 'chaos start' };
    const BOT = 'deployment-gating-bot';

    it('leads to the broken pod from anywhere else', () => {
      for (const shown of [undefined, { kind: 'projects' }, at(BOT)] as const)
        expect(nextSteps(undefined, broken('asktrace'), BUTTONS, shown)).toEqual([
          HEAL,
          { label: 'Look at the broken pod', command: 'describe pod asktrace' },
          BREAK,
        ]);
    });

    it('leads to a broken pod when there are more', () => {
      expect(nextSteps(undefined, broken('asktrace', BOT), BUTTONS)).toEqual([
        HEAL,
        { label: 'Look at a broken pod', command: 'describe pod asktrace' },
        BREAK,
      ]);
    });

    it('fixes the one that is open, and goes round the others', () => {
      const all = broken('asktrace', 'asktrace-r2', BOT);
      // A copy is fixed with its project.
      for (const [open, fixed, next] of [
        ['asktrace', 'asktrace', 'asktrace-r2'],
        ['asktrace-r2', 'asktrace', BOT],
        [BOT, BOT, 'asktrace'],
      ] as const)
        expect(nextSteps(undefined, all, BUTTONS, at(open))).toEqual([
          HEAL,
          { label: 'Fix it', command: `rollout restart deploy/${fixed}` },
          { label: 'Look at another broken pod', command: `describe pod ${next}` },
        ]);
    });

    it('fixes the only broken one, or breaks another, right after breaking it too', async () => {
      const result = await exec('chaos start');
      for (const last of [undefined, { input: 'kubectl chaos start', result }])
        expect(nextSteps(last, broken('asktrace'), BUTTONS, at('asktrace'))).toEqual([
          HEAL,
          { label: 'Fix it', command: 'rollout restart deploy/asktrace' },
          BREAK,
        ]);
    });

    it('offers no breaking with nothing left to break', () => {
      const names = nextSteps(undefined, broken('asktrace', 'asktrace-r2', BOT), BUTTONS);
      expect(names.map(({ label }) => label)).toEqual(['Self-heal', 'Look at a broken pod', 'Projects']);
    });
  });

  it('never offers what just ran, however it was typed', async () => {
    expect(await labels('k   chaos start')).toEqual(['Projects', 'Step inside a pod', 'Skills']);
  });

  it('offers only commands that work', async () => {
    for (const input of [
      'cluster-info',
      'get pods',
      'describe pod asktrace',
      'get nodes',
      'top skills',
      'get pods -l skill=go',
      'logs updates',
    ]) {
      const found = await steps(input);
      expect(found).toHaveLength(3);
      for (const { command } of found) expect((await exec(command)).kind, command).not.toBe('error');
    }
  });
});
