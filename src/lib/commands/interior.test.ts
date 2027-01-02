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
      'Error from server (BadRequest): pod roarceus-github-io does not have a host assigned',
    );
  });

  it('refuses a replica waiting for room the same way (#280)', async () => {
    const snapshot = withGame(SNAPSHOT, {
      ...emptyGame(),
      replicas: { asktrace: 2 },
      waiting: ['asktrace-r2'],
    });
    expect(as(await exec('exec -it asktrace-r2 -- sh', { snapshot }), 'error').message).toBe(
      'Error from server (BadRequest): pod asktrace-r2 does not have a host assigned',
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
  /** asktrace started 2025-01; the fixtures' now is 2026-11-26. */
  const AGE = '694d';
  const table = async (line: string, pod = 'asktrace') => {
    const result = as(await inside(line, pod), 'table');
    expect(podOf(result)).toBe(pod);
    return { labels: result.columns.map(({ label }) => label), rows: result.rows, after: result.after };
  };

  it("lists the ConfigMap in kubectl's columns (#259)", async () => {
    for (const line of [
      'get configmap',
      'get cm',
      'get configmaps asktrace-config',
      'get cm/asktrace-config',
    ]) {
      expect(await table(line)).toEqual({
        labels: ['NAME', 'DATA', 'AGE'],
        rows: [{ name: 'asktrace-config', data: '2', age: AGE }],
        after: undefined,
      });
    }
  });

  it("prints the ConfigMap as YAML in kubectl's order (#259)", async () => {
    const { text } = as(await inside('get cm asktrace-config -o yaml'), 'yaml');
    expect(text).toBe(
      [
        'apiVersion: v1',
        'data:',
        '  go: "true"',
        '  kafka: "true"',
        'kind: ConfigMap',
        'metadata:',
        '  creationTimestamp: "2025-01-01T00:00:00Z"',
        '  name: asktrace-config',
        '  namespace: projects',
        '',
      ].join('\n'),
    );
  });

  it("lists the Secret in kubectl's columns, with the hint to decode it (#259)", async () => {
    for (const line of [
      'get secret',
      'get secret asktrace-story',
      'get secret/asktrace-story',
      'get secrets',
    ]) {
      expect(await table(line)).toEqual({
        labels: ['NAME', 'TYPE', 'DATA', 'AGE'],
        rows: [{ name: 'asktrace-story', type: 'Opaque', data: '1', age: AGE }],
        after: [{ text: 'hint: press Decode to base64 -d it', tone: 'warn' }],
      });
    }
  });

  it("prints the Secret as YAML in kubectl's order, the story base64-encoded (#259)", async () => {
    const story = RICH.projects.find((p) => p.slug === 'asktrace')?.story.join('\n') ?? '';
    for (const line of ['get secret asktrace-story -o yaml', 'get secret/asktrace-story -o yaml']) {
      const { text } = as(await inside(line), 'yaml');
      expect(text).toBe(
        [
          'apiVersion: v1',
          'data:',
          `  story: ${btoa(story)}`,
          'kind: Secret',
          'metadata:',
          '  creationTimestamp: "2025-01-01T00:00:00Z"',
          '  name: asktrace-story',
          '  namespace: projects',
          'type: Opaque',
          '',
        ].join('\n'),
      );
    }
  });

  it("lists the Service in kubectl's columns (#259)", async () => {
    for (const line of ['get service', 'get svc asktrace', 'get svc/asktrace']) {
      const { labels, rows } = await table(line);
      expect(labels).toEqual(['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE']);
      expect(rows).toEqual([
        {
          name: 'asktrace',
          type: 'LoadBalancer',
          'cluster-ip': expect.stringMatching(/^10\.96\.0\.\d+$/) as unknown,
          'external-ip': 'github.com',
          'port(s)': '443/TCP,8443/TCP',
          age: AGE,
        },
      ]);
    }
    // Scaling a pod listed before it adds clones to the live list, but not to this address.
    const before = (await table('get svc', 'deployment-gating-bot')).rows[0]?.['cluster-ip'];
    const scaled = withGame(RICH, { ...emptyGame(), replicas: { asktrace: 3 } });
    const after = as(await inside('get svc', 'deployment-gating-bot', scaled), 'table').rows[0]?.[
      'cluster-ip'
    ];
    expect(after).toBe(before);
    const { rows } = await table('get svc', 'deployment-gating-bot');
    expect(rows[0]).toMatchObject({ type: 'ClusterIP', 'external-ip': '<none>', 'port(s)': '80/TCP' });
  });

  it('counts the Service ports in describe, one per link', async () => {
    expect(texts(await inside('describe svc'))).toEqual(['service/asktrace  2 ports']);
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
  it('answers the interior resources with a hint to step inside (#275)', async () => {
    expect(texts(await exec('get configmap'))[0]).toBe('No resources found in projects namespace.');
    expect(texts(await exec('describe svc asktrace'))[0]).toBe(
      'Error from server (NotFound): services "asktrace" not found',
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

describe('the pipe error (#259)', () => {
  it("names this pod's own decode line inside a pod, and <name> outside", async () => {
    for (const line of ['get secret/asktrace-story | base64 -d', 'get pods | grep x']) {
      expect(as(await inside(line), 'error').message).toBe(
        "error: the only pipe here is kubectl get secret asktrace-story -o jsonpath='{.data.story}' | base64 -d",
      );
    }
    expect(as(await exec('get pods | grep x'), 'error').message).toBe(
      "error: the only pipe here is kubectl get secret <name> -o jsonpath='{.data.story}' | base64 -d",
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
          // The end is only a month, so it counts from the month's last day: never before a post in it.
          seen: '575d',
          type: 'Normal',
          reason: 'Completed',
          object: 'pod/asktrace',
          message: 'Container main completed',
        },
      ]);
    }
  });

  it("doesn't pass off the start month as the finish of a pod with no known end (#267)", async () => {
    const snapshot: ClusterSnapshot = {
      ...RICH,
      projects: RICH.projects.map((project) =>
        project.slug === 'asktrace' ? { ...project, end: undefined } : project,
      ),
    };
    const table = as(await exec('get events --for pod/asktrace', { snapshot }), 'table');
    expect(table.rows.at(-1)).toMatchObject({ seen: '<unknown>', reason: 'Completed' });
    const panel = await inside('get events', 'asktrace', snapshot);
    expect(JSON.stringify(panel.view)).toContain('"when":"<unknown>","type":"Normal","reason":"Completed"');
  });

  it('puts a post from after the finish last, in the table and in the panel', async () => {
    const snapshot: ClusterSnapshot = {
      ...RICH,
      projects: RICH.projects.map((project) =>
        project.slug === 'asktrace' ? { ...project, end: '2025-03' } : project,
      ),
    };
    const table = as(await exec('get events --for pod/asktrace', { snapshot }), 'table');
    expect(table.rows.map((row) => row.reason)).toEqual(['Scheduled', 'Completed', 'Updated']);
    const { view } = await inside('get events', 'asktrace', snapshot);
    expect(view?.blocks.map((block) => 'reason' in block && block.reason)).toEqual([
      'Scheduled',
      'Completed',
      'Updated',
    ]);
  });

  it('lists a running pod as started before its posts, oldest first', async () => {
    const snapshot: ClusterSnapshot = {
      ...RICH,
      projects: RICH.projects.map((project) =>
        project.slug === 'asktrace' ? { ...project, phase: 'Running', end: undefined } : project,
      ),
    };
    const table = as(await exec('get events --for pod/asktrace', { snapshot }), 'table');
    expect(table.rows.map((row) => row.reason)).toEqual(['Scheduled', 'Started', 'Updated']);
  });

  it('ends with BackOff while the pod crashes, in the table and in the panel (#362)', async () => {
    const snapshot: ClusterSnapshot = {
      ...RICH,
      projects: RICH.projects.map((project) =>
        project.slug === 'asktrace' ? { ...project, phase: 'CrashLoopBackOff' } : project,
      ),
    };
    const message = 'Back-off restarting failed container main';
    const table = as(await exec('get events --for pod/asktrace', { snapshot }), 'table');
    expect(table.rows.at(-1)).toEqual({
      seen: '0s',
      type: 'Warning',
      reason: 'BackOff',
      object: 'pod/asktrace',
      message,
    });
    const { view } = await inside('get events', 'asktrace', snapshot);
    expect(view?.blocks.at(-1)).toEqual({
      kind: 'event',
      when: 'now',
      type: 'Warning',
      reason: 'BackOff',
      message,
    });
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

describe('configmaps, secrets, and services outside a pod (#275)', () => {
  const hint = (pod: string) => ({
    text: `hint: kubectl exec -it ${pod} -- sh`,
    tone: 'warn',
    parts: ['hint: ', { text: `kubectl exec -it ${pod} -- sh`, run: `kubectl exec -it ${pod} -- sh` }],
  });

  it('answers NotFound for a name, with a hint to exec into the pod it belongs to', async () => {
    expect(as(await exec('kubectl get cm deployment-gating-bot-config'), 'lines').lines).toEqual([
      {
        text: 'Error from server (NotFound): configmaps "deployment-gating-bot-config" not found',
        tone: 'error',
      },
      hint('deployment-gating-bot'),
    ]);
    expect(as(await exec('kubectl describe svc/asktrace'), 'lines').lines).toEqual([
      { text: 'Error from server (NotFound): services "asktrace" not found', tone: 'error' },
      hint('asktrace'),
    ]);
  });

  it('answers No resources found without a name, hinting at the first scheduled pod', async () => {
    expect(as(await exec('kubectl get services'), 'lines').lines).toEqual([
      { text: 'No resources found in projects namespace.', tone: 'warn' },
      hint('asktrace'),
    ]);
  });

  it('answers get secrets like configmaps and services, no longer an easter egg (#281)', async () => {
    for (const input of ['kubectl get secrets', 'k get SECRET']) {
      expect(await exec(input)).toEqual({
        kind: 'lines',
        lines: [{ text: 'No resources found in projects namespace.', tone: 'warn' }, hint('asktrace')],
      });
    }
  });

  it("never says the server doesn't have the resource type", async () => {
    for (const input of [
      'kubectl get configmap nope',
      'kubectl get cm',
      'kubectl get secret/x',
      'kubectl describe secret',
      'kubectl describe secrets',
    ]) {
      expect(JSON.stringify(await exec(input))).not.toContain("doesn't have a resource type");
    }
  });
});

describe('describe svc sohan, my booth (#344)', () => {
  it('prints the service with my links, so nothing at the booth is only there', async () => {
    const result = as(await exec('describe svc sohan'), 'lines');
    expect(result.booth).toBe(true);
    expect(result.lines.map(({ text }) => text)).toEqual([
      'Name:        sohan',
      'Namespace:   default',
      'Labels:      node=personal',
      'Type:        LoadBalancer',
      'Port:        contact  443/TCP',
      'Endpoints:   kubectl apply -f contact.yaml',
      'Port:        resume  443/TCP',
      'Endpoints:   resume.pdf',
      'Port:        github  443/TCP',
      'Endpoints:   github.com/roarceus',
      'Port:        linkedin  443/TCP',
      'Endpoints:   linkedin.com/in/sohan',
    ]);
    expect(result.lines.flatMap(({ run, href }) => run ?? href ?? [])).toEqual([
      'kubectl apply -f contact.yaml',
      '/resume.pdf',
      'https://github.com/roarceus',
      'https://www.linkedin.com/in/sohan',
    ]);
  });

  it.each(['describe service/sohan', 'describe services sohan'])('answers %s', async (line) => {
    expect(await exec(line)).toMatchObject({ kind: 'lines', booth: true });
  });

  it('changes nothing else about services', async () => {
    expect(texts(await exec('get svc'))[0]).toBe('No resources found in projects namespace.');
    expect(texts(await exec('get svc sohan'))[0]).toBe(
      'Error from server (NotFound): services "sohan" not found',
    );
    expect(as(await inside('describe svc sohan'), 'error').message).toBe(
      'Error from server (NotFound): services "sohan" not found',
    );
  });
});
