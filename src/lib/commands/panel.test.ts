import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from './fixtures';
import { panelView } from './panel';

describe('panelView', () => {
  it('shows the about view (cluster-info) with nothing selected', () => {
    expect(panelView(SNAPSHOT, undefined)).toEqual({
      kind: 'about',
      run: 'kubectl cluster-info',
      profile: SNAPSHOT.profile,
      nodes: '2 Ready, 0 cordoned',
      pods: `${String(SNAPSHOT.projects.length)} projects`,
    });
  });

  it('counts cordoned eras apart from ready nodes', () => {
    const [first, ...rest] = SNAPSHOT.nodes;
    if (!first) throw new Error('no nodes');
    const snapshot = {
      ...SNAPSHOT,
      nodes: [{ ...first, cordoned: true }, ...rest],
    };
    expect(panelView(snapshot, undefined)).toMatchObject({ nodes: '1 Ready, 1 cordoned' });
  });

  it('describes a node with its roles, newest first, and its pods', () => {
    expect(panelView(SNAPSHOT, { kind: 'node', name: 'mastercontrol' })).toEqual({
      kind: 'node',
      name: 'mastercontrol',
      run: 'kubectl describe node mastercontrol',
      label: SNAPSHOT.nodes.find((n) => n.name === 'mastercontrol')?.label,
      roles: [
        {
          title: 'DevOps Engineer (Co-op)',
          org: 'MasterControl',
          range: 'Jun 2025 - Dec 2025',
          summary: 'Platform work.',
          highlights: ['Shipped a bot.', 'Cut deploy time.'],
          tech: ['Kubernetes', 'Probot'],
        },
      ],
      pods: [{ slug: 'deployment-gating-bot', name: 'deployment-gating-bot', phase: 'Completed' }],
    });
  });

  it('describes a pod with its dates, tech, and outside links', () => {
    expect(panelView(SNAPSHOT, { kind: 'pod', name: 'asktrace' })).toEqual({
      kind: 'pod',
      name: 'asktrace',
      run: 'kubectl describe pod asktrace',
      title: 'askTRACE',
      summary: 'Course survey insights: Kafka, GKE, and RAG.',
      phase: 'Completed',
      node: 'northeastern',
      range: 'Jan 2025 - Apr 2025',
      tech: ['Go', 'Kafka'],
      links: [{ label: 'Source on GitHub', href: 'https://github.com/trace-survey-analysis' }],
    });
  });

  it('adds the demo after the source', () => {
    const projects = SNAPSHOT.projects.map((p) =>
      p.slug === 'asktrace' ? { ...p, demo: 'https://demo.example' } : p,
    );
    expect(panelView({ ...SNAPSHOT, projects }, { kind: 'pod', name: 'asktrace' })).toMatchObject({
      links: [
        { label: 'Source on GitHub', href: 'https://github.com/trace-survey-analysis' },
        { label: 'Demo', href: 'https://demo.example' },
      ],
    });
  });

  it('leaves out the node and dates of an unscheduled pod', () => {
    const view = panelView(SNAPSHOT, { kind: 'pod', name: 'roarceus-github-io' });
    expect(view).toMatchObject({ node: undefined, range: undefined, phase: 'Running' });
  });

  it('gives a pod with no public links none', () => {
    expect(panelView(SNAPSHOT, { kind: 'pod', name: 'deployment-gating-bot' })).toMatchObject({ links: [] });
  });

  it('describes a control plane component by its static pod name or short name', () => {
    const etcd = {
      kind: 'component',
      name: 'etcd-control-plane',
      run: 'kubectl describe pod etcd-control-plane -n kube-system',
      title: 'etcd',
      labels: ['component=etcd', 'tier=control-plane'],
      description: 'Stores the cluster state: here, the content files the site is built from.',
    };
    expect(panelView(SNAPSHOT, { kind: 'component', name: 'etcd-control-plane' })).toEqual(etcd);
    expect(panelView(SNAPSHOT, { kind: 'component', name: 'etcd' })).toEqual(etcd);
  });

  it('describes a certificate with its issuer, status, and month', () => {
    expect(panelView(SNAPSHOT, { kind: 'certificate', name: 'aws-saa' })).toEqual({
      kind: 'certificate',
      name: 'aws-saa',
      run: 'kubectl describe certificate aws-saa',
      title: 'AWS Solutions Architect',
      issuer: 'AWS',
      status: 'issued',
      date: 'Mar 2024',
    });
    expect(panelView(SNAPSHOT, { kind: 'certificate', name: 'cka' })).toMatchObject({
      status: 'in-progress',
      date: undefined,
    });
  });

  it('describes an achievement with its org, month, node, summary, and link', () => {
    expect(panelView(SNAPSHOT, { kind: 'achievement', name: 'hackathon-win' })).toEqual({
      kind: 'achievement',
      name: 'hackathon-win',
      run: 'kubectl describe achievement hackathon-win',
      title: 'Hackathon win',
      org: 'NEU',
      date: 'Feb 2025',
      node: undefined,
      summary: 'Won it.',
      link: undefined,
    });
    const achievements = SNAPSHOT.achievements.map((a) => ({
      ...a,
      node: 'northeastern',
      link: 'https://example.com/win',
    }));
    expect(
      panelView({ ...SNAPSHOT, achievements }, { kind: 'achievement', name: 'hackathon-win' }),
    ).toMatchObject({
      node: 'northeastern',
      link: 'https://example.com/win',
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
  it('lists every role and degree per node, newest first, with its start and org', () => {
    expect(panelView(SNAPSHOT, { kind: 'experience' })).toEqual({
      kind: 'experience',
      run: 'kubectl get nodes',
      entries: [
        {
          node: 'northeastern',
          title: 'Teaching Assistant, Network Structures & Cloud Computing (CSYE 6225)',
          org: 'Northeastern University',
          start: 'Jan 2026',
          cordoned: false,
        },
        {
          node: 'northeastern',
          title: 'Master of Science, Information Systems',
          org: 'Northeastern University',
          start: 'Jan 2024',
          cordoned: false,
        },
        {
          node: 'mastercontrol',
          title: 'DevOps Engineer (Co-op)',
          org: 'MasterControl',
          start: 'Jun 2025',
          cordoned: false,
        },
      ],
    });
  });

  it('marks the entries of a cordoned node', () => {
    const snapshot = {
      ...SNAPSHOT,
      nodes: SNAPSHOT.nodes.map((node) => ({ ...node, cordoned: node.name === 'mastercontrol' })),
    };
    const view = panelView(snapshot, { kind: 'experience' });
    if (view?.kind !== 'experience') throw new Error('experience');
    expect(view.entries.map((entry) => entry.cordoned)).toEqual([false, false, true]);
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
      usedIn: '1 projects',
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
