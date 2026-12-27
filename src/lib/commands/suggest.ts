import { BADGE_TYPES } from '@/lib/game/badges';

import { candidates } from './complete';
import { resourceOf } from './get';
import { enterable, podObject } from './pod-objects';
import { registry } from './registry';
import { EGG_VERBS } from './run';

import type { CommandContext } from './types';

/**
 * What the terminal lists while you type (#361): whole commands with a plain name each, then the names a command
 * takes, one word at a time. Letters match anywhere, unlike Tab's (`complete.ts`), which only goes on from them.
 */

export interface Suggestion {
  text: string;
  /** What a command does, in plain words. */
  name?: string;
  /** The whole line with it filled in. */
  line: string;
}

/** `needs`: it says nothing without a name after it. `inside` and `outside` a pod only. */
type When = 'needs' | 'inside' | 'outside';

/** Without `kubectl`, in the order they show with nothing typed. The sections have their buttons' names. */
const COMMANDS: readonly (readonly [command: string, name: string, ...when: When[]])[] = [
  ['cluster-info', 'About'],
  ['get nodes', 'Experience'],
  ['get pods', 'Projects'],
  ['top skills', 'Skills'],
  ['get certificates', 'Certifications'],
  ['get achievements', 'Achievements'],
  ['logs updates', 'Updates'],
  ['apply -f contact.yaml', 'Write to me'],
  ['exec -it', 'Step inside a pod', 'needs'],
  ['exit', 'Leave the pod', 'inside'],
  ['decode', 'Read the secret', 'inside', 'needs'],
  ['describe pod', 'Look at one project', 'needs'],
  ['describe node', 'Look at one island', 'needs'],
  ['describe svc sohan', 'Visit my booth', 'outside'],
  ['scale', 'Change how many copies run', 'needs'],
  ['delete pod', 'Delete a pod and watch it come back', 'needs'],
  ['chaos start', 'Break something'],
  ['delete po --field-selector=status.phase=Failed', 'Self-heal'],
  ['rollout restart', 'Restart a project', 'needs'],
  ['get badges', 'Your badges'],
  ['delete badges --all', 'Clear your badges'],
  ['get pods -l', 'Projects with a skill', 'needs'],
  ['get projects', 'Projects'],
  ['get experience', 'Experience'],
  ['get deployments', 'How many copies run'],
  ['get namespaces', 'How the cluster is split up'],
  ['get events', 'Updates'],
  ['get configmaps', 'What each project is built with'],
  ['get secrets', 'The story behind each project'],
  ['get services', 'Where to see each project'],
  ['get componentstatuses', 'Health of the control plane'],
  ['get all', 'Everything at once'],
  ['describe certificate', 'Look at one certification', 'needs'],
  ['describe achievement', 'Look at one achievement', 'needs'],
  ['describe deployment', "Look at one project's copies", 'needs'],
  ['describe namespace', 'Look at one namespace', 'needs'],
  ['describe configmap', 'What a project is built with', 'needs'],
  ['describe secret', 'The story behind a project', 'needs'],
  ['describe service', 'Where to see a project', 'needs'],
  ['config use-context plain', 'Switch to the plain page'],
  ['config current-context', 'Which view this is'],
  ['port-forward', 'Open my GitHub or LinkedIn', 'needs'],
  ['about', 'About'],
  ['version', "This site's version"],
  ['help', 'The main commands'],
  ['clear', 'Empty the terminal'],
];

/** The program, with the space after it. While it's still being typed (`ku`), it counts as the whole line. */
const PROGRAM = /^(?:k|kubectl)\s+|^k(?:u(?:b(?:e(?:c(?:tl?)?)?)?)?)?$/i;

/** Runs without `kubectl` too. */
const ALONE = new Set(['help', 'clear']);

/** Lower is better: it starts with the letters, a word in it does, or they are somewhere in it. */
function rank(text: string, letters: string): number | undefined {
  const at = text.toLowerCase().indexOf(letters);
  if (at <= 0) return at === 0 ? 0 : undefined;
  return new RegExp(`[^a-z0-9]${letters.replace(/[^a-z0-9 ]/g, String.raw`\$&`)}`).test(text.toLowerCase())
    ? 1
    : 2;
}

/** The items that match, best first. The order they came in decides between equals. */
function best<T>(items: readonly T[], rankOf: (item: T) => number | undefined): T[] {
  return items
    .flatMap((item) => {
      const rate = rankOf(item);
      return rate === undefined ? [] : [{ item, rate }];
    })
    .sort((a, b) => a.rate - b.rate)
    .map(({ item }) => item);
}

function commands(typed: string, words: string, inside: boolean): Suggestion[] {
  const program = /^(?:k|kubectl)\s/i.exec(typed)?.[0].trim();
  return best(
    COMMANDS.filter(([, , ...when]) => !when.includes(inside ? 'outside' : 'inside')),
    ([command, name]) => {
      const own = rank(command, words);
      if (own !== undefined) return own;
      const plain = rank(name, words);
      return plain === undefined ? undefined : 3 + plain;
    },
  ).map(([command, name]) => {
    const text = ALONE.has(command) ? command : `kubectl ${command}`;
    return { text, name, line: program === undefined ? text : `${program} ${command}` };
  });
}

/** The line up to its last word, and that word, which an open quote keeps in one piece. */
const LAST = /^(.*\s)?((?:"[^"]*"?|'[^']*'?|[^\s"'])*)$/;
/** A label selector takes the rest of the line: a skill can be two words. */
const SELECTOR = /^(.*\s(?:-l|--selector)\s+)(["']?[^"']*)$/;

const unquoted = (word: string) => word.replace(/["']/g, '');

/** What the command says no to, which Tab still completes. */
function accepts(verb: string, name: string, ctx: CommandContext): boolean {
  if (name.startsWith('-') || !ctx.snapshot) return true;
  if (verb === 'exec') return enterable(ctx).includes(name);
  const project = ctx.snapshot.projects.find(({ slug }) => slug === name);
  if (verb !== 'delete' || !project) return true;
  return ctx.snapshot.nodes.some((node) => node.name === project.node && !node.cordoned);
}

function names(typed: string, ctx: CommandContext): Suggestion[] {
  const [, head = '', word = ''] = SELECTOR.exec(typed) ?? LAST.exec(typed) ?? [];
  const before = unquoted(head).trim().split(/\s+/);
  const letters = unquoted(word).toLowerCase();
  // A selector takes no names beside it.
  if (/\s(-l|--selector)\s+\S/.test(head)) return [];
  const verb = (/^(?:k|kubectl)$/i.test(before[0] ?? '') ? before[1] : before[0])?.toLowerCase() ?? '';
  // The pod's own secret is the only one it reads there.
  const all =
    verb === 'decode'
      ? before.at(-1) === 'decode' && ctx.pod
        ? [ctx.pod]
        : []
      : candidates([...before, letters], ctx);
  const flagsLast = (name: string) => (name.startsWith('-') ? 1 : 0);
  return best(
    [...new Set(all)].filter((name) => accepts(verb, name, ctx)),
    // `deploy/` is the kind, not the name.
    (name) => rank(name.replace(/^\w+\//, ''), letters) ?? rank(name, letters),
  )
    .sort((a, b) => flagsLast(a) - flagsLast(b))
    .map((text) => ({ text, line: `${head}${/\s/.test(text) ? `"${text}"` : text}` }));
}

/** What the line can go on with, best first; none when it's empty or can't. */
export function suggest(input: string, ctx: CommandContext): Suggestion[] {
  const typed = input.trimStart();
  if (typed === '') return [];
  const words = typed.replace(PROGRAM, '').replace(/\s+/g, ' ').toLowerCase();
  const same = COMMANDS.find(([command]) => command === words.trimEnd());
  if (same) {
    if (words.endsWith(' ')) return names(typed, ctx);
    // The line is already there: Enter runs it, or it still needs a name.
    return same.includes('needs') ? names(`${typed} `, ctx) : [];
  }
  // From the third word on it's a name, if there is one like it: `describe svc s` isn't only my booth.
  const found = words.split(' ').length > 2 ? names(typed, ctx) : [];
  if (found.length > 0) return found;
  const whole = commands(typed, words, ctx.pod !== undefined);
  // The first word is a command, never a name.
  return whole.length > 0 || !words.includes(' ') ? whole : names(typed, ctx);
}

/** The word that matches nothing, what stands before it, and what could be in its place. */
export interface Instead {
  missed: string;
  after: string | undefined;
  found: Suggestion[];
}

/** A word that runs though the list has no such letters: a short name, a flag, or two in one. */
function runs(word: string, before: string, found: Suggestion[]): boolean {
  if (/^-|,/.test(word) || /\s(-o|--output)\s+$/.test(before)) return true;
  const [type = '', name = ''] = word.split('/');
  if (!resourceOf(type) && !podObject(type) && !BADGE_TYPES.has(type)) return false;
  // `deployment/asktrace` is `deploy/asktrace`.
  const typed = found.filter(({ text }) => text.includes('/'));
  return typed.length === 0 || typed.some(({ text }) => text.includes(`/${name}`));
}

/** For a line `suggest` has nothing for: what its first wrong word could be. None when the line is right as it is. */
export function instead(input: string, ctx: CommandContext): Instead | undefined {
  const line = input.trim();
  const [, before = '', last = ''] = LAST.exec(line) ?? [];
  const word = last.toLowerCase();
  // After a pipe, or first inside a pod, it can be any program.
  if (word === '' || line.includes('|') || (ctx.pod && !PROGRAM.test(line))) return undefined;
  const earlier = before && instead(before, ctx);
  if (earlier) return earlier;
  const starts = before.replace(PROGRAM, '') === '';
  const found = before ? suggest(before, ctx) : commands('', '', false);
  if (
    found.length === 0 ||
    suggest(line, ctx).length > 0 ||
    COMMANDS.some(([command]) => command === line.replace(PROGRAM, '').toLowerCase()) ||
    (starts ? registry.has(word) || EGG_VERBS.has(word) : runs(word, before, found))
  )
    return undefined;
  return { missed: last, after: starts ? undefined : before.trim(), found };
}
