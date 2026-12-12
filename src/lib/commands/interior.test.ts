import { describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { emptyGame, withGame } from '@/lib/game/overlay';

import { SNAPSHOT } from './fixtures';
import { as, exec, texts } from './test-utils';

import type { CommandResult } from './types';

/** asktrace with a story, two links, and an update about it. */
const RICH: ClusterSnapshot = {
  ...SNAPSHOT,
  projects: SNAPSHOT.projects.map((project) =>
    project.slug === 'asktrace'
      ? {
          ...project,
          demo: 'https://www.youtube.com/watch?v=demo',
          story: ['askTRACE answers questions about course surveys.', '- Go and Python services.'],
        }
      : project,
  ),
  updates: [
    ...SNAPSHOT.updates,
    {
      slug: 'launched-asktrace',
      title: 'Launched askTRACE',
      date: '2025-04-26',
      summary: '',
      node: 'northeastern',
      project: 'asktrace',
    },
  ],
};

const inside = (input: string, pod = 'asktrace', snapshot = RICH) => exec(input, { pod, snapshot });
const podOf = (result: CommandResult) => result.pod;

describe('exec', () => {
  it("prints the concept's lines and puts the terminal inside the pod", async () => {
    for (const line of [
      'kubectl exec -it asktrace -- sh',
      'exec -it pod/asktrace -- sh',
      'k exec asktrace',
    ]) {
      const result = await exec(line);
      expect(as(result, 'lines').lines).toEqual([
        { text: 'Defaulted container "main" in pod "asktrace"', tone: 'muted' },
        {
          text: 'you are inside the pod. Click its ConfigMap, Secret, Service, or Events. Esc or "exit" to leave.',
          tone: 'ok',
        },
      ]);
      expect(podOf(result)).toBe('asktrace');
    }
  });

  it('moves from one pod to another', async () => {
    expect(podOf(await inside('exec -it deployment-gating-bot -- sh'))).toBe('deployment-gating-bot');
  });

  it('says NotFound for a pod that does not exist, and stays where it was', async () => {
    const outside = as(await exec('exec -it asktrac -- sh'), 'error');
    expect(outside).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): pods "asktrac" not found',
      suggestion: 'kubectl exec -it asktrace -- sh',
    });
    expect(outside.pod).toBeUndefined();
    expect(podOf(await inside('exec -it nope -- sh'))).toBe('asktrace');
  });

  it('refuses a pod with no node, as kubectl does', async () => {
    expect(as(await exec('exec -it roarceus-github-io -- sh'), 'error').message).toBe(
      'error: pod does not have a host assigned',
    );
  });

  it("refuses a clone: it shares its original's insides (stage-6 #153)", async () => {
    const snapshot = withGame(SNAPSHOT, { ...emptyGame(), replicas: { asktrace: 2 } });
    expect(as(await exec('exec -it asktrace-r2 -- sh', { snapshot }), 'error').message).toBe(
      'error: replicas share the same insides, step into the original pod',
    );
  });

  it('asks for a pod when there is none', async () => {
    expect(as(await exec('exec -it'), 'error')).toMatchObject({
      message: 'error: POD_NAME and COMMAND are required arguments for the exec command',
      suggestion: 'kubectl exec -it asktrace -- sh',
    });
  });
});

describe('exit', () => {
  it('leaves the pod with the line exit', async () => {
    const result = await inside('exit');
    expect(texts(result)).toEqual(['exit']);
    expect(podOf(result)).toBeUndefined();
  });

  it('is an unknown command outside a pod', async () => {
    expect(as(await exec('exit'), 'error')).toEqual({
      kind: 'error',
      message: 'error: unknown command "exit"',
      suggestion: 'kubectl help',
    });
  });
});

describe('inside a pod', () => {
  it('lists the ConfigMap with one key per technology', async () => {
    for (const line of ['get configmap', 'get cm', 'get configmaps asktrace-config']) {
      const result = await inside(line);
      expect(texts(result)).toEqual(['configmap/asktrace-config  2 keys']);
      expect(podOf(result)).toBe('asktrace');
    }
  });

  it('prints the ConfigMap as YAML', async () => {
    const { text } = as(await inside('get cm asktrace-config -o yaml'), 'yaml');
    expect(text).toBe(
      [
        'apiVersion: v1',
        'kind: ConfigMap',
        'metadata:',
        '  name: asktrace-config',
        'data:',
        '  go: "true"',
        '  kafka: "true"',
        '',
      ].join('\n'),
    );
  });

  it('lists the Secret with the hint to decode it', async () => {
    const result = as(await inside('get secret'), 'lines');
    expect(result.lines).toEqual([
      { text: 'secret/asktrace-story  Opaque  1 key' },
      { text: 'hint: press Decode to base64 -d it', tone: 'warn' },
    ]);
  });

  it('prints the Secret as YAML with the story base64-encoded', async () => {
    const { text } = as(await inside('get secret asktrace-story -o yaml'), 'yaml');
    const story = RICH.projects.find((p) => p.slug === 'asktrace')?.story.join('\n') ?? '';
    expect(text).toContain('kind: Secret\ntype: Opaque\nmetadata:\n  name: asktrace-story\ndata:\n');
    expect(text).toContain(`  story: ${btoa(story)}\n`);
  });

  it('counts the Service ports, one per link', async () => {
    for (const line of ['describe svc', 'get service', 'get svc asktrace']) {
      expect(texts(await inside(line))).toEqual(['service/asktrace  2 ports']);
    }
    expect(texts(await inside('describe svc', 'deployment-gating-bot'))).toEqual([
      'service/deployment-gating-bot  0 ports',
    ]);
  });

  it('points get events at the panel', async () => {
    expect(texts(await inside('get events'))).toEqual(['events listed in the panel']);
  });

  it('describes its own pod as the container', async () => {
    const result = await inside('describe pod asktrace');
    expect(texts(result)).toEqual([
      'Name: asktrace   Containers: main   Volumes: asktrace-config, asktrace-story',
    ]);
    expect(podOf(result)).toBe('asktrace');
  });

  it("says NotFound for another pod's resources, and stays inside", async () => {
    const result = as(await inside('get configmap safehaven-config'), 'error');
    expect(result.message).toBe('Error from server (NotFound): configmaps "safehaven-config" not found');
    expect(result.pod).toBe('asktrace');
  });

  it('leaves the pod for any other command', async () => {
    for (const line of ['get nodes', 'describe pod deployment-gating-bot', 'top skills', 'nope']) {
      expect(podOf(await inside(line))).toBeUndefined();
    }
  });

  it('hints at exec from describe pod, only for a pod with a node', async () => {
    const { lines } = as(await exec('describe pod asktrace'), 'detail');
    expect(lines.at(-1)).toEqual({
      text: 'hint: kubectl exec -it asktrace -- sh to step inside',
      tone: 'warn',
    });
    const unscheduled = as(await exec('describe pod roarceus-github-io'), 'detail');
    expect(unscheduled.lines).toHaveLength(1);
  });

  it('keeps help inside the pod', async () => {
    expect(podOf(await inside('help'))).toBe('asktrace');
  });
});

describe('outside a pod', () => {
  it('keeps the earlier answers for the interior resources', async () => {
    expect(as(await exec('get configmap'), 'error').message).toBe(
      'error: the server doesn\'t have a resource type "configmap"',
    );
    expect(as(await exec('describe svc asktrace'), 'error').message).toBe(
      'error: the server doesn\'t have a resource type "svc"',
    );
  });
});

describe('decode', () => {
  const PIPE = "kubectl get secret asktrace-story -o jsonpath='{.data.story}' | base64 -d";

  it('echoes the pipeline, says base64 is an encoding, and prints the story', async () => {
    for (const line of ['decode asktrace', PIPE]) {
      const result = as(await inside(line), 'lines');
      expect(result.echo).toBe(PIPE);
      expect(result.lines).toEqual([
        { text: 'note: base64 is an encoding, not encryption. Anyone can decode it.', tone: 'warn' },
        { text: 'askTRACE answers questions about course surveys.' },
        { text: '- Go and Python services.' },
        { text: 'decoded the story behind this project', tone: 'ok' },
      ]);
      expect(result.pod).toBe('asktrace');
    }
  });

  it("says NotFound for another pod's secret, and stays inside", async () => {
    const result = as(await inside('decode safehaven'), 'error');
    expect(result.message).toBe('Error from server (NotFound): secrets "safehaven-story" not found');
    expect(result.pod).toBe('asktrace');
  });

  it('is an unknown command outside a pod, and the pipeline finds no secret there', async () => {
    expect(as(await exec('decode asktrace'), 'error').message).toBe(
      'error: unknown command "decode asktrace"',
    );
    expect(as(await exec(PIPE), 'error').message).toBe(
      'Error from server (NotFound): secrets "asktrace-story" not found',
    );
  });
});

describe('get events --for', () => {
  it("lists a pod's events as kubectl does, from anywhere", async () => {
    for (const result of [
      await exec('get events --for pod/asktrace', { snapshot: RICH }),
      await inside('get events --for=pod/asktrace'),
    ]) {
      const table = as(result, 'table');
      expect(table.columns.map((c) => c.label)).toEqual(['LAST SEEN', 'TYPE', 'REASON', 'OBJECT', 'MESSAGE']);
      expect(table.rows).toEqual([
        {
          seen: '694d',
          type: 'Normal',
          reason: 'Scheduled',
          object: 'pod/asktrace',
          message: 'Successfully assigned projects/asktrace to northeastern',
        },
        {
          seen: '579d',
          type: 'Normal',
          reason: 'Updated',
          object: 'pod/asktrace',
          message: 'Launched askTRACE',
        },
        {
          seen: '604d',
          type: 'Normal',
          reason: 'Completed',
          object: 'pod/asktrace',
          message: 'Container main completed',
        },
      ]);
    }
  });

  it('shows a pod with no node as FailedScheduling, and a running one as Started', async () => {
    const table = as(await exec('get events --for pod/roarceus-github-io'), 'table');
    expect(table.rows.map((row) => [row.type, row.reason, row.message])).toEqual([
      ['Warning', 'FailedScheduling', '0/2 nodes are available: no node matches this pod'],
      ['Normal', 'Started', 'Started container main'],
    ]);
  });

  it('says NotFound for a pod that does not exist', async () => {
    expect(as(await exec('get events --for pod/nope'), 'error').message).toBe(
      'Error from server (NotFound): pods "nope" not found',
    );
  });

  it('finds no events for anything but a pod, and asks for a value', async () => {
    expect(texts(await exec('get events --for node/northeastern'))).toEqual([
      'No resources found in projects namespace.',
    ]);
    const missing = as(await inside('get events --for'), 'error');
    expect(missing.message).toBe("error: flag needs an argument: 'for' in --for");
    expect(missing.pod).toBe('asktrace');
  });
});
