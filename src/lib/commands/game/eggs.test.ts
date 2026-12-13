import { describe, expect, it } from 'vitest';

import { parse } from '@/lib/parser/parse';

import { as, exec } from '../test-utils';
import { egg } from './eggs';

function run(input: string) {
  const parsed = parse(input);
  if (!parsed.ok) throw new Error(parsed.error);
  return egg(parsed.command);
}

const SUDO = {
  text: 'Error from server (Forbidden): sudo is not a verb here. RBAC already trusts you, try it without sudo.',
  tone: 'warn',
};
const RM = {
  text: 'Error from server (Forbidden): admission webhook "no-rm-rf.cluster.local" denied the request: nice try',
  tone: 'error',
};
const SECRETS = [
  {
    text: 'Error from server (Forbidden): secrets is forbidden: User "visitor" cannot list resource "secrets" in API group "" in the namespace "default"',
    tone: 'error',
  },
  { text: 'hint: step inside a pod, its secrets are open to you', tone: 'warn' },
];
const VIM = { text: 'vim: not installed in this image. You are safe, no :q! needed.', tone: 'warn' };
const K9S = {
  text: 'k9s: no TTY here. Click around the cluster instead, it is the same idea.',
  tone: 'warn',
};

describe('easter eggs (design §7)', () => {
  it.each(['sudo get pods', 'sudo', 'kubectl sudo rm -rf /', 'SUDO make me a sandwich'])(
    '%s is forbidden, kindly',
    (input) => {
      expect(run(input)).toEqual({ kind: 'lines', lines: [SUDO], egg: true });
    },
  );

  it.each(['rm -rf /', 'rm -rf /*', 'kubectl rm -rf /'])('%s meets the admission webhook', (input) => {
    expect(run(input)).toEqual({ kind: 'lines', lines: [RM], egg: true });
  });

  it.each(['get secrets', 'kubectl get secret', 'k get SECRETS'])(
    '%s is forbidden outside a pod',
    (input) => {
      expect(run(input)).toEqual({ kind: 'lines', lines: SECRETS, egg: true });
    },
  );

  it.each(['vim', 'vi', 'nano', 'vim notes.txt'])('%s is not installed', (input) => {
    expect(run(input)).toEqual({ kind: 'lines', lines: [VIM], egg: true });
  });

  it('k9s has no TTY', () => {
    expect(run('k9s')).toEqual({ kind: 'lines', lines: [K9S], egg: true });
  });

  it.each(['whoami', 'auth whoami', 'kubectl auth whoami'])('%s prints the visitor', (input) => {
    const result = as(run(input) ?? { kind: 'lines', lines: [] }, 'table');
    expect(result).toMatchObject({ caption: input, egg: true });
    expect(result.columns).toEqual([
      { key: 'attribute', label: 'ATTRIBUTE' },
      { key: 'value', label: 'VALUE' },
    ]);
    expect(result.rows).toEqual([
      { attribute: 'Username', value: 'visitor' },
      { attribute: 'Groups', value: '[system:authenticated curious-people]' },
    ]);
  });

  it.each(['rm foo', 'rm -rf /tmp', 'rm /', 'auth', 'auth can-i get pods', 'get pods', 'get secrets/x'])(
    '%s is not an egg',
    (input) => {
      expect(run(input)).toBeUndefined();
    },
  );

  it.each(['sudo get pods', 'rm -rf /', 'vim', 'k9s', 'whoami', 'auth whoami'])(
    '%s is an unknown command without chaosMode (off in tests, as in production)',
    async (input) => {
      expect(await exec(input)).toMatchObject({
        kind: 'error',
        message: `error: unknown command "${input}"`,
      });
    },
  );

  it("get secrets is get's unknown type without chaosMode", async () => {
    expect(await exec('get secrets')).toMatchObject({
      kind: 'error',
      message: 'error: the server doesn\'t have a resource type "secrets"',
    });
  });
});
