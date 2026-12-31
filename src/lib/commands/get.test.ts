import { describe, expect, it } from 'vitest';

import { experienceRows } from '@/lib/content/cluster';
import { withGame } from '@/lib/game/overlay';

import { NOW, SNAPSHOT } from './fixtures';
import { as, exec, texts } from './test-utils';

import type { CommandResult } from './types';

const labels = (result: CommandResult) => as(result, 'table').columns.map((column) => column.label);

describe('get nodes', () => {
  it('shows cordoned eras as SchedulingDisabled, with roles from their entries', async () => {
    const snapshot = {
      ...SNAPSHOT,
      nodes: [
        ...SNAPSHOT.nodes,
        {
          name: 'personal',
          label: 'Personal projects',
          role: 'personal' as const,
          cordoned: false,
          pods: [{ slug: 'side', name: 'side', phase: 'Running' as const }],
        },
        {
          name: 'mumbai',
          label: 'University of Mumbai',
          role: 'education' as const,
          cordoned: true,
          pods: [],
        },
      ],
      education: [
        ...SNAPSHOT.education,
        {
          name: 'mumbai',
          school: 'University of Mumbai',
          degree: 'BE',
          field: 'CE',
          node: 'mumbai',
          start: '2016-08',
          end: '2020-10',
          highlights: [],
        },
      ],
      projects: [
        ...SNAPSHOT.projects,
        {
          slug: 'side',
          name: 'side',
          summary: 'A side project.',
          phase: 'Running' as const,
          node: 'personal',
          tech: ['Go'],
          start: '2026-01',
          end: undefined,
          repo: undefined,
          demo: undefined,
          story: [],
        },
      ],
    };
    const { rows } = as(await exec('kubectl get nodes', { snapshot }), 'table');
    expect(rows.at(-2)).toMatchObject({ status: 'Ready', roles: 'personal', pods: '1' });
    expect(rows.at(-1)).toMatchObject({ status: 'Ready,SchedulingDisabled', roles: 'education', pods: '0' });
  });

  it('lists the control plane first, then every node with its roles and pod count', async () => {
    const result = await exec('kubectl get nodes');
    const table = as(result, 'table');
    expect(table.caption).toBe('kubectl get nodes');
    expect(labels(result)).toEqual(['NAME', 'STATUS', 'ROLES', 'PODS']);
    expect(table.rows).toEqual([
      {
        name: { text: 'control-plane', run: 'kubectl get pods -n kube-system' },
        status: 'Ready',
        roles: 'control-plane',
        pods: '4',
      },
      {
        name: { text: 'northeastern', run: 'kubectl describe node northeastern' },
        status: 'Ready',
        // A degree and a TA role on one node, as the concept's `role=education,teaching`.
        roles: 'education,teaching',
        pods: '1',
      },
      {
        name: { text: 'mastercontrol', run: 'kubectl describe node mastercontrol' },
        status: 'Ready',
        roles: 'work',
        pods: '1',
      },
    ]);
  });

  it('accepts the short names and a single node name', async () => {
    expect(as(await exec('k get no'), 'table').rows).toHaveLength(3);
    expect(as(await exec('kubectl get node control-plane'), 'table').rows).toHaveLength(1);
    expect(as(await exec('kubectl get node mastercontrol'), 'table').rows).toHaveLength(1);
  });

  it('says NotFound for an unknown name, with a suggestion', async () => {
    expect(await exec('kubectl get nodes mastercontrl')).toEqual({
      kind: 'error',
      message: 'Error from server (NotFound): nodes "mastercontrl" not found',
      suggestion: 'kubectl get nodes mastercontrol',
    });
  });
});

describe('get experience', () => {
  it('matches the experienceRows() table, with short roles and names that describe the node', async () => {
    const result = await exec('kubectl get experience');
    expect(labels(result)).toEqual(['NAME', 'ROLE', 'NODE', 'STATUS', 'AGE']);
    const expected = experienceRows(
      SNAPSHOT.experience.map(({ name, ...data }) => ({ id: name, data })),
      SNAPSHOT.nodes,
      NOW,
    );
    const { rows } = as(result, 'table');
    expect(rows).toEqual(
      expected.map((row) => ({ ...row, name: { text: row.name, run: `kubectl describe node ${row.node}` } })),
    );
    expect(rows.map(({ role }) => role)).toEqual(['devops-engineer', 'teaching-assistant']);
  });

  it('keeps 120-character names and roles whole, never padding a cell', async () => {
    const long = 'x'.repeat(120);
    const [first] = SNAPSHOT.experience;
    if (!first) throw new Error('fixture');
    const snapshot = { ...SNAPSHOT, experience: [{ ...first, name: long, role: long }] };
    const { rows } = as(await exec('kubectl get experience', { snapshot }), 'table');
    expect(rows).toHaveLength(1);
    for (const cell of Object.values(rows[0] ?? {})) {
      const text = typeof cell === 'string' ? cell : cell.text;
      expect(text.length).toBeLessThanOrEqual(120);
    }
    expect(rows[0]?.role).toBe(long);
  });
});

describe('get pods', () => {
  it('lists projects with their node, READY 1/1 in every content phase', async () => {
    const result = await exec('kubectl get pods');
    const table = as(result, 'table');
    expect(table.caption).toBe('kubectl get pods');
    expect(labels(result)).toEqual(['NAME', 'READY', 'STATUS', 'NODE']);
    expect(table.rows).toEqual([
      {
        name: { text: 'asktrace', run: 'kubectl describe pod asktrace' },
        ready: '1/1',
        status: 'Completed',
        node: 'northeastern',
      },
      {
        name: { text: 'roarceus-github-io', run: 'kubectl describe pod roarceus-github-io' },
        ready: '1/1',
        status: 'Running',
        node: '<none>',
      },
      {
        name: { text: 'deployment-gating-bot', run: 'kubectl describe pod deployment-gating-bot' },
        ready: '1/1',
        status: 'Completed',
        node: 'mastercontrol',
      },
    ]);
  });

  it.each(['CrashLoopBackOff', 'Terminating', 'ContainerCreating'] as const)(
    'shows a pod in %s as READY 0/1, its clones after it',
    async (phase) => {
      const snapshot = withGame(SNAPSHOT, {
        pods: { 'asktrace-r2': { phase, size: 1 } },
        replicas: { asktrace: 2 },
      });
      const rows = as(await exec('kubectl get pods', { snapshot }), 'table').rows;
      expect(rows.slice(0, 2)).toEqual([
        expect.objectContaining({ ready: '1/1', status: 'Completed' }),
        {
          name: { text: 'asktrace-r2', run: 'kubectl describe pod asktrace-r2' },
          ready: '0/1',
          status: phase,
          node: 'northeastern',
        },
      ]);
    },
  );

  it('shows a replica waiting for room as 0/1 Pending with no node (#280)', async () => {
    const snapshot = withGame(SNAPSHOT, {
      pods: {},
      replicas: { asktrace: 2 },
      waiting: ['asktrace-r2'],
    });
    const { rows } = as(await exec('kubectl get pods', { snapshot }), 'table');
    expect(rows[1]).toEqual({
      name: { text: 'asktrace-r2', run: 'kubectl describe pod asktrace-r2' },
      ready: '0/1',
      status: 'Pending',
      node: '<none>',
    });
    const { rows: nodes } = as(await exec('kubectl get nodes', { snapshot }), 'table');
    expect(nodes[1]).toMatchObject({ pods: '1' });
  });

  it('treats get projects and -n projects as the same table', async () => {
    const rows = as(await exec('kubectl get pods'), 'table').rows;
    expect(as(await exec('kubectl get projects'), 'table').rows).toEqual(rows);
    expect(as(await exec('kubectl get pods -n projects'), 'table').rows).toEqual(rows);
  });

  it('adds TECH with -o wide', async () => {
    const result = await exec('kubectl get pods -o wide');
    expect(labels(result)).toEqual(['NAME', 'READY', 'STATUS', 'NODE', 'TECH']);
    expect(as(result, 'table').rows[0]).toMatchObject({ node: 'northeastern', tech: 'Go,Kafka' });
  });

  it('finds nothing outside the projects and kube-system namespaces', async () => {
    expect(as(await exec('kubectl get pods -n kube-public'), 'lines').lines).toEqual([
      { text: 'No resources found in kube-public namespace.', tone: 'warn' },
    ]);
  });

  it('prints TYPE/NAME with -o name', async () => {
    expect(texts(await exec('kubectl get projects -o name'))).toEqual([
      'pod/asktrace',
      'pod/roarceus-github-io',
      'pod/deployment-gating-bot',
    ]);
  });
});

describe('get -o yaml', () => {
  it('prints a List of the entries', async () => {
    const { text } = as(await exec('kubectl get pods -n projects -o yaml'), 'yaml');
    expect(text).toMatch(/^apiVersion: v1\nkind: List\nitems:\n- apiVersion: v1\n {2}kind: Pod\n/);
    expect(text).toContain('    name: asktrace\n');
    expect(text).toContain('summary: "Course survey insights: Kafka, GKE, and RAG."');
  });

  it('works for every listed resource', async () => {
    for (const resource of ['nodes', 'experience', 'certificates', 'achievements', 'events']) {
      expect(as(await exec(`kubectl get ${resource} -o yaml`), 'yaml').text).toContain('kind: List');
    }
  });

  it('rejects other output formats like kubectl', async () => {
    expect(await exec('kubectl get nodes -o json')).toEqual({
      kind: 'error',
      message:
        'error: unable to match a printer suitable for the output format "json", allowed formats are: name,wide,yaml',
    });
  });
});

describe('get events', () => {
  it('prints the updates newest first, as logs updates does', async () => {
    const snapshot = { ...SNAPSHOT, updates: [...SNAPSHOT.updates].reverse() };
    expect(as(await exec('kubectl get events', { snapshot }), 'lines').lines).toEqual([
      { text: '2026-11-20  Terminal online', href: '/updates/stage-3/' },
      { text: '2026-10-01  Dashboard', href: '/updates/stage-2/' },
    ]);
    expect(texts(await exec('kubectl get ev -o name'))).toEqual(['event/stage-3', 'event/stage-2']);
  });
});

describe('get all', () => {
  it('summarizes every resource with counts and the first rows', async () => {
    const { lines } = as(await exec('kubectl get all'), 'lines');
    expect(lines).toContainEqual({ text: 'nodes (2)', run: 'kubectl get nodes' });
    expect(lines).toContainEqual({ text: '  node/northeastern', run: 'kubectl describe node northeastern' });
    expect(lines).toContainEqual({ text: 'pods -n projects (3)', run: 'kubectl get pods -n projects' });
    expect(lines).toContainEqual({ text: 'certificates (3)', run: 'kubectl get certificates' });
    expect(lines).toContainEqual({ text: 'updates (2)', run: 'kubectl logs updates' });
    expect(lines.filter((line) => line.text.startsWith('  pod/'))).toHaveLength(3);
  });

  it('says how many more rows a long section has', async () => {
    const extra = Array.from({ length: 5 }, (_, i) => ({
      id: `c${String(i)}`,
      name: `C${String(i)}`,
      issuer: 'X',
      status: 'issued' as const,
      date: undefined,
    }));
    const snapshot = { ...SNAPSHOT, certifications: [...SNAPSHOT.certifications, ...extra] };
    const { lines } = as(await exec('kubectl get all', { snapshot }), 'lines');
    expect(lines).toContainEqual({ text: '  ... 5 more', run: 'kubectl get certificates', tone: 'muted' });
  });
});

describe('get errors', () => {
  it('asks for a resource type', async () => {
    expect(await exec('kubectl get')).toEqual({
      kind: 'error',
      message: 'error: you must specify the type of resource to get',
      suggestion: 'kubectl get all',
    });
  });

  it('names an unknown resource type, with a suggestion when one is close', async () => {
    expect(await exec('kubectl get nodez')).toEqual({
      kind: 'error',
      message: 'error: the server doesn\'t have a resource type "nodez"',
      suggestion: 'kubectl get nodes',
    });
    expect(await exec('kubectl get widgets')).toEqual({
      kind: 'error',
      message: 'error: the server doesn\'t have a resource type "widgets"',
    });
  });
});

describe('get pods -n kube-system', () => {
  it('lists the four control plane static pods, all Running on the control plane', async () => {
    const result = as(await exec('kubectl get pods -n kube-system'), 'table');
    expect(result.rows.every((row) => row.node === 'control-plane')).toBe(true);
    expect(result.rows.map((row) => [row.name, row.ready, row.status])).toEqual([
      [
        { text: 'etcd-control-plane', run: 'kubectl describe pod etcd-control-plane -n kube-system' },
        '1/1',
        'Running',
      ],
      [
        {
          text: 'kube-apiserver-control-plane',
          run: 'kubectl describe pod kube-apiserver-control-plane -n kube-system',
        },
        '1/1',
        'Running',
      ],
      [
        {
          text: 'kube-controller-manager-control-plane',
          run: 'kubectl describe pod kube-controller-manager-control-plane -n kube-system',
        },
        '1/1',
        'Running',
      ],
      [
        {
          text: 'kube-scheduler-control-plane',
          run: 'kubectl describe pod kube-scheduler-control-plane -n kube-system',
        },
        '1/1',
        'Running',
      ],
    ]);
  });

  it('finds one by its short name and prints names with -o name', async () => {
    expect(as(await exec('kubectl get pods etcd -n kube-system'), 'table').rows).toHaveLength(1);
    expect(texts(await exec('kubectl get pods -n kube-system -o name'))[0]).toBe('pod/etcd-control-plane');
  });
});

describe('get componentstatuses', () => {
  it.each(['kubectl get cs', 'kubectl get componentstatuses', 'kubectl get componentstatus'])(
    '%s prints the deprecation warning, then healthy components',
    async (input) => {
      const result = as(await exec(input), 'table');
      expect(result.warning).toBe('Warning: v1 ComponentStatus is deprecated in v1.19+');
      expect(labels(result)).toEqual(['NAME', 'STATUS', 'MESSAGE', 'ERROR']);
      expect(result.rows).toEqual([
        { name: 'scheduler', status: 'Healthy', message: 'ok', error: '' },
        { name: 'controller-manager', status: 'Healthy', message: 'ok', error: '' },
        { name: 'etcd-0', status: 'Healthy', message: '{"health":"true","reason":""}', error: '' },
      ]);
    },
  );
});

describe('get certificates and achievements by id', () => {
  it('names certificates by id, READY False until issued', async () => {
    const result = as(await exec('kubectl get certs'), 'table');
    expect(labels(result)).toEqual(['NAME', 'READY', 'STATUS']);
    expect(result.rows).toEqual([
      {
        name: { text: 'cka', run: 'kubectl describe certificate cka' },
        ready: 'False',
        status: 'in-progress',
      },
      {
        name: { text: 'ckad', run: 'kubectl describe certificate ckad' },
        ready: 'False',
        status: 'in-progress',
      },
      {
        name: { text: 'aws-saa', run: 'kubectl describe certificate aws-saa' },
        ready: 'True',
        status: 'issued',
      },
    ]);
  });

  it('names achievements by id with their org and date', async () => {
    const [first] = SNAPSHOT.achievements;
    if (!first) throw new Error('fixture');
    const snapshot = { ...SNAPSHOT, achievements: [first, { ...first, id: 'solo', org: undefined }] };
    const result = as(await exec('kubectl get achievements', { snapshot }), 'table');
    expect(labels(result)).toEqual(['NAME', 'ORG', 'DATE']);
    expect(result.rows).toEqual([
      {
        name: { text: 'hackathon-win', run: 'kubectl describe achievement hackathon-win' },
        org: 'NEU',
        date: '2025-02',
      },
      { name: { text: 'solo', run: 'kubectl describe achievement solo' }, org: '<none>', date: '2025-02' },
    ]);
  });
});

describe('get pods -l skill=', () => {
  it('lists the pods that used the skill and sets the scene filter, ignoring case', async () => {
    const result = as(await exec('kubectl get pods -l skill=KAFKA'), 'table');
    expect(labels(result)).toEqual(['NAME', 'NODE', 'STATUS']);
    expect(result.rows).toEqual([
      {
        name: { text: 'asktrace', run: 'kubectl describe pod asktrace' },
        node: 'northeastern',
        status: 'Completed',
      },
    ]);
    expect(result.filter).toEqual({ skill: 'kafka' });
    expect(as(await exec('kubectl get projects -l skill=astro'), 'table').rows[0]).toMatchObject({
      node: '<none>',
    });
  });

  it('says no resources found in warn for a skill nothing used, and sets no filter', async () => {
    const result = await exec('kubectl get pods -l skill=cobol');
    expect(as(result, 'lines').lines).toEqual([
      { text: 'No resources found in projects namespace.', tone: 'warn' },
    ]);
  });

  it('matches no pods for another label key, and needs a value', async () => {
    expect(texts(await exec('kubectl get pods -l app=web -n projects'))).toEqual([
      'No resources found in projects namespace.',
    ]);
    expect(as(await exec('kubectl get pods -n projects -l'), 'error').message).toBe(
      "error: flag needs an argument: 'l' in -l",
    );
  });
});

describe('get review fixes', () => {
  it('reads --selector like -l, and splits the selector on the first = only', async () => {
    const long = as(await exec('kubectl get pods --selector skill=go -n projects'), 'table');
    expect(long.filter).toEqual({ skill: 'go' });
    expect(as(await exec('kubectl get pods -l skill=go -n projects'), 'table').rows).toHaveLength(1);
    expect((await exec('kubectl get pods -l skill== -n projects')).kind).toBe('lines');
  });

  it('finds a component by any case of its name', async () => {
    expect(as(await exec('kubectl get pods ETCD-Control-Plane -n kube-system'), 'table').rows).toHaveLength(
      1,
    );
    expect(as(await exec('kubectl get pods Etcd -n kube-system'), 'table').rows).toHaveLength(1);
  });

  it('prints the etcd health message the way kubectl does', async () => {
    const { rows } = as(await exec('kubectl get cs'), 'table');
    expect(rows[2]).toEqual({
      name: 'etcd-0',
      status: 'Healthy',
      message: '{"health":"true","reason":""}',
      error: '',
    });
  });
});

describe('get namespaces (#260)', () => {
  // The cluster is as old as its oldest node entry (the 2024-01 degree in the fixture).
  const AGE = '2y330d';

  it('lists a real cluster namespaces with kubectl columns, all Active', async () => {
    const result = await exec('kubectl get namespaces');
    expect(labels(result)).toEqual(['NAME', 'STATUS', 'AGE']);
    expect(as(result, 'table').rows).toEqual([
      { name: 'default', status: 'Active', age: AGE },
      { name: 'kube-node-lease', status: 'Active', age: AGE },
      { name: 'kube-public', status: 'Active', age: AGE },
      { name: { text: 'kube-system', run: 'kubectl get pods -n kube-system' }, status: 'Active', age: AGE },
      { name: { text: 'projects', run: 'kubectl get pods -n projects' }, status: 'Active', age: AGE },
    ]);
  });

  it.each(['ns', 'namespace', 'namespaces', 'NS'])('accepts %s', async (word) => {
    expect(as(await exec(`kubectl get ${word}`), 'table').rows).toHaveLength(5);
  });

  it('gets one by name, says NotFound for another, and prints -o name', async () => {
    expect(as(await exec('kubectl get ns projects'), 'table').rows).toHaveLength(1);
    expect(as(await exec('kubectl get ns career'), 'error').message).toBe(
      'Error from server (NotFound): namespaces "career" not found',
    );
    expect(texts(await exec('kubectl get ns -o name'))).toEqual([
      'namespace/default',
      'namespace/kube-node-lease',
      'namespace/kube-public',
      'namespace/kube-system',
      'namespace/projects',
    ]);
  });

  it('prints kubectl metadata in -o yaml', async () => {
    const { text } = as(await exec('kubectl get ns projects -o yaml'), 'yaml');
    expect(text).toContain('kind: Namespace');
    expect(text).toContain('kubernetes.io/metadata.name: projects');
    expect(text).toContain('phase: Active');
  });

  it.each(['default', 'kube-node-lease', 'kube-public'])(
    'finds no pods in %s, the namespaces whose rows are not links',
    async (name) => {
      expect(texts(await exec(`kubectl get pods -n ${name}`))).toEqual([
        `No resources found in ${name} namespace.`,
      ]);
    },
  );

  it('ages a cluster with no dated nodes as <unknown>', async () => {
    const snapshot = { ...SNAPSHOT, experience: [], education: [] };
    const rows = as(await exec('kubectl get ns', { snapshot }), 'table').rows;
    expect(rows.every((row) => row.age === '<unknown>')).toBe(true);
  });
});

describe('get deployments (#261)', () => {
  const row = (name: string, ready: string, upToDate: string, available: string, age: string) => ({
    name: { text: name, run: `kubectl describe deploy/${name}` },
    ready,
    'up-to-date': upToDate,
    available,
    age,
  });

  it('lists each scheduled project as a 1-replica deployment, in kubectl columns', async () => {
    const result = await exec('kubectl get deployments');
    expect(as(result, 'table').caption).toBe('kubectl get deployments');
    expect(labels(result)).toEqual(['NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE']);
    // The unscheduled portfolio pod is no deployment, as rollout and scale say (design §4).
    expect(as(result, 'table').rows).toEqual([
      row('asktrace', '1/1', '1', '1', '694d'),
      row('deployment-gating-bot', '1/1', '1', '1', '513d'),
    ]);
  });

  it.each(['deploy', 'deployment', 'deployments', 'deploy -n projects'])('accepts %s', async (word) => {
    expect(as(await exec(`kubectl get ${word}`), 'table').rows).toHaveLength(2);
  });

  it('finds none in kube-system, and one by name', async () => {
    expect(texts(await exec('kubectl get deploy -n kube-system'))).toEqual([
      'No resources found in kube-system namespace.',
    ]);
    expect(as(await exec('kubectl get deploy asktrace'), 'table').rows).toEqual([
      row('asktrace', '1/1', '1', '1', '694d'),
    ]);
    expect(as(await exec('kubectl get deploy asktrace-r2'), 'error').message).toBe(
      'Error from server (NotFound): deployments.apps "asktrace-r2" not found',
    );
  });

  const asktrace = async (game: Parameters<typeof withGame>[1]) =>
    as(await exec('kubectl get deploy', { snapshot: withGame(SNAPSHOT, game) }), 'table').rows[0];

  it('counts 3/3 after scaling to 3', async () => {
    expect(await asktrace({ pods: {}, replicas: { asktrace: 3 } })).toEqual(
      row('asktrace', '3/3', '3', '3', '694d'),
    );
  });

  it.each(['CrashLoopBackOff', 'Terminating', 'ContainerCreating'] as const)(
    'reads 0/1 while its pod is %s (delete, chaos, restart)',
    async (phase) => {
      expect(await asktrace({ pods: { asktrace: { phase, size: 1 } }, replicas: {} })).toEqual(
        row('asktrace', '0/1', '1', '0', '694d'),
      );
    },
  );

  it('counts a waiting replica as asked for, not as up (#280)', async () => {
    expect(await asktrace({ pods: {}, replicas: { asktrace: 2 }, waiting: ['asktrace-r2'] })).toEqual(
      row('asktrace', '1/2', '2', '1', '694d'),
    );
  });

  it('reads the live snapshot mid-scale (design §9)', async () => {
    // Scaling up: the new replica is still ContainerCreating.
    expect(
      await asktrace({
        pods: { 'asktrace-r3': { phase: 'ContainerCreating', size: 1 } },
        replicas: { asktrace: 3 },
      }),
    ).toEqual(row('asktrace', '2/3', '3', '2', '694d'));
    // Scaling down: a Terminating replica still counts as UP-TO-DATE until it is gone.
    expect(
      await asktrace({
        pods: { 'asktrace-r3': { phase: 'Terminating', size: 0.05 } },
        replicas: { asktrace: 3 },
      }),
    ).toEqual(row('asktrace', '2/3', '3', '2', '694d'));
    // A restart takes every replica down at once.
    expect(
      await asktrace({
        pods: {
          asktrace: { phase: 'Terminating', size: 0.05 },
          'asktrace-r2': { phase: 'Terminating', size: 0.05 },
        },
        replicas: { asktrace: 2 },
      }),
    ).toEqual(row('asktrace', '0/2', '2', '0', '694d'));
  });

  it('prints an apps/v1 Deployment in -o yaml', async () => {
    const { text } = as(await exec('kubectl get deploy asktrace -o yaml'), 'yaml');
    expect(text).toContain('apiVersion: apps/v1');
    expect(text).toContain('kind: Deployment');
    expect(text).toContain('app: asktrace');
    expect(text).toContain('image: "asktrace:2025"');
    expect(texts(await exec('kubectl get deploy -o name'))).toEqual([
      'deployment.apps/asktrace',
      'deployment.apps/deployment-gating-bot',
    ]);
  });
});
