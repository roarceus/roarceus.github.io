import { parse, type ParsedCommand } from '@/lib/parser/parse';
import { formatYearMonth } from '@/lib/utils/dates';
import { kubectlAgeClamped, toKubeName } from '@/lib/utils/kubectl';
import { joinBase } from '@/lib/utils/url';

import { BOOTH_NODE, BOOTH_SERVICE } from './booth';
import { imageOf } from './deployments';
import { error, notFound, splitTypeName } from './format';
import { enterable, podObject } from './pod-objects';
import { selectorRun } from './top';
import { toYaml } from './yaml';

import type { CommandResult, DataContext, InteriorBlock, InteriorView, Line } from './types';

/**
 * Inside a pod (inventory §5, #106): `exec`, `exit`, `decode`, and the pod's ConfigMap, Secret, Service,
 * and Events. A lazy chunk, so the terminal island stays in its budget: the registry's `exec`, `exit`,
 * and `decode` load it when they run, and `execute` asks its `first` before anything else for pipes,
 * `--for`, and every command inside a pod. Results carry `pod`, the pod the terminal is in afterwards.
 */

type Project = DataContext['snapshot']['projects'][number];

const find = (ctx: DataContext, slug: string | undefined): Project | undefined =>
  ctx.snapshot.projects.find((project) => project.slug === slug);

/** A result that keeps the terminal where it was (an error inside a pod doesn't leave it). */
const stay = (result: CommandResult, ctx: DataContext): CommandResult =>
  ctx.pod === undefined ? result : { ...result, pod: ctx.pod };

const lines = (pod: string, ...items: Line[]): CommandResult => ({ kind: 'lines', lines: items, pod });

/** `lines` that open an interior view. */
const withView = (shown: InteriorView, pod: string, ...items: Line[]): CommandResult => ({
  ...lines(pod, ...items),
  view: shown,
});

const unknown = (cmd: ParsedCommand): CommandResult =>
  error(`error: unknown command "${[cmd.verb, ...cmd.args].join(' ')}"`, 'kubectl help');

const execLine = (slug: string) => `kubectl exec -it ${slug} -- sh`;

/* The panel views inside a pod (#107, inventory §5): the island renders them as they come. */

const view = (
  part: InteriorView['part'],
  { slug }: Project,
  run: string,
  title: string,
  blocks: InteriorBlock[],
): InteriorView => ({ part, pod: slug, run: `kubectl ${run}`, title, blocks });

const chunks = <T>(items: T[], size: number): T[][] =>
  Array.from({ length: Math.ceil(items.length / size) }, (_, index) =>
    items.slice(index * size, (index + 1) * size),
  );

function containerView(project: Project): InteriorView {
  const { slug, phase } = project;
  return view('container', project, `describe pod/${slug}  container main`, project.name, [
    {
      kind: 'kv',
      rows: [
        { key: 'Image', value: imageOf(project) },
        { key: 'State', value: phase },
        { key: 'Purpose', value: project.summary },
      ],
    },
    {
      kind: 'prose',
      text: 'Attached to this pod: a ConfigMap (the stack), a Secret (the story behind it), a Service (where to see it) and its Events. Click them in the scene.',
    },
    {
      kind: 'runs',
      items: [
        { label: 'ConfigMap', run: `kubectl get configmap ${slug}-config -o yaml` },
        { label: 'Secret', run: `kubectl get secret ${slug}-story -o yaml` },
        { label: 'Service', run: `kubectl describe svc ${slug}` },
        { label: 'Events', run: `kubectl get events --for pod/${slug}` },
      ],
    },
  ]);
}

/** The command as typed, after `kubectl `: what opened a view, which its eyebrow names (#259). */
const typed = (cmd: ParsedCommand): string => cmd.raw.replace(/^(kubectl|k)\s+/i, '');

const configmapView = (project: Project, run: string): InteriorView =>
  view('configmap', project, run, 'ConfigMap: the stack', [
    {
      kind: 'yaml',
      text: `apiVersion: v1\nkind: ConfigMap\nmetadata:\n  name: ${project.slug}-config\ndata:`,
    },
    ...chunks(project.tech, 6).map((group): InteriorBlock => ({
      kind: 'yaml',
      text: group.map((tech) => `  ${toKubeName(tech)}: "true"`).join('\n'),
    })),
    { kind: 'eyebrow', text: 'click a key to find it across the cluster' },
    {
      kind: 'runs',
      chips: true,
      // They light the skill across the cluster, so they leave the pod (#259).
      leave: true,
      items: project.tech.map((tech) => ({ label: `skill=${tech.toLowerCase()}`, run: selectorRun(tech) })),
    },
  ]);

const secretView = (project: Project, run: string): InteriorView =>
  view('secret', project, run, 'Secret: the story', [
    {
      kind: 'yaml',
      text: `apiVersion: v1\nkind: Secret\ntype: Opaque\ndata:\n  story: ${base64(project.story.join('\n')).slice(0, 96)}...`,
    },
    {
      kind: 'runs',
      primary: true,
      items: [{ label: 'Decode (base64 -d)', run: `kubectl decode ${project.slug}` }],
    },
  ]);

const decodedView = (project: Project): InteriorView =>
  view(
    'decoded',
    project,
    `get secret ${project.slug}-story | base64 -d`,
    project.name,
    project.story.map((text) => ({ kind: 'prose', text, rule: true })),
  );

function serviceView(project: Project, run: string): InteriorView {
  const ports = (['repo', 'demo'] as const).flatMap((name) => {
    const href = project[name];
    return href === undefined ? [] : [{ kind: 'port' as const, name, href }];
  });
  return view('service', project, run, 'Service: endpoints', [
    {
      kind: 'kv',
      rows: [
        { key: 'Type', value: ports.length > 0 ? 'LoadBalancer' : 'ClusterIP' },
        { key: 'Selector', value: `app=${project.slug}` },
      ],
    },
    ...(ports.length > 0
      ? ports
      : [{ kind: 'prose' as const, text: 'ClusterIP only: no public endpoints for this one.' }]),
  ]);
}

/** What a crashing pod's events end with (#362), as kubectl prints it, without the pod's id. */
const BACK_OFF = 'Back-off restarting failed container main';

/** The last day of a `YYYY-MM` month. */
const monthEnd = (month: string): string =>
  new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0)).toISOString().slice(0, 10);

/**
 * A pod's posts and its finish (the one with no `post`), oldest first. An end is only a month, so it
 * counts from the month's last day: a post from that month comes before it. An unknown end goes last.
 */
function milestones({ slug, end, phase }: Project, ctx: DataContext): { date?: string; post?: string }[] {
  const posts = ctx.snapshot.updates
    .filter((update) => update.project === slug)
    .map(({ date, title }) => ({ date, post: title }));
  const finish = phase === 'Completed' ? [end === undefined ? {} : { date: monthEnd(end) }] : [];
  const key = ({ date }: { date?: string }) => date ?? '9999';
  return [...posts, ...finish].sort((a, b) => key(a).localeCompare(key(b)));
}

function eventsView(project: Project, ctx: DataContext): InteriorView {
  const { slug, start, node, phase } = project;
  const event = (
    when: string,
    reason: string,
    message: string,
    type: 'Normal' | 'Warning' = 'Normal',
  ): InteriorBlock => ({
    kind: 'event',
    when,
    type,
    reason,
    message,
  });
  const month = (date: string | undefined) =>
    date === undefined ? '<unknown>' : formatYearMonth(date.slice(0, 7));
  return view('events', project, `get events --for pod/${slug}`, 'Events', [
    event(month(start), 'Scheduled', `assigned to ${node ?? 'no node'}`),
    ...milestones(project, ctx).map(({ date, post }) =>
      post === undefined
        ? event(month(date), 'Completed', 'project finished')
        : event(month(date), 'Updated', post),
    ),
    ...(phase === 'Running' ? [event('now', 'Started', 'still running')] : []),
    ...(phase === 'CrashLoopBackOff' ? [event('now', 'BackOff', BACK_OFF, 'Warning')] : []),
  ]);
}

/** `exec -it <pod> -- sh`: the pod comes from `-it` (the parser gives it the next word) or the words. */
export function exec(cmd: ParsedCommand, ctx: DataContext): CommandResult {
  const { it, ti, t, i } = cmd.flags;
  const end = cmd.args.indexOf('--');
  const words = [it, ti, t, i, ...(end === -1 ? cmd.args : cmd.args.slice(0, end))];
  const slug = words.find((word): word is string => typeof word === 'string' && word !== '--');
  const scheduled = ctx.snapshot.projects.filter((project) => project.node !== undefined);
  const example = scheduled[0]?.slug;
  if (slug === undefined) {
    return stay(
      error(
        'error: POD_NAME and COMMAND are required arguments for the exec command',
        example === undefined ? undefined : execLine(example),
      ),
      ctx,
    );
  }
  const name = slug.replace(/^pods?\//i, '');
  const project = find(ctx, name);
  if (!project) {
    return stay(
      notFound(
        'pods',
        name,
        scheduled.map((candidate) => candidate.slug),
        execLine,
      ),
      ctx,
    );
  }
  // The apiserver's answer, which kubectl prints: an unscheduled project, or a replica waiting for room.
  if (project.node === undefined) {
    return stay(error(`Error from server (BadRequest): pod ${name} does not have a host assigned`), ctx);
  }
  if (project.cloneOf !== undefined) {
    return stay(error('error: replicas share the same insides, step into the original pod'), ctx);
  }
  return withView(
    containerView(project),
    name,
    { text: `Defaulted container "main" in pod "${name}"`, tone: 'muted' },
    {
      text: 'you are inside the pod. Click its ConfigMap, Secret, Service, or Events. Esc or "exit" to leave.',
      tone: 'ok',
    },
  );
}

/** `exit`: leaves the pod; outside one it is an unknown command, as in the concept. */
export const exit = (cmd: ParsedCommand, ctx: DataContext): CommandResult =>
  ctx.pod === undefined
    ? unknown(cmd)
    : { kind: 'lines', lines: [{ text: 'exit' }], left: ctx.pod, leave: true };

/** The story as base64, the way a Secret holds it (UTF-8 bytes first). */
const base64 = (text: string): string =>
  btoa(Array.from(new TextEncoder().encode(text), (byte) => String.fromCharCode(byte)).join(''));

/**
 * `decode <slug>` (the Secret view's button) and the pipeline `piped` turns into it: the story, after
 * the note that base64 hides nothing.
 */
export function decode(cmd: ParsedCommand, ctx: DataContext): CommandResult {
  const piped = cmd.raw.includes('|');
  if (ctx.pod === undefined && !piped) return unknown(cmd);
  const [arg = ctx.pod ?? ''] = cmd.args;
  const secret = piped ? arg : `${arg}-story`;
  const project = find(ctx, ctx.pod);
  if (!project || secret !== `${project.slug}-story`) {
    return stay(error(`Error from server (NotFound): secrets "${secret}" not found`), ctx);
  }
  return {
    ...withView(
      decodedView(project),
      project.slug,
      { text: 'note: base64 is an encoding, not encryption. Anyone can decode it.', tone: 'warn' },
      ...project.story.map((text) => ({ text })),
      { text: 'decoded the story behind this project', tone: 'ok' },
    ),
    echo: `kubectl get secret ${secret} -o jsonpath='{.data.story}' | base64 -d`,
  };
}

/**
 * The terminal runs no shell, so it takes one pipeline only, the one that decodes a pod's Secret
 * (design doc stage-4 §8), which runs as `decode`; any other pipe is an error.
 */
const pipeError = (pod = '<name>') =>
  `error: the only pipe here is kubectl get secret ${pod}${pod === '<name>' ? '' : '-story'} -o jsonpath='{.data.story}' | base64 -d`;

/** The line split on its unquoted `|`s (a quoted one is text, as in `-l 'skill=a|b'`). */
function pipeParts(raw: string): string[] {
  const parts: string[] = [];
  let part = '';
  let quote: string | undefined;
  for (const char of raw) {
    if (quote === undefined && char === '|') {
      parts.push(part);
      part = '';
    } else part += char;
    if (char === quote) quote = undefined;
    else if (quote === undefined && (char === '"' || char === "'")) quote = char;
  }
  return [...parts, part];
}

/** The Secret's name when the halves are `get secret <name> -o jsonpath='{.data.story}'` and `base64 -d`. */
function decodedSecret(left: string, right: string): string | undefined {
  const parsed = parse(left);
  const words = right.trim().split(/\s+/);
  const decodes = words.length === 2 && words[0] === 'base64' && ['-d', '--decode'].includes(words[1] ?? '');
  if (!parsed.ok || !decodes) return undefined;
  const { verb, args, flags } = parsed.command;
  const story = Object.keys(flags).length === 1 && flags.o === 'jsonpath={.data.story}';
  if (verb !== 'get' || !story) return undefined;
  const [kind = '', name, ...more] = args;
  if (more.length > 0) return undefined;
  const slash = /^secrets?\/(.+)$/i.exec(kind);
  if (slash && name === undefined) return slash[1];
  return /^secrets?$/i.test(kind) && name !== undefined ? name : undefined;
}

/**
 * A line with an unquoted `|`: the decode pipeline runs as `decode <secret>`, any other pipe is an
 * error. Undefined when every `|` was quoted, for the command to run as usual.
 */
function piped(cmd: ParsedCommand, ctx: DataContext): CommandResult | undefined {
  const parts = pipeParts(cmd.raw);
  if (parts.length === 1) return undefined;
  const [left = '', right = ''] = parts;
  const secret = parts.length === 2 ? decodedSecret(left, right) : undefined;
  if (secret === undefined) return stay(error(pipeError(ctx.pod)), ctx);
  return decode({ ...cmd, verb: 'decode', args: [secret], flags: {} }, ctx);
}

const KIND = {
  configmap: /^(configmaps?|cm)$/i,
  secret: /^secrets?$/i,
  service: /^(services?|svc)$/i,
  events: /^(events?|ev)$/i,
  pod: /^(pods?|po)$/i,
};

/** `get events --for pod/<slug>`: the pod's life as kubectl lists events, oldest first. */
function events(target: string, cmd: ParsedCommand, ctx: DataContext): CommandResult {
  // Only pods keep events here; kubectl finds none for anything else.
  if (target.includes('/') && !/^pods?\//i.test(target)) {
    return stay(
      { kind: 'lines', lines: [{ text: 'No resources found in projects namespace.', tone: 'warn' }] },
      ctx,
    );
  }
  const slug = target.replace(/^pods?\//i, '');
  const project = find(ctx, slug);
  if (!project) {
    return stay(
      notFound(
        'pods',
        slug,
        ctx.snapshot.projects.map((candidate) => candidate.slug),
        (match) => `kubectl get events --for pod/${match}`,
      ),
      ctx,
    );
  }
  const row = (date: string | undefined, type: string, reason: string, message: string) => ({
    seen: date === undefined ? '<unknown>' : kubectlAgeClamped(date, ctx.now),
    type,
    reason,
    object: `pod/${slug}`,
    message,
  });
  const { node, start, phase } = project;
  const rows = [
    node === undefined
      ? row(
          start,
          'Warning',
          'FailedScheduling',
          `0/${String(ctx.snapshot.nodes.length)} nodes are available: no node matches this pod`,
        )
      : row(start, 'Normal', 'Scheduled', `Successfully assigned projects/${slug} to ${node}`),
    ...(phase === 'Running' ? [row(start, 'Normal', 'Started', 'Started container main')] : []),
    ...milestones(project, ctx).map(({ date, post }) =>
      post === undefined
        ? row(date, 'Normal', 'Completed', 'Container main completed')
        : row(date, 'Normal', 'Updated', post),
    ),
    ...(phase === 'CrashLoopBackOff'
      ? [{ ...row(undefined, 'Warning', 'BackOff', BACK_OFF), seen: '0s' }]
      : []),
  ];
  const table = stay(
    {
      kind: 'table',
      caption: cmd.raw,
      columns: [
        { key: 'seen', label: 'LAST SEEN' },
        { key: 'type', label: 'TYPE' },
        { key: 'reason', label: 'REASON' },
        { key: 'object', label: 'OBJECT' },
        { key: 'message', label: 'MESSAGE' },
      ],
      rows,
    },
    ctx,
  );
  return slug === ctx.pod ? { ...table, view: eventsView(project, ctx) } : table;
}

/** My booth's Service (#344): each thing I hand out there is a port, with a link to it as its endpoint. */
function booth({ snapshot, base }: DataContext): CommandResult {
  const { links, resume } = snapshot.profile;
  const row = (label: string, value: string): string => `${`${label}:`.padEnd(13)}${value}`;
  const port = (name: string, endpoint: string, link: Pick<Line, 'run' | 'href'>): Line[] => [
    { text: row('Port', `${name}  443/TCP`) },
    { text: row('Endpoints', endpoint), ...link },
  ];
  const outside = (href: string) => [href.replace(/^https?:\/\/(www\.)?/, ''), { href }] as const;
  const contact = 'kubectl apply -f contact.yaml';
  return {
    kind: 'lines',
    booth: true,
    lines: [
      { text: row('Name', BOOTH_SERVICE) },
      { text: row('Namespace', 'default') },
      { text: row('Labels', `node=${BOOTH_NODE}`) },
      { text: row('Type', 'LoadBalancer') },
      ...port('contact', contact, { run: contact }),
      ...port('resume', resume, { href: joinBase(base, resume) }),
      ...port('github', ...outside(links.github)),
      ...port('linkedin', ...outside(links.linkedin)),
    ],
  };
}

/**
 * A pod's ConfigMap, Secret, or Service asked for outside any pod (#275): kubectl's NotFound (or No
 * resources found, with no name), then a hint to step inside the pod it belongs to, or the first one.
 */
function outside(type: string, name: string | undefined, ctx: DataContext): CommandResult | undefined {
  const object = podObject(type);
  if (!object) return undefined;
  const pods = enterable(ctx);
  const pod = pods.find((slug) => `${slug}${object.suffix}` === name) ?? pods[0];
  const exec = `kubectl exec -it ${pod ?? ''} -- sh`;
  return {
    kind: 'lines',
    lines: [
      name === undefined
        ? { text: 'No resources found in projects namespace.', tone: 'warn' }
        : { text: `Error from server (NotFound): ${object.plural} "${name}" not found`, tone: 'error' },
      // A link, so phones (no command input) can step inside too.
      ...(pod === undefined
        ? []
        : [{ text: `hint: ${exec}`, tone: 'warn' as const, parts: ['hint: ', { text: exec, run: exec }] }]),
    ],
  };
}

/**
 * `get` and `describe` of what lives in the pod (and `get events --for` anywhere); undefined for
 * anything else, which the registry answers as before.
 */
function inside(cmd: ParsedCommand, ctx: DataContext): CommandResult | undefined {
  const [type = '', name] = splitTypeName(cmd.args);
  const target = cmd.flags.for;
  if (cmd.verb === 'get' && KIND.events.test(type) && target !== undefined) {
    if (target === true) return stay(error("error: flag needs an argument: 'for' in --for"), ctx);
    return events(target, cmd, ctx);
  }
  const project = find(ctx, ctx.pod);
  if (!project) {
    const mine = cmd.verb === 'describe' && KIND.service.test(type) && name === BOOTH_SERVICE;
    return mine ? booth(ctx) : outside(type, name, ctx);
  }
  const { slug } = project;
  const own = (resource: string, expected: string): CommandResult | undefined =>
    name === undefined || name === expected
      ? undefined
      : stay(error(`Error from server (NotFound): ${resource} "${name}" not found`), ctx);

  if (cmd.verb === 'describe' && KIND.pod.test(type) && name === slug) {
    return withView(containerView(project), slug, {
      text: `Name: ${slug}   Containers: main   Volumes: ${slug}-config, ${slug}-story`,
    });
  }
  const run = typed(cmd);
  const get = cmd.verb === 'get';
  const yaml = cmd.flags.o === 'yaml' && get;
  // kubectl's metadata, in its alphabetical order; the AGE rule other resources use (#259).
  const metadata = (name: string) => ({
    ...(project.start !== undefined && { creationTimestamp: `${project.start}-01T00:00:00Z` }),
    name,
    namespace: 'projects',
  });
  const age = project.start === undefined ? '<unknown>' : kubectlAgeClamped(project.start, ctx.now);
  /** `get` as kubectl prints it: one row, or the manifest with `-o yaml`; both open the view. */
  const listed = (shown: InteriorView, columns: string[], row: Record<string, string>, manifest: object) =>
    yaml
      ? { kind: 'yaml' as const, text: toYaml(manifest as Record<string, unknown>), pod: slug, view: shown }
      : {
          kind: 'table' as const,
          caption: cmd.raw,
          columns: columns.map((label) => ({ key: label.toLowerCase(), label })),
          rows: [row],
          pod: slug,
          view: shown,
        };

  if (KIND.configmap.test(type)) {
    const shown = configmapView(project, run);
    const data = Object.fromEntries(project.tech.map((tech) => [toKubeName(tech), 'true']));
    const name = `${slug}-config`;
    return (
      own('configmaps', name) ??
      (get
        ? listed(
            shown,
            ['NAME', 'DATA', 'AGE'],
            { name, data: String(project.tech.length), age },
            { apiVersion: 'v1', data, kind: 'ConfigMap', metadata: metadata(name) },
          )
        : withView(shown, slug, { text: `configmap/${name}  ${String(project.tech.length)} keys` }))
    );
  }
  if (KIND.secret.test(type)) {
    const shown = secretView(project, run);
    const name = `${slug}-story`;
    const hint: Line = { text: 'hint: press Decode to base64 -d it', tone: 'warn' };
    if (!get)
      return own('secrets', name) ?? withView(shown, slug, { text: `secret/${name}  Opaque  1 key` }, hint);
    const result = listed(
      shown,
      ['NAME', 'TYPE', 'DATA', 'AGE'],
      { name, type: 'Opaque', data: '1', age },
      {
        apiVersion: 'v1',
        data: { story: base64(project.story.join('\n')) },
        kind: 'Secret',
        metadata: metadata(name),
        type: 'Opaque',
      },
    );
    return own('secrets', name) ?? (yaml ? result : { ...result, after: [hint] });
  }
  if (KIND.service.test(type)) {
    const shown = serviceView(project, run);
    const links = [project.repo, project.demo];
    const ports = links.filter((link) => link !== undefined).length;
    if (!get)
      return (
        own('services', slug) ?? withView(shown, slug, { text: `service/${slug}  ${String(ports)} ports` })
      );
    const host = links.find((link) => link !== undefined);
    // Originals only, so scaling another pod never moves this one's address.
    const index = ctx.snapshot.projects
      .filter((each) => each.cloneOf === undefined)
      .findIndex((each) => each.slug === slug);
    return (
      own('services', slug) ??
      listed(
        shown,
        ['NAME', 'TYPE', 'CLUSTER-IP', 'EXTERNAL-IP', 'PORT(S)', 'AGE'],
        {
          name: slug,
          type: ports > 0 ? 'LoadBalancer' : 'ClusterIP',
          'cluster-ip': `10.96.0.${String(10 + index)}`,
          'external-ip': host === undefined ? '<none>' : new URL(host).hostname.replace(/^www\./, ''),
          'port(s)':
            [project.repo && '443/TCP', project.demo && '8443/TCP'].filter(Boolean).join(',') || '80/TCP',
          age,
        },
        {
          apiVersion: 'v1',
          kind: 'Service',
          metadata: metadata(slug),
          spec: { selector: { app: slug }, type: ports > 0 ? 'LoadBalancer' : 'ClusterIP' },
        },
      )
    );
  }
  if (KIND.events.test(type)) {
    return withView(eventsView(project, ctx), slug, { text: 'events listed in the panel' });
  }
  return undefined;
}

/** What `execute` asks first: the pipe, else `get` or `describe` of what lives in the pod. */
export const first = (cmd: ParsedCommand, ctx: DataContext): CommandResult | undefined =>
  piped(cmd, ctx) ?? (cmd.verb === 'get' || cmd.verb === 'describe' ? inside(cmd, ctx) : undefined);
