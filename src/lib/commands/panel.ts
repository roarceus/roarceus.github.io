import type { Pod, PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { formatRange, formatYearMonth } from '@/lib/utils/dates';

import { newestFirst } from './format';
import { findComponent, KUBE_SYSTEM } from './kube-system';
import { selectorRun } from './top';

import type { PanelTarget } from './types';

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

/** A pod row: its slug runs `describe pod`, its phase is colored. */
export interface PanelPod {
  slug: string;
  phase: PodPhase;
}

/** The list views (inventory §3): `run` is the command that opens them (the eyebrow). */
type ListView =
  | {
      kind: 'experience';
      run: string;
      /** Per node in map order, its roles and degrees newest first. */
      entries: { node: string; title: string; org: string; start: string; cordoned: boolean }[];
    }
  | { kind: 'projects'; run: string; pods: PanelPod[] }
  | {
      kind: 'skills';
      run: string;
      groups: { category: string; items: { name: string; level: number | undefined; run: string }[] }[];
    }
  | {
      kind: 'skill';
      run: string;
      title: string;
      /** `-` for a skill not in the skills list. */
      category: string;
      /** `4/5`, or `not rated`. */
      level: string;
      /** `2 projects`. */
      usedIn: string;
      pods: PanelPod[];
    }
  | { kind: 'certificates'; run: string; items: { id: string; name: string; status: string }[] }
  | { kind: 'achievements'; run: string; items: { id: string; title: string; meta: string }[] }
  | { kind: 'updates'; run: string; items: { date: string; title: string }[] };

export type PanelView =
  | ListView
  /** `cluster-info`: who I am and the cluster's counts, shown while nothing is selected. */
  | {
      kind: 'about';
      run: string;
      profile: ClusterSnapshot['profile'];
      /** `4 Ready, 2 cordoned`: nodes taking part now, and past eras. */
      nodes: string;
      /** `18 projects`. */
      pods: string;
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
  selection: PanelTarget | undefined,
): PanelView | undefined {
  // Nothing selected is the about view (#143); the contact form has its own.
  if (selection === undefined) return aboutView(snapshot);
  if (selection.kind === 'skill') return skillView(snapshot, selection.name);
  const list = listView(snapshot, selection.kind);
  if (list) return list;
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
    run: 'kubectl cluster-info',
    profile,
    nodes: `${String(nodes.length - cordoned)} Ready, ${String(cordoned)} cordoned`,
    pods: `${String(projects.length)} projects`,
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

const pods = (projects: ClusterSnapshot['projects']): PanelPod[] =>
  projects.map(({ slug, phase }) => ({ slug, phase }));

function listView(snapshot: ClusterSnapshot, kind: PanelTarget['kind']): PanelView | undefined {
  switch (kind) {
    case 'experience': {
      const entries = snapshot.nodes.flatMap((node) =>
        [
          ...snapshot.experience
            .filter((role) => role.node === node.name)
            .map((role) => ({ title: role.role, org: role.org, start: role.start })),
          ...snapshot.education
            .filter((school) => school.node === node.name)
            .map((school) => ({
              title: `${school.degree}, ${school.field}`,
              org: school.school,
              start: school.start,
            })),
        ]
          .sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0))
          .map((entry) => ({
            node: node.name,
            title: entry.title,
            org: entry.org,
            start: formatYearMonth(entry.start),
            cordoned: node.cordoned,
          })),
      );
      return { kind, run: 'kubectl get nodes', entries };
    }
    case 'projects':
      return { kind, run: 'kubectl get pods -n projects', pods: pods(snapshot.projects) };
    case 'skills':
      return {
        kind,
        run: 'kubectl top skills',
        groups: snapshot.skills.map(({ category, items }) => ({
          category,
          items: items.map(({ name, level }) => ({ name, level, run: selectorRun(name) })),
        })),
      };
    case 'certificates':
      return {
        kind,
        run: 'kubectl get certificates',
        items: snapshot.certifications.map(({ id, name, status }) => ({ id, name, status })),
      };
    case 'achievements':
      return {
        kind,
        run: 'kubectl get achievements',
        items: snapshot.achievements.map(({ id, title, org, date }) => ({
          id,
          title,
          meta: [org, formatYearMonth(date)].filter((part) => part !== undefined).join(', '),
        })),
      };
    case 'updates':
      return {
        kind,
        run: 'kubectl logs updates',
        items: newestFirst(snapshot.updates).map(({ date, title }) => ({ date, title })),
      };
    default:
      return undefined;
  }
}

/** `get pods -l skill=<name>`: the skill (any case), its rating, and the pods that use it. */
function skillView(snapshot: ClusterSnapshot, name: string): PanelView {
  const lower = name.toLowerCase();
  const group = snapshot.skills.find(({ items }) => items.some((item) => item.name.toLowerCase() === lower));
  const skill = group?.items.find((item) => item.name.toLowerCase() === lower);
  const used = snapshot.projects.filter((project) =>
    project.tech.some((tech) => tech.toLowerCase() === lower),
  );
  return {
    kind: 'skill',
    run: selectorRun(name),
    title: skill?.name ?? name,
    category: group?.category ?? '-',
    level: skill?.level === undefined ? 'not rated' : `${String(skill.level)}/5`,
    usedIn: `${String(used.length)} projects`,
    pods: pods(used),
  };
}
