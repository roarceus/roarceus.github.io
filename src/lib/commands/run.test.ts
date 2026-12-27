import { describe, expect, it } from 'vitest';

import { registry } from './registry';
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
