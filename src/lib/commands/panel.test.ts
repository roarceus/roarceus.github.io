import { describe, expect, it } from 'vitest';

import { withGame } from '@/lib/game/overlay';

import { SNAPSHOT } from './fixtures';
import { emptyListText, panelView } from './panel';

describe('panelView objects (inventory §3)', () => {
  it('shows the home view (cluster-info) with nothing selected', () => {
    expect(panelView(SNAPSHOT, undefined)).toEqual({
      kind: 'about',
      run: 'kubectl cluster-info',
      title: 'Sohan Patil',
      prose: 'I build platforms. Software Engineer, Boston, MA.',
      kv: [
        { key: 'Status', value: 'Open to work' },
        { key: 'Nodes', value: '2 Ready, 0 cordoned' },
        { key: 'Pods', value: `${String(SNAPSHOT.projects.length)} projects` },
        { key: 'GitHub', links: [{ label: 'github.com/roarceus', href: 'https://github.com/roarceus' }] },
        {
          key: 'LinkedIn',
          links: [{ label: 'linkedin.com/in/sohan', href: 'https://www.linkedin.com/in/sohan' }],
        },
        { key: 'Version', value: 'v0.4.0' },
      ],
    });
  });

  it('says not looking and counts cordoned eras apart from ready nodes', () => {
    const [first, ...rest] = SNAPSHOT.nodes;
    if (!first) throw new Error('no nodes');
    const snapshot = {
      ...SNAPSHOT,
      profile: { ...SNAPSHOT.profile, openToWork: false },
      nodes: [{ ...first, cordoned: true }, ...rest],
    };
    const view = panelView(snapshot, undefined);
    expect(view && 'kv' in view ? view.kv.slice(0, 2) : undefined).toEqual([
      { key: 'Status', value: 'Not looking' },
      { key: 'Nodes', value: '1 Ready, 1 cordoned' },
    ]);
  });

  it('describes a node: newest org, counts, roles and degrees newest first, awards, pods', () => {
    const achievements = SNAPSHOT.achievements.map((a) => ({ ...a, node: 'northeastern' }));
    expect(panelView({ ...SNAPSHOT, achievements }, { kind: 'node', name: 'northeastern' })).toEqual({
      kind: 'node',
      name: 'northeastern',
      run: 'kubectl describe node northeastern',
      title: 'Northeastern University',
      kv: [
        { key: 'Labels', value: 'role=education,teaching' },
        { key: 'Pods', value: '1' },
        { key: 'Awards', value: '1' },
      ],
      entries: [
        {
          title: 'Teaching Assistant, Network Structures & Cloud Computing (CSYE 6225)',
          range: 'Jan 2026 - Apr 2026',
          summary: 'Helped students ship cloud apps.',
          highlights: ['Ran labs.'],
        },
        {
          title: 'Master of Science, Information Systems',
          range: 'Jan 2024 - Apr 2026',
          summary: undefined,
          highlights: [],
        },
      ],
      awards: [{ id: 'hackathon-win', title: 'Hackathon win', date: 'Feb 2025' }],
      pods: [{ slug: 'asktrace', phase: 'Completed' }],
    });
  });

  it('shows the control plane node with its four parts, each running (#309)', () => {
    expect(panelView(SNAPSHOT, { kind: 'node', name: 'control-plane' })).toEqual({
      kind: 'node',
      name: 'control-plane',
      run: 'kubectl describe node control-plane',
      title: 'Control plane',
      kv: [
        { key: 'Labels', value: 'role=control-plane' },
        { key: 'Pods', value: '4' },
      ],
      entries: [],
      awards: [],
      pods: [
        { slug: 'etcd-control-plane', phase: 'Running' },
        { slug: 'kube-apiserver-control-plane', phase: 'Running' },
        { slug: 'kube-controller-manager-control-plane', phase: 'Running' },
        { slug: 'kube-scheduler-control-plane', phase: 'Running' },
      ],
    });
  });

  it('taints a cordoned node and shows a current entry as now', () => {
    const nodes = SNAPSHOT.nodes.map((n) => ({ ...n, cordoned: true }));
    const experience = SNAPSHOT.experience.map((r) => ({ ...r, end: 'present' }));
    const view = panelView({ ...SNAPSHOT, nodes, experience }, { kind: 'node', name: 'mastercontrol' });
    expect(view).toMatchObject({
      title: 'MasterControl',
      kv: [
        { key: 'Labels', value: 'role=work' },
        { key: 'Taints', value: 'SchedulingDisabled (past era)' },
        { key: 'Pods', value: '1' },
        { key: 'Awards', value: '<none>' },
      ],
      entries: [{ range: 'Jun 2025 - now' }],
      awards: [],
    });
  });

  it('prints <none> for a node with no pods or awards, as kubectl describe does', () => {
    const nodes = SNAPSHOT.nodes.map((n) => (n.name === 'mastercontrol' ? { ...n, pods: [] } : n));
    expect(panelView({ ...SNAPSHOT, nodes }, { kind: 'node', name: 'mastercontrol' })).toMatchObject({
      kv: [
        { key: 'Labels', value: 'role=work' },
        { key: 'Pods', value: '<none>' },
        { key: 'Awards', value: '<none>' },
      ],
      awards: [],
      pods: [],
    });
  });

  it('titles a node with no entries by its name', () => {
    const nodes = [
      ...SNAPSHOT.nodes,
      { name: 'personal', label: 'role=personal', role: 'personal' as const, cordoned: false, pods: [] },
    ];
    expect(panelView({ ...SNAPSHOT, nodes }, { kind: 'node', name: 'personal' })).toMatchObject({
      title: 'personal',
      entries: [],
    });
  });

  it('describes a pod: tagline, node, status, dates, links, and skill chips', () => {
    expect(panelView(SNAPSHOT, { kind: 'pod', name: 'asktrace' })).toEqual({
      kind: 'pod',
      name: 'asktrace',
      run: 'kubectl describe pod asktrace',
      title: 'askTRACE',
      prose: 'Course survey insights: Kafka, GKE, and RAG.',
      kv: [
        { key: 'Node', value: 'northeastern' },
        { key: 'Status', value: 'Completed' },
        { key: 'Started', value: 'Jan 2025' },
        { key: 'Finished', value: 'Apr 2025' },
        {
          key: 'Links',
          links: [{ label: 'Source on GitHub', href: 'https://github.com/trace-survey-analysis' }],
        },
      ],
      skills: [
        { label: 'skill=go', run: 'kubectl get pods -l skill=go' },
        { label: 'skill=kafka', run: 'kubectl get pods -l skill=kafka' },
      ],
      step: 'kubectl exec -it asktrace -- sh',
    });
  });

  it("gives a clone (#249) its pod's panel under its own name, with no Step inside", () => {
    const live = withGame(SNAPSHOT, { pods: {}, replicas: { asktrace: 2 } });
    const pod = panelView(live, { kind: 'pod', name: 'asktrace' });
    expect(panelView(live, { kind: 'pod', name: 'asktrace-r2' })).toEqual({
      ...pod,
      name: 'asktrace-r2',
      run: 'kubectl describe pod asktrace-r2',
      step: undefined,
    });
  });

  it('adds the demo after the source', () => {
    const projects = SNAPSHOT.projects.map((p) =>
      p.slug === 'asktrace' ? { ...p, demo: 'https://demo.example' } : p,
    );
    const view = panelView({ ...SNAPSHOT, projects }, { kind: 'pod', name: 'asktrace' });
    expect(view && 'kv' in view ? view.kv.at(-1) : undefined).toEqual({
      key: 'Links',
      links: [
        { label: 'Source on GitHub', href: 'https://github.com/trace-survey-analysis' },
        { label: 'Demo', href: 'https://demo.example' },
      ],
    });
  });

  it('shows an unscheduled running pod with no dates', () => {
    const view = panelView(SNAPSHOT, { kind: 'pod', name: 'roarceus-github-io' });
    expect(view).toMatchObject({
      kv: [
        { key: 'Node', value: '<none> (unscheduled)' },
        { key: 'Status', value: 'Running' },
        {
          key: 'Links',
          links: [{ label: 'Source on GitHub', href: 'https://github.com/roarceus/roarceus.github.io' }],
        },
      ],
    });
  });

  it('says a running pod with a start is still running, and leaves out links it lacks', () => {
    const projects = SNAPSHOT.projects.map((p) =>
      p.slug === 'deployment-gating-bot' ? { ...p, phase: 'Running' as const, end: undefined } : p,
    );
    expect(
      panelView({ ...SNAPSHOT, projects }, { kind: 'pod', name: 'deployment-gating-bot' }),
    ).toMatchObject({
      kv: [
        { key: 'Node', value: 'mastercontrol' },
        { key: 'Status', value: 'Running' },
        { key: 'Started', value: 'Jul 2025' },
        { key: 'Finished', value: 'still running' },
      ],
    });
  });

  it('describes a control plane component by its static pod name or short name', () => {
    const etcd = {
      kind: 'component',
      name: 'etcd-control-plane',
      run: 'kubectl describe pod etcd-control-plane -n kube-system',
      title: 'etcd',
      kv: [
        { key: 'Namespace', value: 'kube-system' },
        { key: 'Status', value: 'Running' },
        { key: 'Node', value: 'control-plane' },
      ],
      prose: 'Stores the cluster state: here, the content files the site is built from.',
    };
    expect(panelView(SNAPSHOT, { kind: 'component', name: 'etcd-control-plane' })).toEqual(etcd);
    expect(panelView(SNAPSHOT, { kind: 'component', name: 'etcd' })).toEqual(etcd);
  });

  it('describes a certificate with its issuer, readiness, status, and credential link', () => {
    const prose =
      'Certificates sit on the control plane here. In a real cluster, cert-manager keeps them as Secrets.';
    expect(panelView(SNAPSHOT, { kind: 'certificate', name: 'aws-saa' })).toEqual({
      kind: 'certificate',
      name: 'aws-saa',
      run: 'kubectl describe certificate aws-saa',
      title: 'AWS Solutions Architect',
      kv: [
        { key: 'Issuer', value: 'AWS' },
        { key: 'Ready', value: 'True' },
        { key: 'Status', value: 'issued' },
        {
          key: 'Links',
          links: [{ label: 'Verify credential', href: 'https://example.com/badges/aws-saa' }],
        },
      ],
      prose,
    });
    expect(panelView(SNAPSHOT, { kind: 'certificate', name: 'cka' })).toMatchObject({
      kv: [
        { key: 'Issuer', value: 'CNCF' },
        { key: 'Ready', value: 'False (in progress)' },
        { key: 'Status', value: 'in-progress' },
      ],
    });
  });

  it('describes an achievement with its org, date, node, and summary', () => {
    expect(panelView(SNAPSHOT, { kind: 'achievement', name: 'hackathon-win' })).toEqual({
      kind: 'achievement',
      name: 'hackathon-win',
      run: 'kubectl describe achievement hackathon-win',
      title: 'Hackathon win',
      kv: [
        { key: 'Org', value: 'NEU' },
        { key: 'Date', value: 'Feb 2025' },
        { key: 'Node', value: '-' },
      ],
      prose: 'Won it.',
    });
  });

  it('adds an achievement link as a Links row, and dashes a missing org', () => {
    const achievements = SNAPSHOT.achievements.map((a) => ({
      ...a,
      org: undefined,
      node: 'northeastern',
      link: 'https://example.com/win',
    }));
    expect(
      panelView({ ...SNAPSHOT, achievements }, { kind: 'achievement', name: 'hackathon-win' }),
    ).toMatchObject({
      kv: [
        { key: 'Org', value: '-' },
        { key: 'Date', value: 'Feb 2025' },
        { key: 'Node', value: 'northeastern' },
        { key: 'Links', links: [{ label: 'Details', href: 'https://example.com/win' }] },
      ],
    });
  });

  it('returns nothing for names it does not know', () => {
    expect(panelView(SNAPSHOT, { kind: 'node', name: 'nope' })).toBeUndefined();
    expect(panelView(SNAPSHOT, { kind: 'pod', name: 'nope' })).toBeUndefined();
    expect(panelView(SNAPSHOT, { kind: 'component', name: 'nope' })).toBeUndefined();
    expect(panelView(SNAPSHOT, { kind: 'certificate', name: 'nope' })).toBeUndefined();
    expect(panelView(SNAPSHOT, { kind: 'achievement', name: 'nope' })).toBeUndefined();
  });

  it('leaves the contact manifest to its own component', () => {
    expect(panelView(SNAPSHOT, { kind: 'contact', name: 'sohan' })).toBeUndefined();
  });
});

describe('panelView lists (inventory §3)', () => {
  it('lists the roles in their order, then the degrees, each with its org and full dates (#401)', () => {
    expect(panelView(SNAPSHOT, { kind: 'experience' })).toEqual({
      kind: 'experience',
      run: 'kubectl get nodes',
      groups: [
        {
          title: 'Experience',
          entries: [
            {
              node: 'mastercontrol',
              title: 'DevOps Engineer (Co-op)',
              org: 'MasterControl',
              dates: 'Jun 2025 - Dec 2025',
              cordoned: false,
            },
            {
              node: 'northeastern',
              title: 'Teaching Assistant, Network Structures & Cloud Computing (CSYE 6225)',
              org: 'Northeastern University',
              dates: 'Jan 2026 - Apr 2026',
              cordoned: false,
            },
          ],
        },
        {
          title: 'Education',
          entries: [
            {
              node: 'northeastern',
              title: 'Master of Science, Information Systems',
              org: 'Northeastern University',
              dates: 'Jan 2024 - Apr 2026',
              cordoned: false,
            },
          ],
        },
      ],
    });
  });

  it('leaves out a group with nothing in it', () => {
    const view = panelView({ ...SNAPSHOT, education: [] }, { kind: 'experience' });
    if (view?.kind !== 'experience') throw new Error('experience');
    expect(view.groups.map(({ title }) => title)).toEqual(['Experience']);
  });

  it('marks the entries of a cordoned node', () => {
    const snapshot = {
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'mastercontrol' })),
    };
    const view = panelView(snapshot, { kind: 'experience' });
    if (view?.kind !== 'experience') throw new Error('experience');
    expect(view.groups.map(({ entries }) => entries.map((entry) => entry.cordoned))).toEqual([
      [true, false],
      [false],
    ]);
  });

  it('lists every project as a pod with its phase', () => {
    expect(panelView(SNAPSHOT, { kind: 'projects' })).toEqual({
      kind: 'projects',
      run: 'kubectl get pods -n projects',
      pods: SNAPSHOT.projects.map(({ slug, phase }) => ({ slug, phase })),
    });
  });

  it('groups skills by category, each with the selector it runs and its level', () => {
    expect(panelView(SNAPSHOT, { kind: 'skills' })).toEqual({
      kind: 'skills',
      run: 'kubectl top skills',
      groups: [
        {
          category: 'Cloud',
          items: [
            { name: 'AWS', level: 4, run: 'kubectl get pods -l skill=aws' },
            { name: 'GCP', level: 3, run: 'kubectl get pods -l skill=gcp' },
          ],
        },
        {
          category: 'Tools',
          items: [{ name: 'Git', level: undefined, run: 'kubectl get pods -l skill=git' }],
        },
      ],
    });
  });

  it('shows a skill with its category, level, and the pods that use it', () => {
    const snapshot = {
      ...SNAPSHOT,
      skills: [...SNAPSHOT.skills, { category: 'Languages', items: [{ name: 'Go', level: 4 }] }],
    };
    expect(panelView(snapshot, { kind: 'skill', name: 'go' })).toEqual({
      kind: 'skill',
      run: 'kubectl get pods -l skill=go',
      title: 'Go',
      category: 'Languages',
      level: '4/5',
      usedIn: '1 project',
      pods: [{ slug: 'asktrace', phase: 'Completed' }],
    });
  });

  it('shows an unrated or unknown skill by the name typed', () => {
    expect(panelView(SNAPSHOT, { kind: 'skill', name: 'git' })).toMatchObject({
      title: 'Git',
      category: 'Tools',
      level: 'not rated',
      usedIn: '0 projects',
      pods: [],
    });
    expect(panelView(SNAPSHOT, { kind: 'skill', name: 'cobol' })).toMatchObject({
      title: 'cobol',
      category: '-',
      level: 'not rated',
    });
  });

  it('lists certificates with their status', () => {
    expect(panelView(SNAPSHOT, { kind: 'certificates' })).toEqual({
      kind: 'certificates',
      run: 'kubectl get certificates',
      items: [
        { id: 'cka', name: 'CKA', status: 'in-progress' },
        { id: 'ckad', name: 'CKAD', status: 'in-progress' },
        { id: 'aws-saa', name: 'AWS Solutions Architect', status: 'issued' },
      ],
    });
  });

  it('lists achievements with their org and month', () => {
    const snapshot = {
      ...SNAPSHOT,
      achievements: [
        ...SNAPSHOT.achievements,
        {
          id: 'award',
          title: 'Award',
          org: undefined,
          node: undefined,
          date: '2024-05',
          summary: '',
          link: undefined,
        },
      ],
    };
    expect(panelView(snapshot, { kind: 'achievements' })).toEqual({
      kind: 'achievements',
      run: 'kubectl get achievements',
      items: [
        { id: 'hackathon-win', title: 'Hackathon win', meta: 'NEU, Feb 2025' },
        { id: 'award', title: 'Award', meta: 'May 2024' },
      ],
    });
  });

  it('lists updates newest first with their dates', () => {
    const snapshot = { ...SNAPSHOT, updates: [...SNAPSHOT.updates].reverse() };
    expect(panelView(snapshot, { kind: 'updates' })).toEqual({
      kind: 'updates',
      run: 'kubectl logs updates',
      items: [
        { date: '2026-11-20', title: 'Terminal online' },
        { date: '2026-10-01', title: 'Dashboard' },
      ],
    });
  });
});

describe('emptyListText (design §3)', () => {
  const empty = {
    ...SNAPSHOT,
    nodes: [],
    experience: [],
    education: [],
    projects: [],
    skills: [],
    certifications: [],
    achievements: [],
    updates: [],
  };
  const text = (target: Parameters<typeof panelView>[1]) => {
    const view = panelView(empty, target);
    if (!view) throw new Error('no view');
    return emptyListText(view);
  };

  it('prints what get prints for each empty list', () => {
    expect(text({ kind: 'experience' })).toBe('No resources found');
    expect(text({ kind: 'projects' })).toBe('No resources found in projects namespace.');
    expect(text({ kind: 'skills' })).toBe('No resources found');
    expect(text({ kind: 'skill', name: 'kafka' })).toBe('No resources found in projects namespace.');
    expect(text({ kind: 'certificates' })).toBe('No resources found');
    expect(text({ kind: 'achievements' })).toBe('No resources found');
    expect(text({ kind: 'updates' })).toBe('No resources found in default namespace.');
  });

  it('has nothing to say for a list with rows or an object view', () => {
    const projects = panelView(SNAPSHOT, { kind: 'projects' });
    const node = panelView(SNAPSHOT, { kind: 'node', name: 'mastercontrol' });
    if (!projects || !node) throw new Error('no view');
    expect(emptyListText(projects)).toBeUndefined();
    expect(emptyListText(node)).toBeUndefined();
  });
});
