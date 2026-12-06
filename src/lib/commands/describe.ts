import { isEnabled } from '@/config/features';
import { formatYearMonth } from '@/lib/utils/dates';

import { error, exampleNode, notFound, splitTypeName, unknownType } from './format';
import { COMPONENTS, findComponent, KUBE_SYSTEM } from './kube-system';
import { nodeRoles } from './roles';

import type { Command, CommandResult, DataContext } from './types';

/**
 * `kubectl describe node|pod|certificate|achievement <name>` (SPEC §7, inventory §1): selects it in the
 * detail panel and prints the concept's one-liner; the panel shows the rest. `pod <component>` describes
 * the control plane, with or without `-n kube-system`.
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
};

function node(name: string, { snapshot }: DataContext): CommandResult {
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
    ['Pods', String(found.pods.length)],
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
  // The concept's hint, once `exec` exists (#106), for a pod `exec` can reach.
  if (!isEnabled('podInterior') || found.node === undefined) return result;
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
    }
  },
  complete: (args, ctx, namespace) => {
    if (args.length <= 1) return TYPE_NAMES;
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
      case undefined:
        return [];
    }
  },
};
