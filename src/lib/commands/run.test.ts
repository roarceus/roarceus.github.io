import { describe, expect, it } from 'vitest';

import { ctx } from './fixtures';
import { registry } from './registry';
import { completions } from './run';
import { as, exec } from './test-utils';

const HELP_LINES = [
  'about | get nodes | get pods | top skills | get certificates',
  'get achievements | logs updates | describe node|pod <name>',
  'exec -it <pod> -- sh   step inside a pod',
  'get pods -l skill=<name> | delete pod | scale | chaos start',
  'apply -f contact.yaml | clear',
];

/** The commands `help` lets you click: the concept's, minus placeholders and commands still to come. */
const HELP_RUNS = [
  'kubectl about',
  'kubectl get nodes',
  'kubectl get pods',
  'kubectl top skills',
  'kubectl get certificates',
  'kubectl get achievements',
  'kubectl logs updates',
  'kubectl apply -f contact.yaml',
  'clear',
];

describe('help', () => {
  it.each(['help', 'kubectl help', 'kubectl --help', 'kubectl -h', 'kubectl', 'k'])(
    '%s prints the concept five lines, the exec line in ok tone (L476)',
    async (input) => {
      const { lines } = as(await exec(input, { snapshot: undefined }), 'lines');
      expect(lines.map((line) => line.text)).toEqual(HELP_LINES);
      expect(lines.map((line) => line.tone)).toEqual([undefined, undefined, 'ok', undefined, undefined]);
    },
  );

  it('makes only the commands that run today clickable', async () => {
    const { lines } = as(await exec('help'), 'lines');
    const runs = lines
      .flatMap((line) => line.parts ?? [])
      .flatMap((part) => (typeof part === 'string' ? [] : [part]));
    expect(runs.map((part) => part.run)).toEqual(HELP_RUNS);
    expect(runs.map((part) => part.text)).toEqual(HELP_RUNS.map((run) => run.replace('kubectl ', '')));
    for (const line of lines) {
      const parts = line.parts ?? [];
      expect(parts.map((part) => (typeof part === 'string' ? part : part.text)).join('')).toBe(line.text);
    }
  });
});

describe('execute', () => {
  it('names an unknown command by all its words, suggesting the first concept command its verb starts', async () => {
    expect(await exec('kubectl gt nodes -o wide')).toEqual({
      kind: 'error',
      message: 'error: unknown command "gt nodes -o wide"',
      suggestion: 'kubectl help',
    });
    expect(await exec('g')).toEqual({
      kind: 'error',
      message: 'error: unknown command "g"',
      suggestion: 'kubectl get nodes',
    });
    expect(await exec('t')).toMatchObject({ suggestion: 'kubectl top skills' });
    expect(await exec('lo')).toMatchObject({ suggestion: 'kubectl logs updates' });
    expect(await exec('h')).toMatchObject({ suggestion: 'kubectl help' });
    expect(await exec('ls -la')).toEqual({
      kind: 'error',
      message: 'error: unknown command "ls -la"',
      suggestion: 'kubectl help',
    });
  });

  it('suggests exec into a pod for a near miss (#106)', async () => {
    expect(await exec('ex')).toMatchObject({ suggestion: 'kubectl exec -it asktrace -- sh' });
  });

  it('runs clear and help with or without kubectl in front', async () => {
    expect(await exec('kubectl clear')).toEqual({ kind: 'action', action: 'clear' });
    expect(as(await exec('kubectl help'), 'lines').lines).toHaveLength(5);
  });

  it('clears', async () => {
    expect(await exec('clear', { snapshot: undefined })).toEqual({ kind: 'action', action: 'clear' });
  });

  it('cannot reach the server for data commands before the data loads', async () => {
    expect(await exec('kubectl get nodes', { snapshot: undefined })).toEqual({
      kind: 'error',
      message: 'Unable to connect to the server: failed to load cluster data',
    });
  });
});

describe('registry', () => {
  it('marks only read-only verbs for deep links', () => {
    const readOnly = [...registry.values()]
      .filter((command) => command.readOnly)
      .map((command) => command.verb);
    expect(readOnly.sort()).toEqual([
      'about',
      'cluster-info',
      'decode',
      'describe',
      'get',
      'help',
      'logs',
      'top',
      'version',
    ]);
  });

  it('needs no data for help, clear, version, config, and apply (contact works offline)', () => {
    const offline = [...registry.values()]
      .filter((command) => !command.needsData)
      .map((command) => command.verb);
    expect(offline.sort()).toEqual(['apply', 'clear', 'config', 'help', 'version']);
  });
});

describe('completions', () => {
  const c = ctx();

  it.each([
    ['kub', ['kubectl']],
    ['cl', ['clear', 'cluster-info']],
    ['get no', ['get nodes']],
    ['top s', ['top skills']],
    ['kubectl de', ['kubectl describe', 'kubectl decode', 'kubectl delete']],
    ['k get no', ['k get nodes']],
    ['kubectl describe pod as', ['kubectl describe pod asktrace']],
    ['kubectl describe node m', ['kubectl describe node mastercontrol']],
    ['kubectl top s', ['kubectl top skills']],
    ['kubectl logs u', ['kubectl logs updates']],
    ['kubectl config use-context p', ['kubectl config use-context plain']],
    ['kubectl port-forward l', ['kubectl port-forward linkedin']],
    ['kubectl get pods -n p', ['kubectl get pods -n projects']],
    ['kubectl get pods -o w', ['kubectl get pods -o wide']],
    ['kubectl get pods -n projects -o y', ['kubectl get pods -n projects -o yaml']],
    ['kubectl version x', []],
    ['kubectl nope x', []],
    ['', []],
  ])('%j → %j', (input, expected) => {
    expect(completions(input, c)).toEqual(expected);
  });

  it('lists every candidate after a space', () => {
    expect(completions('kubectl top ', c)).toEqual(['kubectl top skills']);
    expect(completions('kubectl describe ', c)).toEqual([
      'kubectl describe node',
      'kubectl describe pod',
      'kubectl describe certificate',
      'kubectl describe achievement',
      'kubectl describe namespace',
      'kubectl describe deployment',
      'kubectl describe configmap',
      'kubectl describe secret',
      'kubectl describe service',
    ]);
  });

  it('completes namespaces and deployments (#260, #261)', () => {
    expect(completions('kubectl get na', c)).toEqual(['kubectl get namespaces']);
    expect(completions('kubectl get de', c)).toEqual(['kubectl get deployments']);
    expect(completions('kubectl get ns kube-', c)).toEqual([
      'kubectl get ns kube-node-lease',
      'kubectl get ns kube-public',
      'kubectl get ns kube-system',
    ]);
    expect(completions('kubectl describe ns p', c)).toEqual(['kubectl describe ns projects']);
    expect(completions('kubectl get deploy a', c)).toEqual(['kubectl get deploy asktrace']);
    expect(completions('kubectl describe deploy ', c)).toEqual([
      'kubectl describe deploy asktrace',
      'kubectl describe deploy deployment-gating-bot',
    ]);
  });

  it('completes delete badges --all (#258)', () => {
    expect(completions('kubectl delete b', c)).toEqual(['kubectl delete badges']);
    expect(completions('kubectl delete badges ', c)).toEqual(['kubectl delete badges --all']);
  });

  it('completes the field selector and more pod names after delete pods (#256)', () => {
    expect(completions('kubectl delete pods ', c)).toEqual([
      'kubectl delete pods --field-selector=status.phase=Failed',
      'kubectl delete pods asktrace',
      'kubectl delete pods roarceus-github-io',
      'kubectl delete pods deployment-gating-bot',
    ]);
    expect(completions('kubectl delete pods --f', c)).toEqual([
      'kubectl delete pods --field-selector=status.phase=Failed',
    ]);
    expect(completions('kubectl delete pod asktrace ', c)).toEqual([
      'kubectl delete pod asktrace roarceus-github-io',
      'kubectl delete pod asktrace deployment-gating-bot',
    ]);
    expect(completions('kubectl delete badges --a', c)).toEqual(['kubectl delete badges --all']);
    // A selector takes no names, so nothing follows it.
    expect(completions('kubectl delete pods --field-selector=status.phase=Failed ', c)).toEqual([]);
  });

  it('never offers a flag already on the line (#277)', () => {
    expect(completions('kubectl delete badges --all ', c)).toEqual([]);
    expect(completions('kubectl delete badges -all ', c)).toEqual([]);
    expect(completions('kubectl delete badges --all --a', c)).toEqual([]);
    expect(completions('kubectl delete badges ', c)).toEqual(['kubectl delete badges --all']);
  });

  it("completes scale's --replicas after a deployment, once (#276)", () => {
    const replicas = [1, 2, 3, 4].map((n) => `kubectl scale deploy/asktrace --replicas=${String(n)}`);
    expect(completions('kubectl scale deploy/asktrace ', c)).toEqual(replicas);
    expect(completions('kubectl scale deploy/asktrace --r', c)).toEqual(replicas);
    expect(completions('kubectl scale deploy/asktrace --replicas=', c)).toEqual(replicas);
    expect(completions('kubectl scale deploy/asktrace --replicas ', c)).toEqual(
      [1, 2, 3, 4].map((n) => `kubectl scale deploy/asktrace --replicas ${String(n)}`),
    );
    expect(completions('kubectl scale deploy/asktrace --replicas=3 ', c)).toEqual([]);
    expect(completions('kubectl scale ', c)).toEqual([
      'kubectl scale deploy/asktrace',
      'kubectl scale deploy/deployment-gating-bot',
    ]);
  });

  it('completes configmaps, secrets, and services and their names (#275)', () => {
    expect(completions('kubectl get con', c)).toEqual(['kubectl get configmaps']);
    // Outside a pod too, like configmaps and services (#281).
    expect(completions('k get sec', c)).toEqual(['k get secrets']);
    expect(completions('kubectl get se', c)).toEqual(['kubectl get secrets', 'kubectl get services']);
    // describe has no egg, so it offers secret everywhere.
    expect(completions('kubectl describe se', c)).toEqual([
      'kubectl describe secret',
      'kubectl describe service',
    ]);
    expect(completions('kubectl get se', ctx({ pod: 'asktrace' }))).toEqual([
      'kubectl get secrets',
      'kubectl get services',
    ]);
    // Outside a pod, every scheduled pod's (each answers with a hint to exec into it).
    expect(completions('kubectl get cm ', c)).toEqual([
      'kubectl get cm asktrace-config',
      'kubectl get cm deployment-gating-bot-config',
    ]);
    // My booth is a Service too (#344): describe opens it, and get still finds none out here.
    expect(completions('kubectl describe svc s', c)).toEqual(['kubectl describe svc sohan']);
    expect(completions('kubectl get svc s', c)).toEqual([]);
    expect(completions('kubectl describe svc s', ctx({ pod: 'asktrace' }))).toEqual([]);
    // Inside a pod, only its own.
    const inside = ctx({ pod: 'asktrace' });
    expect(completions('kubectl get configmap ', inside)).toEqual(['kubectl get configmap asktrace-config']);
    expect(completions('kubectl get secret ', inside)).toEqual(['kubectl get secret asktrace-story']);
    expect(completions('kubectl get svc ', inside)).toEqual(['kubectl get svc asktrace']);
    expect(completions('kubectl describe se', inside)).toEqual([
      'kubectl describe secret',
      'kubectl describe service',
    ]);
    expect(completions('kubectl describe cm ', inside)).toEqual(['kubectl describe cm asktrace-config']);
  });

  it('completes names only once data is loaded', () => {
    expect(completions('kubectl describe pod a', ctx({ snapshot: undefined }))).toEqual([]);
  });
});

describe('completions for the scene objects', () => {
  it('completes short and long component names after -n kube-system', () => {
    expect(completions('kubectl describe pod -n kube-system etc', ctx())).toEqual([
      'kubectl describe pod -n kube-system etcd',
      'kubectl describe pod -n kube-system etcd-control-plane',
    ]);
    expect(completions('kubectl get pods -n kube-system kube-s', ctx())).toEqual([
      'kubectl get pods -n kube-system kube-scheduler',
      'kubectl get pods -n kube-system kube-scheduler-control-plane',
    ]);
    expect(completions('kubectl get pods -n kube', ctx())).toEqual(['kubectl get pods -n kube-system']);
  });

  it('completes certificate and achievement ids, and describe types', () => {
    expect(completions('kubectl describe certificate ck', ctx())).toEqual([
      'kubectl describe certificate cka',
      'kubectl describe certificate ckad',
    ]);
    expect(completions('kubectl describe achievement h', ctx())).toEqual([
      'kubectl describe achievement hackathon-win',
    ]);
    expect(completions('kubectl describe ce', ctx())).toEqual(['kubectl describe certificate']);
  });

  it('completes skill names after -l skill=', () => {
    expect(completions('kubectl get pods -n projects -l skill=k', ctx())).toEqual([
      'kubectl get pods -n projects -l skill=Kafka',
    ]);
    expect(completions('kubectl get pods -l ', ctx())).toEqual([
      'kubectl get pods -l skill=Astro',
      'kubectl get pods -l skill=Go',
      'kubectl get pods -l skill=Kafka',
      'kubectl get pods -l skill=Probot',
    ]);
  });
});
