import { describe, expect, it } from 'vitest';

import { as, exec, texts } from './test-utils';

describe('version', () => {
  it('prints the site version and commit, without cluster data', async () => {
    expect(texts(await exec('kubectl version', { snapshot: undefined }))).toEqual([
      'Client Version: v0.4.0',
      'Build Commit: abc1234',
    ]);
  });
});

describe.each(['about', 'cluster-info'])('%s', (verb) => {
  it('shows the about panel', async () => {
    expect(as(await exec(verb), 'lines').about).toBe(true);
  });

  it('prints the concept two lines (L478)', async () => {
    expect(as(await exec(`kubectl ${verb}`, { base: '/pr-preview/pr-9/' }), 'lines').lines).toEqual([
      { text: 'Kubernetes control plane is running at https://roarceus.github.io', tone: 'ok' },
      { text: 'I build platforms.' },
    ]);
  });
});

describe('config', () => {
  const plain = {
    kind: 'action',
    action: 'navigate',
    href: '/pr-preview/pr-9/plain/',
    lines: [{ text: 'Switched to context "plain"', tone: 'warn' }],
  };

  it.each([
    'kubectl config use-context plain',
    'config',
    'config view',
    'config use-context plian',
    'config use-context',
  ])('%s opens the plain view through the base path (concept L479, for real)', async (input) => {
    expect(await exec(input, { base: '/pr-preview/pr-9/' })).toEqual(plain);
  });

  it('stays on the cluster context', async () => {
    expect(texts(await exec('kubectl config use-context cluster'))).toEqual([
      'Switched to context "cluster".',
    ]);
    expect(texts(await exec('kubectl config current-context'))).toEqual(['cluster']);
    expect(texts(await exec('kubectl config use-context cluster', { snapshot: undefined }))).toHaveLength(1);
  });

  it('lists contexts with the current one marked', async () => {
    const table = as(await exec('kubectl config get-contexts'), 'table');
    expect(table.columns.map((column) => column.label)).toEqual(['CURRENT', 'NAME']);
    expect(table.rows).toEqual([
      { current: '*', name: 'cluster' },
      { current: '', name: { text: 'plain', run: 'kubectl config use-context plain' } },
    ]);
  });
});

describe('port-forward', () => {
  it('opens GitHub and LinkedIn with a forwarding line', async () => {
    expect(await exec('kubectl port-forward github')).toEqual({
      kind: 'action',
      action: 'open',
      href: 'https://github.com/roarceus',
      lines: [
        { text: 'Forwarding from 127.0.0.1 -> github.com/roarceus', href: 'https://github.com/roarceus' },
      ],
    });
    expect(await exec('kubectl port-forward svc/linkedin')).toMatchObject({
      href: 'https://www.linkedin.com/in/sohan',
    });
  });

  it('says NotFound for anything else', async () => {
    expect(await exec('kubectl port-forward githb')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): services "githb" not found',
      suggestion: 'kubectl port-forward github',
    });
    expect(await exec('kubectl port-forward')).toEqual({
      kind: 'error',
      message: 'error: TYPE/NAME is a required argument for the port-forward command',
      suggestion: 'kubectl port-forward github',
    });
  });
});
