import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from './fixtures';
import { as, exec } from './test-utils';

describe('describe node', () => {
  it('selects the node and prints the concept one-liner', async () => {
    const result = as(await exec('kubectl describe node mastercontrol'), 'detail');
    expect(result.target).toEqual({ kind: 'node', name: 'mastercontrol' });
    expect(result.lines).toEqual([{ text: 'Name: mastercontrol   Labels: role=work   Pods: 1' }]);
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
    expect(await exec('kubectl describe secret x')).toEqual({
      kind: 'error',
      message: 'error: the server doesn\'t have a resource type "secret"',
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
