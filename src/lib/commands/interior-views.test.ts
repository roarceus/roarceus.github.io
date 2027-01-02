import { describe, expect, it } from 'vitest';

import type { ClusterSnapshot } from '@/lib/content/snapshot';

import { SNAPSHOT } from './fixtures';
import { exec } from './test-utils';

import type { CommandResult, InteriorView } from './types';

// The interior panel views (#107, inventory §5), built by the interior chunk and carried on its results.
/** asktrace with a story, a demo, eight technologies, and an update about it. */
const RICH: ClusterSnapshot = {
  ...SNAPSHOT,
  projects: SNAPSHOT.projects.map((project) =>
    project.slug === 'asktrace'
      ? {
          ...project,
          tech: ['Go', 'Python', 'Kafka', 'Kubernetes', 'Helm', 'GKE', 'Node.js'],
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

function viewOf(result: CommandResult): InteriorView {
  if (!result.view) throw new Error(`Expected a view, got ${JSON.stringify(result)}`);
  return result.view;
}

const RUNS = [
  { label: 'ConfigMap', run: 'kubectl get configmap asktrace-config -o yaml' },
  { label: 'Secret', run: 'kubectl get secret asktrace-story -o yaml' },
  { label: 'Service', run: 'kubectl describe svc asktrace' },
  { label: 'Events', run: 'kubectl get events --for pod/asktrace' },
];

describe('the container view', () => {
  it('opens with exec and with describe pod of the pod, as the concept shows it', async () => {
    for (const result of [
      await exec('exec -it asktrace -- sh', { snapshot: RICH }),
      await inside('describe pod asktrace'),
    ]) {
      expect(viewOf(result)).toEqual({
        part: 'container',
        pod: 'asktrace',
        run: 'kubectl describe pod/asktrace  container main',
        title: 'askTRACE',
        blocks: [
          {
            kind: 'kv',
            rows: [
              { key: 'Image', value: 'asktrace:2025' },
              { key: 'State', value: 'Completed' },
              { key: 'Purpose', value: 'Course survey insights: Kafka, GKE, and RAG.' },
            ],
          },
          {
            kind: 'prose',
            text: 'Attached to this pod: a ConfigMap (the stack), a Secret (the story behind it), a Service (where to see it) and its Events. Click them in the scene.',
          },
          { kind: 'runs', items: RUNS },
        ],
      });
    }
  });

  it('tags a running pod latest', async () => {
    const running: ClusterSnapshot = {
      ...RICH,
      projects: RICH.projects.map((project) =>
        project.slug === 'asktrace' ? { ...project, phase: 'Running', end: undefined } : project,
      ),
    };
    const kv = viewOf(await inside('describe pod asktrace', 'asktrace', running)).blocks[0];
    expect(kv).toMatchObject({
      rows: [{ key: 'Image', value: 'asktrace:latest' }, { value: 'Running' }, {}],
    });
  });
});

describe('the ConfigMap view', () => {
  it('shows the keys as YAML in blocks of six, then the skill chips', async () => {
    for (const line of [
      'get configmap asktrace-config -o yaml',
      'kubectl get configmap asktrace-config -o yaml',
    ]) {
      expect(viewOf(await inside(line))).toEqual({
        part: 'configmap',
        pod: 'asktrace',
        run: 'kubectl get configmap asktrace-config -o yaml',
        title: 'ConfigMap: the stack',
        blocks: [
          {
            kind: 'yaml',
            text: 'apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: asktrace-config\ndata:',
          },
          {
            kind: 'yaml',
            text: [
              '  go: "true"',
              '  python: "true"',
              '  kafka: "true"',
              '  kubernetes: "true"',
              '  helm: "true"',
              '  gke: "true"',
            ].join('\n'),
          },
          { kind: 'yaml', text: '  node-js: "true"' },
          { kind: 'eyebrow', text: 'click a key to find it across the cluster' },
          {
            kind: 'runs',
            chips: true,
            leave: true,
            items: ['go', 'python', 'kafka', 'kubernetes', 'helm', 'gke', 'node.js'].map((skill) => ({
              label: `skill=${skill}`,
              run: `kubectl get pods -l skill=${skill}`,
            })),
          },
        ],
      });
    }
  });
});

describe('the eyebrow names the command that opened the view (#259)', () => {
  it.each([
    ['get secret/asktrace-story', 'kubectl get secret/asktrace-story'],
    ['kubectl get secret asktrace-story', 'kubectl get secret asktrace-story'],
    ['k get secret asktrace-story -o yaml', 'kubectl get secret asktrace-story -o yaml'],
    ['get cm', 'kubectl get cm'],
    ['get svc asktrace', 'kubectl get svc asktrace'],
    ['describe svc', 'kubectl describe svc'],
  ])('%s', async (line, run) => {
    expect(viewOf(await inside(line)).run).toBe(run);
  });
});

describe('the Secret views', () => {
  it('shows the story base64-encoded, cut at 96 characters, with a Decode button', async () => {
    const view = viewOf(await inside('get secret asktrace-story -o yaml'));
    expect(view).toMatchObject({
      part: 'secret',
      run: 'kubectl get secret asktrace-story -o yaml',
      title: 'Secret: the story',
    });
    const [yaml, button] = view.blocks;
    const encoded = btoa(RICH.projects.find(({ slug }) => slug === 'asktrace')?.story.join('\n') ?? '');
    expect(yaml).toEqual({
      kind: 'yaml',
      text: `apiVersion: v1\nkind: Secret\ntype: Opaque\ndata:\n  story: ${encoded.slice(0, 96)}...`,
    });
    expect(button).toEqual({
      kind: 'runs',
      primary: true,
      items: [{ label: 'Decode (base64 -d)', run: 'kubectl decode asktrace' }],
    });
    expect(viewOf(await inside('get secret asktrace-story -o yaml')).part).toBe('secret');
  });

  it('decodes into the story with its rule, from the button and from the pipeline', async () => {
    for (const line of [
      'decode asktrace',
      "get secret asktrace-story -o jsonpath='{.data.story}' | base64 -d",
    ]) {
      expect(viewOf(await inside(line))).toEqual({
        part: 'decoded',
        pod: 'asktrace',
        run: 'kubectl get secret asktrace-story | base64 -d',
        title: 'askTRACE',
        blocks: [
          { kind: 'prose', text: 'askTRACE answers questions about course surveys.', rule: true },
          { kind: 'prose', text: '- Go and Python services.', rule: true },
        ],
      });
    }
  });
});

describe('the Service view', () => {
  it('lists a port per link, each opening outside', async () => {
    for (const line of ['describe svc asktrace', 'kubectl describe svc asktrace']) {
      expect(viewOf(await inside(line))).toEqual({
        part: 'service',
        pod: 'asktrace',
        run: 'kubectl describe svc asktrace',
        title: 'Service: endpoints',
        blocks: [
          {
            kind: 'kv',
            rows: [
              { key: 'Type', value: 'LoadBalancer' },
              { key: 'Selector', value: 'app=asktrace' },
            ],
          },
          { kind: 'port', name: 'repo', href: 'https://github.com/trace-survey-analysis' },
          { kind: 'port', name: 'demo', href: 'https://www.youtube.com/watch?v=demo' },
        ],
      });
    }
  });

  it('is ClusterIP only with no links', async () => {
    const view = viewOf(await exec('describe svc', { pod: 'deployment-gating-bot', snapshot: RICH }));
    expect(view.blocks).toEqual([
      {
        kind: 'kv',
        rows: [
          { key: 'Type', value: 'ClusterIP' },
          { key: 'Selector', value: 'app=deployment-gating-bot' },
        ],
      },
      { kind: 'prose', text: 'ClusterIP only: no public endpoints for this one.' },
    ]);
  });
});

describe('the Events view', () => {
  it("lists the pod's life, from get events and from --for its own pod", async () => {
    for (const line of ['get events', 'get events --for pod/asktrace']) {
      expect(viewOf(await inside(line))).toEqual({
        part: 'events',
        pod: 'asktrace',
        run: 'kubectl get events --for pod/asktrace',
        title: 'Events',
        blocks: [
          {
            kind: 'event',
            when: 'Jan 2025',
            type: 'Normal',
            reason: 'Scheduled',
            message: 'assigned to northeastern',
          },
          {
            kind: 'event',
            when: 'Apr 2025',
            type: 'Normal',
            reason: 'Updated',
            message: 'Launched askTRACE',
          },
          {
            kind: 'event',
            when: 'Apr 2025',
            type: 'Normal',
            reason: 'Completed',
            message: 'project finished',
          },
        ],
      });
    }
  });

  it('opens no view for another pod, or from outside', async () => {
    expect((await inside('get events --for pod/deployment-gating-bot')).view).toBeUndefined();
    expect((await exec('get events --for pod/asktrace', { snapshot: RICH })).view).toBeUndefined();
  });
});

describe('what opens no view', () => {
  it('leaves errors, help, and exit without one, and exit says which pod it left', async () => {
    expect((await inside('get secret nope')).view).toBeUndefined();
    expect((await inside('help')).view).toBeUndefined();
    const left = await inside('exit');
    expect(left.view).toBeUndefined();
    expect(left.left).toBe('asktrace');
  });
});
