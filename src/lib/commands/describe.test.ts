import { describe, expect, it } from 'vitest';

import { withGame } from '@/lib/game/overlay';

import { SNAPSHOT } from './fixtures';
import { as, exec, texts } from './test-utils';

describe('describe node', () => {
  it('selects the node and prints the concept one-liner', async () => {
    const result = as(await exec('kubectl describe node mastercontrol'), 'detail');
    expect(result.target).toEqual({ kind: 'node', name: 'mastercontrol' });
    expect(result.lines).toEqual([{ text: 'Name: mastercontrol   Labels: role=work   Pods: 1' }]);
  });

  it('describes the control plane node, as the concept does (#309)', async () => {
    const result = as(await exec('kubectl describe node control-plane'), 'detail');
    expect(result.target).toEqual({ kind: 'node', name: 'control-plane' });
    expect(result.lines).toEqual([{ text: 'Name: control-plane   Labels: role=control-plane   Pods: 4' }]);
  });

  it('labels a shared node with every role on it', async () => {
    const { lines } = as(await exec('kubectl describe node northeastern'), 'detail');
    expect(lines).toEqual([{ text: 'Name: northeastern   Labels: role=education,teaching   Pods: 1' }]);
  });

  it('adds the SchedulingDisabled taint on a cordoned era', async () => {
    const [degree] = SNAPSHOT.education;
    if (!degree) throw new Error('fixture');
    const snapshot = {
      ...SNAPSHOT,
      nodes: [
        {
          name: 'mumbai',
          label: 'University of Mumbai',
          role: 'education' as const,
          cordoned: true,
          pods: [],
        },
      ],
      experience: [],
      education: [{ ...degree, name: 'mumbai', node: 'mumbai' }],
    };
    const { lines } = as(await exec('kubectl describe node mumbai', { snapshot }), 'detail');
    expect(lines).toEqual([
      { text: 'Name: mumbai   Labels: role=education   Pods: <none>   Taints: SchedulingDisabled' },
    ]);
  });

  it('accepts no, nodes, and TYPE/NAME', async () => {
    for (const input of [
      'k describe no mastercontrol',
      'kubectl describe nodes mastercontrol',
      'kubectl describe node/mastercontrol',
    ]) {
      expect(as(await exec(input), 'detail').target).toEqual({ kind: 'node', name: 'mastercontrol' });
    }
  });

  it('says NotFound for an unknown node, with a suggestion', async () => {
    expect(await exec('kubectl describe node mastercontrl')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): nodes "mastercontrl" not found',
      suggestion: 'kubectl describe node mastercontrol',
    });
  });
});

describe('describe pod', () => {
  it('selects the pod and prints the concept one-liner, with the hint to step inside', async () => {
    const result = as(await exec('kubectl describe pod asktrace'), 'detail');
    expect(result.target).toEqual({ kind: 'pod', name: 'asktrace' });
    expect(result.lines).toEqual([
      { text: 'Name: asktrace   Node: northeastern   Status: Completed' },
      { text: 'hint: kubectl exec -it asktrace -- sh to step inside', tone: 'warn' },
    ]);
  });

  it('prints <none> for an unscheduled pod', async () => {
    const { lines } = as(await exec('kubectl describe po roarceus-github-io'), 'detail');
    expect(lines).toEqual([{ text: 'Name: roarceus-github-io   Node: <none>   Status: Running' }]);
  });

  it('says NotFound for an unknown pod, with a suggestion', async () => {
    expect(await exec('kubectl describe pod asktrce')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): pods "asktrce" not found',
      suggestion: 'kubectl describe pod asktrace',
    });
    expect(await exec('kubectl describe pod x')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): pods "x" not found',
    });
  });
});

describe('describe errors', () => {
  it('asks for a type and a name', async () => {
    expect(await exec('kubectl describe')).toEqual({
      kind: 'error',
      message: 'error: you must specify the type of resource to describe',
      suggestion: 'kubectl describe node mastercontrol',
    });
    expect(await exec('kubectl describe pod')).toEqual({
      kind: 'error',
      message: 'error: resource name may not be empty',
      suggestion: 'kubectl get pods',
    });
  });

  it('names an unknown resource type', async () => {
    expect(await exec('kubectl describe ingress x')).toEqual({
      kind: 'error',
      message: 'error: the server doesn\'t have a resource type "ingress"',
    });
    expect(await exec('kubectl describe nod x')).toMatchObject({ suggestion: 'kubectl describe node x' });
  });
});

describe('describe pod <component>', () => {
  it.each(['etcd', 'etcd-control-plane', 'ETCD', 'etcd -n kube-system'])(
    '%s gives the etcd one-liner, with or without the namespace',
    async (args) => {
      const result = as(await exec(`kubectl describe pod ${args}`), 'detail');
      expect(result.target).toEqual({ kind: 'component', name: 'etcd-control-plane' });
      expect(result.lines).toEqual([
        { text: 'Name: etcd-control-plane   Namespace: kube-system   Status: Running' },
      ]);
    },
  );

  it('suggests a close component name in kube-system', async () => {
    expect(as(await exec('kubectl describe pod kube-schedular -n kube-system'), 'error').suggestion).toBe(
      'kubectl describe pod kube-scheduler-control-plane -n kube-system',
    );
  });
});

describe('describe certificate and achievement', () => {
  it('selects a certificate by id', async () => {
    const result = as(await exec('kubectl describe certificate aws-saa'), 'detail');
    expect(result.target).toEqual({ kind: 'certificate', name: 'aws-saa' });
    expect(result.lines).toEqual([{ text: 'Name: aws-saa   Issuer: AWS   Status: issued' }]);
  });

  it('selects an achievement by id: title, org, and month', async () => {
    const result = as(await exec('kubectl describe achievement/hackathon-win'), 'detail');
    expect(result.target).toEqual({ kind: 'achievement', name: 'hackathon-win' });
    expect(result.lines).toEqual([{ text: 'Hackathon win, NEU, Feb 2025' }]);
  });

  it('leaves out a missing org', async () => {
    const [first] = SNAPSHOT.achievements;
    if (!first) throw new Error('fixture');
    const snapshot = { ...SNAPSHOT, achievements: [{ ...first, org: undefined }] };
    const { lines } = as(await exec('kubectl describe achievement hackathon-win', { snapshot }), 'detail');
    expect(lines).toEqual([{ text: 'Hackathon win, Feb 2025' }]);
  });

  it('suggests close ids for unknown ones', async () => {
    expect(as(await exec('kubectl describe cert ckaa'), 'error')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): certificates "ckaa" not found',
      suggestion: 'kubectl describe certificate cka',
    });
    expect(as(await exec('kubectl describe achievement hackaton-win'), 'error').suggestion).toBe(
      'kubectl describe achievement hackathon-win',
    );
  });
});

describe('describe namespace (#260)', () => {
  it.each(['namespace', 'namespaces', 'ns'])('prints kubectl fields for %s projects', async (type) => {
    expect(texts(await exec(`kubectl describe ${type} projects`))).toEqual([
      'Name:         projects',
      'Labels:       kubernetes.io/metadata.name=projects',
      'Annotations:  <none>',
      'Status:       Active',
      '',
      'No resource quota.',
      '',
      'No LimitRange resource.',
    ]);
  });

  it('takes ns/<name>, and says NotFound with a suggestion', async () => {
    expect(texts(await exec('kubectl describe ns/kube-public'))[0]).toBe('Name:         kube-public');
    const result = as(await exec('kubectl describe ns project'), 'error');
    expect(result.message).toBe('Error from server (NotFound): namespaces "project" not found');
    expect(result.suggestion).toBe('kubectl describe namespace projects');
  });
});

describe('describe deploy (#261)', () => {
  it('selects the pod and prints replicas, the selector, and the image', async () => {
    const result = as(await exec('kubectl describe deploy/asktrace'), 'detail');
    expect(result.target).toEqual({ kind: 'pod', name: 'asktrace' });
    expect(result.lines.map((line) => line.text)).toEqual([
      'Name:                   asktrace',
      'Namespace:              projects',
      'Selector:               app=asktrace',
      'Replicas:               1 desired | 1 updated | 1 total | 1 available | 0 unavailable',
      'Pod Template:',
      '  Labels:  app=asktrace',
      '  Containers:',
      '   asktrace:',
      '    Image:  asktrace:2025',
    ]);
  });

  it('counts the live replicas, and accepts deployment <name>', async () => {
    const snapshot = withGame(SNAPSHOT, {
      pods: { 'asktrace-r3': { phase: 'ContainerCreating', size: 1 } },
      replicas: { asktrace: 3 },
    });
    const { lines } = as(await exec('kubectl describe deployment asktrace', { snapshot }), 'detail');
    expect(lines[3]?.text).toBe(
      'Replicas:               3 desired | 3 updated | 3 total | 2 available | 1 unavailable',
    );
  });

  it.each(['roarceus-github-io', 'asktrace-r2', 'nope'])('says %s is not a deployment', async (name) => {
    const snapshot = withGame(SNAPSHOT, { pods: {}, replicas: { asktrace: 2 } });
    expect(as(await exec(`kubectl describe deploy ${name}`, { snapshot }), 'error').message).toBe(
      `Error from server (NotFound): deployments.apps "${name}" not found`,
    );
  });
});

describe('describe pod on a replica waiting for room (#280)', () => {
  const snapshot = withGame(SNAPSHOT, {
    pods: {},
    replicas: { asktrace: 3 },
    waiting: ['asktrace-r3'],
  });

  it('shows why it waits, as its event, and no exec hint', async () => {
    const { target, lines } = as(await exec('kubectl describe pod asktrace-r3', { snapshot }), 'detail');
    expect(target).toEqual({ kind: 'pod', name: 'asktrace-r3' });
    expect(lines).toEqual([
      { text: 'Name: asktrace-r3   Node: <none>   Status: Pending' },
      { text: 'Events:' },
      {
        text: "  Warning  FailedScheduling  default-scheduler  0/2 nodes are available: 1 Too many pods, 1 node(s) didn't match Pod's node affinity/selector.",
        tone: 'warn',
      },
    ]);
  });

  it('prints no event for a replica with a node, or a project with none', async () => {
    for (const name of ['asktrace-r2', 'roarceus-github-io']) {
      const { lines } = as(await exec(`kubectl describe pod ${name}`, { snapshot }), 'detail');
      expect(lines.some((line) => line.text === 'Events:')).toBe(false);
    }
  });
});
