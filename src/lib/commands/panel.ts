import type { PodPhase } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import { BADGES, explored, type Progress } from '@/lib/game/badges';
import { formatRange, formatYearMonth } from '@/lib/utils/dates';
import { noResources } from '@/lib/utils/kubectl';
import { counted } from '@/lib/utils/plural';

import { countOrNone, newestFirst } from './format';
import { COMPONENTS, CONTROL_PLANE, findComponent, KUBE_SYSTEM } from './kube-system';
import { nodeRoles } from './roles';
import { selectorRun } from './top';

import type { InteriorView, PanelTarget } from './types';

/**
 * What the detail panel shows for a selection (inventory §3), built from the snapshot. The server
 * builds the first view from the same function, so the hydrated panel matches its HTML.
 */

/** An outside link: the dashboard never navigates to another page of the site (ADR 0005). */
interface PanelLink {
  label: string;
  href: string;
}

/** A `kv` row (the concept's `dl`): a plain value, or outside links (GitHub, a repo and demo). */
export type PanelKv = { key: string; value: string } | { key: string; links: PanelLink[] };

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
      /** Roles in the content's order, then degrees, newest first (#401). A group with nothing in it is left out. */
      groups: {
        title: string;
        entries: { node: string; title: string; org: string; dates: string; cordoned: boolean }[];
      }[];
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
  | { kind: 'updates'; run: string; items: { date: string; title: string }[] }
  /** `get badges` (Stage 6, design §6.1): each badge, its hint, and the explored percent. */
  | {
      kind: 'badges';
      run: string;
      items: { name: string; unlocked: boolean; hint: string }[];
      explored: number;
    };

/** The object views: the eyebrow (`run`), a title, `kv` rows, and prose, in the concept's order. */
interface ObjectBase {
  run: string;
  title: string;
  kv: PanelKv[];
}

export type PanelView =
  | ListView
  /** `cluster-info`: who I am and the cluster's counts, shown while nothing is selected. */
  | (ObjectBase & { kind: 'about'; prose: string })
  | (ObjectBase & {
      kind: 'node';
      name: string;
      /** Roles and degrees, newest first; `range` ends in `now` while current. */
      entries: { title: string; range: string; summary: string | undefined; highlights: string[] }[];
      awards: { id: string; title: string; date: string }[];
      pods: PanelPod[];
    })
  | (ObjectBase & {
      kind: 'pod';
      name: string;
      prose: string;
      skills: { label: string; run: string }[];
      /** Step inside (#107): `exec` into a pod with a node; never a game clone (#249). */
      step: string | undefined;
    })
  | (ObjectBase & { kind: 'component' | 'certificate' | 'achievement'; name: string; prose: string })
  /** Inside a pod (#107): the interior chunk built it; the panel only renders it. */
  | (InteriorView & { kind: 'interior' });

/** `progress` is the visitor's badges and seen keys (Stage 6), for the `badges` view. */
export function panelView(
  snapshot: ClusterSnapshot,
  selection: PanelTarget | undefined,
  progress: Progress = { badges: [], seen: [] },
): PanelView | undefined {
  // Nothing selected is the about view (#143); the contact form has its own.
  if (selection === undefined) return aboutView(snapshot);
  if (selection.kind === 'skill') return skillView(snapshot, selection.name);
  if (selection.kind === 'interior') return { ...selection.view, kind: 'interior' };
  if (selection.kind === 'badges') return badgesView(snapshot, progress);
  const list = listView(snapshot, selection.kind);
  if (list) return list;
  switch (selection.kind) {
    case 'node':
      return nodeView(snapshot, selection.name);
    case 'pod':
      return podView(snapshot, selection.name);
    case 'component':
      return componentView(selection.name);
    case 'certificate':
      return certificateView(snapshot, selection.name);
    case 'achievement':
      return achievementView(snapshot, selection.name);
    default:
      return undefined;
  }
}

/** `github.com/roarceus`: a profile link as people read it. */
function shortUrl(href: string): string {
  return href.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
}

/** An outside link's text: where it goes when that's clear, else plain "Details". */
function linkLabel(href: string): string {
  try {
    return new URL(href).hostname === 'github.com' ? 'Source on GitHub' : 'Details';
  } catch {
    return 'Details';
  }
}

const linksRow = (links: PanelLink[]): PanelKv[] => (links.length > 0 ? [{ key: 'Links', links }] : []);

function aboutView({ build, profile, nodes, projects }: ClusterSnapshot): PanelView {
  const cordoned = nodes.filter((node) => node.cordoned).length;
  const { github, linkedin } = profile.links;
  return {
    kind: 'about',
    run: 'kubectl cluster-info',
    title: profile.name,
    prose: `${profile.tagline} ${profile.title}, ${profile.location}.`,
    kv: [
      { key: 'Status', value: profile.openToWork ? 'Open to work' : 'Not looking' },
      { key: 'Nodes', value: `${String(nodes.length - cordoned)} Ready, ${String(cordoned)} cordoned` },
      { key: 'Pods', value: counted(projects.length, 'project') },
      { key: 'GitHub', links: [{ label: shortUrl(github), href: github }] },
      { key: 'LinkedIn', links: [{ label: shortUrl(linkedin), href: linkedin }] },
      { key: 'Version', value: `v${build.version}` },
    ],
  };
}

/** The concept's `ym(start) - ym(end)`: both months, `now` while current. */
const span = (start: string, end: string) =>
  `${formatYearMonth(start)} - ${end === 'present' ? 'now' : formatYearMonth(end)}`;

function nodeView(snapshot: ClusterSnapshot, name: string): PanelView | undefined {
  // The lighthouse island (#309): its parts are the pods on it, and always run.
  if (name === CONTROL_PLANE) {
    return {
      kind: 'node',
      name,
      run: `kubectl describe node ${name}`,
      title: 'Control plane',
      kv: [
        { key: 'Labels', value: `role=${CONTROL_PLANE}` },
        { key: 'Pods', value: String(COMPONENTS.length) },
      ],
      entries: [],
      awards: [],
      pods: COMPONENTS.map(({ name: slug }) => ({ slug, phase: 'Running' as const })),
    };
  }
  const node = snapshot.nodes.find((n) => n.name === name);
  if (!node) return undefined;
  const entries = [
    ...snapshot.experience
      .filter((role) => role.node === name)
      .map((role) => ({ ...role, title: role.role })),
    ...snapshot.education
      .filter((school) => school.node === name)
      .map((school) => ({
        ...school,
        title: `${school.degree}, ${school.field}`,
        org: school.school,
        summary: undefined,
      })),
  ].sort((a, b) => (a.start < b.start ? 1 : a.start > b.start ? -1 : 0));
  const awards = snapshot.achievements
    .filter((award) => award.node === name)
    .map(({ id, title, date }) => ({ id, title, date: formatYearMonth(date) }));
  return {
    kind: 'node',
    name,
    run: `kubectl describe node ${name}`,
    title: entries[0]?.org ?? name,
    kv: [
      { key: 'Labels', value: `role=${nodeRoles(snapshot, node)}` },
      ...(node.cordoned ? [{ key: 'Taints', value: 'SchedulingDisabled (past era)' }] : []),
      { key: 'Pods', value: countOrNone(node.pods.length) },
      { key: 'Awards', value: countOrNone(awards.length) },
    ],
    entries: entries.map(({ title, start, end, summary, highlights }) => ({
      title,
      range: span(start, end),
      summary,
      highlights,
    })),
    awards,
    pods: node.pods.map(({ slug, phase }) => ({ slug, phase })),
  };
}

function podView(snapshot: ClusterSnapshot, slug: string): PanelView | undefined {
  const project = snapshot.projects.find((p) => p.slug === slug);
  if (!project) return undefined;
  const { start, end, phase } = project;
  const finished =
    phase === 'Running'
      ? 'still running'
      : end === undefined || end === 'present'
        ? undefined
        : formatYearMonth(end);
  const links = [
    project.repo === undefined ? undefined : { label: 'Source on GitHub', href: project.repo },
    project.demo === undefined ? undefined : { label: 'Demo', href: project.demo },
  ].filter((link) => link !== undefined);
  return {
    kind: 'pod',
    name: slug,
    run: `kubectl describe pod ${slug}`,
    title: project.name,
    prose: project.summary,
    kv: [
      { key: 'Node', value: project.node ?? '<none> (unscheduled)' },
      { key: 'Status', value: phase },
      ...(start === undefined
        ? []
        : [
            { key: 'Started', value: formatYearMonth(start) },
            ...(finished === undefined ? [] : [{ key: 'Finished', value: finished }]),
          ]),
      ...linksRow(links),
    ],
    skills: project.tech.map((tech) => ({ label: `skill=${tech.toLowerCase()}`, run: selectorRun(tech) })),
    step:
      project.node === undefined || project.cloneOf !== undefined
        ? undefined
        : `kubectl exec -it ${slug} -- sh`,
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
    kv: [
      { key: 'Namespace', value: KUBE_SYSTEM },
      { key: 'Status', value: 'Running' },
      { key: 'Node', value: 'control-plane' },
    ],
    prose: found.description,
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
    kv: [
      { key: 'Issuer', value: found.issuer },
      { key: 'Ready', value: found.status === 'in-progress' ? 'False (in progress)' : 'True' },
      { key: 'Status', value: found.status },
      ...linksRow(found.link === undefined ? [] : [{ label: 'Verify credential', href: found.link }]),
    ],
    prose:
      'Certificates sit on the control plane here. In a real cluster, cert-manager keeps them as Secrets.',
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
    kv: [
      { key: 'Org', value: found.org ?? '-' },
      { key: 'Date', value: formatYearMonth(found.date) },
      { key: 'Node', value: found.node ?? '-' },
      ...linksRow(found.link === undefined ? [] : [{ label: linkLabel(found.link), href: found.link }]),
    ],
    prose: found.summary,
  };
}

/**
 * The line an empty list view prints (design §3): what `get` prints for the same kind. The updates are
 * `get events`, which kubectl reads from the default namespace. Nothing for a list with rows.
 */
export function emptyListText(view: PanelView): string | undefined {
  switch (view.kind) {
    case 'experience':
      return view.groups.length === 0 ? noResources() : undefined;
    case 'projects':
    case 'skill':
      return view.pods.length === 0 ? noResources('projects') : undefined;
    case 'skills':
      return view.groups.length === 0 ? noResources() : undefined;
    case 'certificates':
    case 'achievements':
      return view.items.length === 0 ? noResources() : undefined;
    case 'updates':
      return view.items.length === 0 ? noResources('default') : undefined;
    default:
      return undefined;
  }
}

const pods = (projects: ClusterSnapshot['projects']): PanelPod[] =>
  projects.map(({ slug, phase }) => ({ slug, phase }));

function listView(snapshot: ClusterSnapshot, kind: PanelTarget['kind']): PanelView | undefined {
  switch (kind) {
    case 'experience': {
      const cordoned = new Set(snapshot.nodes.filter((node) => node.cordoned).map(({ name }) => name));
      const entry = (title: string, org: string, at: { node: string; start: string; end: string }) => ({
        node: at.node,
        title,
        org,
        dates: formatRange(at.start, at.end),
        cordoned: cordoned.has(at.node),
      });
      const groups = [
        { title: 'Experience', entries: snapshot.experience.map((role) => entry(role.role, role.org, role)) },
        {
          title: 'Education',
          entries: snapshot.education.map((one) => entry(`${one.degree}, ${one.field}`, one.school, one)),
        },
      ].filter(({ entries }) => entries.length > 0);
      return { kind, run: 'kubectl get nodes', groups };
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

function badgesView(snapshot: ClusterSnapshot, { badges, seen }: Progress): PanelView {
  return {
    kind: 'badges',
    run: 'kubectl get badges',
    items: BADGES.map(({ name, hint }) => ({ name, unlocked: badges.includes(name), hint })),
    explored: explored(new Set(seen), snapshot),
  };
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
    usedIn: counted(used.length, 'project'),
    pods: pods(used),
  };
}
