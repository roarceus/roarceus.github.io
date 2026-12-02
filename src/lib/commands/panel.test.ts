import { describe, expect, it } from 'vitest';

import { SNAPSHOT } from './fixtures';
import { panelView } from './panel';

describe('panelView', () => {
  it('shows the about view (cluster-info) with nothing selected', () => {
    expect(panelView(SNAPSHOT, undefined)).toEqual({
      kind: 'about',
      name: 'sohan-cluster',
      run: 'kubectl cluster-info',
      title: 'Sohan Patil',
      role: 'Software Engineer',
      location: 'Boston, MA',
      tagline: 'I build platforms.',
      openToWork: true,
      ready: 2,
      cordoned: 0,
      pods: SNAPSHOT.projects.length,
    });
  });

  it('counts cordoned eras apart from ready nodes, and says when I am not looking', () => {
    const [first, ...rest] = SNAPSHOT.nodes;
    if (!first) throw new Error('no nodes');
    const snapshot = {
      ...SNAPSHOT,
      profile: { ...SNAPSHOT.profile, openToWork: false },
      nodes: [{ ...first, cordoned: true }, ...rest],
    };
    expect(panelView(snapshot, undefined)).toMatchObject({ ready: 1, cordoned: 1, openToWork: false });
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
