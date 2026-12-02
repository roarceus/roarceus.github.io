import type { Pod, PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { formatRange, formatYearMonth } from '@/lib/utils/dates';

import { findComponent, KUBE_SYSTEM } from './kube-system';

import type { Selection } from './types';

const CLUSTER = 'sohan-cluster';

/**
 * What the detail panel shows for a selection (design doc stage-3 §5.5), built from the snapshot. The
 * server builds the first view from the same function, so the hydrated panel matches its HTML.
 */

interface PanelRole {
  title: string;
  org: string;
  range: string;
  summary: string;
  highlights: string[];
  tech: string[];
}

export type PanelView =
  /** `cluster-info`: who I am and the cluster's counts, shown while nothing is selected. */
  | {
      kind: 'about';
      /** The cluster's name, as the crumb shows it. */
      name: string;
      run: string;
      /** My name, the panel's title. */
      title: string;
      role: string;
      location: string;
      tagline: string;
      openToWork: boolean;
      /** Nodes taking part now, and cordoned past eras. */
      ready: number;
      cordoned: number;
      pods: number;
    }
  | { kind: 'node'; name: string; run: string; label: string; roles: PanelRole[]; pods: Pod[] }
  | {
      kind: 'pod';
      name: string;
      run: string;
      title: string;
      summary: string;
      phase: PodPhase;
      node: string | undefined;
      range: string | undefined;
      tech: string[];
      /** Outside links only: the dashboard never navigates to another page of the site (ADR 0005). */
      links: { label: string; href: string }[];
    }
  | {
      kind: 'component';
      name: string;
      run: string;
      /** The short name (`etcd`). */
      title: string;
      labels: string[];
      description: string;
    }
  | {
      kind: 'certificate';
      name: string;
      run: string;
      title: string;
      issuer: string;
      status: 'issued' | 'in-progress';
      /** `Mar 2024`, or none while in progress. */
      date: string | undefined;
    }
  | {
      kind: 'achievement';
      name: string;
      run: string;
      title: string;
      org: string | undefined;
      date: string;
      node: string | undefined;
      summary: string;
      link: string | undefined;
    };

export function panelView(
  snapshot: ClusterSnapshot,
  selection: Selection | undefined,
): PanelView | undefined {
  // Nothing selected is the about view (#143); the contact form has its own.
  if (selection === undefined) return aboutView(snapshot);
  if (selection.kind === 'component') return componentView(selection.name);
  if (selection.kind === 'certificate') return certificateView(snapshot, selection.name);
  if (selection.kind === 'achievement') return achievementView(snapshot, selection.name);
  if (selection.kind !== 'node' && selection.kind !== 'pod') return undefined;
  const run = `kubectl describe ${selection.kind} ${selection.name}`;
  if (selection.kind === 'node') {
    const node = snapshot.nodes.find((n) => n.name === selection.name);
    if (!node) return undefined;
    const roles = snapshot.experience
      .filter((role) => role.node === node.name)
      .map((role) => ({
        title: role.role,
        org: role.org,
        range: formatRange(role.start, role.end),
        summary: role.summary,
        highlights: role.highlights,
        tech: role.tech,
      }));
    return { kind: 'node', name: node.name, run, label: node.label, roles, pods: node.pods };
  }
  const project = snapshot.projects.find((p) => p.slug === selection.name);
  if (!project) return undefined;
  const links = [
    project.repo === undefined ? undefined : { label: 'Source on GitHub', href: project.repo },
    project.demo === undefined ? undefined : { label: 'Demo', href: project.demo },
  ].filter((link) => link !== undefined);
  return {
    kind: 'pod',
    name: project.slug,
    run,
    title: project.name,
    summary: project.summary,
    phase: project.phase,
    node: project.node,
    range: project.start === undefined ? undefined : formatRange(project.start, project.end),
    tech: project.tech,
    links,
  };
}

function aboutView({ profile, nodes, projects }: ClusterSnapshot): PanelView {
  const cordoned = nodes.filter((node) => node.cordoned).length;
  return {
    kind: 'about',
    name: CLUSTER,
    run: 'kubectl cluster-info',
    title: profile.name,
    role: profile.title,
    location: profile.location,
    tagline: profile.tagline,
    openToWork: profile.openToWork,
    ready: nodes.length - cordoned,
    cordoned,
    pods: projects.length,
  };
}

/** A control plane static pod, by its static pod name or short name. */
function componentView(name: string): PanelView | undefined {
  const found = findComponent(name);
  if (!found) return undefined;
  return {
    kind: 'component',
    name: found.name,
    run: `kubectl describe pod ${found.name} -n ${KUBE_SYSTEM}`,
    title: found.short,
    labels: [`component=${found.short}`, 'tier=control-plane'],
    description: found.description,
  };
}

function certificateView(snapshot: ClusterSnapshot, id: string): PanelView | undefined {
  const found = snapshot.certifications.find((cert) => cert.id === id);
  if (!found) return undefined;
  return {
    kind: 'certificate',
    name: id,
    run: `kubectl describe certificate ${id}`,
    title: found.name,
    issuer: found.issuer,
    status: found.status,
    date: found.date === undefined ? undefined : formatYearMonth(found.date),
  };
}

function achievementView(snapshot: ClusterSnapshot, id: string): PanelView | undefined {
  const found = snapshot.achievements.find((item) => item.id === id);
  if (!found) return undefined;
  return {
    kind: 'achievement',
    name: id,
    run: `kubectl describe achievement ${id}`,
    title: found.title,
    org: found.org,
    date: formatYearMonth(found.date),
    node: found.node,
    summary: found.summary,
    link: found.link,
  };
}
