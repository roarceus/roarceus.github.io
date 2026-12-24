import { formatYearMonth } from '@/lib/utils/dates';

import { BOOTH_SERVICE } from './booth';
import { deployments, imageOf } from './deployments';
import { countOrNone, error, exampleNode, notFound, splitTypeName, unknownType } from './format';
import { COMPONENTS, CONTROL_PLANE, findComponent, KUBE_SYSTEM, NAMESPACES, PROJECTS } from './kube-system';
import { podObject, podObjectNames, podObjectWords } from './pod-objects';
import { nodeRoles } from './roles';

import type { Command, CommandResult, DataContext } from './types';

/**
 * `kubectl describe node|pod|certificate|achievement <name>` (SPEC §7, inventory §1): selects it in the
 * detail panel and prints the concept's one-liner; the panel shows the rest. `pod <component>` describes
 * the control plane, with or without `-n kube-system`. `namespace` and `deployment` print kubectl's
 * fields in full (#260, #261), as design §9 pins them.
 */

/** The concept's one-line describe: `Name: x   Field: y`. */
const oneLine = (
  target: Extract<CommandResult, { kind: 'detail' }>['target'],
  fields: readonly (readonly [string, string])[],
) =>
  ({
    kind: 'detail',
    target,
    lines: [{ text: fields.map(([label, value]) => `${label}: ${value}`).join('   ') }],
  }) satisfies CommandResult;

const TYPES = {
  node: ['node', 'nodes', 'no'],
  pod: ['pod', 'pods', 'po'],
  certificate: ['certificate', 'certificates', 'cert', 'certs'],
  achievement: ['achievement', 'achievements'],
  namespace: ['namespace', 'namespaces', 'ns'],
  deployment: ['deployment', 'deployments', 'deploy'],
} as const;
type Type = keyof typeof TYPES;
const TYPE_NAMES = Object.keys(TYPES) as Type[];
const typeOf = (word: string): Type | undefined =>
  TYPE_NAMES.find((type) => (TYPES[type] as readonly string[]).includes(word.toLowerCase()));
const LIST: Record<Type, string> = {
  node: 'kubectl get nodes',
  pod: 'kubectl get pods',
  certificate: 'kubectl get certificates',
  achievement: 'kubectl get achievements',
  namespace: 'kubectl get namespaces',
  deployment: 'kubectl get deployments',
};

/** kubectl's `Label:  value` rows, values lined up at `width`. */
const fields = (width: number, rows: readonly (readonly [string, string])[]) =>
  rows.map(([label, value]) => ({ text: `${`${label}:`.padEnd(width)}${value}` }));

function node(name: string, { snapshot }: DataContext): CommandResult {
  // The lighthouse island: the control plane runs the components as static pods (#309).
  if (name === CONTROL_PLANE) {
    return oneLine({ kind: 'node', name }, [
      ['Name', name],
      ['Labels', `role=${CONTROL_PLANE}`],
      ['Pods', String(COMPONENTS.length)],
    ]);
  }
  const found = snapshot.nodes.find((candidate) => candidate.name === name);
  if (!found) {
    return notFound(
      'nodes',
      name,
      snapshot.nodes.map((candidate) => candidate.name),
      (m) => `kubectl describe node ${m}`,
    );
  }
  return oneLine({ kind: 'node', name }, [
    ['Name', name],
    ['Labels', `role=${nodeRoles(snapshot, found)}`],
    ['Pods', countOrNone(found.pods.length)],
    ...(found.cordoned ? [['Taints', 'SchedulingDisabled'] as const] : []),
  ]);
}

const componentNames = COMPONENTS.flatMap(({ short, name }) => [short, name]);

function component(name: string): CommandResult {
  const found = findComponent(name);
  if (!found) {
    return notFound(
      'pods',
      name,
      componentNames,
      (m) => `kubectl describe pod ${findComponent(m)?.name ?? m} -n ${KUBE_SYSTEM}`,
    );
  }
  return oneLine({ kind: 'component', name: found.name }, [
    ['Name', found.name],
    ['Namespace', KUBE_SYSTEM],
    ['Status', 'Running'],
  ]);
}

function pod(slug: string, ctx: DataContext, namespace: string | undefined): CommandResult {
  if (namespace === KUBE_SYSTEM) return component(slug);
  const found = ctx.snapshot.projects.find((project) => project.slug === slug);
  // The concept describes a component without `-n kube-system`; a project of the same name wins.
  if (!found && findComponent(slug)) return component(slug);
  if (!found) {
    return notFound(
      'pods',
      slug,
      ctx.snapshot.projects.map((project) => project.slug),
      (m) => `kubectl describe pod ${m}`,
    );
  }
  const result = oneLine({ kind: 'pod', name: slug }, [
    ['Name', slug],
    ['Node', found.node ?? '<none>'],
    ['Status', found.phase],
  ]);
  // The concept's hint (#106), for a pod `exec` can reach.
  if (found.node === undefined) return result;
  const hint = { text: `hint: kubectl exec -it ${slug} -- sh to step inside`, tone: 'warn' as const };
  return { ...result, lines: [...result.lines, hint] };
}

function certificate(id: string, { snapshot }: DataContext): CommandResult {
  const found = snapshot.certifications.find((cert) => cert.id === id);
  if (!found) {
    return notFound(
      'certificates',
      id,
      snapshot.certifications.map((cert) => cert.id),
      (m) => `kubectl describe certificate ${m}`,
    );
  }
  return oneLine({ kind: 'certificate', name: id }, [
    ['Name', id],
    ['Issuer', found.issuer],
    ['Status', found.status],
  ]);
}

function achievement(id: string, { snapshot }: DataContext): CommandResult {
  const found = snapshot.achievements.find((item) => item.id === id);
  if (!found) {
    return notFound(
      'achievements',
      id,
      snapshot.achievements.map((item) => item.id),
      (m) => `kubectl describe achievement ${m}`,
    );
  }
  const text = [found.title, ...(found.org === undefined ? [] : [found.org]), formatYearMonth(found.date)];
  return { kind: 'detail', target: { kind: 'achievement', name: id }, lines: [{ text: text.join(', ') }] };
}

/** `describe namespace <name>`: kubectl's fields, quota and LimitRange lines included (design §9). */
function namespaceDetail(name: string): CommandResult {
  if (!(NAMESPACES as readonly string[]).includes(name)) {
    return notFound('namespaces', name, NAMESPACES, (m) => `kubectl describe namespace ${m}`);
  }
  return {
    kind: 'lines',
    lines: [
      ...fields(14, [
        ['Name', name],
        ['Labels', `kubernetes.io/metadata.name=${name}`],
        ['Annotations', '<none>'],
        ['Status', 'Active'],
      ]),
      { text: '' },
      { text: 'No resource quota.' },
      { text: '' },
      { text: 'No LimitRange resource.' },
    ],
  };
}

/** `describe deploy/<slug>`: the replicas, the selector, and the pod template's image; selects the pod. */
function deployment(slug: string, { snapshot }: DataContext): CommandResult {
  const all = deployments(snapshot);
  const found = all.find(({ project }) => project.slug === slug);
  if (!found) {
    return notFound(
      'deployments.apps',
      slug,
      all.map(({ project }) => project.slug),
      (m) => `kubectl describe deploy/${m}`,
    );
  }
  const { replicas, ready } = found;
  const counts = [
    `${String(replicas)} desired`,
    `${String(replicas)} updated`,
    `${String(replicas)} total`,
    `${String(ready)} available`,
    `${String(replicas - ready)} unavailable`,
  ];
  return {
    kind: 'detail',
    target: { kind: 'pod', name: slug },
    lines: [
      ...fields(24, [
        ['Name', slug],
        ['Namespace', PROJECTS],
        ['Selector', `app=${slug}`],
        ['Replicas', counts.join(' | ')],
      ]),
      { text: 'Pod Template:' },
      { text: `  Labels:  app=${slug}` },
      { text: '  Containers:' },
      { text: `   ${slug}:` },
      { text: `    Image:  ${imageOf(found.project)}` },
    ],
  };
}

export const describe: Command = {
  verb: 'describe',
  readOnly: true,
  needsData: true,
  run: (cmd, ctx) => {
    const [type, name] = splitTypeName(cmd.args);
    if (type === undefined) {
      const example = exampleNode(ctx.snapshot);
      return error(
        'error: you must specify the type of resource to describe',
        example === undefined ? undefined : `kubectl describe node ${example}`,
      );
    }
    const kind = typeOf(type);
    if (kind === undefined) {
      return unknownType(
        type,
        TYPE_NAMES,
        (m) => `kubectl describe ${m}${name === undefined ? '' : ` ${name}`}`,
      );
    }
    if (name === undefined || name === '') return error('error: resource name may not be empty', LIST[kind]);
    const namespace = typeof cmd.flags.n === 'string' ? cmd.flags.n : undefined;
    switch (kind) {
      case 'node':
        return node(name, ctx);
      case 'pod':
        return pod(name, ctx, namespace);
      case 'certificate':
        return certificate(name, ctx);
      case 'achievement':
        return achievement(name, ctx);
      case 'namespace':
        return namespaceDetail(name);
      case 'deployment':
        return deployment(name, ctx);
    }
  },
  complete: (args, ctx, namespace) => {
    if (args.length <= 1) return [...TYPE_NAMES, ...podObjectWords(false)];
    const object = podObject(args[0] ?? '');
    if (object) {
      if (args.length !== 2) return [];
      const names = podObjectNames(object, ctx);
      return object.plural === 'services' && ctx.pod === undefined ? [...names, BOOTH_SERVICE] : names;
    }
    if (args.length > 2 || !ctx.snapshot) return [];
    switch (typeOf(args[0] ?? '')) {
      case 'node':
        return ctx.snapshot.nodes.map((candidate) => candidate.name);
      case 'pod':
        return namespace === KUBE_SYSTEM
          ? componentNames
          : ctx.snapshot.projects.map((project) => project.slug);
      case 'certificate':
        return ctx.snapshot.certifications.map((cert) => cert.id);
      case 'achievement':
        return ctx.snapshot.achievements.map((item) => item.id);
      case 'namespace':
        return [...NAMESPACES];
      case 'deployment':
        return deployments(ctx.snapshot).map(({ project }) => project.slug);
      case undefined:
        return [];
    }
  },
};
