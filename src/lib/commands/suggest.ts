import { candidates } from './complete';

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

/** Without `kubectl`, in the order they show with nothing typed. The sections have their buttons' names. */
const COMMANDS: readonly (readonly [command: string, name: string, inside?: true])[] = [
  ['cluster-info', 'About'],
  ['get nodes', 'Experience'],
  ['get pods', 'Projects'],
  ['top skills', 'Skills'],
  ['get certificates', 'Certifications'],
  ['get achievements', 'Achievements'],
  ['logs updates', 'Updates'],
  ['apply -f contact.yaml', 'Write to me'],
  ['exec -it', 'Step inside a pod'],
  ['exit', 'Leave the pod', true],
  ['decode', 'Read the secret', true],
  ['describe pod', 'Look at one project'],
  ['describe node', 'Look at one island'],
  ['describe svc sohan', 'Visit my booth'],
  ['scale', 'Change how many copies run'],
  ['delete pod', 'Delete a pod and watch it come back'],
  ['chaos start', 'Break something'],
  ['delete po --field-selector=status.phase=Failed', 'Self-heal'],
  ['rollout restart', 'Restart a project'],
  ['get badges', 'Your badges'],
  ['delete badges --all', 'Clear your badges'],
  ['get pods -l', 'Projects with a skill'],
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
  ['describe certificate', 'Look at one certification'],
  ['describe achievement', 'Look at one achievement'],
  ['describe deployment', "Look at one project's copies"],
  ['describe namespace', 'Look at one namespace'],
  ['describe configmap', 'What a project is built with'],
  ['describe secret', 'The story behind a project'],
  ['describe service', 'Where to see a project'],
  ['config use-context plain', 'Switch to the plain page'],
  ['config current-context', 'Which view this is'],
  ['port-forward', 'Open my GitHub or LinkedIn'],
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
    COMMANDS.filter(([, , onlyInside]) => inside || !onlyInside),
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

function names(typed: string, ctx: CommandContext): Suggestion[] {
  const parts = typed.split(/\s+/);
  const letters = (parts.at(-1) ?? '').toLowerCase();
  const head = parts.slice(0, -1).join(' ');
  const flagsLast = (name: string) => (name.startsWith('-') ? 1 : 0);
  return best(
    [...new Set(candidates(parts, ctx))],
    (name) =>
      // `deploy/` is the kind, not the name.
      rank(name.replace(/^\w+\//, ''), letters) ?? rank(name, letters),
  )
    .sort((a, b) => flagsLast(a) - flagsLast(b))
    .map((text) => ({ text, line: `${head} ${/\s/.test(text) ? `"${text}"` : text}` }));
}

/** What the line can go on with, best first; none when it's empty or can't. */
export function suggest(input: string, ctx: CommandContext): Suggestion[] {
  const typed = input.trimStart();
  if (typed === '') return [];
  const words = typed.replace(PROGRAM, '').replace(/\s+/g, ' ').toLowerCase();
  const inside = ctx.pod !== undefined;
  // A whole command and a space: what it takes comes next.
  const whole = COMMANDS.some(([command]) => `${command} ` === words);
  const found = whole ? [] : commands(typed, words, inside);
  // The line is already there, and Enter runs it.
  if (COMMANDS.some(([command]) => command === words)) return [];
  if (found.length > 0) return found;
  // The first word is a command, never a name.
  return words.includes(' ') ? names(typed, ctx) : [];
}
