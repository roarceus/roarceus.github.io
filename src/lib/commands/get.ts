import { experienceRows } from '@/lib/content/cluster';
import type { ClusterSnapshot } from '@/lib/content/snapshot';
import type { ParsedCommand } from '@/lib/parser/parse';
import { kubectlAgeClamped, noResources } from '@/lib/utils/kubectl';
import { joinBase } from '@/lib/utils/url';

import { deployments, imageOf, NOT_READY } from './deployments';
import { error, newestFirst, notFound, unknownType, updateLine } from './format';
import { COMPONENTS, COMPONENT_STATUSES, CS_WARNING, KUBE_SYSTEM, NAMESPACES, PROJECTS } from './kube-system';
import { podObject, podObjectNames, podObjectWords } from './pod-objects';
import { nodeRoles } from './roles';

import type { Cell, Column, Command, CommandResult, DataContext, Line } from './types';

/** `kubectl get <resource>` (SPEC §7): tables, `-o wide|yaml|name`, and `get all`. */

interface Item {
  name: string;
  /** Other names `get <type> <name>` accepts (a component's short name). */
  aliases?: readonly string[];
  /** Lowercased skills, for `-l skill=<name>`. */
  skills?: readonly string[];
  row: Record<string, Cell>;
  wide?: Record<string, Cell>;
  /** The row with `-l`: the concept prints `NAME NODE STATUS` for a skill. */
  selected?: Record<string, Cell>;
  /** Printed instead of a table row by a resource with `lines` (events). */
  line?: Line;
  manifest: Record<string, unknown>;
}

interface Resource {
  /** The canonical name, used in suggestions and `get all`. */
  plural: string;
  aliases: readonly string[];
  /** YAML `kind` and the `-o name` prefix (lowercased). */
  kind: string;
  /** Its API group, which kubectl adds in `-o name` and NotFound (`deployment.apps/asktrace`). */
  group?: string;
  /** The namespaces it lives in (`get pods` needs `-n projects` or `-n kube-system`). */
  namespaces?: readonly string[];
  columns: Column[];
  wide?: Column[];
  /** The columns with `-l`. */
  selected?: Column[];
  /** Prints each item's `line` instead of a table. */
  lines?: true;
  /** kubectl's warning line, printed above the table. */
  warning?: string;
  items(ctx: DataContext, namespace?: string): Item[];
}

const col = (label: string): Column => ({ key: label.toLowerCase().replace(/ /g, '-'), label });
const cols = (...labels: string[]): Column[] => labels.map(col);
const describeLink = (type: string, name: string, scope = ''): Cell => ({
  text: name,
  run: `kubectl describe ${type} ${name}${scope}`,
});
const manifest = (kind: string, name: string, spec: Record<string, unknown>, extra = {}) => ({
  apiVersion: 'v1',
  kind,
  metadata: { name, ...extra },
  spec,
});

const CONTROL_PLANE = 'control-plane';

const nodes: Resource = {
  plural: 'nodes',
  aliases: ['nodes', 'node', 'no'],
  kind: 'Node',
  columns: cols('NAME', 'STATUS', 'ROLES', 'PODS'),
  items: ({ snapshot }) => [
    {
      name: CONTROL_PLANE,
      row: {
        name: { text: CONTROL_PLANE, run: `kubectl get pods -n ${KUBE_SYSTEM}` },
        status: 'Ready',
        roles: CONTROL_PLANE,
        pods: String(COMPONENTS.length),
      },
      manifest: manifest('Node', CONTROL_PLANE, { role: CONTROL_PLANE }),
    },
    ...snapshot.nodes.map((node) => ({
      name: node.name,
      row: {
        name: describeLink('node', node.name),
        status: node.cordoned ? 'Ready,SchedulingDisabled' : 'Ready',
        roles: nodeRoles(snapshot, node),
        pods: String(node.pods.length),
      },
      manifest: manifest('Node', node.name, { label: node.label, role: nodeRoles(snapshot, node) }),
    })),
  ],
};

const experience: Resource = {
  plural: 'experience',
  aliases: ['experience', 'experiences', 'exp'],
  kind: 'Role',
  columns: cols('NAME', 'ROLE', 'NODE', 'STATUS', 'AGE'),
  items: ({ snapshot, now }) => {
    const roles = snapshot.experience.map(({ name, ...data }) => ({ id: name, data }));
    return experienceRows(roles, snapshot.nodes, now).map((row) => ({
      name: row.name,
      row: { ...row, name: { text: row.name, run: `kubectl describe node ${row.node}` } },
      manifest: manifest('Role', row.name, roles.find((role) => role.id === row.name)?.data ?? {}),
    }));
  },
};

const PROJECT_COLUMNS = cols('NAME', 'READY', 'STATUS', 'NODE');
const SELECTED_COLUMNS = cols('NAME', 'NODE', 'STATUS');
const projectItems = ({ snapshot }: DataContext): Item[] =>
  snapshot.projects.map(({ slug, phase, node, tech, ...spec }) => ({
    name: slug,
    row: {
      name: describeLink('pod', slug),
      ready: NOT_READY.has(phase) ? '0/1' : '1/1',
      status: phase,
      node: node ?? '<none>',
    },
    selected: { name: describeLink('pod', slug), node: node ?? '<none>', status: phase },
    skills: tech.map((skill) => skill.toLowerCase()),
    wide: { tech: tech.join(',') },
    manifest: {
      ...manifest('Pod', slug, { nodeName: node, tech, ...spec }, { namespace: PROJECTS }),
      status: { phase },
    },
  }));

const componentItems = (): Item[] =>
  COMPONENTS.map(({ name, short, description }) => ({
    name,
    aliases: [short],
    row: {
      name: describeLink('pod', name, ` -n ${KUBE_SYSTEM}`),
      ready: '1/1',
      status: 'Running',
      node: CONTROL_PLANE,
    },
    selected: {
      name: describeLink('pod', name, ` -n ${KUBE_SYSTEM}`),
      node: CONTROL_PLANE,
      status: 'Running',
    },
    wide: { tech: '' },
    manifest: {
      ...manifest(
        'Pod',
        name,
        { description },
        { namespace: KUBE_SYSTEM, labels: { component: short, tier: 'control-plane' } },
      ),
      status: { phase: 'Running' },
    },
  }));

const pods: Resource = {
  plural: 'pods',
  aliases: ['pods', 'pod', 'po'],
  kind: 'Pod',
  namespaces: [PROJECTS, KUBE_SYSTEM],
  columns: PROJECT_COLUMNS,
  wide: cols('TECH'),
  selected: SELECTED_COLUMNS,
  items: (ctx, namespace) => (namespace === KUBE_SYSTEM ? componentItems() : projectItems(ctx)),
};

const projects: Resource = {
  plural: 'projects',
  aliases: ['projects', 'project'],
  kind: 'Pod',
  columns: PROJECT_COLUMNS,
  wide: cols('TECH'),
  selected: SELECTED_COLUMNS,
  items: projectItems,
};

const componentStatuses: Resource = {
  plural: 'componentstatuses',
  aliases: ['componentstatuses', 'componentstatus', 'cs'],
  kind: 'ComponentStatus',
  columns: cols('NAME', 'STATUS', 'MESSAGE', 'ERROR'),
  warning: CS_WARNING,
  items: () =>
    COMPONENT_STATUSES.map(({ name, message }) => ({
      name,
      row: { name, status: 'Healthy', message, error: '' },
      manifest: {
        apiVersion: 'v1',
        kind: 'ComponentStatus',
        metadata: { name },
        conditions: [{ type: 'Healthy', status: 'True', message }],
      },
    })),
};

const certificates: Resource = {
  plural: 'certificates',
  aliases: ['certificates', 'certificate', 'certs', 'cert', 'certifications'],
  kind: 'Certificate',
  columns: cols('NAME', 'READY', 'STATUS'),
  items: ({ snapshot }) =>
    snapshot.certifications.map(({ id, name, issuer, status, date, link }) => ({
      name: id,
      row: { name: describeLink('certificate', id), ready: status === 'issued' ? 'True' : 'False', status },
      manifest: manifest('Certificate', id, { title: name, issuer, status, date, link }),
    })),
};

const achievements: Resource = {
  plural: 'achievements',
  aliases: ['achievements', 'achievement', 'awards'],
  kind: 'Achievement',
  columns: cols('NAME', 'ORG', 'DATE'),
  items: ({ snapshot }) =>
    snapshot.achievements.map(({ id, title, org, date, ...spec }) => ({
      name: id,
      row: { name: describeLink('achievement', id), org: org ?? '<none>', date },
      manifest: manifest('Achievement', id, { title, org, date, ...spec }),
    })),
};

/**
 * When the cluster came up: the oldest node's first entry. Every namespace is as old as the cluster, so
 * they share one AGE, by the rule the other tables use (#260, design §9).
 */
const clusterStart = (snapshot: ClusterSnapshot): string | undefined =>
  [...snapshot.experience, ...snapshot.education].map((entry) => entry.start).sort()[0];

const namespaces: Resource = {
  plural: 'namespaces',
  aliases: ['namespaces', 'namespace', 'ns'],
  kind: 'Namespace',
  columns: cols('NAME', 'STATUS', 'AGE'),
  items: ({ snapshot, now }) => {
    const start = clusterStart(snapshot);
    const age = start === undefined ? '<unknown>' : kubectlAgeClamped(start, now);
    // Only the namespaces with pods link to them; the rest would print `No resources found`.
    const linked: readonly string[] = [KUBE_SYSTEM, PROJECTS];
    return NAMESPACES.map((name) => ({
      name,
      row: {
        name: linked.includes(name) ? { text: name, run: `kubectl get pods -n ${name}` } : name,
        status: 'Active',
        age,
      },
      manifest: {
        apiVersion: 'v1',
        kind: 'Namespace',
        metadata: { name, labels: { 'kubernetes.io/metadata.name': name } },
        spec: { finalizers: ['kubernetes'] },
        status: { phase: 'Active' },
      },
    }));
  },
};

const deploymentsResource: Resource = {
  plural: 'deployments',
  aliases: ['deployments', 'deployment', 'deploy'],
  kind: 'Deployment',
  group: 'apps',
  namespaces: [PROJECTS],
  columns: cols('NAME', 'READY', 'UP-TO-DATE', 'AVAILABLE', 'AGE'),
  items: ({ snapshot, now }) =>
    deployments(snapshot).map(({ project, replicas, ready }) => ({
      name: project.slug,
      row: {
        name: { text: project.slug, run: `kubectl describe deploy/${project.slug}` },
        ready: `${String(ready)}/${String(replicas)}`,
        'up-to-date': String(replicas),
        available: String(ready),
        age: project.start === undefined ? '<unknown>' : kubectlAgeClamped(project.start, now),
      },
      manifest: {
        apiVersion: 'apps/v1',
        kind: 'Deployment',
        metadata: { name: project.slug, namespace: PROJECTS },
        spec: {
          replicas,
          selector: { matchLabels: { app: project.slug } },
          template: {
            metadata: { labels: { app: project.slug } },
            spec: { containers: [{ name: project.slug, image: imageOf(project) }] },
          },
        },
        status: { replicas, readyReplicas: ready, availableReplicas: ready },
      },
    })),
};

/** Outside a pod, `get events` prints the updates, as `logs updates` does (the concept's). */
const events: Resource = {
  plural: 'events',
  aliases: ['events', 'event', 'ev'],
  kind: 'Event',
  columns: [],
  lines: true,
  items: ({ snapshot, base }) =>
    newestFirst(snapshot.updates).map((update) => ({
      name: update.slug,
      row: {},
      line: updateLine(update, base),
      manifest: manifest('Event', update.slug, {
        reason: 'Published',
        date: update.date,
        message: update.title,
      }),
    })),
};

const RESOURCES = [
  nodes,
  experience,
  pods,
  projects,
  componentStatuses,
  certificates,
  achievements,
  events,
  namespaces,
  deploymentsResource,
];
const NAMES = ['all', ...RESOURCES.map((resource) => resource.plural)];

const find = (word: string): Resource | undefined =>
  RESOURCES.find((resource) => resource.aliases.includes(word.toLowerCase()));

/** The plural a resource word names (`no` to `nodes`), for the panel's effects. */
export const resourceOf = (word: string): string | undefined => find(word)?.plural;

const FORMATS = ['name', 'wide', 'yaml'];

/** A flag given without its value (`-o` at the end of the line). */
const needsValue = (flag: string): CommandResult =>
  error(`error: flag needs an argument: '${flag}' in -${flag}`);

const FIRST = 3;

function all(ctx: DataContext): CommandResult {
  const sections: { title: string; run: string; entries: Line[] }[] = [
    {
      title: 'nodes',
      run: 'kubectl get nodes',
      entries: ctx.snapshot.nodes.map((node) => ({
        text: `  node/${node.name}`,
        run: `kubectl describe node ${node.name}`,
      })),
    },
    {
      title: 'pods -n projects',
      run: 'kubectl get pods -n projects',
      entries: ctx.snapshot.projects.map((p) => ({
        text: `  pod/${p.slug}`,
        run: `kubectl describe pod ${p.slug}`,
      })),
    },
    {
      title: 'experience',
      run: 'kubectl get experience',
      entries: ctx.snapshot.experience.map((role) => ({
        text: `  role/${role.name}`,
        run: `kubectl describe node ${role.node}`,
      })),
    },
    {
      title: 'certificates',
      run: 'kubectl get certificates',
      entries: ctx.snapshot.certifications.map((cert) => ({
        text: `  certificate/${cert.id}`,
        run: `kubectl describe certificate ${cert.id}`,
      })),
    },
    {
      title: 'achievements',
      run: 'kubectl get achievements',
      entries: ctx.snapshot.achievements.map((item) => ({
        text: `  achievement/${item.id}`,
        run: `kubectl describe achievement ${item.id}`,
      })),
    },
    {
      title: 'updates',
      run: 'kubectl logs updates',
      entries: ctx.snapshot.updates.map((update) => ({
        text: `  update/${update.slug}`,
        href: joinBase(ctx.base, `updates/${update.slug}/`),
      })),
    },
  ];
  const lines = sections.flatMap(({ title, run, entries }) => {
    const more = entries.length - FIRST;
    return [
      { text: `${title} (${String(entries.length)})`, run },
      ...entries.slice(0, FIRST),
      ...(more > 0 ? [{ text: `  ... ${String(more)} more`, run, tone: 'muted' as const }] : []),
    ];
  });
  return { kind: 'lines', lines };
}

async function run(cmd: ParsedCommand, ctx: DataContext): Promise<CommandResult> {
  const [type, name] = cmd.args;
  if (type === undefined)
    return error('error: you must specify the type of resource to get', 'kubectl get all');
  if (type.toLowerCase() === 'all') return all(ctx);
  const resource = find(type);
  if (!resource) return unknownType(type, NAMES, (match) => `kubectl get ${match}`);

  const { n: namespace, o: output, l: selector } = cmd.flags;
  if (namespace === true) return needsValue('n');
  if (output === true) return needsValue('o');
  if (selector === true) return needsValue('l');
  if (output !== undefined && !FORMATS.includes(output)) {
    return error(
      `error: unable to match a printer suitable for the output format "${output}", allowed formats are: ${FORMATS.join(',')}`,
    );
  }
  // A namespaced resource defaults to its first namespace (plain `get pods` lists the projects).
  const ns = resource.namespaces === undefined ? undefined : (namespace ?? resource.namespaces[0]);
  const nothingFound: CommandResult = {
    kind: 'lines',
    lines: [
      {
        text: noResources(ns),
        tone: 'warn',
      },
    ],
  };
  if (ns !== undefined && !resource.namespaces?.includes(ns)) return nothingFound;

  let items = resource.items(ctx, ns);
  if (name !== undefined) {
    const names = items.map((item) => item.name);
    const scope = namespace === undefined ? '' : ` -n ${namespace}`;
    const lower = name.toLowerCase();
    // Components match in any case, by static pod or short name (as `describe` does).
    items = items.filter(
      (item) =>
        item.name === name || (item.aliases !== undefined && [item.name, ...item.aliases].includes(lower)),
    );
    if (items.length === 0) {
      return notFound(
        resource.group === undefined ? resource.plural : `${resource.plural}.${resource.group}`,
        name,
        names,
        (match) => `kubectl get ${resource.plural} ${match}${scope}`,
      );
    }
  }
  let filter: { skill: string } | undefined;
  if (selector !== undefined) {
    const eq = selector.indexOf('=');
    const key = eq === -1 ? selector : selector.slice(0, eq);
    const skill = eq === -1 ? '' : selector.slice(eq + 1).toLowerCase();
    items = key === 'skill' ? items.filter((item) => item.skills?.includes(skill)) : [];
    if (items.length === 0) return nothingFound;
    filter = { skill };
  }

  if (output === 'yaml') {
    const { toYaml } = await import('./yaml');
    return {
      kind: 'yaml',
      text: toYaml({ apiVersion: 'v1', kind: 'List', items: items.map((item) => item.manifest) }),
    };
  }
  const kind = resource.kind.toLowerCase();
  const prefix = resource.group === undefined ? kind : `${kind}.${resource.group}`;
  if (output === 'name')
    return { kind: 'lines', lines: items.map((item) => ({ text: `${prefix}/${item.name}` })) };

  if (resource.lines) return { kind: 'lines', lines: items.flatMap((item) => item.line ?? []) };

  if (filter !== undefined && resource.selected !== undefined) {
    return {
      kind: 'table',
      caption: cmd.raw,
      columns: resource.selected,
      rows: items.map((item) => item.selected ?? item.row),
      filter,
    };
  }
  const wide = output === 'wide' && resource.wide !== undefined;
  return {
    kind: 'table',
    caption: cmd.raw,
    columns: wide ? [...resource.columns, ...(resource.wide ?? [])] : resource.columns,
    rows: items.map((item) => (wide ? { ...item.row, ...item.wide } : item.row)),
    ...(resource.warning === undefined ? {} : { warning: resource.warning }),
    ...(filter === undefined ? {} : { filter }),
  };
}

/** Every skill a project used, for `-l skill=` completion. */
export const skillNames = (ctx: DataContext): string[] =>
  [...new Set(ctx.snapshot.projects.flatMap((project) => project.tech))].sort();

export const get: Command = {
  verb: 'get',
  readOnly: true,
  needsData: true,
  run,
  complete: (args, ctx, namespace) => {
    // What lives in a pod completes too (#275); the interior chunk answers it.
    if (args.length <= 1) return [...NAMES, ...podObjectWords(ctx, true)];
    const object = podObject(args[0] ?? '');
    if (object) return args.length === 2 ? podObjectNames(object, ctx) : [];
    const resource = find(args[0] ?? '');
    if (args.length !== 2 || !resource || !ctx.snapshot) return [];
    return resource
      .items({ ...ctx, snapshot: ctx.snapshot }, namespace ?? resource.namespaces?.[0])
      .flatMap((item) => [...(item.aliases ?? []), item.name]);
  },
};
