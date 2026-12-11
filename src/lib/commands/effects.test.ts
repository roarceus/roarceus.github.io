import { describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { parse } from '@/lib/parser/parse';

import { panelEffect, type PanelEffect } from './effects';
import { ctx, SNAPSHOT } from './fixtures';
import { execute } from './run';

import type { CommandResult, InteriorView } from './types';

/** Runs a line, as the terminal does, and returns its panel effect. */
async function effectOf(input: string, snapshot: ClusterSnapshot = SNAPSHOT) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  const result = await execute(parsed.command, ctx({ snapshot }));
  return panelEffect(parsed.command, result, snapshot);
}

/** A list view: lists keep the skill filter, but projects and skills clear it (inventory §1). */
const list = (kind: string, filter: PanelEffect['filter'] = 'keep'): PanelEffect => ({
  selection: undefined,
  panel: { kind } as PanelEffect['panel'],
  filter,
});

describe('panelEffect', () => {
  it('opens the experience list for get nodes (and get experience)', async () => {
    expect(await effectOf('kubectl get nodes')).toEqual(list('experience'));
    expect(await effectOf('get no')).toEqual(list('experience'));
    expect(await effectOf('kubectl get experience')).toEqual(list('experience'));
  });

  it('opens the projects list for get pods and get projects, with any other flags', async () => {
    expect(await effectOf('kubectl get pods')).toEqual(list('projects', 'clear'));
    expect(await effectOf('get projects')).toEqual(list('projects', 'clear'));
    expect(await effectOf('kubectl get pods -n projects -o wide')).toEqual(list('projects', 'clear'));
    expect(await effectOf('kubectl get pods asktrace')).toEqual(list('projects', 'clear'));
  });

  it('opens the skill view and lights the skill for a label selector', async () => {
    expect(await effectOf('kubectl get pods -l skill=Go')).toEqual({
      selection: undefined,
      panel: { kind: 'skill', name: 'go' },
      filter: { skill: 'go' },
    });
    expect(await effectOf('get projects -l skill=kafka')).toMatchObject({
      panel: { kind: 'skill', name: 'kafka' },
    });
  });

  it('still opens the skill view when nothing matches (No resources found)', async () => {
    expect(await effectOf('kubectl get pods -l skill=cobol')).toEqual({
      selection: undefined,
      panel: { kind: 'skill', name: 'cobol' },
      filter: { skill: 'cobol' },
    });
  });

  it('leaves a selector on another key alone', async () => {
    expect(await effectOf('kubectl get pods -l app=web')).toBeUndefined();
  });

  it('opens the skills list for top skills', async () => {
    expect(await effectOf('kubectl top skills')).toEqual(list('skills', 'clear'));
  });

  it('selects the first certificate and shows the list for get certificates', async () => {
    const expected: PanelEffect = {
      selection: { kind: 'certificate', name: 'cka' },
      panel: { kind: 'certificates' },
      filter: 'keep',
    };
    expect(await effectOf('kubectl get certificates')).toEqual(expected);
    expect(await effectOf('get certs')).toEqual(expected);
  });

  it('selects nothing for get certificates when there are none', async () => {
    expect(await effectOf('kubectl get certificates', { ...SNAPSHOT, certifications: [] })).toEqual(
      list('certificates'),
    );
  });

  it('opens the achievements list for get achievements', async () => {
    expect(await effectOf('kubectl get achievements')).toEqual(list('achievements'));
  });

  it('opens the updates list for logs updates and get events', async () => {
    expect(await effectOf('kubectl logs updates')).toEqual(list('updates'));
    expect(await effectOf('kubectl logs -f updates')).toEqual(list('updates'));
    expect(await effectOf('get events')).toEqual(list('updates'));
  });

  it("selects an achievement's node and shows the achievement", async () => {
    const snapshot: ClusterSnapshot = {
      ...SNAPSHOT,
      achievements: SNAPSHOT.achievements.map((item) => ({ ...item, node: 'northeastern' })),
    };
    expect(await effectOf('kubectl describe achievement hackathon-win', snapshot)).toEqual({
      selection: { kind: 'node', name: 'northeastern' },
      panel: { kind: 'achievement', name: 'hackathon-win' },
      filter: 'clear',
    });
  });

  it('selects nothing for an achievement with no node', async () => {
    expect(await effectOf('kubectl describe achievement hackathon-win')).toEqual({
      selection: undefined,
      panel: { kind: 'achievement', name: 'hackathon-win' },
      filter: 'clear',
    });
  });

  it('selects and shows what a describe names', async () => {
    const node = { kind: 'node', name: 'mastercontrol' } as const;
    expect(await effectOf('kubectl describe node mastercontrol')).toEqual({
      selection: node,
      panel: node,
      filter: 'clear',
    });
  });

  it('goes back to the about view for cluster-info', async () => {
    expect(await effectOf('kubectl cluster-info')).toEqual({
      selection: undefined,
      panel: undefined,
      filter: 'clear',
    });
  });

  it('changes nothing for errors, yaml and name output, or the kube-system namespace', async () => {
    for (const input of [
      'kubectl get pods -o yaml',
      'kubectl get pods -o name',
      'kubectl get pods -n kube-system',
      'kubectl get componentstatuses',
      'kubectl get nodes nowhere',
      'kubectl logs nothing',
      'kubectl version',
      'kubectl describe node nowhere',
    ]) {
      expect(await effectOf(input), input).toBeUndefined();
    }
  });
});

describe('panelEffect inside a pod (#107)', () => {
  const command = (input: string) => {
    const parsed = parse(input);
    if (!parsed.ok) throw new Error(parsed.error);
    return parsed.command;
  };
  const view: InteriorView = {
    part: 'secret',
    pod: 'asktrace',
    run: 'kubectl get secret asktrace-story -o yaml',
    title: 'Secret: the story',
    blocks: [],
  };

  it('shows the view a result carries, with its pod selected', () => {
    const result: CommandResult = { kind: 'yaml', text: '', pod: 'asktrace', view };
    expect(panelEffect(command('get secret -o yaml'), result, SNAPSHOT)).toEqual({
      selection: { kind: 'pod', name: 'asktrace' },
      panel: { kind: 'interior', view },
      filter: 'clear',
    });
  });

  it('changes nothing for a result inside a pod with no view (an error, help)', () => {
    const result: CommandResult = { kind: 'error', message: 'nope', pod: 'asktrace' };
    expect(panelEffect(command('get secret nope'), result, SNAPSHOT)).toBeUndefined();
    const help: CommandResult = { kind: 'lines', lines: [], pod: 'asktrace' };
    expect(panelEffect(command('help'), help, SNAPSHOT)).toBeUndefined();
  });

  it('shows the pod it left after exit, with the pod selected', () => {
    const result: CommandResult = { kind: 'lines', lines: [{ text: 'exit' }], left: 'asktrace' };
    expect(panelEffect(command('exit'), result, SNAPSHOT)).toEqual({
      selection: { kind: 'pod', name: 'asktrace' },
      panel: { kind: 'pod', name: 'asktrace' },
      filter: 'clear',
    });
  });
});

describe('panelEffect for a game command (Stage 6)', () => {
  it('shows and selects what the sequence selects first: the pod delete pod takes down', () => {
    const parsed = parse('delete pod asktrace');
    if (!parsed.ok) throw new Error(parsed.error);
    const pod = { kind: 'pod', name: 'asktrace' } as const;
    const result: CommandResult = { kind: 'lines', lines: [], game: [{ kind: 'select', selection: pod }] };
    expect(panelEffect(parsed.command, result, SNAPSHOT)).toEqual({
      selection: pod,
      panel: pod,
      filter: 'clear',
    });
  });
});
