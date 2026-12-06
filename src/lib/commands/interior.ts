import { parse, type ParsedCommand } from '@/lib/parser/parse';
import { kubectlAgeClamped, toKubeName } from '@/lib/utils/kubectl';

import { error, notFound, splitTypeName } from './format';
import { toYaml } from './yaml';

import type { CommandResult, DataContext, Line } from './types';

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

const unknown = (cmd: ParsedCommand): CommandResult =>
  error(`error: unknown command "${[cmd.verb, ...cmd.args].join(' ')}"`, 'kubectl help');

const execLine = (slug: string) => `kubectl exec -it ${slug} -- sh`;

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
  if (project.node === undefined) return stay(error('error: pod does not have a host assigned'), ctx);
  return lines(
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
  ctx.pod === undefined ? unknown(cmd) : { kind: 'lines', lines: [{ text: 'exit' }] };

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
    ...lines(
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
const PIPE_ERROR =
  "error: the only pipe here is kubectl get secret <name> -o jsonpath='{.data.story}' | base64 -d";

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
  if (secret === undefined) return error(PIPE_ERROR);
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
  const { node, start, end, phase } = project;
  const rows = [
    node === undefined
      ? row(
          start,
          'Warning',
          'FailedScheduling',
          `0/${String(ctx.snapshot.nodes.length)} nodes are available: no node matches this pod`,
        )
      : row(start, 'Normal', 'Scheduled', `Successfully assigned projects/${slug} to ${node}`),
    ...ctx.snapshot.updates
      .filter((update) => update.project === slug)
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((update) => row(update.date, 'Normal', 'Updated', update.title)),
    ...(phase === 'Running' ? [row(start, 'Normal', 'Started', 'Started container main')] : []),
    ...(phase === 'Completed' ? [row(end ?? start, 'Normal', 'Completed', 'Container main completed')] : []),
  ];
  return stay(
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
  if (!project) return undefined;
  const { slug } = project;
  const own = (resource: string, expected: string): CommandResult | undefined =>
    name === undefined || name === expected
      ? undefined
      : stay(error(`Error from server (NotFound): ${resource} "${name}" not found`), ctx);

  if (cmd.verb === 'describe' && KIND.pod.test(type) && name === slug) {
    return lines(slug, { text: `Name: ${slug}   Containers: main   Volumes: ${slug}-config, ${slug}-story` });
  }
  const yaml = cmd.flags.o === 'yaml' && cmd.verb === 'get';
  if (KIND.configmap.test(type)) {
    const data = Object.fromEntries(project.tech.map((tech) => [toKubeName(tech), 'true']));
    if (yaml) {
      const manifest = { apiVersion: 'v1', kind: 'ConfigMap', metadata: { name: `${slug}-config` }, data };
      return own('configmaps', `${slug}-config`) ?? { kind: 'yaml', text: toYaml(manifest), pod: slug };
    }
    return (
      own('configmaps', `${slug}-config`) ??
      lines(slug, { text: `configmap/${slug}-config  ${String(project.tech.length)} keys` })
    );
  }
  if (KIND.secret.test(type)) {
    if (yaml) {
      const manifest = {
        apiVersion: 'v1',
        kind: 'Secret',
        type: 'Opaque',
        metadata: { name: `${slug}-story` },
        data: { story: base64(project.story.join('\n')) },
      };
      return own('secrets', `${slug}-story`) ?? { kind: 'yaml', text: toYaml(manifest), pod: slug };
    }
    return (
      own('secrets', `${slug}-story`) ??
      lines(
        slug,
        { text: `secret/${slug}-story  Opaque  1 key` },
        { text: 'hint: press Decode to base64 -d it', tone: 'warn' },
      )
    );
  }
  if (KIND.service.test(type)) {
    const ports = [project.repo, project.demo].filter((link) => link !== undefined).length;
    return own('services', slug) ?? lines(slug, { text: `service/${slug}  ${String(ports)} ports` });
  }
  if (KIND.events.test(type)) return lines(slug, { text: 'events listed in the panel' });
  return undefined;
}

/** What `execute` asks first: the pipe, else `get` or `describe` of what lives in the pod. */
export const first = (cmd: ParsedCommand, ctx: DataContext): CommandResult | undefined =>
  piped(cmd, ctx) ?? (cmd.verb === 'get' || cmd.verb === 'describe' ? inside(cmd, ctx) : undefined);
